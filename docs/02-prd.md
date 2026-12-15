# 02 — Product Requirements Document (PRD)

**Product:** KUBER Open Financial Terminal · **Version:** 1.0 draft · **Owner:** Product Design

---

## 1. Personas

### P1 — Aanya, finance student (22)
- Preparing for CFA L1 and IB interviews. Has used a pro terminal twice in a university lab.
- **Jobs to be done:** learn terminal-style workflow; build comps for case studies; understand macro data.
- **Pain:** no access; free tools are scattered; AI chatbots give wrong numbers.
- **Success:** can run `INFY IN DES`, `FA`, `RV` and export a comps table in under 5 minutes.

### P2 — Rohan, retail power investor (34)
- Holds a US and India portfolio and reads 10-Ks and annual reports.
- **JTBD:** morning market overview; track holdings; get alerted on filings and big moves; know *why* something moved.
- **Success:** opens KUBER at 8am and gets the overnight summary, portfolio P&L and the reason behind each big move.

### P3 — Meera, independent analyst / creator (29)
- Writes a weekly newsletter.
- **JTBD:** charts for posts, quick peer comparisons, earnings digests, source-cited facts.
- **Success:** "Ask KUBER" produces an earnings digest with citations she can verify in one click.

### P4 — Dev, quant hobbyist (26)
- Python user who backtests ideas.
- **JTBD:** clean historical data via API; run screens; test signals.
- **Success:** pulls normalised OHLCV and fundamentals through the REST API with a personal token.

---

## 2. Core user journeys

### J1 — Morning routine (P2)
1. Logs in → default workspace loads (4 panels: `WEI`, `TOP`, portfolio, watchlist).
2. Morning Note agent output is pinned: overnight index moves, top headlines, macro releases today, holdings with > 2% move and the reasons behind them.
3. Clicks a holding → all linked panels switch to it.
4. Types `CN` → company news with sentiment tags.

### J2 — Company deep dive (P1)
`RELIANCE IN` → `DES` → `FA` (toggle annual/quarterly, ratios) → `RV` (peers) → `CF` (filings) → asks *"Summarise the key risks in the latest annual report"*. The answer cites page and section.

### J3 — Idea generation (P3, P4)
`EQS` → filters: market cap > $10B, P/E < 20, revenue growth > 15%, RSI < 40 → save screen → *"Screen-to-Thesis"* agent writes a one-paragraph thesis for the top 5 with cited metrics.

### J4 — Alert to explanation (P2)
Alert fires: *TSLA −6% intraday*. Alert Explainer agent looks for news, sector moves, macro releases and options volume, then pushes a summary: *"Likely driver: …[sources]"*.

### J5 — Macro check (P1)
`ECO` → today's releases → click CPI → chart history (FRED) → `YC` → US yield curve now vs 1M vs 1Y → asks *"Is the curve inverted and since when?"*

---

## 3. Functional requirements

Priority: **P0** = MVP must-have, **P1** = v1.0, **P2** = later.

### FR-1 Terminal shell
| ID | Requirement | Pri |
|---|---|---|
| FR-1.1 | Global command line per panel; grammar `[SECURITY] [ASSET-CLASS] FUNCTION`, Enter = GO | P0 |
| FR-1.2 | Fuzzy autocomplete across securities, functions and saved items; ↑/↓ to select; shows function description | P0 |
| FR-1.3 | 1, 2 or 4 panel layouts; resizable; each panel keeps its own history (`Esc`/`Backspace`-on-empty = back) | P0 |
| FR-1.4 | Panel linking by colour group: changing the security in one updates the others in the group | P1 |
| FR-1.5 | Launchpad: drag-and-drop grid of mini-widgets, saved per user | P1 |
| FR-1.6 | Hotkeys: `Ctrl+K` command palette, `Ctrl+1..4` focus panel, `F1` help, `Ctrl+/` Ask KUBER, `Ctrl+Shift+S` save layout | P0 |
| FR-1.7 | Numbered menu items: typing `3 <Enter>` opens item 3 in the current function | P1 |
| FR-1.8 | Every data element shows source, timestamp and delay badge on hover | P0 |
| FR-1.9 | `HELP <FUNC>` opens function docs; `HELP HELP` opens the AI support assistant | P1 |
| FR-1.10 | Export any table to CSV/XLSX; any chart to PNG/SVG | P1 |

