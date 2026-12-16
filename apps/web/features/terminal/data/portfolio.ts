'use client';

import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { normaliseSymbol } from './watchlists';

/**
 * Portfolio (PRTU / PORT / RISK): holdings kept in this browser, and the maths on them.
 * Every function below is pure, so it is tested without a browser or the API.
 */

export interface Holding {
  /** Watchlist-style symbol: "TCS IN", "AAPL US", "BTCUSD". */
  symbol: string;
  quantity: number;
  /** Average cost per unit, in the security's own currency. Optional. */
  cost: number | null;
}

export const MAX_HOLDINGS = 100;
export const TRADING_DAYS = 252;
const EPS = 1e-9;

// ── Currency ─────────────────────────────────────────────────────────────────

/** Rates are units of each currency per 1 USD (as /v1/fx?base=USD returns them). */
export function convert(
  amount: number,
  from: string,
  to: string,
  perUsd: Record<string, number>,
): number | null {
  if (from === to) return amount;
  const f = from === 'USD' ? 1 : perUsd[from];
  const t = to === 'USD' ? 1 : perUsd[to];
  if (!f || !t) return null;
  return (amount / f) * t;
}

// ── Valuation ────────────────────────────────────────────────────────────────

export interface PricedHolding extends Holding {
  name: string;
  currency: string;
  assetClass: string;
  last: number | null;
  changePct: number | null;
}

export interface Position extends PricedHolding {
  /** In the base currency. Null when the price or FX rate is missing. */
  value: number | null;
  costValue: number | null;
  pnl: number | null;
  pnlPct: number | null;
  dayPnl: number | null;
  weight: number | null;
}

export interface Valuation {
  positions: Position[];
  value: number;
  costValue: number;
  pnl: number;
  dayPnl: number;
  /** Day change as a fraction of yesterday's value. */
  dayPct: number | null;
  /** Holdings left out of the totals (no price or no FX rate). */
  unpriced: string[];
}

export function value(
  holdings: PricedHolding[],
  base: string,
  perUsd: Record<string, number>,
): Valuation {
  const positions: Position[] = holdings.map((h) => {
    const local = h.last !== null ? h.last * h.quantity : null;
    const v = local !== null ? convert(local, h.currency, base, perUsd) : null;
    const c = h.cost !== null ? convert(h.cost * h.quantity, h.currency, base, perUsd) : null;
    const prevV =
      v !== null && h.changePct !== null && h.changePct > -1 ? v / (1 + h.changePct) : null;
    return {
      ...h,
      value: v,
      costValue: c,
      pnl: v !== null && c !== null ? v - c : null,
      pnlPct: v !== null && c ? v / c - 1 : null,
      dayPnl: v !== null && prevV !== null ? v - prevV : null,
      weight: null,
    };
  });
  const total = positions.reduce((s, p) => s + (p.value ?? 0), 0);
  for (const p of positions) p.weight = p.value !== null && total > 0 ? p.value / total : null;
  const dayPnl = positions.reduce((s, p) => s + (p.dayPnl ?? 0), 0);
  const costed = positions.filter((p) => p.pnl !== null);
  return {
    positions,
    value: total,
    costValue: costed.reduce((s, p) => s + p.costValue!, 0),
    pnl: costed.reduce((s, p) => s + p.pnl!, 0),
    dayPnl,
    dayPct: total - dayPnl > 0 ? dayPnl / (total - dayPnl) : null,
    unpriced: positions.filter((p) => p.value === null).map((p) => p.symbol),
  };
}

/** Sum of weights by a key (asset class, currency…), largest first. */
export function breakdown(
  positions: Position[],
  key: (p: Position) => string,
): { key: string; weight: number }[] {
  const out = new Map<string, number>();
  for (const p of positions)
    if (p.weight !== null) out.set(key(p), (out.get(key(p)) ?? 0) + p.weight);
  return [...out].map(([k, w]) => ({ key: k, weight: w })).sort((a, b) => b.weight - a.weight);
}

// ── History and risk ─────────────────────────────────────────────────────────

export interface Series {
  symbol: string;
  dates: string[];
  closes: number[];
}

/** Daily simple returns on the dates every series shares (each keeps its own calendar). */
export function alignedReturns(series: Series[]): { dates: string[]; returns: number[][] } {
  if (series.length === 0) return { dates: [], returns: [] };
  const maps = series.map((s) => new Map(s.dates.map((d, i) => [d, s.closes[i]!])));
  const common = series[0]!.dates.filter((d) => maps.every((m) => m.has(d)));
  const returns = series.map(() => [] as number[]);
  const dates: string[] = [];
  for (let i = 1; i < common.length; i++) {
    const prev = common[i - 1]!;
    const cur = common[i]!;
    let ok = true;
    const row: number[] = [];
    for (const m of maps) {
      const a = m.get(prev)!;
      const b = m.get(cur)!;
      if (!(a > 0)) ok = false;
      row.push(b / a - 1);
    }
    if (!ok) continue;
    dates.push(cur);
    row.forEach((r, k) => returns[k]!.push(r));
  }
  return { dates, returns };
}

