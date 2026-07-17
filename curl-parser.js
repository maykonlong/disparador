/**
 * curl-parser.js — Módulo compartilhado (Backend & Frontend)
 * 
 * Faz o parse de um comando cURL string e retorna um objeto com:
 * { url, method, headers, body, insecure, followRedirects }
 * 
 * Uso no Node.js:   const parseCurl = require('./curl-parser');
 * Uso no Browser:   <script src="curl-parser.js"></script>
 *                   window.parseCurl(curlString)
 */
(function (root, factory) {
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = factory();
  } else {
    root.parseCurl = factory();
  }
}(typeof self !== 'undefined' ? self : this, function () {

  function parseCurl(curlString) {
    if (!curlString || typeof curlString !== 'string') return null;

    // Normaliza quebras de linha escapadas e múltiplas linhas
    const cleanCurl = curlString.replace(/\\\r?\n/g, ' ').replace(/\n/g, ' ').trim();

    if (!cleanCurl || !cleanCurl.toLowerCase().startsWith('curl')) return null;

    // Tokeniza mantendo strings entre aspas
    const tokens = [];
    let currentToken = '';
    let insideQuote = null;

    for (let i = 0; i < cleanCurl.length; i++) {
      const char = cleanCurl[i];

      if (insideQuote) {
        if (char === insideQuote) {
          insideQuote = null;
        } else if (char === '\\' && i + 1 < cleanCurl.length) {
          currentToken += cleanCurl[i + 1];
          i++;
        } else {
          currentToken += char;
        }
      } else {
        if (char === '"' || char === "'") {
          insideQuote = char;
        } else if (/\s/.test(char)) {
          if (currentToken) {
            tokens.push(currentToken);
            currentToken = '';
          }
        } else {
          currentToken += char;
        }
      }
    }
    if (currentToken) tokens.push(currentToken);

    // Parse dos tokens
    let url = '';
    let method = 'GET';
    const headers = {};
    let body = null;
    let insecure = false;
    let followRedirects = false;

    for (let i = 1; i < tokens.length; i++) {
      const token = tokens[i];

      if (token === '-X' || token === '--request') {
        method = tokens[++i].toUpperCase();
      } else if (token === '-H' || token === '--header') {
        const headerStr = tokens[++i];
        const colonIdx = headerStr.indexOf(':');
        if (colonIdx > -1) {
          const key = headerStr.substring(0, colonIdx).trim();
          const value = headerStr.substring(colonIdx + 1).trim();
          headers[key] = value;
        }
      } else if (token === '-d' || token === '--data' || token === '--data-raw' || token === '--data-binary') {
        body = tokens[++i];
        if (method === 'GET') method = 'POST';
      } else if (token === '-k' || token === '--insecure') {
        insecure = true;
      } else if (token === '-L' || token === '--location') {
        followRedirects = true;
      } else if (token.startsWith('http://') || token.startsWith('https://')) {
        url = token;
      } else if (token.startsWith('-')) {
        // Flags que consomem o próximo argumento
        if (['-A', '--user-agent', '-u', '--user', '-m', '--max-time', '--connect-timeout',
             '-e', '--referer', '-F', '--form', '--compressed', '--url'].includes(token)) {
          i++; // consome o argumento
        }
      } else if (!url) {
        url = token;
      }
    }

    return { url, method, headers, body, insecure, followRedirects };
  }

  return parseCurl;
}));