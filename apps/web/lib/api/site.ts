/**
 * API contract for the public website (docs/18-website-user-analysis.md).
 * The backend implements these exactly; see docs/10-api-spec.md.
 */
import { get, type ApiCountry, type ApiIndicatorMeta, type Envelope } from './client';

export interface ApiArticle {
  id: string;
  title: string;
  description: string | null;
  url: string;
  source: string;
  source_icon: string | null;
  image: string | null;
  /** ISO 8601, UTC */
  published_at: string;
  /** lower-case ISO2 codes, may be empty */
  countries: string[];
  categories: string[];
  keywords: string[];
  /** 'newsdata' | 'finnhub' */
  provider: string;
}

export interface ApiNewsPage {
  articles: ApiArticle[];
  /** opaque cursor for the next page, null at the end */
  next_page: string | null;
  total: number | null;
}

export type NewsCategory =
  'top' | 'business' | 'technology' | 'politics' | 'science' | 'world' | 'environment' | 'health';

export type MarketNewsCategory = 'general' | 'forex' | 'crypto' | 'merger';

export interface ApiWiki {
  title: string;
  description: string | null;
  extract: string;
  thumbnail: string | null;
  url: string;
}

export interface ApiCountryMarket {
  iso3: string;
  iso2: string;
  name: string;
  ticker: string;
  /** what the ETF tracks, e.g. "MSCI India" */
  tracks: string;
  last: number;
  /** change_pct and return_* are fractions: 0.012 = +1.2% */
  change_pct: number | null;
  return_1m: number | null;
  return_ytd: number | null;
  return_1y: number | null;
  as_of: string;
}

export interface ApiMacroPoint {
  /** 'yield_10y' | 'cpi_yoy' | 'unemployment' | 'policy_rate' */
  key: string;
  label: string;
  unit: 'pct';
  value: number;
  date: string;
  previous: number | null;
  series_id: string;
  dates: string[];
  values: number[];
}

export interface ApiCountryLive {
  iso3: string;
  currency: {
    code: string;
    name: string;
    /** units of this currency per 1 USD */
    per_usd: number | null;
    /** units of this currency per 1 INR */
    per_inr: number | null;
    as_of: string | null;
  } | null;
  /** country stock market via its ETF proxy, with ~1y of daily closes */
  market: (ApiCountryMarket & { dates: string[]; closes: number[] }) | null;
  /** latest monthly macro from FRED where available (mostly OECD members) */
  macro: ApiMacroPoint[];
}

export interface ApiFx {
  base: string;
  as_of: string | null;
  rates: Record<string, number>;
}

/** BIS residential property prices for one economy (index 2010 = 100; growth in percent). */
export interface ApiHousingRow {
  iso3: string;
  iso2: string;
  name: string;
  /** City name when BIS only has a city index; null for a national index. */
  coverage: string | null;
  date: string;
  nominal: number | null;
  real: number | null;
  nominal_yoy: number | null;
  real_yoy: number | null;
  nominal_cagr_5y: number | null;
  real_cagr_5y: number | null;
  nominal_cagr_10y: number | null;
  real_cagr_10y: number | null;
  spark_dates: string[];
  spark_nominal: (number | null)[];
  spark_real: (number | null)[];
}

export interface ApiCountryHousing extends ApiHousingRow {
  history: { dates: string[]; nominal: (number | null)[]; real: (number | null)[] };
}

/** IMF World Economic Outlook series: history plus projections (values in their unit). */
export interface ApiOutlookSeries extends ApiIndicatorMeta {
  code: string;
  years: number[];
  values: number[];
  is_forecast: boolean[];
}

export interface ApiCountryOutlook {
  iso3: string;
  name: string;
  vintage: string | null;
  forecast_from: number | null;
  series: ApiOutlookSeries[];
}

