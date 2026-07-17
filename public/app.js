// Global State Variables
let currentStats = null;
let lastTotalSent = 0;
let lastTotalSuccess = 0;
let sseSource = null;
let allLogsArray = [];
let activeFilter = 'all';

// State: Postman Collections & Environments
let collectionsData = []; // Now an Array of Tree Nodes
let activeRequestId = null; // Tracks currently editing request
let activeContextNodeId = null;

let envData = { globals: {}, environments: [] }; 
let currentEnvIndex = parseInt(localStorage.getItem('pm_env_index'));
if (isNaN(currentEnvIndex)) currentEnvIndex = -1;

// Util
function generateId() { return Math.random().toString(36).substr(2, 9); }

// JSON Syntax Highlighter (colorizes JSON for Pretty tab)
function syntaxHighlight(json) {
  json = json.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  return json.replace(
    /("(\\u[a-zA-Z0-9]{4}|\\[^u]|[^\\"])*"(\s*:)?|\b(true|false|null)\b|-?\d+(?:\.\d*)?(?:[eE][+\-]?\d+)?)/g,
    function (match) {
      let cls = 'color: #c792ea;'; // number
      if (/^"/.test(match)) {
        if (/:$/.test(match)) {
          cls = 'color: #82aaff;'; // key
        } else {
          cls = 'color: #c3e88d;'; // string
        }
      } else if (/true|false/.test(match)) {
        cls = 'color: #ff5370;'; // boolean
      } else if (/null/.test(match)) {
        cls = 'color: #ff5370;'; // null
      }
      return '<span style="' + cls + '">' + match + '</span>';
    }
  );
}

// HTML Pretty Formatter (indents HTML tags for readability, like ApiDog)
function formatHtml(html) {
  var NL = String.fromCharCode(10);
  var result = [];
  var indent = 0;
  var tab = '  ';
  var tokens = html.replace(/>\s*</g, '>' + NL + '<').split(NL);
  for (var i = 0; i < tokens.length; i++) {
    var line = tokens[i].trim();
    if (!line) continue;
    if (line.match(/^<\//)) {
      indent = Math.max(0, indent - 1);
    }
    result.push(tab.repeat(indent) + line);
    if (line.match(/^<[a-zA-Z]/) && !line.match(/\/>$/) && !line.match(/^<(area|base|br|col|embed|hr|img|input|link|meta|param|source|track|wbr|script|!doctype|!--|style)/i)) {
      indent++;
    }
  }
  return result.join(NL);
}

// Resolve {{variableName}} templates using current environment + globals
function applyEnvVariables(str) {
  if (!str || typeof str !== 'string') return str;
  let rawGlobals = { ...envData.globals };
  let rawEnvVars = {};
  if (currentEnvIndex > -1 && envData.environments[currentEnvIndex]) {
    rawEnvVars = { ...envData.environments[currentEnvIndex].vars };
  }
  // Normalize typed vars to plain values
  const normalizeVars = (obj) => {
    const result = {};
    for (const [k, v] of Object.entries(obj)) {
      result[k] = (typeof v === 'object' && v !== null && 'value' in v) ? v.value : v;
    }
    return result;
  };
  const variables = { ...normalizeVars(rawGlobals), ...normalizeVars(rawEnvVars) };
  return str.replace(/\{\{([^}]+)\}\}/g, (match, key) => {
    const trimmed = key.trim();
    return variables[trimmed] !== undefined ? variables[trimmed] : match;
  });
}

// DOM Elements
const curlInput = document.getElementById('curlInput');
const curlPreview = document.getElementById('curlPreview');
const previewMethod = document.getElementById('previewMethod');
const previewSSL = document.getElementById('previewSSL');
const previewUrl = document.getElementById('previewUrl');

const manualMethod = document.getElementById('manualMethod');
const manualUrl = document.getElementById('manualUrl');
const manualBody = document.getElementById('manualBody');
const manualInsecure = document.getElementById('manualInsecure');
const headersContainer = document.getElementById('headersContainer');
const btnAddHeader = document.getElementById('btnAddHeader');
const preScript = document.getElementById('preScript');
const postScript = document.getElementById('postScript');
const durationValue = document.getElementById('durationValue');
const durationUnit = document.getElementById('durationUnit');
const rateValue = document.getElementById('rateValue');
const rateUnit = document.getElementById('rateUnit');

const btnStart = document.getElementById('btnStart');
const btnStop = document.getElementById('btnStop');
const btnShutdown = document.getElementById('btnShutdown');
const btnClearConsole = document.getElementById('btnClearConsole');

// Action Bar Buttons
const btnSaveRequest = document.getElementById('btnSaveRequest');
const btnSaveAsRequest = document.getElementById('btnSaveAsRequest');
const btnNewFolderRoot = document.getElementById('btnNewFolderRoot');

// Phase 1 Elements
const executionMode = document.getElementById('executionMode');
const paramsContainer = document.getElementById('paramsContainer');
const btnAddParam = document.getElementById('btnAddParam');
const authType = document.getElementById('authType');
const authBearerPane = document.getElementById('auth-bearer-pane');
const authBasicPane = document.getElementById('auth-basic-pane');
const authNonePane = document.getElementById('auth-none-pane');
const authBearerToken = document.getElementById('authBearerToken');
const authBasicUser = document.getElementById('authBasicUser');
const authBasicPass = document.getElementById('authBasicPass');
const btnCodeSnippets = document.getElementById('btnCodeSnippets');
const modalCodeSnippets = document.getElementById('modalCodeSnippets');
const codeSnippetLang = document.getElementById('codeSnippetLang');
const codeSnippetPre = document.getElementById('codeSnippetPre');
const btnCopySnippet = document.getElementById('btnCopySnippet');
const loadResponseContainer = document.getElementById('loadResponseContainer');
const unitaryResponseContainer = document.getElementById('unitaryResponseContainer');
const tabScheduling = document.getElementById('tabScheduling');
const unitConsolePre = document.getElementById('unitConsolePre');
const unitBodyRaw = document.getElementById('unitBodyRaw');
const unitBodyPretty = document.getElementById('unitBodyPretty');
const unitHeadersPre = document.getElementById('unitHeadersPre');
const unitStatus = document.getElementById('unitStatus');
const unitTime = document.getElementById('unitTime');
const unitSize = document.getElementById('unitSize');

// Importer
const btnImportPostman = document.getElementById('btnImportPostman');
const postmanImportFile = document.getElementById('postmanImportFile');

// Modals
const modalSaveRequest = document.getElementById('modalSaveRequest');
const closeBtnModals = document.querySelectorAll('.btn-close-modal');
const btnConfirmSaveReq = document.getElementById('btnConfirmSaveReq');
const saveReqName = document.getElementById('saveReqName');
const saveReqFolder = document.getElementById('saveReqFolder'); // we will populate this with flat paths

// Environment Panel (Right Sidebar)
const btnAddEnv = document.getElementById('btnAddEnv');
const btnDeleteEnv = document.getElementById('btnDeleteEnv');
const envListContainer = document.getElementById('envListContainer');
const envVarsContainer = document.getElementById('envVarsContainer');
const envEditorTitle = document.getElementById('envEditorTitle');
let editingEnvIndex = -1; 

const statusBadge = document.getElementById('statusBadge');
const statusText = document.getElementById('statusText');
const metricTotal = document.getElementById('metricTotal');
const metricSuccess = document.getElementById('metricSuccess');
const metricFailed = document.getElementById('metricFailed');
const metricRetries = document.getElementById('metricRetries');
const metricPending = document.getElementById('metricPending');
const metricRetryQueue = document.getElementById('metricRetryQueue');
const consoleOutput = document.getElementById('consoleOutput');
const shutdownOverlay = document.getElementById('shutdownOverlay');
const filterTabs = document.querySelectorAll('.filter-tab');
const configTabButtons = document.querySelectorAll('[data-config-tab]');
const responseTabButtons = document.querySelectorAll('.response-tab-btn');
const logsActionGroup = document.getElementById('logsActionGroup');
const contextMenu = document.getElementById('contextMenu');

// Chart Setup
let performanceChart = null;
const maxGraphPoints = 25;
const chartData = {
  labels: [], datasets: [
    { label: 'Enviados/s', borderColor: 'hsl(224, 100%, 65%)', backgroundColor: 'rgba(99, 102, 241, 0.05)', borderWidth: 2, data: [], fill: true, tension: 0.35, pointRadius: 1 },
    { label: 'Sucessos/s', borderColor: 'hsl(145, 80%, 45%)', backgroundColor: 'rgba(16, 185, 129, 0.05)', borderWidth: 2, data: [], fill: true, tension: 0.35, pointRadius: 1 }
  ]
};

function initChart() {
  const ctx = document.getElementById('performanceChart').getContext('2d');
  performanceChart = new Chart(ctx, {
    type: 'line', data: chartData,
    options: {
      responsive: true, maintainAspectRatio: false, animation: { duration: 150 }, plugins: { legend: { display: false } },
      scales: {
        x: { grid: { color: 'rgba(255, 255, 255, 0.04)' }, ticks: { color: 'hsl(215, 20%, 65%)', font: { family: 'Outfit', size: 9 } } },
        y: { grid: { color: 'rgba(255, 255, 255, 0.04)' }, ticks: { color: 'hsl(215, 20%, 65%)', font: { family: 'Outfit', size: 9 }, precision: 0 }, beginAtZero: true }
      }
    }
  });
}

// ---------------------------------
// Storage API Integrations & Workspaces
// ---------------------------------
let activeWorkspaceId = 'default';
let workspacesData = [];
const workspaceSelect = document.getElementById('workspaceSelect');
const btnNewWorkspace = document.getElementById('btnNewWorkspace');

async function loadWorkspaces() {
  try {
    const res = await fetch('/api/workspaces');
    if (res.ok) {
      workspacesData = await res.json();
      workspaceSelect.innerHTML = workspacesData.map(ws => `<option value="${ws.id}">${ws.name}</option>`).join('');
      workspaceSelect.value = activeWorkspaceId;
    }
  } catch(e) { console.error('Falha ao carregar workspaces', e); }
}

workspaceSelect.addEventListener('change', (e) => {
  activeWorkspaceId = e.target.value;
  clearWorkspace();
  loadStorageData();
});

btnNewWorkspace.addEventListener('click', async () => {
  const name = prompt('Nome do Novo Workspace:');
  if (name) {
    const newWs = { id: generateId(), name, type: 'Personal' };
    workspacesData.push(newWs);
    await fetch('/api/workspaces', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(workspacesData) });
    activeWorkspaceId = newWs.id;
    await loadWorkspaces();
    clearWorkspace();
    loadStorageData();
  }
});

async function loadStorageData() {
  try {
    if (workspacesData.length === 0) await loadWorkspaces();
    
    const headers = { 'x-workspace-id': activeWorkspaceId };
    
    const resCol = await fetch('/api/collections', { headers });
    if(resCol.ok) {
      const rawCol = await resCol.json();
      // Auto-Migration from Object to Array Tree
      if (rawCol && !Array.isArray(rawCol)) {
        collectionsData = Object.keys(rawCol).map(folderName => ({
          id: generateId(), type: 'folder', name: folderName,
          children: rawCol[folderName].map(req => ({ id: generateId(), type: 'request', name: req.name, config: req.config }))
        }));
        saveCollections(); // Save migrated format
      } else {
        collectionsData = rawCol || [];
      }
    }
    
    const resEnv = await fetch('/api/environments', { headers });
    if(resEnv.ok) envData = await resEnv.json();
    
    renderCollections();
    renderEnvManagerSidebar();
    renderEnvVarsGrid();
  } catch(e) { console.error('Falha ao carregar dados locais', e); }
}

async function saveCollections() {
  const headers = { 'Content-Type': 'application/json', 'x-workspace-id': activeWorkspaceId };
  await fetch('/api/collections', { method: 'POST', headers, body: JSON.stringify(collectionsData) });
  renderCollections();
}

async function saveEnvironments() {
  const headers = { 'Content-Type': 'application/json', 'x-workspace-id': activeWorkspaceId };
  await fetch('/api/environments', { method: 'POST', headers, body: JSON.stringify(envData) });
}

// ---------------------------------
// Collections Tree Manager
// ---------------------------------
function renderCollections() {
  const container = document.getElementById('collectionsList');
  container.innerHTML = '';
  
  if (collectionsData.length === 0) {
    container.innerHTML = '<div class="sidebar-empty">Nenhuma pasta ou chamada.</div>';
    return;
  }
  
  collectionsData.forEach(node => renderNode(node, container));
  
  // Attach Context Menu Listeners
  document.querySelectorAll('.btn-ctx-menu').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      openContextMenu(e, btn.dataset.id, btn.dataset.type);
    });
  });
}

function renderNode(node, container) {
  if (node.type === 'folder') {
    const details = document.createElement('details');
    details.open = true;
    const summary = document.createElement('summary');
    summary.className = 'folder-title';
    summary.innerHTML = `<div class="folder-name-wrap">${node.name}</div><button class="btn-ctx-menu" data-id="${node.id}" data-type="folder">⋮</button>`;
    
    // Drag & Drop for Folders
    summary.setAttribute('draggable', 'true');
    summary.addEventListener('dragstart', (e) => handleDragStart(e, node.id));
    summary.addEventListener('dragover', handleDragOver);
    summary.addEventListener('dragleave', handleDragLeave);
    summary.addEventListener('drop', (e) => handleDrop(e, node.id, true));
    
    const content = document.createElement('div');
    content.className = 'folder-content';
    
    if (node.children) {
      node.children.forEach(child => renderNode(child, content));
    }
    
    details.appendChild(summary);
    details.appendChild(content);
    container.appendChild(details);
  } else {
    const req = document.createElement('div');
    req.className = 'req-item' + (activeRequestId === node.id ? ' active' : '');
    req.innerHTML = `<div class="req-item-left" onclick="loadRequestToUI('${node.id}')"><span class="req-method ${node.config.method}">${node.config.method}</span> <span class="req-name" title="${node.name}">${node.name}</span></div><button class="btn-ctx-menu" data-id="${node.id}" data-type="request">⋮</button>`;
    
    // Drag & Drop for Requests
    req.setAttribute('draggable', 'true');
    req.addEventListener('dragstart', (e) => handleDragStart(e, node.id));
    req.addEventListener('dragover', handleDragOver);
    req.addEventListener('dragleave', handleDragLeave);
    req.addEventListener('drop', (e) => handleDrop(e, node.id, false));

    container.appendChild(req);
  }
}

// ---------------------------------
// Drag & Drop Logic
// ---------------------------------
let draggedNodeId = null;

function handleDragStart(e, id) {
  draggedNodeId = id;
  e.dataTransfer.effectAllowed = 'move';
  e.stopPropagation();
}

function handleDragOver(e) {
  e.preventDefault();
  e.dataTransfer.dropEffect = 'move';
  e.currentTarget.classList.add('drag-over');
  e.stopPropagation();
}

function handleDragLeave(e) {
  e.currentTarget.classList.remove('drag-over');
  e.stopPropagation();
}

function handleDrop(e, targetId, isFolder) {
  e.preventDefault();
  e.currentTarget.classList.remove('drag-over');
  e.stopPropagation();
  
  if (!draggedNodeId || draggedNodeId === targetId) return;

  const source = findNodeAndParent(draggedNodeId, collectionsData);
  const target = findNodeAndParent(targetId, collectionsData);
  if (!source || !target) return;
  
  // Prevent dropping a folder inside itself or its descendants
  if (source.node.type === 'folder' && isDescendant(source.node, targetId)) return;

  // Remove source from old parent
  const sourceIdx = source.parentTree.findIndex(n => n.id === draggedNodeId);
  const [movedNode] = source.parentTree.splice(sourceIdx, 1);

  if (isFolder) {
    if (!target.node.children) target.node.children = [];
    target.node.children.push(movedNode);
  } else {
    const targetIdx = target.parentTree.findIndex(n => n.id === targetId);
    target.parentTree.splice(targetIdx, 0, movedNode);
  }
  
  saveCollections();
}

function isDescendant(folderNode, targetId) {
  if (!folderNode.children) return false;
  for (let child of folderNode.children) {
    if (child.id === targetId) return true;
    if (child.type === 'folder' && isDescendant(child, targetId)) return true;
  }
  return false;
}

function findNodeAndParent(id, tree, parent = null) {
  for (let i = 0; i < tree.length; i++) {
    if (tree[i].id === id) return { node: tree[i], parentTree: tree };
    if (tree[i].children) {
      const found = findNodeAndParent(id, tree[i].children, tree[i]);
      if (found) return found;
    }
  }
  return null;
}

