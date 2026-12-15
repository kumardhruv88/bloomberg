# KUBER — Open Financial Terminal

> Working name. **KUBER** (Sanskrit, god of wealth) is a free, open-source, AI-native financial terminal: a smaller-scale take on what a professional market terminal does, built only on free data sources, free/open LLMs and open-source tooling.
>
> This is an independent portfolio project. It is **not affiliated with, endorsed by, or a copy of Bloomberg L.P.** or any other vendor. Bloomberg is studied only as an industry reference (see `docs/00`).

## Status

**Phase 0: Planning.** No code yet. The documents below must be reviewed and frozen before any code is written.

## Document map

| # | Document | What it answers |
|---|----------|-----------------|
| 00 | [Industry Research](docs/00-industry-research.md) | How professional terminals work, what users pay for, what we can realistically replicate |
| 01 | [Project Scope](docs/01-project-scope.md) | Vision, goals, in/out of scope, constraints, success metrics |
| 02 | [PRD](docs/02-prd.md) | Personas, user stories, functional + non-functional requirements, acceptance criteria |
| 03 | [Function Catalog](docs/03-function-catalog.md) | Every terminal "function" (command mnemonic), its inputs, data, and release phase |
| 04 | [System Architecture](docs/04-system-architecture.md) | Services, data flow, real-time pipeline, deployment topology |
| 05 | [Tech Stack](docs/05-tech-stack.md) | Every tool chosen, why, the free tier it lives on, and the alternative |
| 06 | [Data Sources](docs/06-data-sources.md) | Free market/fundamental/macro/news/crypto APIs, limits, licensing, fallback chains |
| 07 | [AI & Agentic Infrastructure](docs/07-ai-agentic-infrastructure.md) | "Ask KUBER" assistant, agents, tools, RAG, guardrails, evals |
| 08 | [ML & Quant Modelling](docs/08-ml-quant-modelling.md) | Forecasting, sentiment, anomaly, risk, factor models, MLOps |
| 09 | [Data Model](docs/09-data-model.md) | Database schemas, time-series design, entity master |
| 10 | [API Specification](docs/10-api-spec.md) | REST + WebSocket contracts |
| 11 | [Design System](docs/11-design-system.md) | Colour, type, grid, components, terminal UI patterns, marketing site |
| 12 | [Website & Information Architecture](docs/12-website-ia.md) | Public marketing site + app sitemap, page-by-page content |
| 13 | [Security, Compliance & Legal](docs/13-security-compliance-legal.md) | Auth, data licensing, disclaimers, threat model |
| 14 | [Roadmap & Milestones](docs/14-roadmap.md) | Phased delivery plan, sprint breakdown, definition of done |
| 15 | [Engineering Conventions](docs/15-engineering-conventions.md) | Repo layout, branching, testing, CI/CD, observability |
| 16 | [Dashboards, Charts & 3D](docs/16-dashboards-3d-visualization.md) | Dashboard catalogue, chart rules, three.js / R3F scenes (globe, yield surface, ownership network) |
| 17 | [GitHub Landscape](docs/17-github-landscape.md) | Most-starred open-source terminal & finance-AI repos, what we learn and reuse |

## One-paragraph pitch

Professional terminals cost about $30,000 per seat per year. Students, retail investors, independent analysts and early-stage funds get by with a dozen browser tabs. KUBER puts quotes, charts, fundamentals, filings, macro data, news, screeners, portfolio analytics, a **company-intelligence database of millions of entities (banks, funds, advisers, corporates)**, beautiful 2D/3D dashboards and an AI analyst that cites its sources into one keyboard-driven, multi-panel workspace with a **light, editorial terminal look** (classic amber-on-black is optional). Every piece of it runs on free data and free or open models.
