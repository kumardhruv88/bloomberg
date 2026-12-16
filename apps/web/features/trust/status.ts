/**
 * Data status: how fresh each ingest job is. Pure; tested in status.test.ts.
 */

import type { ApiStatus } from '@/lib/api/client';

export type Run = ApiStatus['runs'][number];
export type Freshness = 'fresh' | 'aging' | 'stale' | 'failed' | 'running';

/** Days after which a successful run counts as ageing and as stale. */
export const AGING_DAYS = 3;
export const STALE_DAYS = 14;

const DAY = 86_400_000;

/** Whole days since the run finished (or started, while running); null without a date. */
export function ageDays(run: Pick<Run, 'started_at' | 'finished_at'>, now: number): number | null {
  const t = Date.parse(run.finished_at ?? run.started_at);
  return Number.isFinite(t) ? Math.max(0, Math.floor((now - t) / DAY)) : null;
}

export function freshness(run: Run, now: number): Freshness {
  const s = run.status.toLowerCase();
  const age = ageDays(run, now);
  if (s === 'failed' || s === 'error' || run.error) return 'failed';
  // A run still "running" after a day was cut off (the process died before it could finish).
  if (s === 'running' || !run.finished_at) return age != null && age < 1 ? 'running' : 'stale';
  if (age == null || age > STALE_DAYS) return 'stale';
  return age > AGING_DAYS ? 'aging' : 'fresh';
}

export const FRESHNESS_TEXT: Record<Freshness, string> = {
  fresh: 'Up to date',
  aging: 'A few days old',
  stale: 'Out of date',
  failed: 'Last run failed',
  running: 'Running now',
};

/** Worst first, so problems are at the top; then by job name. */
const ORDER: Record<Freshness, number> = { failed: 0, stale: 1, aging: 2, running: 3, fresh: 4 };

export function sortRuns(runs: readonly Run[], now: number): Run[] {
  return [...runs].sort(
    (a, b) =>
      ORDER[freshness(a, now)] - ORDER[freshness(b, now)] ||
      a.job.localeCompare(b.job) ||
      a.provider.localeCompare(b.provider),
  );
}

export function summariseRuns(runs: readonly Run[], now: number): Record<Freshness, number> {
  const out: Record<Freshness, number> = { fresh: 0, aging: 0, stale: 0, failed: 0, running: 0 };
  for (const r of runs) out[freshness(r, now)]++;
  return out;
}

/** "today", "yesterday", "5 days ago". */
export function agoWords(days: number | null): string {
  if (days == null) return 'unknown';
  if (days === 0) return 'today';
  if (days === 1) return 'yesterday';
  return `${days} days ago`;
}

/** "fred_macro" → "Fred macro". */
export function jobName(job: string): string {
  const s = job.replace(/[_-]+/g, ' ').trim();
  return s ? s[0]!.toUpperCase() + s.slice(1) : job;
}
