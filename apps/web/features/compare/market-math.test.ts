import { describe, expect, it } from 'vitest';
import {
  alignedReturns,
  correlation,
  correlationMatrix,
  correlationWords,
  dailyReturns,
  drawdowns,
  periodsPerYear,
  rebase,
  stats,
  thin,
} from './market-math';

describe('rebase and returns', () => {
  it('rebases to 100 from the first positive close', () => {
    expect(rebase([0, 50, 75])).toEqual([0, 100, 150]);
    expect(rebase([])).toEqual([]);
  });

  it('computes daily returns and skips bad bases', () => {
    expect(dailyReturns([100, 110, 99])).toEqual([0.1, -0.1].map((x) => expect.closeTo(x, 10)));
    expect(dailyReturns([0, 10, 20])).toEqual([1]);
  });
});

describe('drawdowns and stats', () => {
  it('tracks the fall from the running peak', () => {
    expect(drawdowns([100, 120, 90, 130])).toEqual([0, 0, -0.25, 0]);
  });

  it('summarises a series', () => {
    const closes = [100, 102, 101, 105, 103, 108, 104, 110];
    const s = stats(closes)!;
    expect(s.change).toBeCloseTo(0.1);
    expect(s.maxDrawdown).toBeCloseTo(104 / 108 - 1);
    expect(s.vol).toBeGreaterThan(0);
    expect(s.ratio).toBeCloseTo(s.change / s.vol!);
    expect(stats([100])).toBeNull();
    expect(stats([100, 101]))!.toMatchObject({ vol: null, ratio: null });
  });

  it('annualises crypto over every day of the year', () => {
    expect(periodsPerYear('crypto')).toBe(365);
    expect(periodsPerYear('equity')).toBe(252);
  });
});

describe('correlation', () => {
  const up = Array.from({ length: 30 }, (_, i) => 100 + i + (i % 3));

  it('is 1 for a series with itself and -1 for its mirror', () => {
    const r = dailyReturns(up);
    expect(correlation(r, r)).toBeCloseTo(1);
    expect(
      correlation(
        r,
        r.map((x) => -x),
      ),
    ).toBeCloseTo(-1);
    expect(correlation([1, 2], [1, 2])).toBeNull();
    expect(correlation(new Array(12).fill(1), r.slice(0, 12))).toBeNull();
  });

  it('aligns on shared dates', () => {
    const a = { dates: ['d1', 'd2', 'd3', 'd4'], closes: [1, 2, 3, 4] };
    const b = { dates: ['d1', 'd3', 'd4'], closes: [10, 30, 60] };
    const [x, y] = alignedReturns(a, b);
    expect(x).toEqual([2, expect.closeTo(1 / 3, 10)]);
    expect(y).toEqual([2, 1]);
  });

  it('builds a symmetric matrix', () => {
    const dates = up.map((_, i) => `d${i}`);
    const m = correlationMatrix([
      { dates, closes: up },
      { dates, closes: up.map((c) => c * 2) },
    ]);
    expect(m[0]![0]).toBe(1);
    expect(m[0]![1]).toBeCloseTo(1);
    expect(m[1]![0]).toBeCloseTo(m[0]![1]!);
  });

  it('describes strength in words', () => {
    expect(correlationWords(0.8)).toBe('strongly move together');
    expect(correlationWords(-0.5)).toBe('moderately move in opposite directions');
    expect(correlationWords(0.05)).toBe('move independently');
    expect(correlationWords(null)).toBe('not enough shared days');
  });
});

describe('thin', () => {
  it('keeps the ends and caps the count', () => {
    const xs = Array.from({ length: 100 }, (_, i) => i);
    const t = thin(xs, 10);
    expect(t).toHaveLength(10);
    expect(t[0]).toBe(0);
    expect(t.at(-1)).toBe(99);
    expect(thin([1, 2], 10)).toEqual([1, 2]);
  });
});
