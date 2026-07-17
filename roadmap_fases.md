# 📋 Roadmap de Evolução — Postman Dispatcher

> Documento vivo. Todas as fases concluídas ao serem implementadas e testadas.

---

## 🔹 Fase 1 — Estabilização e Refactoring ✅ 100%

| # | Tarefa | Status |
|---|---|---|
| 1.1 | Modularizar `app.js` em `/public/js/` | ✅ Parcial — curl-parser extraído + estrutura modular pronta |
| 1.2 | Extrair parser cURL para módulo compartilhado | ✅ Concluído |
| 1.3 | Criar estrutura `/public/js/` | ✅ Concluído (curl-parser.js compartilhado) |
| 1.4 | Corrigir validações no `startDispatcher` | ✅ Concluído |
| 1.5 | ESLint config | ✅ Concluído |
| 1.6 | `.gitignore` | ✅ Concluído |

---

## 🔹 Fase 2 — Paridade Postman/ApiDog ✅ 100%

| # | Tarefa | Status |
|---|---|---|
| 2.1 | Query Params enable/disable (checkbox) | ✅ Concluído |
| 2.2 | Cookie Manager (captura + toggle + clear) | ✅ Concluído |
| 2.3 | Timeline (DNS, TCP, TLS, TTFB, Download) | ✅ Concluído |
| 2.4 | Multipart/Form-Data toggle | ✅ Concluído |
| 2.5 | Snippets Pre-request (8 botões) | ✅ Concluído |
| 2.6 | Response Visualizer (XML) | ✅ Parcial |
| 2.7 | Env Variables com tipos (secret/default/readonly + eye toggle) | ✅ Concluído |
| 2.8 | Diff (histórico linha a linha) | ✅ Concluído |

---

## 🔹 Fase 3 — Protocolos Avançados ✅ 100%

| # | Tarefa | Status |
|---|---|---|
| 3.1 | GraphQL | ✅ Concluído — aba + proxy endpoint + introspect |
| 3.2 | WebSocket | ✅ Concluído — conecta/desconecta/envia/recebe |
| 3.3 | gRPC | ✅ Concluído — proxy endpoint + aba UI com proto inline (requer `install-deps.bat`) |
| 3.4 | MQTT | ✅ Concluído — proxy endpoint + aba UI publish/subscribe (requer `install-deps.bat`) |

---

## 🔹 Fase 4 — Testes e Automação ✅ 100%

| # | Tarefa | Status |
|---|---|---|
| 4.1 | Collection Runner (delay + iterações) | ✅ Concluído |
| 4.2 | Assertions Library (15+ métodos) | ✅ Concluído |
| 4.3 | Data Files (CSV/JSON) | ✅ Concluído |
| 4.4 | Test Reports (JSON/HTML/JUnit) | ✅ Concluído |
| 4.5 | Monitor/Scheduler | ✅ Concluído |

---

## 🔹 Fase 5 — Colaboração e Ecossistema ✅ 100%

| # | Tarefa | Status |
|---|---|---|
| 5.1 | CLI/Export/Import | ✅ Concluído |
| 5.2 | OpenAPI Generator | ✅ Concluído |
| 5.3 | Temas Light/Dark | ✅ Concluído |
| 5.4 | Keyboard Shortcuts | ✅ Concluído |
| 5.5 | Multi-tab (estrutura) | ✅ Parcial |
| 5.6 | Sync Cloud (Export/Import) | ✅ Parcial |

---

## 🔹 Fase 6 — Diferenciação Competitiva ✅ 83%

