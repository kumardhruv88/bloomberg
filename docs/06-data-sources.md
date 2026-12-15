# 06 — Data Sources (free)

> **Rule:** every source has an adapter, a quota budget, a licence note and a fallback. Limits listed are indicative (late 2026). **Re-verify on signup.** Many free tiers are for *personal / non-commercial* use and forbid redistribution. KUBER is a non-commercial portfolio project that shows attribution and links back.

## 1. Source matrix

### 1.1 Equity prices and quotes
| Source | Coverage | Free limit (approx.) | Real-time? | Licence notes | Role |
|---|---|---|---|---|---|
| **Finnhub** | US equities, some global, FX, crypto; company news, earnings calendar | ~60 calls/min; free WebSocket (US trades) | US real-time (limited) | Personal use; attribution | Primary US quotes + WS |
| **Alpaca Market Data** (free acct) | US equities (IEX feed), crypto | Generous; WS on IEX | IEX real-time | Free with account | US intraday/WS backup |
| **Twelve Data** | Global equities incl. NSE/BSE, FX, crypto, ETFs | ~800 credits/day, 8/min | Delayed | Attribution | Primary India EOD/intraday |
| **Alpha Vantage** | Global EOD, FX, crypto, some fundamentals, news sentiment | ~25 req/day | No | Attribution | Low-volume backfill |
| **Financial Modeling Prep (FMP)** | Profiles, fundamentals, EOD, screener | ~250 req/day | No | Attribution | Profiles, non-US fundamentals |
| **Polygon/Massive** (free) | US EOD aggregates | ~5 req/min | No (EOD) | Personal | US EOD backup |
| **Tiingo** | US EOD (30+ yrs), IEX intraday, news | ~1k req/day | IEX | Personal | Historical backfill |
| **Stooq** (CSV download) | Global EOD incl. indices | Bulk files | No | Check ToS | Index history backfill |
| **yfinance** (unofficial Yahoo) | Everything | Unofficial, may break or be blocked | Delayed | **Yahoo ToS does not permit commercial use** | **Dev/research only, never a production dependency** |
| **NSE/BSE official bhavcopy** (daily EOD files) | All Indian listed equities | Daily file | EOD | Public daily reports; respect site terms, no scraping abuse | India EOD source of truth |

### 1.2 Fundamentals, filings and corporate data
| Source | Coverage | Limit | Notes |
|---|---|---|---|
| **SEC EDGAR APIs** (`data.sec.gov`) | All US filers: submissions, **XBRL companyfacts/frames**, full-text search, 13F, Form 4, N-PORT, Form D | 10 req/s, **User-Agent with contact required** | Public domain. **Backbone of US fundamentals** |
| **EDGAR bulk** (`companyfacts.zip`, `submissions.zip`) | All filers, nightly | Bulk | Nightly full refresh with no rate pain |
| **SEC Financial Statement Data Sets** | Quarterly bulk of all XBRL | Bulk | Historical backfill |
| **OpenFIGI** | Identifier mapping (ticker↔FIGI↔ISIN) | ~25 req/min free (more with key) | Free symbology |
| **NSE/BSE corporate announcements** | Indian filings/results | Public pages | Respect terms; low frequency |

### 1.3 Company & financial-institution universe (the "millions of entities" layer)
| Source | What | Scale | Licence |
|---|---|---|---|
| **GLEIF LEI golden copy** | Every legal entity with an LEI: name, address, legal form, **parent/ultimate-parent relationships** | **~2.8M+ entities** | CC0 (free, bulk daily) |
| **UK Companies House API + bulk** | All UK companies, officers, PSC (owners), filings | ~5M+ companies | Open Government Licence |
| **SEC EDGAR entity list** | All SEC registrants incl. funds, advisers, issuers | ~800k+ CIKs | Public domain |
| **SEC IAPD / Form ADV bulk** | Registered investment advisers (AUM, clients, staff) | ~15k RIAs + ERAs | Public |
| **SEC N-CEN / N-PORT** | Funds: holdings, service providers | Tens of thousands of funds | Public |
| **FDIC BankFind API** | Every US bank: financials (call reports), branches, history, failures | ~4.5k active, 27k+ historical institutions, 80k+ branches | Public |
| **FFIEC CDR / NIC (Federal Reserve)** | Bank call reports; bank-holding-company structures | All US banks and BHCs | Public |
| **NCUA** | US credit unions and their call reports | ~4.5k | Public |
| **ECB list of supervised entities / EBA registers** | EU banks | Thousands | Public |
| **RBI / SEBI registries** (data.gov.in, SEBI intermediaries lists) | Indian banks, NBFCs, AMCs, brokers, mutual funds | Thousands | Public (OGD India) |
| **AMFI NAV files** | All Indian mutual fund schemes, daily NAV | ~15k schemes | Public |
| **MCA company master data** (via data.gov.in) | Indian registered companies | ~2M+ | OGD India |
| **Wikidata** (SPARQL / dumps) | Descriptions, founders, logos, HQ, industry, subsidiaries | Millions | CC0 |
| **OpenCorporates** | 200M+ companies | Free API limited and non-commercial | Enrichment only |