function collectFolders(tree, path = '', result = []) {
  tree.forEach(node => {
    if (node.type === 'folder') {
      const currentPath = path ? `${path} / ${node.name}` : node.name;
      result.push({ id: node.id, path: currentPath });
      collectFolders(node.children || [], currentPath, result);
    }
  });
  return result;
}

// ---------------------------------
// Context Menu Actions
// ---------------------------------
document.addEventListener('click', () => { contextMenu.classList.add('hidden'); });

function openContextMenu(e, id, type) {
  activeContextNodeId = id;
  contextMenu.innerHTML = '';
  
  if (type === 'folder') {
    contextMenu.innerHTML = `
      <div class="ctx-item" onclick="ctxAction('new-folder')">Nova Subpasta</div>
      <div class="ctx-item" onclick="ctxAction('new-request')">Nova Chamada Aqui</div>
      <div class="ctx-item" onclick="ctxAction('run-collection')" style="color: var(--color-success)">▶ Rodar Coleção</div>
      <div class="ctx-item" onclick="ctxAction('rename')">Renomear</div>
      <div class="ctx-item danger" onclick="ctxAction('delete')">Excluir</div>
    `;
  } else {
    contextMenu.innerHTML = `
      <div class="ctx-item" onclick="ctxAction('rename')">Renomear</div>
      <div class="ctx-item" onclick="ctxAction('duplicate')">Duplicar</div>
      <div class="ctx-item danger" onclick="ctxAction('delete')">Excluir</div>
    `;
  }
  
  contextMenu.style.top = `${e.clientY}px`;
  contextMenu.style.left = `${e.clientX}px`;
  contextMenu.classList.remove('hidden');
}

window.ctxAction = function(action) {
  const result = findNodeAndParent(activeContextNodeId, collectionsData);
  if (!result) return;
  const { node, parentTree } = result;
  
  if (action === 'delete') {
    if(confirm(`Excluir ${node.name}?`)) {
      const idx = parentTree.findIndex(n => n.id === node.id);
      parentTree.splice(idx, 1);
      if (node.id === activeRequestId) clearWorkspace();
      saveCollections();
    }
  } 
  else if (action === 'rename') {
    const newName = prompt('Novo nome:', node.name);
    if (newName) { node.name = newName; saveCollections(); }
  }
  else if (action === 'new-folder') {
    const name = prompt('Nome da subpasta:');
    if (name) {
      if(!node.children) node.children = [];
      node.children.push({ id: generateId(), type: 'folder', name, children: [] });
      saveCollections();
    }
  }
  else if (action === 'new-request') {
    clearWorkspace();
    saveReqFolder.innerHTML = ''; // Force use this folder id as target if they click save
    const name = prompt('Nome da Chamada:');
    if (name) {
      const newReq = { id: generateId(), type: 'request', name, config: getCurrentUIConfig() };
      if(!node.children) node.children = [];
      node.children.push(newReq);
      saveCollections();
      loadRequestToUI(newReq.id);
    }
  }
  else if (action === 'run-collection') {
    runCollection(node);
  }
  else if (action === 'duplicate') {
    const copy = JSON.parse(JSON.stringify(node));
    copy.id = generateId();
    copy.name = copy.name + ' (Copy)';
    parentTree.push(copy);
    saveCollections();
  }
};

async function runCollection(folderNode) {
  const requests = [];
  function collectReqs(n) {
    if (n.type === 'request') requests.push(n);
    else if (n.type === 'folder' && n.children) n.children.forEach(collectReqs);
  }
  collectReqs(folderNode);
  
  if (requests.length === 0) return alert('Esta pasta está vazia.');
  const iterations = prompt(`Rodar coleção '${folderNode.name}'\nEncontradas ${requests.length} requisições.\nQuantas vezes deseja rodar este fluxo completo?`, '1');
  if (!iterations || isNaN(iterations)) return;
  
  executionMode.value = 'unit';
  executionMode.dispatchEvent(new Event('change'));
  
  unitStatus.textContent = 'Runner em Progresso...'; 
  unitStatus.style.color = 'var(--text-secondary)';
  unitTime.textContent = '-'; unitSize.textContent = '-';
  unitBodyPretty.textContent = '--- COLLECTION RUNNER LOG ---\n=============================\n';
  unitHeadersPre.textContent = '';
  document.querySelector('[data-unit-tab="unit-body"]').click();
  
  for (let i = 0; i < parseInt(iterations, 10); i++) {
    unitBodyPretty.textContent += `\n>> ITERAÇÃO ${i+1}\n`;
    for (let reqNode of requests) {
      let variables = { ...envData.globals };
      let currentEnvVars = {};
      if (currentEnvIndex > -1 && envData.environments[currentEnvIndex]) {
        currentEnvVars = { ...envData.environments[currentEnvIndex].vars };
        variables = { ...variables, ...currentEnvVars };
      }
      
      const payload = {
        ...reqNode.config,
        mode: 'manual',
        variables,
        globalVars: { ...envData.globals },
        envVars: currentEnvVars
      };
      
      payload.url = applyEnvVariables(payload.url);
      payload.body = applyEnvVariables(payload.body);
      for (let k in payload.headers) payload.headers[k] = applyEnvVariables(payload.headers[k]);
      
      unitBodyPretty.textContent += `[${new Date().toLocaleTimeString()}] 🚀 Enviando: ${reqNode.name} (${payload.method} ${payload.url})\n`;
      
      try {
        const res = await fetch('/api/send-single', {
          method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload)
        });
        const data = await res.json();
        
        let varsChanged = false;
        if (data.mutatedGlobals) { envData.globals = data.mutatedGlobals; varsChanged = true; }
        if (data.mutatedEnv && currentEnvIndex > -1) { envData.environments[currentEnvIndex].vars = data.mutatedEnv; varsChanged = true; }
        if (varsChanged) { saveEnvironments(); renderEnvVarsGrid(); }
        
        const statusColor = data.status >= 200 && data.status < 300 ? 'OK' : 'FALHA';
        unitBodyPretty.textContent += `    -> Status: ${data.status} [${statusColor}] | Tempo: ${data.time}ms\n`;
        if (data.preScriptLogs && data.preScriptLogs.length) unitBodyPretty.textContent += `    -> Pre-Logs: ${data.preScriptLogs.join(', ')}\n`;
        if (data.postScriptLogs && data.postScriptLogs.length) unitBodyPretty.textContent += `    -> Post-Logs: ${data.postScriptLogs.join(', ')}\n`;
        
      } catch (err) {
        unitBodyPretty.textContent += `    -> ERRO DE REDE: ${err.message}\n`;
      }
      
      // Auto-scroll
      unitBodyPretty.scrollTop = unitBodyPretty.scrollHeight;
    }
  }
  
  unitStatus.textContent = 'Runner Concluído';
  unitStatus.style.color = 'var(--color-success)';
  unitBodyPretty.textContent += `\n=============================\nExecução Finalizada!`;
  unitBodyPretty.scrollTop = unitBodyPretty.scrollHeight;
}

btnNewFolderRoot.addEventListener('click', () => {
  const name = prompt('Nome da Pasta:');
  if(name) {
    collectionsData.push({ id: generateId(), type: 'folder', name, children: [] });
    saveCollections();
  }
});

// ---------------------------------
// Loading & Saving Requests
// ---------------------------------
window.loadRequestToUI = function(id) {
  const result = findNodeAndParent(id, collectionsData);
  if (!result) return;
  const config = result.node.config;
  activeRequestId = id;
  renderCollections();
  loadConfigToUI(config);
};

function getConfigFromUI() {
  const config = {
    method: manualMethod.value, url: manualUrl.value, insecure: manualInsecure.checked,
    body: manualBody.value, headers: {},
    durationValue: parseInt(durationValue.value, 10), durationUnit: durationUnit.value,
    rateValue: parseInt(rateValue.value, 10), rateUnit: rateUnit.value,
    preRequestScript: preScript.value, postResponseScript: postScript.value,
    authType: authType ? authType.value : 'none',
    authBearerToken: authBearerToken ? authBearerToken.value : '',
    authBasicUser: authBasicUser ? authBasicUser.value : '',
    authBasicPass: authBasicPass ? authBasicPass.value : '',
    mockEnabled: document.getElementById('mockEnabled') ? document.getElementById('mockEnabled').checked : false,
    mockStatus: document.getElementById('mockStatus') ? document.getElementById('mockStatus').value : '200',
    mockBody: document.getElementById('mockBody') ? document.getElementById('mockBody').value : ''
  };
  
  document.querySelectorAll('#headersContainer .header-row').forEach(row => {
    const key = row.querySelector('.header-key').value.trim();
    const val = row.querySelector('.header-value').value.trim();
    if (key && !key.startsWith('//')) config.headers[key] = val;
  });

  // Inject Auth Headers Fantasmas
  if (config.authType === 'bearer' && config.authBearerToken.trim()) {
    config.headers['Authorization'] = 'Bearer ' + config.authBearerToken.trim();
  } else if (config.authType === 'basic') {
    config.headers['Authorization'] = 'Basic ' + btoa(config.authBasicUser + ':' + config.authBasicPass);
  }
  
  return config;
}

function loadConfigToUI(config) {
  manualMethod.value = config.method || 'GET'; updateMethodColor();
  manualUrl.value = config.url || ''; manualInsecure.checked = !!config.insecure;
  manualBody.value = config.body || '';
  
  headersContainer.innerHTML = '';
  if (config.headers) { 
    Object.keys(config.headers).forEach(k => {
       if (k.toLowerCase() === 'authorization' && config.authType && config.authType !== 'none') return;
       addHeaderRow(k, config.headers[k]);
    }); 
  }
  
  if (config.authType) {
     authType.value = config.authType; authType.dispatchEvent(new Event('change'));
     authBearerToken.value = config.authBearerToken || '';
     authBasicUser.value = config.authBasicUser || '';
     authBasicPass.value = config.authBasicPass || '';
  } else {
     authType.value = 'none'; authType.dispatchEvent(new Event('change'));
  }
  
  manualUrl.dispatchEvent(new Event('input')); // Sync URL to Params

  durationValue.value = config.durationValue || 5; durationUnit.value = config.durationUnit || 'minutes';
  rateValue.value = config.rateValue || 30; rateUnit.value = config.rateUnit || 'second';
  preScript.value = config.preRequestScript || ''; postScript.value = config.postResponseScript || '';
  
  if (document.getElementById('mockEnabled')) document.getElementById('mockEnabled').checked = !!config.mockEnabled;
  if (document.getElementById('mockStatus')) document.getElementById('mockStatus').value = config.mockStatus || '200';
  if (document.getElementById('mockBody')) document.getElementById('mockBody').value = config.mockBody || '';
}

// ---------------------------------
// Phase 1: Editor Tools (Params, Auth, Code)
// ---------------------------------
executionMode.addEventListener('change', (e) => {
  if (e.target.value === 'unit') {
    loadResponseContainer.style.display = 'none';
    unitaryResponseContainer.style.display = 'flex';
    unitaryResponseContainer.classList.remove('hidden');
    tabScheduling.classList.add('hidden');
    if (tabScheduling.classList.contains('active')) document.querySelector('[data-config-tab="headers-tab"]').click();
  } else {
    loadResponseContainer.style.display = 'flex';
    unitaryResponseContainer.style.display = 'none';
    unitaryResponseContainer.classList.add('hidden');
    tabScheduling.classList.remove('hidden');
  }
});

authType.addEventListener('change', (e) => {
  authNonePane.classList.add('hidden'); authBearerPane.classList.add('hidden'); authBasicPane.classList.add('hidden');
  if (e.target.value === 'bearer') { authBearerPane.classList.remove('hidden'); authBearerPane.style.display = 'flex'; }
  else if (e.target.value === 'basic') { authBasicPane.classList.remove('hidden'); authBasicPane.style.display = 'flex'; }
  else { authNonePane.classList.remove('hidden'); }
});

function addParamRow(key = '', val = '', enabled = true) {
  const row = document.createElement('div'); row.className = 'header-row';
  row.innerHTML = `<div class="param-check-cell"><input type="checkbox" class="param-enabled" ${enabled ? 'checked' : ''} title="Enable/Disable"></div>
                   <input type="text" class="text-input param-key" placeholder="Chave" value="${key}">
                   <input type="text" class="text-input param-value" placeholder="Valor" value="${val}">
                   <button class="btn btn-danger btn-sm btnRemoveRow">✕</button>`;
  row.querySelector('.btnRemoveRow').onclick = () => { row.remove(); syncUrlFromParams(); };
  row.querySelectorAll('input:not([type=checkbox])').forEach(inp => inp.addEventListener('input', syncUrlFromParams));
  row.querySelector('.param-enabled').addEventListener('change', syncUrlFromParams);
  paramsContainer.appendChild(row);
}
btnAddParam.addEventListener('click', () => addParamRow());

function syncUrlFromParams() {
  const urlParts = manualUrl.value.split('?');
  let baseUrl = urlParts[0];
  const params = [];
  document.querySelectorAll('#paramsContainer .header-row').forEach(row => {
    const enabled = row.querySelector('.param-enabled');
    if (enabled && !enabled.checked) return; // skip disabled params
    const k = row.querySelector('.param-key').value;
    const v = row.querySelector('.param-value').value;
    if (k) params.push(encodeURIComponent(k) + '=' + encodeURIComponent(v));
  });
  if (params.length > 0) manualUrl.value = baseUrl + '?' + params.join('&');
  else manualUrl.value = baseUrl;
}

manualUrl.addEventListener('input', () => {
  const urlParts = manualUrl.value.split('?');
  if (urlParts.length > 1) {
    const qs = urlParts[1];
    paramsContainer.innerHTML = '';
    const pairs = qs.split('&');
    pairs.forEach(p => {
      const kv = p.split('=');
      if (kv[0]) addParamRow(decodeURIComponent(kv[0]), decodeURIComponent(kv[1] || ''));
    });
    if (paramsContainer.children.length === 0) addParamRow();
  } else {
    paramsContainer.innerHTML = '';
  }
});

// Pre-request Script Snippets
const SNIPPETS = {
  uuid: "pm.variables.set('req_uuid', pm.faker.uuid());",
  timestamp: "pm.variables.set('req_ts', Date.now().toString());",
  hmac256: "const secret = 'sua_chave_secreta';\nconst payload = JSON.stringify(pm.request.body || '');\nconst hash = CryptoJS.HmacSHA256(payload, secret).toString();\npm.variables.set('auth_hash', hash);\npm.log('HMAC-SHA256 gerado: ' + hash);",
  cpf: "pm.variables.set('cpf', pm.faker.cpf());",
  cnpj: "pm.variables.set('cnpj', pm.faker.cnpj());",
  basicAuth: "const user = 'admin';\nconst pass = 'secret';\nconst token = btoa(user + ':' + pass);\npm.request.headers['Authorization'] = 'Basic ' + token;",
  randomInt: "const min = 1; const max = 99999;\npm.variables.set('random_num', Math.floor(Math.random() * (max - min + 1) + min).toString());",
  dateIso: "pm.variables.set('iso_date', new Date().toISOString());"
};

// ---------------------------------
// Body Type Toggle (Raw vs Form-Data)
// ---------------------------------
const bodyType = document.getElementById('bodyType');
const bodyRawContainer = document.getElementById('bodyRawContainer');
const bodyFormDataContainer = document.getElementById('bodyFormDataContainer');
const formDataContainer = document.getElementById('formDataContainer');
const btnAddFormField = document.getElementById('btnAddFormField');

bodyType.addEventListener('change', () => {
  if (bodyType.value === 'form-data') {
    bodyRawContainer.classList.add('hidden');
    bodyFormDataContainer.classList.remove('hidden');
  } else {
    bodyRawContainer.classList.remove('hidden');
    bodyFormDataContainer.classList.add('hidden');
  }
});

function addFormFieldRow(key = '', val = '', isFile = false) {
  const row = document.createElement('div');
  row.className = 'header-row';
  row.style.gridTemplateColumns = '1fr 1fr 72px 36px';
  row.innerHTML = `<input type="text" class="text-input form-key" placeholder="Chave" value="${key}">
                   <input type="text" class="text-input form-value" placeholder="Valor" value="${val}">
                   <select class="text-input form-type" style="font-size: 0.65rem; padding: 2px;">
                     <option value="text" ${!isFile ? 'selected' : ''}>Text</option>
                     <option value="file" ${isFile ? 'selected' : ''}>File (base64)</option>
                   </select>
                   <button class="btn btn-danger btn-sm btnRemoveRow">✕</button>`;
  row.querySelector('.btnRemoveRow').onclick = () => row.remove();
  formDataContainer.appendChild(row);
}
btnAddFormField.addEventListener('click', () => addFormFieldRow());

