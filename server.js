const express = require('express');
const cors = require('cors');
const http = require('http');
const https = require('https');
const { URL } = require('url');
const path = require('path');
const fs = require('fs');
const vm = require('vm');
const crypto = require('crypto');
const parseCurl = require('./curl-parser');
const { aiChat } = require('./ai-providers');

const app = express();
const PORT = 3000;
const LOG_FILE_PATH = path.join(__dirname, 'disparo.log');
const DATA_DIR = path.join(__dirname, 'data');
const WORKSPACES_DIR = path.join(DATA_DIR, 'workspaces');
const LEGACY_COLLECTIONS_FILE = path.join(DATA_DIR, 'collections.json');
const LEGACY_ENVIRONMENTS_FILE = path.join(DATA_DIR, 'environments.json');
const WORKSPACES_CONFIG = path.join(DATA_DIR, 'workspaces.json');

global.previewTarget = null;
global.proxyCookies = {}; // { origin: cookieString } — used by catch-all transparent proxy

if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR);
if (!fs.existsSync(WORKSPACES_DIR)) fs.mkdirSync(WORKSPACES_DIR);

// Ensure Default Workspace
const defaultWorkspaceDir = path.join(WORKSPACES_DIR, 'default');
if (!fs.existsSync(defaultWorkspaceDir)) fs.mkdirSync(defaultWorkspaceDir);

// Initialize workspaces.json
if (!fs.existsSync(WORKSPACES_CONFIG)) {
  fs.writeFileSync(WORKSPACES_CONFIG, JSON.stringify([
    { id: 'default', name: 'My Workspace', type: 'Personal' }
  ]));
}

// Migrate Legacy files to Default Workspace
const defaultColFile = path.join(defaultWorkspaceDir, 'collections.json');
const defaultEnvFile = path.join(defaultWorkspaceDir, 'environments.json');

if (fs.existsSync(LEGACY_COLLECTIONS_FILE)) {
  fs.renameSync(LEGACY_COLLECTIONS_FILE, defaultColFile);
} else if (!fs.existsSync(defaultColFile)) {
  fs.writeFileSync(defaultColFile, JSON.stringify([]));
}

if (fs.existsSync(LEGACY_ENVIRONMENTS_FILE)) {
  fs.renameSync(LEGACY_ENVIRONMENTS_FILE, defaultEnvFile);
} else if (!fs.existsSync(defaultEnvFile)) {
  fs.writeFileSync(defaultEnvFile, JSON.stringify({ globals: {}, environments: [] }));
}

function getWorkspaceDir(req) {
  const wid = req.headers['x-workspace-id'] || 'default';
  return path.join(WORKSPACES_DIR, wid);
}

app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public'), {
  etag: false,
  lastModified: false,
  setHeaders: (res) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Expires', '0');
  }
}));

// SSE client sockets
const sseClients = new Set();

function broadcast(event, data) {
  const payload = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
  for (const client of sseClients) {
    client.write(payload);
  }
}

// Active task state variables
let isRunning = false;
let status = 'idle'; // 'idle' | 'running' | 'stopping'
let totalSent = 0;
let totalSuccess = 0;
let totalFailed = 0;
let totalRetries = 0;
let primaryQueue = [];
let retryQueue = [];
let concurrencyActive = 0;
let concurrencyRetriesActive = 0;
let startTime = null;
let endTime = null;
let totalDurationMs = 0;
let rateValue = 0;
let rateUnit = 'second';
let rateUnitMs = 1000;
let maxRequestsToSent = 0;
let timerId = null;

// Dynamic configuration cache
let activeRequestConfig = null; 
let activePreRequestScript = '';
let activePostResponseScript = '';
let globalVariables = {}; 

const pendingRetryTimeouts = new Set();

// Log ring-buffer
const logs = [];
const MAX_LOGS = 500;

// ===================================================
// POSTMAN COMPATIBILITY SHIMS & LIBS
// ===================================================

// Lightweight recursive XML to JSON parser
function xml2Json(xmlString) {
  if (typeof xmlString !== 'string') return xmlString;
  const json = {};
  const cleanXml = xmlString.replace(/<!--.*?-->/gs, '').trim();
  
  const re = /<([^/>\s]+)([^>]*)>(.*?)<\/\1>/gs;
  let match;
  let hasMatches = false;
  
  while ((match = re.exec(cleanXml)) !== null) {
    hasMatches = true;
    const key = match[1];
    const value = match[3].trim();
    
    const parsedValue = /<[^>]+>/.test(value) ? xml2Json(value) : value;
    
    if (json[key] !== undefined) {
      if (!Array.isArray(json[key])) {
        json[key] = [json[key]];
      }
      json[key].push(parsedValue);
    } else {
      json[key] = parsedValue;
    }
  }
  
  return hasMatches ? json : cleanXml;
}

// CryptoJS compatibility wrapper around native Node 'crypto' module
const CryptoJS = {
  MD5: (str) => ({
    toString: () => crypto.createHash('md5').update(String(str)).digest('hex')
  }),
  SHA1: (str) => ({
    toString: () => crypto.createHash('sha1').update(String(str)).digest('hex')
  }),
  SHA256: (str) => ({
    toString: () => crypto.createHash('sha256').update(String(str)).digest('hex')
  }),
  SHA512: (str) => ({
    toString: () => crypto.createHash('sha512').update(String(str)).digest('hex')
  }),
  HmacSHA256: (message, secret) => ({
    toString: () => crypto.createHmac('sha256', String(secret)).update(String(message)).digest('hex')
  }),
  HmacSHA512: (message, secret) => ({
    toString: () => crypto.createHmac('sha512', String(secret)).update(String(message)).digest('hex')
  }),
  HmacMD5: (message, secret) => ({
    toString: () => crypto.createHmac('md5', String(secret)).update(String(message)).digest('hex')
  }),
  HmacSHA1: (message, secret) => ({
    toString: () => crypto.createHmac('sha1', String(secret)).update(String(message)).digest('hex')
  })
};

// require() module hijacker inside VM Sandbox
const requireShim = (moduleName) => {
  if (moduleName === 'crypto-js') {
    return CryptoJS;
  }
  if (moduleName === 'xml2js' || moduleName === 'fast-xml-parser') {
    return {
      parseString: (xml, opts, cb) => {
        if (typeof opts === 'function') {
          cb = opts;
        }
        try {
          const res = xml2Json(xml);
          cb(null, res);
        } catch (err) {
          cb(err);
        }
      }
    };
  }
  throw new Error(`Módulo '${moduleName}' não disponível no sandbox local.`);
};

