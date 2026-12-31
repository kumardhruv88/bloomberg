/**
 * Typed client for the KUBER REST API (docs/10-api-spec.md).
 * Base URL from NEXT_PUBLIC_API_URL (default http://localhost:8000/v1).
 */

import { fetchAwake } from './wake';

export const API_BASE = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:8000/v1';

export interface ApiMeta {
  source: string;
  as_of: string | null;
  delay_sec: number;
  note?: string | null;
}

export interface Envelope<T> {
  data: T;
  meta: ApiMeta;
}

export interface ApiSecurity {
  security_id: string;
  ticker: string;
  market: string | null;
  asset_class: string;
  name: string;
  exchange: string | null;
  currency: string;
  country: string | null;
  isin: string | null;
  cik: number | null;
  sector: string | null;
  region: string | null;
  display: string;
}

export interface ApiBar {
  date: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number | null;
}

export interface ApiQuote {
  security_id: string;
  display: string;
  name: string;
  currency: string;
  last: number;
  prev_close: number | null;
  change: number | null;
  change_pct: number | null;
  as_of: string;
  source: string;
}

export interface ApiMonitorRow {
  security_id: string;
  ticker: string;
  market: string | null;
  asset_class: string;
  name: string;
  currency: string;
  region: string | null;
  display: string;
  last: number | null;
  prev_close: number | null;
  change: number | null;
  change_pct: number | null;
  volume: number | null;
  traded_value: number | null;
  high52: number | null;
  low52: number | null;
  spark: number[];
  as_of: string | null;
  source: string | null;
}

export interface ApiProfile {
  security_id: string;
  cik: number;
  legal_name: string | null;
  industry: string | null;
  sic: string | null;
  category: string | null;
  fiscal_year_end: string | null;
  state_of_incorporation: string | null;
  ein: string | null;
  phone: string | null;
  website: string | null;
  business_address: string | null;
  exchanges: string[];
  tickers: string[];
  former_names: { name: string | null; until: string | null }[];
  shares_outstanding: number | null;
  shares_as_of: string | null;
  public_float: number | null;
  public_float_as_of: string | null;
}

export type StatementKey = 'income' | 'balance' | 'cashflow' | 'ratios';
export type FinancialPeriod = 'annual' | 'quarterly';

export interface ApiStatementLine {
  key: string;
  label: string;
  /** money | per_share | shares | pct | x */
  unit: string;
  values: (number | null)[];
}

export interface ApiFinancials {
  security_id: string;
  period: FinancialPeriod;
  currency: string;
  columns: { end: string; label: string }[];
  statements: Partial<Record<StatementKey, ApiStatementLine[]>>;
}

/** Dividends per share from SEC XBRL, by fiscal period (no ex-dates). Fractions for ratios. */
export interface ApiDividends {
  security_id: string;
  currency: string;
  pays: boolean;
  trailing_dps: number | null;
  trailing_basis: string | null;
  price: number | null;
  price_date: string | null;
  yield: number | null;
  payout: number | null;
  growth_1y: number | null;
  growth_5y: number | null;
  growth_10y: number | null;
  years_of_increases: number;
  years_without_cut: number;
  annual: { end: string; label: string; dps: number; eps: number | null; payout: number | null }[];
  quarterly: { end: string; label: string; dps: number }[];
}

export interface ApiInsiderPerson {
  cik: string;
  name: string;
  title: string | null;
  officer: boolean;
  director: boolean;
  ten_percent: boolean;
  other: string | null;
  last_filed: string;
  filings: number;
}

export interface ApiManagement {
  security_id: string;
  officers: ApiInsiderPerson[];
  directors: ApiInsiderPerson[];
  owners: ApiInsiderPerson[];
  filings_read: number;
  proxy_url: string | null;
}

export type IntradayInterval = '1min' | '5min' | '15min' | '1h';

export interface ApiIntraday {
  security_id: string;
  display: string;
  interval: IntradayInterval;
  currency: string;
  /** The market's time zone, for the axis (bars are in UTC). */
  timezone: string;
  /** t: bar open in Unix seconds. */
  bars: { t: number; o: number; h: number; low: number; c: number; v: number | null }[];
}

