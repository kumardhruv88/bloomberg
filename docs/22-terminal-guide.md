# 22 — Using the KUBER terminal

This guide is for anyone who opens the KUBER terminal for the first time. It covers how to start it, how
to type commands, and what each command does. For the plans behind each command, see
[03-function-catalog.md](03-function-catalog.md). For what is still missing, see
[23-terminal-audit.md](23-terminal-audit.md).

KUBER is research software, not investment advice. Prices are end-of-day unless a view says otherwise.

## 1. Start it

You need two processes: the API on port 8000 and the web app on port 8732. The full setup is in the
[README](../README.md).

```bash
# terminal 1: the API (from the repo root, with the Python venv active)
uvicorn kuber_api.main:app --reload --port 8000

# terminal 2: the web app
npm run dev -w @kuber/web
```

Open **http://localhost:8732/terminal**.

The first time you run it, load data: run `python -m kuber_ingest master`, then
`python -m kuber_ingest prices --days 365`. The README lists the other jobs for countries, IMF data and
housing.

**No API? It still works.** If the API is not reachable, the status bar at the bottom shows
**SAMPLE DATA**. The terminal then runs on a built-in set of 33 securities: AAPL, MSFT, NVDA, AMZN, GOOGL, META,
TSLA, JPM, GS, V, BRK.B, RELIANCE, TCS, HDFCBANK, INFY, ICICIBANK, SBIN, BAJFINANCE, the indices SPX, NDX,
INDU, NIFTY, SENSEX, UKX, DAX, NKY and HSI, the currencies EURUSD, USDINR, USDJPY and GBPUSD, the coins
BTCUSD and ETHUSD, and US10Y. Some views (country statistics, news, filings) need the API and say so when
it is offline.

## 2. The screen

```
┌ KUBER▲  Workspace  [Search securities & functions… Ctrl K]   clocks   ▢ ▥ ▦   theme   Ask KUBER ┐
├ ticker tape ─────────────────────────────────────────────────────────────────────────────────────┤
│ ● 1 [ command line ......... ] DES ← │ ● 2 [ command line ......... ] GP  ← │
│                                      │                                      │
│        panel 1 view                  │        panel 2 view                  │
├──────────────────────────────────────┼──────────────────────────────────────┤
│ ● 3 [ command line ......... ] TOP ← │ ● 4 [ command line ......... ] W   ← │
│        panel 3 view                  │        panel 4 view                  │
└ LIVE · EOD   KUBER API v…          Ctrl+K command · Ctrl+Enter other panel · …   Not investment advice ┘
```

- **Panels.** There are up to four. Each one has its own command line, its own back history, and a
  coloured link dot.
- **Layout.** Use the three buttons at the top right for one, two or four panels, or press
  Alt+Shift+1/2/4.
- **Status bar.** Shows whether you are on live data (**LIVE · EOD**), on **SAMPLE DATA**, or still
  **CONNECTING**.
- **Your setup is saved.** Your layout, each panel's view and your theme are kept in this browser. To
  start fresh, open **SET** and choose **Reset panels to default**.

## 3. Typing commands

Click a panel's command line, or press **Ctrl+K** (or **/**) to jump to the focused panel's command line.
Then type a command and press **Enter**. The command line is not case sensitive.

```
[SECURITY] [CLASS] [FUNCTION] [key=value ...]
```

| You type                  | What happens                                                                        |
| ------------------------- | ----------------------------------------------------------------------------------- |
| `AAPL US`                 | Loads Apple and shows its default view (DES for stocks and ETFs, GP for the rest)   |
| `TCS IN GP`               | Price chart of TCS on NSE                                                           |
| `GP`                      | Runs GP on the security this panel already has loaded                               |
| `RELIANCE IN FA period=quarterly` | Function with arguments                                                     |
| `BTCUSD CRYPTO GP`        | Optional asset class before the function, when a ticker is ambiguous                |
| `WEI`                     | A global function: it needs no security                                             |
| `FA?` or `HELP FA`        | Help for one function                                                               |
| `HELP`                    | Every function, grouped, with the ones not built yet marked **Planned**             |
| `3`                       | Picks item 3 of the current view's numbered menu (DES and FA have menus)            |
| `apple`                   | Free text: Enter takes the best search match                                        |