// Chain expectation assertions engine (Fase 4.2 - Completa)
const pmExpect = (val) => {
  const chain = {
    to: {
      have: {
        status: (expectedStatus) => {
          const actual = (val && typeof val === 'object' && val.code !== undefined) ? val.code : val;
          if (actual !== expectedStatus) {
            throw new Error(`esperava status ${expectedStatus}, obtido ${actual}`);
          }
        },
        property: (propName, expectedVal) => {
          if (!val || val[propName] === undefined) {
            throw new Error(`propriedade '${propName}' não encontrada`);
          }
          if (expectedVal !== undefined && val[propName] !== expectedVal) {
            throw new Error(`esperava '${propName}' ser '${expectedVal}', obtido '${val[propName]}'`);
          }
        },
        header: (headerName, expectedValue) => {
          if (!val || !val.headers) throw new Error('objeto response.headers não disponível');
          const actual = val.headers[headerName.toLowerCase()];
          if (actual === undefined) throw new Error(`header '${headerName}' não encontrado`);
          if (expectedValue !== undefined && actual !== expectedValue) 
            throw new Error(`esperava header '${headerName}' ser '${expectedValue}', obtido '${actual}'`);
        },
        body: (expectedBody) => {
          if (!val || !val.text) throw new Error('response body não disponível');
          const actualText = val.text();
          if (expectedBody !== undefined && actualText !== expectedBody)
            throw new Error(`esperava body '${expectedBody}', obtido '${actualText}'`);
        },
        jsonBody: function() { return this; },
        jsonSchema: (schema) => {
          // Simple schema validation
          if (!val || !val.json) throw new Error('response não é JSON');
          const json = val.json();
          if (schema.type && typeof json !== schema.type) 
            throw new Error(`esperava tipo '${schema.type}', obtido '${typeof json}'`);
        }
      },
      be: {
        an: (type) => {
          if (typeof val !== type) {
            throw new Error(`esperava tipo '${type}', obtido '${typeof val}'`);
          }
        },
        eql: (expected) => {
          if (JSON.stringify(val) !== JSON.stringify(expected)) {
            throw new Error(`esperava ${JSON.stringify(expected)}, obtido ${JSON.stringify(val)}`);
          }
        },
        above: (threshold) => {
          if (typeof val !== 'number' || val <= threshold) {
            throw new Error(`esperava valor > ${threshold}, obtido ${val}`);
          }
        },
        below: (threshold) => {
          if (typeof val !== 'number' || val >= threshold) {
            throw new Error(`esperava valor < ${threshold}, obtido ${val}`);
          }
        },
        within: (min, max) => {
          if (typeof val !== 'number' || val < min || val > max) {
            throw new Error(`esperava valor entre ${min} e ${max}, obtido ${val}`);
          }
        },
        success: () => {
          if (val && typeof val === 'object' && val.code && (val.code < 200 || val.code >= 300))
            throw new Error(`esperava sucesso (2xx), obtido ${val.code}`);
        }
      },
      include: (expected) => {
        if (typeof val === 'string') {
          if (!val.includes(expected)) throw new Error(`esperava '${val}' incluir '${expected}'`);
        } else if (Array.isArray(val)) {
          if (!val.includes(expected)) throw new Error(`esperava array incluir '${expected}'`);
        }
      },
      match: (regexOrStr) => {
        const re = typeof regexOrStr === 'string' ? new RegExp(regexOrStr) : regexOrStr;
        if (!re.test(String(val))) throw new Error(`esperava '${val}' match '${re}'`);
      }
    },
    not: {
      to: {
        have: {
          property: (propName) => {
            if (val && val[propName] !== undefined) throw new Error(`não esperava propriedade '${propName}'`);
          }
        },
        be: {
          eql: (expected) => {
            if (JSON.stringify(val) === JSON.stringify(expected)) 
              throw new Error(`não esperava ${JSON.stringify(expected)}`);
          }
        }
      }
    }
  };
  return chain;
};

// Helper to broadcast logs to SSE and write to log file
function logMessage(type, level, message, reqId = null) {
  const log = {
    id: Date.now() + '-' + Math.random().toString(36).substr(2, 9),
    timestamp: new Date().toLocaleTimeString(),
    type,
    level,
    message,
    reqId
  };
  
  logs.push(log);
  if (logs.length > MAX_LOGS) {
    logs.shift();
  }
  
  broadcast('log', log);
  broadcast('stats', getStats());
  
  const fileLogLine = `[${log.timestamp}] [${log.type.toUpperCase()}] [${log.level.toUpperCase()}] ${log.message}\n`;
  fs.appendFile(LOG_FILE_PATH, fileLogLine, 'utf8', (err) => {
    if (err) {
      console.error('[File Logger Error]', err);
    }
  });
}

function getStats() {
  return {
    status,
    totalSent,
    totalSuccess,
    totalFailed,
    totalRetries,
    pendingCount: primaryQueue.length,
    retryQueueCount: retryQueue.length + pendingRetryTimeouts.size,
    concurrencyActive,
    concurrencyRetriesActive,
    elapsedTime: startTime ? Math.floor((Date.now() - startTime) / 1000) : 0,
    durationMs: totalDurationMs,
    targetRate: rateValue > 0 ? `${rateValue} por ${rateUnit === 'second' ? 'segundo' : 'minuto'}` : 'N/A'
  };
}

function cloneConfig(config) {
  return {
    url: config.url,
    method: config.method,
    headers: { ...config.headers },
    body: config.body,
    insecure: config.insecure
  };
}

function resolveTemplates(str, vars) {
  if (typeof str !== 'string') return str;
  return str.replace(/\{\{([^}]+)\}\}/g, (match, key) => {
    const trimmedKey = key.trim();
    return vars[trimmedKey] !== undefined ? String(vars[trimmedKey]) : match;
  });
}

// VM Script Executor
function runSandbox(script, context, reqId) {
  if (!script || !script.trim()) return;
  try {
    const sandbox = {
      pm: context,
      console: {
        log: (...args) => context.log(args.join(' ')),
        error: (...args) => context.log('ERROR: ' + args.join(' '))
      },
      CryptoJS: CryptoJS,
      xml2Json: xml2Json,
      require: requireShim
    };
    vm.createContext(sandbox);
    vm.runInContext(script, sandbox, { timeout: 1000 });
  } catch (err) {
    logMessage('system', 'error', `[Erro de Execução no Script #${reqId}] ${err.message}`, reqId);
  }
}