/** Portfolio daily returns for fixed weights (today's mix, rebalanced daily). */
export function portfolioReturns(returns: number[][], weights: number[]): number[] {
  const n = returns[0]?.length ?? 0;
  const out: number[] = [];
  for (let t = 0; t < n; t++) {
    let r = 0;
    for (let k = 0; k < returns.length; k++) r += (weights[k] ?? 0) * returns[k]![t]!;
    out.push(r);
  }
  return out;
}

export function mean(xs: number[]): number {
  return xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0;
}

export function stdev(xs: number[]): number {
  if (xs.length < 2) return 0;
  const m = mean(xs);
  return Math.sqrt(xs.reduce((s, x) => s + (x - m) ** 2, 0) / (xs.length - 1));
}

export function covariance(a: number[], b: number[]): number {
  const n = Math.min(a.length, b.length);
  if (n < 2) return 0;
  const ma = mean(a.slice(0, n));
  const mb = mean(b.slice(0, n));
  let s = 0;
  for (let i = 0; i < n; i++) s += (a[i]! - ma) * (b[i]! - mb);
  return s / (n - 1);
}

/** Historical value at risk: the loss (positive fraction) not exceeded on `level` of days. */
export function historicalVaR(returns: number[], level = 0.95): number {
  if (returns.length === 0) return 0;
  const sorted = [...returns].sort((a, b) => a - b);
  // The best of the worst (1 - level) share of days. The epsilon stops 0.1 × 10 = 0.9999… from
  // rounding a day away.
  const idx = Math.max(0, Math.ceil((1 - level) * sorted.length - EPS) - 1);
  return Math.max(0, -sorted[Math.min(idx, sorted.length - 1)]!);
}

/** Expected shortfall: the average loss on the days worse than the VaR cut-off. */
export function expectedShortfall(returns: number[], level = 0.95): number {
  if (returns.length === 0) return 0;
  const sorted = [...returns].sort((a, b) => a - b);
  const n = Math.max(1, Math.floor((1 - level) * sorted.length + EPS));
  return Math.max(0, -mean(sorted.slice(0, n)));
}

/** Cumulative growth of 1 unit, and the worst peak-to-trough fall along the way. */
export function growth(returns: number[]): { path: number[]; maxDrawdown: number } {
  let v = 1;
  let peak = 1;
  let mdd = 0;
  const path: number[] = [];
  for (const r of returns) {
    v *= 1 + r;
    peak = Math.max(peak, v);
    mdd = Math.max(mdd, 1 - v / peak);
    path.push(v);
  }
  return { path, maxDrawdown: mdd };
}

export function beta(asset: number[], market: number[]): number | null {
  const v = covariance(market, market);
  return v > 0 ? covariance(asset, market) / v : null;
}

/** Each holding's share of portfolio variance (sums to 1). */
export function riskContributions(returns: number[][], weights: number[]): number[] {
  const port = portfolioReturns(returns, weights);
  const varP = covariance(port, port);
  if (!(varP > 0)) return weights.map(() => 0);
  return returns.map((r, k) => ((weights[k] ?? 0) * covariance(r, port)) / varP);
}

// ── Stress tests ─────────────────────────────────────────────────────────────

export interface Scenario {
  id: string;
  label: string;
  /** Shock (fraction) for a position, before currency effects. */
  shock: (p: Position) => number;
  /** Move of the base currency against each holding currency (fraction; +0.05 = holdings worth 5% more). */
  fx?: (currency: string, base: string) => number;
}

const isEquityLike = (p: Position) => ['EQUITY', 'ETF', 'INDEX'].includes(p.assetClass);

