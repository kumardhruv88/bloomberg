/**
 * Typed client for the KUBER REST API (docs/10-api-spec.md).
 * Base URL from NEXT_PUBLIC_API_URL (default http://localhost:8000/v1).
 */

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

async function get<T>(path: string, params: Params = {}, signal?: AbortSignal): Promise<T> {
  const url = new URL(API_BASE + path);
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== '') url.searchParams.set(k, String(v));
  }
  const res = await fetch(url, { signal, headers: { Accept: 'application/json' } });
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
