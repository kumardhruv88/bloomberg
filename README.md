<div align="center">

# KUBER

**A free, open-source financial terminal and encyclopedia of the world's economies, with an AI
analyst that cites every number.**

[![CI](https://github.com/kumardhruv88/bloomberg/actions/workflows/ci.yml/badge.svg)](https://github.com/kumardhruv88/bloomberg/actions/workflows/ci.yml)
[![Data refresh](https://github.com/kumardhruv88/bloomberg/actions/workflows/data.yml/badge.svg)](https://github.com/kumardhruv88/bloomberg/actions/workflows/data.yml)
[![Release](https://img.shields.io/github/v/release/kumardhruv88/bloomberg?color=16884a)](https://github.com/kumardhruv88/bloomberg/releases)
[![License: MIT](https://img.shields.io/badge/license-MIT-16884a.svg)](LICENSE)
![Next.js](https://img.shields.io/badge/Next.js-15-0e1110?logo=nextdotjs)
![FastAPI](https://img.shields.io/badge/FastAPI-Python%203.12-2c6a8c?logo=fastapi&logoColor=white)
![Cost](https://img.shields.io/badge/running%20cost-%240-16884a)

[**Live site**](https://kuber-gilt.vercel.app) ·
[**Terminal**](https://kuber-gilt.vercel.app/terminal) ·
[**Ask KUBER**](https://kuber-gilt.vercel.app/ask) ·
[**Compare playground**](https://kuber-gilt.vercel.app/countries/compare) ·
[**API docs**](https://kuber-api-eyk6.onrender.com/docs)

</div>

---

Professional market terminals cost about $30,000 a seat a year. KUBER brings the useful core of one
to anyone with a browser: quotes, charts, fundamentals, filings, macro data for 217 economies,
news, screeners, portfolio analytics, 3D visualisations and a multi-agent AI advisor. It runs
entirely on free data sources, free model tiers and free hosting.

> KUBER (Sanskrit: the keeper of wealth) is an independent portfolio project. It is not
> affiliated with, endorsed by or a copy of any commercial terminal vendor.

![The KUBER terminal with six panels: company profile, price chart, news, watchlist, country markets and yield curve](docs/images/terminal.png)

| Trading desk                                                                                                   | India desk, eight panels                                                                                                 |
| -------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| ![Ranked ideas, trading view, chart, option strategy, option chain and news](docs/images/terminal-trading.png) | ![Sensex members, industries, NIFTY chart, heatmap, sectors, screener, movers and trade](docs/images/terminal-india.png) |

Like it? A star helps other people find it. To help build it, read [CONTRIBUTING.md](CONTRIBUTING.md).

## Contents

- [What you can do](#what-you-can-do)
- [Architecture](#architecture)
- [The AI layer](#the-ai-layer)
- [Data pipeline](#data-pipeline)
- [Delivery workflow](#delivery-workflow)
- [Tech stack](#tech-stack)
- [Run it locally](#run-it-locally)
- [Quality](#quality)
- [Repository layout](#repository-layout)
- [Documentation](#documentation)

## What you can do

### The website: an encyclopedia of economies and markets

| Page                                                       | What it answers                                                                      |
| ---------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| [Home](https://kuber-gilt.vercel.app)                      | Live market tape, a draggable 3D globe of economic conditions, today's headlines     |
| [Countries](https://kuber-gilt.vercel.app/countries)       | 217 economies filtered on growth, inflation, debt, jobs, governance and IMF outlook  |
| [Compare](https://kuber-gilt.vercel.app/countries/compare) | A playground: countries, markets or companies side by side in 2D and 3D (see below)  |
| [Globe](https://kuber-gilt.vercel.app/globe)               | The world shaded by any indicator, in 3D                                             |
| Housing · Rates & loans · Trade · Markets · News           | House prices for ~60 countries, policy and lending rates, trade partners, live news  |
| Rankings                                                   | Where to invest, move, buy property, retire or study, with your own weights          |
| [Tools](https://kuber-gilt.vercel.app/tools)               | Loan/EMI, property affordability, salary equivalence, currency, "what if I invested" |
| [Ask](https://kuber-gilt.vercel.app/ask)                   | The AI analyst: type, talk, or run the multi-agent advisor                           |

### The terminal: 70 functions, up to eight panels

A multi-panel workspace driven by commands such as `AAPL US Equity DES`, `NIFTY Index GP` or
`WEO country=IND`, or by menus if you do not know the codes. Open a ready-made desk (company research,
trading, India, macro, options, risk, crypto and more), link panels so they follow one company, and
save your own. Functions cover company description, quotes, financials, filings, management, analyst
ratings, earnings, dividends, peers, intraday and daily charts, technicals, world indices, movers,
heatmaps, sectors, crypto, FX, economic calendars, yield curves, FRED series, central banks,
spreads, fear gauges, news, screeners, correlation, volatility, portfolio and risk, ranked ideas, trading views, option
chains and strategies, backtests, seasonality, beta, house prices, trade, IMF forecasts and `ASK`.
See the [terminal guide](docs/22-terminal-guide.md).

### Ask KUBER: three ways to ask

| Mode        | What happens                                                                                                                                                              |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Type**    | A tool-calling agent answers from KUBER's own data. Every figure carries a numbered source; unmatched figures are flagged.                                                |
| **Advisor** | A planner sends your question to up to six specialist agents in parallel; a lead advisor writes a report with an allocation, next steps and risks. Progress streams live. |
| **Talk**    | A spoken conversation in 23 languages (Gemini Live). A radial waveform shows both voices; cards appear as KUBER reads data.                                               |

All three answer only finance questions, redact personal data, refuse abuse and prompt injection,
and never promise returns. Questions about a company's risks or strategy are answered from its
latest SEC 10-K and 10-Q through hybrid retrieval (RAG).

### Trading desk (`/trading`)

- **Ideas and industries**: US stocks, country funds, Indian stocks, coins and currencies ranked by
  published price factors; 13 industries in every country.
- **Analyst team**: four AI desks (business, rivals, finances, world) and a lead study a company from
  cited sources. It can lower a computed view, never raise it.
- **When to enter and leave**: rules checked in code, with a position size and a trailing stop.
- **Options**: theoretical chain, Greeks and a payoff lab. **Practice account**: paper orders with
  real fees, kept in your browser.
- **Honest record**: the rules have not beaten owning the same US stocks equally, and the page says
  so. Research: [docs/26](docs/26-trading-research.md), [docs/27](docs/27-trading-agent.md).

### Compare playground

Each tab opens on an arena: a visual stage in the middle, the things being compared as cards on
both sides.

- **Countries**: each economy's shape on a percentile radar, every country as a bubble field with
  your picks highlighted, overlaid history, and history as draggable **3D ribbons**.
- **Markets & assets**: indices, country ETFs, coins and currencies as growth of 100, falls from
  the high, return against risk, a correlation heatmap and 3D ribbons, with plain-language takeaways.
- **Companies**: prices plus fundamentals (valuation, margins, growth, debt) as grouped bars and a
  valuation-against-growth chart.

## Architecture

```mermaid
flowchart LR
    U(("User")) --> WEB

    subgraph Vercel["Vercel · free"]
        WEB["Next.js 15 · React 19<br/>website + /terminal"]
    end

    subgraph Render["Render · free Docker instance"]
        API["FastAPI<br/>REST · SSE"]
        AI["AI layer<br/>gateway · guardrails · agents · RAG"]
        API --- AI
    end

    subgraph Neon["Neon · free Postgres"]
        DB[("prices · securities<br/>countries · RAG chunks")]
    end

    WEB -- "HTTPS JSON / SSE" --> API
    WEB <-- "WebSocket audio<br/>(single-use token)" --> LIVE["Gemini Live"]
    API --> DB
    AI --> LLM["Groq · Gemini · Cloudflare"]
    API --> SRC["SEC EDGAR · FRED · World Bank · IMF<br/>Finnhub · NewsData · CoinGecko · Twelve Data"]

    subgraph GHA["GitHub Actions"]
        ING["ingest jobs<br/>daily · weekly"]
    end
    ING --> DB
```

- **Web** (`apps/web`): one Next.js app serves the marketing site, the encyclopedia and the
  terminal. Data is fetched with TanStack Query; local state (chat history, portfolio, workspace)
  lives in the browser with zustand.
- **API** (`services/api`): FastAPI over SQLAlchemy Core. The same code runs on SQLite locally and
  Postgres in production ([ADR 002](docs/adr/002-database-portability.md)). Third-party responses
  are cached in the database, and a stale copy is served when a provider fails.
- **Ingest** (`services/ingest`): provider adapters and jobs that load the security master, daily
  prices, country indicators, IMF projections and house prices.
- **Shared** (`py/kuber_core`, `packages/core-ts`, `packages/ui`): the schema and models, the
  terminal's command parser and function registry, and the design tokens.

### A request, end to end

```mermaid
sequenceDiagram
    autonumber
    actor U as User
    participant W as Web (Vercel)
    participant A as API (Render)
    participant G as LLM gateway
    participant T as Tools
    participant D as Postgres / providers
    U->>W: "How has TCS done this year, and what are its risks?"
    W->>A: POST /v1/ask
    A->>A: guardrails: PII, abuse, injection, topic
    A->>G: prompt + 21 tool schemas
    G-->>A: call get_price_history, search_documents
    A->>T: run both in parallel
    T->>D: prices (cached) · 10-K risk factors (RAG)
    D-->>T: data
    T-->>A: condensed results as citations c1, c2
    A->>G: results
    G-->>A: answer with [c1] [c2]
    A->>A: verify every number · scrub output
    A-->>W: answer, sources, terminal actions
    W-->>U: answer with numbered, linked sources
```

## The AI layer

Full design, limits and reasoning: **[docs/24 — AI architecture](docs/24-ai-architecture.md)**.

```mermaid
flowchart TD
    Q["Question"] --> GR{"Guardrails"}
    GR -- "refuse" --> RF["Polite refusal<br/>(no model call)"]
    GR -- "ok" --> MODE{"Mode"}
    MODE -- "Type" --> AG["Tool-calling agent<br/>≤ 5 rounds"]
    MODE -- "Advisor" --> PL["Planner"]
    PL --> SP1["Market"] & SP2["Companies"] & SP3["Economies"] & SP4["News"] & SP5["Portfolio"] & SP6["Planning"]
    SP1 & SP2 & SP3 & SP4 & SP5 & SP6 --> LD["Lead advisor<br/>structured report"]
    AG & SP1 & SP2 & SP3 & SP4 & SP5 & SP6 --> GW["LLM gateway<br/>breakers · TPM budgets · cache · fallback"]
    GW --> M1["Groq GPT-OSS / Qwen"] & M2["Gemini Flash"]
    AG & SP2 & SP4 --> RAG["Hybrid RAG<br/>BM25 + embeddings + RRF"]
    AG & LD --> VF["Figure verifier<br/>+ one repair pass"]
    VF --> OUT["Answer with citations"]
```

| Concern               | How KUBER handles it                                                                                                             |
| --------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| Free-tier rate limits | Gateway ranks models by preference and token headroom; circuit breakers rest a failing model and fall back                       |
| Cost                  | Exact-match response cache, static prompts for provider prompt caching, condensed tool results, $0 bills                         |
| Hallucinated numbers  | Numbers only from tools, each cited; a deterministic verifier checks every figure before display                                 |
| Safety                | Input and output guardrails: PII redaction, abuse and injection filters, finance-only scope, no promises                         |
| Voice key security    | The browser gets a single-use Gemini Live token whose system prompt and tools are locked server-side                             |
| Long answers          | The advisor streams plan, agent and tool events over SSE; a closed tab cancels the work                                          |
| Documents             | Lazy SEC filing indexing, item-level sections, quota-aware embeddings with keyword fallback                                      |
| Observability         | Every request is a trace (guardrails, model calls, tools, checks) shown as a waterfall under the answer and exported to Langfuse |
| Other AI clients      | An MCP server exposes the same 20 read-only data tools to Claude Desktop, IDEs and agents (`python -m kuber_api.mcp_server`)     |

## Data pipeline

```mermaid
flowchart LR
    subgraph Sources["Free sources"]
        S1["SEC EDGAR"]
        S2["NSE bhavcopy"]
        S3["Twelve Data"]
        S4["CoinGecko · FX · Treasury"]
        S5["World Bank · IMF WEO"]
        S6["BIS via FRED"]
    end
    subgraph Ingest["kuber-ingest (CLI)"]
        J1["master"]
        J2["prices"]
        J3["countries · imf"]
        J4["housing"]
    end
    S1 & S2 --> J1
    S2 & S3 & S4 --> J2
    S5 --> J3
    S6 --> J4
    J1 & J2 & J3 & J4 --> DB[("Postgres / SQLite<br/>10k securities · 1.2M bars<br/>250k indicator values")]
    DB --> API["API"]
    LIVE["On demand: Finnhub · NewsData ·<br/>FRED · SEC filings · Wikipedia"] --> CACHE[("api_cache · edgar_cache")] --> API
```

| Schedule (UTC)      | Job                                                            |
| ------------------- | -------------------------------------------------------------- |
| Tue–Sat 01:30       | Daily prices: the last week of bars after US and Indian closes |
| Sunday 03:00        | Security master, IMF outlook, house prices                     |
| Every 14 min, 03–17 | Optional keep-warm ping for the free API instance              |
| On demand           | Company news, fundamentals, filings and RAG indexing, cached   |

## Delivery workflow

```mermaid
flowchart LR
    DEV["git push main"] --> CI{"GitHub Actions CI"}
    CI --> TS["TypeScript<br/>prettier · typecheck · vitest · build"]
    CI --> PY["Python<br/>ruff · mypy · pytest"]
    CI --> SEC["Secret scan<br/>gitleaks"]
    DEV --> VC["Vercel<br/>builds apps/web"]
    DEV --> RD["Render<br/>rebuilds the API image when<br/>services/api or py/kuber_core change"]
    CRON["Scheduled workflow"] --> DATA["Data refresh into Neon"]
```

Every change lands on `main` with green CI. Vercel and Render deploy from the same push, so the
site and API stay in step. Deployment, step by step: [docs/25](docs/25-deployment.md).

## Tech stack

| Layer         | Choice                                                                                                   |
| ------------- | -------------------------------------------------------------------------------------------------------- |
| Web           | Next.js 15 (App Router), React 19, TypeScript, Tailwind CSS v4, TanStack Query, zustand                  |
| Charts and 3D | TradingView Lightweight Charts, hand-built SVG, three.js with React Three Fiber and drei                 |
| API           | FastAPI, Pydantic v2, SQLAlchemy Core (async), httpx, uvicorn                                            |
| Data          | SQLite locally, Neon Postgres in production, asyncpg                                                     |
| AI            | Groq (GPT-OSS 120B/20B, Qwen), Gemini Flash, Gemini Live, Gemini embeddings; custom gateway, agents, RAG |
| Monorepo      | npm workspaces, Turborepo, one Python virtualenv, Ruff, mypy (strict), Prettier                          |
| Testing       | Vitest, pytest with respx and scripted models                                                            |
| Hosting       | Vercel (web), Render Docker (API), Neon (Postgres), GitHub Actions (CI and data jobs)                    |

## Run it locally

Two processes: the API on port 8000 and the web app on port 8732. You need **Node 20+** and
**Python 3.12**. No Docker. No keys are needed to start; add free keys to `.env` to light up news,
fundamentals and AI.

```bash
git clone https://github.com/kumardhruv88/bloomberg.git && cd bloomberg
npm install

python -m venv .venv
source .venv/Scripts/activate        # Windows Git Bash  (macOS/Linux: source .venv/bin/activate)
pip install -e "py/kuber_core[dev]" -e "services/api[dev]" -e "services/ingest[dev]"
cp .env.example .env                 # optional: add GROQ_API_KEY, GEMINI_API_KEY, FINNHUB_API_KEY…
```

Load data into `var/kuber.db` (git-ignored):

```bash
python -m kuber_ingest master                 # ~10k securities and index members
python -m kuber_ingest prices --days 365      # crypto, FX, Treasury yields, NSE
python -m kuber_ingest countries              # 217 economies (slow), then IMF and housing
```

Start both:

```bash
uvicorn kuber_api.main:app --reload --port 8000      # terminal 1 → http://localhost:8000/docs
npm run dev -w @kuber/web                            # terminal 2 → http://localhost:8732
```

Use KUBER's data from Claude Desktop or any MCP client (reads the public API by default):

```bash
pip install -e "services/api[mcp]"
python -m kuber_api.mcp_server            # stdio; or --http --port 8765, --api http://localhost:8000
```

<details>
<summary>Troubleshooting</summary>

- **The terminal says SAMPLE DATA**: the API is not on :8000, or `NEXT_PUBLIC_API_URL` points
  elsewhere.
- **CORS errors**: add the web origin to `KUBER_CORS_ORIGINS` (default `["http://localhost:8732"]`).
- **Ask says it is not set up**: add `GROQ_API_KEY` or `GEMINI_API_KEY` to `.env`.
- **Document search says "keyword search"**: no `GEMINI_API_KEY`, or the free embedding quota for
  the minute is spent; it recovers on its own.
- **Port in use**: change `-p 8732` in `apps/web/package.json` or `--port 8000` (and the matching
  CORS origin or API URL).

</details>

## Quality

```bash
npx turbo run typecheck test build                    # web: types, 320+ unit tests, production build
pytest py services                                    # Python: 280+ tests, models scripted
ruff check . && ruff format --check . && mypy py/kuber_core/src services/api/src services/ingest/src
python -m kuber_api.evals --base-url http://localhost:8000/v1   # grade the AI on 32 golden questions
```

- **650+ automated tests** across the web app, the shared packages, the API (guardrails, gateway,
  agents, advisor, RAG, voice) and ingestion. AI tests use scripted models, so they are
  deterministic and cost nothing.
- **AI evals**: a golden set of 32 questions (numbers, documents, navigation, refusals, advice)
  graded from each answer's trace, with gates per category, weekly in GitHub Actions
  ([docs/24](docs/24-ai-architecture.md#evals-the-golden-question-set-evals)).
- **Strict typing** in both languages; CI blocks on formatting, lint, types, tests, build and
  secret scanning.
- **Accessibility and performance**: keyboard focus everywhere, reduced motion respected, 3D scenes
  lazy-loaded with on-demand rendering and a 2D fallback.
- **Privacy**: keys stay server-side, personal data is redacted from AI input and output, and the
  portfolio and chat history never leave the browser except with the question being asked.

## Repository layout

```
apps/web             Next.js: website, /terminal, /ask (type · advisor · talk)
  features/          one folder per feature: ask, advisor, voice, compare, globe, terminal…
packages/core-ts     @kuber/core: command parser, function registry, formatters
packages/ui          @kuber/ui: design tokens and components
py/kuber_core        schema, models and indicator catalog shared by the Python services
services/api         FastAPI: REST routers, ai/, ask/, advisor/, trading/, rag/
services/ml          offline training and tests of the volatility and ranking models
services/ingest      provider adapters, jobs and the kuber-ingest CLI
scripts/             copy the local database to hosted Postgres
docs/                product, architecture and design documents, plus ADRs
.github/workflows    CI and scheduled data refresh
```

## Documentation

| #     | Document                                                                                                                                                                                                                     | What it answers                                                  |
| ----- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------- |
| 00–02 | [Research](docs/00-industry-research.md), [scope](docs/01-project-scope.md), [PRD](docs/02-prd.md)                                                                                                                           | How terminals work, what KUBER covers, who it is for             |
| 03    | [Function catalog](docs/03-function-catalog.md)                                                                                                                                                                              | Every terminal function, its inputs and data                     |
| 04–05 | [Architecture](docs/04-system-architecture.md), [tech stack](docs/05-tech-stack.md)                                                                                                                                          | Services, data flow, and why each tool was chosen                |
| 06    | [Data sources](docs/06-data-sources.md)                                                                                                                                                                                      | Free providers, limits, licensing and fallbacks                  |
| 07    | [AI plan](docs/07-ai-agentic-infrastructure.md)                                                                                                                                                                              | The target AI design: agents, RAG, guardrails, evals             |
| 08–10 | [ML](docs/08-ml-quant-modelling.md), [data model](docs/09-data-model.md), [API spec](docs/10-api-spec.md)                                                                                                                    | Models, schemas and REST contracts                               |
| 11–12 | [Design system](docs/11-design-system.md), [website IA](docs/12-website-ia.md)                                                                                                                                               | Visual language and site map                                     |
| 13–15 | [Security](docs/13-security-compliance-legal.md), [roadmap](docs/14-roadmap.md), [conventions](docs/15-engineering-conventions.md)                                                                                           | Threat model, phases, engineering rules                          |
| 16    | [Dashboards and 3D](docs/16-dashboards-3d-visualization.md)                                                                                                                                                                  | Chart rules and 3D scenes                                        |
| 17–21 | [GitHub landscape](docs/17-github-landscape.md), [users](docs/18-website-user-analysis.md), [coverage](docs/19-feature-coverage.md), [site design](docs/20-site-design-language.md), [product spec](docs/21-product-spec.md) | Prior art, audiences, coverage and the website's design          |
| 22–23 | [Terminal guide](docs/22-terminal-guide.md), [terminal audit](docs/23-terminal-audit.md)                                                                                                                                     | How to use the terminal, and what is left                        |
| 24    | [**AI architecture**](docs/24-ai-architecture.md)                                                                                                                                                                            | The AI layer as built: gateway, guardrails, agents, RAG, voice   |
| 25    | [**Deployment**](docs/25-deployment.md)                                                                                                                                                                                      | Vercel, Render and Neon at zero cost, step by step               |
| 26–27 | [**Trading research**](docs/26-trading-research.md), [**trading agent**](docs/27-trading-agent.md)                                                                                                                           | Formulas and evidence; how the analyst team works and was tested |

## Disclaimer and licence

KUBER presents public data for education and research. It is not investment advice, and it is not
a registered adviser. Data can be delayed or wrong; every figure links to its source so you can
check it. Code is released under the [MIT licence](LICENSE); each data source keeps its own terms
([docs/06](docs/06-data-sources.md)).
