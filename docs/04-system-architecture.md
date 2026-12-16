# 04 — System Architecture

## 1. Architectural principles
1. **Provider-agnostic data layer.** Every external source sits behind an adapter that returns our canonical models. Sources can be swapped without touching the UI.
2. **Ingest ahead, serve from cache.** Free APIs are rate-limited, so we **batch-ingest on schedules** and serve users from our own store. User requests almost never hit a third-party API directly.
3. **Functions are plugins.** Each terminal function is a lazily loaded frontend module plus a backend endpoint plus an AI tool definition.
4. **LLM never invents numbers.** Numerics only come from tool results; a validator enforces citations.
5. **Free-tier aware.** Every component has a documented free host and a degradation mode.
6. **Python for data/ML/AI, TypeScript for UI.** Each language does what it's best at.

## 2. High-level diagram

```
                              ┌──────────────────────────────────────┐
                              │              Users (browser)          │
                              └──────────────┬───────────────────────┘
                                             │ HTTPS / WSS
                 ┌───────────────────────────┴────────────────────────────┐
                 │                 apps/web  (Next.js, Vercel)              │
                 │  Marketing site (SSG/ISR) │ Terminal SPA (/terminal)      │
                 │  - Command bar, panels, function modules (lazy)          │
                 │  - Charts (Lightweight Charts), grids (AG Grid/TanStack) │
                 └──────────┬───────────────────────────┬──────────────────┘
                            │ REST (JSON)               │ WebSocket
                            ▼                           ▼
        ┌───────────────────────────────┐   ┌──────────────────────────────┐
        │  services/api  (FastAPI)      │   │ services/stream (FastAPI WS) │
        │  - /v1 securities, prices,    │   │ - fan-out quotes per channel │
        │    fundamentals, news, macro  │   │ - subscribes Redis pub/sub   │
        │  - portfolio, alerts, users   │   └──────────────┬───────────────┘
        │  - auth (Supabase JWT verify) │                  │
        └──────┬───────────┬────────────┘                  │
               │           │                               │
               │           │  ┌────────────────────────────┴───────┐
               │           │  │ Redis (Upstash/Valkey)              │
               │           ├─►│ cache · rate-limit · pub/sub · locks│
               │           │  └───────────────▲────────────────────┘
               ▼           │                  │ publish ticks
  ┌──────────────────────┐ │   ┌──────────────┴──────────────────────────┐
  │ Postgres + Timescale │◄┼───│ services/ingest (Python workers)        │
  │ (Supabase / Neon /   │ │   │ - scheduler (APScheduler / Prefect)     │
  │  self-host)          │ │   │ - provider adapters (prices, EDGAR,     │
  │ - security master    │ │   │   FRED, news RSS/GDELT, crypto WS)      │
  │ - OHLCV hypertables  │ │   │ - normaliser → canonical models         │
  │ - fundamentals       │ │   │ - quality checks, backfills             │
  │ - news, filings meta │ │   └───────────────┬─────────────────────────┘
  │ - users, portfolios  │ │                   │ new docs/news
  └──────────▲───────────┘ │                   ▼
             │             │   ┌───────────────────────────────────────┐
             │             │   │ services/ai  (FastAPI + LangGraph)     │
             │             └──►│ - Ask KUBER chat (SSE streaming)       │
             │                 │ - tool registry → calls services/api   │
             │                 │ - RAG: chunk → embed → Qdrant/pgvector │
             │                 │ - agents: Morning Note, Earnings, ...  │
             │                 │ - LLM router: Groq / Gemini / OpenRouter│
             │                 │   / Ollama (local)                     │
             │                 └──────┬──────────────────┬──────────────┘
             │                        │                  │
             │                ┌───────▼──────┐   ┌───────▼───────────┐
             │                │ Vector store │   │ services/ml        │
             └────────────────┤ Qdrant/pgvec │   │ - FinBERT sentiment│
                              └──────────────┘   │ - forecasting      │
                                                 │ - anomaly, regime  │
                                                 │ - risk engine      │
                                                 │ - MLflow registry  │
                                                 └────────────────────┘
  Object storage (Supabase Storage / Cloudflare R2 free): filings PDFs/HTML, model artifacts, exports
  Observability: OpenTelemetry → Grafana Cloud free · Langfuse (LLM traces) · Sentry free · UptimeRobot
```

