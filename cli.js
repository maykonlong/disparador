#!/usr/bin/env node
/**
 * Dispatcher CLI — Postman Dispatcher Command Line Tool
 * 
 * Uso:
 *   node cli.js run collection.json [--env env.json] [--delay 100] [--iterations 5] [--report json] [--output ./results/]
 * 
 * Inspirado no Newman (Postman) e Bruno CLI.
 */

const http = require('http');
const fs = require('fs');
const path = require('path');

// Parse CLI arguments
const args = process.argv.slice(2);
const command = args[0]; // 'run'

if (!command || command === '--help' || command === '-h') {
  console.log(`
Dispatcher CLI — Postman Dispatcher v4.0

USO:
  node cli.js run <collection.json> [opções]

OPÇÕES:
  --env <file.json>       Arquivo de environment (opcional)
  --delay <ms>            Delay entre requests em ms (default: 0)
  --iterations <n>        Número de iterações (default: 1)
  --report <formato>      Formato do relatório: json, html, junit (default: json)
  --output <dir>          Diretório de saída para relatórios (default: ./)
  --help, -h              Exibe esta ajuda

EXEMPLOS:
  node cli.js run minha-collection.json
  node cli.js run suite.json --env prod.json --delay 200 --iterations 10 --report html

EXIT CODES:
  0 = todos os testes passaram
  1 = falhas encontradas
  2 = erro de execução
` );
  process.exit(0);
}

const collectionFile = args[1];
if (!collectionFile) {
  console.error('[ERRO] Arquivo de collection é obrigatório.');
  process.exit(2);
}

const getArg = (flag, fallback) => {
  const idx = args.indexOf(flag);
  return idx > -1 && idx + 1 < args.length ? args[idx + 1] : fallback;
};

const envFile = getArg('--env', null);
const delayMs = parseInt(getArg('--delay', '0'), 10);
const iterations = parseInt(getArg('--iterations', '1'), 10);
const reportFormat = getArg('--report', 'json');
const outputDir = getArg('--output', './');

// Load collection
let collection;
try {
  const collectionPath = path.resolve(collectionFile);
  if (!fs.existsSync(collectionPath)) {
    console.error(`[ERRO] Arquivo não encontrado: ${collectionPath}`);
    process.exit(2);
  }
  collection = JSON.parse(fs.readFileSync(collectionPath, 'utf8'));
  // Accept both formats: raw array tree or workspace export
  if (collection.collections) collection = collection.collections;
} catch (err) {
  console.error(`[ERRO] Falha ao ler collection: ${err.message}`);
  process.exit(2);
}

// Load environment
let environment = {};
if (envFile) {
  try {
    const envPath = path.resolve(envFile);
    if (!fs.existsSync(envPath)) {
      console.warn(`[AVISO] Arquivo de env não encontrado: ${envPath}. Continuando sem environment.`);
    } else {
      const envData = JSON.parse(fs.readFileSync(envPath, 'utf8'));
      if (envData.environments && envData.environments.length > 0) {
        environment = envData.environments[0].vars || {};
      } else if (envData.globals) {
        environment = envData.globals;
      } else {
        environment = envData;
      }
    }
  } catch (err) {
    console.warn(`[AVISO] Falha ao ler environment: ${err.message}`);
  }
}

// Flatten collection tree into requests
function flattenTree(tree) {
  const requests = [];
  tree.forEach(node => {
    if (node.type === 'request') requests.push(node);
    if (node.children) requests.push(...flattenTree(node.children));
  });
  return requests;
}

const requests = flattenTree(Array.isArray(collection) ? collection : [collection]);
if (requests.length === 0) {
  console.error('[ERRO] Nenhuma request encontrada na collection.');
  process.exit(2);
}

console.log(`\n⚡ Dispatcher CLI v4.0`);
console.log(`📁 Collection: ${collectionFile}`);
console.log(`📊 Requests: ${requests.length}`);
console.log(`🔄 Iterações: ${iterations}`);
console.log(`⏱️  Delay: ${delayMs}ms`);
console.log(`📄 Report: ${reportFormat}`);
if (envFile) console.log(`🌍 Environment: ${envFile}`);
console.log(`───────────────────────────────────────\n`);

// Execute requests via local API
const API_HOST = '127.0.0.1';
const API_PORT = 3000;

