# 14 — Roadmap & Milestones

Solo developer with AI pair programming, **2-week sprints**. Each sprint ends with a pushed, deployable increment.

## Phase 0 — Foundations (Sprint 0, 1 week)
- [x] Planning docs (this set)
- [ ] Monorepo scaffold: Turborepo + pnpm + uv; `apps/web`, `services/{api,ingest,ai,ml,stream}`, `packages/{ui,core-ts}`, `py/kuber_core`
- [ ] Docker Compose local stack (Postgres+Timescale, Valkey, Qdrant)
- [ ] CI: lint, type-check, test; pre-commit; gitleaks
- [ ] Design tokens + Tailwind theme + base components in Storybook (Ladle)

## Phase 1 — MVP Terminal (Sprints 1–4)
| Sprint | Deliverable |
|---|---|
| S1 | Security master ingest (EDGAR tickers, NSE/BSE lists, OpenFIGI); `/search`; terminal shell: AppBar, 4-panel grid, CommandInput + parser + autocomplete, panel history |
| S2 | EOD price ingest (US + IN) with fallback chain; `GP`, `HP`, `Q`, `W` watchlist; TickerTape; Lightweight Charts with indicators |
| S3 | EDGAR fundamentals (companyfacts) → `FA`, `DES`, `CF` with filing viewer; `WEI`, `MOST` |
| S4 | News ingest (RSS + GDELT) → `TOP`, `N`, `CN`; FRED + `ECO`; auth (Supabase) + saved workspaces; `HELP`, `SET`; deploy (Vercel + Oracle VM) |
**Milestone M1:** public demo with 16 P0 functions.

## Phase 2 — AI + Dashboards (Sprints 5–8)
| S5 | services/ai: LiteLLM gateway, tool registry, Ask KUBER chat with SSE, citations + validator; eval harness v0 |
| S6 | RAG over 10-K/10-Q (edgartools → Docling → Qdrant + FTS + rerank); doc Q&A; `SUMM`; MCP server |
| S7 | Marketing site: Home, Products, Ask KUBER page, Insights hub (MDX), Function directory; public `/markets` dashboards (ECharts) |
| S8 | 3D: G1 Market Globe, G2 Yield Surface, G8 hero ambient; `YC`, `IMAP`, `WCRS`, `GLCO`, `CRYP`; real-time WS (crypto + Finnhub) |
**Milestone M2:** AI analyst + beautiful public dashboards.

## Phase 3 — Company Intelligence + Analytics (Sprints 9–12)
| S9 | Entity layer: GLEIF golden copy + L2 relationships, FDIC BankFind, SEC ADV, Companies House bulk → `ref.entity` (millions), Meilisearch; `/companies/[slug]` pages |
| S10 | Financial Institution dashboard, G4 ownership network, `HDS`, `MGMT`, `ERN`, `DVD`, `RV` |
| S11 | Portfolio: transactions, CSV import, `PORT`, `RISK` (VaR, drawdown), factor exposures; `EQS` screener |
| S12 | ML: FinBERT sentiment (M1), entity linking (M2), anomalies (M5), forecasts (M3) with MLflow; sentiment in news UI |
**Milestone M3:** v1.0.

## Phase 4 — Agents & polish (Sprints 13–15)
| S13 | Agents: Morning Note, Earnings Digest; `NOTE`, `AGNT`; email delivery |
| S14 | Alerts (`ALRT`) + Alert Explainer; web push; launchpad (`LP`) |
| S15 | Perf pass (bundle, Lighthouse, k6), accessibility audit, docs site, demo video, v1.0 release |

## Phase 5 — Later (P2 backlog)
Options (`OMON`, G3), Market City (G5), correlation sphere (G6), optimiser, bank health model, Screen-to-Thesis debate agent, backtesting `BT`, prediction-market data, Python SDK, KQL query language, mobile lite PWA.

## Definition of Done (every story)
Tests (unit + at least one integration/E2E for user-facing flows), types pass, a11y check, source attribution present, docs updated (function catalog row), deployed to preview, **committed and pushed to `main`** (PR optional for solo dev).
