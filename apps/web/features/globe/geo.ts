/**
 * The globe page's pure logic: coordinates, picking, colours, metrics and regions.
 * No React and no three.js, so it is unit-tested in geo.test.ts.
 *
 * Coordinates follow three.js's SphereGeometry, whose texture is equirectangular: u = 0 is
 * longitude −180°, u = 0.5 is 0° (facing +x), v = 1 is the north pole.
 */

import { geoArea, geoBounds, geoCentroid, geoContains } from 'd3-geo';
import type { Feature, Geometry, MultiPolygon, Polygon } from 'geojson';

const DEG = Math.PI / 180;

/** A point on a sphere of radius `r` for a latitude and longitude in degrees. */
export function toXYZ(lat: number, lon: number, r = 1): [number, number, number] {
  const phi = (90 - lat) * DEG;
  const theta = (lon + 180) * DEG;
  return [
    -r * Math.sin(phi) * Math.cos(theta),
    r * Math.cos(phi),
    r * Math.sin(phi) * Math.sin(theta),
  ];
}

/** Texture coordinates of a hit on the sphere → [longitude, latitude] in degrees. */
export function uvToLonLat(u: number, v: number): [number, number] {
  const lon = ((((u * 360 - 180 + 180) % 360) + 360) % 360) - 180;
  const lat = Math.max(-90, Math.min(90, v * 180 - 90));
  return [lon, lat];
}

// ── picking ───────────────────────────────────────────────────────────────────

export interface Shape {
  iso3: string | null;
  name: string;
  feature: Feature<Geometry>;
  /** [[west, south], [east, north]]; west > east when the shape crosses the antimeridian. */
  bounds: [[number, number], [number, number]];
  /** A label point: the centroid of the largest polygon, so France sits in France. */
  anchor: [number, number];
}

function largestPart(g: Geometry): Polygon | MultiPolygon | null {
  if (g.type === 'Polygon') return g;
  if (g.type !== 'MultiPolygon') return null;
  let best: number[][][] | null = null;
  let area = -1;
  for (const coords of g.coordinates) {
    const a = geoArea({ type: 'Polygon', coordinates: coords });
    if (a > area) [best, area] = [coords, a];
  }
  return best ? { type: 'Polygon', coordinates: best } : null;
}

export function toShape(iso3: string | null, name: string, feature: Feature<Geometry>): Shape {
  const part = largestPart(feature.geometry);
  const c = geoCentroid(part ?? feature);
  return {
    iso3,
    name,
    feature,
    bounds: geoBounds(feature) as [[number, number], [number, number]],
    anchor: [c[0], c[1]],
  };
}

export function inBounds([[w, s], [e, n]]: Shape['bounds'], lon: number, lat: number): boolean {
  if (lat < s || lat > n) return false;
  return w <= e ? lon >= w && lon <= e : lon >= w || lon <= e;
}

/** The shape under a longitude and latitude, or null over the sea. */
export function pick(shapes: readonly Shape[], lon: number, lat: number): Shape | null {
  for (const s of shapes) {
    if (inBounds(s.bounds, lon, lat) && geoContains(s.feature, [lon, lat])) return s;
  }
  return null;
}

// ── colour ────────────────────────────────────────────────────────────────────

/** Bad → good, tuned to read on the dark ocean. */
export const DIVERGING = [
  '#d65f4f',
  '#e89a7f',
  '#f1cfa9',
  '#ece5c6',
  '#b8dbb2',
  '#72bf8a',
  '#2e9c60',
];
/** Small → large, for figures that are neither good nor bad. */
export const SEQUENTIAL = ['#e4f1e6', '#bcdcc4', '#8fc2a0', '#62a57e', '#3d8661', '#246647'];
export const NO_DATA = '#3b5a4f';
export const OCEAN = '#0d3a33';

function hex(c: string): [number, number, number] {
  return [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)) as [number, number, number];
}

/** A colour at t (0–1) along a list of hex stops, as "rgb(r,g,b)". */
export function ramp(stops: readonly string[], t: number): string {
  const x = Math.max(0, Math.min(1, Number.isFinite(t) ? t : 0)) * (stops.length - 1);
  const i = Math.min(stops.length - 2, Math.floor(x));
  const a = hex(stops[i]!);
  const b = hex(stops[i + 1]!);
  const f = x - i;
  return `rgb(${a.map((v, k) => Math.round(v + (b[k]! - v) * f)).join(',')})`;
}

