import { describe, expect, it } from 'vitest';
import { squarify } from './treemap';

describe('squarify', () => {
  it('fills the rectangle with areas proportional to value', () => {
    const items = [6, 6, 4, 3, 2, 2, 1].map((v, i) => ({ value: v, data: i }));
    const rects = squarify(items, { x: 0, y: 0, w: 6, h: 4 });
    expect(rects).toHaveLength(7);
    const area = rects.reduce((a, r) => a + r.w * r.h, 0);
    expect(area).toBeCloseTo(24);
    for (const r of rects) {
      expect(r.w * r.h).toBeCloseTo(r.value); // total value 24 = area 24
      expect(r.x).toBeGreaterThanOrEqual(-1e-9);
      expect(r.x + r.w).toBeLessThanOrEqual(6 + 1e-9);
      expect(r.y + r.h).toBeLessThanOrEqual(4 + 1e-9);
    }
  });

  it('drops non-positive values and handles empty input', () => {
    expect(squarify([{ value: 0, data: 'a' }], { x: 0, y: 0, w: 1, h: 1 })).toEqual([]);
    const one = squarify([{ value: 5, data: 'a' }], { x: 2, y: 3, w: 4, h: 2 });
    expect(one).toEqual([{ x: 2, y: 3, w: 4, h: 2, data: 'a', value: 5 }]);
  });
});