// ---------------------------------
// Pre-request Script Snippets
// ---------------------------------
document.querySelectorAll('.snippet-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    const snippet = SNIPPETS[btn.dataset.snippet];
    if (snippet) {
      const ta = document.getElementById('preScript');
      if (ta.value.trim()) ta.value += '\n' + snippet;
      else ta.value = snippet;
      ta.dispatchEvent(new Event('input'));
    }
  });
});

// Code Snippets Modal
btnCodeSnippets.addEventListener('click', () => {
  modalCodeSnippets.classList.remove('hidden');
  generateSnippet();
});
codeSnippetLang.addEventListener('change', generateSnippet);

function generateSnippet() {
  const config = getConfigFromUI();
  let url = applyEnvVariables(config.url);
  let method = config.method;
  let body = config.body ? applyEnvVariables(config.body) : '';
  let headers = {};
  for(let k in config.headers) headers[k] = applyEnvVariables(config.headers[k]);
  
  let snippet = '';
  if (codeSnippetLang.value === 'curl') {
    snippet = `curl --request ${method} \\\n  --url '${url}'`;
    for(let k in headers) snippet += ` \\\n  --header '${k}: ${headers[k]}'`;
    if (body) { let safeBody = body.replace(/'/g, "'\\''"); snippet += ` \\\n  --data '${safeBody}'`; }
  } else if (codeSnippetLang.value === 'node-axios') {
    snippet = `const axios = require('axios');\n\nlet config = {\n  method: '${method.toLowerCase()}',\n  maxBodyLength: Infinity,\n  url: '${url}',\n  headers: ${JSON.stringify(headers, null, 4)}`;
    if (body) snippet += `,\n  data: ${JSON.stringify(body)}`;
    snippet += `\n};\n\naxios.request(config)\n.then((response) => {\n  console.log(JSON.stringify(response.data));\n})\n.catch((error) => {\n  console.log(error);\n});`;
  } else if (codeSnippetLang.value === 'python-requests') {
    snippet = `import requests\nimport json\n\nurl = "${url}"\n`;
    if (body) snippet += `payload = ${JSON.stringify(body)}\n`;
    snippet += `headers = ${JSON.stringify(headers, null, 2)}\n\n`;
    snippet += `response = requests.request("${method}", url, headers=headers${body ? ', data=payload' : ''})\n\nprint(response.text)`;
  } else if (codeSnippetLang.value === 'go') {
    snippet = `package main\n\nimport (\n  "fmt"\n  "net/http"\n  "strings"\n  "io"\n)\n\nfunc main() {\n  url := "${url}"\n  client := &http.Client{}\n  var req *http.Request\n  var err error\n`;
    if (body) {
      snippet += `  payload := strings.NewReader(\`${body.replace(/`/g, '\\`')}\`)\n  req, err = http.NewRequest("${method}", url, payload)\n`;
    } else {
      snippet += `  req, err = http.NewRequest("${method}", url, nil)\n`;
    }
    snippet += `  if err != nil { fmt.Println(err); return }\n`;
    for (let k in headers) snippet += `  req.Header.Set("${k}", "${headers[k]}")\n`;
    snippet += `  resp, err := client.Do(req)\n  if err != nil { fmt.Println(err); return }\n  defer resp.Body.Close()\n  body, _ := io.ReadAll(resp.Body)\n  fmt.Println(string(body))\n}`;
  } else if (codeSnippetLang.value === 'java') {
    snippet = `import okhttp3.*;\nimport java.io.IOException;\n\npublic class Main {\n  public static void main(String[] args) throws IOException {\n    OkHttpClient client = new OkHttpClient();\n    Request request = new Request.Builder()\n      .url("${url}")`;
    for (let k in headers) snippet += `\n      .addHeader("${k}", "${headers[k]}")`;
    snippet += `\n      .method("${method}", ${body ? `RequestBody.create(MediaType.parse("application/json"), ${JSON.stringify(body)})` : 'null'})\n      .build();\n    try (Response response = client.newCall(request).execute()) {\n      System.out.println(response.body().string());\n    }\n  }\n}`;
  } else if (codeSnippetLang.value === 'php') {
    snippet = `<?php\n\n$client = new \\GuzzleHttp\\Client();\n$response = $client->request('${method}', '${url}', [\n  'headers' => ${JSON.stringify(headers)}`;
    if (body) snippet += `,\n  'body' => '${body.replace(/'/g, "\\'")}'`;
    snippet += `\n]);\n\necho $response->getBody();\n?>`;
  } else if (codeSnippetLang.value === 'ruby') {
    snippet = `require 'net/http'\nrequire 'json'\n\nuri = URI('${url}')\nreq = Net::HTTP::${method.charAt(0) + method.slice(1).toLowerCase()}.new(uri)\n`;
    for (let k in headers) snippet += `req['${k}'] = '${headers[k]}'\n`;
    if (body) snippet += `req.body = ${JSON.stringify(body)}\n`;
    snippet += `\nres = Net::HTTP.start(uri.hostname, uri.port${url.startsWith('https') ? ", use_ssl: true" : ""}) { |http| http.request(req) }\nputs res.body`;
  } else if (codeSnippetLang.value === 'csharp') {
    snippet = `using RestSharp;\n\nvar client = new RestClient("${url}");\nvar request = new RestRequest("${new URL(url).pathname || '/'}", Method.${method.charAt(0)+method.slice(1).toLowerCase()});\n`;
    for (let k in headers) snippet += `request.AddHeader("${k}", "${headers[k]}");\n`;
    if (body) snippet += `request.AddParameter("application/json", ${JSON.stringify(body)}, ParameterType.RequestBody);\n`;
    snippet += `\nvar response = client.Execute(request);\nConsole.WriteLine(response.Content);`;
  } else if (codeSnippetLang.value === 'rust') {
    snippet = `use reqwest::blocking::Client;\nuse std::collections::HashMap;\n\nfn main() -> Result<(), Box<dyn std::error::Error>> {\n  let client = Client::new();\n  let mut headers = reqwest::header::HeaderMap::new();\n`;
    for (let k in headers) snippet += `  headers.insert("${k}", "${headers[k]}".parse().unwrap());\n`;
    snippet += `\n  let response = client.${method.toLowerCase()}("${url}")\n    .headers(headers)`;
    if (body) snippet += `\n    .body(${JSON.stringify(body)})`;
    snippet += `\n    .send()?;\n  println!("{}", response.text()?);\n  Ok(())\n}`;
  } else if (codeSnippetLang.value === 'swift') {
    snippet = `import Foundation\n\nlet url = URL(string: "${url}")!\nvar request = URLRequest(url: url)\nrequest.httpMethod = "${method}"\n`;
    for (let k in headers) snippet += `request.setValue("${headers[k]}", forHTTPHeaderField: "${k}")\n`;
    if (body) snippet += `request.httpBody = ${JSON.stringify(body)}.data(using: .utf8)\n`;
    snippet += `\nlet task = URLSession.shared.dataTask(with: request) { data, response, error in\n  if let data = data { print(String(data: data, encoding: .utf8)!) }\n}\ntask.resume()`;
  } else if (codeSnippetLang.value === 'kotlin') {
    snippet = `import okhttp3.*\n\nfun main() {\n  val client = OkHttpClient()\n  val request = Request.Builder().url("${url}")`;
    for (let k in headers) snippet += `\n    .addHeader("${k}", "${headers[k]}")`;
    snippet += `\n    .method("${method}", ${body ? `RequestBody.create(MediaType.parse("application/json"), ${JSON.stringify(body)})` : 'null'})\n    .build()\n  client.newCall(request).execute().use { response ->\n    println(response.body?.string())\n  }\n}`;
  } else if (codeSnippetLang.value === 'powershell') {
    snippet = `$headers = @{\n`;
    for (let k in headers) snippet += `  "${k}" = "${headers[k]}"\n`;
    snippet += `}\n\n$response = Invoke-RestMethod -Uri '${url}' -Method ${method} -Headers $headers`;
    if (body) snippet += ` -Body '${body.replace(/'/g, "''")}'`;
    snippet += `\n\n$response | ConvertTo-Json -Depth 10`;
  }
  codeSnippetPre.textContent = snippet;
}

btnCopySnippet.addEventListener('click', () => {
  navigator.clipboard.writeText(codeSnippetPre.textContent).then(() => {
    const orig = btnCopySnippet.textContent;
    btnCopySnippet.textContent = 'Copiado!';
    setTimeout(() => { btnCopySnippet.textContent = orig; }, 2000);
  });
});

window.addEventListener('load', loadStorageData);

function clearWorkspace() {
  activeRequestId = null;
  manualUrl.value = ''; manualBody.value = '';
  headersContainer.innerHTML = ''; addHeaderRow('Content-Type', 'application/json');
  renderCollections();
}

function getCurrentUIConfig() {
  return getConfigFromUI();
}

// ---------------------------------
// Cookie Manager (Client-Side Storage)
// ---------------------------------
let cookieJar = {}; // { urlOrigin: { cookieName: 'value' } }
const cookieBar = document.getElementById('cookieBar');
const cookieStatus = document.getElementById('cookieStatus');
const cookieCount = document.getElementById('cookieCount');
let cookiesEnabled = true;

function updateCookieBar() {
  const domains = Object.keys(cookieJar);
  const total = domains.reduce((sum, d) => sum + Object.keys(cookieJar[d] || {}).length, 0);
  if (total > 0 && cookiesEnabled) {
    cookieBar.style.display = 'flex';
    cookieCount.textContent = total;
    cookieStatus.textContent = `${domains.length} domínio(s)`;
  } else if (total > 0) {
    cookieBl Parse & General UXar.style.display = 'flex';
    cookieCount.textContent = total;
    cookieStatus.textContent = 'Pausados';
    cookieBar.style.opacity = '0.5';
  } else {
    cookieBar.style.display = 'none';
  }
}

function captureCookies(url, responseHeaders) {
  if (!cookiesEnabled) return;
  const setCookie = responseHeaders && responseHeaders['set-cookie'];
  if (!setCookie) return;
  try {
    const parsedUrl = new URL(url);
    const origin = parsedUrl.origin;
    if (!cookieJar[origin]) cookieJar[origin] = {};
    const cookies = Array.isArray(setCookie) ? setCookie : [setCookie];
    cookies.forEach(c => {
      const parts = c.split(';')[0].split('=');
      if (parts.length === 2 && parts[0]) {
        cookieJar[origin][parts[0].trim()] = parts[1].trim();
      }
    });
    updateCookieBar();
  } catch(e) { /* ignore invalid URLs */ }
}

function getCookieHeader(url) {
  if (!cookiesEnabled || Object.keys(cookieJar).length === 0) return null;
  try {
    const parsedUrl = new URL(url);
    const origin = parsedUrl.origin;
    const cookies = cookieJar[origin] || {};
    const allCookies = Object.entries(cookies).map(([k,v]) => `${k}=${v}`).join('; ');
    return allCookies || null;
  } catch(e) { return null; }
}

document.getElementById('btnToggleCookies').addEventListener('click', () => {
  cookiesEnabled = !cookiesEnabled;
  document.getElementById('btnToggleCookies').textContent = cookiesEnabled ? 'Cookies Ativos' : 'Cookies Pausados';
  updateCookieBar();
});

document.getElementById('btnClearCookies').addEventListener('click', () => {
  cookieJar = {};
  updateCookieBar();
});

// SAVE (Overwrite if editing, else Save As)
btnSaveRequest.addEventListener('click', () => {
  if (activeRequestId) {
    const result = findNodeAndParent(activeRequestId, collectionsData);
    if (result) {
      result.node.config = getConfigFromUI();
      saveCollections();
      return;
    }
  }
  btnSaveAsRequest.click(); // fallback to Save As
});

// SAVE AS (Open Modal)
btnSaveAsRequest.addEventListener('click', () => {
  saveReqName.value = manualUrl.value.split('?')[0].split('/').pop() || 'Nova Chamada';
  saveReqFolder.innerHTML = '';
  const folders = collectFolders(collectionsData);
  folders.forEach(f => {
    const opt = document.createElement('option');
    opt.value = f.id; opt.textContent = f.path;
    saveReqFolder.appendChild(opt);
  });
  if (folders.length === 0) {
    const opt = document.createElement('option'); opt.value = 'root'; opt.textContent = '/ (Raiz)';
    saveReqFolder.appendChild(opt);
  }
  modalSaveRequest.classList.remove('hidden');
});

btnConfirmSaveReq.addEventListener('click', () => {
  const name = saveReqName.value.trim();
  const folderId = saveReqFolder.value;
  if (!name || !folderId) return alert('Nome e Pasta são obrigatórios.');
  
  const newReq = { id: generateId(), type: 'request', name, config: getConfigFromUI() };
  
  if (folderId === 'root') {
    collectionsData.push(newReq);
  } else {
    const result = findNodeAndParent(folderId, collectionsData);
    if(result && result.node.type === 'folder') {
      if(!result.node.children) result.node.children = [];
      result.node.children.push(newReq);
    }
  }
  activeRequestId = newReq.id;
  saveCollections();
  modalSaveRequest.classList.add('hidden');
});

// ---------------------------------
// Environment UI Logic (Right Sidebar)
// ---------------------------------
function renderEnvManagerSidebar() {
  envListContainer.innerHTML = '';
  const globItem = document.createElement('div');
  globItem.className = 'env-item' + (editingEnvIndex === -1 ? ' active' : '');
  globItem.innerHTML = '🌐 Globals';
  globItem.onclick = () => { 
    editingEnvIndex = -1; 
    currentEnvIndex = -1;
    localStorage.setItem('pm_env_index', -1);
    renderEnvManagerSidebar();
    renderEnvVarsGrid(); 
  };
  envListContainer.appendChild(globItem);
  
  envData.environments.forEach((env, idx) => {
    const item = document.createElement('div');
    item.className = 'env-item' + (editingEnvIndex === idx ? ' active' : '');
    item.innerHTML = `<span style="font-weight: bold;">${env.name}</span>`;
    item.onclick = () => { 
      editingEnvIndex = idx; 
      currentEnvIndex = idx;
      localStorage.setItem('pm_env_index', idx);
      renderEnvManagerSidebar(); 
      renderEnvVarsGrid(); 
    };
    envListContainer.appendChild(item);
  });
  
  btnDeleteEnv.style.display = editingEnvIndex === -1 ? 'none' : 'block';
}

function renderEnvVarsGrid() {
  envVarsContainer.innerHTML = '';
  let varsObj = editingEnvIndex === -1 ? envData.globals : envData.environments[editingEnvIndex].vars;
  envEditorTitle.textContent = editingEnvIndex === -1 ? 'Variáveis Globais' : `Ambiente: ${envData.environments[editingEnvIndex].name}`;
  if (!varsObj) varsObj = {};
  
  Object.entries(varsObj).forEach(([k, v]) => {
    if (typeof v === 'object' && v !== null && 'value' in v) {
      addEnvVarRow(k, v.value, false, v.type || 'default');
    } else {
      addEnvVarRow(k, v, false);
    }
  });
  addEnvVarRow('', '', true); // ghost row
}

// Auto-saving logic for right sidebar variables
function autoSaveVars() {
  const newVars = {};
  envVarsContainer.querySelectorAll('.header-row:not(.ghost-row)').forEach(row => {
    const k = row.querySelector('.env-key').value.trim();
    const v = row.querySelector('.env-val').value;
    if (k) newVars[k] = v;
  });
  if (editingEnvIndex === -1) { envData.globals = newVars; } 
  else { envData.environments[editingEnvIndex].vars = newVars; }
  saveEnvironments();
}

