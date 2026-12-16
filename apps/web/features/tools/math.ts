/**
 * Calculator maths for /tools that is not already shared: "what if I had invested", inflation
 * adjustment and currency conversion. The loan and affordability sums live in
 * features/loans/math.ts and salary equivalence in features/rankings/rank.ts. Pure; tested in
 * math.test.ts.
 */

export interface Series {
  /** ISO dates, ascending. */
  dates: readonly string[];
  closes: readonly number[];
}

/** Index of the first point on or after `iso`, or -1. */
export function indexOnOrAfter(dates: readonly string[], iso: string): number {
  let lo = 0;
  let hi = dates.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (dates[mid]! < iso) lo = mid + 1;
    else hi = mid;
  }
  return lo < dates.length ? lo : -1;
}

/** Index of the last point on or before `iso`, or -1. */
export function indexOnOrBefore(dates: readonly string[], iso: string): number {
  const i = indexOnOrAfter(dates, iso);
  if (i === -1) return dates.length - 1;
  return dates[i] === iso ? i : i - 1;
}

/** `iso` moved back by whole years (29 February becomes 28 February). */
export function yearsBefore(iso: string, years: number): string {
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number) as [number, number, number];
  const day = m === 2 && d === 29 ? 28 : d;
  return `${String(y - years).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

export type Money = 'INR' | 'USD';

export interface InvestedResult {
  startDate: string;
  endDate: string;
  /** What the amount is worth at the end, in the currency it was invested in. */
  value: number;
  /** value / amount. */
  multiple: number;
  /** Compound yearly growth rate as a fraction. */
  cagr: number | null;
  /** Worst fall from a previous high along the way, as a negative fraction. */
  maxDrawdown: number;
  /** The fund's own move in dollars, as a fraction. */
  fundReturnUsd: number;
  /** How much the dollar rose against the rupee, as a fraction (rupee amounts only). */
  dollarMove: number | null;
  path: { date: string; value: number }[];
}

/**
 * The value of `amount` put into a fund priced in dollars on the first trading day on or after
 * `startIso`. A rupee amount is turned into dollars at that day's rate and back into rupees at
 * each later day's rate, so the result includes the currency's move. Price return only.
 */
export function invested({
  amount,
  money,
  fund,
  usdinr,
  startIso,
}: {
  amount: number;
  money: Money;
  fund: Series;
  /** Rupees per dollar, daily; required for rupee amounts. */
  usdinr?: Series;
  startIso: string;
}): InvestedResult | null {
  if (!(amount > 0) || fund.dates.length < 2) return null;
  const i0 = indexOnOrAfter(fund.dates, startIso);
  if (i0 < 0 || i0 >= fund.dates.length - 1) return null;
  const p0 = fund.closes[i0]!;
  if (!(p0 > 0)) return null;

  let fx0 = 1;
  if (money === 'INR') {
    if (!usdinr || usdinr.dates.length === 0) return null;
    // Only use a rate within a week of the start, so a short FX history cannot fake a result.
    const j = indexOnOrBefore(usdinr.dates, fund.dates[i0]!);
    if (j < 0 || daysBetween(usdinr.dates[j]!, fund.dates[i0]!) > 7) return null;
    fx0 = usdinr.closes[j]!;
  }

  const units = amount / fx0 / p0;
  const path: { date: string; value: number }[] = [];
  let j = 0;
  let peak = 0;
  let maxDrawdown = 0;
  for (let i = i0; i < fund.dates.length; i++) {
    const date = fund.dates[i]!;
    let fx = 1;
    if (money === 'INR') {
      while (j + 1 < usdinr!.dates.length && usdinr!.dates[j + 1]! <= date) j++;
      fx = usdinr!.dates[j]! <= date ? usdinr!.closes[j]! : fx0;
    }
    const value = units * fund.closes[i]! * fx;
    path.push({ date, value });
    peak = Math.max(peak, value);
    if (peak > 0) maxDrawdown = Math.min(maxDrawdown, value / peak - 1);
  }
  const last = path[path.length - 1]!;
  const years = daysBetween(path[0]!.date, last.date) / 365.25;
  const multiple = last.value / amount;
  const fxEnd = money === 'INR' ? last.value / (units * fund.closes[fund.closes.length - 1]!) : 1;
  return {
    startDate: path[0]!.date,
    endDate: last.date,
    value: last.value,
    multiple,
    cagr: years >= 0.95 ? multiple ** (1 / years) - 1 : null,
    maxDrawdown,
    fundReturnUsd: fund.closes[fund.closes.length - 1]! / p0 - 1,
    dollarMove: money === 'INR' ? fxEnd / fx0 - 1 : null,
    path,
  };
}

export function daysBetween(a: string, b: string): number {
  return Math.round((Date.parse(b.slice(0, 10)) - Date.parse(a.slice(0, 10))) / 86_400_000);
}

/**
 * Today's money in the starting year's money: divide by the prices' rise over the full
 * calendar years after the start. Years without an inflation reading are skipped and listed.
 */
export function deflate(
  value: number,
  inflationPct: Readonly<Record<number, number>>,
  fromYear: number,
  toYear: number,
): { real: number; factor: number; missing: number[] } {
  let factor = 1;
  const missing: number[] = [];
  for (let y = fromYear + 1; y <= toYear; y++) {
    const p = inflationPct[y];
    if (p == null || !Number.isFinite(p)) missing.push(y);
    else factor *= 1 + p / 100;
  }
  return { real: value / factor, factor, missing };
}

/**
 * Convert with rates quoted as units per dollar (USD = 1). Null when a currency is unknown.
 */
export function convert(
  amount: number,
  from: string,
  to: string,
  perUsd: Readonly<Record<string, number>>,
): number | null {
  const rate = (c: string) => (c === 'USD' ? 1 : perUsd[c]);
  const a = rate(from);
  const b = rate(to);
  if (!(amount >= 0) || !a || !b || !(a > 0) || !(b > 0)) return null;
  return (amount / a) * b;
}

/** A local amount sized to the economy: a round multiple of GDP per head, in local money. */
export function localDefault(
  gdpPerHeadUsd: number | null | undefined,
  perUsd: number,
  times: number,
) {
  const base = gdpPerHeadUsd && gdpPerHeadUsd > 0 ? gdpPerHeadUsd : 10_000;
  const v = base * times * perUsd;
  if (!(v > 0) || !Number.isFinite(v)) return 100_000;
  const p = 10 ** (Math.floor(Math.log10(v)) - 1);
  return Math.round(v / p) * p;
}
