/**
 * Realised volatility for VOLA: rolling windows and a volatility cone (pure functions).
 * Volatility is the annualised standard deviation of daily log returns.
 */

export const CONE_WINDOWS = [10, 21, 63, 126, 252] as const;

export function logReturns(closes: readonly number[]): number[] {
  const out: number[] = [];
  for (let i = 1; i < closes.length; i++) {
    const a = closes[i - 1]!;
    const b = closes[i]!;
    if (a > 0 && b > 0) out.push(Math.log(b / a));
  }
  return out;
}

/** Annualised volatility over each trailing window of `window` returns (aligned to the last one). */
export function rollingVol(returns: readonly number[], window: number, perYear = 252): number[] {
  if (window < 2 || returns.length < window) return [];
  const out: number[] = [];
  let sum = 0;
  let sq = 0;
  for (let i = 0; i < returns.length; i++) {
    sum += returns[i]!;
    sq += returns[i]! ** 2;
    if (i >= window) {
      sum -= returns[i - window]!;
      sq -= returns[i - window]! ** 2;
    }
    if (i >= window - 1) {
      const variance = Math.max(0, (sq - (sum * sum) / window) / (window - 1));
      out.push(Math.sqrt(variance * perYear));
    }
  }
  return out;
}

export function quantile(sorted: readonly number[], q: number): number {
  if (sorted.length === 0) return NaN;
  const pos = (sorted.length - 1) * q;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  return sorted[lo]! + (sorted[hi]! - sorted[lo]!) * (pos - lo);
}

export interface ConeRow {
  window: number;
  current: number;
  min: number;
  p25: number;
  median: number;
  p75: number;
  max: number;
  /** Where today sits in its own history, 0–1. */
  percentile: number;
}

/** For each window: today's volatility against the range it has had over the history given. */
export function volCone(
  returns: readonly number[],
  windows: readonly number[] = CONE_WINDOWS,
  perYear = 252,
): ConeRow[] {
  const rows: ConeRow[] = [];
  for (const w of windows) {
    const series = rollingVol(returns, w, perYear);
    if (series.length < 2) continue;
    const current = series.at(-1)!;
    const sorted = [...series].sort((a, b) => a - b);
    rows.push({
      window: w,
      current,
      min: sorted[0]!,
      p25: quantile(sorted, 0.25),
      median: quantile(sorted, 0.5),
      p75: quantile(sorted, 0.75),
      max: sorted.at(-1)!,
      percentile: sorted.filter((v) => v <= current).length / sorted.length,
    });
  }
  return rows;
}