### FR-2 Securities and search
| FR-2.1 | Security master with canonical ID (`KUB:<FIGI or synthetic>`), ticker and exchange, ISIN, name, asset class, currency, sector (GICS-like) | P0 |
| FR-2.2 | Search by ticker, name, ISIN; ranked by popularity and market cap | P0 |
| FR-2.3 | Ticker notation `AAPL US`, `TCS IN`, `EURUSD FX`, `BTCUSD CRYPTO`, `US10Y GOVT`, `SPX INDEX` | P0 |

### FR-3 Market data and charts
| FR-3.1 | Quote: last, change, %chg, bid/ask (where available), volume, day range, 52w range, mkt cap | P0 |
| FR-3.2 | `GP` daily/weekly/monthly candlestick, line and area charts, ranges 1D–MAX | P0 |
| FR-3.3 | `GIP` intraday chart (1m/5m/15m where the source allows) | P1 |
| FR-3.4 | Indicators: SMA, EMA, Bollinger, RSI, MACD, VWAP, volume; overlays and sub-panes | P0 |
| FR-3.5 | Compare up to 5 securities, normalised to 100 | P1 |
| FR-3.6 | `HP` historical price table with export | P0 |
| FR-3.7 | Real-time streaming via WebSocket for crypto and supported US equities; polling fallback | P1 |

### FR-4 Company and fundamentals
| FR-4.1 | `DES`: description, sector, HQ, employees, key stats, officers, business segments | P0 |
| FR-4.2 | `FA`: income statement, balance sheet, cash flow; annual and quarterly; 10 years where available; ratios | P0 |
| FR-4.3 | `CF`: filings list (10-K, 10-Q, 8-K, DEF 14A; India: annual reports and exchange announcements); in-app viewer | P0 |
| FR-4.4 | `HDS`: institutional holders (13F), insider transactions (Form 4) | P1 |
| FR-4.5 | `ERN`: earnings history, surprise (where estimates exist), next date | P1 |
| FR-4.6 | `DVD`: dividends and splits history | P1 |
| FR-4.7 | `RV`: peer comps table with configurable metrics | P1 |
| FR-4.8 | `SPLC`: supply chain extracted by LLM from filings, with citations | P2 |

### FR-5 Monitors and macro
| FR-5.1 | `WEI` world equity indices grouped by region | P0 |
| FR-5.2 | `MOST` most active/gainers/losers per market | P0 |
| FR-5.3 | `IMAP` sector/stock treemap heatmap | P1 |
| FR-5.4 | `WCRS` FX matrix; `GLCO` commodities board | P1 |
| FR-5.5 | `ECO` economic calendar with actual / forecast / prior | P0 |
| FR-5.6 | `YC` yield curve with historical overlays; `ECST` country indicators | P1 |
| FR-5.7 | `CBNK` central bank rates tracker | P2 |

### FR-6 News
| FR-6.1 | `TOP` top headlines; `N` all news; `CN` company news; `NI <topic>` by topic | P0 |
| FR-6.2 | Headlines tagged with entities (tickers) and ML sentiment (−1..+1) | P1 |
| FR-6.3 | Click a headline to see source, summary (AI) and an outbound link (we do not republish full articles) | P0 |

### FR-7 Screener
| FR-7.1 | `EQS` filter builder: market, sector, mkt cap, valuation, growth, profitability, technicals | P1 |
| FR-7.2 | Save, name and rerun screens; results to watchlist | P1 |
| FR-7.3 | Natural-language screen: *"profitable Indian midcaps with low debt"* → filters (AI) | P2 |

### FR-8 Portfolio and watchlists
| FR-8.1 | Watchlists (multiple, ordered, with columns config) | P0 |
| FR-8.2 | Portfolio: transactions (buy/sell/dividend), CSV import, multi-currency, base-currency P&L | P1 |
| FR-8.3 | `PORT` analytics: returns, attribution by sector, beta, volatility, Sharpe, max drawdown, historical VaR/CVaR, correlation matrix | P1 |
| FR-8.4 | Benchmark comparison | P1 |
| FR-8.5 | Optimiser (mean-variance, HRP) | P2 |

### FR-9 Alerts
| FR-9.1 | Price/%-change/volume alerts | P1 |
| FR-9.2 | News keyword, new filing and macro release alerts | P1 |
| FR-9.3 | Delivery: in-app toast + notification centre, email (free SMTP tier), web push | P1 |
| FR-9.4 | AI explanation attached to triggered alerts | P2 |

### FR-10 Options
| FR-10.1 | `OMON` chain by expiry, strikes, bid/ask/last, OI, volume, IV | P2 |
| FR-10.2 | Greeks computed server-side (Black-Scholes), IV smile chart | P2 |

