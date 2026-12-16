/**
 * The rates board and the US Treasury curve: pure logic, unit-tested in board.test.ts.
 * All rates are percent (5.25 = 5.25%).
 */

import type { ApiCountryRates, ApiRatePoint } from '@/lib/api/site';

export type Scope = 'central' | 'all';

export const SCOPES: readonly { key: Scope; label: string }[] = [
  { key: 'central', label: 'Central-bank rates' },
  { key: 'all', label: 'Bank lending, all countries' },
];

export type SortKey =
  | 'name'
  | 'policy'
  | 'change'
  | 'yield'
  | 'cpi'
  | 'real'
  | 'lending'
  | 'real_interest'
  | 'spread'
  | 'credit';

/** Change in a monthly series over 12 months (latest minus the value 12 points earlier). */
export function change12m(p: ApiRatePoint | null | undefined): number | null {
  if (!p || p.values.length < 13) return null;
  const now = p.values.at(-1);
  const then = p.values.at(-13);
  return now == null || then == null ? null : now - then;
}

export function sortValue(r: ApiCountryRates, key: SortKey): number | null {
  switch (key) {
    case 'policy':
      return r.policy_rate?.value ?? null;
    case 'change':
      return change12m(r.policy_rate);
    case 'yield':
      return r.yield_10y?.value ?? null;
    case 'cpi':
      return r.cpi_yoy?.value ?? null;
    case 'real':
      return r.real_policy_rate;
    case 'lending':
      return r.lending_rate?.value ?? null;
    case 'real_interest':
      return r.real_interest?.value ?? null;
    case 'spread':
      return r.interest_spread?.value ?? null;
    case 'credit':
      return r.private_credit?.value ?? null;
    default:
      return null;
  }
}

/** Countries in scope: central-bank view needs a policy rate; the wide view needs a bank rate. */
export function inScope(rows: readonly ApiCountryRates[], scope: Scope): ApiCountryRates[] {
  return rows.filter((r) =>
    scope === 'central' ? r.policy_rate != null : r.lending_rate != null || r.real_interest != null,
  );
}

export function sortRates(
  rows: readonly ApiCountryRates[],
  key: SortKey,
  dir: 'asc' | 'desc',
): ApiCountryRates[] {
  const sign = dir === 'asc' ? 1 : -1;
  if (key === 'name') return rows.slice().sort((a, b) => sign * a.name.localeCompare(b.name));
  return rows.slice().sort((a, b) => {
    const x = sortValue(a, key);
    const y = sortValue(b, key);
    if (x == null && y == null) return a.name.localeCompare(b.name);
    if (x == null) return 1;
    if (y == null) return -1;
    return sign * (x - y) || a.name.localeCompare(b.name);
  });
}

/** Readings more than this many days apart are not compared (about six months). */
export const STALE_DAYS = 183;

export function daysBetween(a: string, b: string): number {
  return (
    Math.abs(
      Date.parse(`${a.slice(0, 10)}T00:00:00Z`) - Date.parse(`${b.slice(0, 10)}T00:00:00Z`),
    ) / 86_400_000
  );
}

/** True when `date` is more than STALE_DAYS before or after `ref`. */
export function isStale(date: string | null | undefined, ref: string | null | undefined): boolean {
  if (!date || !ref) return false;
  const d = daysBetween(date, ref);
  return !Number.isFinite(d) || d > STALE_DAYS;
}

export interface ScopeSummary {
  count: number;
  /** Policy rates higher than 12 months ago, lower, unchanged (±0.05 points). */
  hiking: number;
  cutting: number;
  holding: number;
  /** Policy series whose latest reading is over six months behind the newest; left out of the moves. */
  stale: number;
  /** Countries whose real policy rate is below zero. */
  negativeReal: number;
}

