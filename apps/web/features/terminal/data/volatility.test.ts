import { describe, expect, it } from 'vitest';
import { logReturns, quantile, rollingVol, volCone } from './volatility';

describe('realised volatility', () => {
  it('annualises the standard deviation of log returns', () => {
    const r = [0.01, -0.01, 0.01, -0.01];
    const v = rollingVol(r, 4, 252);
    expect(v).toHaveLength(1);
    expect(v[0]).toBeCloseTo(Math.sqrt((4 * 0.0001) / 3) * Math.sqrt(252), 10);
  });

  it('rolls without drift and skips bad prices', () => {
    const r = Array.from({ length: 300 }, (_, i) => (i % 2 ? 0.02 : -0.02));
    const v = rollingVol(r, 21);
    expect(v).toHaveLength(280);
    expect(v[0]).toBeCloseTo(v.at(-1)!, 8);
    expect(logReturns([100, 0, 110, 121])).toHaveLength(1);
    expect(rollingVol([0.01], 21)).toEqual([]);
  });

  it('builds a cone and places today in it', () => {
    const calm = Array.from({ length: 300 }, (_, i) => (i % 2 ? 0.005 : -0.005));
    const wild = Array.from({ length: 30 }, (_, i) => (i % 2 ? 0.04 : -0.04));
    const cone = volCone([...calm, ...wild], [10, 21]);
    expect(cone.map((c) => c.window)).toEqual([10, 21]);
    expect(cone[0]!.current).toBeCloseTo(cone[0]!.max, 8);
    expect(cone[0]!.percentile).toBe(1);
    expect(cone[0]!.min).toBeLessThanOrEqual(cone[0]!.median);
    expect(cone[0]!.current).toBeGreaterThan(cone[0]!.p75);
    expect(quantile([1, 2, 3, 4], 0.5)).toBe(2.5);
  });
});
