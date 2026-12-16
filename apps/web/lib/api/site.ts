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

export const siteApi = {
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
};
