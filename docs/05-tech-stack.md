# 05 — Tech Stack (all free / open-source)

> Free-tier limits change often. Verify each one when creating accounts, and record the date checked in `.env.example` comments.

## 1. Frontend (`apps/web`)
| Concern | Choice | Why | Alternative |
|---|---|---|---|
| Framework | **Next.js 15 (App Router) + React 19 + TypeScript** | SSG/ISR for marketing, SPA-like terminal, Vercel free hosting | Vite + React Router |
| Styling | **Tailwind CSS v4** + CSS variables (design tokens) | Token-driven theming (Terminal Light / Classic Amber / Midnight) | Vanilla Extract |
| Primitives | **Radix UI / shadcn/ui** (restyled) | Accessible, unstyled base | Ark UI |
| Command palette | **cmdk** | Fast fuzzy command UI | kbar |
| Panels / docking | **dockview** (MIT) or **react-grid-layout** for launchpad | Resizable, dockable panels with tabs | golden-layout, FlexLayout |
| Price charts | **TradingView Lightweight Charts** (Apache-2.0) | Canvas, 60fps, finance-native (attribution required) | — |
| Dashboard charts | **Apache ECharts** (Apache-2.0) | Treemaps, heatmaps, sankey, gauges, large datasets, **echarts-gl** 3D | Recharts (simple), Nivo |
| Custom viz | **visx / D3** | Yield curves, bespoke charts | Observable Plot |
| **3D** | **three.js + @react-three/fiber + @react-three/drei + @react-three/postprocessing** | Globe, vol surfaces, market "city", network graphs (see doc 16) | Babylon.js |
| Geo | **deck.gl** + MapLibre GL (free tiles via OpenFreeMap/Protomaps) | Country heat maps, HQ maps | Leaflet |
| Data grid | **AG Grid Community** (MIT) | Virtualised, pinned columns, Excel-like | TanStack Table + virtual |
| Server state | **TanStack Query v5** | Caching, retries, background refresh | SWR |
| Client state | **Zustand** (+ immer) | Tiny, selector-based for high-frequency quotes | Jotai |
| Forms / validation | React Hook Form + **Zod** | Typed | — |
| Animation | **Motion** (Framer Motion) | Marketing transitions | GSAP (free now) for scroll scenes |
| Markdown / AI output | react-markdown + remark-gfm + KaTeX | AI answers with tables and maths | — |
| Workers | Comlink + Web Workers | Indicator maths off main thread | — |
| Icons | **Lucide** + custom finance icon set (line, 1.5px, amber) | Matches reference line-icon style | Phosphor |
| Fonts | **Inter** (UI), **IBM Plex Mono / JetBrains Mono** (data), **Space Grotesk** (display) | Free, Google Fonts / self-host | Geist |

## 2. Backend
| Concern | Choice | Why |
|---|---|---|
| API | **FastAPI** (Python 3.12), Pydantic v2, Uvicorn | Async, OpenAPI out of the box, same language as data/ML |
| ORM / SQL | SQLAlchemy 2.0 async + asyncpg; Alembic migrations | Mature |
| Data frames | **Polars** (+ pandas where libraries need it) | Fast ETL |
| Scheduling | **APScheduler** (MVP) → **Prefect 3 OSS** or Dagster (v1) | Observability of ingestion flows |
| Task queue | **Arq** (Redis) or Celery | Background jobs |
| WebSocket | FastAPI WebSockets + Redis pub/sub | Simple fan-out |
| Package mgmt | pip + venv per service (ADR-001); uv optional | Zero extra installs |
| Quant libs | numpy, scipy, statsmodels, **PyPortfolioOpt**, **QuantLib-Python** (bonds/options), **ta** / pandas-ta, **vectorbt** (backtests) | Free |
| Financial data SDKs | `edgartools` (SEC), `fredapi`, `yfinance` (dev/backup only, see doc 06), `openbb` (optional provider layer), `ccxt` (crypto) | Free |

## 3. Data stores
| Store | Choice | Free host |
|---|---|---|
| Relational + time-series | **PostgreSQL 16 + TimescaleDB** | Self-host on Oracle Always-Free VM; Supabase free (no Timescale, then use native partitioning) |
| Search | **Postgres full-text + pg_trgm** (MVP) → **Meilisearch** / Typesense (v1) for millions of entities | Self-host |
| Cache / pubsub | **Valkey/Redis** | Upstash free / self-host |
| Vectors | **Qdrant** (or pgvector) | Qdrant Cloud free 1GB / self-host |
| Analytics / bulk | **DuckDB + Parquet** on R2 | Cloudflare R2 free 10GB |
| Object storage | **Cloudflare R2** / Supabase Storage | Free tiers |

