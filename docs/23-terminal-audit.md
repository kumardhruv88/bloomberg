# 23 — Terminal audit and remaining functions

Audit of the KUBER terminal (`apps/web/features/terminal`, `packages/core-ts`) as of December 2026, and a
ranked list of the functions still to build. How to use the terminal is in
[22-terminal-guide.md](22-terminal-guide.md).

## Update, 16 December 2026

Since this audit was written, everything in Tier 1 and Tier 2 below has been built, along with five of the
proposed new functions:

- **Tier 1:** `ASK`, `SUMM`, editable `W`, live `ECO`, `FRED`, `CBNK`, `ALRT`, `LP`.
- **Tier 2:** `PRTU`, `PORT`, `RISK`, `DVD`, `GIP`, `NOTE`, `AGNT`, `MGMT`, `VOLA`.
- **New functions (section 7):** `ANR`, `IPO`, `SPRD`, `FEAR`.

**Update, January 2027.** The terminal grew to 70 functions, all with a working view, and to eight panels.
It gained function menus, ten desks, zoom and a one-panel phone view. This closes finding 5 (phone) and the
version half of finding 8: saved workspaces are now versioned and migrated. `OMON` works with model prices,
because free option quotes still do not exist.

Before that update: the registry now has 51 functions, and 50 of them have a working view. `OMON` is the only exception,
because no free option-chain data exists. Findings 1, 2, 3 and 12 are closed. Some data sources differ
from the plan:

- `DVD` reads dividends per share from SEC XBRL. Alpha Vantage, Twelve Data and NSE did not offer this
  on free terms.
- `MGMT` builds its roster from insiders' own Forms 3, 4 and 5 rather than LLM extraction from proxies.
- `GIP` uses Binance for crypto and Twelve Data for US stocks and FX. Indian intraday data is not free
  from any provider.

Sections 1–6 below are kept as written on the audit date.

## 1. Summary

- The catalog ([03](03-function-catalog.md)) defines **55 functions**:
  - 45 are in the code registry (`packages/core-ts/src/functions.ts`);
  - 31 of those have a working view, ECO among them, though ECO still shows example data;
  - 14 are registered but show a "not built yet" note;
  - 10 are only in the catalog.
- All 16 MVP functions except `ASK` are built. `ECO` and `W` need work before they meet the catalog spec.
- The shell holds up:
  - Grammar, panels, links, history and hotkeys are covered by pure-function tests in core-ts.
  - The production build passes.
  - All 238 web tests pass.
- This pass fixed six problems (section 3). The open findings are in section 4. The ranked build list is in
  section 6.

## 2. What was checked

- **Code:** each shell file (command line, panels, grid, hotkeys, status and app bars), the store, the
  workspace engine and the parser.
- **View registry:** checked against the catalog, the code registry and docs/19.
- **Each view:** how it reads its arguments, and its loading, empty, error and sample-mode states.
- **Runtime behaviour, read from the code:**
  - what happens when the API is down or comes up later;
  - re-running a function with new arguments;
  - a view throwing an error.
- **Checks run:** `tsc`, Prettier, the web and core test suites, and `turbo run build` for `@kuber/web`.
- **Not done:** no browser session. Visual and interactive checks are still to do.

## 3. Fixed in this pass

| Commit    | Problem                                                                                                     | Fix                                                                                       |
| --------- | ----------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| `979a6fb` | Re-running a function with new arguments (`N q=gold` over an open `N`) kept the old tab, query or range     | Each view is keyed on its function, security and arguments, so a new command starts clean |
| `6fa281f` | HELP tagged functions by release phase, so live P1 functions looked unfinished and the unbuilt `ASK` looked ready | HELP marks functions with no view as **Planned**; a test keeps that list equal to the view registry |
| `0b37a22` | Ctrl+Enter ("run in another panel") was in the grammar but never wired                                      | Runs in the linked panel, or the next visible one; shares routing with row clicks         |
| `438019c` | No error boundary: one view throwing blanked all four panels                                               | Per-panel boundary with Try again and Go back                                             |
| `ab49ba8` | The health check ran once, so starting the API after opening the terminal left it on sample data | Rechecks every 30 s, on focus and when the network returns                               |
| `ab49ba8` | With the "Live API" setting the status bar said LIVE while the API was down                                  | Shows **API OFFLINE**                                                                     |

## 4. Open findings

Severity: **High** = wrong or missing behaviour users will hit; **Medium** = rough edge or risk;
**Low** = polish.