**Markets.** `US` (NYSE/Nasdaq), `IN` (NSE), `IB` (BSE). The parser also accepts `LN`, `JP`, `HK` and `GR`
for later data. Currencies and crypto need no market: `EURUSD`, `BTCUSD`.

**Asset classes.** `EQUITY`, `INDEX`, `FX`, `CRYPTO`, `GOVT`, `ETF` and `CMDTY`.

**Suggestions.** As you type, a list offers securities and functions.

- After a security and a space (`AAPL US `), it lists the functions for that security.
- ↑/↓ moves through the list, **Tab** completes the highlighted item, and **Enter** runs it.

**Errors.** Mistakes show in a red strip under the panel header, for example `Unknown market "XX"` or
`FA needs a security, e.g. "AAPL US FA"`. The panel keeps its current view.

## 4. Keys

| Key                     | Action                                                                       |
| ----------------------- | ---------------------------------------------------------------------------- |
| Ctrl+K (⌘K), `/`        | Focus the command line of the focused panel                                  |
| Enter                   | Run the command in this panel                                                |
| Ctrl+Enter (⌘Enter)     | Run it in another panel (the linked one first) and keep this one as it is    |
| Tab                     | Complete the highlighted suggestion                                          |
| Esc                     | Clear the command line; if it is already empty, go back                      |
| Backspace on empty line | Go back                                                                      |
| Alt+1 … Alt+4           | Focus panel 1–4                                                              |
| Alt+Shift+1 / 2 / 4     | One, two or four panels                                                      |

Alt is used for panels because browsers keep Ctrl+1–9 for switching tabs.

## 5. Linking panels

The dot at the left of each panel header is its **link colour**. Click it to cycle through amber, blue,
green, violet and off.

When you load a new security in one panel, every panel with the same colour that shows a
security-based function (DES, GP, FA…) switches to that security. Panels showing global views such as
TOP or WEI stay as they are.

By default, panels 1 and 2 are linked in amber. Type `NVDA US` in panel 1 and panel 2's chart follows.
Clicking a row in a monitor (W, WEI, MOST, EQS…) opens that security in the linked panel. If no panel
shares the colour, it opens in the next visible one.

## 6. Data modes

Open **SET** to choose:

- **Auto** (default): uses the API when it answers within 2.5 s; otherwise uses sample data.
- **Live API**: always uses the API, and shows errors if it is down.
- **Sample**: always uses the built-in sample set.

Use **STAT** to see what the API holds: securities by class, price coverage per source, and recent
ingest runs.

## 7. Function reference

Every function below works today. An example you can paste is in the right-hand column.

### Company (needs a security)

| Code  | What it shows                                                          | Example                               |
| ----- | ---------------------------------------------------------------------- | ------------------------------------- |
| `DES` | Profile, identifiers, key stats. Menu 1–9 opens GP, HP, Q, FA, CF, CN, ERN, RV and HDS | `AAPL US DES`, then `4` |
| `Q`   | Quote detail: last, change, day and 52-week ranges                     | `INFY IN Q`                           |
| `FA`  | Income statement, balance sheet, cash flow and ratios (SEC filers). Menu 1–4 picks the statement | `MSFT US FA statement=balance period=quarterly` |
| `CF`  | Company filings from EDGAR, with a filter box                          | `AAPL US CF`                          |
| `CN`  | Company news and a news-flow chart                                     | `NVDA US CN`                          |
| `ERN` | Earnings history, surprises and next date; `view=cal` opens the market calendar (`from=YYYY-MM-DD`, `universe=large\|all\|covered`) | `AAPL US ERN view=cal` |
| `HDS` | Insider transactions (Form 4)                                          | `TSLA US HDS`                         |
| `RV`  | Peer comparison table, sortable                                        | `JPM US RV`                           |
| `MGMT` | Executive officers, board and 10% owners from their own SEC Forms 3, 4 and 5 | `AAPL US MGMT`                |
| `DVD` | Dividends per share by fiscal year and quarter, yield, payout, growth and streaks (SEC filers); `period=quarterly` | `KO US DVD` |
| `ANR` | Analyst buy/hold/sell counts by month and the consensus (US listings)   | `MSFT US ANR`                         |
| `IPO` | US IPO calendar: expected, priced, filed, withdrawn; `spac=0` hides SPACs. Needs no security | `IPO spac=0` |