/** Mid-rank percentile (0–1) of every value, so one outlier cannot wash out the map. */
export function percentiles(values: Readonly<Record<string, number>>): Record<string, number> {
  const entries = Object.entries(values).filter(([, v]) => Number.isFinite(v));
  const sorted = entries.map(([, v]) => v).sort((a, b) => a - b);
  const n = sorted.length;
  const out: Record<string, number> = {};
  for (const [k, v] of entries) {
    if (n < 2) {
      out[k] = 0.5;
      continue;
    }
    let lo = 0;
    while (lo < n && sorted[lo]! < v) lo++;
    let hi = lo;
    while (hi < n && sorted[hi] === v) hi++;
    out[k] = (lo + (hi - lo - 1) / 2) / (n - 1);
  }
  return out;
}

/** Fill colour for a country, from its percentile and whether higher is better. */
export function fillFor(p: number | undefined, better: 'higher' | 'lower' | 'neutral'): string {
  if (p == null) return NO_DATA;
  if (better === 'neutral') return ramp(SEQUENTIAL, p);
  return ramp(DIVERGING, better === 'higher' ? p : 1 - p);
}

// ── metrics ───────────────────────────────────────────────────────────────────

/** Indicators the globe can be shaded by (catalog keys). */
export const GLOBE_METRICS = [
  'gdp_growth',
  'inflation',
  'gdp_per_capita_ppp',
  'unemployment',
  'govt_debt',
  'current_account',
  'life_expectancy',
  'housing_real_yoy',
] as const;

export type GlobeMetric = (typeof GLOBE_METRICS)[number];

/** Highest and lowest countries for a metric, with values; ties by name. */
export function extremes<T extends { iso3: string; name: string }>(
  rows: readonly T[],
  value: (r: T) => number | null | undefined,
  n = 5,
): { top: (T & { v: number })[]; bottom: (T & { v: number })[] } {
  const xs = rows
    .map((r) => ({ ...r, v: value(r) }))
    .filter((r): r is T & { v: number } => r.v != null && Number.isFinite(r.v))
    .sort((a, b) => b.v - a.v || a.name.localeCompare(b.name));
  return { top: xs.slice(0, n), bottom: xs.slice(-n).reverse() };
}

export function median(xs: readonly number[]): number | null {
  const s = xs
    .filter(Number.isFinite)
    .slice()
    .sort((a, b) => a - b);
  if (!s.length) return null;
  const m = s.length >> 1;
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
}

// ── regions ───────────────────────────────────────────────────────────────────

/** Where the camera looks for each World Bank region: [latitude, longitude]. */
export const REGION_VIEW: Record<string, [number, number]> = {
  'East Asia & Pacific': [14, 118],
  'Europe & Central Asia': [50, 28],
  'Latin America & Caribbean': [-12, -62],
  'Middle East, North Africa, Afghanistan & Pakistan': [27, 38],
  'Middle East & North Africa': [27, 30],
  'North America': [46, -100],
  'South Asia': [22, 76],
  'Sub-Saharan Africa': [-4, 22],
};

/** Ease in and out, for camera flights (t in 0–1). */
export function easeInOut(t: number): number {
  const x = Math.max(0, Math.min(1, t));
  return x < 0.5 ? 4 * x * x * x : 1 - (-2 * x + 2) ** 3 / 2;
}

/** Spherical interpolation between two unit vectors. */
export function slerp(
  a: readonly [number, number, number],
  b: readonly [number, number, number],
  t: number,
): [number, number, number] {
  const dot = Math.max(-1, Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2]));
  const om = Math.acos(dot);
  if (om < 1e-6) return [b[0], b[1], b[2]];
  const s = Math.sin(om);
  const ka = Math.sin((1 - t) * om) / s;
  const kb = Math.sin(t * om) / s;
  return [ka * a[0] + kb * b[0], ka * a[1] + kb * b[1], ka * a[2] + kb * b[2]];
}
