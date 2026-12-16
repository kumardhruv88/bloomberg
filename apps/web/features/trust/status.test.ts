import { describe, expect, it } from 'vitest';
import { agoWords, ageDays, freshness, jobName, type Run, sortRuns, summariseRuns } from './status';

const NOW = Date.parse('2026-12-16T12:00:00Z');
const R = (
  job: string,
  finished: string | null,
  status = 'ok',
  error: string | null = null,
): Run => ({
  job,
  provider: 'p',
  status,
  rows: 10,
  started_at: finished ?? '2026-12-16T11:00:00Z',
  finished_at: finished,
  error,
});

describe('freshness', () => {
  it('ages successful runs', () => {
    expect(freshness(R('a', '2026-12-16T01:00:00Z'), NOW)).toBe('fresh');
    expect(freshness(R('a', '2026-12-11T01:00:00Z'), NOW)).toBe('aging');
    expect(freshness(R('a', '2026-11-01T01:00:00Z'), NOW)).toBe('stale');
  });
  it('flags failures and running jobs', () => {
    expect(freshness(R('a', '2026-12-16T01:00:00Z', 'failed'), NOW)).toBe('failed');
    expect(freshness(R('a', '2026-12-16T01:00:00Z', 'ok', 'timeout'), NOW)).toBe('failed');
    expect(freshness(R('a', null, 'running'), NOW)).toBe('running');
    const stuck = { ...R('a', null, 'running'), started_at: '2026-12-10T00:00:00Z' };
    expect(freshness(stuck, NOW)).toBe('stale');
  });
  it('counts days and words', () => {
    expect(ageDays(R('a', '2026-12-15T11:00:00Z'), NOW)).toBe(1);
    expect(ageDays({ started_at: 'junk', finished_at: null }, NOW)).toBeNull();
    expect(agoWords(0)).toBe('today');
    expect(agoWords(1)).toBe('yesterday');
    expect(agoWords(9)).toBe('9 days ago');
    expect(jobName('fred_macro')).toBe('Fred macro');
  });
});

describe('ordering', () => {
  it('puts problems first and counts each state', () => {
    const runs = [
      R('b', '2026-12-16T01:00:00Z'),
      R('a', '2026-12-16T01:00:00Z', 'failed'),
      R('c', '2026-10-01T01:00:00Z'),
    ];
    expect(sortRuns(runs, NOW).map((r) => r.job)).toEqual(['a', 'c', 'b']);
    expect(summariseRuns(runs, NOW)).toEqual({
      fresh: 1,
      aging: 0,
      stale: 1,
      failed: 1,
      running: 0,
    });
  });
});
