# KUBER — Open Financial Terminal

> Working name. **KUBER** (Sanskrit, god of wealth) is a free, open-source, AI-native financial terminal: a smaller-scale take on what a professional market terminal does, built only on free data sources, free/open LLMs and open-source tooling.
>
> This is an independent portfolio project. It is **not affiliated with, endorsed by, or a copy of Bloomberg L.P.** or any other vendor. Bloomberg is studied only as an industry reference (see `docs/00`).

## Status

**Phase 0: Foundations, in progress.** Planning docs are done. The monorepo, design tokens, command parser, API skeleton and CI are in place.

## Run locally

Two processes: the **API** (FastAPI, port 8000) and the **web app** (Next.js, port 8732).
Prerequisites: **Node 20+** and **Python 3.12**. No Docker or API keys needed.

### 1. One-time setup

```bash
git clone https://github.com/kumardhruv88/bloomberg.git && cd bloomberg

# Frontend dependencies (npm workspaces)
npm install

# Python: one virtualenv at the repo root for every package
python -m venv .venv
source .venv/Scripts/activate        # Windows Git Bash
# .venv\Scripts\Activate.ps1          # Windows PowerShell
# source .venv/bin/activate          # macOS / Linux
pip install -e "py/kuber_core[dev]" -e "services/api[dev]" -e "services/ingest[dev]"

# Optional: copy env template (only needed to override defaults or add provider keys)
cp .env.example .env
```

### 2. Load data (first run, then whenever you want fresh prices)

Data lands in a local SQLite file, `var/kuber.db` (git-ignored).

```bash
python -m kuber_ingest master                       # ~10k securities (SEC, NSE, reference) + NIFTY index members & sectors
python -m kuber_ingest prices --days 365            # daily bars: crypto, FX, US Treasury yields, NSE
python -m kuber_ingest prices --days 5 --source nse # later: quick top-up of recent NSE sessions
python -m kuber_ingest countries                    # ~217 economies x 43 World Bank indicators (slow), then imf + housing
python -m kuber_ingest imf                          # IMF WEO history + projections to ~2030 (keyless, ~10 s)
python -m kuber_ingest housing                      # BIS house prices for 58 economies via FRED (needs FRED_API_KEY, ~70 s)
```

The NSE backfill fetches one file per trading day and is throttled, so `--days 365` takes a while.
Sources: `crypto`, `fx`, `rates`, `nse`, `all` (default).

### 3. Start the backend (terminal 1)

```bash
source .venv/Scripts/activate        # or the activate command for your shell
uvicorn kuber_api.main:app --reload --port 8000
```

Check: http://localhost:8000/v1/health · interactive docs at http://localhost:8000/docs

### 4. Start the frontend (terminal 2)

```bash
npm run dev -w @kuber/web
```

Open **http://localhost:8732/terminal** (home at http://localhost:8732, style guide at `/design`).
The status bar reads **LIVE · EOD** when the API is reachable, or **SAMPLE DATA** if it is not
(the terminal then runs on a built-in offline universe). Change this under `SET` → Market data.

### Checks

```bash
npx turbo run typecheck test                         # TypeScript typecheck + unit tests
npm run format:check
pytest py services                                   # Python tests
ruff check . && ruff format --check . && mypy py/kuber_core/src services/api/src services/ingest/src
```

### Troubleshooting

- **Status bar says SAMPLE DATA**: the API is not running on :8000, or `NEXT_PUBLIC_API_URL` in
  `.env` points elsewhere.
- **CORS errors in the browser console**: the web app's origin must be listed in
  `KUBER_CORS_ORIGINS` (default `["http://localhost:8732"]`).
- **Port already in use**: change `-p 8732` in `apps/web/package.json` (and the CORS origin) or
  `--port 8000` for the API (and `NEXT_PUBLIC_API_URL`).
- **US stocks / US indices show "—"**: they need a free key (Tiingo, Finnhub or Twelve Data) in
  `.env`; keyed providers are on the roadmap.
