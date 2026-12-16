# 18 — Website: user analysis and feature plan

The terminal is the power tool. The website (`/`, `/countries`, `/news`, `/markets`) is the
**financial encyclopedia**: a place where anyone can understand a country's economy and markets,
and decide where to invest, study, work or move, using live and official data.

## 1. Walking through it as a user

| Who                                | What they come for                                                                                          | What frustrates them today                                                                    |
| ---------------------------------- | ----------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| **Retail investor (India)**        | "Is now a good time to put money abroad? Which markets are cheap, which are growing?" Gold and silver in ₹. | Data scattered over 10 sites, US-centric, paywalled; no simple country comparison.            |
| **Global / NRI investor**          | Compare countries on growth, inflation, debt, currency and governance; see each country's stock market.     | Macro data lives in World Bank spreadsheets; market data in brokers; news somewhere else.     |
| **Someone planning to move**       | Income levels (PPP), jobs, safety and rule of law, life expectancy, internet, cost pressure (inflation).    | "Best countries" lists are opinion pieces with no numbers behind them.                        |
| **Student / analyst / journalist** | A reliable country profile with history (20+ years), sources, and the latest economic news.                 | Has to stitch Wikipedia + World Bank + news; charts aren't downloadable or cited.             |
| **Crypto and commodity watcher**   | Live BTC/ETH, market dominance, gold/silver price and ratio, currencies.                                    | Crypto sites ignore macro; macro sites ignore crypto.                                         |

What every one of them said, in effect: **"Give me one honest page per country, with live numbers,
history, news and a clear verdict that shows its working — and let me compare."**

## 2. Features this implies

**Home `/`**
- A live market pulse: country stock markets (via country ETFs), currencies, gold, silver, BTC, ETH.
- A search across countries, companies and coins.
- A world map of economic conditions, coloured by any indicator (growth, inflation, debt…).
- "Where the money is moving": best and worst country markets today and this year.
- Top economic and business headlines, filterable.
- Entry points to Countries, Invest, Move, Compare, Markets, News and the Terminal.

**Country encyclopedia `/countries`**
- All 217 economies, with search and filters (region, income level), sortable by any indicator, as a grid or a table.
- A map view.

**Country profile `/countries/[code]`**
- Identity: flag, capital, region, income group, currency, and a Wikipedia introduction (cited).
- **Live now:**
  - the country's stock market (ETF proxy): price, day move, 1-year chart;
  - its currency against USD and INR;
  - its latest monthly macro data where FRED has it: 10-year yield, CPI inflation, unemployment.
- **Economy at a glance:** GDP, growth, GDP per head (PPP), inflation, unemployment and debt, each with a trend sparkline and a world rank.
- **Investment verdict:** a 0–100 score with pillars (growth, stability, governance, market depth, external balance), auto-generated strengths and risks, and "not investment advice".
- **Living and moving:** income (PPP), jobs, life expectancy, rule of law, internet, net migration.
- **Trade:** exports vs imports over time, trade openness, high-tech exports, current account.
- **Markets:** market cap, listed companies, FDI, reserves, plus a link to the terminal.
- **News:** the latest headlines about the country, with category filters.
- Long history charts for every indicator, by category.

**Compare `/countries/compare`**: 2–4 countries side by side, with overlaid charts.

**Rankings**
- `/invest`: where to invest. A ranked list where the user sets the weights.
- `/move`: where to live and work. A ranked list where the user sets the weights.

**News `/news`**: filters for country, topic (business, technology, politics, science, world, environment, health) and search, plus market news (general, forex, crypto, M&A).

**Markets `/markets`**
- Country markets heatmap.
- Crypto: top 100 by market cap, with global stats.
- Gold and silver: USD and ₹, plus the gold-to-silver ratio.
- Currencies.
- US Treasury curve.

**Everywhere**
- Source and as-of on every number.
- A "not investment advice" line.
- Elegant editorial typography: a serif for display, Inter for reading, tabular numerals for data.

## 3. Data map (all free)

| Need                            | Source                                                   |
| ------------------------------- | -------------------------------------------------------- |
| 37 indicators × 217 countries   | World Bank WDI + WGI (already ingested)                   |
| Country market, live-ish        | iShares/other country ETFs, daily bars from Twelve Data  |
| Latest monthly macro (OECD+)    | FRED international series                                |
| Currencies                      | open.er-api.com (keyless) and ECB                        |
| Country introduction            | Wikipedia REST summary                                   |
| Country and topic news          | NewsData.io                                              |
| Market news                     | Finnhub                                                  |
| Crypto, gold, silver            | CoinGecko, Binance, Twelve Data XAU/XAG                  |