// Native request dispatcher with timing instrumentation
function makeRequest(config, redirectChain = [], followRedirects = true) {
  return new Promise((resolve, reject) => {
    try {
      if (!config.url) {
        return reject(new Error('Sem URL válida para realizar a requisição.'));
      }
      
      const parsedUrl = new URL(config.url);
      const isHttps = parsedUrl.protocol === 'https:';
      const client = isHttps ? https : http;
      
      const options = {
        method: config.method || 'GET',
        hostname: parsedUrl.hostname,
        port: parsedUrl.port || (isHttps ? 443 : 80),
        path: parsedUrl.pathname + parsedUrl.search,
        headers: config.headers ? { ...config.headers } : {},
        timeout: 10000,
      };
      
      // Timing instrumentation
      const timing = {
        dnsStart: 0,
        dnsEnd: 0,
        tcpStart: 0,
        tcpEnd: 0,
        tlsStart: 0,
        tlsEnd: 0,
        firstByte: 0,
        downloadStart: 0,
        downloadEnd: 0,
        requestStart: Date.now()
      };
      
      let finalBody = config.body;
      if (finalBody) {
        const bodyBuffer = Buffer.from(finalBody, 'utf8');
        options.headers['Content-Length'] = bodyBuffer.length;
        
        const hasContentType = Object.keys(options.headers).some(k => k.toLowerCase() === 'content-type');
        if (!hasContentType && (finalBody.trim().startsWith('{') || finalBody.trim().startsWith('['))) {
          options.headers['Content-Type'] = 'application/json';
        }
      }
      
      if (isHttps && config.insecure) {
        options.rejectUnauthorized = false;
      }
      
      console.log(`\n[BACKEND REQUEST] -> ${options.method} ${config.url}`);
      
      timing.tcpStart = Date.now();
      
      const req = client.request(options, (res) => {
        timing.firstByte = Date.now();
        timing.downloadStart = Date.now();
        
        let responseBody = '';
        res.on('data', (chunk) => {
          responseBody += chunk;
        });
        res.on('end', () => {
          timing.downloadEnd = Date.now();
          console.log(`[BACKEND RESPONSE] <- Status: ${res.statusCode} from ${config.url}`);
          
          // Build timing breakdown
          const timings = {
            total: timing.downloadEnd - timing.requestStart,
            dns: Math.max(0, timing.dnsEnd - timing.dnsStart),
            tcp: Math.max(0, timing.tcpEnd - timing.tcpStart),
            tls: Math.max(0, timing.tlsEnd - timing.tlsStart),
            ttfb: Math.max(0, timing.firstByte - timing.requestStart),
            download: Math.max(0, timing.downloadEnd - timing.downloadStart),
            wait: Math.max(0, timing.firstByte - timing.tcpEnd)
          };
          
          // Build redirect hop entry
          const hop = {
            url: config.url,
            statusCode: res.statusCode,
            headers: {
              Location: res.headers.location || null,
              'Set-Cookie': res.headers['set-cookie'] || null,
              'Content-Type': res.headers['content-type'] || null
            }
          };
          const newChain = [...redirectChain, hop];

          if (!followRedirects) {
            // Don't follow, return current response with redirectChain
            return resolve({
              statusCode: res.statusCode,
              headers: res.headers,
              body: responseBody,
              timing: timings,
              redirectChain: newChain
            });
          }

          if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location && (config.redirectCount || 0) < 5) {
            let redirectUrl = res.headers.location;
            if (!redirectUrl.startsWith('http')) {
               const parsed = new URL(config.url);
               redirectUrl = parsed.origin + (redirectUrl.startsWith('/') ? '' : '/') + redirectUrl;
            }
            console.log(`[BACKEND REDIRECT] Following redirect to: ${redirectUrl}`);
            const newConfig = { ...config, url: redirectUrl, redirectCount: (config.redirectCount || 0) + 1 };
            if (res.statusCode === 303 || res.statusCode === 301 || res.statusCode === 302) {
               newConfig.method = 'GET';
               delete newConfig.body;
               if (newConfig.headers) {
                  delete newConfig.headers['Content-Length'];
                  delete newConfig.headers['Content-Type'];
               }
            }
            if (res.headers['set-cookie']) {
               const newCookies = res.headers['set-cookie'].map(c => c.split(';')[0]);
               newConfig.headers = newConfig.headers || {};
               const existingCookie = newConfig.headers['Cookie'] || newConfig.headers['cookie'];
               if (existingCookie) {
                  newConfig.headers['Cookie'] = existingCookie + '; ' + newCookies.join('; ');
               } else {
                  newConfig.headers['Cookie'] = newCookies.join('; ');
               }
            }
            return resolve(makeRequest(newConfig, newChain, followRedirects));
          }

          resolve({
            statusCode: res.statusCode,
            headers: res.headers,
            body: responseBody,
            timing: timings,
            redirectChain: newChain
          });
        });
      });
      
      req.on('socket', (socket) => {
        timing.tcpEnd = Date.now();
        socket.on('connect', () => {
          timing.tlsStart = Date.now();
        });
        socket.on('secureConnect', () => {
          timing.tlsEnd = Date.now();
        });
      });
      
      req.on('error', (err) => {
        reject(err);
      });
      
      req.on('timeout', () => {
        req.destroy();
        reject(new Error('Timeout de Conexão (10s)'));
      });
      
      if (finalBody) {
        req.write(finalBody);
      }
      
      req.end();
    } catch (err) {
      reject(err);
    }
  });
}

// Primary Dispatch Queue execution
function processQueue() {
  if (!isRunning) return;
  const MAX_CONCURRENT_REQUESTS = 200;
  while (concurrencyActive < MAX_CONCURRENT_REQUESTS && primaryQueue.length > 0) {
    const req = primaryQueue.shift();
    dispatchRequest(req);
  }
}

// ---------------------------------------------------
// Postman PM Sandbox Factory (Phase 2)
// ---------------------------------------------------
function createPmContext(reqConfig, resObj, envVars, globalVars, reqId = null) {
  const pmVariables = {
    set: (key, val) => { globalVars[key] = val; },
    get: (key) => globalVars[key],
    values: globalVars
  };
  const pmEnvironment = {
    set: (key, val) => { envVars[key] = val; },
    get: (key) => envVars[key],
    values: envVars
  };
  
  const ctx = {
    variables: pmVariables,
    environment: pmEnvironment,
    globals: pmVariables,
    collectionVariables: pmVariables,
    request: reqConfig ? { ...reqConfig } : {},
    log: (msg) => {
       const prefix = reqId ? `[Script #${reqId}]` : '[Unitary Script]';
       logMessage('system', 'info', `${prefix} ${msg}`, reqId);
    },
    test: (testName, testFn) => {
       try {
         testFn();
         const prefix = reqId ? `[Script #${reqId}]` : '[Unitary Script]';
         logMessage('system', 'success', `${prefix} [TEST SUCCESS] ${testName}`, reqId);
       } catch (err) {
         const prefix = reqId ? `[Script #${reqId}]` : '[Unitary Script]';
         logMessage('system', 'error', `${prefix} [TEST FAILED] ${testName}: ${err.message}`, reqId);
       }
    },
    expect: pmExpect,
    faker: {
       cpf: () => Math.random().toString().slice(2, 13).padEnd(11, '0'),
       cnpj: () => Math.random().toString().slice(2, 16).padEnd(14, '0'),
       email: () => `test${Date.now()}@example.com`,
       name: () => `Usuário ${Math.floor(Math.random()*1000)}`,
       uuid: () => crypto.randomUUID()
    }
  };

  if (resObj) {
    ctx.response = {
      code: resObj.statusCode,
      headers: resObj.headers || {},
      body: resObj.body || '',
      json: () => { try { return JSON.parse(resObj.body); } catch(e) { return null; } },
      text: () => resObj.body || '',
      to: {
        have: {
          status: (expectedStatus) => {
            if (resObj.statusCode !== expectedStatus) throw new Error(`esperava status ${expectedStatus}, obtido ${resObj.statusCode}`);
          },
          header: (headerName, expectedValue) => {
            const val = resObj.headers[headerName.toLowerCase()];
            if (val === undefined) throw new Error(`header '${headerName}' não encontrado`);
            if (expectedValue !== undefined && val !== expectedValue) throw new Error(`esperava header '${headerName}' ser '${expectedValue}', obtido '${val}'`);
          }
        },
        be: {
          success: () => {
            if (resObj.statusCode < 200 || resObj.statusCode >= 300) throw new Error(`esperava sucesso (2xx), obtido ${resObj.statusCode}`);
          }
        }
      }
    };
  }
  return ctx;
}