/** Trade shares and HHI are FRACTIONS (0.25 = 25%); values in USD. */
export interface ApiTradeFlow {
  total: number;
  partners: { code: number; iso3: string | null; name: string; value: number; share: number }[];
  products: { code: string; name: string; value: number; share: number }[];
  partner_hhi: number | null;
  product_hhi: number | null;
  share_china: number | null;
  share_us: number | null;
  share_eu27: number | null;
}

export interface ApiCountryTrade {
  iso3: string;
  name: string;
  year: number;
  reporter_code: number;
  exports: ApiTradeFlow;
  imports: ApiTradeFlow;
  balance: number;
}

export interface ApiRatePoint {
  value: number;
  date: string;
  previous: number | null;
  series_id: string;
  label: string;
  dates: string[];
  values: number[];
}

/** One country on the rates board. Monthly FRED points and annual World Bank values, in percent. */
export interface ApiCountryRates {
  iso3: string;
  iso2: string;
  name: string;
  policy_rate: ApiRatePoint | null;
  yield_10y: ApiRatePoint | null;
  cpi_yoy: ApiRatePoint | null;
  /** Policy rate minus CPI, only when both readings are within six months of each other. */
  real_policy_rate: number | null;
  lending_rate: { value: number; year: number } | null;
  real_interest: { value: number; year: number } | null;
  interest_spread: { value: number; year: number } | null;
  private_credit: { value: number; year: number } | null;
}

export interface ApiWebResult {
  title: string;
  url: string;
  domain: string;
  trusted: boolean;
  published: string | null;
  text: string | null;
}

export const siteApi = {
  webSearch: (q: string, signal?: AbortSignal) =>
    get<Envelope<ApiWebResult[]>>('/web/search', { q }, signal),

  news: (
    params: { country?: string; category?: NewsCategory; q?: string; page?: string },
    signal?: AbortSignal,
  ) => get<Envelope<ApiNewsPage>>('/news', params, signal),

  marketNews: (category: MarketNewsCategory = 'general', signal?: AbortSignal) =>
    get<Envelope<ApiArticle[]>>('/news/markets', { category }, signal),

  wiki: (code: string, signal?: AbortSignal) =>
    get<Envelope<ApiWiki>>(`/countries/${encodeURIComponent(code)}/wiki`, {}, signal),

  countryLive: (code: string, signal?: AbortSignal) =>
    get<Envelope<ApiCountryLive>>(`/countries/${encodeURIComponent(code)}/live`, {}, signal),

  /** every country with the latest value of every indicator */
  countriesAll: (signal?: AbortSignal) =>
    get<Envelope<ApiCountry[]> & { indicators: ApiIndicatorMeta[] }>(
      '/countries',
      { keys: 'all' },
      signal,
    ),

  worldMarkets: (signal?: AbortSignal) =>
    get<Envelope<ApiCountryMarket[]>>('/world/markets', {}, signal),

  fx: (base = 'USD', signal?: AbortSignal) => get<Envelope<ApiFx>>('/fx', { base }, signal),

  /** BIS house prices for every covered economy (58), from the database: fast. */
  housing: (signal?: AbortSignal) => get<Envelope<ApiHousingRow[]>>('/housing', {}, signal),

  countryHousing: (code: string, signal?: AbortSignal) =>
    get<Envelope<ApiCountryHousing>>(`/countries/${encodeURIComponent(code)}/housing`, {}, signal),

  countryOutlook: (code: string, signal?: AbortSignal) =>
    get<Envelope<ApiCountryOutlook>>(`/countries/${encodeURIComponent(code)}/outlook`, {}, signal),

  countryTrade: (code: string, signal?: AbortSignal) =>
    get<Envelope<ApiCountryTrade>>(`/countries/${encodeURIComponent(code)}/trade`, {}, signal),

  /** Rates board for every country. A cold server refresh takes about a minute; then 12 h cache. */
  rates: (signal?: AbortSignal) =>
    get<Envelope<{ countries: ApiCountryRates[]; us_mortgage_30y: ApiRatePoint | null }>>(
      '/rates',
      {},
      signal,
    ),
};
