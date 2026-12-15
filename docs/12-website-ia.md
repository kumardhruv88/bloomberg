# 12 — Website & Information Architecture

Two surfaces on one domain:
- **Marketing site** (`/`): editorial, light with black nav, SSG/ISR, SEO.
- **Terminal app** (`/terminal`): authenticated (a guest demo mode with seeded workspace is allowed).

## 1. Sitemap
```
/                              Home
/products                      Products overview
  /products/terminal           The Terminal (functions, panels, keyboard)
  /products/ask                Ask KUBER (AI)       ← modelled on the reference AI product page
  /products/data               Data coverage (sources, markets, delays)
  /products/company-intel      Company Intelligence (millions of entities)
  /products/api                API & MCP
/solutions
  /solutions/students | /investors | /analysts | /developers
/markets                       Public live dashboards (no login): overview, India, US, crypto, macro, 3D globe
  /markets/[symbol]            SEO quote page (summary + CTA "Open in Terminal")
  /companies/[entity-slug]     SEO entity page (financial institutions, hierarchy)
/insights                      Blog/research hub with topics and filters
  /insights/[slug]
  /insights/topic/[topic]
/functions                     Function directory (catalog, searchable)
  /functions/[mnemonic]        Function docs ("Terminal Essentials" style)
/docs                          Developer docs (API, MCP, self-hosting)
/status                        Data source and system status
/about · /open-source · /legal/terms · /legal/privacy · /legal/disclaimer · /legal/data-attribution
/login · /signup
/terminal                      The app
```

## 2. Global chrome
- **Utility bar** (32px, ink): `KUBER & its products ▾ | Live demo | Open Terminal (amber) | Status | GitHub`.
- **Main nav** (72px, ink): wordmark · `Products ▾ Solutions ▾ Markets Insights Docs` · blue **Get Started**. Mega-menus are white with icon + title + one-line description columns.
- **Footer** (ink): 5 link columns, data-attribution line, disclaimer, theme toggle.

## 3. Page specs

### 3.1 Home `/`
1. **Hero** (slate layered bands, amber ticker-tape rules): H1 *"The terminal, opened up."* Sub: *"Markets, filings, macro, millions of companies and an AI analyst that cites every number. Free and open source."* CTAs: **Open the Terminal** (blue) · *Watch 2-min tour* (ghost). Right: **interactive 3D globe** of live index moves (doc 16, scene G1) with a static fallback image.
2. **Live ticker strip** (light): indices, FX, crypto.
3. **Stat strip:** `20k+ securities · 5M+ companies · 800k+ macro series · 35+ functions · $0`.
4. **Feature cards (4-up, dark cards on white, ticker-tape top rule):** Unrivalled free data · Cited answers · Linked workflows · Open & extensible.
5. **Product showcase:** tabbed screenshots / live embeds: Terminal, Ask KUBER, Company Intel, Dashboards.
6. **Amber topic band** with black chips: AI · Commodities · Data · Financial Services · Indices · Markets · Macro · Regulation · Risk · Sustainable Finance · Technology · Trading.
7. **Live market dashboard preview:** heatmap + movers (real data).
8. **Insights grid** (3 cards, image + blue uppercase type label).
9. **Open-source / tech stack** logo cloud + GitHub stars.
10. **CTA band** + footer.

### 3.2 Ask KUBER `/products/ask`
Hero *"Don't just search. Ask KUBER."* plus a tilted terminal mock showing a streaming answer with citation chips. Sticky sub-nav: `Overview · How it works · Agents · Trust & citations · Try it`. Feature cards: *Grounded in data · Cited sources · Agents that work overnight · Private by choice (local models)*. An interactive demo prompt box with 3 suggested questions (rate-limited guest mode).

### 3.3 Company Intelligence `/products/company-intel`
A search bar front and centre ("Search 5M+ companies, banks, funds…"), a 3D ownership-network preview (scene G4), coverage table by source, and sample entity cards (bank, asset manager, insurer).

### 3.4 Markets dashboards `/markets`
Public dashboards with no login, rendered with ISR (60s revalidate) and a client WebSocket for live tiles:
- **Overview:** KPI tiles, world indices table, sector heatmap, movers, FX matrix, commodity board, top news, today's ECO calendar.
- **India:** NIFTY/SENSEX, sector indices, FII/DII flows (if source available), top movers, MF NAV leaders.
- **Macro:** US yield curve (2D + 3D surface G2), inflation, unemployment, policy rates across countries (choropleth).
- **Crypto:** live prices, dominance, 24h heatmap.
- **3D Globe:** markets by country, open/closed sessions, day change.

### 3.5 Insights `/insights`
Modelled on the reference research hub: H1 "Explore all research and insights", **amber topic band**, left **filter sidebar** (Topic, Type: Article/Report/Video/Case Study/Q&A, Series: *Function Spotlight*, *Terminal Essentials*, *Market Dialogues*, *Macro Monthly*), right search + 2-column `InsightCard` grid. Content is MDX in the repo, and the AI agents can draft Market Notes that are reviewed before publishing.

### 3.6 Function directory `/functions`
A searchable table (mnemonic, name, category, phase) and per-function docs with keyboard examples, screenshots and "Try in Terminal" deep links (`/terminal?cmd=AAPL%20US%20FA`).

## 4. Terminal app layout (`/terminal`)
```
┌ AppBar (ink 36px): KUBER ▸ Workspace ▾ | [ Ctrl+K search… ] | NY 09:41 ● LDN 14:41 ○ MUM 20:11 ○ | ◆ Ask | ◉ ┐
├ TickerTape (24px) SPX 6,012 ▲0.4% · NDX … · NIFTY … · USDINR … · BTC …                                     ┤
├───────────────────────────────┬──────────────────────────────┬──────────────────┤
│ Panel 1 ● AAPL US  DES      ⋯ │ Panel 2 ● AAPL US  GP      ⋯ │                  │
│ (white, dense)                │ (chart)                      │  Ask KUBER       │
├───────────────────────────────┼──────────────────────────────┤  drawer          │
│ Panel 3 ● TOP               ⋯ │ Panel 4 ● W  Watchlist     ⋯ │  (toggle Ctrl+/) │
├───────────────────────────────┴──────────────────────────────┴──────────────────┤
└ StatusBar: data status · delays · shortcuts hint · version                                                   ┘
```
Left rail (collapsible, 48px): Home dashboard, Launchpad, Watchlists, Portfolio, Screener, Alerts, Notes, Settings.

## 5. SEO & content
- Programmatic pages for `/markets/[symbol]` and `/companies/[slug]` (top 20k securities, top 200k entities) with structured data (`FinancialProduct`, `Organization`).
- Sitemaps are split by type. Canonical URLs. OG images are generated per symbol (Next OG).
- Every page carries the disclaimer and data attribution.
