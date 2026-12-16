/**
 * Markets page logic: returns by period, the heatmap colour scale, sorting, summaries and the
 * words for currency moves. Pure functions, tested in board.test.ts.
 *
 * Units: country-market change and returns, FX monitor changes and metal changes are FRACTIONS
 * (0.012 = +1.2%). CoinGecko changes are PERCENT and are divided by 100 at the edge.
 */

import type { ApiCountryMarket } from '@/lib/api/site';

export type Period = 'day' | 'month' | 'ytd' | 'year';

export const PERIODS: readonly { key: Period; label: string; words: string }[] = [
  { key: 'day', label: 'Today', words: 'today' },
  { key: 'month', label: '1 month', words: 'over the past month' },
  { key: 'ytd', label: 'This year', words: 'since 1 January' },
  { key: 'year', label: '1 year', words: 'over the past year' },
];

export function periodReturn(m: ApiCountryMarket, p: Period): number | null {
  const v =
    p === 'day'
      ? m.change_pct
      : p === 'month'
        ? m.return_1m
        : p === 'ytd'
          ? m.return_ytd
          : m.return_1y;
  return v == null || !Number.isFinite(v) ? null : v;
}

/** Best first (or worst first with `asc`); missing values last, ties by name. */
export function rankMarkets(
  markets: readonly ApiCountryMarket[],
  p: Period,
  dir: 'desc' | 'asc' = 'desc',
): ApiCountryMarket[] {
  const sign = dir === 'desc' ? -1 : 1;
  return [...markets].sort((a, b) => {
    const x = periodReturn(a, p);
    const y = periodReturn(b, p);
    if (x == null && y == null) return a.name.localeCompare(b.name);
    if (x == null) return 1;
    if (y == null) return -1;
    return sign * (x - y) || a.name.localeCompare(b.name);
  });
}

export interface MarketSummary {
  count: number;
  up: number;
  down: number;
  best: { market: ApiCountryMarket; value: number } | null;
  worst: { market: ApiCountryMarket; value: number } | null;
  median: number | null;
}

export function summarise(markets: readonly ApiCountryMarket[], p: Period): MarketSummary {
  const withValue = rankMarkets(markets, p).filter((m) => periodReturn(m, p) != null);
  const values = withValue.map((m) => periodReturn(m, p)!);
  const n = values.length;
  const sorted = [...values].sort((a, b) => a - b);
  const median =
    n === 0 ? null : n % 2 ? sorted[(n - 1) / 2]! : (sorted[n / 2 - 1]! + sorted[n / 2]!) / 2;
  return {
    count: n,
    up: values.filter((v) => v > 0).length,
    down: values.filter((v) => v < 0).length,
    best: n ? { market: withValue[0]!, value: values[0]! } : null,
    worst: n ? { market: withValue[n - 1]!, value: values[n - 1]! } : null,
    median,
  };
}

/** The newest as-of date among the markets (ISO date), for the source line. */
export function latestAsOf(markets: readonly { as_of: string | null }[]): string | null {
  let best: string | null = null;
  for (const m of markets) if (m.as_of && (!best || m.as_of > best)) best = m.as_of;
  return best ? best.slice(0, 10) : null;
}

// ── heatmap colour ────────────────────────────────────────────────────────────

/** Smallest full-strength move per period, so a quiet day is not painted as a crash. */
const FLOOR: Record<Period, number> = { day: 0.015, month: 0.05, ytd: 0.1, year: 0.15 };

/**
 * The move that gets full colour: the 90th percentile of absolute moves, so one outlier does
 * not wash out every other tile, and never less than the period's floor.
 */
export function heatScale(values: readonly (number | null)[], p: Period): number {
  const abs = values
    .filter((v): v is number => v != null && Number.isFinite(v))
    .map(Math.abs)
    .sort((a, b) => a - b);
  if (!abs.length) return FLOOR[p];
  const p90 = abs[Math.min(abs.length - 1, Math.floor(abs.length * 0.9))]!;
  return Math.max(FLOOR[p], p90);
}

const CORAL = [208, 84, 74] as const;
const MIST = [238, 242, 239] as const;
const LEAF = [22, 136, 74] as const;

function mix(a: readonly number[], b: readonly number[], t: number): string {
  const c = a.map((x, i) => Math.round(x + (b[i]! - x) * t));
  return `rgb(${c[0]}, ${c[1]}, ${c[2]})`;
}