## 4. AI / LLM
| Concern | Choice | Notes |
|---|---|---|
| Orchestration | **LangGraph** (agents as graphs) + **Pydantic AI** for typed tools | Provider-agnostic |
| LLM gateway | **LiteLLM** (OSS proxy) | One OpenAI-compatible API over all providers, fallbacks, budgets |
| Hosted free LLMs | **Groq** free tier (Llama / Qwen / GPT-OSS family), **Google Gemini API** free tier (Flash models, long context), **OpenRouter** `:free` models, **Cerebras** free tier, **Mistral** free tier | Rotate via LiteLLM fallbacks |
| Local LLMs | **Ollama** with Qwen / Llama / DeepSeek / Gemma class models (7–14B, quantised) | Offline and private, no quota |
| Embeddings | **bge-m3 / bge-small-en** or **nomic-embed-text** via sentence-transformers / Ollama; Gemini embeddings free tier as alt | Self-hosted, free |
| Reranker | **bge-reranker-v2-m3** (local) | Better RAG precision |
| Finance NLP | **FinBERT** (ProsusAI), FinBERT-tone; spaCy + custom NER for tickers | CPU-friendly |
| Document parsing | **Docling** / unstructured / pymupdf; EDGAR HTML via `edgartools` | Filings, PDFs |
| Protocol | **MCP server** exposing KUBER tools | So Claude Desktop, Cursor and others can use KUBER data |
| Evals | **Ragas**, **DeepEval**, promptfoo | CI-gated |
| LLM observability | **Langfuse** (self-hosted OSS) | Traces, cost, latency, prompt versions |

## 5. ML / MLOps
| Concern | Choice |
|---|---|
| Classical ML | scikit-learn, **LightGBM**, XGBoost |
| Time-series | **statsforecast**, **Darts**, Prophet; foundation models **Chronos-Bolt** / **TimesFM** (zero-shot, CPU-feasible small variants) |
| Deep learning | PyTorch (training on Kaggle/Colab free GPU) |
| Tracking / registry | **MLflow** (self-hosted) |
| Data validation | **Pandera** / Great Expectations |
| Feature store | Postgres tables + Parquet (Feast is overkill for v1) |
| Serving | FastAPI endpoints in `services/ml`; ONNX Runtime for CPU speed |

## 6. Auth, infra, DevOps
| Concern | Choice | Free host |
|---|---|---|
| Auth | **Supabase Auth** (magic link, Google, GitHub) | Supabase free |
| Hosting web | **Vercel Hobby** | Free |
| Hosting backend | **Oracle Cloud Always-Free ARM VM** + Docker Compose + **Caddy** | Free |
| Backup host | Render / Koyeb / Fly.io free tiers | Free |
| CI/CD | **GitHub Actions** (public repo has generous minutes) | Free |
| Container registry | GHCR | Free |
| Monorepo | **Turborepo** + npm workspaces (TS) + pip/venv per service (Python), see ADR-001 (pnpm/uv optional later) | — |
| Errors | **Sentry** free | Free |
| Metrics/logs | **Grafana Cloud** free or self-host Grafana + Loki + Prometheus | Free |
| Uptime | UptimeRobot / BetterStack free | Free |
| Email | **Resend** free tier / Brevo free | Free |
| Web push | Web Push API + VAPID | Free |
| Analytics | **Umami** self-hosted / Plausible CE | Free |
| Secrets | GitHub Actions secrets, `.env` (git-ignored), Doppler free optional | Free |

## 7. Testing
| Layer | Tool |
|---|---|
| TS unit | **Vitest** + Testing Library |
| E2E | **Playwright** |
| Visual regression | Playwright screenshots (CI only) |
| Python | **pytest**, pytest-asyncio, hypothesis, respx (HTTP mocks), testcontainers (Postgres) |
| Load | **k6** |
| Lint/format | ESLint + Prettier / Biome; **Ruff** + **mypy** / pyright |
| Security | `pip-audit`, `pnpm audit`, **Semgrep** OSS, **Trivy** (images), **gitleaks** |