function addEnvVarRow(key = '', val = '', isGhost = false, varType = 'default') {
  const row = document.createElement('div');
  row.className = 'header-row';
  if (isGhost) row.classList.add('ghost-row');
  
  const keyInput = document.createElement('input');
  keyInput.type = 'text'; keyInput.className = 'text-input env-key'; keyInput.value = key;
  keyInput.placeholder = isGhost ? 'Add variable' : 'Chave';
  
  const valInput = document.createElement('input');
  valInput.type = varType === 'secret' ? 'password' : 'text';
  valInput.className = 'text-input env-val'; valInput.value = val;
  valInput.placeholder = isGhost ? '' : 'Valor';
  if (varType === 'secret' && !isGhost) valInput.dataset.secret = 'true';
  
  // Type selector
  const typeSelect = document.createElement('select');
  typeSelect.className = 'env-type-select';
  typeSelect.innerHTML = `<option value="default" ${varType === 'default' ? 'selected' : ''}>Default</option>
                          <option value="secret" ${varType === 'secret' ? 'selected' : ''}>Secret</option>
                          <option value="readonly" ${varType === 'readonly' ? 'selected' : ''}>Read Only</option>`;
  if (isGhost) typeSelect.style.visibility = 'hidden';
  
  typeSelect.addEventListener('change', () => {
    if (typeSelect.value === 'secret') {
      valInput.type = 'password';
      valInput.dataset.secret = 'true';
    } else {
      valInput.type = 'text';
      delete valInput.dataset.secret;
    }
    if (typeSelect.value === 'readonly') {
      valInput.readOnly = true;
      valInput.style.opacity = '0.6';
      keyInput.readOnly = true;
      keyInput.style.opacity = '0.6';
    } else {
      valInput.readOnly = false;
      valInput.style.opacity = '1';
      keyInput.readOnly = false;
      keyInput.style.opacity = '1';
    }
    autoSaveVarsWithTypes();
  });
  
  // Eye toggle for secret values
  const btnEye = document.createElement('button');
  btnEye.type = 'button';
  btnEye.className = 'btn-eye-toggle';
  btnEye.innerHTML = varType === 'secret' ? '👁️' : '';
  btnEye.title = 'Toggle visibility';
  btnEye.style.cssText = 'background: transparent; border: none; cursor: pointer; font-size: 0.85rem; padding: 2px 4px; opacity: 0.5;';
  if (isGhost || varType !== 'secret') btnEye.style.display = 'none';
  
  btnEye.addEventListener('click', () => {
    if (valInput.type === 'password') {
      valInput.type = 'text';
      btnEye.innerHTML = '🙈';
    } else {
      valInput.type = 'password';
      btnEye.innerHTML = '👁️';
    }
  });
  
  const btnRemove = document.createElement('button');
  btnRemove.type = 'button'; btnRemove.className = 'btn-remove-header'; btnRemove.innerHTML = '&times;';
  if (isGhost) btnRemove.style.visibility = 'hidden';
  
  btnRemove.onclick = () => {
    row.remove();
    autoSaveVarsWithTypes();
    if (envVarsContainer.querySelectorAll('.ghost-row').length === 0) addEnvVarRow('', '', true);
  };
  
  const activateGhost = () => {
    if (row.classList.contains('ghost-row')) {
      row.classList.remove('ghost-row');
      keyInput.placeholder = 'Chave'; valInput.placeholder = 'Valor';
      btnRemove.style.visibility = 'visible';
      typeSelect.style.visibility = 'visible';
      if (typeSelect.value === 'secret') btnEye.style.display = 'inline';
      addEnvVarRow('', '', true);
    }
  };
  
  keyInput.addEventListener('input', activateGhost);
  valInput.addEventListener('input', activateGhost);
  
  keyInput.addEventListener('change', autoSaveVarsWithTypes);
  valInput.addEventListener('change', autoSaveVarsWithTypes);
  
  row.appendChild(typeSelect);
  row.appendChild(keyInput);
  row.appendChild(valInput);
  if (!isGhost) row.appendChild(btnEye);
  row.appendChild(btnRemove);
  envVarsContainer.appendChild(row);
}

// Auto-saving logic with types
function autoSaveVarsWithTypes() {
  const newVars = {};
  envVarsContainer.querySelectorAll('.header-row:not(.ghost-row)').forEach(row => {
    const k = row.querySelector('.env-key').value.trim();
    const v = row.querySelector('.env-val').value;
    const t = row.querySelector('.env-type-select')?.value || 'default';
    if (k) newVars[k] = { value: v, type: t };
  });
  if (editingEnvIndex === -1) { envData.globals = newVars; } 
  else { envData.environments[editingEnvIndex].vars = newVars; }
  saveEnvironments();
}

// Migrate autoSaveVars to new format
function autoSaveVars() { autoSaveVarsWithTypes(); }

btnAddEnv.addEventListener('click', () => {
  const name = prompt('Nome do novo Ambiente:');
  if (name) {
    envData.environments.push({ name, vars: {} });
    editingEnvIndex = envData.environments.length - 1;
    currentEnvIndex = editingEnvIndex;
    localStorage.setItem('pm_env_index', editingEnvIndex);
    renderEnvManagerSidebar(); renderEnvVarsGrid(); saveEnvironments();
  }
});

btnDeleteEnv.addEventListener('click', () => {
  if (editingEnvIndex > -1) {
    if (confirm(`Excluir ambiente "${envData.environments[editingEnvIndex].name}"?`)) {
      envData.environments.splice(editingEnvIndex, 1);
      editingEnvIndex = -1; 
      currentEnvIndex = -1;
      localStorage.setItem('pm_env_index', -1);
      saveEnvironments();
      renderEnvManagerSidebar();
      renderEnvVarsGrid();
    }
  }
});


// ---------------------------------
// Postman JSON Importer
// ---------------------------------
btnImportPostman.addEventListener('click', () => { postmanImportFile.click(); });

postmanImportFile.addEventListener('change', (e) => {
  const file = e.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = async (event) => {
    try {
      const data = JSON.parse(event.target.result);
      if (data.info && data.info._postman_id && data.item) {
        // Postman Collection
        const newFolder = { id: generateId(), type: 'folder', name: data.info.name || 'Imported Collection', children: [] };
        parsePostmanCollection(data.item, newFolder.children);
        collectionsData.push(newFolder);
        await saveCollections();
        alert('Coleção do Postman importada com sucesso!');
      } else if (data._postman_variable_scope === 'environment' || (data.name && data.values)) {
        // Postman Environment
        const newEnv = { name: data.name || 'Imported Environment', vars: {} };
        if (Array.isArray(data.values)) {
          data.values.forEach(v => { if (v.enabled !== false && v.key) newEnv.vars[v.key] = v.value || ''; });
        }
        envData.environments.push(newEnv);
        editingEnvIndex = envData.environments.length - 1;
        currentEnvIndex = editingEnvIndex;
        await saveEnvironments();
        renderEnvManagerSidebar();
        renderEnvVarsGrid();
        alert('Ambiente do Postman importado com sucesso!');
      } else {
        alert('Formato de arquivo JSON do Postman não reconhecido.');
      }
    } catch(err) { alert('Erro ao ler o arquivo JSON: ' + err.message); }
    postmanImportFile.value = ''; // reset
  };
  reader.readAsText(file);
});

function parsePostmanCollection(items, parentArray) {
  items.forEach(item => {
    if (item.item) {
      const folder = { id: generateId(), type: 'folder', name: item.name, children: [] };
      parsePostmanCollection(item.item, folder.children);
      parentArray.push(folder);
    } else if (item.request) {
      const req = item.request;
      const method = typeof req.method === 'string' ? req.method : 'GET';
      let urlStr = '';
      if (typeof req.url === 'string') urlStr = req.url;
      else if (req.url && req.url.raw) urlStr = req.url.raw;
      
      const headersObj = {};
      if (Array.isArray(req.header)) {
        req.header.forEach(h => { if (h.key) headersObj[h.key] = h.value || ''; });
      }
      
      let bodyStr = '';
      if (req.body && req.body.raw) bodyStr = req.body.raw;
      
      const newReq = {
        id: generateId(), type: 'request', name: item.name,
        config: {
          method: method, url: urlStr, insecure: false, body: bodyStr, headers: headersObj,
          durationValue: 5, durationUnit: 'minutes', rateValue: 30, rateUnit: 'second', preRequestScript: '', postResponseScript: ''
        }
      };
      
      if (Array.isArray(item.event)) {
         item.event.forEach(ev => {
            if (ev.listen === 'prerequest' && ev.script && Array.isArray(ev.script.exec)) {
               newReq.config.preRequestScript = ev.script.exec.join('\n');
            } else if (ev.listen === 'test' && ev.script && Array.isArray(ev.script.exec)) {
               newReq.config.postResponseScript = ev.script.exec.join('\n');
            }
         });
      }
      parentArray.push(newReq);
    }
  });
}

// ---------------------------------
// Curl Parse & General UX
// parseCurl agora é carregado via curl-parser.js (módulo compartilhado global)
// ---------------------------------

function syncCurlToManualFields(parsed) {
  if (!parsed) return;
  manualMethod.value = parsed.method || 'GET'; updateMethodColor();
  manualUrl.value = parsed.url || ''; manualInsecure.checked = !!parsed.insecure; manualBody.value = parsed.body || '';
  headersContainer.innerHTML = '';
  if (parsed.headers) { Object.entries(parsed.headers).forEach(([key, val]) => addHeaderRow(key, val)); }
}

function updateCurlPreview() {
  const curlStr = curlInput.value.trim(); const parsed = parseCurl(curlStr);
  if (parsed && parsed.url) {
    previewMethod.textContent = parsed.method; previewSSL.textContent = parsed.insecure ? 'Sim' : 'Não';
    previewUrl.textContent = parsed.url; curlPreview.classList.remove('hidden'); syncCurlToManualFields(parsed);
  } else { curlPreview.classList.add('hidden'); }
}

function addHeaderRow(key = '', val = '') {
  const row = document.createElement('div'); row.className = 'header-row';
  row.innerHTML = `<input type="text" class="text-input header-key" placeholder="Chave" value="${key}">
                   <input type="text" class="text-input header-value" placeholder="Valor" value="${val}">
                   <button class="btn btn-danger btn-sm btnRemoveRow">✕</button>`;
  row.querySelector('.btnRemoveRow').onclick = () => row.remove();
  headersContainer.appendChild(row);
}

function renderLogLine(log) {
  const isScrolledToBottom = consoleOutput.scrollHeight - consoleOutput.clientHeight <= consoleOutput.scrollTop + 30;
  const line = document.createElement('div'); line.className = `log-line ${log.level}`; line.dataset.type = log.type;
  const timeSpan = document.createElement('span'); timeSpan.className = 'log-time'; timeSpan.textContent = `[${log.timestamp}]`;
  const tagSpan = document.createElement('span'); tagSpan.className = `log-tag ${log.type}`; tagSpan.textContent = log.type;
  const msgSpan = document.createElement('span'); msgSpan.className = 'log-message'; msgSpan.textContent = log.message;
  line.appendChild(timeSpan); line.appendChild(tagSpan); line.appendChild(msgSpan);
  consoleOutput.appendChild(line);
  if (isScrolledToBottom) consoleOutput.scrollTop = consoleOutput.scrollHeight;
}

function refreshConsoleLogs() {
  consoleOutput.innerHTML = '';
  const filtered = allLogsArray.filter(log => activeFilter === 'all' || log.type === activeFilter);
  if (filtered.length === 0) { consoleOutput.innerHTML = '<div class="console-placeholder">Nenhum log corresponde a este filtro.</div>'; } else { filtered.forEach(log => renderLogLine(log)); }
}

function connectSSE() {
  if (sseSource) sseSource.close(); sseSource = new EventSource('/api/events');
  sseSource.addEventListener('stats', (e) => { currentStats = JSON.parse(e.data); updateUIStats(currentStats); });
  sseSource.addEventListener('initialLogs', (e) => { allLogsArray = JSON.parse(e.data); refreshConsoleLogs(); });
  sseSource.addEventListener('log', (e) => {
    const log = JSON.parse(e.data); const placeholder = consoleOutput.querySelector('.console-placeholder');
    if (placeholder) consoleOutput.innerHTML = '';
    allLogsArray.push(log); if (allLogsArray.length > 500) allLogsArray.shift();
    if (activeFilter === 'all' || activeFilter === log.type) renderLogLine(log);
  });
  sseSource.onerror = () => { statusText.textContent = 'Erro de conexão'; statusBadge.className = 'status-badge'; };
}

function updateUIStats(stats) {
  statusText.textContent = stats.status === 'running' ? 'Executando' : stats.status === 'stopping' ? 'Interrompendo' : 'Pronto';
  statusBadge.className = `status-badge ${stats.status}`;
  const isDisabled = stats.status !== 'idle';
  curlInput.disabled = manualMethod.disabled = manualUrl.disabled = manualBody.disabled = manualInsecure.disabled = preScript.disabled = postScript.disabled = isDisabled;
  headersContainer.querySelectorAll('.btn-remove-header, input').forEach(el => el.disabled = isDisabled);
  btnAddHeader.disabled = durationValue.disabled = durationUnit.disabled = rateValue.disabled = rateUnit.disabled = isDisabled;
  btnStart.disabled = isDisabled; btnStop.disabled = stats.status !== 'running';
  metricTotal.textContent = stats.totalSent; metricSuccess.textContent = stats.totalSuccess; metricFailed.textContent = stats.totalFailed;
  metricRetries.textContent = stats.totalRetries; metricPending.textContent = stats.pendingCount; metricRetryQueue.textContent = stats.retryQueueCount;
}

setInterval(() => {
  if (!currentStats || currentStats.status !== 'running') {
    if (chartData.labels.length > 0 && chartData.datasets[0].data[chartData.datasets[0].data.length - 1] !== 0) updateChart(0, 0); return;
  }
  const diffSent = Math.max(0, currentStats.totalSent - lastTotalSent);
  const diffSuccess = Math.max(0, currentStats.totalSuccess - lastTotalSuccess);
  lastTotalSent = currentStats.totalSent; lastTotalSuccess = currentStats.totalSuccess;
  updateChart(diffSent, diffSuccess);
}, 1000);

function updateChart(sent, success) {
  chartData.labels.push(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }));
  chartData.datasets[0].data.push(sent); chartData.datasets[1].data.push(success);
  if (chartData.labels.length > maxGraphPoints) { chartData.labels.shift(); chartData.datasets[0].data.shift(); chartData.datasets[1].data.shift(); }
  if (performanceChart) performanceChart.update('none');
}

configTabButtons.forEach(btn => {
  btn.addEventListener('click', () => {
    configTabButtons.forEach(b => b.classList.remove('active'));
    document.querySelectorAll('.config-content').forEach(c => c.classList.add('hidden'));
    btn.classList.add('active');
    document.getElementById(btn.dataset.configTab).classList.remove('hidden');
  });
});

// Unitary Response Tabs
const unitTabButtons = document.querySelectorAll('[data-unit-tab]');
unitTabButtons.forEach(btn => {
  btn.addEventListener('click', () => {
    unitTabButtons.forEach(b => b.classList.remove('active'));
    document.querySelectorAll('.unit-content').forEach(c => c.classList.add('hidden'));
    btn.classList.add('active');
    document.getElementById(btn.dataset.unitTab).classList.remove('hidden');
  });
});

// Body Sub-tabs (Pretty / Raw / Preview)
const subTabButtons = document.querySelectorAll('[data-sub-tab]');
subTabButtons.forEach(btn => {
  btn.addEventListener('click', () => {
    subTabButtons.forEach(b => b.classList.remove('active'));
    document.querySelectorAll('.sub-content').forEach(c => {
      c.classList.add('hidden');
      c.classList.remove('active');
    });
    btn.classList.add('active');
    const target = document.getElementById(btn.dataset.subTab);
    if (target) {
      target.classList.remove('hidden');
      target.classList.add('active');
    }
  });
});

// Response Tabs (Load Test)
responseTabButtons.forEach(btn => {
  btn.addEventListener('click', () => {
    responseTabButtons.forEach(b => b.classList.remove('active'));
    document.querySelectorAll('.response-content').forEach(c => c.classList.add('hidden'));
    btn.classList.add('active');
    document.getElementById(btn.dataset.responseTab).classList.remove('hidden');
    logsActionGroup.style.display = btn.dataset.responseTab === 'logs-panel' ? 'flex' : 'none';
  });
});