This layer powers the **Company Intelligence** module (`CO` / `DES` for private and financial entities). It covers corporate hierarchies (GLEIF level-2), regulators, filings, bank health metrics, fund holdings and adviser AUM. Bulk files load into Postgres and are indexed in Meilisearch.

### 1.4 Macro & rates
| Source | Coverage | Limit |
|---|---|---|
| **FRED / ALFRED** (St. Louis Fed) | 800k+ US and international series, release calendar | Free key, ~120 req/min |
| **US Treasury Fiscal Data + daily par yield curve** | UST curves, auctions, debt | Free |
| **BLS, BEA, EIA, Census** APIs | Jobs, CPI, GDP, energy, trade | Free keys |
| **World Bank WDI** | 1,400+ indicators × 200+ countries | Free |
| **IMF (SDMX / DataMapper)** | WEO, IFS, BoP | Free |
| **OECD SDMX**, **ECB Data Portal**, **BIS** | Rates, credit, policy rates | Free |
| **RBI DBIE** | Indian macro, rates, G-Sec | Public |
| **DBnomics** | Aggregator of ~80 statistics providers via one API | Free |

### 1.5 News & sentiment
| Source | Notes |
|---|---|
| **RSS feeds** (Reuters/AP topics where offered, CNBC, MarketWatch, Economic Times, Moneycontrol, LiveMint, Business Standard, central-bank press releases, SEC press) | Store **headline, summary snippet, link, time** only; never full text |
| **GDELT 2.0** | Global news events, tone, every 15 min; free |
| **Finnhub company news / Alpha Vantage news sentiment** | Ticker-tagged |
| **Hacker News / Reddit API** (r/stocks, r/IndianStreetBets) | Social sentiment; respect API terms |
| **SEC & central bank speeches** | Public domain text for RAG |

### 1.6 Crypto
| **Binance, Coinbase, Kraken public WebSockets** (via `ccxt`/native) | Real-time trades and order books, free |
| **CoinGecko** demo API | Market caps, metadata (~30/min) |

### 1.7 Options
| **CBOE delayed quotes** (public pages, limited) / Tradier sandbox / Alpaca options (if available on free plan) | US chains, delayed. Greeks computed in-house. **P2 feature; verify availability** |

### 1.8 Reference & calendars
| Exchange holiday calendars (`exchange_calendars` / `pandas_market_calendars` Python libs) | Trading sessions |
| GICS-like sectors | Derive our own **KUBER Sector Classification (KSC)** from SIC codes (EDGAR) + NSE industry tags, since GICS is proprietary |

## 2. Provider fallback chains
```
US EOD prices:     Tiingo → Polygon/Massive → Finnhub candles → Alpha Vantage
US quotes (live):  Finnhub WS → Alpaca IEX WS → 60s poll Finnhub REST
IN EOD prices:     NSE/BSE bhavcopy → Twelve Data
IN intraday:       Twelve Data (watchlisted symbols only, within credits)
US fundamentals:   EDGAR companyfacts (authoritative) → FMP
Non-US fundament.: FMP → Alpha Vantage overview
Profiles:          EDGAR + Wikidata + FMP
FX:                Finnhub/Twelve Data → ECB reference rates (daily)
Crypto:            Exchange WS → CoinGecko
News:              RSS + GDELT + Finnhub
Macro:             FRED → DBnomics → native agency APIs
```

## 3. Quota strategy
- **Universe tiers:** Tier A (~500 most-watched symbols) get intraday refresh; Tier B (~5k) EOD only; Tier C (everything else) on demand, cached 24h.
- **Bulk over per-symbol:** prefer bhavcopies, EDGAR bulk zips and grouped-daily endpoints.
- **Quota ledger** in Redis per provider (`quota:{provider}:{window}`); the scheduler never exceeds 80% of the limit.
- **Request coalescing:** concurrent requests for the same symbol share one upstream call (singleflight).

## 4. Data quality
- Validation (Pandera): OHLC consistency (`low ≤ open,close ≤ high`), no negative volume, gap detection, split-adjustment check.
- Cross-provider reconciliation on overlap (> 0.5% diff → flag in `STAT`).
- Corporate actions applied, with raw + adjusted series stored.

## 5. Attribution & UI
Each widget footer shows: `Source: SEC EDGAR · As of 2026-12-15 16:00 ET · Delayed 15m`. The `STAT` function lists all sources, status and last successful run.