## 3. Services

| Service | Language | Responsibilities | Free host (primary / alt) |
|---|---|---|---|
| `apps/web` | TypeScript / Next.js | Marketing site, terminal SPA, auth UI | Vercel Hobby / Cloudflare Pages |
| `services/api` | Python / FastAPI | Read APIs over our store, user CRUD, portfolio maths | Render free / Koyeb / Fly / Oracle Always-Free VM |
| `services/stream` | Python / FastAPI WS (or Node) | WebSocket fan-out of live quotes | Same VM as api (Oracle Always-Free ARM recommended for persistent WS) |
| `services/ingest` | Python | Scheduled ETL from free providers | Oracle VM cron / GitHub Actions scheduled workflows |
| `services/ai` | Python / LangGraph | Chat, RAG, agents, LLM routing | Same VM / Render |
| `services/ml` | Python | Batch inference + training jobs, model registry | GitHub Actions / Kaggle / Colab for training; VM for inference |
| Postgres + TimescaleDB | — | System of record | Self-hosted on Oracle VM (Timescale) **or** Supabase free (Postgres + pgvector, no Timescale) |
| Redis | — | Cache, pub/sub, rate limits, job queue | Upstash free / Valkey on VM |
| Vector DB | — | Embeddings for RAG | Qdrant Cloud free 1GB / pgvector |
| Object storage | — | Filings, artifacts | Cloudflare R2 free 10GB / Supabase Storage |

> **Recommended topology for $0:** one **Oracle Cloud Always-Free ARM VM** (4 OCPU / 24GB RAM) running Docker Compose for api, stream, ingest, ai, ml-inference, Postgres+Timescale, Valkey and Qdrant. **Vercel** serves the web app, and **Supabase** handles Auth. Fallback if Oracle is unavailable: Render + Supabase + Upstash + Qdrant Cloud (expect cold starts).

## 4. Key flows

### 4.1 Command execution (`AAPL US FA`)
```
CommandBar → parser (client) → resolve security via /v1/search (cached in IndexedDB)
 → route to FunctionModule "FA" (dynamic import)
 → TanStack Query GET /v1/securities/KUB:BBG000B9XRY4/financials?period=annual
 → api: Redis cache hit? return : query Postgres → serialize with {source, as_of, delay}
 → render grid; push to panel history; broadcast security to linked panels
```

### 4.2 Real-time quotes
```
ingest/crypto_ws (Binance/Coinbase public WS) ─┐
ingest/us_ws (Finnhub free WS, IEX-only)        ├─► normalise → Redis PUBLISH quotes:{id}
ingest/poller (delayed quotes, every 60s)       ┘           │
                                                              ▼
            stream service subscribes → per-client subscription set → WS push (batched 250ms)
            client: Zustand quote store → components re-render via selectors
```

### 4.3 Batch ingestion schedule (examples)
| Job | Schedule | Source |
|---|---|---|
| Security master refresh | Daily 02:00 UTC | SEC company_tickers.json, NSE/BSE lists, OpenFIGI mapping |
| EOD prices (US) | 22:30 UTC weekdays | Primary + fallback providers |
| EOD prices (IN) | 11:30 UTC weekdays | IN providers |
| Intraday snapshots (watched universe) | Every 1–5 min market hours | Quote APIs within quota |
| EDGAR filings | Every 10 min | EDGAR RSS / submissions API |
| XBRL fundamentals | On new 10-K/10-Q | EDGAR companyfacts |
| News | Every 5 min | RSS feeds, GDELT, free news APIs |
| Macro series | Daily + on release | FRED, World Bank, IMF |
| Sentiment scoring | On new news | ml service |
| Embeddings | On new filing/news | ai service |
| Agent: Morning Note | Per user schedule | ai service |