// --- Timeline Renderer ---
function renderTimeline(timing, container) {
  if (!timing) return;
  const total = timing.total || 1;
  const percent = (val) => Math.max(0.5, ((val / total) * 100)).toFixed(1);
  
  const items = [
    { label: 'DNS Lookup', ms: timing.dns, color: 'hsl(265, 85%, 65%)' },
    { label: 'TCP Handshake', ms: timing.tcp, color: 'hsl(25, 95%, 55%)' },
    { label: 'TLS Handshake', ms: timing.tls, color: 'hsl(145, 80%, 42%)' },
    { label: 'Waiting (TTFB)', ms: timing.wait, color: 'hsl(42, 100%, 52%)' },
    { label: 'Content Download', ms: timing.download, color: 'hsl(224, 100%, 65%)' }
  ];
  
  container.innerHTML = '';
  
  // Total bar
  const totalRow = document.createElement('div');
  totalRow.style.cssText = 'display: flex; flex-wrap: wrap; height: 28px; border-radius: 6px; overflow: hidden; margin-bottom: 10px; background: hsla(225,22%,6%,0.8);';
  items.forEach(item => {
    if (item.ms > 0) {
      const seg = document.createElement('div');
      seg.style.cssText = `width: ${percent(item.ms)}%; min-width: 3px; height: 100%; background: ${item.color}; display: flex; align-items: center; justify-content: center; font-size: 0.6rem; font-weight: 700; color: #fff;`;
      seg.title = `${item.label}: ${item.ms}ms`;
      seg.textContent = item.ms + 'ms';
      totalRow.appendChild(seg);
    }
  });
  container.appendChild(totalRow);
  
  // Breakdown rows
  items.forEach(item => {
    const row = document.createElement('div');
    row.style.cssText = 'display: flex; align-items: center; gap: 10px; padding: 4px 8px; border-radius: 4px; font-size: 0.75rem;';
    row.innerHTML = `<span style="width: 140px; font-weight: 600; color: var(--text-secondary);">${item.label}</span>
                     <span style="width: 50px; font-family: var(--font-mono); color: var(--text-primary); font-weight: 600;">${item.ms} ms</span>
                     <div style="flex-grow: 1; height: 6px; background: hsla(225,22%,10%,0.8); border-radius: 3px; overflow: hidden;">
                       <div style="height: 100%; width: ${percent(item.ms)}%; background: ${item.color}; border-radius: 3px; min-width: 2px;"></div>
                     </div>`;
    container.appendChild(row);
  });
  
  // Summary
  const summary = document.createElement('div');
  summary.style.cssText = 'margin-top: 12px; padding: 10px; background: hsla(224,100%,65%,0.05); border: 1px solid hsla(224,100%,65%,0.15); border-radius: 6px; font-size: 0.82rem; color: var(--text-primary);';
  summary.innerHTML = `<strong style="color: var(--color-primary);">Total:</strong> ${timing.total}ms &nbsp;|&nbsp; <strong>TTFB:</strong> ${timing.ttfb || timing.total}ms`;
  container.appendChild(summary);
}

// --- XML Detection & Formatting (Visualizer) ---
function isXmlResponse(bodyText) {
  return bodyText && typeof bodyText === 'string' && bodyText.trim().startsWith('<?xml') || (bodyText.trim().startsWith('<') && bodyText.includes('</'));
}

function formatXml(xml) {
  let formatted = '';
  let indent = 0;
  const tab = '  ';
  // Simple pretty-print
  xml = xml.replace(/>\s*</g, '><'); // remove whitespace between tags
  xml = xml.replace(/<([^/!][^>]*)>/g, (match) => {
    if (match.endsWith('/>')) return match;
    const out = tab.repeat(indent) + match + '\n';
    indent++;
    return out;
  });
  xml = xml.replace(/<\/([^>]+)>/g, (match) => {
    indent = Math.max(0, indent - 1);
    return tab.repeat(indent) + match + '\n';
  });
  return xml.trim();
}

function updateMethodColor() { manualMethod.setAttribute('data-method', manualMethod.value); }
manualMethod.addEventListener('change', updateMethodColor);
btnAddHeader.addEventListener('click', () => addHeaderRow());

// Send Action
btnStart.addEventListener('click', async () => {
  const urlVal = manualUrl.value.trim();
  if (!urlVal) return alert('Por favor, informe a URL do endpoint.');
  
  syncUrlFromParams();

  let variables = { ...envData.globals };
  let currentEnvVars = {};
  if (currentEnvIndex > -1 && envData.environments[currentEnvIndex]) {
    currentEnvVars = { ...envData.environments[currentEnvIndex].vars };
    variables = { ...variables, ...currentEnvVars };
  }
  
  let baseConfig = getConfigFromUI();
  let payload = { 
    ...baseConfig, 
    mode: 'manual', 
    variables,
    globalVars: { ...envData.globals },
    envVars: currentEnvVars
  };
  
  // -- PHASE 3: HISTORY AUTO-SAVE --
  let historyFolder = collectionsData.find(f => f.type === 'folder' && f.name === 'Histórico');
  if (!historyFolder) {
    historyFolder = { id: generateId(), type: 'folder', name: 'Histórico', children: [] };
    collectionsData.push(historyFolder);
  }
  const dateStr = new Date().toLocaleString();
  const historyReq = {
    id: generateId(),
    type: 'request',
    name: `${baseConfig.method} ${baseConfig.url.split('?')[0].split('/').pop() || 'Req'} (${dateStr})`,
    config: JSON.parse(JSON.stringify(baseConfig))
  };
  historyFolder.children.unshift(historyReq);
  if (historyFolder.children.length > 50) historyFolder.children.pop(); // Keep last 50
  saveCollections();
  renderCollections(); // Refresh UI instantly

  if (executionMode.value === 'unit') {
    unitStatus.textContent = 'Enviando...'; unitStatus.style.color = 'var(--text-secondary)';
    unitTime.textContent = '-'; unitSize.textContent = '-';
    unitBodyRaw.textContent = 'Aguardando resposta...'; unitBodyPretty.textContent = 'Aguardando resposta...'; document.getElementById('unitBodyPreview').srcdoc = ''; unitConsolePre.textContent = 'Aguardando resposta...'; unitHeadersPre.textContent = '';
    
    // Inject cookies into payload
    const cookieHeader = getCookieHeader(payload.url);
    if (cookieHeader) {
      payload.headers = payload.headers || {};
      const existingCookie = payload.headers['Cookie'] || payload.headers['cookie'] || '';
      payload.headers['Cookie'] = existingCookie ? existingCookie + '; ' + cookieHeader : cookieHeader;
    }
    
    // Resolve variables locally for preview/backend consumption
    payload.url = applyEnvVariables(payload.url);
    payload.body = applyEnvVariables(payload.body);
    for (let k in payload.headers) payload.headers[k] = applyEnvVariables(payload.headers[k]);

    try {
      const res = await fetch('/api/send-single', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload)
      });
      const data = await res.json();
      
      // Capture cookies from response
      if (data.headers && (data.headers['set-cookie'] || data.headers['Set-Cookie'])) {
        captureCookies(payload.url, data.headers);
      }
      
      // Auto-save PM Environments mutated by scripts!
      let varsChanged = false;
      if (data.mutatedGlobals) {
         envData.globals = data.mutatedGlobals;
         varsChanged = true;
      }
      if (data.mutatedEnv && currentEnvIndex > -1) {
         envData.environments[currentEnvIndex].vars = data.mutatedEnv;
         varsChanged = true;
      }
      if (varsChanged) {
         saveEnvironments();
         renderEnvVarsGrid(); // Refresh UI silently
      }
      
      unitStatus.textContent = data.status + (data.success ? ' OK' : ' Error');
      unitStatus.style.color = data.status >= 200 && data.status < 300 ? 'var(--color-success)' : 'var(--color-danger)';
      unitTime.textContent = data.time + ' ms';
      unitSize.textContent = data.size + ' B';
      
      let bodyText = typeof data.body === 'object' ? JSON.stringify(data.body, null, 2) : String(data.body || '');
      let isHtml = bodyText.toLowerCase().includes('<!doctype') || bodyText.toLowerCase().includes('<html');
      
      // --- RAW TAB ---
      document.getElementById('unitBodyRaw').textContent = bodyText;
      
      // --- PRETTY TAB ---
      const prettyPre = document.getElementById('unitBodyPretty');
      if (isHtml) {
         // Format HTML with indentation (like ApiDog/Postman)
         prettyPre.textContent = formatHtml(bodyText);
      } else if (typeof data.body === 'object' && data.body !== null) {
         prettyPre.innerHTML = syntaxHighlight(JSON.stringify(data.body, null, 2));
      } else {
         try {
           const parsed = JSON.parse(bodyText);
           prettyPre.innerHTML = syntaxHighlight(JSON.stringify(parsed, null, 2));
         } catch(e) {
           prettyPre.textContent = bodyText || 'No body content';
         }
      }
      
      // --- PREVIEW TAB ---
      const iframe = document.getElementById('unitBodyPreview');
      if (isHtml) {
          iframe.srcdoc = bodyText;
      } else {
          iframe.srcdoc = '';
      }

      // Headers
      document.getElementById('unitHeadersPre').textContent = JSON.stringify(data.headers, null, 2) || '';
      
      // --- TIMELINE TAB ---
      const tabTimeline = document.getElementById('tabTimeline');
      const timelineContent = document.getElementById('timelineContent');
      if (data.timing) {
        tabTimeline.style.display = 'inline-block';
        renderTimeline(data.timing, timelineContent);
      } else {
        tabTimeline.style.display = 'none';
      }
      
      // Console
      const consolePre = document.getElementById('unitConsolePre');
      consolePre.textContent = '';
      if (data.preScriptLogs && data.preScriptLogs.length) {
         consolePre.textContent += '--- PRE-SCRIPT LOGS ---\n' + data.preScriptLogs.join('\n') + '\n\n';
      }
      if (data.postScriptLogs && data.postScriptLogs.length) {
         consolePre.textContent += '--- POST-SCRIPT LOGS ---\n' + data.postScriptLogs.join('\n') + '\n\n';
      }
      if (!consolePre.textContent) {
         consolePre.textContent = 'Nenhum log gerado pelos scripts.';
      }
      
      // Activate correct tab
      document.querySelector('[data-unit-tab="unit-body"]').click();
      if (isHtml) {
         // Auto-switch to Preview for HTML responses (like ApiDog)
         const previewBtn = document.querySelector('[data-sub-tab="body-preview"]');
         if (previewBtn) previewBtn.click();
      } else {
         const prettyBtn = document.querySelector('[data-sub-tab="body-pretty"]');
         if (prettyBtn) prettyBtn.click();
      }
    } catch(err) {
      unitStatus.textContent = 'Network Error'; unitStatus.style.color = 'var(--color-danger)';
      unitBodyRaw.textContent = String(err); unitBodyPretty.textContent = String(err);
    }
    return;
  }

  // LOAD TEST MODE
  try {
    const res = await fetch('/api/start', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
    const data = await res.json();
    if (!res.ok) { alert(`Erro: ${data.error}`); } 
    else {
      chartData.labels = []; chartData.datasets[0].data = []; chartData.datasets[1].data = [];
      lastTotalSent = 0; lastTotalSuccess = 0; consoleOutput.innerHTML = '';
      const logsTabBtn = document.querySelector('[data-response-tab="logs-panel"]'); if (logsTabBtn) logsTabBtn.click();
      if (!sseSource || sseSource.readyState === EventSource.CLOSED) { connectSSE(); }
    }
  } catch(err) { alert('Erro ao contactar o backend: ' + err.message); }
});

btnStop.addEventListener('click', async () => { try { await fetch('/api/stop', { method: 'POST' }); } catch (err) { alert(err.message); } });
btnShutdown.addEventListener('click', async () => { if (confirm('Desligar o servidor disparador?')) { try { await fetch('/api/shutdown', { method: 'POST' }); shutdownOverlay.classList.remove('hidden'); if (sseSource) sseSource.close(); } catch (err) { shutdownOverlay.classList.remove('hidden'); } } });
btnClearConsole.addEventListener('click', () => { allLogsArray = []; consoleOutput.innerHTML = '<div class="console-placeholder">Console limpo.</div>'; });
filterTabs.forEach(tab => { tab.addEventListener('click', () => { filterTabs.forEach(t => t.classList.remove('active')); tab.classList.add('active'); activeFilter = tab.dataset.filter; refreshConsoleLogs(); }); });
curlInput.addEventListener('input', updateCurlPreview);

closeBtnModals.forEach(btn => { btn.addEventListener('click', (e) => { e.target.closest('.modal-overlay').classList.add('hidden'); }); });

// ---------------------------------
// UI Resizers & Splitters (Fase 5)
// ---------------------------------
function initResizers() {
  const leftSidebar = document.getElementById('left-sidebar');
  const rightSidebar = document.getElementById('right-sidebar');
  const topSection = document.getElementById('main-top-section');
  
  const resizerLeft = document.getElementById('resizer-left');
  const resizerRight = document.getElementById('resizer-right');
  const resizerMid = document.getElementById('resizer-mid');

  // Load from LocalStorage
  const savedLeft = localStorage.getItem('pm_left_width');
  const savedRight = localStorage.getItem('pm_right_width');
  const savedTop = localStorage.getItem('pm_top_height');
  if (savedLeft && leftSidebar) leftSidebar.style.width = savedLeft + 'px';
  if (savedRight && rightSidebar) rightSidebar.style.width = savedRight + 'px';
  if (savedTop && topSection) { topSection.style.flex = '0 0 ' + savedTop + 'px'; }

  let isResizing = false;
  let currentResizer = null;
  let startX = 0, startY = 0;
  let startWidth = 0, startHeight = 0;

  function onMouseDown(e, resizer) {
    isResizing = true;
    currentResizer = resizer;
    resizer.classList.add('resizing');
    startX = e.clientX;
    startY = e.clientY;
    
    if (resizer === resizerLeft) startWidth = leftSidebar.getBoundingClientRect().width;
    if (resizer === resizerRight) startWidth = rightSidebar.getBoundingClientRect().width;
    if (resizer === resizerMid) startHeight = topSection.getBoundingClientRect().height;
    
    document.body.style.cursor = resizer === resizerMid ? 'ns-resize' : 'ew-resize';
    document.body.style.userSelect = 'none';
  }

  function onMouseMove(e) {
    if (!isResizing) return;
    
    if (currentResizer === resizerLeft) {
      const newWidth = Math.max(200, Math.min(800, startWidth + (e.clientX - startX)));
      leftSidebar.style.width = newWidth + 'px';
      localStorage.setItem('pm_left_width', newWidth);
    } 
    else if (currentResizer === resizerRight) {
      const newWidth = Math.max(200, Math.min(800, startWidth - (e.clientX - startX)));
      rightSidebar.style.width = newWidth + 'px';
      localStorage.setItem('pm_right_width', newWidth);
    }
    else if (currentResizer === resizerMid) {
      const newHeight = Math.max(100, Math.min(window.innerHeight - 200, startHeight + (e.clientY - startY)));
      topSection.style.flex = '0 0 ' + newHeight + 'px';
      localStorage.setItem('pm_top_height', newHeight);
    }
  }

  function onMouseUp() {
    if (isResizing) {
      isResizing = false;
      currentResizer.classList.remove('resizing');
      currentResizer = null;
      document.body.style.cursor = 'default';
      document.body.style.userSelect = 'auto';
    }
  }

  if(resizerLeft) resizerLeft.addEventListener('mousedown', (e) => onMouseDown(e, resizerLeft));
  if(resizerRight) resizerRight.addEventListener('mousedown', (e) => onMouseDown(e, resizerRight));
  if(resizerMid) resizerMid.addEventListener('mousedown', (e) => onMouseDown(e, resizerMid));

  document.addEventListener('mousemove', onMouseMove);
  document.addEventListener('mouseup', onMouseUp);

  // Toggle Buttons Logic
  const btnToggleLeft = document.getElementById('btnToggleLeft');
  const btnToggleRight = document.getElementById('btnToggleRight');

  if (btnToggleLeft) {
    btnToggleLeft.addEventListener('click', () => {
      if (leftSidebar.style.display === 'none') {
        leftSidebar.style.display = 'flex';
        resizerLeft.style.display = 'block';
      } else {
        leftSidebar.style.display = 'none';
        resizerLeft.style.display = 'none';
      }
    });
  }

  if (btnToggleRight) {
    btnToggleRight.addEventListener('click', () => {
      if (rightSidebar.style.display === 'none') {
        rightSidebar.style.display = 'flex';
        resizerRight.style.display = 'block';
      } else {
        rightSidebar.style.display = 'none';
        resizerRight.style.display = 'none';
      }
    });
  }
}

// ---------------------------------
// GraphQL Handler
// ---------------------------------
const graphqlEndpoint = document.getElementById('graphqlEndpoint');
const graphqlQuery = document.getElementById('graphqlQuery');
const graphqlVariables = document.getElementById('graphqlVariables');
const btnSendGraphQL = document.getElementById('btnSendGraphQL');
const btnIntrospect = document.getElementById('btnIntrospect');

