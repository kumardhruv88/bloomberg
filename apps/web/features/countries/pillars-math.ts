/**
 * Pure helpers for the country-profile pillars (outlook, housing, loans, trade).
 * No React; unit-tested in pillars-math.test.ts.
 */

// ── loans ─────────────────────────────────────────────────────────────────────

export interface LoanResult {
  /** Monthly instalment (EMI). */
  monthly: number;
  totalPaid: number;
  totalInterest: number;
}

/**
 * Equated monthly instalment for a fixed-rate loan:
 * P·r·(1+r)ⁿ / ((1+r)ⁿ − 1), with r the monthly rate and n the number of months.
 * A zero rate repays the principal in equal parts. Invalid input gives null.
 */
export function emi(principal: number, annualRatePct: number, years: number): LoanResult | null {
  const n = Math.round(years * 12);
  if (!(principal > 0) || !(n > 0) || !Number.isFinite(annualRatePct) || annualRatePct < 0) {
    return null;
  }
  const r = annualRatePct / 100 / 12;
  const monthly = r === 0 ? principal / n : (principal * r * (1 + r) ** n) / ((1 + r) ** n - 1);
  const totalPaid = monthly * n;
  return { monthly, totalPaid, totalInterest: totalPaid - principal };
}

// ── outlook ───────────────────────────────────────────────────────────────────

export interface SeriesLike {
  years: number[];
  values: number[];
  is_forecast: boolean[];
}

export interface OutlookSummary {
  /** Latest actual (non-forecast) year and value. */
  lastActual: { year: number; value: number } | null;
  /** Average over the projection years. */
  forecastAvg: number | null;
  /** Average over the last `window` actual years. */
  pastAvg: number | null;
  /** Final projection year and value. */
  lastForecast: { year: number; value: number } | null;
  /** forecastAvg − pastAvg, in the series' unit. */
  shift: number | null;
}

const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);

export function summariseOutlook(s: SeriesLike, window = 5): OutlookSummary {
  const past: { year: number; value: number }[] = [];
  const fut: { year: number; value: number }[] = [];
  s.years.forEach((year, i) => {
    const value = s.values[i];
    if (value == null || !Number.isFinite(value)) return;
    (s.is_forecast[i] ? fut : past).push({ year, value });
  });
  const pastAvg = mean(past.slice(-window).map((p) => p.value));
  const forecastAvg = mean(fut.map((p) => p.value));
  return {
    lastActual: past.at(-1) ?? null,
    forecastAvg,
    pastAvg,
    lastForecast: fut.at(-1) ?? null,
    shift: pastAvg != null && forecastAvg != null ? forecastAvg - pastAvg : null,
  };
}

/**
 * Plain words for a projected shift, given whether higher is better.
 * `tolerance` is the change (in the series' unit) treated as "about the same".
 */
export function shiftWords(
  shift: number | null,
  better: 'higher' | 'lower' | 'neutral',
  tolerance = 0.3,
): { text: string; tone: 'good' | 'bad' | 'neutral' } {
  if (shift == null) return { text: 'No projection', tone: 'neutral' };
  if (Math.abs(shift) < tolerance)
    return { text: 'About the same as recent years', tone: 'neutral' };
  const up = shift > 0;
  const tone = better === 'neutral' ? 'neutral' : (better === 'higher') === up ? 'good' : 'bad';
  return { text: up ? 'Higher than recent years' : 'Lower than recent years', tone };
}

// ── housing ───────────────────────────────────────────────────────────────────

/** Cumulative % change between two index levels. */
export function pctChange(from: number | null | undefined, to: number | null | undefined) {
  if (from == null || to == null || from === 0) return null;
  return (to / from - 1) * 100;
}

/** Index levels rebased so the first non-null point = 100 (to compare nominal and real). */
export function rebase(values: readonly (number | null)[]): (number | null)[] {
  const first = values.find((v): v is number => v != null && v !== 0);
  if (first == null) return values.map(() => null);
  return values.map((v) => (v == null ? null : (v / first) * 100));
}

/** Last n points of parallel arrays. */
export function tail<T>(xs: readonly T[], n: number): T[] {
  return xs.slice(Math.max(0, xs.length - n));
}

// ── trade ─────────────────────────────────────────────────────────────────────

/**
 * Herfindahl–Hirschman index (0–1) in words. Thresholds follow the usual competition-policy
 * reading scaled to 0–1: below 0.15 diversified, 0.15–0.25 moderate, above 0.25 concentrated.
 */
export function hhiWords(hhi: number | null | undefined): string {
  if (hhi == null) return 'Not enough data';
  if (hhi < 0.15) return 'Diversified';
  if (hhi < 0.25) return 'Moderately concentrated';
  return 'Concentrated';
}

/** Rows summing beyond the shown ones, as "Everyone else". */
export function restShare(shares: readonly number[]): number {
  return Math.max(0, 1 - shares.reduce((a, b) => a + b, 0));
}