export function summariseCentral(rows: readonly ApiCountryRates[]): ScopeSummary {
  const c = rows.filter((r) => r.policy_rate);
  let newest = '';
  for (const r of c) if (r.policy_rate!.date > newest) newest = r.policy_rate!.date;
  let hiking = 0;
  let cutting = 0;
  let holding = 0;
  let stale = 0;
  for (const r of c) {
    if (isStale(r.policy_rate!.date, newest)) {
      stale += 1;
      continue;
    }
    const d = change12m(r.policy_rate);
    if (d == null) continue;
    if (d > 0.05) hiking += 1;
    else if (d < -0.05) cutting += 1;
    else holding += 1;
  }
  return {
    count: c.length,
    hiking,
    cutting,
    holding,
    stale,
    negativeReal: c.filter((r) => r.real_policy_rate != null && r.real_policy_rate < 0).length,
  };
}

// ── US Treasury curve ─────────────────────────────────────────────────────────

export const TENORS = [
  ['US1M', '1M', 1 / 12],
  ['US3M', '3M', 0.25],
  ['US6M', '6M', 0.5],
  ['US1Y', '1Y', 1],
  ['US2Y', '2Y', 2],
  ['US3Y', '3Y', 3],
  ['US5Y', '5Y', 5],
  ['US7Y', '7Y', 7],
  ['US10Y', '10Y', 10],
  ['US20Y', '20Y', 20],
  ['US30Y', '30Y', 30],
] as const;

export interface CloseSeries {
  ticker: string;
  dates: string[];
  closes: number[];
}

/** The close on or before a date (yields do not print on holidays). */
export function asOf(s: CloseSeries | undefined, date: string): number | null {
  if (!s) return null;
  for (let i = s.dates.length - 1; i >= 0; i--) if (s.dates[i]! <= date) return s.closes[i] ?? null;
  return null;
}

export function shiftYears(iso: string, years: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCFullYear(d.getUTCFullYear() - years);
  return d.toISOString().slice(0, 10);
}

export interface CurvePoint {
  label: string;
  years: number;
  value: number;
}

/** Curve at a date: one point per tenor that has a close on or before it. */
export function curveAt(series: readonly CloseSeries[], date: string): CurvePoint[] {
  const by = new Map(series.map((s) => [s.ticker, s]));
  return TENORS.flatMap(([sym, label, years]) => {
    const v = asOf(by.get(sym), date);
    return v == null ? [] : [{ label, years, value: v }];
  });
}

/** The latest date across the series. */
export function latestDate(series: readonly CloseSeries[]): string | null {
  let out: string | null = null;
  for (const s of series) {
    const d = s.dates.at(-1);
    if (d && (!out || d > out)) out = d;
  }
  return out;
}

/** 10-year minus 2-year, in points, and how the curve reads. */
export function curveShape(points: readonly CurvePoint[]): {
  spread: number | null;
  shape: 'normal' | 'flat' | 'inverted' | null;
} {
  const two = points.find((p) => p.label === '2Y')?.value;
  const ten = points.find((p) => p.label === '10Y')?.value;
  if (two == null || ten == null) return { spread: null, shape: null };
  const spread = ten - two;
  return { spread, shape: spread > 0.25 ? 'normal' : spread < -0.1 ? 'inverted' : 'flat' };
}

// ── display helpers ───────────────────────────────────────────────────────────

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** '2026-11-01' → 'Nov 2026'. */
export function monthLabel(iso: string | null | undefined): string {
  if (!iso || !/^\d{4}-\d{2}/.test(iso)) return '';
  const m = Number(iso.slice(5, 7));
  return m >= 1 && m <= 12 ? `${MONTHS[m - 1]} ${iso.slice(0, 4)}` : '';
}

/** Half-width of a symmetric axis around zero for diverging bars: the largest |value|, capped. */
export function divergingSpan(values: readonly (number | null)[], cap = 10): number {
  let m = 0;
  for (const v of values) if (v != null && Number.isFinite(v)) m = Math.max(m, Math.abs(v));
  return Math.min(cap, Math.max(1, Math.ceil(m)));
}

/** Rows whose name or code matches a search, case- and accent-insensitive. */
export function matchQuery(r: ApiCountryRates, q: string): boolean {
  const norm = (s: string) =>
    s
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase();
  const n = norm(q.trim());
  return !n || norm(r.name).includes(n) || r.iso3.toLowerCase() === n || r.iso2.toLowerCase() === n;
}