### FR-11 Ask KUBER (AI assistant)
| FR-11.1 | Side panel and full-panel chat (`ASK` function) with streaming responses | P0 |
| FR-11.2 | Context-aware: knows the active security and function of the focused panel | P0 |
| FR-11.3 | **Every number comes from a tool call; every claim has a citation chip** (data source, filing section, news URL) | P0 |
| FR-11.4 | Can open functions ("show me Apple's margins" → opens `AAPL US FA` on margins) | P1 |
| FR-11.5 | Generates charts and tables inline | P1 |
| FR-11.6 | Document Q&A over filings, transcripts and uploaded PDFs | P1 |
| FR-11.7 | Conversation history, pin answers to launchpad | P1 |
| FR-11.8 | Shows a "thinking trace" of the tools used (collapsible) | P1 |
| FR-11.9 | Refuses personalised investment advice; adds an educational disclaimer | P0 |

### FR-12 Agents
| FR-12.1 | **Morning Note**: scheduled daily per user; markets, headlines, calendar, holdings | P1 |
| FR-12.2 | **Earnings Digest**: on filing/earnings for watched names; summary, KPIs vs prior, guidance, tone | P1 |
| FR-12.3 | **Alert Explainer**: triggered by alerts | P2 |
| FR-12.4 | **Screen-to-Thesis**: bull/bear brief for screen results | P2 |
| FR-12.5 | Agent run history with full trace and outputs | P1 |

### FR-13 Accounts and settings
| FR-13.1 | Email magic link and Google/GitHub OAuth | P0 |
| FR-13.2 | Preferences: base currency, default market, theme (Terminal Amber / Midnight / Light), density, number format (Indian lakh/crore vs international) | P1 |
| FR-13.3 | Personal API token (read-only, rate-limited) | P2 |

### FR-14 Marketing website
Detailed in `12-website-ia.md`. P0: Home, Product overview, Ask KUBER page, Data coverage, Docs, Login/Signup, Legal pages.

---

## 4. Non-functional requirements

| Category | Requirement |
|---|---|
| Performance | Command → first paint P50 < 800ms (cached). WebSocket tick → render < 100ms. Chart with 10k candles at 60fps. Initial JS < 250KB gzipped for the terminal shell (lazy-load functions) |
| Availability | Frontend 99.5%. Backend best-effort on free tier; static degraded mode shows cached EOD data if the API is down |
| Scalability | Designed for about 1k MAU on free tiers; horizontal scaling path documented |
| Security | OWASP ASVS L1, RLS on all user tables, secrets in env/vault, rate limiting, CSP |
| Privacy | Minimal PII (email only); GDPR/DPDP-style delete-my-data |
| Accessibility | WCAG 2.2 AA on marketing site; terminal meets contrast AA, full keyboard operability, screen-reader labels on tables |
| Observability | Structured logs, traces (OpenTelemetry), LLM traces (Langfuse), uptime checks |
| Data freshness | Every value carries `as_of`, `source` and `delay` metadata |
| Compliance | Disclaimers on every page; source attribution; honour provider ToS |
| Browser support | Latest 2 versions of Chrome, Edge, Firefox, Safari; desktop-first (≥1280px), responsive down to tablet; mobile shows a read-only "lite" mode |

---

## 5. Acceptance criteria (examples)

**AC-FR-1.1** — *Given* an empty panel, *when* I type `AAPL US GP` and press Enter, *then* a daily candlestick chart for Apple appears within 2.5s, the panel title reads `AAPL US Equity · GP`, and the history stack has one entry.

**AC-FR-11.3** — *Given* I ask "What was Microsoft's revenue last fiscal year?", *then* the answer contains a figure that matches the stored 10-K XBRL value, a citation chip linking to the filing, and the tool trace shows a `get_financials` call. If no tool result supports a number, the assistant says it doesn't know.

**AC-FR-12.1** — *Given* I have a portfolio and Morning Note is enabled for 07:30 IST, *then* by 07:35 a note exists in my inbox containing ≥ 3 index moves, ≥ 5 headlines with links, today's macro events and holdings that moved more than 2%. Each figure is cited.

---

## 6. Out of scope (restated)
Execution, chat network, licensed real-time redistribution, corporate bonds, native apps, advice.

## 7. Open questions
1. Which Indian data source is reliable and ToS-safe for EOD prices? (Candidates in `06-data-sources.md`.)
2. Should Ask KUBER default to a local model (privacy, no quota) or a hosted free API (quality, speed)? Proposal: hosted by default, local optional.
3. Do we ship a Python SDK in v1 or only REST?
