# 03 — Function Catalog

Every feature in KUBER is a **function** addressable from the command line. This catalog is the contract between product, design and engineering. Adding a function means adding a row here first.

## Command grammar

```
[SECURITY] [CLASS] FUNCTION [ARGS] <Enter>

SECURITY  := ticker + market code      e.g. AAPL US | TCS IN | BTCUSD | EURUSD | US10Y
CLASS     := EQUITY | INDEX | FX | CRYPTO | GOVT | ETF | CMDTY   (optional; inferred when unique)
FUNCTION  := 2–6 letter mnemonic
ARGS      := key=value pairs  e.g.  GP period=5Y interval=1W
```

- A function with no security uses the panel's **loaded security** if it needs one.
- Typing only a security loads it and shows the default function (`DES` for equities, `GP` for others).
- `Esc` = back, `Ctrl+Enter` = open in a new panel, `?` suffix = help (`FA?`).

**Market codes:** `US` (NYSE/Nasdaq), `IN` (NSE primary; `IB` = BSE), `LN`, `JP`, `HK`, `GR` (later phases).

## Legend
- **Phase**: P0 = MVP (Sprint 1–4), P1 = v1.0, P2 = later
- **Needs**: S = security required, — = global

## Catalog

### Security and company
| Mnemonic | Name | Needs | Data source | Phase |
|---|---|---|---|---|
| `DES` | Description & key stats | S | Security master, EDGAR, profile APIs | P0 |
| `Q` | Quote detail | S | Quote provider chain | P0 |
| `FA` | Financial analysis (IS/BS/CF + ratios) | S | EDGAR XBRL (US), FMP/others (non-US) | P0 |
| `CF` | Company filings | S | EDGAR submissions, NSE/BSE announcements | P0 |
| `CN` | Company news | S | News pipeline | P0 |
| `MGMT` | Management & board | S | EDGAR Forms 3/4/5 (insider roster); DEF 14A linked | P1 |
| `HDS` | Holders (13F) & insiders (Form 4) | S | EDGAR | P1 |
| `ERN` | Earnings history & calendar | S | Finnhub/FMP free, EDGAR 8-K | P1 |
| `DVD` | Dividends per share, yield, payout, growth | S | EDGAR XBRL (dividends declared per share) | P1 |
| `RV` | Relative value / peer comps | S | Fundamentals store | P1 |
| `ANR` | Analyst recommendations by month | S | Finnhub recommendation trends | P2 |
| `IPO` | IPO calendar (US) | — | Finnhub IPO calendar | P2 |
| `SPLC` | Supply chain (AI-extracted) | S | 10-K text + LLM | P2 |
| `TRAN` | Earnings call transcript Q&A | S | Free transcript sources where licensed / user upload | P2 |

### Price and charts
| `GP` | Price graph (daily+) | S | OHLCV store | P0 |
| `GIP` | Intraday graph | S | Binance klines (crypto), Twelve Data (US stocks, FX) | P1 |
| `HP` | Historical prices table | S | OHLCV store | P0 |
| `COMP` | Compare returns (≤5) | S | OHLCV store | P1 |
| `TECH` | Technical summary (signals, levels) | S | Computed | P1 |
| `VOLA` | Realised volatility and cone (implied is not free) | S | Computed from closes | P2 |

### Markets and monitors
| `WEI` | World equity indices | — | Index quotes | P0 |
| `MOST` | Most active / gainers / losers | — | Market snapshot | P0 |
| `IMAP` | Heatmap (sector/stock treemap) | — | Snapshot + sector map | P1 |
| `SECT` | Sector performance board | — | Computed from constituents/ETFs | P1 |
| `WCRS` | World currencies matrix | — | FX provider | P1 |
| `GLCO` | Global commodities | — | Commodity ETFs/futures proxies, EIA | P1 |
| `CRYP` | Crypto monitor | — | Exchange websockets, CoinGecko | P1 |
| `CMKT` | Country stock markets | — | Country ETFs | P1 |
| `FXCA` | Currency converter | — | Daily reference rates | P1 |
| `W` | Watchlist | — | User + quotes | P0 |

