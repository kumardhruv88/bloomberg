# 01 — Project Scope

**Project:** KUBER Open Financial Terminal
**Author role:** Senior Product Designer (owner of scope)
**Status:** Draft v1.0 · 2026-12-15
**Constraint that shapes everything:** $0 recurring cost. Every service must run on a free tier, open-source software, or the developer's own machine.

---

## 1. Vision
> *Give anyone with a browser 80% of a professional terminal's daily workflow, with an AI analyst that shows its work, at zero cost.*

## 2. Problem statement
- Professional terminals cost about $30k a year, which prices out students, retail investors, independent analysts and small funds.
- Free alternatives are fragmented: charts in one tab, filings in another, news in a third, macro in a fourth, and AI chatbots that hallucinate numbers.
- No free tool combines **keyboard speed**, **linked multi-panel workspaces**, **multi-market coverage (US and India first)** and **cited AI analysis**.

## 3. Goals and non-goals

### Goals (G)
| ID | Goal | Measure |
|---|---|---|
| G1 | A keyboard-driven terminal with a command grammar `<TICKER> <FUNCTION>` | 25+ functions live at v1.0 |
| G2 | Linked multi-panel workspace (1–4 panels plus a launchpad) | Layout persists per user |
| G3 | Unified security master across US equities, Indian equities, ETFs, indices, FX, crypto, and US Treasuries | ≥ 15k instruments searchable |
| G4 | "Ask KUBER" AI assistant that answers with **cited** data and documents | ≥ 90% of numeric claims traceable to a source in evals |
| G5 | Agentic workflows (scheduled research notes, alert explanations, screen-to-thesis) | 3 agents shipped |
| G6 | Quant/ML layer: sentiment, forecasting, anomaly detection, risk | 4 model families in production |
| G7 | Public marketing website matching a professional fintech brand | Lighthouse ≥ 90 on all categories |
| G8 | Portfolio-grade engineering: tests, CI/CD, observability, docs | ≥ 70% backend test coverage |

### Non-goals (NG), explicitly out of scope
- NG1: Real trade execution or order routing (paper trading only, later phase).
- NG2: A chat network between users (equivalent to IB).
- NG3: Tick-level, exchange-licensed real-time data redistribution.
- NG4: Corporate bonds, OTC derivatives, structured products pricing with live data.
- NG5: Native desktop or mobile apps (responsive PWA only).
- NG6: Investment advice. KUBER is an information and education tool.
- NG7: Multi-tenant enterprise features (SSO, entitlements, billing).

## 4. Target users (summary; full personas in PRD)
1. **Student/learner**: CFA or finance student who wants terminal fluency without a university lab seat.
2. **Retail power investor**: tracks a US and India portfolio and reads filings.
3. **Independent analyst / fin-content creator**: needs charts, comps and quick research notes.
4. **Developer/quant hobbyist**: wants an API and notebooks over clean data.

## 5. Scope by module

| # | Module | In v1.0 (MVP+) | Later (v2+) |
|---|---|---|---|
| M1 | **Terminal shell**: command line, autocomplete, panels, linking, hotkeys, history | ✅ | Pop-out windows, multi-monitor |
| M2 | **Security master and search** | ✅ US, IN, ETF, index, FX, crypto, UST | Global equities, futures |
| M3 | **Quotes and charts**: GP, GIP, HP, intraday, indicators, compare | ✅ | Drawing tools, Pine-like scripting |
| M4 | **Company**: DES, FA, CF (filings), HDS (holders), MGMT, DVD, ERN | ✅ US full, IN partial | Supply chain (SPLC) via LLM extraction |
| M5 | **Market monitors**: WEI, MOST, IMAP heatmap, WCRS, GLCO, sector board | ✅ | Custom monitor builder |
| M6 | **Macro**: ECO calendar, ECST country stats, yield curve, central bank tracker | ✅ | Rate-probability model (WIRP-like) |
| M7 | **News**: TOP, CN, NI, sentiment tags, entity linking | ✅ | Audio briefings |
| M8 | **Screener**: EQS with fundamental + technical filters, saved screens | ✅ | Backtest a screen |
| M9 | **Portfolio**: holdings, P&L, attribution, risk (VaR, beta, drawdown), PORT | ✅ | Optimiser (mean-variance, HRP) |
| M10 | **Alerts**: price, %, volume, news-keyword, filing, macro release | ✅ | AI "explain this move" push |
| M11 | **Options**: OMON chain, greeks, IV smile (computed) | ⚠️ US delayed | Strategy builder, payoff |
| M12 | **Ask KUBER (AI)**: chat, cited answers, doc Q&A, chart generation, function routing | ✅ | Voice |
| M13 | **Agents**: Morning Note, Earnings Digest, Screen-to-Thesis, Alert Explainer | ✅ 3 of 4 | User-defined agents |
| M14 | **ML models**: sentiment, forecast, anomaly, regime, risk | ✅ | Fine-tuned finance LLM |
| M15 | **Developer surface**: public REST API, Python notebook (KQL query language) | ⚠️ read-only API | KQL plus notebooks |
| M16 | **Marketing website**: home, products, solutions, insights/blog, pricing (free), docs, login | ✅ | i18n |
| M17 | **Accounts**: auth, preferences, saved workspaces, watchlists | ✅ | Teams/sharing |
| M19 | **Company Intelligence**: millions of legal entities (GLEIF, Companies House, MCA, EDGAR, FDIC, SEC ADV), corporate hierarchies, bank/fund/adviser profiles | ✅ | Private-company financials |
| M20 | **Dashboards & 3D**: market/macro/company/FI/portfolio dashboards; 3D globe, yield surface, ownership network (doc 16) | ✅ G1, G2, G4, G8 | G3, G5–G7 |
| M18 | **Admin/ops**: ingestion dashboard, job monitor, LLM cost/latency tracing | ✅ internal | — |

