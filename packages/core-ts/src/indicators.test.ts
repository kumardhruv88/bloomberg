import { describe, expect, it } from 'vitest';
import {
  alignOnDates,
  annualizedVol,
  atr,
  bollinger,
  correlation,
  ema,
  macd,
  maxDrawdown,
  periodReturn,
  returns,
  rsi,
  sma,
} from './indicators';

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

describe('analytics', () => {
  it('macd line is EMA12 - EMA26 and histogram = line - signal', () => {
    const v = Array.from({ length: 60 }, (_, i) => 100 + i);
    const { line, signal, histogram } = macd(v);
    const e12 = ema(v, 12);
    const e26 = ema(v, 26);
    expect(line[25]).toBeCloseTo(e12[25]! - e26[25]!);
    expect(line[24]).toBeNull();
    expect(signal[33]).not.toBeNull();
    expect(signal[32]).toBeNull();
    expect(histogram[59]).toBeCloseTo(line[59]! - signal[59]!);
  });

  it('bollinger bands are symmetric around the SMA', () => {
    const v = [1, 2, 3, 4, 5];
    const b = bollinger(v, 5, 2);
    expect(b.middle[4]).toBe(3);
    expect(b.upper[4]! - 3).toBeCloseTo(3 - b.lower[4]!);
    expect(b.upper[4]).toBeCloseTo(3 + 2 * Math.sqrt(2));
  });

  it('atr uses the true range including gaps', () => {
    const bars = [
      { high: 10, low: 9, close: 9.5 },
      { high: 12, low: 11, close: 11.5 }, // gap: TR = 12 - 9.5 = 2.5
      { high: 12, low: 11, close: 11.5 }, // TR = 1
    ];
    expect(atr(bars, 2)[2]).toBeCloseTo((2.5 + 1) / 2);
  });

  it('returns, volatility and drawdown', () => {
    expect(returns([100, 110, 99])).toEqual([0.10000000000000009, -0.09999999999999998]);
    expect(maxDrawdown([100, 120, 90, 130])).toBeCloseTo(-0.25);
    expect(maxDrawdown([1, 2, 3])).toBe(0);
    expect(annualizedVol([100, 100, 100])).toBe(0);
  });

  it('correlation', () => {
    expect(correlation([1, 2, 3, 4], [2, 4, 6, 8])).toBeCloseTo(1);
    expect(correlation([1, 2, 3, 4], [8, 6, 4, 2])).toBeCloseTo(-1);
    expect(correlation([1, 1, 1], [1, 2, 3])).toBeNull();
  });

  it('aligns series on common dates', () => {
    const out = alignOnDates([
      { dates: ['2026-01-01', '2026-01-02', '2026-01-03'], values: [1, 2, 3] },
      { dates: ['2026-01-02', '2026-01-03', '2026-01-04'], values: [20, 30, 40] },
    ]);
    expect(out.dates).toEqual(['2026-01-02', '2026-01-03']);
    expect(out.values).toEqual([
      [2, 3],
      [20, 30],
    ]);
  });
});