export const SCENARIOS: Scenario[] = [
  { id: 'eq10', label: 'Stocks fall 10%', shock: (p) => (isEquityLike(p) ? -0.1 : 0) },
  {
    id: 'eq20',
    label: 'Stocks fall 20% (bear market)',
    shock: (p) => (isEquityLike(p) ? -0.2 : 0),
  },
  {
    id: 'crypto40',
    label: 'Crypto falls 40%',
    shock: (p) => (p.assetClass === 'CRYPTO' ? -0.4 : 0),
  },
  {
    id: 'india15',
    label: 'Indian stocks fall 15%',
    shock: (p) => (isEquityLike(p) && p.currency === 'INR' ? -0.15 : 0),
  },
  {
    id: 'us15',
    label: 'US stocks fall 15%',
    shock: (p) => (isEquityLike(p) && p.currency === 'USD' ? -0.15 : 0),
  },
  {
    id: 'usd10',
    label: 'US dollar falls 10% against every currency',
    shock: () => 0,
    fx: (ccy, base) => (ccy === base ? 0 : ccy === 'USD' ? -0.1 : base === 'USD' ? 0.1 : 0),
  },
  {
    id: 'covid',
    label: 'March 2020 replay: stocks −30%, crypto −45%, gold −5%',
    shock: (p) =>
      p.assetClass === 'CRYPTO'
        ? -0.45
        : p.assetClass === 'CMDTY'
          ? -0.05
          : isEquityLike(p)
            ? -0.3
            : 0,
  },
];

export function stress(
  positions: Position[],
  scenario: Scenario,
  base: string,
): { loss: number; pct: number } {
  let total = 0;
  let change = 0;
  for (const p of positions) {
    if (p.value === null) continue;
    total += p.value;
    const after = p.value * (1 + scenario.shock(p)) * (1 + (scenario.fx?.(p.currency, base) ?? 0));
    change += after - p.value;
  }
  return { loss: change, pct: total > 0 ? change / total : 0 };
}

// ── Import / export ──────────────────────────────────────────────────────────

/** "symbol,quantity,cost" lines (header optional; cost optional). Returns holdings and errors. */
export function parseHoldingsCsv(text: string): { holdings: Holding[]; errors: string[] } {
  const holdings: Holding[] = [];
  const errors: string[] = [];
  text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
    .forEach((line, i) => {
      const cells = line.split(/[,;\t]/).map((c) => c.trim().replace(/^"|"$/g, ''));
      if (i === 0 && /symbol|ticker/i.test(cells[0] ?? '')) return;
      const symbol = normaliseSymbol(cells[0] ?? '');
      const quantity = Number((cells[1] ?? '').replace(/_/g, ''));
      const costRaw = (cells[2] ?? '').replace(/_/g, '');
      const cost = costRaw === '' ? null : Number(costRaw);
      if (
        !symbol ||
        !Number.isFinite(quantity) ||
        quantity <= 0 ||
        (cost !== null && !(cost >= 0))
      ) {
        errors.push(`Line ${i + 1}: “${line}”`);
        return;
      }
      holdings.push({ symbol, quantity, cost });
    });
  return { holdings, errors };
}

export function holdingsCsv(holdings: Holding[]): string {
  return [
    'symbol,quantity,cost',
    ...holdings.map((h) => `${h.symbol},${h.quantity},${h.cost ?? ''}`),
  ].join('\n');
}

/** Adds to a position (weighted-average cost) or creates it. */
export function mergeHolding(list: Holding[], h: Holding): Holding[] {
  const i = list.findIndex((x) => x.symbol === h.symbol);
  if (i < 0) return [...list, h].slice(0, MAX_HOLDINGS);
  const cur = list[i]!;
  const quantity = cur.quantity + h.quantity;
  const cost =
    cur.cost !== null && h.cost !== null
      ? (cur.cost * cur.quantity + h.cost * h.quantity) / quantity
      : (cur.cost ?? h.cost);
  return list.map((x, k) => (k === i ? { symbol: x.symbol, quantity, cost } : x));
}

// ── Store ────────────────────────────────────────────────────────────────────

interface PortfolioState {
  holdings: Holding[];
  base: 'INR' | 'USD';
  add: (h: Holding) => void;
  update: (symbol: string, patch: Partial<Omit<Holding, 'symbol'>>) => void;
  remove: (symbol: string) => void;
  replace: (holdings: Holding[]) => void;
  setBase: (base: 'INR' | 'USD') => void;
}

export const usePortfolio = create<PortfolioState>()(
  persist(
    (set) => ({
      holdings: [],
      base: 'INR',
      add: (h) => set((s) => ({ holdings: mergeHolding(s.holdings, h) })),
      update: (symbol, patch) =>
        set((s) => ({
          holdings: s.holdings.map((h) => (h.symbol === symbol ? { ...h, ...patch } : h)),
        })),
      remove: (symbol) => set((s) => ({ holdings: s.holdings.filter((h) => h.symbol !== symbol) })),
      replace: (holdings) => set({ holdings: holdings.slice(0, MAX_HOLDINGS) }),
      setBase: (base) => set({ base }),
    }),
    { name: 'kuber.portfolio.v1', storage: createJSONStorage(() => localStorage), version: 1 },
  ),
);