// Dispatch a single request
function dispatchRequest(req) {
  concurrencyActive++;
  
  // 1. Pre-request Script Setup & Execution
  const pmPreContext = createPmContext(req.config, null, globalVariables, globalVariables, req.id);
  
  if (activePreRequestScript) {
    runSandbox(activePreRequestScript, pmPreContext, req.id);
    // Copy back mutated request configurations
    req.config.url = pmPreContext.request.url;
    req.config.method = pmPreContext.request.method;
    req.config.headers = pmPreContext.request.headers;
    req.config.body = pmPreContext.request.body;
  }
  
  // 2. Resolve templates
  req.config.url = resolveTemplates(req.config.url, globalVariables);
  for (const key in req.config.headers) {
    req.config.headers[key] = resolveTemplates(req.config.headers[key], globalVariables);
  }
  if (req.config.body) {
    req.config.body = resolveTemplates(req.config.body, globalVariables);
  }
  
  if (rateValue <= 50 || req.id % Math.ceil(rateValue / 10) === 0 || req.id === maxRequestsToSent) {
    logMessage('primary', 'info', `Enviando requisição #${req.id} (${req.config.method}) para ${req.config.url}...`, req.id);
  }
  
  // 3. Make HTTP Request
  makeRequest(req.config)
    .then((res) => {
      concurrencyActive--;
      
      // 4. Post-response Script Setup & Execution
      const pmPostContext = createPmContext(req.config, res, globalVariables, globalVariables, req.id);
      
      if (activePostResponseScript) {
        runSandbox(activePostResponseScript, pmPostContext, req.id);
      }
      
      if (res.statusCode >= 200 && res.statusCode < 300) {
        totalSuccess++;
        if (rateValue <= 50 || req.id % Math.ceil(rateValue / 10) === 0 || req.id === maxRequestsToSent) {
          logMessage('primary', 'success', `Requisição #${req.id} concluída (Status ${res.statusCode})`, req.id);
        }
      } else {
        logMessage('primary', 'warning', `Requisição #${req.id} falhou (Status ${res.statusCode}). Direcionando para retentativas.`, req.id);
        enqueueRetry(req, `HTTP ${res.statusCode}`);
      }
      
      processQueue();
      checkCompletion();
    })
    .catch((err) => {
      concurrencyActive--;
      logMessage('primary', 'warning', `Requisição #${req.id} erro de rede (${err.message}). Direcionando para retentativas.`, req.id);
      enqueueRetry(req, err.message);
      
      processQueue();
      checkCompletion();
    });
}

// Enqueue request to secondary retry manager (Uses static resolved config)
function enqueueRetry(req, lastError) {
  if (!isRunning) return;
  
  req.retryCount++;
  
  const timeoutId = setTimeout(() => {
    pendingRetryTimeouts.delete(timeoutId);
    retryQueue.push(req);
    processRetryQueue();
  }, 1000); // 1s delay
  
  pendingRetryTimeouts.add(timeoutId);
  broadcast('stats', getStats());
}

// Secondary Retry Queue Processor
const MAX_CONCURRENT_RETRIES = 50;

function processRetryQueue() {
  if (!isRunning) return;
  
  while (concurrencyRetriesActive < MAX_CONCURRENT_RETRIES && retryQueue.length > 0) {
    const req = retryQueue.shift();
    dispatchRetry(req);
  }
}

// Dispatch a retry attempt (Uses static resolved config)
function dispatchRetry(req) {
  concurrencyRetriesActive++;
  totalRetries++;
  
  logMessage('retry', 'info', `Retentando requisição #${req.id} (Tentativa ${req.retryCount}/3)...`, req.id);
  
  makeRequest(req.config)
    .then((res) => {
      concurrencyRetriesActive--;
      const pmPostContext = createPmContext(req.config, res, globalVariables, globalVariables, req.id);
      
      if (activePostResponseScript) {
        runSandbox(activePostResponseScript, pmPostContext, req.id);
      }
      
      if (res.statusCode >= 200 && res.statusCode < 300) {
        totalSuccess++;
        logMessage('retry', 'success', `Requisição #${req.id} resolvida na tentativa ${req.retryCount}!`, req.id);
      } else {
        if (req.retryCount < 3) {
          logMessage('retry', 'warning', `Requisição #${req.id} falhou (Status ${res.statusCode}). Re-enfileirando [${req.retryCount}/3]...`, req.id);
          enqueueRetry(req, `HTTP ${res.statusCode}`);
        } else {
          totalFailed++;
          logMessage('retry', 'error', `Requisição #${req.id} falhou permanentemente após 3 tentativas (Status ${res.statusCode}).`, req.id);
        }
      }
      
      processRetryQueue();
      checkCompletion();
    })
    .catch((err) => {
      concurrencyRetriesActive--;
      
      if (req.retryCount < 3) {
        logMessage('retry', 'warning', `Requisição #${req.id} erro de rede (${err.message}). Re-enfileirando [${req.retryCount}/3]...`, req.id);
        enqueueRetry(req, err.message);
      } else {
        totalFailed++;
        logMessage('retry', 'error', `Requisição #${req.id} falhou permanentemente após 3 tentativas (Erro: ${err.message}).`, req.id);
      }
      
      processRetryQueue();
      checkCompletion();
    });
}

// Precision tick execution logic
function tick() {
  if (!isRunning || status !== 'running') return;
  
  const now = Date.now();
  if (now >= endTime || totalSent >= maxRequestsToSent) {
    logMessage('system', 'info', `Geração de requisições concluída. Aguardando finalização do fluxo assíncrono...`);
    status = 'stopping';
    if (timerId) {
      clearInterval(timerId);
      timerId = null;
    }
    checkCompletion();
    return;
  }
  
  const elapsedMs = now - startTime;
  const targetSentCount = Math.floor((elapsedMs / rateUnitMs) * rateValue);
  
  while (totalSent < targetSentCount && totalSent < maxRequestsToSent) {
    totalSent++;
    primaryQueue.push({
      id: totalSent,
      config: cloneConfig(activeRequestConfig),
      retryCount: 0
    });
  }
  
  processQueue();
}

function checkCompletion() {
  const isPendingGeneration = timerId !== null;
  const hasPendingPrimary = primaryQueue.length > 0;
  const hasPendingRetries = retryQueue.length > 0 || pendingRetryTimeouts.size > 0;
  const hasActivePrimary = concurrencyActive > 0;
  const hasActiveRetries = concurrencyRetriesActive > 0;
  
  if (!isPendingGeneration && !hasPendingPrimary && !hasPendingRetries && !hasActivePrimary && !hasActiveRetries) {
    if (isRunning) {
      isRunning = false;
      status = 'idle';
      logMessage('system', 'success', `Fluxo encerrado. Sucessos: ${totalSuccess} | Falhas Finais: ${totalFailed} | Tentativas efetuadas: ${totalRetries}`);
      broadcast('stats', getStats());
    }
  }
}