## 6. Constraints
| Type | Constraint |
|---|---|
| Cost | $0/month. Free tiers only; degrade gracefully when quotas run out |
| Data | Free APIs are rate-limited and often delayed (15 min or EOD). Many forbid redistribution, so we must **cache for personal display, not resell**, and show attribution |
| Compute | No paid GPUs. LLM inference via free API tiers (Groq, Gemini, OpenRouter free models) or local Ollama. ML training on CPU or Colab/Kaggle free GPUs |
| Team | Solo developer plus AI pair programming. Scope is phased accordingly |
| Legal | Original brand only, not-investment-advice disclaimers, data-source attribution, respect API ToS |
| Hosting | Vercel/Netlify (frontend), Render/Fly/Koyeb/Oracle Always-Free (backend), Supabase/Neon (Postgres), Upstash (Redis), Qdrant Cloud free (vectors) |

## 7. Assumptions
- Users accept 15-minute-delayed equity data, with real-time for crypto and where free websockets allow.
- Free LLM tiers stay available. The architecture is **provider-agnostic** so we can swap them.
- US fundamentals come from SEC EDGAR XBRL. Indian fundamentals are partial (free sources are limited) and labelled as such.

## 8. Risks and mitigations
| Risk | Likelihood | Impact | Mitigation |
|---|---|---|---|
| Free API quota exhaustion | High | High | Multi-provider fallback chain, aggressive caching, scheduled batch ingestion instead of per-request calls |
| Free API terms change or shutdown | Med | High | Provider adapter pattern; never depend on one source |
| LLM hallucinated numbers | High | High | Tool-only numerics (LLM never states a number without a tool result), citation validator, evals |
| Free-tier backend sleeps (cold starts) | High | Med | Keep-alive cron, edge caching, static fallbacks |
| Scope creep (30,000 functions!) | High | High | Function catalog with strict phase tags; MVP = 25 functions |
| Trademark/IP issues | Low | High | Original name and brand, no copied assets |
| Data accuracy disputes | Med | Med | Show source, timestamp and delay on every data point |

## 9. Success metrics (v1.0)
- **Product:** P50 command-to-render < 800ms (cached), < 2.5s (cold); 25+ functions; 3 agents.
- **AI quality:** ≥ 90% citation precision, ≤ 2% numeric hallucination rate on a 200-question eval set; P50 first token < 1.5s.
- **Engineering:** CI green, ≥ 70% backend coverage, zero high-severity vulns, uptime ≥ 99% on the frontend.
- **Portfolio impact:** public demo URL, a 3-minute walkthrough video, architecture write-up.

## 10. Deliverables
1. This planning set (`docs/00–15`).
2. Monorepo with `apps/web` (terminal + marketing), `services/api`, `services/ingest`, `services/ai`, `packages/ui`.
3. Deployed demo with seeded data.
4. Public API docs (OpenAPI).
5. Model cards for each ML model.

## 11. Sign-off checklist before coding
- [ ] Scope, PRD and function catalog reviewed
- [ ] Data-source accounts created and keys stored in `.env` (never committed)
- [ ] Design system tokens approved
- [ ] Architecture and data model frozen for Phase 1
- [ ] Repo initialised (dedicated git repo for this folder)
