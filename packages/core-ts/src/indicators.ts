/** Technical indicators over close prices. Output aligns with input; warm-up values are null. */

export function sma(values: readonly number[], period: number): (number | null)[] {
  if (period < 1) throw new Error('period must be >= 1');
  const out: (number | null)[] = new Array(values.length).fill(null);
  let sum = 0;
  for (let i = 0; i < values.length; i++) {
    sum += values[i]!;
    if (i >= period) sum -= values[i - period]!;
    if (i >= period - 1) out[i] = sum / period;
  }
  return out;
}

export function ema(values: readonly number[], period: number): (number | null)[] {
  if (period < 1) throw new Error('period must be >= 1');
  const out: (number | null)[] = new Array(values.length).fill(null);
  if (values.length < period) return out;
  const k = 2 / (period + 1);
  let prev = values.slice(0, period).reduce((a, b) => a + b, 0) / period;
  out[period - 1] = prev;
  for (let i = period; i < values.length; i++) {
    prev = values[i]! * k + prev * (1 - k);
    out[i] = prev;
  }
  return out;
}

/** Wilder's RSI. */
export function rsi(values: readonly number[], period = 14): (number | null)[] {
  const out: (number | null)[] = new Array(values.length).fill(null);
  if (values.length <= period) return out;
  let gain = 0;
  let loss = 0;
  for (let i = 1; i <= period; i++) {
    const d = values[i]! - values[i - 1]!;
    if (d >= 0) gain += d;
    else loss -= d;
  }
  gain /= period;
  loss /= period;
  out[period] = loss === 0 ? 100 : 100 - 100 / (1 + gain / loss);
  for (let i = period + 1; i < values.length; i++) {
    const d = values[i]! - values[i - 1]!;
    gain = (gain * (period - 1) + Math.max(d, 0)) / period;
    loss = (loss * (period - 1) + Math.max(-d, 0)) / period;
    out[i] = loss === 0 ? 100 : 100 - 100 / (1 + gain / loss);
  }
  return out;
}

/** Simple return between first and last value as a fraction. */
export function periodReturn(values: readonly number[]): number | null {
  const first = values[0];
  const last = values.at(-1);
  if (first === undefined || last === undefined || first === 0) return null;
  return last / first - 1;
}

/** MACD (12, 26, 9 by default): line = EMA(fast) − EMA(slow), signal = EMA(line), histogram. */
export function macd(
  values: readonly number[],
  fast = 12,
  slow = 26,
  signalPeriod = 9,
): { line: (number | null)[]; signal: (number | null)[]; histogram: (number | null)[] } {
  const f = ema(values, fast);
  const s = ema(values, slow);
  const line = values.map((_, i) => (f[i] != null && s[i] != null ? f[i]! - s[i]! : null));
  const start = line.findIndex((v) => v !== null);
  const signal: (number | null)[] = new Array(values.length).fill(null);
  if (start >= 0) {
    const tail = ema(line.slice(start) as number[], signalPeriod);
    tail.forEach((v, i) => (signal[start + i] = v));
  }
  const histogram = line.map((v, i) => (v !== null && signal[i] != null ? v - signal[i]! : null));
  return { line, signal, histogram };
}

/** Population standard deviation. */
export function stdev(values: readonly number[]): number | null {
  if (values.length === 0) return null;
  const mean = values.reduce((a, b) => a + b, 0) / values.length;
  return Math.sqrt(values.reduce((a, b) => a + (b - mean) ** 2, 0) / values.length);
}

/** Bollinger bands: SMA(period) ± k standard deviations. */
export function bollinger(
  values: readonly number[],
  period = 20,
  k = 2,
): { middle: (number | null)[]; upper: (number | null)[]; lower: (number | null)[] } {
  const middle = sma(values, period);
  const upper: (number | null)[] = new Array(values.length).fill(null);
  const lower: (number | null)[] = new Array(values.length).fill(null);
  for (let i = period - 1; i < values.length; i++) {
    const sd = stdev(values.slice(i - period + 1, i + 1))!;
    upper[i] = middle[i]! + k * sd;
    lower[i] = middle[i]! - k * sd;
  }
  return { middle, upper, lower };
}

export interface HLC {
  high: number;
  low: number;
  close: number;
}

/** Average true range (Wilder smoothing). */
export function atr(bars: readonly HLC[], period = 14): (number | null)[] {
  const out: (number | null)[] = new Array(bars.length).fill(null);
  if (bars.length <= period) return out;
  const tr = bars.map((b, i) => {
    const prev = bars[i - 1];
    if (!prev) return b.high - b.low;
    return Math.max(b.high - b.low, Math.abs(b.high - prev.close), Math.abs(b.low - prev.close));
  });
  let avg = tr.slice(1, period + 1).reduce((a, b) => a + b, 0) / period;
  out[period] = avg;
  for (let i = period + 1; i < bars.length; i++) {
    avg = (avg * (period - 1) + tr[i]!) / period;
    out[i] = avg;
  }
  return out;
}

/** Simple daily returns: r[i] = v[i] / v[i-1] − 1 (length n − 1). */
export function returns(values: readonly number[]): number[] {
  const out: number[] = [];
  for (let i = 1; i < values.length; i++) out.push(values[i]! / values[i - 1]! - 1);
  return out;
}

/** Annualised volatility of daily returns (default 252 periods a year). */
export function annualizedVol(values: readonly number[], periodsPerYear = 252): number | null {
  const r = returns(values);
  if (r.length < 2) return null;
  return stdev(r)! * Math.sqrt(periodsPerYear);
}

/** Largest peak-to-trough decline as a negative fraction (0 when never below a prior peak). */
export function maxDrawdown(values: readonly number[]): number | null {
  if (values.length === 0) return null;
  let peak = values[0]!;
  let worst = 0;
  for (const v of values) {
    peak = Math.max(peak, v);
    worst = Math.min(worst, v / peak - 1);
  }
  return worst;
}

/** Pearson correlation of two equal-length series; null when undefined. */
export function correlation(a: readonly number[], b: readonly number[]): number | null {
  const n = Math.min(a.length, b.length);
  if (n < 3) return null;
  let ma = 0;
  let mb = 0;
  for (let i = 0; i < n; i++) {
    ma += a[i]!;
    mb += b[i]!;
  }
  ma /= n;
  mb /= n;
  let cov = 0;
  let va = 0;
  let vb = 0;
  for (let i = 0; i < n; i++) {
    const da = a[i]! - ma;
    const db = b[i]! - mb;
    cov += da * db;
    va += da * da;
    vb += db * db;
  }
  return va === 0 || vb === 0 ? null : cov / Math.sqrt(va * vb);
}

/**
 * Align date-keyed series on their common dates (e.g. NSE stocks vs 24/7 crypto) and return
 * the aligned values per series, oldest first.
 */
export function alignOnDates(
  series: readonly { dates: readonly string[]; values: readonly number[] }[],
): { dates: string[]; values: number[][] } {
  if (series.length === 0) return { dates: [], values: [] };
  const maps = series.map((s) => new Map(s.dates.map((d, i) => [d, s.values[i]!])));
  const dates = [...maps[0]!.keys()].filter((d) => maps.every((m) => m.has(d))).sort();
  return { dates, values: maps.map((m) => dates.map((d) => m.get(d)!)) };
}
