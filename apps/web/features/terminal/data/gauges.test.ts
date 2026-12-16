import { describe, expect, it } from 'vitest';
import { diffSeries, lastYears, percentileOf, stressLevel, valueAgo } from './gauges';

const s = (pairs: [string, number][]) => ({
  dates: pairs.map((p) => p[0]),
  values: pairs.map((p) => p[1]),
});

describe('gauge helpers', () => {
  it('subtracts on shared dates only', () => {
    const a = s([
      ['2026-01-01', 7],
      ['2026-02-01', 7.2],
      ['2026-03-01', 7.1],
    ]);
    const b = s([
      ['2026-01-01', 4],
      ['2026-03-01', 4.5],
    ]);
    const d = diffSeries(a, b);
    expect(d.dates).toEqual(['2026-01-01', '2026-03-01']);
    expect(d.values[1]).toBeCloseTo(2.6, 10);
  });

  it('finds the value a month or a year back', () => {
    const x = s([
      ['2025-12-01', 1],
      ['2026-11-10', 2],
      ['2026-12-10', 3],
    ]);
    expect(valueAgo(x, 30)).toBe(2);
    expect(valueAgo(x, 365)).toBe(1);
    expect(valueAgo(x, 9999)).toBeNull();
    expect(lastYears(x, 0.5).dates).toEqual(['2026-11-10', '2026-12-10']);
  });

  it('ranks and labels stress', () => {
    expect(percentileOf([1, 2, 3, 4], 3)).toBe(0.75);
    expect(stressLevel(0.1)).toBe('Calm');
    expect(stressLevel(0.5)).toBe('Normal');
    expect(stressLevel(0.7)).toBe('Elevated');
    expect(stressLevel(0.95)).toBe('Stressed');
  });
});