/** Diverging fill (coral, mist, leaf) and a readable text colour for a move. */
export function heatColor(
  v: number | null,
  scale: number,
): { fill: string; ink: 'light' | 'dark' } {
  if (v == null || !Number.isFinite(v) || !(scale > 0))
    return { fill: mix(MIST, MIST, 0), ink: 'dark' };
  const t = Math.max(-1, Math.min(1, v / scale));
  // Ease so small moves stay pale and big ones read clearly.
  const k = Math.sqrt(Math.abs(t));
  return {
    fill: t >= 0 ? mix(MIST, LEAF, k) : mix(MIST, CORAL, k),
    ink: k > 0.62 ? 'light' : 'dark',
  };
}

// ── ranges and prices ─────────────────────────────────────────────────────────

/** Where a price sits in its 52-week range, 0 (low) to 1 (high); null without a range. */
export function rangePosition(
  price: number | null | undefined,
  low: number | null | undefined,
  high: number | null | undefined,
): number | null {
  if (price == null || low == null || high == null || !(high > low)) return null;
  return Math.max(0, Math.min(1, (price - low) / (high - low)));
}

/** Price with sensible precision: big numbers whole, small ones to four significant figures. */
export function fmtPrice(v: number | null | undefined, prefix = '$'): string {
  if (v == null || !Number.isFinite(v)) return '—';
  const a = Math.abs(v);
  const sign = v < 0 ? '−' : '';
  const body =
    a >= 1000
      ? a.toLocaleString('en-US', { maximumFractionDigits: 0 })
      : a >= 1
        ? a.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
        : a === 0
          ? '0'
          : a.toPrecision(4);
  return `${sign}${prefix}${body}`;
}

/** Large dollar amounts: $2.41T, $812.3B, $45.0M. */
export function fmtBig(v: number | null | undefined): string {
  if (v == null || !Number.isFinite(v)) return '—';
  const a = Math.abs(v);
  if (a >= 1e12) return `$${(a / 1e12).toFixed(2)}T`;
  if (a >= 1e9) return `$${(a / 1e9).toFixed(1)}B`;
  if (a >= 1e6) return `$${(a / 1e6).toFixed(1)}M`;
  return fmtPrice(a);
}

// ── currencies ────────────────────────────────────────────────────────────────

const CCY: Record<string, string> = {
  USD: 'US dollar',
  INR: 'rupee',
  EUR: 'euro',
  GBP: 'pound',
  JPY: 'yen',
  CNY: 'yuan',
  AUD: 'Australian dollar',
  CAD: 'Canadian dollar',
  CHF: 'Swiss franc',
};

const PLURAL: Record<string, string> = {
  INR: 'rupees',
  USD: 'dollars',
  EUR: 'euros',
  GBP: 'pounds',
  JPY: 'yen',
  CNY: 'yuan',
  AUD: 'Australian dollars',
  CAD: 'Canadian dollars',
  CHF: 'Swiss francs',
};

/** "USDINR" → base and quote; null when it is not a six-letter pair. */
export function splitPair(pair: string): { base: string; quote: string } | null {
  const p = pair.replace(/[^A-Za-z]/g, '').toUpperCase();
  return p.length === 6 ? { base: p.slice(0, 3), quote: p.slice(3) } : null;
}

/** "US dollar in rupees". */
export function pairName(pair: string): string {
  const s = splitPair(pair);
  if (!s) return pair;
  const base = CCY[s.base] ?? s.base;
  const quote = PLURAL[s.quote] ?? s.quote;
  return `${base[0]!.toUpperCase()}${base.slice(1)} in ${quote}`;
}

/** What a move in the pair means for the currency that is not the dollar. */
export function pairMeaning(pair: string, change: number | null | undefined): string | null {
  const s = splitPair(pair);
  if (!s || change == null || !Number.isFinite(change) || change === 0) return null;
  const baseUp = change > 0;
  // The quote currency weakens when the base rises against it.
  if (s.base === 'USD') return `${CCY[s.quote] ?? s.quote} ${baseUp ? 'weaker' : 'stronger'}`;
  return `${CCY[s.base] ?? s.base} ${baseUp ? 'stronger' : 'weaker'}`;
}
