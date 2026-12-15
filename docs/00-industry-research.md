# 00 — Industry Research: How a Professional Financial Terminal Works

> Purpose: understand the reference product category (Bloomberg Terminal is the market leader) well enough to decide what KUBER replicates, simplifies, or skips. This document is research, not a spec.

---

## 1. The reference product at a glance

| Attribute | Bloomberg Terminal (reference) |
|---|---|
| Launched | 1982 (as "Market Master") |
| Users | ~325,000+ subscriptions worldwide |
| Price | ≈ US$25–32k per seat per year, 2-year contracts |
| Delivery | Desktop app ("Bloomberg Terminal" / "Bloomberg Anywhere"), web and mobile companions |
| Core value | Breadth and trust of data, speed, a single command interface, Instant Bloomberg (IB) chat network, analytics, execution |
| AI layer | **ASKB**: AI built on Bloomberg data. It produces structured notes and answers with attribution to sources and persists across desktop and mobile. Earlier: BloombergGPT (2023, 50B-param finance LLM) |

### What the user is actually paying for
1. **Data:** prices across ~35M instruments, fundamentals, estimates, ownership, supply chain, ESG, credit, FX, commodities, and macro.
2. **News:** Bloomberg News (2,700+ journalists) plus thousands of third-party sources, delivered in milliseconds.
3. **Analytics:** pricing models (bonds, options, swaps), portfolio risk (PORT), backtesting, BQL/BQuant.
4. **Network:** IB chat connects most of the sell side and buy side.
5. **Workflow:** launchpads, alerts, Excel add-in (BDP/BDH/BDS), APIs (BLPAPI).
6. **Support:** 24/7 live help desk ("help help" key).

KUBER can replicate #3 and #5 well, #1 and #2 partially (free and delayed data), #6 through the AI assistant, and cannot replicate #4 (the network effect). We don't attempt #4.

---

## 2. Interaction model: how the terminal "functions"

### 2.1 The command line and mnemonics
Everything is driven by a command line at the top of each panel. The grammar is:

```
<SECURITY> <YELLOW KEY> <FUNCTION> <GO>
e.g.  AAPL US Equity DES <GO>     → company description
      AAPL US Equity GP <GO>      → price graph
      USGG10YR Index GP <GO>      → US 10Y yield chart
      WEI <GO>                    → world equity indices (no security needed)
```

- **Yellow (market-sector) keys:** `Govt`, `Corp`, `Mtge`, `M-Mkt`, `Muni`, `Pfd`, `Equity`, `Comdty`, `Index`, `Curncy`. They set the asset-class context.
- **Function mnemonics:** 2–6 letter codes (`DES`, `GP`, `FA`, `CN`, `EE`, `HP`, `OMON`, `WEI`, `ECO`, `TOP`, `EQS`, `PORT`, `RV`, `GIP`, `BI`, `MOST`, `DVD`, `HDS`, `SPLC`, `WIRP`, `FXIP`, `CRVF` …). Around 30,000 functions exist.
- **Autocomplete:** typing a natural word ("apple earnings") suggests matching securities and functions.
- **`<GO>` = Enter**, `<MENU>` = back, `<HELP>` once opens docs, twice opens a live human.
- **Loading a security** into a panel sets the context for subsequent functions.

