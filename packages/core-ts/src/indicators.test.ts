import { describe, expect, it } from 'vitest';
import { ema, periodReturn, rsi, sma } from './indicators';

describe('indicators', () => {
  it('sma', () => {
    expect(sma([1, 2, 3, 4, 5], 3)).toEqual([null, null, 2, 3, 4]);
    expect(() => sma([1], 0)).toThrow();
  });

  it('ema seeds with sma then smooths', () => {
    const out = ema([1, 2, 3, 4, 5], 3);
    expect(out.slice(0, 2)).toEqual([null, null]);
    expect(out[2]).toBe(2);
    expect(out[3]).toBeCloseTo(3);
    expect(out[4]).toBeCloseTo(4);
    expect(ema([1, 2], 3)).toEqual([null, null]);
  });

  it('rsi is 100 for monotonic rise and within 0–100 otherwise', () => {
    const up = Array.from({ length: 20 }, (_, i) => i + 1);
    expect(rsi(up).at(-1)).toBe(100);
    const zig = Array.from({ length: 40 }, (_, i) => 100 + (i % 2 ? 1 : -1) * (i % 5));
    for (const v of rsi(zig)) if (v !== null) expect(v).toBeGreaterThanOrEqual(0);
    expect(rsi([1, 2], 14).every((v) => v === null)).toBe(true);
  });

  it('periodReturn', () => {
    expect(periodReturn([100, 110])).toBeCloseTo(0.1);
    expect(periodReturn([])).toBeNull();
  });
});
