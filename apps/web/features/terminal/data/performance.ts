/** Return maths for SEAG, PERF and BETA. Pure; returns are fractions (0.012 = +1.2%). */
import { alignOnDates, correlation } from '@kuber/core';

export interface Close {
  time: string; // YYYY-MM-DD, ascending
  close: number;
}

export interface YearRow {
  year: number;
  /** January first. Null when there is no price before the month to measure from. */
  months: (number | null)[];
  total: number | null;
  /** The year's total covers part of the year only. */
  partial: boolean;
}

/** Last close of each month, keyed YYYY-MM. */
function monthEnds(bars: readonly Close[]): [string, number][] {
  const ends = new Map<string, number>();
  for (const b of bars) ends.set(b.time.slice(0, 7), b.close);
  return [...ends];
}

export function monthlyReturns(bars: readonly Close[]): YearRow[] {
  const ends = monthEnds(bars);
  const years = new Map<number, (number | null)[]>();
  ends.forEach(([key, close], i) => {
    const year = Number(key.slice(0, 4));
    const months = years.get(year) ?? Array<number | null>(12).fill(null);
    const prev = ends[i - 1]?.[1];
    months[Number(key.slice(5)) - 1] = prev ? close / prev - 1 : null;
    years.set(year, months);
  });
  return [...years]
    .map(([year, months]) => {
      const known = months.filter((m): m is number => m !== null);
      return {
        year,
        months,
        total: known.length ? known.reduce((p, m) => p * (1 + m), 1) - 1 : null,
        partial: known.length < 12,
      };
    })
    .sort((a, b) => b.year - a.year);
}

export interface MonthStat {
  average: number | null;
  /** Share of years in which the month rose. */
  up: number | null;
  count: number;
}

/** Average and hit rate of each calendar month. `skip` (YYYY-MM) leaves out a month in progress. */
export function monthStats(rows: readonly YearRow[], skip?: string): MonthStat[] {
  return Array.from({ length: 12 }, (_, m) => {
    const values = rows
      .filter((r) => `${r.year}-${String(m + 1).padStart(2, '0')}` !== skip)
      .map((r) => r.months[m])
      .filter((v): v is number => v != null);
    if (!values.length) return { average: null, up: null, count: 0 };
    return {
      average: values.reduce((a, b) => a + b, 0) / values.length,
      up: values.filter((v) => v > 0).length / values.length,
      count: values.length,
    };
  });
}

export const PERIODS = [
  { key: '1W', days: 7 },
  { key: '1M', months: 1 },
  { key: '3M', months: 3 },
  { key: '6M', months: 6 },
  { key: 'YTD' },
  { key: '1Y', months: 12 },
  { key: '3Y', months: 36 },
  { key: '5Y', months: 60 },
  { key: '10Y', months: 120 },
] as const;

function startOf(last: string, p: { key: string; days?: number; months?: number }): string {
  if (p.key === 'YTD') return `${Number(last.slice(0, 4)) - 1}-12-31`;
  const d = new Date(`${last}T00:00:00Z`);
  if (p.days) d.setUTCDate(d.getUTCDate() - p.days);
  else {
    const day = d.getUTCDate();
    d.setUTCDate(1);
    d.setUTCMonth(d.getUTCMonth() - p.months!);
    // 31 March less one month is the end of February, not 3 March.
    const end = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
    d.setUTCDate(Math.min(day, end));
  }
  return d.toISOString().slice(0, 10);
}

export interface PeriodReturn {
  key: string;
  from: string | null;
  total: number | null;
  /** Yearly rate, for periods over a year. */
  yearly: number | null;
}

/** Return from the last close on or before the start of each period. Null without that history. */
export function periodReturns(bars: readonly Close[]): PeriodReturn[] {
  const last = bars.at(-1);
  return PERIODS.map((p) => {
    const empty = { key: p.key, from: null, total: null, yearly: null };
    if (!last) return empty;
    const start = startOf(last.time, p);
    const base = bars[bars.findIndex((b) => b.time > start) - 1] ?? undefined;
    if (!base || !base.close) return empty;
    const total = last.close / base.close - 1;
    const years = 'months' in p && p.months > 12 ? p.months / 12 : null;
    return {
      key: p.key,
      from: base.time,
      total,
      yearly: years ? (1 + total) ** (1 / years) - 1 : null,
    };
  });
}

/** Fall from the highest close so far, at every close. */
export function drawdowns(bars: readonly Close[]): { time: string; value: number }[] {
  let peak = -Infinity;
  return bars.map((b) => {
    peak = Math.max(peak, b.close);
    return { time: b.time, value: b.close / peak - 1 };
  });
}

export interface Regression {
  beta: number;
  /** Weekly return left when the benchmark does not move. */
  alpha: number;
  r2: number;
  /** Standard error of beta. */
  error: number;
  points: { x: number; y: number; time: string }[];
}

/** Least-squares fit of weekly returns of `asset` on `benchmark`. Null below 20 shared weeks. */
export function regressWeekly(
  asset: { dates: string[]; closes: number[] },
  benchmark: { dates: string[]; closes: number[] },
): Regression | null {
  const shared = alignOnDates([
    { dates: asset.dates, values: asset.closes },
    { dates: benchmark.dates, values: benchmark.closes },
  ]);
  // Last shared close of each week; weeks start on Monday.
  const weeks = new Map<number, number>();
  shared.dates.forEach((d, i) => {
    weeks.set(Math.floor((Date.parse(`${d}T00:00:00Z`) / 86_400_000 + 3) / 7), i);
  });
  const at = [...weeks.values()];
  const [a, b] = shared.values;
  if (!a || !b || at.length < 21) return null;
  const points = at.slice(1).map((i, k) => ({
    x: b[i]! / b[at[k]!]! - 1,
    y: a[i]! / a[at[k]!]! - 1,
    time: shared.dates[i]!,
  }));
  const n = points.length;
  const mx = points.reduce((s, p) => s + p.x, 0) / n;
  const my = points.reduce((s, p) => s + p.y, 0) / n;
  const sxx = points.reduce((s, p) => s + (p.x - mx) ** 2, 0);
  if (!sxx) return null;
  const beta = points.reduce((s, p) => s + (p.x - mx) * (p.y - my), 0) / sxx;
  const alpha = my - beta * mx;
  const residual = points.reduce((s, p) => s + (p.y - alpha - beta * p.x) ** 2, 0);
  const r =
    correlation(
      points.map((p) => p.x),
      points.map((p) => p.y),
    ) ?? 0;
  return { beta, alpha, r2: r * r, error: Math.sqrt(residual / (n - 2) / sxx), points };
}
