import { describe, expect, it } from 'vitest';
import {
  clamp,
  fromRatio,
  histogram,
  isFullRange,
  keyValue,
  nearestThumb,
  normalize,
  setThumb,
  snap,
  stepDecimals,
  toRatio,
  type RangeBounds,
} from './range';

const B: RangeBounds = { min: -2, max: 20, step: 0.5 };

describe('snap and clamp', () => {
  it('clamps into bounds', () => {
    expect(clamp(5, 0, 3)).toBe(3);
    expect(clamp(-1, 0, 3)).toBe(0);
  });
  it('snaps to the step grid anchored at min', () => {
    expect(snap(3.3, B)).toBe(3.5);
    expect(snap(3.2, B)).toBe(3);
    expect(snap(99, B)).toBe(20);
    expect(snap(-9, B)).toBe(-2);
    expect(snap(7, { min: 1, max: 10, step: 3 })).toBe(7);
    expect(snap(8.4, { min: 1, max: 10, step: 3 })).toBe(7);
  });
  it('carries no float noise', () => {
    expect(snap(0.30000000000000004, { min: 0, max: 1, step: 0.1 })).toBe(0.3);
    expect(snap(0.7, { min: 0, max: 1, step: 0.1 })).toBe(0.7);
    expect(stepDecimals(0.25)).toBe(2);
    expect(stepDecimals(1e-7)).toBe(7);
    expect(stepDecimals(5)).toBe(0);
  });
  it('treats NaN as min and a missing step as continuous', () => {
    expect(snap(NaN, B)).toBe(-2);
    expect(snap(3.14159, { min: 0, max: 10 })).toBe(3.14159);
  });
});

describe('ratio mapping', () => {
  it('round-trips through a track position', () => {
    expect(toRatio(-2, B)).toBe(0);
    expect(toRatio(20, B)).toBe(1);
    expect(toRatio(9, B)).toBe(0.5);
    expect(fromRatio(0.5, B)).toBe(9);
    expect(fromRatio(1.4, B)).toBe(20);
    expect(fromRatio(-0.3, B)).toBe(-2);
  });
  it('handles a zero-width domain', () => {
    expect(toRatio(5, { min: 5, max: 5 })).toBe(0);
  });
});

describe('normalize', () => {
  it('orders, snaps and clamps', () => {
    expect(normalize([12.2, 3.1], B)).toEqual([3, 12]);
    expect(normalize([-50, 50], B)).toEqual([-2, 20]);
  });
  it('enforces the minimum gap, staying in bounds', () => {
    const g = { ...B, minGap: 2 };
    expect(normalize([5, 5], g)).toEqual([5, 7]);
    expect(normalize([19.5, 20], g)).toEqual([18, 20]);
  });
});

describe('setThumb', () => {
  it('moves one thumb and stops at the other', () => {
    expect(setThumb([0, 10], 0, 4.2, B)).toEqual([4, 10]);
    expect(setThumb([0, 10], 0, 15, B)).toEqual([10, 10]);
    expect(setThumb([0, 10], 1, -1, B)).toEqual([0, 0]);
    expect(setThumb([0, 10], 1, 99, B)).toEqual([0, 20]);
  });
  it('respects the minimum gap', () => {
    const g = { ...B, minGap: 1 };
    expect(setThumb([0, 10], 0, 15, g)).toEqual([9, 10]);
    expect(setThumb([0, 10], 1, 0, g)).toEqual([0, 1]);
  });
});

describe('nearestThumb', () => {
  it('grabs the nearer thumb', () => {
    expect(nearestThumb([0, 10], 2)).toBe(0);
    expect(nearestThumb([0, 10], 8)).toBe(1);
    expect(nearestThumb([0, 10], 5)).toBe(0);
  });
  it('separates stacked thumbs by side', () => {
    expect(nearestThumb([5, 5], 7)).toBe(1);
    expect(nearestThumb([5, 5], 3)).toBe(0);
  });
});

describe('keyValue', () => {
  it('follows the ARIA slider keys', () => {
    expect(keyValue('ArrowRight', 3, B)).toBe(3.5);
    expect(keyValue('ArrowUp', 3, B)).toBe(3.5);
    expect(keyValue('ArrowLeft', 3, B)).toBe(2.5);
    expect(keyValue('PageUp', 3, B)).toBe(8);
    expect(keyValue('PageDown', 3, B)).toBe(-2);
    expect(keyValue('Home', 3, B)).toBe(-2);
    expect(keyValue('End', 3, B)).toBe(20);
    expect(keyValue('a', 3, B)).toBeNull();
  });
  it('steps 1% of the domain when continuous', () => {
    expect(keyValue('ArrowRight', 50, { min: 0, max: 100 })).toBe(51);
  });
});

describe('isFullRange and histogram', () => {
  it('detects an inactive filter', () => {
    expect(isFullRange([-2, 20], B)).toBe(true);
    expect(isFullRange([-2, 19.5], B)).toBe(false);
  });
  it('bins values, clamping outliers to the edges', () => {
    const h = histogram([0, 1, 2, 3, 4, 9.99, 10, 50, -5, null, NaN], 5, { min: 0, max: 10 });
    expect(h).toEqual([3, 2, 1, 0, 3]);
    expect(h.reduce((a, b) => a + b, 0)).toBe(9);
  });
});
