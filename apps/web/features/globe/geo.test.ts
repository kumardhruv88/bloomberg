import type { Feature, Geometry } from 'geojson';
import { describe, expect, it } from 'vitest';
import {
  DIVERGING,
  easeInOut,
  extremes,
  fillFor,
  inBounds,
  median,
  NO_DATA,
  percentiles,
  pick,
  ramp,
  slerp,
  toShape,
  toXYZ,
  uvToLonLat,
} from './geo';

const square = (w: number, s: number, e: number, n: number): Feature<Geometry> => ({
  type: 'Feature',
  properties: {},
  // d3 wants clockwise rings for "small" polygons.
  geometry: {
    type: 'Polygon',
    coordinates: [
      [
        [w, s],
        [w, n],
        [e, n],
        [e, s],
        [w, s],
      ],
    ],
  },
});

describe('coordinates', () => {
  it('puts longitude 0 on +x, 90°E on −z and the pole on +y', () => {
    const near = (a: number[], b: number[]) => a.forEach((v, i) => expect(v).toBeCloseTo(b[i]!, 9));
    near(toXYZ(0, 0), [1, 0, 0]);
    near(toXYZ(0, 90), [0, 0, -1]);
    near(toXYZ(90, 45), [0, 1, 0]);
  });
  it('reads texture coordinates back as longitude and latitude', () => {
    expect(uvToLonLat(0.5, 0.5)).toEqual([0, 0]);
    expect(uvToLonLat(0.75, 1)).toEqual([90, 90]);
    expect(uvToLonLat(0, 0)[0]).toBe(-180);
  });
});

describe('picking', () => {
  const a = toShape('AAA', 'Alpha', square(0, 0, 10, 10));
  const b = toShape('BBB', 'Beta', square(170, -10, -170, 10));
  it('measures bounds across the antimeridian', () => {
    expect(b.bounds[0][0]).toBeCloseTo(170, 6);
    expect(b.bounds[1][0]).toBeCloseTo(-170, 6);
  });
  it('finds the country under a point and nothing at sea', () => {
    expect(pick([a, b], 5, 5)?.iso3).toBe('AAA');
    expect(pick([a, b], 50, 5)).toBeNull();
  });
  it('handles shapes across the antimeridian', () => {
    expect(inBounds(b.bounds, 175, 0)).toBe(true);
    expect(inBounds(b.bounds, -175, 0)).toBe(true);
    expect(inBounds(b.bounds, 0, 0)).toBe(false);
    expect(pick([a, b], -175, 0)?.iso3).toBe('BBB');
  });
  it('anchors on the largest part of a country', () => {
    const multi: Feature<Geometry> = {
      type: 'Feature',
      properties: {},
      geometry: {
        type: 'MultiPolygon',
        coordinates: [square(0, 40, 10, 50).geometry, square(-60, 0, -59, 1).geometry].map(
          (g) => (g as { coordinates: number[][][] }).coordinates,
        ),
      },
    };
    const s = toShape('FRA', 'France', multi);
    expect(s.anchor[0]).toBeCloseTo(5, 0);
    expect(s.anchor[1]).toBeGreaterThan(40);
  });
});

describe('colour', () => {
  it('ramps between stops and clamps', () => {
    expect(ramp(['#000000', '#ffffff'], 0.5)).toBe('rgb(128,128,128)');
    expect(ramp(['#000000', '#ffffff'], 2)).toBe('rgb(255,255,255)');
  });
  it('turns values into mid-rank percentiles', () => {
    expect(percentiles({ a: 1, b: 2, c: 2, d: 100 })).toEqual({ a: 0, b: 0.5, c: 0.5, d: 1 });
    expect(percentiles({ a: 3 })).toEqual({ a: 0.5 });
  });
  it('flips the scale when lower is better', () => {
    expect(fillFor(1, 'lower')).toBe(ramp(DIVERGING, 0));
    expect(fillFor(undefined, 'higher')).toBe(NO_DATA);
  });
});

describe('lists and motion', () => {
  it('finds the extremes', () => {
    const rows = [
      { iso3: 'A', name: 'A', x: 3 },
      { iso3: 'B', name: 'B', x: null },
      { iso3: 'C', name: 'C', x: 9 },
      { iso3: 'D', name: 'D', x: 1 },
    ];
    const e = extremes(rows, (r) => r.x, 2);
    expect(e.top.map((r) => r.iso3)).toEqual(['C', 'A']);
    expect(e.bottom.map((r) => r.iso3)).toEqual(['D', 'A']);
  });
  it('takes a median', () => {
    expect(median([3, 1, 2])).toBe(2);
    expect(median([4, 1, 2, 3])).toBe(2.5);
    expect(median([])).toBeNull();
  });
  it('eases and slerps on the unit sphere', () => {
    expect(easeInOut(0)).toBe(0);
    expect(easeInOut(1)).toBe(1);
    expect(easeInOut(0.5)).toBeCloseTo(0.5, 9);
    const m = slerp([1, 0, 0], [0, 1, 0], 0.5);
    expect(Math.hypot(...m)).toBeCloseTo(1, 9);
    expect(m[0]).toBeCloseTo(Math.SQRT1_2, 9);
  });
});
