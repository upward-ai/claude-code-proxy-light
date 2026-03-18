# Claude ↔ OpenAI Proxy Router

A lightweight proxy that lets **Claude Code** (or any Anthropic-format client) talk to **OpenRouter** or any OpenAI-compatible backend — and also route native Claude/Anthropic models directly.

---

## How it works

```
Claude Code  ──►  POST /v1/messages  ──►  Proxy
                                           ├─ Claude model?  ──►  Anthropic API  (direct)
                                           └─ Other model?   ──►  OpenRouter API (converted)
```

- Incoming requests arrive in **Anthropic/Claude format**
- Non-Claude models are converted to OpenAI format and forwarded to OpenRouter
- Claude/Anthropic models are forwarded directly to the Anthropic API
- All responses are returned in Claude format

---

## Requirements

- Node.js 18+
- npm 8+
- An [OpenRouter API key](https://openrouter.ai/keys) and/or an [Anthropic API key](https://console.anthropic.com/)

---

## Installation

```bash
# 1. Clone the repository
git clone https://github.com/your-org/claude-openai-proxy.git
cd claude-openai-proxy

# 2. Install dependencies
npm install

# 3. Create your environment file
cp .env.example .env
```

Edit `.env` and fill in your keys:

```env
# Required for non-Claude models (via OpenRouter)
OPENROUTER_API_KEY=sk-or-...

# Required for native Claude models
ANTHROPIC_API_KEY=sk-ant-...

# Optional: route Claude models through OpenRouter instead of direct Anthropic
ANTHROPIC_VIA_OPENROUTER=false

# Optional: server port (default: 8456)
PORT=8456

# Optional: logging
LOG_ENABLED=true
LOG_LEVEL=basic        # none | basic | full
LOG_DIR=./logs
```

---

## Running the proxy

### Development (hot-reload)

```bash
npm run dev
```

### Production

```bash
# Build TypeScript
npm run build

# Start compiled server
npm start
```

You should see:

```
Claude-to-OpenAI proxy router running on port 8456
Observability UI: http://localhost:8456/observability
OPENROUTER_API_KEY set: true
ANTHROPIC_API_KEY set: true
```

---

## Pointing Claude Code at the proxy

In your Claude Code settings (or wherever you configure the Anthropic base URL), set:

```
ANTHROPIC_BASE_URL=http://localhost:8456
```

For example, in your shell profile:

```bash
export ANTHROPIC_BASE_URL=http://localhost:8456
export ANTHROPIC_API_KEY=any-value   # Claude Code requires a key to be set; the proxy handles real auth
```

Or in a `.env` / config file used by Claude Code directly.

---

## Changing the model in Claude Code

Claude Code reads the model from its own configuration. To switch the model the proxy will forward to, update the model name in Claude Code's settings.

### Via Claude Code config file

Locate your Claude Code config (usually `~/.claude/settings.json` or `~/.config/claude/settings.json`) and set:

### claude Models

```json
{  
  "env": {
    "ANTHROPIC_BASE_URL": "http://localhost:8456",
    "ANTHROPIC_AUTH_TOKEN": "",
    "ANTHROPIC_API_KEY": "",
    "ANTHROPIC_MODEL": "claude-sonnet-4-6",
    "ANTHROPIC_DEFAULT_SONNET_MODEL": "claude-sonnet-4-6",
    "ANTHROPIC_DEFAULT_OPUS_MODEL": "claude-opus-4-6",
    "ANTHROPIC_DEFAULT_HAIKU_MODEL": "claude-haiku-4-5"
  },
  "effortLevel": "medium"
}
```

### GLM-5 Models

```json
{  
  "env": {
    "ANTHROPIC_BASE_URL": "http://localhost:8456",
    "ANTHROPIC_AUTH_TOKEN": "",
    "ANTHROPIC_API_KEY": "",
    "ANTHROPIC_MODEL": "z-ai/glm-5",
    "ANTHROPIC_DEFAULT_SONNET_MODEL": "z-ai/glm-5",
    "ANTHROPIC_DEFAULT_OPUS_MODEL": "z-ai/glm-5",
    "ANTHROPIC_DEFAULT_HAIKU_MODEL": "z-ai/glm-5"
  },
  "effortLevel": "medium"
}
```

### Supported model names (2026)

| Model | Routes to |
|---|---|
| `claude-opus-4-5` | Anthropic direct (or via OpenRouter) |
| `claude-sonnet-4-5` | Anthropic direct (or via OpenRouter) |
| `claude-haiku-3-5` | Anthropic direct (or via OpenRouter) |
| `anthropic/claude-opus-4-5` | Anthropic via OpenRouter |
| `openai/gpt-4o` | OpenRouter |
| `google/gemini-2.5-pro` | OpenRouter |
| `meta-llama/llama-3.3-70b-instruct` | OpenRouter |
| `deepseek/deepseek-r1` | OpenRouter |
| _any OpenRouter model slug_ | OpenRouter |

> **Rule:** Any model whose name starts with `claude` or `anthropic/` is treated as a native Anthropic model. Everything else goes through OpenRouter.

### Routing Claude models through OpenRouter

If you prefer to use OpenRouter for Claude models too (e.g. for billing consolidation), set:

```env
ANTHROPIC_VIA_OPENROUTER=true
```

Then use the full OpenRouter slug:

```json
{ "model": "anthropic/claude-opus-4-5" }
```

---

## API endpoints

| Method | Path | Description |
|---|---|---|
| `POST` | `/v1/messages` | Main proxy endpoint (Claude format in/out) |
| `GET` | `/health` | Health check |
| `GET` | `/observability` | Observability UI |
| `GET` | `/observability/api/files` | List log files |
| `GET` | `/observability/api/logs?file=<name>` | Read a log file |

---

## Observability UI

Once the proxy is running, open your browser:

```
http://localhost:8456/observability
```

![Observability UI](observability.png)

The UI lets you:

- **Browse log files** — organised by date and session
- **Filter records** — by model name, event type, session ID, or any field
- **Inspect requests** — see model, message count, system prompt, token params
- **Inspect responses** — see duration, stop reason, token usage, response text
- **View errors** — highlighted in red with full error message

### Log levels

| `LOG_LEVEL` | What is stored |
|---|---|
| `none` | Nothing |
| `basic` | Metadata only (model, tokens, duration, flags) |
| `full` | Metadata + full message content and response text |

> ⚠️ `full` mode stores all message content to disk. Do not use in production with sensitive data.

---

## Project structure

```
src/
├── server.ts                  # Express app entry point
├── router.ts                  # Route definitions
├── handlers/
│   ├── messages.ts            # Main proxy handler
│   └── observability.ts       # Observability API routes
├── adapters/
│   ├── claudeToOpenAI.ts      # Claude → OpenAI request conversion
│   └── openAIToClaude.ts      # OpenAI → Claude response conversion
├── llm/
│   ├── anthropicClient.ts     # Anthropic / Claude API client
│   └── openaiClient.ts        # OpenRouter / OpenAI-compatible client
├── logger/
│   └── logger.ts              # File-based structured logger
└── observability/
    └── observability.html     # Browser UI
```

---

## Troubleshooting

**`OPENROUTER_API_KEY is not set`** — Add the key to your `.env` file and restart.

**`ANTHROPIC_API_KEY is not set`** — Add the key if you are using native Claude models.

**Port already in use** — Change `PORT=8456` in `.env` to a free port, and update `ANTHROPIC_BASE_URL` accordingly.

**Model not found on OpenRouter** — Check the exact model slug at [openrouter.ai/models](https://openrouter.ai/models).

**Logs not appearing** — Ensure `LOG_ENABLED=true` and `LOG_LEVEL` is not `none`. Check the `logs/` directory.