export interface ApiFiling {
  form: string;
  group: string;
  filing_date: string | null;
  report_date: string | null;
  accession: string;
  description: string;
  items: string | null;
  size: number | null;
  url: string;
  index_url: string;
}

export interface ApiFilings {
  security_id: string;
  total: number;
  groups: Record<string, number>;
  filings: ApiFiling[];
}

export interface ApiCloseSeries {
  security_id: string;
  display: string;
  ticker: string;
  market: string | null;
  asset_class: string;
  name: string;
  currency: string;
  dates: string[];
  closes: number[];
}

export interface ApiStatus {
  runs: {
    job: string;
    provider: string;
    status: string;
    rows: number;
    started_at: string;
    finished_at: string | null;
    error: string | null;
  }[];
  coverage: { source: string; bars: number; securities: number; first: string; last: string }[];
  securities_by_class: Record<string, number>;
}

export interface ApiCoin {
  id: string;
  symbol: string;
  name: string | null;
  rank: number | null;
  image: string | null;
  price: number | null;
  market_cap: number | null;
  volume_24h: number | null;
  high_24h: number | null;
  low_24h: number | null;
  change_1h: number | null;
  change_24h: number | null;
  change_7d: number | null;
  change_30d: number | null;
  change_1y: number | null;
  ath: number | null;
  ath_change: number | null;
  circulating_supply: number | null;
  max_supply: number | null;
  spark_7d: number[];
}

export interface ApiCrypto {
  global: {
    total_market_cap: number | null;
    total_volume: number | null;
    market_cap_change_24h: number | null;
    btc_dominance: number | null;
    eth_dominance: number | null;
    active_cryptocurrencies: number | null;
    markets: number | null;
  };
  coins: ApiCoin[];
}

export interface ApiCommodity {
  key: string;
  name: string;
  unit: string;
  proxy: string;
  price: number;
  change_pct: number | null;
  high_52w: number;
  low_52w: number;
  return_1y: number | null;
  dates: string[];
  closes: number[];
}

export interface ApiCommodities {
  items: ApiCommodity[];
  usdinr: number | null;
  gold_silver_ratio: number | null;
  gold_inr_10g: number | null;
  silver_inr_kg: number | null;
}

export interface ApiIndicatorMeta {
  key: string;
  label: string;
  /** usd | pct | count | years | score | index */
  unit: string;
  category: string;
  better: 'higher' | 'lower' | 'neutral';
}

export interface ApiCountry {
  iso3: string;
  iso2: string;
  name: string;
  region: string | null;
  income_level: string | null;
  capital: string | null;
  latitude: number | null;
  longitude: number | null;
  latest: Record<string, { value: number; year: number }>;
}

export interface ApiCountryDetail extends Omit<ApiCountry, 'latest'> {
  lending_type: string | null;
  categories: string[];
  series: (ApiIndicatorMeta & { years: number[]; values: number[] })[];
  securities_listed: number;
}

export interface ApiSnapshotRow {
  security_id: string;
  ticker: string;
  name: string;
  sector: string | null;
  indices: string[];
  last: number;
  as_of: string;
  chg_1d: number | null;
  ret_1w: number | null;
  ret_1m: number | null;
  ret_3m: number | null;
  ret_6m: number | null;
  ret_1y: number | null;
  ret_ytd: number | null;
  high_52w: number;
  low_52w: number;
  from_high: number | null;
  volume: number | null;
  traded_value: number | null;
  avg_value_20d: number | null;
  sma50_gap: number | null;
  sma200_gap: number | null;
  rsi14: number | null;
  bars: number;
}

export type MoverSort = 'gainers' | 'losers' | 'active';

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

type Params = Record<string, string | number | undefined>;

export async function get<T>(path: string, params: Params = {}, signal?: AbortSignal): Promise<T> {
  const url = new URL(API_BASE + path);
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== '') url.searchParams.set(k, String(v));
  }
  const res = await fetchAwake(API_BASE, url, {
    signal,
    headers: { Accept: 'application/json' },
  });
  if (!res.ok) {
    let detail = res.statusText;
    try {
      const problem = (await res.json()) as { detail?: unknown; title?: string };
      detail = typeof problem.detail === 'string' ? problem.detail : (problem.title ?? detail);
    } catch {
      /* non-JSON error body */
    }
    throw new ApiError(res.status, detail);
  }
  return (await res.json()) as T;
}