### 4.4 Ask KUBER request
```
web (SSE) → ai /chat → router agent (LangGraph)
  → plan → tools (get_quote, get_financials, search_filings, get_news, get_macro, run_screen, compute_metric)
     tools call services/api (never third parties directly)
  → RAG retrieval for documents (Qdrant) with metadata filters (ticker, form, date)
  → synthesis LLM with tool results in context
  → citation validator (every number ↔ a tool result; every doc claim ↔ a chunk id)
  → stream tokens + citation events + tool trace events
```

## 5. Frontend architecture (apps/web)

```
app/
  (marketing)/          page.tsx, products/, solutions/, insights/, data/, pricing/, docs/
  (auth)/               login, signup, callback
  terminal/             layout.tsx (shell), page.tsx (workspace)
features/
  shell/                CommandBar, Autocomplete, PanelGrid, PanelFrame, History, Hotkeys, LinkGroups
  functions/            one folder per mnemonic: des/, fa/, gp/, ... each exports {meta, Component, loader}
  ask/                  Chat panel, citation chips, tool-trace viewer
  launchpad/
lib/
  api/                  typed client generated from OpenAPI
  ws/                   quote socket client with resubscribe/backoff
  parser/               command grammar parser (pure, unit-tested)
  format/               number/currency/date formatters (Intl, lakh/crore)
stores/                 Zustand: workspace, quotes, user prefs
packages/ui/            design-system components (shared)
```

- **Function registry:** `registry.ts` maps mnemonics to `{ meta, load: () => import('./fa') }`. The command bar's autocomplete reads `meta`.
- **State:** server state in TanStack Query; live quotes in a Zustand store keyed by security ID with fine-grained selectors; workspace layout persisted to the backend and localStorage.
- **Rendering performance:** virtualised grids, canvas charts, Web Worker for indicator maths, `requestAnimationFrame` batching for ticks.

## 6. Backend architecture (services/api)
- **Layering:** `routers/` → `services/` (business logic) → `repositories/` (SQL via SQLAlchemy 2.0 async / asyncpg) → DB.
- **Schemas:** Pydantic v2 models shared with ingest through a `kuber_core` Python package (canonical models plus symbology).
- **Caching:** Redis read-through with TTL per data class (quotes 15s, EOD 6h, fundamentals 24h, master 24h).
- **Auth:** Supabase JWT verified via JWKS; user ID propagated; Postgres RLS for user tables.
- **Rate limiting:** token bucket in Redis per user/IP.
- **OpenAPI** is the source of truth, and the TS client is generated from it.

## 7. Provider adapter pattern (ingest)

```python
class PriceProvider(Protocol):
    name: str
    markets: set[str]

    def daily_bars(self, symbols: list[str], start: date, end: date) -> list[Bar]: ...
    def quotes(self, symbols: list[str]) -> list[Quote]: ...

    quota: Quota  # requests/min, /day; used by the scheduler


class ProviderChain:
    """Tries providers in priority order, respects quota, records provenance."""
```
Every stored row has `source` and `ingested_at`. A **reconciliation job** compares providers on overlap and flags discrepancies over 0.5%.

## 8. Deployment and environments
| Env | Purpose | Infra |
|---|---|---|
| local | dev | Docker Compose (all services + Postgres/Timescale + Valkey + Qdrant + Ollama optional) |
| preview | per-PR | Vercel preview + shared staging backend |
| prod | demo | Vercel + Oracle VM (Compose, Caddy reverse proxy with auto-TLS) |

CI/CD: GitHub Actions. Lint, type-check and test on PRs; build and push images to GHCR; deploy to the VM over SSH with `docker compose pull && up -d`.

## 9. Scaling path (beyond free)
Split stream service onto its own node; Timescale continuous aggregates and compression; read replicas; move ingest to Prefect/Dagster; Kafka/Redpanda for ticks; dedicated GPU inference (vLLM).

## 10. Architecture decision records (ADR) to write
- ADR-001: Monorepo (Turborepo + uv workspaces)
- ADR-002: FastAPI over Node for backend
- ADR-003: TimescaleDB vs plain Postgres
- ADR-004: LangGraph for agents
- ADR-005: Lightweight Charts over ECharts/Highcharts for price charts
- ADR-006: Oracle Always-Free VM as primary backend host