### 2.2 Panels / windows
- Standard setup: **4 panels** (originally 4 physical monitors' worth). Each panel is an independent terminal with its own command line and history.
- **Launchpad:** a user-built canvas of small "monitors" (watchlists, news tickers, charts, ECO calendars) arranged in a grid, saved as a page.
- Panels can be **linked by security** (a colour group), so changing the ticker in one updates the others.

### 2.3 Keyboard-first
A dedicated keyboard with coloured keys: yellow = market sectors, green = actions (`GO`, `MENU`, `PRINT`), red = `CANCEL` / `CONN DFLT`. Mouse is optional. **Speed of recall** is the core UX promise.

### 2.4 Visual language (terminal itself)
- Black background, **amber/orange text** for data, white for labels, yellow for input fields, blue for links/highlights, green and red for up and down moves.
- Dense, monospace-ish tables, numbered menu items (type `12 <GO>` to open item 12).
- Very little whitespace. **Information density is the feature.**
- Newer "Bloomberg Terminal" UI refresh: softer dark greys, tabs, still amber accents.

---

## 3. Function families (what users actually use)

| Family | Representative functions | Purpose |
|---|---|---|
| Security overview | `DES`, `CF` (filings), `MGMT`, `RELS`, `HDS` (holders) | Who is this company |
| Pricing & charts | `GP`, `GIP` (intraday), `HP` (historical table), `G` (custom charts), `QR` (quote recap) | Price action |
| Fundamentals | `FA` (financial analysis), `EE` (earnings estimates), `ERN`, `DVD`, `SPLC` (supply chain) | Financial statements |
| Comparison | `RV` (relative value), `COMP` (comparative returns) | Peers |
| Screening | `EQS` (equity screen), `SRCH` (bonds) | Find ideas |
| Market monitors | `WEI`, `WB` (world bonds), `WCRS` (currencies), `GLCO` (commodities), `MOST` (most active), `IMAP` (heatmap) | Market overview |
| Macro | `ECO` (econ calendar), `ECST` (country stats), `WIRP` (rate probabilities), `FED` | Economy |
| Fixed income | `YAS` (yield analysis), `GC` / `CRVF` (curves), `SRCH` | Bonds |
| FX | `FXIP`, `FXFC` (forecasts), `OVML` (options) | Currencies |
| Derivatives | `OMON` (option monitor), `OV` (option valuation), `SKEW`, `HVG` | Options |
| News & research | `TOP`, `N`, `CN` (company news), `NI` (news by topic), `BI` (Bloomberg Intelligence), `READ` | Information |
| Portfolio & risk | `PORT`, `PRTU`, `MARS`, `BBU` | Portfolio analytics |
| Alerts | `ALRT` | Notifications |
| Messaging | `MSG`, `IB` | Chat |
| Programmatic | `BQL`, `BQNT` (BQuant notebooks), Excel `BDH()`, BLPAPI | Data access in code |
| AI | `ASKB` / document search and summarisation | Natural-language analysis |

---

## 4. The public website (professional.bloomberg.com) — reference pattern

Observed from the attached screenshots (ASKB product page):

**Structure**
1. **Utility bar** (thin, black): "The Company & Its Products ▾ | Demo Request | Anywhere Remote Login (amber) | Customer Support".
2. **Primary nav** (black, ~80px): wordmark left; `Products` (active, with blue underline), `Solutions`, `Institutions`, `Insights`, `Support`; solid **blue "Get Started" CTA** at right.
3. **Hero** (dark charcoal-navy with layered horizontal bands): big bold headline ("Don't just ask, ASKB"), two-line subhead, blue CTA. Decorated with **amber dotted lines plus a solid amber bar**. The visual on the right is a tilted product screenshot on a dark device frame.
4. **Sticky in-page sub-nav** (white): `Overview | Built on Bloomberg | Benefits | Request a Demo`, with active underline.
5. **Feature card row** (4 cards on white): dark charcoal cards (#1E1F26-ish), a **top border made of an amber solid segment followed by amber dots**, an amber line icon, a bold white title, and 4–5 lines of body copy.
6. Then a dark section, a benefits section, a demo-request form, and a footer.

**Design DNA to borrow (patterns, not assets)**
- Alternating **dark (#000 / charcoal-navy)** and **white** sections.
- **Amber/orange is the brand accent** (icons, rules, highlights). **Blue is reserved for primary actions.**
- Geometric "data-stream" decoration: dotted plus solid lines that evoke a ticker tape.
- Large, tight-tracking geometric sans headlines; generous body line-height.
- Cards with a top accent rule, an icon, a title and copy, in a 4-up grid.

What we will **not** borrow: logos, wordmarks, the "Bloomberg" name, product names (ASKB, BQL, etc.), screenshots, or proprietary fonts. KUBER gets its own identity built on a similar dark + amber + blue logic (see `11-design-system.md`).

---

## 5. Technology behind professional terminals (public knowledge)

- **Data ingestion:** direct exchange feeds and consolidated tapes, normalised into an internal symbology (the FIGI is Bloomberg's open identifier and is free to use via OpenFIGI).
- **Distribution:** proprietary low-latency network, with B-PIPE for enterprise.
- **Client:** historically a Windows desktop app. Panels are rendered by a Chromium-based runtime with JavaScript apps (Bloomberg built much of the modern terminal UI in JS/TypeScript).
- **Query language:** BQL is a server-side, vectorised query language over normalised datasets.
- **AI:** BloombergGPT (domain-pretrained). More recently the products use RAG over news, filings and transcripts with source attribution, plus agentic task completion (ASKB-style "produce a structured note by 6am").

**Lesson for KUBER:** the real moat is **normalised data plus a uniform function grammar plus attribution**. Free tools can deliver the grammar and attribution. Data normalisation is our main engineering effort.

---

## 6. Competitive / open landscape

| Product | Model | What to learn |
|---|---|---|
| Refinitiv/LSEG Workspace, FactSet, S&P Capital IQ | Paid pro terminals | Same category, more web-native UI |
| Koyfin | Freemium web | Clean dashboards, best-in-class free macro charts |
| TradingView | Freemium | Charting UX, community; its open-source **Lightweight Charts** library is usable by us |
| OpenBB (Platform + Workspace) | Open-source data layer + AI | Provider-agnostic data SDK. We can study or use the open-source `openbb` Python package |
| Fey, Finchat/Fiscal.ai, Perplexity Finance | AI-first research | Natural-language Q&A with citations is now table stakes |
| Godel Terminal, other indie "Bloomberg-alternatives" | Keyboard-driven web terminals | Proof that a command-line web terminal is viable |

**Differentiation for KUBER:** fully free and open-source, keyboard-first with real mnemonics, **agentic AI that cites every number**, and multi-market coverage including India (NSE/BSE) alongside the US.

---

## 7. Feasibility matrix: what we can build for free

| Capability | Feasible free? | Notes |
|---|---|---|
| Delayed/EOD equity prices (US, India, global) | ✅ | Multiple free APIs |
| Real-time US equities | ⚠️ partial | Finnhub/Alpaca free websockets (IEX feed only) |
| Real-time crypto | ✅ | Exchange public websockets |
| Fundamentals (US) | ✅ | SEC EDGAR XBRL "companyfacts" is free and authoritative |
| Fundamentals (non-US) | ⚠️ | Limited free tiers |
| Macro | ✅ | FRED, World Bank, IMF, OECD, ECB, RBI |
| News | ✅ | RSS, GDELT, free news APIs (headlines and links only) |
| Options chains | ⚠️ | Delayed/limited free; compute greeks ourselves |
| Bonds / yield curves | ✅ govt, ❌ corporate | Treasury and FRED curves are free; corporate bond data is not |
| Chat network | ❌ out of scope | Network effect |
| Execution / trading | ❌ out of scope v1 | Paper trading only (optional Alpaca paper API) |
| AI analyst with citations | ✅ | Free LLM tiers + local models + RAG |

---

## 8. Key takeaways that drive our requirements
1. **Command line plus mnemonics is the identity.** Build that first and make every feature reachable from it.
2. **Multi-panel, linked workspace** is the second pillar.
3. **Density with legibility:** dark theme, amber data, monospace numbers.
4. **Every AI answer must cite sources.** This is how pro terminals build trust in AI.
5. **Data normalisation layer** (one security master, one symbology) matters more than any single feature.
6. Be honest about **data delays and licensing** in the UI.
