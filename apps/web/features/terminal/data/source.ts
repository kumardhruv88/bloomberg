/**
 * Market-data source abstraction. Views depend on this interface, never on the API or
 * the sample universe directly, so the terminal works online (live API) and offline (sample).
 */
import type { AssetClass, Market, SecurityRef } from '@kuber/core';
import { ApiError, api, type ApiSecurity } from '@/lib/api/client';
import {
  SAMPLE_SOURCE,
  UNIVERSE,
  findSecurity,
  sampleBars,
  securityLabel,
  type SampleSecurity,
} from './sample';

export type DataMode = 'live' | 'sample';

export interface SecurityInfo {
  id: string;
  ticker: string;
  market?: Market;
  assetClass: AssetClass;
  name: string;
  exchange?: string;
  currency: string;
  display: string;
  isin?: string;
  cik?: number;
  region?: string;
  /** Extra profile fields only the sample universe carries today (description, sector...). */
  profile?: SampleSecurity;
}

export interface Bar {
  time: string; // YYYY-MM-DD
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number | null;
}

export interface SeriesResult {
  bars: Bar[];
  source: string;
  asOf: string | null;
  note?: string;
}

export interface DataSource {
  mode: DataMode;
  search(query: string, limit?: number): Promise<SecurityInfo[]>;
  resolve(ref: SecurityRef): Promise<SecurityInfo | null>;
  bars(info: SecurityInfo, limit?: number): Promise<SeriesResult>;
}

/** Command-line form of a security: "TCS IN", "BTCUSD CRYPTO". */
export function commandRef(info: SecurityInfo): string {
  return info.assetClass === 'EQUITY' ? info.display : `${info.display} ${info.assetClass}`;
}

// ── Live (API) ────────────────────────────────────────────────────────────────

function fromApi(s: ApiSecurity): SecurityInfo {
  return {
    id: s.security_id,
    ticker: s.ticker,
    ...(s.market ? { market: s.market as Market } : {}),
    assetClass: s.asset_class.toUpperCase() as AssetClass,
    name: s.name,
    ...(s.exchange ? { exchange: s.exchange } : {}),
    currency: s.currency,
    display: s.display,
    ...(s.isin ? { isin: s.isin } : {}),
    ...(s.cik ? { cik: s.cik } : {}),
    ...(s.region ? { region: s.region } : {}),
  };
}

export const liveSource: DataSource = {
  mode: 'live',
  async search(query, limit = 8) {
    const res = await api.search(query, limit);
    return res.data.map(fromApi);
  },
  async resolve(ref) {
    try {
      const res = await api.resolve(ref.ticker, ref.market, ref.assetClass?.toLowerCase());
      return fromApi(res.data);
    } catch (err) {
      if (err instanceof ApiError && err.status === 404) return null;
      throw err;
    }
  },
  async bars(info, limit = 1000) {
    const res = await api.bars(info.id, limit);
    return {
      bars: res.data.map((b) => ({ ...b, time: b.date })),
      source: res.meta.source,
      asOf: res.meta.as_of,
      ...(res.meta.note ? { note: res.meta.note } : {}),
    };
  },
};

// ── Sample (offline) ──────────────────────────────────────────────────────────

function fromSample(s: SampleSecurity): SecurityInfo {
  return {
    id: `sample:${s.ticker}`,
    ticker: s.ticker,
    ...(s.market ? { market: s.market } : {}),
    assetClass: s.assetClass,
    name: s.name,
    exchange: s.exchange,
    currency: s.currency,
    display: securityLabel(s),
    ...(s.region ? { region: s.region } : {}),
    profile: s,
  };
}

export const sampleSource: DataSource = {
  mode: 'sample',
  async search(query, limit = 8) {
    const q = query.trim().toUpperCase();
    const [ticker, market] = q.split(/\s+/);
    if (!ticker) return [];
    const scored = UNIVERSE.filter((s) => !market || s.market === market)
      .map((s) => {
        const name = s.name.toUpperCase();
        const score =
          s.ticker === ticker ? 100 : s.ticker.startsWith(ticker) ? 80 : name.includes(q) ? 40 : 0;
        return { s, score };
      })
      .filter((x) => x.score > 0)
      .sort((a, b) => b.score - a.score);
    return scored.slice(0, limit).map((x) => fromSample(x.s));
  },
  async resolve(ref) {
    const s = findSecurity(ref);
    return s ? fromSample(s) : null;
  },
  async bars(info, limit = 1000) {
    const s =
      info.profile ??
      findSecurity({ ticker: info.ticker, ...(info.market ? { market: info.market } : {}) });
    const bars = s ? sampleBars(s).slice(-limit) : [];
    return {
      bars,
      source: SAMPLE_SOURCE,
      asOf: bars.at(-1)?.time ?? null,
      note: 'Synthetic history',
    };
  },
};

export function sourceFor(mode: DataMode): DataSource {
  return mode === 'live' ? liveSource : sampleSource;
}

// ── Derived values ────────────────────────────────────────────────────────────

export interface DerivedQuote {
  last: number;
  prevClose: number | null;
  change: number | null;
  changePct: number | null;
  open: number;
  high: number;
  low: number;
  volume: number | null;
  asOf: string;
  high52: number;
  low52: number;
  avgVolume20: number | null;
}

/** Quote statistics derived from daily bars (end-of-day). */
export function deriveQuote(bars: Bar[]): DerivedQuote | null {
  const last = bars.at(-1);
  if (!last) return null;
  const prev = bars.at(-2);
  const year = bars.slice(-252);
  const vols = bars
    .slice(-20)
    .map((b) => b.volume)
    .filter((v): v is number => v !== null);
  const change = prev ? last.close - prev.close : null;
  return {
    last: last.close,
    prevClose: prev?.close ?? null,
    change,
    changePct: prev && change !== null ? change / prev.close : null,
    open: last.open,
    high: last.high,
    low: last.low,
    volume: last.volume,
    asOf: last.time,
    high52: Math.max(...year.map((b) => b.high)),
    low52: Math.min(...year.map((b) => b.low)),
    avgVolume20: vols.length ? vols.reduce((a, b) => a + b, 0) / vols.length : null,
  };
}

export function priceDecimalsFor(info: Pick<SecurityInfo, 'assetClass'>, price?: number): number {
  if (info.assetClass === 'FX') return price !== undefined && price >= 10 ? 2 : 4;
  if (info.assetClass === 'GOVT') return 3;
  return 2;
}

export const numberSystemFor = (info: Pick<SecurityInfo, 'currency'>) =>
  info.currency === 'INR' ? ('indian' as const) : ('intl' as const);
