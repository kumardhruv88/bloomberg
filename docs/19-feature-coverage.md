# 19 — Feature coverage: professional terminals vs KUBER

What a professional market terminal (the Bloomberg Terminal is the reference) offers, area by area, and where
KUBER stands. KUBER is an independent open-source project, inspired by these workflows. It is not affiliated
with Bloomberg and uses no Bloomberg data or branding.

Legend: **Live** = built and backed by real data · **Next** = planned and the data source is ready · **Later** = needs a
data source or more work · **Out** = not feasible with free data.

## Terminal functions

| Area                   | What professionals use it for                     | KUBER function(s)                     | Status                                                                 |
| ---------------------- | ------------------------------------------------- | ------------------------------------- | ---------------------------------------------------------------------- |
| Security description   | Business profile, key stats, identifiers          | `DES`                                 | **Live** (SEC profile + financials for US, NSE master for India)       |
| Quotes                 | Last price, change, ranges                        | `Q`, ticker tape                      | **Live** (end-of-day; India, US ETFs/large caps, FX, crypto, rates)    |
| Price charts           | Candles, indicators, overlays                     | `GP`, `HP`                            | **Live** (daily) · `GIP` intraday **Later**                            |
| Financial analysis     | Income, balance, cash flow, ratios                | `FA`                                  | **Live** (SEC XBRL, US filers)                                         |
| Filings                | 10-K, 10-Q, 8-K, proxies                          | `CF`                                  | **Live** (EDGAR)                                                       |
| Company news           | Headlines per company                             | `CN`                                  | **Live** (Finnhub company news, news-flow chart)                                        |
| Earnings               | History, calendar, surprises                      | `ERN`                                 | **Live** (Finnhub: history, surprises, next date, market calendar)                                            |
| Holders and insiders   | 13F holders, Form 4 insiders                      | `HDS`                                 | **Live** insiders (Finnhub Form 4) · 13F holders **Later**                                      |
| Peers / relative value | Comparable companies table                        | `RV`                                  | **Live** (Finnhub peers + metrics, sortable)                                |
| Analyst view           | Recommendations, targets                          | in `DES`                              | **Next** (Finnhub recommendations)                                     |
| Dividends and splits   | Corporate actions history                         | `DVD`                                 | **Later**                                                              |
| Management             | Executives and board                              | `MGMT`                                | **Later** (LLM over proxy filings)                                     |
| Supply chain           | Suppliers and customers                           | `SPLC`                                | **Later** (LLM over 10-K)                                              |
| Transcripts            | Earnings call Q&A                                 | `TRAN`                                | **Out** (no free licensed source)                                      |
| Compare returns        | Relative performance                              | `COMP`                                | **Live**                                                               |
| Technicals             | RSI, MACD, Bollinger, ATR, signals                | `TECH`                                | **Live**                                                               |
| Volatility             | Realised vs implied                               | `VOLA`                                | **Later** (realised only)                                              |
| World indices          | Global index board                                | `WEI`                                 | **Live** (India indices + country ETF proxies)                         |
| Movers                 | Most active, gainers, losers                      | `MOST`                                | **Live** (India; US with the Twelve Data set)                          |
| Heatmap                | Market treemap                                    | `IMAP`                                | **Live** (India)                                                       |
| Sectors                | Sector performance                                | `SECT`                                | **Live** (India)                                                       |
| Screener               | Filter equities on metrics                        | `EQS`                                 | **Live** (India)                                                       |
| Currencies             | Cross-rate matrix                                 | `WCRS`                                | **Live** (ECB) + website FX table                                      |
| Commodities            | Metals, energy, agriculture                       | `GLCO`                                | **Live** (gold, silver) · energy **Later**                             |
| Crypto                 | Prices, dominance, history                        | `CRYP`                                | **Live** (CoinGecko, Binance)                                          |
| Rates                  | Yield curve, spreads                              | `YC`                                  | **Live** (US Treasury, 11 tenors)                                      |
| Central banks          | Policy rates                                      | `CBNK`                                | **Next** (FRED)                                                        |
| Economic data          | Any macro series                                  | `FRED`, `ECST`                        | `ECST` **Live** (World Bank, 217 countries) · `FRED` **Next**          |
| Economic calendar      | Upcoming releases                                 | `ECO`                                 | **Next** (FRED release dates)                                          |
| News                   | Top stories, search, topics                       | `TOP`, `N`, `NI`                      | **Live** (NewsData, Finnhub; topic, country and keyword filters)     |
| Correlation            | Cross-asset correlation                           | `CORR`                                | **Live**                                                               |
| Portfolio              | Holdings, P&L, risk, optimiser                    | `PORT`, `PRTU`, `RISK`, `OPT`         | **Later**                                                              |
| Backtesting            | Test a rule or screen                             | `BT`                                  | **Later**                                                              |
| Options                | Chains, valuation, smile                          | `OMON`, `OV`, `SKEW`                  | `OV` calculator **Later** · chains **Out** (no free chain data)        |
| Fixed income           | Bond search, pricing                              | —                                     | **Out** (no free bond data)                                            |
| AI assistant           | Ask questions over the data, with citations       | `ASK`, `SUMM`, `NOTE`, `AGNT`         | **Next** (Groq, with Gemini fallback)                                  |
| Alerts                 | Price and news alerts                             | `ALRT`                                | **Later**                                                              |
| Launchpad / workspaces | Saved layouts, multi-panel                        | panels, `LP`                          | Panels **Live** · `LP` **Later**                                       |
| Messaging / chat       | Instant messaging between users                   | —                                     | **Out** of scope                                                       |
| Data status            | Sources, delays, health                           | `STAT`                                | **Live**                                                               |
| Help and settings      | Docs, preferences                                 | `HELP`, `SET`                         | **Live**                                                               |

## Website (encyclopedia) — beyond a terminal

| Feature                           | Route                         | Status                         |
| --------------------------------- | ----------------------------- | ------------------------------ |
| Country encyclopedia (217)        | `/countries`, `/countries/[code]` | In build                   |
| Where to invest (weighted ranking)| `/invest`                     | In build                       |
| Where to live and work            | `/move`                       | In build                       |
| Compare countries                 | `/countries/compare`          | In build                       |
| Markets: country ETFs, crypto, metals, FX | `/markets`            | In build                       |
| News by country and topic         | `/news`                       | In build                       |
| Homepage with world map and pulse | `/`                           | In build                       |