### Price and charts (needs a security)

| Code   | What it shows                                                                 | Example                      |
| ------ | ----------------------------------------------------------------------------- | ---------------------------- |
| `GP`   | Candle or line chart with moving averages; `period=1M\|3M\|6M\|YTD\|1Y\|2Y\|MAX` | `TCS IN GP period=2Y`        |
| `HP`   | Daily price table                                                             | `BTCUSD HP`                  |
| `COMP` | Compare returns of up to five securities; `with=` adds them                   | `AAPL US COMP with=MSFT,NVDA` |
| `TECH` | Technical summary: RSI, MACD, Bollinger bands, ATR, signals                   | `RELIANCE IN TECH`           |
| `GIP`  | Intraday candles in the market's time zone; `interval=1min\|5min\|15min\|1h`, `days=5`. Crypto, US stocks and ETFs, currency pairs | `BTCUSD GIP interval=1min` |
| `VOLA` | Realised volatility from 2 weeks to a year against its three-year cone        | `NVDA US VOLA`               |

### Markets and monitors (global)

| Code   | What it shows                                        | Example |
| ------ | ---------------------------------------------------- | ------- |
| `W`    | Your watchlists: tabs, add, remove, reorder. `list=`, `add=`, `remove=` take comma lists | `W add=TCS_IN,BTCUSD` |
| `WEI`  | World equity indices and country proxies             | `WEI`   |
| `MOST` | Most active, gainers and losers                      | `MOST`  |
| `IMAP` | Market heatmap (India)                               | `IMAP`  |
| `SECT` | Sector performance (India)                           | `SECT`  |
| `EQS`  | Equity screener (India)                              | `EQS`   |
| `WCRS` | Currency cross-rate matrix                           | `WCRS`  |
| `GLCO` | Commodities (gold and silver)                        | `GLCO`  |
| `CRYP` | Crypto monitor, dominance and history                | `CRYP`  |

### Macro and rates (global)

| Code   | What it shows                                                                       | Example            |
| ------ | ----------------------------------------------------------------------------------- | ------------------ |
| `ECST` | Economic statistics for 217 countries; `country=` takes a three-letter code        | `ECST country=IND` |
| `YC`   | US Treasury yield curve, 11 tenors                                                  | `YC`               |
| `ECO`  | US economic release calendar by week, with the headline figure; `from=YYYY-MM-DD`, `all=1` adds minor releases | `ECO all=1` |
| `FRED` | Any FRED series charted: `id=`, `units=lin\|chg\|pch\|pc1`, or search with `q=`   | `FRED id=CPIAUCSL units=pc1` |
| `CBNK` | Policy rates by country, last move, real rate; `sort=rate\|real\|name\|recent`    | `CBNK sort=recent` |
| `SPRD` | Rate spreads: 2s10s, 3m10y, India–US 10-year, mortgage, credit, breakeven          | `SPRD`             |
| `FEAR` | Risk gauges (VIX, high-yield spread, Fed stress indices, dollar) and a stress level | `FEAR`             |

### News (global)

| Code  | What it shows                                                                                                     | Example                   |
| ----- | ----------------------------------------------------------------------------------------------------------------- | ------------------------- |
| `TOP` | Top stories; `topic=markets\|business\|world\|politics\|tech\|mna\|fx\|crypto`, `country=`                         | `TOP topic=tech`          |
| `N`   | Search all news; `q=` (use `_` or `+` for spaces) and `topic=`                                                    | `N q=rate_cut`            |
| `NI`  | News by topic or industry, e.g. `topic=banks\|semis\|ai\|energy\|pharma\|autos`                                   | `NI topic=semis`          |

### Portfolio (global)

Holdings are kept in this browser. Cost is per unit, in the security's own currency.

| Code   | What it shows                                                                          | Example                         |
| ------ | -------------------------------------------------------------------------------------- | ------------------------------- |
| `PRTU` | Edit holdings, import or download CSV, choose INR or USD. `qty=` and `cost=` add a position | `TCS IN PRTU qty=10 cost=3450` |
| `PORT` | Value, day and unrealised P&L, weights, splits by asset class and currency, a year of today's mix vs NIFTY or SPX | `PORT` |
| `RISK` | One-day VaR 95/99, expected shortfall, volatility, drawdown, beta, who adds the risk, stress tests | `RISK` |