btnSendGraphQL.addEventListener('click', async () => {
  const url = graphqlEndpoint.value.trim();
  const query = graphqlQuery.value.trim();
  let variables = {};
  
  if (!url || !query) return alert('Preencha endpoint e query GraphQL.');
  
  try {
    const varsStr = graphqlVariables.value.trim();
    if (varsStr) variables = JSON.parse(varsStr);
  } catch(e) {
    return alert('Variables JSON inválido: ' + e.message);
  }
  
  // Preencher URL bar com o endpoint para preview
  manualUrl.value = url;
  manualMethod.value = 'POST';
  updateMethodColor();
  
  unitStatus.textContent = 'GraphQL...';
  unitStatus.style.color = 'var(--text-secondary)';
  unitTime.textContent = '-'; unitSize.textContent = '-';
  unitBodyRaw.textContent = 'Aguardando resposta...';
  unitBodyPretty.textContent = 'Aguardando resposta...';
  
  try {
    const res = await fetch('/api/graphql-proxy', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url, query, variables })
    });
    const data = await res.json();
    
    unitStatus.textContent = data.status || '200';
    unitStatus.style.color = 'var(--color-success)';
    unitTime.textContent = '-';
    unitSize.textContent = JSON.stringify(data.body).length + ' B';
    
    const bodyText = typeof data.body === 'object' ? JSON.stringify(data.body, null, 2) : String(data.body || '');
    document.getElementById('unitBodyRaw').textContent = bodyText;
    document.getElementById('unitBodyPretty').innerHTML = syntaxHighlight(JSON.stringify(data.body, null, 2));
    document.getElementById('unitHeadersPre').textContent = JSON.stringify(data.headers, null, 2);
    
    document.querySelector('[data-unit-tab="unit-body"]').click();
    document.querySelector('[data-sub-tab="body-pretty"]').click();
  } catch(err) {
    unitStatus.textContent = 'Error';
    unitStatus.style.color = 'var(--color-danger)';
    document.getElementById('unitBodyRaw').textContent = err.message;
    document.getElementById('unitBodyPretty').textContent = err.message;
  }
});

btnIntrospect.addEventListener('click', async () => {
  const url = graphqlEndpoint.value.trim();
  if (!url) return alert('Informe o endpoint GraphQL primeiro.');
  
  const introspectionQuery = `{
  __schema {
    queryType { name }
    mutationType { name }
    subscriptionType { name }
    types {
      name kind description fields { name type { name kind ofType { name kind } } }
    }
  }
}`;
  graphqlQuery.value = introspectionQuery;
  graphqlVariables.value = '{}';
  btnSendGraphQL.click();
});

// ---------------------------------
// WebSocket Handler
// ---------------------------------
let wsConnection = null;
const wsUrlInput = document.getElementById('wsUrl');
const wsLog = document.getElementById('wsLog');
const wsMessage = document.getElementById('wsMessage');
const btnWsConnect = document.getElementById('btnWsConnect');
const btnWsDisconnect = document.getElementById('btnWsDisconnect');
const btnWsSend = document.getElementById('btnWsSend');

function wsAppendLog(msg, type = 'info') {
  const time = new Date().toLocaleTimeString();
  const prefix = type === 'sent' ? '⬆️' : type === 'received' ? '⬇️' : '📌';
  wsLog.value += `[${time}] ${prefix} ${msg}\n`;
  wsLog.scrollTop = wsLog.scrollHeight;
}

btnWsConnect.addEventListener('click', () => {
  const url = wsUrlInput.value.trim();
  if (!url) return alert('Informe a URL do WebSocket.');
  try {
    wsConnection = new WebSocket(url);
    wsConnection.onopen = () => {
      wsAppendLog('Conectado a ' + url, 'system');
      btnWsConnect.disabled = true;
      btnWsDisconnect.disabled = false;
      btnWsSend.disabled = false;
    };
    wsConnection.onmessage = (e) => wsAppendLog(e.data, 'received');
    wsConnection.onerror = () => wsAppendLog('Erro de conexão', 'error');
    wsConnection.onclose = () => {
      wsAppendLog('Desconectado', 'system');
      btnWsConnect.disabled = false;
      btnWsDisconnect.disabled = true;
      btnWsSend.disabled = true;
      wsConnection = null;
    };
  } catch(e) {
    wsAppendLog('Falha ao conectar: ' + e.message, 'error');
  }
});

btnWsDisconnect.addEventListener('click', () => {
  if (wsConnection) wsConnection.close();
});

btnWsSend.addEventListener('click', () => {
  const msg = wsMessage.value.trim();
  if (!msg || !wsConnection) return;
  wsConnection.send(msg);
  wsAppendLog(msg, 'sent');
  wsMessage.value = '';
});

// ---------------------------------
// Response Diff (Histórico)
// ---------------------------------
let lastResponseBody = null;

function renderDiff(newBody) {
  if (!lastResponseBody) {
    lastResponseBody = newBody;
    return 'Primeira chamada — diff disponível na próxima iteração.';
  }
  const prev = typeof lastResponseBody === 'string' ? lastResponseBody : JSON.stringify(lastResponseBody, null, 2);
  const curr = typeof newBody === 'string' ? newBody : JSON.stringify(newBody, null, 2);
  
  const prevLines = prev.split('\n');
  const currLines = curr.split('\n');
  let diff = '';
  const maxLen = Math.max(prevLines.length, currLines.length);
  let changes = 0;
  
  for (let i = 0; i < maxLen; i++) {
    const p = prevLines[i] || '';
    const c = currLines[i] || '';
    if (p !== c) {
      diff += `- ${p}\n+ ${c}\n`;
      changes++;
    } else {
      diff += `  ${p}\n`;
    }
  }
  
  lastResponseBody = newBody;
  return diff || 'Sem diferenças detectadas.';
}

// ---------------------------------
// Fase 5: Tema Light/Dark (5.3)
// ---------------------------------
let currentTheme = localStorage.getItem('pm_theme') || 'dark';
applyTheme(currentTheme);

function applyTheme(theme) {
  const root = document.documentElement;
  if (theme === 'light') {
    root.style.setProperty('--bg-primary', 'hsl(210, 40%, 96%)');
    root.style.setProperty('--bg-secondary', 'hsl(210, 20%, 92%)');
    root.style.setProperty('--bg-card', 'hsla(0, 0%, 100%, 0.85)');
    root.style.setProperty('--bg-card-solid', 'hsl(0, 0%, 98%)');
    root.style.setProperty('--bg-input', 'hsla(0, 0%, 100%, 0.7)');
    root.style.setProperty('--bg-hover', 'hsla(210, 20%, 88%, 0.8)');
    root.style.setProperty('--border-color', 'hsla(210, 10%, 75%, 0.5)');
    root.style.setProperty('--text-primary', 'hsl(220, 20%, 10%)');
    root.style.setProperty('--text-secondary', 'hsl(220, 10%, 40%)');
    root.style.setProperty('--text-muted', 'hsl(220, 8%, 55%)');
    document.querySelector('.glass-bg').style.opacity = '0.3';
  } else {
    // Reset to dark (CSS variables padrão)
    root.style.removeProperty('--bg-primary');
    root.style.removeProperty('--bg-secondary');
    root.style.removeProperty('--bg-card');
    root.style.removeProperty('--bg-card-solid');
    root.style.removeProperty('--bg-input');
    root.style.removeProperty('--bg-hover');
    root.style.removeProperty('--border-color');
    root.style.removeProperty('--text-primary');
    root.style.removeProperty('--text-secondary');
    root.style.removeProperty('--text-muted');
    document.querySelector('.glass-bg').style.opacity = '1';
  }
}

document.getElementById('btnToggleTheme').addEventListener('click', () => {
  currentTheme = currentTheme === 'dark' ? 'light' : 'dark';
  localStorage.setItem('pm_theme', currentTheme);
  applyTheme(currentTheme);
  document.getElementById('btnToggleTheme').textContent = currentTheme === 'dark' ? '🌙 Dark' : '☀️ Light';
});

// ---------------------------------
// Fase 5: Keyboard Shortcuts (5.4)
// ---------------------------------
document.addEventListener('keydown', (e) => {
  if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA' || e.target.tagName === 'SELECT') return;
  
  if (e.ctrlKey && e.key === 'Enter') {
    e.preventDefault();
    document.getElementById('btnStart').click();
  } else if (e.ctrlKey && e.key === 's') {
    e.preventDefault();
    document.getElementById('btnSaveRequest').click();
  } else if (e.ctrlKey && e.shiftKey && e.key === 'S') {
    e.preventDefault();
    document.getElementById('btnSaveAsRequest').click();
  } else if (e.key === 'F1') {
    alert('Atalhos:\nCtrl+Enter = Enviar\nCtrl+S = Salvar\nCtrl+Shift+S = Salvar Como\nCtrl+1..9 = Abas de config');
  } else if (e.ctrlKey && e.key >= '1' && e.key <= '9') {
    e.preventDefault();
    const tabs = document.querySelectorAll('[data-config-tab]');
    const idx = parseInt(e.key) - 1;
    if (tabs[idx]) tabs[idx].click();
  }
});