// Start dispatcher
function startDispatcher(config) {
  if (isRunning) return false;
  
  try {
    fs.writeFileSync(LOG_FILE_PATH, '');
  } catch (err) {
    console.error('Falha ao truncar arquivo de log:', err);
  }
  
  if (config.mode === 'curl') {
    activeRequestConfig = parseCurl(config.curl);
  } else {
    activeRequestConfig = {
      url: config.url,
      method: config.method,
      headers: config.headers || {},
      body: config.body || null,
      insecure: !!config.insecure
    };
  }
  
  if (!activeRequestConfig.url) {
    throw new Error('URL inválida ou não detectada no comando/configurações da requisição.');
  }
  
  activePreRequestScript = config.preRequestScript || '';
  activePostResponseScript = config.postResponseScript || '';
  
  globalVariables = {};
  status = 'running';
  isRunning = true;
  totalSent = 0;
  totalSuccess = 0;
  totalFailed = 0;
  totalRetries = 0;
  primaryQueue = [];
  retryQueue = [];
  concurrencyActive = 0;
  concurrencyRetriesActive = 0;
  logs.length = 0; // Reset logs
  
  for (const timeoutId of pendingRetryTimeouts) {
    clearTimeout(timeoutId);
  }
  pendingRetryTimeouts.clear();
  
  // Parse Duration
  const durVal = parseFloat(config.durationValue);
  const durUnit = config.durationUnit;
  let durMs = durVal * 1000;
  if (durUnit === 'minutes') durMs = durVal * 60 * 1000;
  else if (durUnit === 'hours') durMs = durVal * 60 * 60 * 1000;
  totalDurationMs = durMs;
  
  // Parse Rate
  rateValue = parseInt(config.rateValue, 10);
  rateUnit = config.rateUnit;
  rateUnitMs = rateUnit === 'second' ? 1000 : 60000;
  
  const intervalMs = rateUnitMs / rateValue;
  maxRequestsToSent = Math.floor(totalDurationMs / intervalMs);
  
  startTime = Date.now();
  endTime = startTime + totalDurationMs;
  
  logMessage('system', 'info', `Arquivo de log reiniciado em ${LOG_FILE_PATH}`);
  logMessage('system', 'info', `Fluxo Iniciado: Frequência de ${rateValue} req/${rateUnit === 'second' ? 'seg' : 'min'}. Duração total: ${durVal} ${durUnit}. Total planejado: ${maxRequestsToSent} requisições.`);
  
  timerId = setInterval(() => {
    tick();
  }, 10);
  
  return true;
}

// Stop dispatcher gracefully
function stopDispatcher() {
  if (!isRunning) return;
  
  logMessage('system', 'warning', `Comando de parada recebido. Esvaziando filas de envio...`);
  
  if (timerId) {
    clearInterval(timerId);
    timerId = null;
  }
  
  primaryQueue = [];
  retryQueue = [];
  for (const timeoutId of pendingRetryTimeouts) {
    clearTimeout(timeoutId);
  }
  pendingRetryTimeouts.clear();
  
  status = 'stopping';
  
  if (concurrencyActive === 0 && concurrencyRetriesActive === 0) {
    isRunning = false;
    status = 'idle';
    logMessage('system', 'info', `Serviço pausado. Filas limpas.`);
  } else {
    logMessage('system', 'info', `Aguardando a conclusão de ${concurrencyActive + concurrencyRetriesActive} conexões ativas...`);
  }
  
  broadcast('stats', getStats());
}

// REST API// Endpoint: Single Unitary Request
app.post('/api/send-single', async (req, res) => {
  const config = req.body;
  const unitEnvVars = config.envVars || {};
  const unitGlobalVars = config.globalVars || {};
  let preScriptOutput = [];
  let postScriptOutput = [];

  const tempLogMessage = (type, level, msg, id) => {
    if (msg.includes('Pre-Script')) preScriptOutput.push(msg);
    else postScriptOutput.push(msg);
  };
  
  // Hack to capture logs from the unitary script without broadcasting to SSE
  const originalLogMessage = logMessage;
  logMessage = tempLogMessage;

  // Inject Pre-request Script
  if (config.preRequestScript) {
    try {
      const pmGlobal = createPmContext(config, null, unitEnvVars, unitGlobalVars, 'UNIT');
      const sandbox = { pm: pmGlobal, console: { log: pmGlobal.log } };
      vm.createContext(sandbox);
      vm.runInContext(config.preRequestScript, sandbox, { timeout: 1000 });
      
      config.url = pmGlobal.request.url;
      config.method = pmGlobal.request.method;
      config.headers = pmGlobal.request.headers;
      config.body = pmGlobal.request.body;
    } catch(err) {
      preScriptOutput.push('Pre-script Error: ' + err.message);
    }
  }

  // Resolve templates for url, headers, and body
  const finalVars = { ...unitGlobalVars, ...unitEnvVars };
  const resolvedUrl = resolveTemplates(config.url || '', finalVars);
  const resolvedBody = config.body ? resolveTemplates(config.body, finalVars) : undefined;
  
  const resolvedHeaders = {};
  if (config.headers) {
    for (const [k, v] of Object.entries(config.headers)) {
      resolvedHeaders[resolveTemplates(k, finalVars)] = resolveTemplates(v, finalVars);
    }
  }

  // Retira a dependência do axios, usando a função makeRequest nativa (http/https)
  const reqConfig = {
    method: config.method,
    url: resolvedUrl,
    headers: resolvedHeaders,
    body: resolvedBody,
    insecure: !!config.insecure
  };

  // Determine whether to follow redirects (default: true for backward compat)
  const followRedirects = config.followRedirects !== undefined ? config.followRedirects : true;

  const startTimeMs = Date.now();
  try {
    const response = await makeRequest(reqConfig, [], followRedirects);
    const durationMs = Date.now() - startTimeMs;
    
    // Parse body as JSON if possible for frontend compatibility
    let parsedBody = response.body;
    try { parsedBody = JSON.parse(response.body); } catch(e) {}
    
    // Inject Post-response Script
    if (config.postResponseScript) {
      try {
        const fakeResObj = { statusCode: response.statusCode, headers: response.headers, body: response.body };
        const pmGlobal = createPmContext(config, fakeResObj, unitEnvVars, unitGlobalVars, 'UNIT');
        const sandbox = { pm: pmGlobal, console: { log: pmGlobal.log } };
        vm.createContext(sandbox);
        vm.runInContext(config.postResponseScript, sandbox, { timeout: 1000 });
      } catch(err) {
        postScriptOutput.push('Post-script Error: ' + err.message);
      }
    }
    
    logMessage = originalLogMessage; // Restore logger
    
    const size = response.body ? Buffer.byteLength(response.body, 'utf8') : 0;
    
    // Save target origin for transparent proxy preview
    // Use final URL from redirectChain if redirects were followed
    const redirectChain = response.redirectChain || [];
    let finalUrl = config.url;
    if (redirectChain.length > 0) {
      finalUrl = redirectChain[redirectChain.length - 1].url;
      // Store cookies from all redirect hops for the catch-all proxy
      for (const hop of redirectChain) {
        if (hop.headers && hop.headers['Set-Cookie']) {
          try {
            const origin = new URL(hop.url).origin;
            const cookies = Array.isArray(hop.headers['Set-Cookie']) ? hop.headers['Set-Cookie'] : [hop.headers['Set-Cookie']];
            const cookieStr = cookies.map(c => c.split(';')[0]).join('; ');
            if (cookieStr) {
              global.proxyCookies[origin] = global.proxyCookies[origin]
                ? global.proxyCookies[origin] + '; ' + cookieStr
                : cookieStr;
            }
          } catch(e) {}
        }
      }
    }
    const isHtml = typeof response.body === 'string' && (response.body.toLowerCase().includes('<!doctype') || response.body.toLowerCase().includes('<html'));
    if (isHtml) {
       try { global.previewTarget = new URL(finalUrl).origin; } catch(e) {}
    }
    
    res.json({
      success: true, status: response.statusCode, time: durationMs, size: size,
      headers: response.headers, body: parsedBody,
      timing: response.timing || null,
      redirectChain: response.redirectChain || [],
      preScriptLogs: preScriptOutput, postScriptLogs: postScriptOutput,
      mutatedEnv: unitEnvVars, mutatedGlobals: unitGlobalVars
    });
  } catch (err) {
    const durationMs = Date.now() - startTimeMs;
    logMessage = originalLogMessage;
    res.json({
      success: false, status: 0, time: durationMs, size: 0,
      headers: {}, body: err.message,
      preScriptLogs: preScriptOutput, postScriptLogs: [],
      mutatedEnv: unitEnvVars, mutatedGlobals: unitGlobalVars
    });
  }
});

