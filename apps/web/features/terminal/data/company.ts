/** Pure helpers for the company-data and news functions (CN, TOP, N, NI, ERN, HDS, RV). */

import type { SecurityInfo } from './source';

/** Company data (Finnhub free tier) covers US-listed stocks and ETFs. */
export function isCompanyCovered(info: Pick<SecurityInfo, 'market' | 'assetClass'>): boolean {
  return info.market === 'US' && (info.assetClass === 'EQUITY' || info.assetClass === 'ETF');
}

/** Compact age: "now", "12m", "5h", "3d", then "Dec 3" (or "Dec 3 2025" in another year). */
export function timeAgo(iso: string, now: Date = new Date()): string {
  const t = new Date(iso);
  const s = Math.floor((now.getTime() - t.getTime()) / 1000);
  if (!Number.isFinite(s)) return '—';
  if (s < 60) return 'now';
  if (s < 3600) return `${Math.floor(s / 60)}m`;
  if (s < 86_400) return `${Math.floor(s / 3600)}h`;
  if (s < 7 * 86_400) return `${Math.floor(s / 86_400)}d`;
  const md = t.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
  return t.getUTCFullYear() === now.getUTCFullYear() ? md : `${md} ${t.getUTCFullYear()}`;
}

/** Sort a copy of rows by a numeric or string key; nulls always last. */
export function sortRows<T>(
  rows: readonly T[],
  key: (row: T) => number | string | null | undefined,
  desc: boolean,
): T[] {
  return [...rows].sort((a, b) => {
    const ka = key(a);
    const kb = key(b);
    if (ka == null && kb == null) return 0;
    if (ka == null) return 1;
    if (kb == null) return -1;
    const cmp = typeof ka === 'string' ? ka.localeCompare(String(kb)) : ka - (kb as number);
    return desc ? -cmp : cmp;
  });
}

export function median(values: readonly (number | null | undefined)[]): number | null {
  const v = values.filter((x): x is number => typeof x === 'number' && Number.isFinite(x));
  if (v.length === 0) return null;
  const s = [...v].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
}

/** YYYY-MM-DD for a Date, in UTC. */
export function isoDate(d: Date): string {
  return d.toISOString().slice(0, 10);
}

export function addDays(iso: string, days: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return isoDate(d);
}

/** Monday of the week containing `iso`. */
export function weekStart(iso: string): string {
  const d = new Date(`${iso}T00:00:00Z`);
  const dow = (d.getUTCDay() + 6) % 7; // Monday = 0
  return addDays(iso, -dow);
}

const HOURS: Record<string, string> = { bmo: 'Pre-mkt', amc: 'Post-mkt', dmh: 'Intraday' };
export function hourLabel(hour: string | null): string {
  return hour ? (HOURS[hour] ?? hour.toUpperCase()) : '—';
}

/** "Q3 FY26" from fiscal year and quarter, or the date when they are missing. */
export function fiscalLabel(year: number | null, quarter: number | null, fallback: string): string {
  if (year && quarter) return `Q${quarter} FY${String(year).slice(-2)}`;
  return fallback;
}

/** Group rows by a string key, preserving first-seen order. */
export function groupBy<T>(rows: readonly T[], key: (row: T) => string): [string, T[]][] {
  const out = new Map<string, T[]>();
  for (const r of rows) {
    const k = key(r);
    const list = out.get(k);
    if (list) list.push(r);
    else out.set(k, [r]);
  }
  return [...out.entries()];
}

/** Case-insensitive match of every word in `query` against an article's text. */
export function matchesQuery(
  a: { title: string; description: string | null; source: string; keywords?: string[] },
  query: string,
): boolean {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return true;
  const hay =
    `${a.title} ${a.description ?? ''} ${a.source} ${(a.keywords ?? []).join(' ')}`.toLowerCase();
  return words.every((w) => hay.includes(w));
}

/** Clamp a list cursor after a key press. */
export function moveCursor(current: number, delta: number, length: number): number {
  if (length === 0) return -1;
  if (current < 0) return delta > 0 ? 0 : length - 1;
  return Math.min(Math.max(current + delta, 0), length - 1);
}

/** API timestamp → "2026-12-16 14:05 UTC" (dates pass through unchanged). */
export function formatAsOf(value: string | null | undefined): string | undefined {
  if (!value) return undefined;
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return value;
  return `${d.toISOString().slice(0, 16).replace('T', ' ')} UTC`;
}

/** Tone for an analyst consensus score (1 = strong buy … 5 = strong sell). */
export function consensusTone(score: number | null): 'up' | 'down' | 'flat' {
  if (score == null) return 'flat';
  if (score <= 2.5) return 'up';
  if (score >= 3.5) return 'down';
  return 'flat';
}