### Macro and rates
| `ECO` | Economic calendar | — | FRED release calendar, Trading-calendar sources | P0 |
| `ECST` | Country economic stats | — | World Bank, IMF, OECD, FRED | P1 |
| `YC` | Yield curve (UST, IN G-Sec where available) | — | US Treasury, FRED, RBI | P1 |
| `CBNK` | Central bank policy rates | — | FRED, BIS | P2 |
| `FRED` | Any FRED series by ID | — | FRED | P1 |
| `SPRD` | Rate spreads (2s10s, 3m10y, India–US, credit) | — | FRED | P2 |
| `FEAR` | Risk gauges and stress level | — | FRED (VIX, HY spread, STLFSI, NFCI, dollar) | P2 |
| `WB` | Policy rates, yields and inflation by country | — | FRED, World Bank | P1 |
| `WEO` | IMF forecasts | — | IMF World Economic Outlook | P1 |
| `HPI` | House prices by country | — | BIS | P1 |
| `TRDE` | Exports, imports and partners | — | UN Comtrade | P1 |

### News and research
| `TOP` | Top headlines | — | News pipeline | P0 |
| `N` | All news / search | — | News pipeline | P0 |
| `NI` | News by topic/industry | — | News pipeline + classifier | P1 |
| `WEB` | Web search | — | Web search providers | P1 |
| `READ` | Most read/most mentioned tickers | — | Computed from news entity counts | P2 |

### Screening and analytics
| `EQS` | Equity screener | — | Fundamentals + price snapshot | P1 |
| `BT` | Backtest a simple rule/screen | — | Computed (vectorbt-style) | P2 |
| `PERF` | Returns by period and year, drawdown | S | Price store | P1 |
| `SEAG` | Monthly seasonality | S | Price store | P1 |
| `BETA` | Regression against a benchmark | S | Price store | P1 |
| `CORR` | Correlation matrix | — | Computed | P1 |

### Trading
| `TSIG` | View, timing rules and position size | S | Trading engine | P1 |
| `RANK` | Ranked ideas by group | — | Trading engine | P1 |
| `ANLT` | AI analyst team on a company | S | AI service, web, filings | P1 |
| `INDS` | Industries of a country and their companies | — | Trading engine | P1 |
| `MEMB` | Sensex, NIFTY 50 and NIFTY 500 members | — | NSE, BSE lists | P1 |
| `MKTS` | Market hours, taxes and rules | — | Exchanges, regulators | P1 |
| `BTST` | Backtest of the trading rules | — | Trading engine | P1 |
| `SCOR` | Track record of views and models | — | Trading engine | P1 |

### Portfolio
| `PORT` | Portfolio analytics | — | User holdings + computed | P1 |
| `PRTU` | Portfolio edit/import | — | User | P1 |
| `RISK` | VaR, stress scenarios | — | Computed | P1 |
| `OPT` | Portfolio optimiser | — | Computed (PyPortfolioOpt) | P2 |

### Derivatives
| `OMON` | Option chain, model prices | S | Computed (binomial and Black-Scholes) | P1 |
| `OVME` | Option strategy, profit and loss | S | Computed | P1 |
| `SKEW` | IV smile/surface | S | Computed | P2 |

### AI and agents
| `ASK` | Ask KUBER full-panel chat | — | AI service | P0 |
| `NOTE` | Agent notes inbox (Morning Note, digests) | — | Agent runs | P1 |
| `AGNT` | Agent configuration & run history | — | Agent service | P1 |
| `SUMM` | Summarise current panel (any function) | — | AI service | P1 |

### Utility
| `ALRT` | Alerts manager | — | User | P1 |
| `LP` | Launchpad | — | User | P1 |
| `HELP` | Help / function docs | — | Static docs + AI | P0 |
| `SET` | Settings | — | User | P0 |
| `API` | API tokens & docs | — | User | P2 |
| `STAT` | Data source status / delays | — | Ingest health | P1 |

## MVP function set (P0) — 16 functions
`DES, Q, FA, CF, CN, GP, HP, WEI, MOST, W, ECO, TOP, N, ASK, HELP, SET`

## v1.0 adds (P1) — +19
`MGMT, HDS, ERN, DVD, RV, GIP, COMP, TECH, IMAP, SECT, WCRS, GLCO, CRYP, ECST, YC, FRED, NI, EQS, CORR, PORT, PRTU, RISK, NOTE, AGNT, SUMM, ALRT, LP, STAT`

## Function definition template (for each function's spec file)
```yaml
mnemonic: FA
name: Financial Analysis
requires_security: true
asset_classes: [EQUITY]
args:
  period: { enum: [annual, quarterly, ttm], default: annual }
  statement: { enum: [is, bs, cf, ratios], default: is }
  years: { type: int, default: 10, max: 20 }
menu:   # numbered menu items
  1: Income Statement
  2: Balance Sheet
  3: Cash Flow
  4: Ratios
  5: Segments
api: GET /v1/securities/{id}/financials
ai_tools: [get_financials]
empty_state: "No fundamentals for this security (source coverage: US full, IN partial)."
phase: P0
```