### Ask KUBER and agents (global)

These answer through Groq or Gemini on KUBER's own data, with numbered sources. They need a key in `.env`.

| Code   | What it does                                                                         | Example                          |
| ------ | ------------------------------------------------------------------------------------ | -------------------------------- |
| `ASK`  | Ask a question; `q=` asks straight away (use `_` for spaces)                         | `ASK q=compare_India_and_Vietnam` |
| `SUMM` | Summarise what the other panel shows                                                 | `SUMM`                           |
| `AGNT` | Standing questions run on a schedule while the terminal is open: morning note, watchlist digest, portfolio check, macro wrap, or your own | `AGNT` |
| `NOTE` | The inbox of agent answers, with unread markers and sources                          | `NOTE`                           |

### Analytics and utility

| Code   | What it shows                                          | Example |
| ------ | ------------------------------------------------------ | ------- |
| `CORR` | Correlation matrix across asset sets and windows       | `CORR`  |
| `STAT` | Data sources, coverage and ingest runs                 | `STAT`  |
| `ALRT` | Price and daily-move alerts; `above=`, `below=`, `move=` (percent) | `TCS IN ALRT above=4000` |
| `LP`   | Layouts: five ready-made, plus your own; `save=` and `load=` | `LP load=morning` |
| `HELP` | Function list and per-function help                    | `HELP`  |
| `SET`  | Theme, text size, data mode, reset workspace           | `SET`   |

### Not built

`OMON` (option chains) is in the catalog but has no free data source, so it shows a short note instead.
Everything else in `HELP` runs. What could come next is in [23-terminal-audit.md](23-terminal-audit.md).

## 8. Three short workflows

**Look at a company in one minute (four-panel layout, panels 1–2 linked).**

1. Panel 1: `NVDA US`. DES opens, and panel 2's chart follows.
2. Panel 1: `4`. The financials open.
3. Panel 3: `NVDA US CN` for the news.
4. Panel 4: `NVDA US RV` for the peers.

**Morning scan.** Run `WEI` and `MOST` in panels 1 and 2, then `TOP topic=markets` and `YC` in panels 3 and 4.
Click any mover in MOST to open it in the linked panel.

**Your portfolio.** Run `PRTU` and add holdings, or paste a CSV of `symbol,quantity,cost`. Then run `PORT`
for value and P&L, Ctrl+Enter on `RISK` for VaR and stress tests, and `ALRT` on anything you want watched.

**India sector check.** In panel 1, run `SECT`. Click a sector, then run `IMAP` in panel 2. Use `EQS` to
filter by valuation, and Ctrl+Enter on `TECH` to open a technical view in another panel.

## 9. Troubleshooting

| What you see                         | Why, and what to do                                                                           |
| ------------------------------------ | ---------------------------------------------------------------------------------------------- |
| **SAMPLE DATA** in the status bar    | The API is not on :8000, or `NEXT_PUBLIC_API_URL` points elsewhere. Start it, then reload.     |
| "no matching security"               | Search by name with Ctrl+K. If nothing matches, load the security master: `python -m kuber_ingest master`. |
| A chart with no bars                 | No prices for that symbol yet: run `python -m kuber_ingest prices --days 365`.                 |
| News, earnings or peers show an error | That source needs a free key in the repo-root `.env` (see [06-data-sources.md](06-data-sources.md)); restart the API after adding it. |
| "Ask KUBER is not set up on this server" | Add `GROQ_API_KEY` or `GEMINI_API_KEY` to `.env` and restart the API. ASK, SUMM and AGNT need one. |
| GIP says there is no intraday data   | Intraday covers crypto, US stocks and ETFs, and currency pairs. US data needs `TWELVEDATA_API_KEY`; Indian intraday is not free anywhere. |
| An agent did not run                 | Agents run only while the terminal is open and the API is reachable, one a minute at most. Run it from `AGNT` with Run now. |
| The layout looks wrong after an update | Run `SET`, then Reset panels to default.                                                    |
