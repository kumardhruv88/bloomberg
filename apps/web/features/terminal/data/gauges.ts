/** Series maths for SPRD and FEAR (pure): derived spreads, changes and percentiles. */

export interface DatedSeries {
  dates: string[];
  values: number[];
}

/** a − b on the dates both have. */
export function diffSeries(a: DatedSeries, b: DatedSeries): DatedSeries {
  const bm = new Map(b.dates.map((d, i) => [d, b.values[i]!]));
  const out: DatedSeries = { dates: [], values: [] };
  a.dates.forEach((d, i) => {
    const bv = bm.get(d);
    if (bv !== undefined) {
      out.dates.push(d);
      out.values.push(a.values[i]! - bv);
    }
  });
  return out;
}

function shift(iso: string, days: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - days);
  return d.toISOString().slice(0, 10);
}

/** The last value on or before `days` before the latest date. */
export function valueAgo(s: DatedSeries, days: number): number | null {
  const last = s.dates.at(-1);
  if (!last) return null;
  const target = shift(last, days);
  for (let i = s.dates.length - 1; i >= 0; i--) if (s.dates[i]! <= target) return s.values[i]!;
  return null;
}

/** Values from the last `years` years. */
export function lastYears(s: DatedSeries, years: number): DatedSeries {
  const last = s.dates.at(-1);
  if (!last || years <= 0) return s;
  const from = shift(last, Math.round(years * 365.25));
  const i = s.dates.findIndex((d) => d >= from);
  return i < 0 ? { dates: [], values: [] } : { dates: s.dates.slice(i), values: s.values.slice(i) };
}

/** Share of values at or below v (0–1). */
export function percentileOf(values: readonly number[], v: number): number {
  if (values.length === 0) return NaN;
  return values.filter((x) => x <= v).length / values.length;
}

export type StressLevel = 'Calm' | 'Normal' | 'Elevated' | 'Stressed';

/** Average stress percentile (0–1) → a plain-language level. */
export function stressLevel(p: number): StressLevel {
  if (p < 0.25) return 'Calm';
  if (p < 0.6) return 'Normal';
  if (p < 0.85) return 'Elevated';
  return 'Stressed';
}
