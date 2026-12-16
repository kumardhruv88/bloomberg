/**
 * Market-data source abstraction. Views depend on this interface, never on the API or
 * the sample universe directly, so the terminal works online (live API) and offline (sample).
 */
import type { AssetClass, Market, SecurityRef } from '@kuber/core';
import {
  ApiError,
  api,
  type ApiMeta,
  type ApiMonitorRow,
  type ApiSecurity,
  type MoverSort,
} from '@/lib/api/client';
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

/** One monitor line. Price fields are null when no prices are loaded for the security. */
export interface MonitorRow {
  info: SecurityInfo;
  last: number | null;
  prevClose: number | null;
  change: number | null;
  changePct: number | null;
  volume: number | null;
  tradedValue: number | null;
  high52: number | null;
  low52: number | null;
  spark: number[];
  asOf: string | null;
}

export interface MonitorResult {
  rows: MonitorRow[];
  source: string;
  asOf: string | null;
  note?: string;
}

export interface MoversQuery {
  market: Market;
  sort: MoverSort;
  limit?: number;
  /** Minimum traded value (close x volume) in local currency, to skip illiquid names. */
  minValue?: number;
}

export interface DataSource {
  mode: DataMode;
  search(query: string, limit?: number): Promise<SecurityInfo[]>;
  resolve(ref: SecurityRef): Promise<SecurityInfo | null>;
  bars(info: SecurityInfo, limit?: number): Promise<SeriesResult>;
  /** Monitor rows for terminal symbols ("RELIANCE IN", "NIFTY"), in request order. */
  monitor(symbols: string[]): Promise<MonitorResult>;
  movers(query: MoversQuery): Promise<MonitorResult>;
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

function rowFromApi(r: ApiMonitorRow): MonitorRow {
  return {
    info: fromApi({
      ...r,
      exchange: null,
      country: null,
      isin: null,
      cik: null,
      sector: null,
    }),
    last: r.last,
    prevClose: r.prev_close,
    change: r.change,
    changePct: r.change_pct,
    volume: r.volume,
    tradedValue: r.traded_value,
    high52: r.high52,
    low52: r.low52,
    spark: r.spark,
    asOf: r.as_of,
  };
}

function monitorResult(data: ApiMonitorRow[], meta: ApiMeta): MonitorResult {
  return {
    rows: data.map(rowFromApi),
    source: meta.source,
    asOf: meta.as_of,
    ...(meta.note ? { note: meta.note } : {}),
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
  async monitor(symbols) {
    const res = await api.monitor(symbols);
    return monitorResult(res.data, res.meta);
  },
  async movers(query) {
    const res = await api.movers(query);
    return monitorResult(res.data, res.meta);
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
  async monitor(symbols) {
    const rows = symbols
      .map((sym) => {
        const [ticker = '', market] = sym.trim().toUpperCase().split(/\s+/);
        return findSecurity({ ticker, ...(market ? { market: market as Market } : {}) });
      })
      .filter((s): s is SampleSecurity => s !== undefined)
      .map(sampleRow);
    return { rows, source: SAMPLE_SOURCE, asOf: rows[0]?.asOf ?? null };
  },
  async movers({ market, sort, limit = 25 }) {
    const rows = UNIVERSE.filter((s) => s.assetClass === 'EQUITY' && s.market === market)
      .map(sampleRow)
      .sort((a, b) =>
        sort === 'active'
          ? (b.tradedValue ?? 0) - (a.tradedValue ?? 0)
          : sort === 'gainers'
            ? (b.changePct ?? 0) - (a.changePct ?? 0)
            : (a.changePct ?? 0) - (b.changePct ?? 0),
      );
    return {
      rows: rows.slice(0, limit),
      source: SAMPLE_SOURCE,
      asOf: rows[0]?.asOf ?? null,
      note: `${rows.length} sample ${market} equities`,
    };
  },
};

function sampleRow(s: SampleSecurity): MonitorRow {
  const bars = sampleBars(s);
  const change = s.price - s.prevClose;
  return {
    info: fromSample(s),
    last: s.price,
    prevClose: s.prevClose,
    change,
    changePct: change / s.prevClose,
    volume: s.volume ?? null,
    tradedValue: s.volume !== undefined ? s.volume * s.price : null,
    high52: s.high52,
    low52: s.low52,
    spark: bars.slice(-30).map((b) => b.close),
    asOf: bars.at(-1)?.time ?? null,
  };
}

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
