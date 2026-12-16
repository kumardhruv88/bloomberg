/**
 * Price maths for the playground's markets and companies views. Pure, tested in
 * market-math.test.ts. Each series keeps its own trading calendar (crypto trades every day,
 * Indian and US markets keep different holidays), so pairwise measures align on shared dates.
 */

export interface PriceSeries {
  dates: string[];
  closes: number[];
}

export interface SeriesStats {
  first: number;
  last: number;
  /** Total return over the window, as a fraction (0.12 = +12%). */
  change: number;
  /** Annualised volatility of daily returns, as a fraction. */
  vol: number | null;
  /** Deepest fall from a running peak, as a negative fraction. */
  maxDrawdown: number;
  /** Change over the window per unit of volatility; null when vol is 0 or unknown. */
  ratio: number | null;
}

/** Trading days a year: crypto and FX trade on weekends in this data, equities do not. */
export function periodsPerYear(assetClass: string): number {
  return assetClass === 'crypto' ? 365 : 252;
}

/** Values rebased so the first is 100. */
export function rebase(closes: readonly number[]): number[] {
  const base = closes.find((c) => c > 0);
  return base ? closes.map((c) => (c / base) * 100) : [];
}

export function dailyReturns(closes: readonly number[]): number[] {
  const out: number[] = [];
  for (let i = 1; i < closes.length; i++) {
    const a = closes[i - 1]!;
    const b = closes[i]!;
    if (a > 0 && Number.isFinite(b)) out.push(b / a - 1);
  }
  return out;
}

function mean(xs: readonly number[]): number {
  return xs.reduce((s, x) => s + x, 0) / xs.length;
}

function stdev(xs: readonly number[]): number {
  if (xs.length < 2) return 0;
  const m = mean(xs);
  return Math.sqrt(xs.reduce((s, x) => s + (x - m) ** 2, 0) / (xs.length - 1));
}

/** Running fall from the highest close so far, as fractions (0 at a new high). */
export function drawdowns(closes: readonly number[]): number[] {
  let peak = -Infinity;
  return closes.map((c) => {
    peak = Math.max(peak, c);
    return peak > 0 ? c / peak - 1 : 0;
  });
}

export function stats(closes: readonly number[], perYear = 252): SeriesStats | null {
  if (closes.length < 2 || !(closes[0]! > 0)) return null;
  const rets = dailyReturns(closes);
  const vol = rets.length >= 5 ? stdev(rets) * Math.sqrt(perYear) : null;
  const first = closes[0]!;
  const last = closes.at(-1)!;
  const change = last / first - 1;
  return {
    first,
    last,
    change,
    vol,
    maxDrawdown: Math.min(0, ...drawdowns(closes)),
    ratio: vol ? change / vol : null,
  };
}

/** Pearson correlation; null with fewer than 10 pairs or no variance. */
export function correlation(x: readonly number[], y: readonly number[]): number | null {
  const n = Math.min(x.length, y.length);
  if (n < 10) return null;
  const mx = mean(x.slice(0, n));
  const my = mean(y.slice(0, n));
  let sxy = 0;
  let sxx = 0;
  let syy = 0;
  for (let i = 0; i < n; i++) {
    const dx = x[i]! - mx;
    const dy = y[i]! - my;
    sxy += dx * dy;
    sxx += dx * dx;
    syy += dy * dy;
  }
  return sxx > 0 && syy > 0 ? sxy / Math.sqrt(sxx * syy) : null;
}

/** Daily returns of two series on the dates both traded. */
export function alignedReturns(a: PriceSeries, b: PriceSeries): [number[], number[]] {
  const bBy = new Map(b.dates.map((d, i) => [d, b.closes[i]!]));
  const pairs: [number, number][] = [];
  a.dates.forEach((d, i) => {
    const y = bBy.get(d);
    if (y !== undefined) pairs.push([a.closes[i]!, y]);
  });
  return [dailyReturns(pairs.map((p) => p[0])), dailyReturns(pairs.map((p) => p[1]))];
}

/** Symmetric matrix of return correlations, 1 on the diagonal. */
export function correlationMatrix(series: readonly PriceSeries[]): (number | null)[][] {
  return series.map((a, i) =>
    series.map((b, j) => {
      if (i === j) return 1;
      const [x, y] = alignedReturns(a, b);
      return correlation(x, y);
    }),
  );
}

/** Every k-th point (always keeping the last) so a long series fits a 3D scene or a sparkline. */
export function thin<T>(items: readonly T[], max: number): T[] {
  if (items.length <= max) return [...items];
  const step = (items.length - 1) / (max - 1);
  return Array.from({ length: max }, (_, i) => items[Math.round(i * step)]!);
}

/** Plain words for a correlation, for card text and screen readers. */
export function correlationWords(r: number | null): string {
  if (r == null) return 'not enough shared days';
  const a = Math.abs(r);
  const strength = a >= 0.7 ? 'strongly' : a >= 0.4 ? 'moderately' : a >= 0.15 ? 'weakly' : '';
  if (!strength) return 'move independently';
  return `${strength} ${r > 0 ? 'move together' : 'move in opposite directions'}`;
}