// ---------------------------------
// Fase 5: Export/Import Workspace (5.1 - CLI-like)
// ---------------------------------
document.getElementById('btnExportWorkspace').addEventListener('click', () => {
  const exportData = {
    exportedAt: new Date().toISOString(),
    name: 'Workspace Export',
    collections: collectionsData,
    environments: envData,
    activeWorkspace: activeWorkspaceId
  };
  const blob = new Blob([JSON.stringify(exportData, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `postman-dispatcher-export-${new Date().toISOString().slice(0,10)}.json`;
  a.click();
  URL.revokeObjectURL(url);
});

document.getElementById('btnImportWorkspace').addEventListener('click', () => {
  document.getElementById('workspaceImportFile').click();
});

document.getElementById('workspaceImportFile').addEventListener('change', (e) => {
  const file = e.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = async () => {
    try {
      const data = JSON.parse(reader.result);
      if (data.collections && Array.isArray(data.collections)) {
        collectionsData = data.collections;
        await saveCollections();
      }
      if (data.environments) {
        envData = data.environments;
        await saveEnvironments();
      }
      renderCollections();
      renderEnvManagerSidebar();
      renderEnvVarsGrid();
      alert('Workspace importado com sucesso!');
    } catch(err) {
      alert('Erro ao importar: ' + err.message);
    }
    document.getElementById('workspaceImportFile').value = '';
  };
  reader.readAsText(file);
});

// ---------------------------------
// Fase 5: OpenAPI Generator (5.2)
// ---------------------------------
document.getElementById('btnExportOpenAPI').addEventListener('click', () => {
  const paths = {};
  const schemas = {};
  
  function collectPaths(tree, baseUrl = '') {
    tree.forEach(node => {
      if (node.type === 'request') {
        const cfg = node.config;
        let urlPath = '/';
        try {
          const u = new URL(cfg.url.startsWith('http') ? cfg.url : 'http://localhost' + cfg.url);
          urlPath = u.pathname || '/';
          baseUrl = u.origin;
        } catch(e) {
          urlPath = cfg.url || '/';
        }
        if (!paths[urlPath]) paths[urlPath] = {};
        const parameters = [];
        const urlParts = cfg.url.split('?');
        if (urlParts[1]) {
          urlParts[1].split('&').forEach(p => {
            const kv = p.split('=');
            if (kv[0]) parameters.push({ name: decodeURIComponent(kv[0]), in: 'query', schema: { type: 'string' } });
          });
        }
        paths[urlPath][cfg.method.toLowerCase()] = {
          summary: node.name,
          operationId: node.name.replace(/\s+/g, '_').toLowerCase(),
          parameters,
          responses: { '200': { description: 'OK' } }
        };
      }
      if (node.children) collectPaths(node.children, baseUrl);
    });
  }
  collectPaths(collectionsData);
  
  const openapi = {
    openapi: '3.0.3',
    info: { title: 'API Export - Postman Dispatcher', version: '1.0.0', description: 'Gerado automaticamente pelo Postman Dispatcher' },
    servers: [{ url: 'http://localhost:3000' }],
    paths,
    components: { schemas }
  };
  
  const blob = new Blob([JSON.stringify(openapi, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'openapi-spec.json';
  a.click();
  URL.revokeObjectURL(url);
});

// ---------------------------------
// Fase 4.1: Collection Runner UI + Delay Config
// ---------------------------------
function enhancedRunCollection(folderNode, delayMs = 0, iterations = 1) {
  const requests = [];
  function collectReqs(n) {
    if (n.type === 'request') requests.push(n);
    else if (n.type === 'folder' && n.children) n.children.forEach(collectReqs);
  }
  collectReqs(folderNode);
  if (requests.length === 0) return;
  
  executionMode.value = 'unit';
  executionMode.dispatchEvent(new Event('change'));
  unitStatus.textContent = 'Runner em Progresso...';
  unitStatus.style.color = 'var(--text-secondary)';
  unitTime.textContent = '-'; unitSize.textContent = '-';
  unitBodyPretty.textContent = '--- COLLECTION RUNNER LOG ---\n';
  document.querySelector('[data-unit-tab="unit-body"]').click();
  
  let totalTests = 0, passed = 0, failed = 0;
  const testResults = [];
  
  (async () => {
    for (let i = 0; i < iterations; i++) {
      for (let reqNode of requests) {
        if (delayMs > 0) await new Promise(r => setTimeout(r, delayMs));
        
        let variables = { ...envData.globals };
        let currentEnvVars = {};
        if (currentEnvIndex > -1 && envData.environments[currentEnvIndex]) {
          currentEnvVars = { ...envData.environments[currentEnvIndex].vars };
          variables = { ...variables, ...currentEnvVars };
        }
        
        const payload = { ...reqNode.config, mode: 'manual', variables, globalVars: { ...envData.globals }, envVars: currentEnvVars };
        payload.url = applyEnvVariables(payload.url);
        payload.body = applyEnvVariables(payload.body);
        for (let k in payload.headers) payload.headers[k] = applyEnvVariables(payload.headers[k]);
        
        unitBodyPretty.textContent += `[${new Date().toLocaleTimeString()}] 🚀 ${reqNode.name} (${payload.method} ${payload.url})\n`;
        
        try {
          const res = await fetch('/api/send-single', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
          const data = await res.json();
          const ok = data.status >= 200 && data.status < 300;
          totalTests++; if (ok) passed++; else failed++;
          
          const result = { name: reqNode.name, status: data.status, time: data.time, passed: ok, logs: [] };
          if (data.preScriptLogs) result.logs = result.logs.concat(data.preScriptLogs.map(l => '[PRE] ' + l));
          if (data.postScriptLogs) result.logs = result.logs.concat(data.postScriptLogs.map(l => '[POST] ' + l));
          testResults.push(result);
          
          unitBodyPretty.textContent += `    -> ${ok ? '✅' : '❌'} Status: ${data.status} | ${data.time}ms\n`;
          if (result.logs.length) unitBodyPretty.textContent += `    -> Logs: ${result.logs.join(', ')}\n`;
        } catch(err) {
          totalTests++; failed++;
          testResults.push({ name: reqNode.name, status: 0, time: 0, passed: false, logs: [err.message] });
          unitBodyPretty.textContent += `    -> ❌ ERRO: ${err.message}\n`;
        }
        unitBodyPretty.scrollTop = unitBodyPretty.scrollHeight;
      }
    }
    
    unitStatus.textContent = 'Runner Concluído';
    unitStatus.style.color = 'var(--color-success)';
    unitBodyPretty.textContent += `\n=============================\n✅ Passed: ${passed} | ❌ Failed: ${failed} | Total: ${totalTests}\n`;
    unitBodyPretty.scrollTop = unitBodyPretty.scrollHeight;
    
    // Store results for report export
    window._lastTestResults = { passed, failed, totalTests, results: testResults, timestamp: new Date().toISOString() };
  })();
}

// Override runCollection to use enhanced version
runCollection = function(node) {
  const delay = prompt('Delay entre requests (ms, 0 = sem delay):', '0');
  const iters = prompt('Iterações:', '1');
  if (delay === null || iters === null) return;
  enhancedRunCollection(node, parseInt(delay) || 0, parseInt(iters) || 1);
};

// ---------------------------------
// Fase 4.3: Data Files (CSV/JSON)
// ---------------------------------
let dataFileRows = [];
let dataFileColumns = [];
const dataFileInput = document.createElement('input');
dataFileInput.type = 'file';
dataFileInput.accept = '.csv,.json';
dataFileInput.style.display = 'none';
document.body.appendChild(dataFileInput);

// Add data file button to the runner context menu
const ctxRunCollection = document.querySelector('[onclick*="run-collection"]');
if (ctxRunCollection) {
  ctxRunCollection.insertAdjacentHTML('afterend', '<div class="ctx-item" onclick="ctxAction(\'load-data-file\')" style="color: var(--color-purple)">📊 Carregar Data File</div>');
}

window.ctxAction = (function(orig) {
  return function(action) {
    if (action === 'load-data-file') {
      dataFileInput.click();
      dataFileInput.onchange = (e) => {
        const file = e.target.files[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = (ev) => {
          const text = ev.target.result;
          if (file.name.endsWith('.csv')) {
            const lines = text.split('\n').filter(l => l.trim());
            dataFileColumns = lines[0].split(',').map(c => c.trim());
            dataFileRows = lines.slice(1).map(l => {
              const vals = l.split(',').map(v => v.trim());
              const row = {};
              dataFileColumns.forEach((col, i) => row[col] = vals[i] || '');
              return row;
            });
            alert(`CSV carregado: ${dataFileRows.length} linhas, ${dataFileColumns.length} colunas.\nUse {{data.coluna}} nos templates.`);
          } else if (file.name.endsWith('.json')) {
            try {
              const json = JSON.parse(text);
              dataFileRows = Array.isArray(json) ? json : [json];
              if (dataFileRows.length > 0) dataFileColumns = Object.keys(dataFileRows[0]);
              alert(`JSON carregado: ${dataFileRows.length} itens. Use {{data.chave}} nos templates.`);
            } catch(err) { alert('JSON inválido'); }
          }
          dataFileInput.value = '';
        };
        reader.readAsText(file);
      };
      return;
    }
    return orig(action);
  };
})(window.ctxAction);

// Integrate data files into applyEnvVariables
const origApplyEnv = applyEnvVariables;
applyEnvVariables = function(str) {
  if (!str || typeof str !== 'string') return origApplyEnv(str);
  // Inject data file context
  let result = origApplyEnv(str);
  if (dataFileRows.length > 0) {
    result = result.replace(/\{\{data\.([^}]+)\}\}/g, (m, key) => {
      return (dataFileRows[0] && dataFileRows[0][key] !== undefined) ? String(dataFileRows[0][key]) : m;
    });
  }
  return result;
};

// ---------------------------------
// Fase 4.4: Test Reports (HTML/JSON/JUnit)
// ---------------------------------
function exportTestReport(format = 'json') {
  if (!window._lastTestResults || window._lastTestResults.totalTests === 0) {
    return alert('Nenhum resultado de teste disponível. Execute um Collection Runner primeiro.');
  }
  const r = window._lastTestResults;
  
  if (format === 'json') {
    const blob = new Blob([JSON.stringify(r, null, 2)], { type: 'application/json' });
    downloadBlob(blob, `test-report-${r.timestamp.slice(0,10)}.json`);
  } else if (format === 'html') {
    const html = `<!DOCTYPE html><html><head><meta charset="UTF-8"><title>Test Report</title>
<style>body{font-family:sans-serif;background:#1a1a2e;color:#e0e0e0;padding:20px;}
.pass{color:#4caf50;}.fail{color:#f44336;}.card{background:#16213e;padding:12px;margin:8px 0;border-radius:8px;border-left:4px solid #6366f1;}
.summary{font-size:1.2em;margin-bottom:20px;}</style></head><body>
<h1>🧪 Test Report - Postman Dispatcher</h1>
<p>${r.timestamp} | ✅ ${r.passed} / ❌ ${r.failed} / 📊 ${r.totalTests}</p>
${r.results.map(t => `<div class="card">
  <strong>${t.name}</strong> — <span class="${t.passed ? 'pass' : 'fail'}">${t.status} ${t.time}ms</span>
  ${t.logs.length ? '<br><small>' + t.logs.join('<br>') + '</small>' : ''}
</div>`).join('')}
</body></html>`;
    const blob = new Blob([html], { type: 'text/html' });
    downloadBlob(blob, `test-report-${r.timestamp.slice(0,10)}.html`);
  } else if (format === 'junit') {
    let xml = '<?xml version="1.0"?><testsuites><testsuite name="Postman Dispatcher Runner" tests="' + r.totalTests + '" failures="' + r.failed + '">';
    r.results.forEach(t => {
      xml += `<testcase name="${t.name}" time="${(t.time/1000).toFixed(3)}">${!t.passed ? '<failure message="Status: '+t.status+'"/>' : ''}</testcase>`;
    });
    xml += '</testsuite></testsuites>';
    const blob = new Blob([xml], { type: 'application/xml' });
    downloadBlob(blob, `test-report-${r.timestamp.slice(0,10)}.xml`);
  }
}

function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = filename; a.click();
  URL.revokeObjectURL(url);
}

// Add export buttons to header
const btnExportReport = document.createElement('button');
btnExportReport.className = 'btn btn-secondary btn-sm';
btnExportReport.textContent = '📊 Report';
btnExportReport.title = 'Exportar relatório de testes';
btnExportReport.style.marginLeft = '4px';
btnExportReport.addEventListener('click', () => {
  const fmt = prompt('Formato: json, html, junit', 'json');
  if (fmt) exportTestReport(fmt);
});
document.querySelector('.header-controls').appendChild(btnExportReport);

// ---------------------------------
// Fase 4.5: Monitor/Scheduler
// ---------------------------------
let schedulerInterval = null;
let schedulerConfig = { url: '', method: 'GET', interval: 60, enabled: false };

function startScheduler() {
  if (schedulerInterval) clearInterval(schedulerInterval);
  if (!schedulerConfig.url) return;
  schedulerConfig.enabled = true;
  schedulerInterval = setInterval(async () => {
    try {
      const config = getConfigFromUI();
      const payload = { ...config, mode: 'manual', variables: { ...envData.globals }, globalVars: { ...envData.globals }, envVars: {} };
      payload.url = applyEnvVariables(payload.url);
      const res = await fetch('/api/send-single', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
      const data = await res.json();
      const time = new Date().toLocaleTimeString();
      unitConsolePre.textContent += `[${time}] 📡 Scheduled: ${data.status} ${data.time}ms\n`;
      unitConsolePre.scrollTop = unitConsolePre.scrollHeight;
    } catch(err) {
      unitConsolePre.textContent += `[${new Date().toLocaleTimeString()}] ❌ Scheduler error: ${err.message}\n`;
    }
  }, schedulerConfig.interval * 1000);
  unitConsolePre.textContent = `[${new Date().toLocaleTimeString()}] 🕐 Scheduler iniciado: a cada ${schedulerConfig.interval}s → ${schedulerConfig.url}\n`;
}

// Quick scheduler from URL bar
document.addEventListener('keydown', (e) => {
  if (e.ctrlKey && e.shiftKey && e.key === 'M') {
    e.preventDefault();
    const url = manualUrl.value.trim();
    if (!url) return alert('Preencha a URL primeiro.');
    const interval = prompt('Intervalo em segundos:', '60');
    if (!interval || isNaN(interval)) return;
    schedulerConfig = { url, method: manualMethod.value, interval: parseInt(interval) };
    startScheduler();
    alert(`Monitor iniciado! Verifique a aba Console.\nPressione Ctrl+Shift+X para parar.`);
  } else if (e.ctrlKey && e.shiftKey && e.key === 'X') {
    e.preventDefault();
    if (schedulerInterval) {
      clearInterval(schedulerInterval);
      schedulerInterval = null;
      schedulerConfig.enabled = false;
      unitConsolePre.textContent += `[${new Date().toLocaleTimeString()}] 🛑 Scheduler parado.\n`;
      unitConsolePre.scrollTop = unitConsolePre.scrollHeight;
    }
  }
});

// ---------------------------------
// gRPC Handler (3.3)
// ---------------------------------
document.getElementById('btnSendGrpc').addEventListener('click', async () => {
  const url = document.getElementById('grpcUrl').value.trim();
  const service = document.getElementById('grpcService').value.trim();
  const method = document.getElementById('grpcMethod').value.trim();
  const protoDefinition = document.getElementById('grpcProto').value.trim();
  let requestPayload = {};
  
  if (!url || !service || !method) return alert('Preencha URL, Serviço e Método.');
  try {
    const payloadStr = document.getElementById('grpcPayload').value.trim();
    if (payloadStr) requestPayload = JSON.parse(payloadStr);
  } catch(e) { return alert('Payload JSON inválido.'); }
  
  unitStatus.textContent = 'gRPC...'; unitStatus.style.color = 'var(--text-secondary)';
  try {
    const res = await fetch('/api/grpc-proxy', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url, service, method, protoDefinition, requestPayload })
    });
    const data = await res.json();
    document.getElementById('unitBodyRaw').textContent = JSON.stringify(data, null, 2);
    document.getElementById('unitBodyPretty').innerHTML = syntaxHighlight(JSON.stringify(data, null, 2));
    unitStatus.textContent = data.error ? 'Error' : 'OK';
    unitStatus.style.color = data.error ? 'var(--color-danger)' : 'var(--color-success)';
    document.querySelector('[data-unit-tab="unit-body"]').click();
    document.querySelector('[data-sub-tab="body-pretty"]').click();
  } catch(err) {
    unitStatus.textContent = 'Error'; unitStatus.style.color = 'var(--color-danger)';
    document.getElementById('unitBodyRaw').textContent = err.message;
  }
});

// ---------------------------------
// MQTT Handler (3.4)
// ---------------------------------
document.getElementById('btnMqttPublish').addEventListener('click', async () => {
  const broker = document.getElementById('mqttBroker').value.trim();
  const topic = document.getElementById('mqttTopic').value.trim();
  const message = document.getElementById('mqttMessage').value.trim();
  if (!broker || !topic || !message) return alert('Preencha Broker, Tópico e Mensagem.');
  
  try {
    const res = await fetch('/api/mqtt-proxy', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ broker, topic, message, action: 'publish' })
    });
    const data = await res.json();
    const mqttLog = document.getElementById('mqttLog');
    mqttLog.value += JSON.stringify(data) + '\n';
    mqttLog.scrollTop = mqttLog.scrollHeight;
  } catch(err) {
    document.getElementById('mqttLog').value += 'Error: ' + err.message + '\n';
  }
});

document.getElementById('btnMqttSubscribe').addEventListener('click', async () => {
  const broker = document.getElementById('mqttBroker').value.trim();
  const topic = document.getElementById('mqttTopic').value.trim();
  if (!broker || !topic) return alert('Preencha Broker e Tópico.');
  
  try {
    const res = await fetch('/api/mqtt-proxy', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ broker, topic, action: 'subscribe' })
    });
    const data = await res.json();
    const mqttLog = document.getElementById('mqttLog');
    mqttLog.value += JSON.stringify(data) + '\n';
    mqttLog.scrollTop = mqttLog.scrollHeight;
  } catch(err) {
    document.getElementById('mqttLog').value += 'Error: ' + err.message + '\n';
  }
});

// ---------------------------------
// Fase 6.3: Record Response Button (Dynamic Mock)
// ---------------------------------
let btnRecordMock = null;
document.addEventListener('DOMContentLoaded', () => {
() {
  // Add record button to mock tab
  const mockTab = document.getElementById('mock-tab');
  if (mockTab && !mockTab.querySelector('.btn-record-mock')) {
    btnRecordMock = document.createElement('button');
    btnRecordMock.className = 'btn btn-warning btn-sm btn-record-mock';
    btnRecordMock.textContent = '🎙️ Record Last Response';
    btnRecordMock.title = 'Gravar última resposta como mock dinâmico';
    btnRecordMock.style.marginTop = '10px';
    btnRecordMock.addEventListener('click', async () => {
      if (!window._lastResponseData) return alert('Faça uma chamada primeiro para gravar a resposta.');
      const d = window._lastResponseData;
      try {
        let parsedBody = d.body;
        try { parsedBody = JSON.parse(d.body); } catch(e) {}
        const bodyStr = typeof parsedBody === 'object' ? JSON.stringify(parsedBody) : String(parsedBody || '');
        
        await fetch('/api/mock-record', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            workspaceId: activeWorkspaceId,
            method: manualMethod.value,
            path: new URL(manualUrl.value || 'http://localhost/').pathname,
            status: d.status,
            headers: d.headers,
            body: bodyStr
          })
        });
        document.getElementById('mockBody').value = bodyStr;
        document.getElementById('mockStatus').value = d.status;
        document.getElementById('mockEnabled').checked = true;
        alert('✅ Mock gravado! Acesse via /api/mock/' + activeWorkspaceId + ' + path');
      } catch(err) { alert('Erro ao gravar mock: ' + err.message); }
    });
    mockTab.appendChild(btnRecordMock);
  }

  // Hook into fetch to capture last response for mock recording
  if (!window._fetchHooked) {
    window._fetchHooked = true;
    const origFetch = window.fetch;
    window.fetch = function(...args) {
      return origFetch.apply(this, args).then(async (res) => {
        if (typeof args[0] === 'string' && args[0] === '/api/send-single') {
          try {
            const clone = res.clone();
            const data = await clone.json();
            window._lastResponseData = data;
          } catch(e) {}
        }
        return res;
      });
    };
  }

  // Add visualizer sub-tab in body preview
  const subTabs = document.querySelector('.response-sub-tabs');
  if (subTabs && !subTabs.querySelector('[data-sub-tab="body-visualizer"]')) {
    const vizBtn = document.createElement('button');
    vizBtn.className = 'sub-tab-btn';
    vizBtn.dataset.subTab = 'body-visualizer';
    vizBtn.textContent = 'Visualizer';
    subTabs.appendChild(vizBtn);
    
    const vizDiv = document.createElement('div');
    vizDiv.id = 'body-visualizer';
    vizDiv.className = 'sub-content hidden';
    vizDiv.style.cssText = 'width:100%;height:100%;overflow:auto;padding:12px;background:var(--bg-input);';
    
    const container = document.querySelector('#body-pretty')?.parentNode;
    if (container) container.appendChild(vizDiv);
    
    vizBtn.addEventListener('click', () => {
      document.querySelectorAll('.sub-tab-btn').forEach(b => b.classList.remove('active'));
      document.querySelectorAll('.sub-content').forEach(c => { c.classList.add('hidden'); c.classList.remove('active'); });
      vizBtn.classList.add('active');
      vizDiv.classList.remove('hidden');
      vizDiv.classList.add('active');
      try {
        const rawText = document.getElementById('unitBodyRaw')?.textContent || '';
        let data = rawText;
        try { data = JSON.parse(rawText); } catch(e) {}
        vizDiv.innerHTML = visualizerTemplates['raw'](data);
      } catch(e) { vizDiv.innerHTML = '<p style="color:var(--color-danger);">Erro ao renderizar visualizer</p>'; }
    });
  }
}