| #   | Severity | Finding                                                                                                                   | Suggested fix                                                                                           |
| --- | -------- | ------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| 1   | High     | `ECO` shows hard-coded example events even on live data. It is labelled, but it is an MVP function                         | FRED `releases/dates` (key already in `.env`) for US releases; add importance from a curated list       |
| 2   | High     | `W` is a fixed list of 12 symbols: you cannot add or remove. The catalog says "User + quotes"                             | Local watchlists (several, named), add from the command line (`W add=TCS_IN`) and row menu; sync later with accounts |
| 3   | High     | `ASK` (MVP) is not built and the app-bar **Ask KUBER** button is disabled                                                 | Step 13: API endpoint over Groq with Gemini fallback, tools over KUBER data, cited answers             |
| 4   | Medium   | Numbered menus exist only in `DES` (1–9) and `FA` (1–4). Typing a number elsewhere does nothing and gives no feedback      | The workspace engine should reject `menu` for functions without a menu: "GP has no numbered menu"      |
| 5   | Medium   | On a phone the four-panel grid (20 % minimum per panel) is unusable                                                       | Below the `md` breakpoint force the single-panel layout and hide the layout buttons                     |
| 6   | Medium   | No component tests: views are covered only through their data helpers                                                    | Testing Library + jsdom for the shell (command line keys, error strip, boundary) and two or three views |
| 7   | Medium   | No ESLint config. The code carries `react-hooks/exhaustive-deps` disables that nothing enforces                            | Add `eslint-config-next` with the hooks plugin to CI                                                    |
| 8   | Medium   | The saved workspace (`kuber.workspace.v1`) has no schema version. A renamed or removed function leaves a panel on "Unknown function" | Version the persisted state and migrate, or fall back to HELP for unknown mnemonics          |
| 9   | Low      | The parser accepts `LN`, `JP`, `HK` and `GR`, but there is no data for them, so `VOD LN` reads as "no matching security"   | Say "London listings are not covered yet" for markets without data                                       |
| 10  | Low      | Backspace on an empty command line goes back. Holding it steps back through several views                                | Ignore key repeat (`e.repeat`) for this shortcut                                                        |
| 11  | Low      | HELP's example is always `AAPL US <FN>`, even for functions that suit other asset classes                                  | Per-function example in the registry                                                                    |
| 12  | Low      | Everything is end-of-day with 10–15 minute refetches. There is no intraday or streaming view                              | Crypto can stream for free (Binance websockets): start `GIP` there                                      |

## 5. Function inventory

### Built (31)

`DES, Q, FA, CF, CN, ERN, HDS, RV` · `GP, HP, COMP, TECH` · `W, WEI, MOST, IMAP, SECT, EQS, WCRS, GLCO,
CRYP` · `ECST, YC, ECO*` · `TOP, N, NI` · `CORR, STAT, HELP, SET`

\* ECO shows example data (finding 1).

### Registered, no view (14)

`ASK, SUMM, NOTE, AGNT` (AI) · `FRED` (macro) · `PORT, PRTU, RISK` (portfolio) · `ALRT, LP` (utility) ·
`MGMT, DVD` (company) · `GIP` (intraday) · `OMON` (options)

### Catalog only, not registered (10)

`CBNK` (central banks) · `VOLA` (volatility) · `BT` (backtest) · `OPT` (optimiser) · `OV` (option
calculator) · `SKEW` (vol surface) · `SPLC` (supply chain) · `READ` (most-mentioned tickers) · `TRAN`
(transcripts) · `API` (tokens)

## 6. What to build next

The rank weighs four things:

1. what a daily user of a professional terminal reaches for;
2. whether free data exists and is already wired;
3. effort;
4. whether it unblocks other functions.

### Tier 1: next (data ready, high use)

| Rank | Function             | Why                                                                                             | Data                                                         | Effort |
| ---- | -------------------- | ----------------------------------------------------------------------------------------------- | ------------------------------------------------------------ | ------ |
| 1    | `ASK` + `SUMM`       | The headline feature; SUMM reuses ASK on the panel's own data                                   | Groq (Llama), Gemini fallback; KUBER API as tools            | L      |
| 2    | `W` (editable)       | Core daily screen; today it is a fixed list                                                     | Existing monitor endpoint                                    | S      |
| 3    | `ECO` (live)         | MVP; a calendar is how people plan the week                                                     | FRED release dates                                           | M      |
| 4    | `FRED`               | Any of 800k+ macro series by ID, charted; a cheap power-user tool                               | FRED (already used by the site)                              | S      |
| 5    | `CBNK`               | Policy rates by country with last move and real rate; the site already computes most of it      | FRED + BIS, as in `/rates`                                   | S      |
| 6    | `ALRT`               | Price and % move alerts are the most requested utility                                          | Local rules checked on refetch; browser notifications        | M      |
| 7    | `LP`                 | Named saved workspaces (layouts + panel commands)                                               | Local storage; later accounts                                | S      |

