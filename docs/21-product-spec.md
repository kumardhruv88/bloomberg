# 21 — KUBER website: product spec and page-by-page build plan

Status: proposed. It supersedes the "build everything at once" approach. Each page ships on its own, reviewed,
tested and pushed, before the next one starts.

## 1. The product in one line

**Everything an investor, home-buyer or mover needs to judge a country, in one place: live, sourced and filterable.**

Free sites give you one slice:
- markets (brokers);
- macro (World Bank spreadsheets);
- property (local portals);
- news (publishers).

KUBER joins the slices per country, explains them in plain language and lets you filter the world on any of them.
That join is the moat. The data is free; the joined-up, trustworthy, beautiful product is not.

## 2. Who pays attention, and what they ask

| Persona                       | The question they bring                                                           |
| ----------------------------- | --------------------------------------------------------------------------------- |
| Retail investor (India first) | "Where should some of my money go outside India, and through what?"               |
| Property buyer / NRI          | "Are house prices there rising faster than inflation? What would a loan cost?"    |
| Relocator / student           | "Can I live well there on this salary? Is it safe and stable? Are there jobs?"    |
| Analyst / journalist          | "Give me the numbers, the history and the source, and let me export them."        |
| Business / exporter           | "Who does this country trade with, and in what? How exposed is it to China/US?"   |

## 3. Feature set

Each feature's free data source is listed and has been verified.

### 3.1 Country pillars (every country page, every filter)

| Pillar                    | Metrics                                                                                                                                                   | Source                                                       |
| ------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------ |
| **Economy and outlook**   | GDP, real growth, GDP per head (PPP), **IMF forecasts to 2030** (growth, inflation, debt, deficit, current account)                                       | World Bank WDI, IMF DataMapper (keyless)                     |
| **Economic stability**    | Inflation and its volatility, debt % GDP, budget balance, current account, reserves (months of imports), FX volatility, political stability (WGI)          | IMF, World Bank, WGI, our FX history                         |
| **Money and loans**       | Policy rate, lending rate, real interest rate, 10-year yield, private credit % GDP, US 30-year mortgage rate; an **EMI/loan calculator** in local currency  | FRED, World Bank                                             |
| **Housing and property**  | **Residential property price index** (nominal and real), YoY, 5- and 10-year CAGR, house prices vs inflation vs income, affordability estimate            | BIS via FRED (~60 countries, quarterly)                      |
| **Markets**               | Country ETF price, 1M/YTD/1Y/5Y, volatility, max drawdown, returns in USD vs INR vs local, market cap % GDP, listed companies                              | Twelve Data, World Bank                                      |
| **Trade**                 | Exports, imports, balance, openness, **top partners**, **top product groups (HS chapters)**, concentration (HHI), dependence on China/US/EU               | World Bank, UN Comtrade public API                           |
| **Living and moving**     | Income (PPP), **cost-of-living proxy** (price level ratio vs US), unemployment, life expectancy, rule of law, internet, net migration, remittances         | World Bank, WGI                                              |
| **Currency**              | Live rate vs USD and INR, 1Y change, long-run depreciation                                                                                                | open.er-api, ECB                                             |
| **News**                  | The country's headlines by topic                                                                                                                          | NewsData, Finnhub                                            |
| **Context**               | Wikipedia introduction                                                                                                                                    | Wikipedia REST                                               |

### 3.2 Cross-country tools (the reasons to come back)

1. **Country screener: the filter engine.**
   - Filter the world on any metric with range sliders, for example: growth > 5%, inflation < 4%, debt < 60%, real house prices up < 3% a year, rule of law > 0.
   - Presets, a shareable URL, CSV export, and table, map or card views.
2. **Rankings with your own weights:** Invest, Buy property, Move and work, Retire, Study, Start a business. Each comes with a "why this rank" breakdown.
3. **Compare up to 4 countries:** every pillar side by side, with overlaid history.
4. **World map, any metric, with a year slider:** watch inflation or house prices move across the world from 2000 to now.
5. **Calculators:**
   - Loan/EMI with local rates;
   - property affordability (price, income, rate → years of income, EMI share);
   - salary equivalence between countries using PPP;
   - "₹X in country ETF Y years ago", in INR, USD and inflation-adjusted terms;
   - currency converter.
6. **Watchlist and "what changed":** follow countries and get a digest of new data releases and big moves. Accounts come later; it starts in the browser.
7. **Ask KUBER (AI):** "Is Vietnam getting riskier?" The answer is grounded in KUBER's own data, with every number cited. Groq first, Gemini as fallback.

