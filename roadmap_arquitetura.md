# Arquitetura e Roadmap: Postman Dispatcher

> **Status Atual**: Fases 1-7 concluídas (30+ funcionalidades). Paridade completa Postman/ApiDog.
> Baseado na análise dos repositórios oficiais do [Postman Labs](https://github.com/orgs/postmanlabs/repositories) e [ApiDog](https://github.com/orgs/apidog/repositories).

---

## 1. O Que é Este Sistema?

O **Postman Dispatcher** é uma ferramenta full-stack **Node.js/Express + Vanilla HTML/CSS/JS** que combina:

- **API Client** multi-protocolo (HTTP, GraphQL, WebSocket, gRPC, MQTT)
- **Load Tester** de alta performance (até 200 req/s concorrentes com retry manager)
- **Collection Runner** com assertions, data files e relatórios
- **Mock Server** integrado
- **Ambiente offline-first** (sem dependência de cloud)
- **Follow Redirects** automático/manual com redirect chain visível (Postman-style)
- **Proxy transparente** com injeção de cookies de sessão
- **AI Assistant** integrado (OpenAI, Claude, Gemini, Groq, DeepSeek, Ollama)
- **Code Generator** multi-linguagem (10+ linguagens)
- **Settings centralizadas** com persistência em arquivo

### 1.1. Stack Tecnológica
- **Backend**: Node.js (Express) com streams assíncronos, VM Sandbox, SSE
- **Frontend**: Vanilla HTML/CSS/JS (sem frameworks — portátil e leve)
- **Estilização**: Variáveis CSS, Glassmorphism, Dark/Light themes, Chart.js
- **Comunicação Real-Time**: Server-Sent Events (SSE)
- **Persistência**: Arquivos JSON locais versionáveis
- **Protocolos**: HTTP/HTTPS, GraphQL, WebSocket, gRPC, MQTT

---

## 2. Funcionalidades Implementadas (Fases 1-7)

### Fase 1 — Estabilização
- [x] Módulo cURL parser UMD compartilhado (backend + frontend) — suporta `--location`/`-L`
- [x] ESLint, .gitignore, validações
- [x] Estrutura modular `/public/js/`

### Fase 2 — Paridade Postman/ApiDog
- [x] Query Params com enable/disable (checkbox)
- [x] Cookie Manager (captura + toggle + clear automático)
- [x] Timeline da resposta (DNS, TCP, TLS, TTFB, Download)
- [x] Multipart/Form-Data toggle
- [x] Snippets Pre-request Script (8 botões)
- [x] Response Visualizer XML
- [x] Environment Variables com tipos (secret/default/readonly + eye toggle)
- [x] Diff entre responses consecutivas

### Fase 3 — Protocolos Avançados
- [x] GraphQL (editor + proxy endpoint + schema introspection)
- [x] WebSocket (conexão persistente + log de frames)
- [x] gRPC (proxy endpoint + proto inline)
- [x] MQTT (proxy endpoint + publish/subscribe)

### Fase 4 — Testes e Automação
- [x] Collection Runner com delay configurável e iterações
- [x] Assertions Library (15+ métodos: include, match, above, below, within, not, header, body, jsonSchema)
- [x] Data Files (CSV/JSON com templates `{{data.coluna}}`)
- [x] Test Reports (JSON, HTML styled, JUnit XML)
- [x] Monitor/Scheduler (Ctrl+Shift+M para iniciar, Ctrl+Shift+X para parar)

### Fase 5 — Colaboração e Ecossistema
- [x] Export/Import workspace (base para CLI)
- [x] OpenAPI 3.0.3 Generator
- [x] Temas Light/Dark com persistência
- [x] Keyboard Shortcuts universais
- [x] Estrutura multi-tab
- [x] Base para sync cloud (REST endpoints prontos)

### Fase 6 — Diferenciação Competitiva
- [x] CLI Tool "Dispatcher CLI" — `cli.js` com suporte a --env, --delay, --iterations, --report, --output
- [x] Code Generator 10+ linguagens — Go, Java, PHP, Ruby, C#, Rust, Swift, Kotlin, PowerShell
- [x] Dynamic Mock Server — "Record Response" button, gravação de mocks dinâmicos com status/headers/body
- [x] Git-First Collections — export/import formato Postman Collection v2.1.0
- [x] Custom Response Visualizer — JSON Table, Bar Chart (Chart.js), Raw templates
- [x] Dashboard de Monitors com Histórico — Ctrl+Shift+D, gráficos de tendência, export CSV

### Fase 7 — Paridade Completa Postman 🔥 NEW
- [x] **Follow Redirects toggle** — Checkbox "Automatically follow redirects" (Postman-style, ativo por padrão)
- [x] **Redirect Chain** — Exibição completa no Console e Headers (status, Location, Set-Cookie)
- [x] **Parser cURL `--location`/`-L`** — Ativa follow redirects automaticamente ao colar comando cURL
- [x] **Proxy Catch-All com Cookies** — Preview iframe herda cookies de sessão capturados nos redirects
- [x] **Auto-seleção de Ambiente** — Primeiro ambiente (Bogota) selecionado automaticamente ao carregar
- [x] **Debug de Templates** — Log `[BACKEND DEBUG] Resolved Body:` no console para diagnóstico
- [x] **Cache-buster** — `Cache-Control: no-store` em todos os assets estáticos
- [x] **Settings** — Configurações centralizadas (AI provider, HTTP client, UI) com persistência JSON
- [x] **AI Assistant** — Chat com contexto da request atual (OpenAI, Claude, Gemini, Groq, DeepSeek, Ollama)

---

## 3. Arquivos do Sistema

| Arquivo | Linhas | Descrição |
|---|---|---|
| `server.js` | ~1620 | Express + REST API /api/\* + proxies (gRPC, MQTT, GraphQL) + VM Sandbox + SSE + Load Testing + Follow Redirects + Proxy Cookies + Template Debug |
| `public/index.html` | ~720 | Interface: URL bar, config tabs (Params/Auth/Headers/Body/Scripts/gRPC/MQTT/WS/GraphQL/Curl), response panels (Body/Headers/Console/Timeline), collections sidebar, environment editor, follow redirects checkbox, mock server, monitoring |
| `public/app.js` | ~2940 | Lógica frontend: envio de requests, collection runner, assertions, data files, monitors, themes, keyboard shortcuts, code snippets 10+ linguagens, cURL parser, redirect chain display, auto-env selection, cookie manager, response diff |
| `public/style.css` | ~1100 | Glassmorphism, Dark/Light themes, responsivo, variáveis CSS |
| `curl-parser.js` | ~105 | Módulo UMD compartilhado (backend + frontend) — suporta `--location`/`-L`, `--insecure`/`-k` |
| `cli.js` | — | CLI tool para CI/CD (dispatcher run) |
| `ai-providers.js` | — | OpenAI, Claude, Gemini, Groq, DeepSeek, Ollama |
| `kill-port.js` | — | Port killer para Windows |
| `test_parser.js` | — | Testes do cURL parser |

---

## 4. Estrutura de Diretórios

```
disparador/
├── server.js              # Backend Express (API principal)
├── curl-parser.js         # Parser cURL UMD compartilhado
├── cli.js                 # CLI tool para CI/CD
├── ai-providers.js        # Provedores de IA
├── kill-port.js           # Gerenciamento de porta
├── test_parser.js         # Testes do parser
├── iniciar.bat            # Script de inicialização (Windows)
├── parar.bat              # Script de parada (Windows)
├── install-deps.bat       # Instalação de dependências extras
├── package.json           # Dependências Node.js
├── .eslintrc.json         # Configuração ESLint
├── .gitignore             # Git ignore
├── roadmap_arquitetura.md # Este arquivo
├── roadmap_fases.md       # Roadmap detalhado por fase
├── data/                  # Persistência JSON
│   ├── workspaces.json    # Configuração de workspaces
│   ├── settings.json      # Configurações do sistema
│   └── workspaces/
│       └── default/
│           ├── collections.json   # Coleções do workspace
│           └── environments.json  # Ambientes e variáveis
└── public/                # Frontend estático
    ├── index.html         # Interface principal
    ├── app.js             # Lógica do frontend
    ├── style.css          # Estilização
    └── curl-parser.js     # Cópia do parser para o browser
```

---

## 5. APIs REST do Backend

### Request & Load Testing
| Endpoint | Método | Descrição |
|---|---|---|
| `/api/send-single` | POST | Chamada unitária (followRedirects, pre/post scripts, env vars) |
| `/api/start` | POST | Iniciar teste de carga |
| `/api/stop` | POST | Parar teste de carga |
| `/api/shutdown` | POST | Desligar servidor |
| `/api/status` | GET | Status atual e logs |
| `/api/events` | GET | SSE stream (stats + logs em tempo real) |

### Storage & Workspaces
| Endpoint | Método | Descrição |
|---|---|---|
| `/api/workspaces` | GET/POST | Listar/criar workspaces |
| `/api/collections` | GET/POST | Coleções do workspace (x-workspace-id) |
| `/api/environments` | GET/POST | Ambientes e variáveis (x-workspace-id) |
| `/api/settings` | GET/POST | Configurações do sistema |

### Protocolos
| Endpoint | Método | Descrição |
|---|---|---|
| `/api/graphql-proxy` | POST | Proxy GraphQL |
| `/api/grpc-proxy` | POST | Proxy gRPC |
| `/api/mqtt-proxy` | POST | Proxy MQTT (publish/subscribe) |

### Mock Server
| Endpoint | Método | Descrição |
|---|---|---|
| `/api/mock-record` | POST | Gravar resposta como mock |
| `/api/mock-recorded/:wid` | GET/DELETE | Listar/limpar mocks gravados |
| `/api/mock/:wid/*` | ALL | Servir mock configurado |

### AI
| Endpoint | Método | Descrição |
|---|---|---|
| `/api/ai/chat` | POST | Chat com AI assistant |

### Proxy
| Endpoint | Método | Descrição |
|---|---|---|
| `*` (catch-all) | ALL | Proxy transparente para preview iframe (com cookies de sessão) |

---

## 6. Orientações para Desenvolvimento

1. **Vanilla Flow**: Frontend sem build tools. CSS em `style.css` usando Kebab-case.
2. **Não use `innerHTML` destrutivo**: Use delegação de eventos ao atualizar árvores visuais.
3. **Backend Asynchronous Isolation**: Nunca bloqueie a Event Loop principal.
4. **Segurança**: `try-catch` em todo acesso de disco e respostas HTTP 500 informativas.
5. **Condicional loading**: Funcionalidades que dependem de bibliotecas externas (gRPC, MQTT) devem ter fallback com mensagem clara ao usuário.
6. **Cache-Control**: `no-store, no-cache, must-revalidate` em todos os assets para evitar stale JS.

---

## 📝 Histórico de Versões

| Versão | Data | Descrição |
|---|---|---|
| v5.0 | 17/07/2026 | Fase 7 concluída — Paridade completa Postman (follow redirects, redirect chain, proxy cookies, auto-env, debug) |
| v4.0 | 16/07/2026 | Super Fase 6 concluída. Fases 1-5 100% concluídas. |
| v3.0 | 16/07/2026 | Fases 1-5 implementadas. |
| v1.0 | Anterior | MVP original. |