- **Local infra (optional, later sprints)**: `docker compose -f infra/docker-compose.yml up -d`.

## Repository layout

```
apps/web            Next.js: marketing site + /terminal
packages/core-ts    @kuber/core: command parser, function registry, formatters
packages/ui         @kuber/ui: Ledger design tokens + components
py/kuber_core       canonical Python models shared by services
services/api        FastAPI REST API
services/ingest     data ingestion: provider adapters, jobs, CLI
infra/              docker compose (TimescaleDB, Valkey, Qdrant, Meilisearch)
docs/               planning set + ADRs
```

## Document map

| #   | Document                                                             | What it answers                                                                                   |
| --- | -------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| 00  | [Industry Research](docs/00-industry-research.md)                    | How professional terminals work, what users pay for, what we can realistically replicate          |
| 01  | [Project Scope](docs/01-project-scope.md)                            | Vision, goals, in/out of scope, constraints, success metrics                                      |
| 02  | [PRD](docs/02-prd.md)                                                | Personas, user stories, functional + non-functional requirements, acceptance criteria             |
| 03  | [Function Catalog](docs/03-function-catalog.md)                      | Every terminal "function" (command mnemonic), its inputs, data, and release phase                 |
| 04  | [System Architecture](docs/04-system-architecture.md)                | Services, data flow, real-time pipeline, deployment topology                                      |
| 05  | [Tech Stack](docs/05-tech-stack.md)                                  | Every tool chosen, why, the free tier it lives on, and the alternative                            |
| 06  | [Data Sources](docs/06-data-sources.md)                              | Free market/fundamental/macro/news/crypto APIs, limits, licensing, fallback chains                |
| 07  | [AI & Agentic Infrastructure](docs/07-ai-agentic-infrastructure.md)  | "Ask KUBER" assistant, agents, tools, RAG, guardrails, evals                                      |
| 08  | [ML & Quant Modelling](docs/08-ml-quant-modelling.md)                | Forecasting, sentiment, anomaly, risk, factor models, MLOps                                       |
| 09  | [Data Model](docs/09-data-model.md)                                  | Database schemas, time-series design, entity master                                               |
| 10  | [API Specification](docs/10-api-spec.md)                             | REST + WebSocket contracts                                                                        |
| 11  | [Design System](docs/11-design-system.md)                            | Colour, type, grid, components, terminal UI patterns, marketing site                              |
| 12  | [Website & Information Architecture](docs/12-website-ia.md)          | Public marketing site + app sitemap, page-by-page content                                         |
| 13  | [Security, Compliance & Legal](docs/13-security-compliance-legal.md) | Auth, data licensing, disclaimers, threat model                                                   |
| 14  | [Roadmap & Milestones](docs/14-roadmap.md)                           | Phased delivery plan, sprint breakdown, definition of done                                        |
| 15  | [Engineering Conventions](docs/15-engineering-conventions.md)        | Repo layout, branching, testing, CI/CD, observability                                             |
| 16  | [Dashboards, Charts & 3D](docs/16-dashboards-3d-visualization.md)    | Dashboard catalogue, chart rules, three.js / R3F scenes (globe, yield surface, ownership network) |
| 17  | [GitHub Landscape](docs/17-github-landscape.md)                      | Most-starred open-source terminal & finance-AI repos, what we learn and reuse                     |

## One-paragraph pitch

Professional terminals cost about $30,000 per seat per year. Students, retail investors, independent analysts and early-stage funds get by with a dozen browser tabs. KUBER puts quotes, charts, fundamentals, filings, macro data, news, screeners, portfolio analytics, a **company-intelligence database of millions of entities (banks, funds, advisers, corporates)**, beautiful 2D/3D dashboards and an AI analyst that cites its sources into one keyboard-driven, multi-panel workspace with a **light, editorial terminal look** (classic amber-on-black is optional). Every piece of it runs on free data and free or open models.
