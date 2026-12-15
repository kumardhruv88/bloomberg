# 17 — GitHub Landscape: Open-Source Terminal & Finance-AI Projects

> Researched via the GitHub Search API on 2026-12-15. Star counts are a snapshot. **Purpose:** learn patterns, reuse libraries with compatible licences, and position KUBER. We study architecture and UX ideas; **we do not copy code** unless the licence allows it and we attribute it.

## 1. Most-starred "terminal" products (direct comparables)

| ★ | Repo | Stack | What it is | What KUBER takes from it |
|---|---|---|---|---|
| ~34.8k | **Fincept-Corporation/FinceptTerminal** | C++ (desktop) | Full desktop finance terminal: analytics, research, economics, AI | Breadth of modules; desktop-grade density. KUBER differs by being **web-native** and keyboard-command driven |
| ~2.6k | **ErTasselli/OpenTerminal** | TypeScript | Terminal-style trading dashboard on **free public data, no API keys** | Proof that keyless free data can power a credible UI. Study its source list |
| ~1.8k | **feremabraz/bloomberg-terminal** | TypeScript | Terminal-like UI with AI; Redis + Alpha Vantage + **local simulations to avoid rate limits** | Same quota problem we have. Their caching + simulation approach validates our "ingest ahead, serve from cache" principle |
| ~1.2k | **visualHFT/VisualHFT** | C# | Level-2 / microstructure observability terminal | Order-book visualisation ideas (P2) |
| ~425 | **michaelshimeles/terminal** | Rust | Terminal with **GPU charts** + congressional trades | Alternative-data panels (congress trades: free via public disclosures) |
| ~321 | **TalyxTerminal/TalyxTerminal** | Python | Local open terminal: charts, quant research, AI agent, **modular** | Module/plugin architecture, which matches our function registry |
| ~238 | **KoNananachan/Neuberg** | TypeScript | Real-time news terminal with AI analysis + prediction markets | News-first layout; prediction markets (Polymarket/Kalshi public APIs) as a P2 data source |
| ~55 | CalebHoffmen/Sigma-Terminal | Python | Quant platform: portfolio optimisation, risk | Risk module reference |
| — | Lastoneparis/awesome-bloomberg-alternatives | list | Curated alternatives | Competitive scan |

## 2. Data platforms and dashboards (infrastructure we can use or learn from)

| ★ | Repo | Licence note | Use in KUBER |
|---|---|---|---|
| ~95k | **koala73/worldmonitor** | check licence | Real-time global intelligence dashboard + REST + **MCP server**. Strong reference for **3D globe / geo dashboard** and MCP exposure |
| ~76k | **OpenBB** (Open Data Platform for analysts, quants and AI agents) | AGPL-3.0 (verify) | Provider-agnostic data SDK. Use as an **optional Python provider** inside `ingest`; study its provider/fetcher abstraction (mirrors our adapter pattern). AGPL means we keep it as a separate service/dependency and don't vendor its code |
| ~26k | **ranaroussi/yfinance** | Apache-2.0 (Yahoo ToS applies to data) | Dev/research only (see doc 06) |
| ~24.5k | plotly/dash | MIT | Not used (we're React), but a good reference for financial dashboards |
| ~18.3k | **tradingview/lightweight-charts** | Apache-2.0 | **Core price chart library** (attribution required) |
| ~9.9k | **ghostfolio/ghostfolio** | AGPL-3.0 | Portfolio tracker. Reference for the transactions model, multi-currency P&L and data-provider fallbacks |
| ~6.3k | achannarasappa/ticker | GPL-3.0 | CLI quotes, a lesson in dense text layout |
| ~2.2k | mop-tracker/mop | MIT | Same |
| ~3k | **dgunning/edgartools** | MIT | **Use directly** for SEC filings, XBRL, 13F, Form 4, ADV |

## 3. Finance AI / agent frameworks

| ★ | Repo | Idea worth adopting |
|---|---|---|
| ~126k | **TauricResearch/TradingAgents** | Multi-agent "firm" (fundamental / sentiment / news / technical analysts → researcher debate → risk team). Inspiration for **Screen-to-Thesis** bull/bear debate graph |
| ~65k | **virattt/ai-hedge-fund** | Persona agents (value/growth investors) with structured signals. Possible "investor lens" mode in Ask KUBER (educational) |
| ~51k | **microsoft/qlib** | AI quant research platform: point-in-time data handling, factor library, backtesting. Reference for **M7 factor model** and feature store design |
| ~21.8k | **AI4Finance-Foundation/FinGPT** | Open financial LLM fine-tunes + sentiment datasets. Candidate datasets for **M1 sentiment** |
| ~14.4k | OpenByteInc/QuantDinger | Self-hosted agentic trading OS. Agent orchestration reference |
| ~13.4k | NoFxAiOS/nofx | AI trading terminal assistant UX |
| ~8.6k | **AI4Finance-Foundation/FinRobot** | Agent platform for equity research reports. Reference for **Earnings Digest** report structure |
| ~2k | virattt/ai-financial-agent | Clean TS financial agent with tool calling. Reference for tool schemas |
| ~45 | pradeepsiddappa/indian-trading-agent | **NSE/BSE adaptation** of TradingAgents. Reference for Indian data sources |
| ~37 | mphinance/momentum-mcp | "Give your AI agent a terminal" via MCP. Validates our MCP-server plan |

## 4. Gaps in the landscape (KUBER's positioning)
1. **Web-native and keyboard-command driven.** The big ones are desktop (Fincept) or CLI/TUI (ticker, mop). Few web apps implement a true `<TICKER> <FUNCTION> <GO>` grammar with linked panels.
2. **Cited AI.** Most AI terminals give un-cited LLM output. A deterministic **citation validator** is rare.
3. **Financial-institution intelligence.** No popular repo ingests GLEIF + FDIC + SEC ADV + Companies House into a searchable entity graph. That is KUBER's **"millions of companies"** differentiator.
4. **India + US in one place** with lakh/crore formatting.
5. **Polished design system.** Most projects are dark "hacker" UIs. KUBER ships a **light, editorial terminal theme** (see doc 11) plus 3D dashboards (doc 16).

## 5. Licence rules for reuse
- MIT / Apache-2.0 / BSD: may use as dependencies; keep NOTICE/attribution.
- AGPL / GPL: use only as a **separate, unmodified service or library dependency**; never copy code into KUBER's MIT codebase.
- No licence: look only, never copy.