function sendRequest(reqNode) {
  return new Promise((resolve, reject) => {
    const config = reqNode.config;
    const payload = JSON.stringify({
      method: config.method,
      url: config.url,
      headers: config.headers || {},
      body: config.body || '',
      insecure: !!config.insecure,
      variables: { ...environment },
      globalVars: { ...environment },
      envVars: {}
    });
    
    const req = http.request({
      hostname: API_HOST,
      port: API_PORT,
      path: '/api/send-single',
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(payload) }
    }, (res) => {
      let body = '';
      res.on('data', chunk => body += chunk);
      res.on('end', () => {
        try {
          resolve(JSON.parse(body));
        } catch(e) {
          reject(new Error(`Resposta inválida do servidor: ${body.substring(0, 100)}`));
        }
      });
    });
    
    req.on('error', (err) => reject(err));
    req.write(payload);
    req.end();
  });
}

async function run() {
  const results = [];
  let passed = 0;
  let failed = 0;
  const startTime = Date.now();
  
  for (let i = 0; i < iterations; i++) {
    console.log(`\n>> ITERAÇÃO ${i + 1}/${iterations}`);
    
    for (const reqNode of requests) {
      const name = reqNode.name || 'Unnamed Request';
      process.stdout.write(`  🚀 ${name} ... `);
      
      try {
        if (delayMs > 0) await new Promise(r => setTimeout(r, delayMs));
        const data = await sendRequest(reqNode);
        const ok = data.status >= 200 && data.status < 300;
        
        if (ok) { passed++; process.stdout.write(`✅ ${data.status} (${data.time}ms)\n`); }
        else { failed++; process.stdout.write(`❌ ${data.status} (${data.time}ms)\n`); }
        
        results.push({
          name,
          status: data.status,
          time: data.time,
          passed: ok,
          iteration: i + 1
        });
      } catch (err) {
        failed++;
        process.stdout.write(`❌ ERRO: ${err.message}\n`);
        results.push({ name, status: 0, time: 0, passed: false, error: err.message, iteration: i + 1 });
      }
    }
  }
  
  const totalTime = Date.now() - startTime;
  
  console.log(`\n───────────────────────────────────────`);
  console.log(`✅ Passed: ${passed}  ❌ Failed: ${failed}  📊 Total: ${results.length}`);
  console.log(`⏱️  Tempo total: ${(totalTime / 1000).toFixed(1)}s`);
  console.log(`───────────────────────────────────────\n`);
  
  // Generate report
  const reportData = {
    timestamp: new Date().toISOString(),
    summary: { passed, failed, total: results.length, durationMs: totalTime },
    results
  };
  
  const reportDir = path.resolve(outputDir);
  if (!fs.existsSync(reportDir)) fs.mkdirSync(reportDir, { recursive: true });
  
  if (reportFormat === 'json') {
    const filepath = path.join(reportDir, `report-${Date.now()}.json`);
    fs.writeFileSync(filepath, JSON.stringify(reportData, null, 2));
    console.log(`📄 Relatório salvo: ${filepath}`);
  } else if (reportFormat === 'html') {
    const html = `<!DOCTYPE html><html><head><meta charset="UTF-8"><title>Test Report</title>
<style>body{font-family:sans-serif;background:#1a1a2e;color:#e0e0e0;padding:20px;}
.pass{color:#4caf50;}.fail{color:#f44336;}.card{background:#16213e;padding:12px;margin:8px 0;border-radius:8px;border-left:4px solid #6366f1;}
</style></head><body><h1>Dispatcher CLI Report</h1>
<p>✅ ${passed} / ❌ ${failed} / 📊 ${results.length}</p>
${results.map(t => `<div class="card"><strong>${t.name}</strong> — <span class="${t.passed ? 'pass' : 'fail'}">${t.status}</span></div>`).join('')}
</body></html>`;
    const filepath = path.join(reportDir, `report-${Date.now()}.html`);
    fs.writeFileSync(filepath, html);
    console.log(`📄 Relatório salvo: ${filepath}`);
  } else if (reportFormat === 'junit') {
    let xml = `<?xml version="1.0"?><testsuites><testsuite name="Dispatcher CLI" tests="${results.length}" failures="${failed}">`;
    results.forEach(t => {
      xml += `<testcase name="${t.name}" time="${(t.time/1000).toFixed(3)}">${!t.passed ? `<failure message="Status: ${t.status}"/>` : ''}</testcase>`;
    });
    xml += '</testsuite></testsuites>';
    const filepath = path.join(reportDir, `report-${Date.now()}.xml`);
    fs.writeFileSync(filepath, xml);
    console.log(`📄 Relatório salvo: ${filepath}`);
  }
  
  // Exit code
  process.exit(failed > 0 ? 1 : 0);
}

run().catch(err => {
  console.error(`[ERRO FATAL] ${err.message}`);
  process.exit(2);
});