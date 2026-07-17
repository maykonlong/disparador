/**
 * ai-providers.js — Multi-provedor AI Client
 * 
 * Suporta: OpenAI, Anthropic Claude, Google Gemini, Groq, DeepSeek, OpenRouter, Ollama
 * 
 * Cada provider implementa: chat(messages, config) => Promise<string>
 */

const https = require('https');
const http = require('http');

// Util: make HTTPS request
function httpRequest(url, options, body) {
  return new Promise((resolve, reject) => {
    const parsedUrl = new URL(url);
    const client = parsedUrl.protocol === 'https:' ? https : http;
    const req = client.request({
      hostname: parsedUrl.hostname,
      port: parsedUrl.port || (parsedUrl.protocol === 'https:' ? 443 : 80),
      path: parsedUrl.pathname + parsedUrl.search,
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(body),
        ...options.headers
      },
      timeout: 60000
    }, (res) => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => {
        if (res.statusCode >= 200 && res.statusCode < 300) resolve(data);
        else reject(new Error(`AI Provider error ${res.statusCode}: ${data.substring(0,200)}`));
      });
    });
    req.on('error', reject);
    req.write(body);
    req.end();
  });
}

// ==========================================
// Provider Factories
// ==========================================

const providers = {
  // OpenAI e compatíveis (Groq, DeepSeek, OpenRouter)
  openai: async function(messages, config) {
    const apiKey = config.apiKey;
    const model = config.model || 'gpt-4o-mini';
    const baseUrl = config.baseUrl || 'https://api.openai.com/v1/chat/completions';
    
    const body = JSON.stringify({
      model,
      messages,
      max_tokens: config.maxTokens || 4096,
      temperature: config.temperature ?? 0.7
    });
    
    const result = await httpRequest(baseUrl, {
      headers: { 'Authorization': `Bearer ${apiKey}` }
    }, body);
    
    const json = JSON.parse(result);
    return json.choices?.[0]?.message?.content || json.choices?.[0]?.text || JSON.stringify(json);
  },
  
  // Anthropic Claude
  claude: async function(messages, config) {
    const apiKey = config.apiKey;
    const model = config.model || 'claude-3-5-sonnet-20241022';
    const baseUrl = config.baseUrl || 'https://api.anthropic.com/v1/messages';
    
    // Convert OpenAI format to Anthropic format
    const systemMsg = messages.find(m => m.role === 'system');
    const userMsgs = messages.filter(m => m.role !== 'system');
    
    const body = JSON.stringify({
      model,
      max_tokens: config.maxTokens || 4096,
      system: systemMsg?.content || '',
      messages: userMsgs.map(m => ({ role: m.role === 'assistant' ? 'assistant' : 'user', content: m.content }))
    });
    
    const result = await httpRequest(baseUrl, {
      headers: { 'x-api-key': apiKey, 'anthropic-version': '2023-06-01' }
    }, body);
    
    const json = JSON.parse(result);
    return json.content?.[0]?.text || JSON.stringify(json);
  },
  
  // Google Gemini
  gemini: async function(messages, config) {
    const apiKey = config.apiKey;
    const model = config.model || 'gemini-1.5-flash';
    const baseUrl = config.baseUrl || `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`;
    
    const contents = messages.map(m => ({
      role: m.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: m.content }]
    }));
    
    const body = JSON.stringify({ contents });
    
    const result = await httpRequest(baseUrl, {
      headers: {}
    }, body);
    
    const json = JSON.parse(result);
    return json.candidates?.[0]?.content?.parts?.[0]?.text || JSON.stringify(json);
  },
  
  // Groq (OpenAI-compatible)
  groq: function(messages, config) {
    config.baseUrl = config.baseUrl || 'https://api.groq.com/openai/v1/chat/completions';
    config.model = config.model || 'llama-3.3-70b-versatile';
    return providers.openai(messages, config);
  },
  
  // DeepSeek (OpenAI-compatible)
  deepseek: function(messages, config) {
    config.baseUrl = config.baseUrl || 'https://api.deepseek.com/v1/chat/completions';
    config.model = config.model || 'deepseek-chat';
    return providers.openai(messages, config);
  },
  
  // OpenRouter (OpenAI-compatible)
  openrouter: function(messages, config) {
    config.baseUrl = config.baseUrl || 'https://openrouter.ai/api/v1/chat/completions';
    config.model = config.model || 'openai/gpt-4o';
    return providers.openai(messages, config);
  },
  
  // Ollama (local)
  ollama: async function(messages, config) {
    const model = config.model || 'llama3.2';
    const baseUrl = config.baseUrl || 'http://localhost:11434/api/generate';
    
    // Convert chat messages to prompt
    const prompt = messages.map(m => `${m.role}: ${m.content}`).join('\n');
    
    const body = JSON.stringify({
      model,
      prompt,
      stream: false
    });
    
    const result = await httpRequest(baseUrl, { headers: {} }, body);
    const json = JSON.parse(result);
    return json.response || JSON.stringify(json);
  }
};

// ==========================================
// Main chat function
// ==========================================
async function aiChat(provider, messages, config) {
  const fn = providers[provider];
  if (!fn) throw new Error(`Provider "${provider}" não suportado. Disponível: ${Object.keys(providers).join(', ')}`);
  
  try {
    return await fn(messages, config);
  } catch (err) {
    if (err.message.includes('401') || err.message.includes('403')) {
      throw new Error(`API Key inválida para ${provider}. Verifique em Settings.`);
    }
    throw err;
  }
}

// Export
module.exports = { aiChat, providers };