### 3.3 Trust and quality (what makes it worth paying for)

- Every number carries its source, date and units. Methodology pages explain every score.
- Scores are transparent: percentile-based, with weights shown and coverage flagged ("limited data").
- There is a data status page showing each source's last update.
- "Not investment advice" appears on every verdict.

### 3.4 Growth and business

- **Programmatic SEO:** about 217 country pages × about 10 pillar pages, plus "X vs Y" comparisons. That is thousands of indexable, genuinely useful pages, which makes organic search the growth engine.
- Shareable OG images per country and per comparison.
- **Pro tier** (later): alerts, unlimited exports, AI credits, a saved portfolio of countries, and the API.
- **B2B:** embeddable country widgets and a data API.
- Distribution partners such as brokers and remittance services would come with clear disclosure and a compliance review.

## 4. Engineering approach

**Definition of done, per page:**
- Built to docs/20-site-design-language.md, using the shared UI kit only.
- Loading, empty and error states; nothing crashes when the API is down.
- Responsive from 375px; keyboard and screen-reader friendly; respects reduced motion.
- Every data block shows its source and as-of.
- Unit tests for the logic (scoring, filters, calculators); API tests for new endpoints.
- `format:check`, typecheck, tests, build and the Python CI checks all green in a clean clone.
- Reviewed in a running browser, at desktop and mobile widths.
- One commit per page, pushed.

**Architecture rules:**
- **Data fetching:** client-side react-query against the KUBER API. The API caches every upstream call in `api_cache`.
- **Code layout:** one feature folder per area (`features/<area>`); a shared kit in `features/site/ui`.
- **Indicator catalog:** the single source of truth for metric metadata (label, unit, direction, source). Filters, maps, rankings and charts are all driven from it, so adding a metric is a single entry.
- **Scoring and filtering:** pure TypeScript functions with tests, shared by the screener, rankings and compare.

## 5. Build order

| #   | Page                                     | Main new work                                                                        |
| --- | ---------------------------------------- | ------------------------------------------------------------------------------------ |
| 0   | **Foundation**                           | Review and finish the chrome (nav, footer), the motion hooks, the shared UI kit, the indicator catalog on the client |
| 1   | **Home** `/`                             | Hero with globe, market pulse, world map, movers, headlines, entry points             |
| 2   | **Countries + screener** `/countries`    | The filter engine (range filters on any metric), table, map, cards, presets           |
| 3   | **Country profile** `/countries/[code]`  | Tabs per pillar; new API for IMF forecasts, BIS housing, trade partners               |
| 4   | **Housing and property** `/housing`      | Global property price board, real vs nominal, affordability                           |
| 5   | **Rates and loans** `/rates`             | Policy, lending and mortgage rates, yields; loan/EMI calculator                       |
| 6   | **Trade explorer** `/trade`              | Partners, products, balances, dependence                                              |
| 7   | **Rankings** `/invest`, `/move`, …       | Weighted rankings with presets                                                        |
| 8   | **Compare** `/countries/compare`         | Side by side across all pillars                                                       |
| 9   | **Markets** `/markets`                   | Country ETFs heatmap, currencies, crypto, gold and silver                             |
| 10  | **News** `/news`                         | Already built; review and polish                                                      |
| 11  | **Tools** `/tools`                       | All calculators                                                                       |
| 12  | **Methodology, sources, status, about**  | Trust pages                                                                           |
| 13  | **Ask KUBER**                            | AI over KUBER data                                                                    |
| 14  | **Watchlist and digest**                 | Follow countries, "what changed"                                                      |

## 6. What exists already

- **Backend endpoints, tested and passing:**
  - news, market news;
  - wiki;
  - country live data: currency, ETF market, FRED monthly macro;
  - world markets;
  - FX;
  - countries `keys=all` with friendly names;
  - commodities (spot gold and silver).
- **Data loaded:**
  - 217 countries × 37 indicators;
  - 72 US-listed symbols (43 country ETFs, the 4 US index ETFs, large caps and spot metals; 330k daily bars);
  - full India equities;
  - the US Treasury curve.
- **Frontend:**
  - the design tokens;
  - the news page (finished);
  - partial work, unreviewed, from the stopped agents: chrome and motion hooks, and the countries feature folder. Page 0 reviews it and keeps or rewrites each piece.