// Endpoint: Iniciar disparos (Load Test)
app.post('/api/start', (req, res) => {
  try {
    const config = req.body;
    if (!config.durationUnit || !config.durationValue || !config.rateUnit || !config.rateValue) {
      return res.status(400).json({ error: 'Configuração incompleta. Certifique-se de preencher todos os campos.' });
    }
    
    const started = startDispatcher(config);
    if (started) {
      if (config.variables && typeof config.variables === 'object') {
        globalVariables = { ...config.variables };
      }
      return res.json({ message: 'Envios iniciados com sucesso.', stats: getStats() });
    } else {
      return res.status(400).json({ error: 'O disparador já está em execução.' });
    }
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

app.post('/api/stop', (req, res) => {
  try {
    if (!isRunning) {
      return res.status(400).json({ error: 'O disparador não está ativo.' });
    }
    stopDispatcher();
    return res.json({ message: 'Processo de interrupção iniciado.', stats: getStats() });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

app.post('/api/shutdown', (req, res) => {
  logMessage('system', 'error', 'Recebido comando de Desligamento do Servidor. Encerrando processo...');
  res.json({ message: 'Servidor sendo finalizado.' });
  
  setTimeout(() => {
    process.exit(0);
  }, 1000);
});

app.get('/api/status', (req, res) => {
  res.json({ stats: getStats(), logs });
});

// Storage Endpoints
app.get('/api/workspaces', (req, res) => {
  try {
    const data = fs.readFileSync(WORKSPACES_CONFIG, 'utf8');
    res.json(JSON.parse(data));
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/workspaces', (req, res) => {
  try {
    const workspaces = req.body;
    fs.writeFileSync(WORKSPACES_CONFIG, JSON.stringify(workspaces, null, 2));
    
    // Ensure all directories exist
    workspaces.forEach(ws => {
      const dir = path.join(WORKSPACES_DIR, ws.id);
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir);
        fs.writeFileSync(path.join(dir, 'collections.json'), JSON.stringify([]));
        fs.writeFileSync(path.join(dir, 'environments.json'), JSON.stringify({ globals: {}, environments: [] }));
      }
    });
    
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/collections', (req, res) => {
  try {
    const wsDir = getWorkspaceDir(req);
    const file = path.join(wsDir, 'collections.json');
    if (!fs.existsSync(file)) return res.json([]);
    const data = fs.readFileSync(file, 'utf8');
    res.json(JSON.parse(data));
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/collections', (req, res) => {
  try {
    const wsDir = getWorkspaceDir(req);
    const file = path.join(wsDir, 'collections.json');
    if (!fs.existsSync(wsDir)) fs.mkdirSync(wsDir, { recursive: true });
    fs.writeFileSync(file, JSON.stringify(req.body, null, 2));
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/environments', (req, res) => {
  try {
    const wsDir = getWorkspaceDir(req);
    const file = path.join(wsDir, 'environments.json');
    if (!fs.existsSync(file)) return res.json({ globals: {}, environments: [] });
    const data = fs.readFileSync(file, 'utf8');
    res.json(JSON.parse(data));
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/environments', (req, res) => {
  try {
    const wsDir = getWorkspaceDir(req);
    const file = path.join(wsDir, 'environments.json');
    if (!fs.existsSync(wsDir)) fs.mkdirSync(wsDir, { recursive: true });
    fs.writeFileSync(file, JSON.stringify(req.body, null, 2));
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ==========================================
// ==========================================
// ==========================================
// gRPC PROXY ENDPOINT (3.3 - Conditional)
// ==========================================
let grpcAvailable = false;
let grpcClientCache = {};

try {
  const grpc = require('@grpc/grpc-js');
  const protoLoader = require('@grpc/proto-loader');
  grpcAvailable = true;
} catch(e) {
  console.log('[gRPC] Módulo não instalado. Execute install-deps.bat para habilitar.');
}

app.post('/api/grpc-proxy', (req, res) => {
  if (!grpcAvailable) {
    return res.status(501).json({ error: 'gRPC não está disponível. Execute install-deps.bat para instalar as dependências (@grpc/grpc-js, @grpc/proto-loader).' });
  }
  try {
    const { url, service, method, protoDefinition, requestPayload } = req.body;
    if (!url || !service || !method) {
      return res.status(400).json({ error: 'URL, service e method são obrigatórios.' });
    }
    
    const grpc = require('@grpc/grpc-js');
    const protoLoader = require('@grpc/proto-loader');
    
    // Parse proto definition inline
    const packageDefinition = protoLoader.loadSync(protoDefinition || 'syntax = "proto3"; service Empty {}', {
      keepCase: true,
      longs: String,
      enums: String,
      defaults: true,
      oneofs: true
    });
    
    const proto = grpc.loadPackageDefinition(packageDefinition);
    
    if (!proto[service]) {
      return res.status(400).json({ error: `Serviço '${service}' não encontrado no proto. Serviços disponíveis: ${Object.keys(proto).join(', ')}` });
    }
    
    const client = new proto[service](url, grpc.credentials.createInsecure());
    const deadline = new Date();
    deadline.setSeconds(deadline.getSeconds() + 10);
    
    client[method](requestPayload || {}, { deadline }, (err, response) => {
      if (err) {
        return res.json({ error: err.message, code: err.code });
      }
      res.json({ result: response });
    });
  } catch(err) {
    res.status(500).json({ error: err.message });
  }
});

// ==========================================
// MQTT PROXY ENDPOINT (3.4 - Conditional)
// ==========================================
let mqttAvailable = false;

try {
  const mqtt = require('mqtt');
  mqttAvailable = true;
} catch(e) {
  console.log('[MQTT] Módulo não instalado. Execute install-deps.bat para habilitar.');
}

app.post('/api/mqtt-proxy', (req, res) => {
  if (!mqttAvailable) {
    return res.status(501).json({ error: 'MQTT não está disponível. Execute install-deps.bat para instalar a dependência (mqtt).' });
  }
  try {
    const { broker, topic, message, action } = req.body;
    if (!broker) {
      return res.status(400).json({ error: 'URL do broker MQTT é obrigatória.' });
    }
    
    const mqtt = require('mqtt');
    const client = mqtt.connect(broker, { connectTimeout: 5000 });
    
    const timeout = setTimeout(() => {
      client.end(true);
      return res.status(408).json({ error: 'Timeout na conexão MQTT.' });
    }, 8000);
    
    client.on('connect', () => {
      clearTimeout(timeout);
      
      if (action === 'publish' && topic && message) {
        client.publish(topic, message, {}, (err) => {
          client.end();
          if (err) return res.json({ error: err.message });
          res.json({ result: `Publicado em "${topic}": ${message}` });
        });
      } else if (action === 'subscribe' && topic) {
        const messages = [];
        client.subscribe(topic, (err) => {
          if (err) {
            client.end();
            return res.json({ error: err.message });
          }
        });
        client.on('message', (t, msg) => {
          messages.push({ topic: t, message: msg.toString() });
          if (messages.length >= 5) {
            client.end();
            res.json({ result: messages });
          }
        });
        // Timeout para retornar o que foi coletado
        setTimeout(() => {
          client.end();
          if (messages.length > 0) res.json({ result: messages });
          else res.json({ result: [], warning: 'Nenhuma mensagem recebida em 3s.' });
        }, 3000);
      } else {
        client.end();
        res.json({ result: 'Conectado com sucesso ao broker MQTT!', broker });
      }
    });
    
    client.on('error', (err) => {
      clearTimeout(timeout);
      client.end(true);
      res.status(500).json({ error: 'Erro MQTT: ' + err.message });
    });
  } catch(err) {
    res.status(500).json({ error: err.message });
  }
});

// GRAPHQL PROXY ENDPOINT
// ==========================================
app.post('/api/graphql-proxy', (req, res) => {
  try {
    const { url, query, variables } = req.body;
    if (!url || !query) {
      return res.status(400).json({ error: 'URL e query são obrigatórios.' });
    }
    
    const parsedUrl = new URL(url);
    const isHttps = parsedUrl.protocol === 'https:';
    const client = isHttps ? https : http;
    
    const payload = JSON.stringify({ query, variables });
    
    const options = {
      method: 'POST',
      hostname: parsedUrl.hostname,
      port: parsedUrl.port || (isHttps ? 443 : 80),
      path: parsedUrl.pathname + parsedUrl.search,
      headers: {
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(payload),
        'Accept': 'application/json'
      },
      rejectUnauthorized: false,
      timeout: 15000
    };
    
    const proxyReq = client.request(options, (proxyRes) => {
      let body = '';
      proxyRes.on('data', chunk => body += chunk);
      proxyRes.on('end', () => {
        try {
          const json = JSON.parse(body);
          res.json({ status: proxyRes.statusCode, headers: proxyRes.headers, body: json });
        } catch(e) {
          res.json({ status: proxyRes.statusCode, headers: proxyRes.headers, body: body });
        }
      });
    });
    
    proxyReq.on('error', (err) => {
      res.status(500).json({ error: 'Erro na requisição GraphQL: ' + err.message });
    });
    
    proxyReq.write(payload);
    proxyReq.end();
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ==========================================
// DYNAMIC MOCK SERVER (6.3 - Record Response)
// ==========================================
let recordedResponses = {}; // { workspaceId: { pathAndMethod: { status, headers, body } } }

app.post('/api/mock-record', (req, res) => {
  try {
    const { workspaceId, method, path, status, headers, body } = req.body;
    if (!workspaceId || !method || !path) {
      return res.status(400).json({ error: 'workspaceId, method e path são obrigatórios.' });
    }
    if (!recordedResponses[workspaceId]) recordedResponses[workspaceId] = {};
    const key = `${method}:${path}`;
    recordedResponses[workspaceId][key] = { status: status || 200, headers: headers || {}, body: body || '', recordedAt: new Date().toISOString() };
    res.json({ success: true, message: `Mock gravado para ${method} ${path}` });
  } catch(err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/mock-recorded/:workspaceId', (req, res) => {
  const { workspaceId } = req.params;
  const records = recordedResponses[workspaceId] || {};
  res.json(Object.entries(records).map(([key, val]) => ({ key, method: key.split(':')[0], path: key.split(':').slice(1).join(':'), status: val.status, recordedAt: val.recordedAt })));
});

app.delete('/api/mock-recorded/:workspaceId', (req, res) => {
  const { workspaceId } = req.params;
  delete recordedResponses[workspaceId];
  res.json({ success: true });
});

// Override Mock Server to check recorded responses first
const origMockHandler = app._router && app._router.stack;
// Instead, enhance the existing mock endpoint to check recorded responses
// We'll inject recorded responses into the mock matching logic

// MOCK SERVER ENDPOINT (WILDCARD)
// ==========================================
app.all('/api/mock/:workspaceId/*', (req, res) => {
  const { workspaceId } = req.params;
  const mockPath = req.params[0]; // the * part
  
  const wsDir = path.join(WORKSPACES_DIR, workspaceId);
  const colFile = path.join(wsDir, 'collections.json');
  
  if (!fs.existsSync(colFile)) {
    return res.status(404).json({ error: `Workspace '${workspaceId}' não encontrado para o Mock Server.` });
  }
  
  try {
    const collections = JSON.parse(fs.readFileSync(colFile, 'utf8'));
    
    // Flatten all requests
    const requests = [];
    function extractReqs(tree) {
      tree.forEach(node => {
        if (node.type === 'request' && node.config.mockEnabled) requests.push(node);
        else if (node.children) extractReqs(node.children);
      });
    }
    extractReqs(collections);
    
    // Find matching route
    const reqMethod = req.method.toUpperCase();
    const searchPath = '/' + mockPath;
    
    const matchedReq = requests.find(r => {
      if (r.config.method.toUpperCase() !== reqMethod) return false;
      // Compare path (ignoring query strings and hostname)
      try {
        const routeUrl = new URL(r.config.url.startsWith('http') ? r.config.url : 'http://localhost' + r.config.url);
        return routeUrl.pathname === searchPath;
      } catch(e) {
        // Fallback for simple string comparison
        return r.config.url.split('?')[0].endsWith(searchPath);
      }
    });
    
    if (matchedReq) {
      const mockStatus = parseInt(matchedReq.config.mockStatus, 10) || 200;
      let mockBody = matchedReq.config.mockBody || '';
      
      res.setHeader('X-Mock-Server', 'true');
      res.setHeader('X-Mock-Request-Id', matchedReq.id);
      res.setHeader('X-Mock-Request-Name', matchedReq.name);
      
      try {
        const jsonBody = JSON.parse(mockBody);
        return res.status(mockStatus).json(jsonBody);
      } catch(e) {
        return res.status(mockStatus).send(mockBody);
      }
    } else {
      return res.status(404).json({ 
        error: 'Nenhuma rota Mock configurada encontrou match.', 
        attempted_method: reqMethod, 
        attempted_path: searchPath,
        available_mocks: requests.map(r => `${r.config.method} ${r.config.url}`)
      });
    }
    
  } catch (err) {
    return res.status(500).json({ error: 'Falha interna no Mock Server: ' + err.message });
  }
});



// ==========================================
// FASE 7.1: SETTINGS ENDPOINT
// ==========================================
const SETTINGS_FILE = path.join(DATA_DIR, 'settings.json');
const DEFAULT_SETTINGS = {
  server: { port: 3000, host: '127.0.0.1' },
  http: { timeout: 10000, maxRedirects: 5, sslVerify: true, userAgent: 'Postman-Dispatcher/4.0' },
  proxy: { http: '', https: '', socks: '', auth: '' },
  loadTest: { maxConcurrency: 200, maxRetries: 3, retryDelay: 1000 },
  ui: { theme: 'dark', fontSize: 'medium', sidebarWidth: 280, autoSaveInterval: 5000 },
  ai: { provider: 'openai', apiKey: '', model: 'gpt-4o-mini', maxTokens: 4096, baseUrl: '' }
};

if (!fs.existsSync(SETTINGS_FILE)) {
  fs.writeFileSync(SETTINGS_FILE, JSON.stringify(DEFAULT_SETTINGS, null, 2));
}

app.get('/api/settings', (req, res) => {
  try {
    const data = JSON.parse(fs.readFileSync(SETTINGS_FILE, 'utf8'));
    // Never send API key to frontend
    const safeData = JSON.parse(JSON.stringify(data));
    if (safeData.ai) safeData.ai.apiKey = '••••••••';
    res.json(safeData);
  } catch(err) { res.status(500).json({ error: err.message }); }
});

app.post('/api/settings', (req, res) => {
  try {
    const newSettings = req.body;
    // Preserve API key if not provided (masked)
    const existing = JSON.parse(fs.readFileSync(SETTINGS_FILE, 'utf8'));
    if (newSettings.ai && newSettings.ai.apiKey === '••••••••') {
      newSettings.ai.apiKey = existing.ai?.apiKey || '';
    }
    fs.writeFileSync(SETTINGS_FILE, JSON.stringify({ ...existing, ...newSettings }, null, 2));
    res.json({ success: true });
  } catch(err) { res.status(500).json({ error: err.message }); }
});

// ==========================================
// FASE 7.2: AI CHAT ENDPOINT
// ==========================================
app.post('/api/ai/chat', async (req, res) => {
  try {
    const { provider, messages, context } = req.body;
    if (!messages || !Array.isArray(messages)) {
      return res.status(400).json({ error: 'messages array é obrigatório.' });
    }
    
    const settings = JSON.parse(fs.readFileSync(SETTINGS_FILE, 'utf8'));
    const aiConfig = settings.ai || {};
    
    const config = {
      apiKey: aiConfig.apiKey,
      model: aiConfig.model || 'gpt-4o-mini',
      maxTokens: aiConfig.maxTokens || 4096,
      baseUrl: aiConfig.baseUrl || undefined
    };
    
    const selectedProvider = provider || aiConfig.provider || 'openai';
    
    if (!config.apiKey && selectedProvider !== 'ollama') {
      return res.status(400).json({ error: 'API Key não configurada. Vá em Settings > AI para configurar.' });
    }
    
    // Build system prompt with context
    let systemMsg = 'Você é um assistente de API testing integrado ao Postman Dispatcher.';
    if (context) {
      systemMsg += '\n\nContexto atual:\n' + JSON.stringify(context, null, 2);
      systemMsg += '\n\nResponda de forma útil e direta. Se for gerar código, use o formato apropriado.';
    }
    
    const fullMessages = [{ role: 'system', content: systemMsg }, ...messages];
    
    const response = await aiChat(selectedProvider, fullMessages, config);
    res.json({ response, provider: selectedProvider, model: config.model });
  } catch(err) {
    res.status(500).json({ error: err.message });
  }
});

// SSE Server Event endpoint
app.get('/api/events', (req, res) => {
  res.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache',
    'Connection': 'keep-alive',
    'X-Accel-Buffering': 'no'
  });
  
  res.write(`event: stats\ndata: ${JSON.stringify(getStats())}\n\n`);
  res.write(`event: initialLogs\ndata: ${JSON.stringify(logs)}\n\n`);
  
  sseClients.add(res);
  
  req.on('close', () => {
    sseClients.delete(res);
  });
});

// ==========================================
// CATCH-ALL: Transparent Proxy for Preview Iframe
// This intercepts any 404 Not Found (e.g., Next.js absolute paths /_next/...)
// and proxies them to the last known Preview target.
// ==========================================
app.all('*', (req, res) => {
  if (!global.previewTarget) {
      return res.status(404).send('Not Found');
  }
  
  try {
    const targetUrl = global.previewTarget + req.originalUrl;
    
    const headers = { ...req.headers };
    delete headers.host;
    delete headers.origin;
    delete headers.referer;
    
    const client = targetUrl.startsWith('https') ? https : http;
    const reqOptions = {
        method: req.method,
        headers: headers,
        rejectUnauthorized: false
    };
    
    // Inject session cookies if stored for this target
    const targetOrigin = new URL(targetUrl).origin;
    if (global.proxyCookies[targetOrigin]) {
      const existingCookie = reqOptions.headers['Cookie'] || reqOptions.headers['cookie'] || '';
      reqOptions.headers['Cookie'] = existingCookie
        ? existingCookie + '; ' + global.proxyCookies[targetOrigin]
        : global.proxyCookies[targetOrigin];
    }

    const proxyReq = client.request(targetUrl, reqOptions, (proxyRes) => {
        for (const [key, value] of Object.entries(proxyRes.headers)) {
            if (!['access-control-allow-origin', 'content-security-policy', 'x-frame-options', 'transfer-encoding'].includes(key.toLowerCase())) {
                res.setHeader(key, value);
            }
        }
        res.setHeader('Access-Control-Allow-Origin', '*');
        res.status(proxyRes.statusCode || 200);
        proxyRes.pipe(res);
    });
    
    proxyReq.on('error', (e) => {
        res.status(500).send('Proxy error: ' + e.message);
    });
    
    if (['POST', 'PUT', 'PATCH'].includes(req.method)) {
        req.pipe(proxyReq);
    } else {
        proxyReq.end();
    }
  } catch (err) {
    res.status(500).send('Proxy error: ' + err.message);
  }
});

// Start listening
app.listen(PORT, () => {
  console.log(`===================================================`);
  console.log(` Servidor disparador rodando na porta ${PORT}`);
  console.log(` Acesse: http://localhost:${PORT}`);
  console.log(`===================================================`);
});