### Tier 2: v1.0 completeness

| Rank | Function                   | Why                                                                                 | Data                                                             | Effort |
| ---- | -------------------------- | ----------------------------------------------------------------------------------- | ---------------------------------------------------------------- | ------ |
| 8    | `PRTU` → `PORT` → `RISK`   | Holdings, P&L, allocation, then VaR and stress tests; build in this order           | Local holdings, closes from the store, computed                  | L      |
| 9    | `DVD`                      | Dividend and split history, yield                                                   | Alpha Vantage free tier (key in `.env`), NSE corporate actions   | M      |
| 10   | `GIP`                      | Intraday chart, starting with crypto                                                | Binance klines and websockets (free); Twelve Data 1-min for US (limited) | M |
| 11   | `NOTE` + `AGNT`            | Morning note and digests from scheduled agent runs                                  | ASK infrastructure + a scheduler                                 | L      |
| 12   | `MGMT`                     | Executives and board                                                                | SEC DEF 14A + LLM extraction                                     | M      |
| 13   | `VOLA`                     | Realised volatility cones (implied is not free)                                     | Computed from closes                                             | S      |

### Tier 3: later

`OV` option calculator (Black-Scholes, computed, S) · `BT` rule backtests over the store (L) · `OPT`
portfolio optimiser (needs PORT) · `READ` most-mentioned tickers from news entities (M) · `SPLC` supply chain
from 10-K text with an LLM (L) · `API` personal tokens (needs accounts).

### Out with free data

`OMON` and `SKEW` (no free option chains or implied vols), `TRAN` (no licensed free transcripts), bond
search and pricing, messaging between users.

## 7. New functions worth adding (not in the catalog)

These come from comparing KUBER with the daily workflows of professional terminal users (docs/00 and docs/19).
The names are KUBER's own. Each one can be built from free data:

| Proposed     | What it does                                                                 | Data                                       | Effort |
| ------------ | ---------------------------------------------------------------------------- | ------------------------------------------ | ------ |
| `ANR`        | Analyst recommendation trend (buy/hold/sell counts by month)                 | Finnhub recommendation trends (free)       | S      |
| `IPO`        | Upcoming and recent IPOs                                                     | Finnhub IPO calendar (free)                | S      |
| `BRDT`       | Market breadth: advancers/decliners, % above 50- and 200-day averages, new highs | Computed from the NSE price store      | M      |
| `SPRD`       | Rate spreads over time: 2s10s, 3m10y, US–India 10-year                       | Treasury + FRED                            | S      |
| `FEAR`       | Risk gauges: VIX, high-yield spread, dollar index, gold/copper                | FRED (VIXCLS, BAMLH0A0HYM2, DTWEXBGS)      | S      |
| `NRG`        | Energy: crude, natural gas, inventories (completes `GLCO`)                   | EIA (key in `.env`)                        | M      |
| `DCF`        | Simple discounted cash-flow and reverse-DCF from FA data                     | Computed from SEC financials               | M      |

Cross-cutting features rather than functions, in priority order:

1. **CSV export** on every table.
2. **Share link** for a panel. The website already deep-links with `/terminal?cmd=`.
3. **Command history** with ↑ on an empty command line.
4. A **command palette for menus** (show a view's numbered items on `?`).

## 8. Suggested order

1. **Step 13, Ask KUBER:** `ASK`, then `SUMM`, plus findings 3 and 4.
2. **Step 14:** editable `W`, then `ALRT` and `LP`.
3. **Terminal batch A, macro:** `ECO` (live), `FRED`, `CBNK`, `SPRD` and `FEAR`.
4. **Terminal batch B, portfolio:** `PRTU`, `PORT` and `RISK`.
5. **Terminal batch C, company:** `DVD`, `ANR`, `IPO` and `MGMT`.
6. **Ongoing:** findings 5–12, alongside the batches.