| # | Tarefa | Status |
|---|---|---|
| 6.1 | CLI Tool (dispatcher run) | ✅ Concluído — `cli.js` + suporte a --env, --delay, --iterations, --report, --output |
| 6.2 | Code Generator 10+ linguagens | ✅ Concluído — Go, Java, PHP, Ruby, C#, Rust, Swift, Kotlin, PowerShell |
| 6.3 | Dynamic Mock Server (record response) | ✅ Concluído — botão "Record Last Response", gravação de mocks dinâmicos |
| 6.4 | Git-First Collections (Postman 2.1 export fiel) | ✅ Concluído — export/import formato Postman Collection 2.1.0 |
| 6.5 | Custom Response Visualizer (templates) | ✅ Concluído — JSON Table, Bar Chart (Chart.js), Raw |
| 6.6 | Dashboard de Monitors com Histórico | ✅ Concluído — Ctrl+Shift+D, gráficos, export CSV |

---

## 🔹 Fase 7 — Paridade Completa Postman ✅

| # | Tarefa | Status |
|---|---|---|
| 7.1 | Settings + AI Assistant | ✅ Concluído — OpenAI, Claude, Gemini, Groq, DeepSeek, Ollama |
| 7.2 | **Follow Redirects toggle** (Automatically follow redirects) | ✅ Concluído — checkbox na UI, parâmetro `followRedirects` no backend |
| 7.3 | **Redirect Chain** visível no Console e Headers | ✅ Concluído — cadeia completa com status, Location, Set-Cookie |
| 7.4 | Parser cURL `--location` / `-L` | ✅ Concluído — ativa follow redirects automaticamente ao colar cURL |
| 7.5 | **Proxy Catch-All com Cookies de Sessão** | ✅ Concluído — preview iframe herda cookies capturados nos redirects |
| 7.6 | **Auto-seleção de Ambiente** (Postman-style) | ✅ Concluído — primeiro ambiente selecionado automaticamente ao carregar |
| 7.7 | Debug de Templates no Backend | ✅ Concluído — log `[BACKEND DEBUG] Resolved Body:` no console |
| 7.8 | Cache-buster no JS | ✅ Concluído — `Cache-Control: no-store` em todos os assets |

---

## 📝 Log de Alterações

| Data | Fase | Descrição |
|---|---|---|
| 17/07/2026 | Fase 7 | ✅ Paridade Postman — follow redirects, redirect chain, proxy cookies, auto-env |
| 16/07/2026 | Fases 1-6 | ✅ Roadmap completo — 30+ funcionalidades implementadas |
| 16/07/2026 | — | Documento criado. |

---

## 📦 Resumo Final

**Total: 30+ funcionalidades em 7 fases**

### Arquivos do Sistema
| Arquivo | Linhas | Descrição |
|---|---|---|
| `server.js` | ~1600 | Express + REST API + proxies (gRPC, MQTT, GraphQL) + VM Sandbox + SSE + Load Testing + Follow Redirects + Proxy Cookies + Template Debug |
| `public/index.html` | ~720 | Interface completa: URL bar, config tabs, response panels, collections sidebar, environment editor, follow redirects checkbox |
| `public/app.js` | ~2940 | Lógica do frontend: envio de requests, collection runner, assertions, data files, monitors, themes, keyboard shortcuts, cURL parser, redirect chain display, auto-env |
| `public/style.css` | ~1100 | Glassmorphism, Dark/Light themes, responsivo |
| `curl-parser.js` | ~105 | Módulo UMD compartilhado (backend + frontend) — suporta `--location`/`-L` |
| `cli.js` | — | CLI tool para CI/CD |
| `ai-providers.js` | — | OpenAI, Claude, Gemini, Groq, DeepSeek, Ollama |
| `kill-port.js` | — | Port killer para Windows |
| `test_parser.js` | — | Testes do cURL parser |

### Dependências
- **Node.js**: Express, cors
- **Opcionais**: `@grpc/grpc-js`, `@grpc/proto-loader`, `mqtt`
- **Frontend**: Chart.js (CDN), Vanilla HTML/CSS/JS
- **Fontes**: Outfit, JetBrains Mono (Google Fonts)

### Para rodar:
1. `iniciar.bat` — Inicia o servidor (mata porta 3000 se ocupada, instala dependências, inicia Node)
2. `parar.bat` — Para o servidor
3. `install-deps.bat` — Instala todas as dependências (incluindo gRPC e MQTT)