export const api = {
  health: (signal?: AbortSignal) => get<{ status: string; version: string }>('/health', {}, signal),

  search: (q: string, limit = 8, signal?: AbortSignal) =>
    get<Envelope<ApiSecurity[]>>('/search', { q, limit }, signal),

  resolve: (ticker: string, market?: string, assetClass?: string, signal?: AbortSignal) =>
    get<Envelope<ApiSecurity>>(
      '/securities/resolve',
      { ticker, market, asset_class: assetClass },
      signal,
    ),

  bars: (id: string, limit = 1000, signal?: AbortSignal) =>
    get<Envelope<ApiBar[]>>(`/securities/${encodeURIComponent(id)}/bars`, { limit }, signal),

  quotes: (ids: string[], signal?: AbortSignal) =>
    get<Envelope<ApiQuote[]>>('/quotes', { ids: ids.join(',') }, signal),

  monitor: (symbols: string[], signal?: AbortSignal) =>
    get<Envelope<ApiMonitorRow[]>>('/monitor', { symbols: symbols.join(',') }, signal),

  profile: (id: string, signal?: AbortSignal) =>
    get<Envelope<ApiProfile>>(`/securities/${encodeURIComponent(id)}/profile`, {}, signal),

  financials: (id: string, period: FinancialPeriod, limit: number, signal?: AbortSignal) =>
    get<Envelope<ApiFinancials>>(
      `/securities/${encodeURIComponent(id)}/financials`,
      { period, limit },
      signal,
    ),

  intraday: (id: string, interval: IntradayInterval, days: number, signal?: AbortSignal) =>
    get<Envelope<ApiIntraday>>(
      `/securities/${encodeURIComponent(id)}/intraday`,
      { interval, days },
      signal,
    ),

  management: (id: string, signal?: AbortSignal) =>
    get<Envelope<ApiManagement>>(`/securities/${encodeURIComponent(id)}/management`, {}, signal),

  dividends: (id: string, signal?: AbortSignal) =>
    get<Envelope<ApiDividends>>(`/securities/${encodeURIComponent(id)}/dividends`, {}, signal),

  filings: (id: string, limit = 1000, signal?: AbortSignal) =>
    get<Envelope<ApiFilings>>(`/securities/${encodeURIComponent(id)}/filings`, { limit }, signal),

  closes: (symbols: string[], days: number, signal?: AbortSignal) =>
    get<Envelope<ApiCloseSeries[]>>('/closes', { symbols: symbols.join(','), days }, signal),

  status: (signal?: AbortSignal) => get<Envelope<ApiStatus>>('/status', {}, signal),

  crypto: (signal?: AbortSignal) => get<Envelope<ApiCrypto>>('/crypto', {}, signal),

  commodities: (signal?: AbortSignal) => get<Envelope<ApiCommodities>>('/commodities', {}, signal),

  countries: (signal?: AbortSignal) =>
    get<Envelope<ApiCountry[]> & { indicators: ApiIndicatorMeta[] }>('/countries', {}, signal),

  country: (code: string, signal?: AbortSignal) =>
    get<Envelope<ApiCountryDetail>>(`/countries/${encodeURIComponent(code)}`, {}, signal),

  snapshot: (market: string, signal?: AbortSignal) =>
    get<Envelope<{ market: string; as_of: string | null; rows: ApiSnapshotRow[] }>>(
      '/snapshot',
      { market },
      signal,
    ),

  movers: (
    params: { market: string; sort: MoverSort; limit?: number; minValue?: number },
    signal?: AbortSignal,
  ) =>
    get<Envelope<ApiMonitorRow[]>>(
      '/movers',
      {
        market: params.market,
        sort: params.sort,
        limit: params.limit,
        min_value: params.minValue,
      },
      signal,
    ),
};