// ---------------------------------
// Fase 6.4: Export Postman 2.1 Format (Git-First) — substitui listener original
// ---------------------------------
(function() {
  const btnExport = document.getElementById('btnExportWorkspace');
  if (btnExport) {
    // Remove listeners anteriores clonando o elemento
    const newBtn = btnExport.cloneNode(true);
    btnExport.parentNode.replaceChild(newBtn, btnExport);
    newBtn.addEventListener('click', function() {
      const format = confirm('OK = formato Dispatcher\nCancelar = formato Postman 2.1.0') ? 'dispatcher' : 'postman';
      if (format === 'postman') {
        const postmanCollection = {
          info: { name: 'Exported Collection', _postman_id: generateId(), schema: 'https://schema.getpostman.com/json/collection/v2.1.0/collection.json', _exporter_id: 'postman-dispatcher' },
          item: collectionsData.map(node => convertToPostmanItem(node))
        };
        const blob = new Blob([JSON.stringify(postmanCollection, null, 2)], { type: 'application/json' });
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = 'postman-collection-' + new Date().toISOString().slice(0,10) + '.json';
        a.click();
        return;
      }
      // Dispatcher format fallback
      const exportData = { exportedAt: new Date().toISOString(), name: 'Workspace Export', collections: collectionsData, environments: envData, activeWorkspace: activeWorkspaceId };
      const blob = new Blob([JSON.stringify(exportData, null, 2)], { type: 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'postman-dispatcher-export-' + new Date().toISOString().slice(0,10) + '.json';
      a.click();
    });
  }
})();

function convertToPostmanItem(node) {
  if (node.type === 'folder') {
    return { name: node.name, item: (node.children || []).map(convertToPostmanItem) };
  } else {
    const cfg = node.config;
    const item = {
      name: node.name,
      request: {
        method: cfg.method,
        header: Object.entries(cfg.headers || {}).map(([k, v]) => ({ key: k, value: v })),
        url: { raw: cfg.url, protocol: cfg.url.startsWith('https') ? 'https' : 'http' }
      }
    };
    if (cfg.body) item.request.body = { mode: 'raw', raw: cfg.body };
    if (cfg.preRequestScript || cfg.postResponseScript) {
      item.event = [];
      if (cfg.preRequestScript) item.event.push({ listen: 'prerequest', script: { type: 'text/javascript', exec: cfg.preRequestScript.split('\n') } });
      if (cfg.postResponseScript) item.event.push({ listen: 'test', script: { type: 'text/javascript', exec: cfg.postResponseScript.split('\n') } });
    }
    return item;
  }
}

// ---------------------------------
// Fase 6.5: Custom Response Visualizer (Templates)
// ---------------------------------
const visualizerTemplates = {
  'json-table': function(data) {
    if (!data || typeof data !== 'object') return '<pre>' + JSON.stringify(data, null, 2) + '</pre>';
    if (Array.isArray(data) && data.length > 0) {
      const keys = Object.keys(data[0]);
      return '<table style="width:100%;border-collapse:collapse;font-size:12px;"><thead><tr>' + keys.map(k => '<th style="border:1px solid #555;padding:4px;background:#333;">' + k + '</th>').join('') + '</tr></thead><tbody>' + data.map(row => '<tr>' + keys.map(k => '<td style="border:1px solid #444;padding:3px;">' + (row[k] || '') + '</td>').join('') + '</tr>').join('') + '</tbody></table>';
    }
    return '<pre style="color:#c3e88d;">' + JSON.stringify(data, null, 2) + '</pre>';
  },
  'chart-bar': function(data) {
    return '<div style="width:100%;height:200px;"><canvas id="visualizerChart"></canvas></div><script>new Chart(document.getElementById("visualizerChart"),{type:"bar",data:{labels:' + JSON.stringify(Object.keys(data||{})) + ',datasets:[{label:"Values",data:' + JSON.stringify(Object.values(data||{})) + ',backgroundColor:"rgba(99,102,241,0.6)"}]}});<\/script>';
  },
  'raw': function(data) { return '<pre style="white-space:pre-wrap;">' + (typeof data === 'string' ? data : JSON.stringify(data, null, 2)) + '</pre>'; }
};

// Add visualizer sub-tab in body preview
// Fase 6.6: Dashboard de Monitors
// ---------------------------------
let monitorHistory = [];
const monitorChartData = { labels: [], success: [], fail: [] };

document.addEventListener('keydown', (e) => {
  if (e.ctrlKey && e.shiftKey && e.key === 'D') {
    e.preventDefault();
    showMonitorDashboard();
  }
});

function showMonitorDashboard() {
  const overlay = document.createElement('div');
  overlay.style.cssText = 'position:fixed;inset:0;z-index:10000;background:rgba(0,0,0,0.85);display:flex;justify-content:center;align-items:center;';
  overlay.id = 'monitorDashboard';
  
  const dialog = document.createElement('div');
  dialog.style.cssText = 'width:700px;max-width:95vw;max-height:90vh;background:var(--bg-card-solid);border:1px solid var(--border-color);border-radius:var(--radius-lg);padding:20px;overflow-y:auto;';
  
  const total = monitorHistory.length;
  const success = monitorHistory.filter(h => h.status >= 200 && h.status < 300).length;
  const fail = total - success;
  const avgTime = total > 0 ? Math.round(monitorHistory.reduce((s, h) => s + h.time, 0) / total) : 0;
  
  dialog.innerHTML = `<div class="flex-between margin-bottom-12">
    <h2 style="font-size:1.1rem;">📊 Dashboard de Monitors</h2>
    <button class="btn btn-secondary btn-sm" onclick="document.getElementById('monitorDashboard').remove()">✕</button>
  </div>
  <div class="metrics-grid" style="margin-bottom:12px;">
    <div class="metric-card"><div class="metric-info"><span class="metric-title">Total</span><h3 class="metric-value">${total}</h3></div></div>
    <div class="metric-card"><div class="metric-info"><span class="metric-title">Sucessos</span><h3 class="metric-value text-success">${success}</h3></div></div>
    <div class="metric-card"><div class="metric-info"><span class="metric-title">Falhas</span><h3 class="metric-value text-danger">${fail}</h3></div></div>
    <div class="metric-card"><div class="metric-info"><span class="metric-title">Tempo Médio</span><h3 class="metric-value text-warning">${avgTime}ms</h3></div></div>
  </div>
  <canvas id="monitorChart" style="max-height:200px;"></canvas>
  <div style="max-height:300px;overflow-y:auto;margin-top:12px;">
    ${monitorHistory.slice(-20).reverse().map(h => `<div style="padding:4px 8px;border-bottom:1px solid var(--border-color);font-size:0.75rem;">
      <span style="color:var(--text-muted);">${h.timestamp}</span>
      <span style="color:${h.status >= 200 && h.status < 300 ? 'var(--color-success)' : 'var(--color-danger)'};margin:0 8px;">${h.status}</span>
      <span>${h.time}ms</span>
      <span style="color:var(--text-muted);margin-left:8px;">${h.url || ''}</span>
    </div>`).join('')}
  </div>
  <button id="btnExportMonitorCSV" class="btn btn-secondary btn-sm" style="margin-top:10px;">Exportar CSV</button>`;
  
  overlay.appendChild(dialog);
  document.body.appendChild(overlay);
  
  // Chart
  setTimeout(() => {
    const ctx = document.getElementById('monitorChart');
    if (ctx) {
      new Chart(ctx, {
        type: 'line',
        data: { labels: monitorHistory.slice(-20).map(h => h.timestamp), datasets: [
          { label: 'Tempo (ms)', data: monitorHistory.slice(-20).map(h => h.time), borderColor: 'hsl(224,100%,65%)', fill: false }
        ]},
        options: { responsive: true, plugins: { legend: { display: false } } }
      });
    }
  }, 100);
  
  document.getElementById('btnExportMonitorCSV').addEventListener('click', () => {
    let csv = 'timestamp,status,time,url\n';
    csv += monitorHistory.map(h => `${h.timestamp},${h.status},${h.time},${h.url||''}`).join('\n');
    const blob = new Blob([csv], { type: 'text/csv' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'monitor-history.csv';
    a.click();
  });
}

// Hook into scheduler to log history
const origStartScheduler = startScheduler;
startScheduler = function() {
  origStartScheduler();
  const origSetInterval = setInterval;
  // Track scheduler results
  const checkInterval = setInterval(() => {
    if (schedulerConfig.enabled) {
      const lastLog = unitConsolePre.textContent.split('\n').filter(l => l.includes('📡 Scheduled')).pop();
      if (lastLog) {
        const match = lastLog.match(/(\d{2}:\d{2}:\d{2}).*?(\d{3})\s+(\d+)ms/);
        if (match) {
          monitorHistory.push({ timestamp: match[1], status: parseInt(match[2]), time: parseInt(match[3]), url: schedulerConfig.url });
          if (monitorHistory.length > 200) monitorHistory.shift();
        }
      }
    }
  }, 5000);
};

// ---------------------------------
// FASE 7: Settings + AI Assistant UI (dinâmico)
// ---------------------------------
function createSettingsModal() {
  if (document.getElementById('modalSettings')) return;
  const overlay = document.createElement('div');
  overlay.id = 'modalSettings';
  overlay.className = 'modal-overlay hidden';
  overlay.innerHTML = `<div class="modal-dialog modal-lg" style="max-height:85vh;overflow-y:auto;">
    <div class="modal-header"><h2>⚙️ Settings</h2><button class="btn-close-modal">&times;</button></div>
    <div class="modal-body">
      <h3 style="color:var(--color-primary);margin:8px 0;">🧠 AI Provider</h3>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">
        <div><label style="font-size:0.72rem;">Provider</label><select id="setAiProvider" class="text-input" style="width:100%;"><option value="openai">OpenAI</option><option value="claude">Anthropic Claude</option><option value="gemini">Google Gemini</option><option value="groq">Groq</option><option value="deepseek">DeepSeek</option><option value="openrouter">OpenRouter</option><option value="ollama">Ollama (local)</option></select></div>
        <div><label style="font-size:0.72rem;">Model</label><input id="setAiModel" class="text-input" placeholder="gpt-4o-mini" style="width:100%;"></div>
        <div><label style="font-size:0.72rem;">API Key</label><input id="setAiKey" type="password" class="text-input" placeholder="sk-..." style="width:100%;"></div>
        <div><label style="font-size:0.72rem;">Base URL (opcional)</label><input id="setAiBaseUrl" class="text-input" placeholder="https://api.openai.com/v1" style="width:100%;"></div>
      </div>
      <h3 style="color:var(--color-primary);margin:12px 0 8px;">🌐 HTTP Client</h3>
      <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:8px;">
        <div><label style="font-size:0.72rem;">Timeout (ms)</label><input id="setHttpTimeout" type="number" class="text-input" value="10000"></div>
        <div><label style="font-size:0.72rem;">Max Redirects</label><input id="setHttpRedirects" type="number" class="text-input" value="5"></div>
        <div><label style="font-size:0.72rem;">User-Agent</label><input id="setHttpUA" class="text-input" value="Postman-Dispatcher/4.0"></div>
      </div>
      <h3 style="color:var(--color-primary);margin:12px 0 8px;">🖥️ UI</h3>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">
        <div><label style="font-size:0.72rem;">Theme</label><select id="setUiTheme" class="text-input"><option value="dark">Dark</option><option value="light">Light</option></select></div>
        <div><label style="font-size:0.72rem;">Font Size</label><select id="setUiFontSize" class="text-input"><option value="small">Small</option><option value="medium" selected>Medium</option><option value="large">Large</option></select></div>
      </div>
    </div>
    <div class="modal-footer">
      <button class="btn btn-secondary btn-close-modal">Cancel</button>
      <button id="btnSaveSettings" class="btn btn-primary">Save</button>
    </div>
  </div>`;
  document.body.appendChild(overlay);
  overlay.querySelectorAll('.btn-close-modal').forEach(b => b.addEventListener('click', () => overlay.classList.add('hidden')));
  document.getElementById('btnSaveSettings').addEventListener('click', async () => {
    const settings = {
      ai: { provider: document.getElementById('setAiProvider').value, apiKey: document.getElementById('setAiKey').value, model: document.getElementById('setAiModel').value, baseUrl: document.getElementById('setAiBaseUrl').value },
      http: { timeout: parseInt(document.getElementById('setHttpTimeout').value), maxRedirects: parseInt(document.getElementById('setHttpRedirects').value), userAgent: document.getElementById('setHttpUA').value },
      ui: { theme: document.getElementById('setUiTheme').value, fontSize: document.getElementById('setUiFontSize').value }
    };
    try {
      await fetch('/api/settings', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(settings) });
      overlay.classList.add('hidden');
      alert('✅ Settings saved!');
    } catch(e) { alert('Error: ' + e.message); }
  });
}

function createAiModal() {
  if (document.getElementById('modalAi')) return;
  const overlay = document.createElement('div');
  overlay.id = 'modalAi';
  overlay.className = 'modal-overlay hidden';
  overlay.innerHTML = `<div class="modal-dialog modal-lg" style="max-height:85vh;display:flex;flex-direction:column;">
    <div class="modal-header"><h2>🧠 AI Assistant</h2><button class="btn-close-modal">&times;</button></div>
    <div class="modal-body flex-column" style="flex-grow:1;overflow:hidden;min-height:400px;">
      <div id="aiChatLog" style="flex-grow:1;overflow-y:auto;padding:8px;background:var(--bg-input);border-radius:8px;margin-bottom:8px;font-size:0.8rem;display:flex;flex-direction:column;gap:6px;min-height:300px;">
        <div style="text-align:center;color:var(--text-muted);padding:20px;">🧠 AI Assistant pronto. Pergunte sobre scripts, analise respostas, crie assertions.</div>
      </div>
      <div style="display:flex;gap:6px;">
        <input id="aiInput" class="text-input" placeholder="Digite sua pergunta..." style="flex-grow:1;" onkeydown="if(event.key==='Enter')document.getElementById('btnAiSend').click()">
        <button id="btnAiSend" class="btn btn-primary">Enviar</button>
      </div>
      <div style="display:flex;gap:4px;margin-top:6px;flex-wrap:wrap;">
        <button class="btn btn-secondary btn-sm ai-quick-btn" data-prompt="Gere um script pre-request que cria um HMAC-SHA256 do body e coloca no header X-Signature">🔐 HMAC Script</button>
        <button class="btn btn-secondary btn-sm ai-quick-btn" data-prompt="Analise a última resposta e crie assertions de teste">✅ Criar Tests</button>
        <button class="btn btn-secondary btn-sm ai-quick-btn" data-prompt="Converta o body atual para XML">🔄 JSON→XML</button>
        <button class="btn btn-secondary btn-sm ai-quick-btn" data-prompt="Explique o que esta resposta significa">📖 Explicar Response</button>
      </div>
    </div>
  </div>`;
  document.body.appendChild(overlay);
  overlay.querySelectorAll('.btn-close-modal').forEach(b => b.addEventListener('click', () => overlay.classList.add('hidden')));
  
  document.getElementById('btnAiSend').addEventListener('click', sendAiMessage);
  document.querySelectorAll('.ai-quick-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      document.getElementById('aiInput').value = btn.dataset.prompt;
      sendAiMessage();
    });
  });
}

async function sendAiMessage() {
  const input = document.getElementById('aiInput');
  const msg = input.value.trim();
  if (!msg) return;
  const chatLog = document.getElementById('aiChatLog');
  chatLog.innerHTML += `<div style="text-align:right;"><span style="background:var(--color-primary);color:#fff;padding:6px 10px;border-radius:12px;display:inline-block;max-width:80%;">${msg}</span></div>`;
  input.value = '';
  
  // Build context
  const context = {
    request: { method: manualMethod.value, url: manualUrl.value, headers: getConfigFromUI().headers, body: manualBody.value },
    scripts: { preRequest: preScript.value, postResponse: postScript.value }
  };
  if (window._lastResponseData) context.response = { status: window._lastResponseData.status, body: window._lastResponseData.body };
  
  try {
    const res = await fetch('/api/ai/chat', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ messages: [{ role: 'user', content: msg }], context })
    });
    const data = await res.json();
    if (data.error) throw new Error(data.error);
    const formatted = data.response.replace(/```(\w+)?\n([\s\S]*?)```/g, '<pre style="background:#000;color:#c3e88d;padding:8px;border-radius:4px;overflow-x:auto;"><code>$2</code></pre>');
    chatLog.innerHTML += `<div style="text-align:left;"><span style="background:var(--bg-hover);padding:6px 10px;border-radius:12px;display:inline-block;max-width:80%;font-size:0.78rem;">${formatted}<br><small style="color:var(--text-muted);">${data.provider}/${data.model}</small></span></div>`;
    chatLog.scrollTop = chatLog.scrollHeight;
  } catch(err) {
    chatLog.innerHTML += `<div style="text-align:left;color:var(--color-danger);">❌ ${err.message}</div>`;
  }
}

document.addEventListener('DOMContentLoaded', () => {
  initChart(); loadStorageData(); initResizers();
  addHeaderRow('Content-Type', 'application/json'); updateMethodColor(); updateCurlPreview(); connectSSE();
  
  // Add buttons to header
  const controls = document.querySelector('.header-controls');
  
  // AI button
  const btnAi = document.createElement('button');
  btnAi.id = 'btnAiAssistant';
  btnAi.className = 'btn btn-sm';
  btnAi.style.cssText = 'background:hsla(265,85%,65%,0.15);color:var(--color-purple);border:1px solid hsla(265,85%,65%,0.3);';
  btnAi.textContent = '🧠 AI';
  btnAi.addEventListener('click', () => { createAiModal(); document.getElementById('modalAi').classList.remove('hidden'); });
  controls.appendChild(btnAi);
  
  // Settings button
  const btnSet = document.createElement('button');
  btnSet.id = 'btnSettings';
  btnSet.className = 'btn btn-secondary btn-sm';
  btnSet.textContent = '⚙️';
  btnSet.addEventListener('click', async () => {
    createSettingsModal();
    try {
      const res = await fetch('/api/settings');
      const s = await res.json();
      document.getElementById('setAiProvider').value = s.ai?.provider || 'openai';
      document.getElementById('setAiModel').value = s.ai?.model || '';
      document.getElementById('setAiKey').value = s.ai?.apiKey || '';
      document.getElementById('setAiBaseUrl').value = s.ai?.baseUrl || '';
      document.getElementById('setHttpTimeout').value = s.http?.timeout || 10000;
      document.getElementById('setHttpRedirects').value = s.http?.maxRedirects || 5;
      document.getElementById('setHttpUA').value = s.http?.userAgent || '';
      document.getElementById('setUiTheme').value = s.ui?.theme || 'dark';
      document.getElementById('setUiFontSize').value = s.ui?.fontSize || 'medium';
    } catch(e) {}
    document.getElementById('modalSettings').classList.remove('hidden');
  });
  controls.appendChild(btnSet);
});

