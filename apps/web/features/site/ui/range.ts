/**
 * Pure value logic for the dual-thumb RangeSlider. No DOM, fully unit-tested (range.test.ts).
 * A range is a [low, high] tuple inside [min, max], snapped to `step`, with low ≤ high − minGap.
 */

export type Range = readonly [number, number];
export type Thumb = 0 | 1;

export interface RangeBounds {
  min: number;
  max: number;
  /** Snap increment; 0 or omitted means continuous. */
  step?: number;
  /** Smallest allowed distance between the thumbs. */
  minGap?: number;
}

export function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v));
}

/** Decimal places in a step, so snapped values don't carry float noise (0.1 + 0.2). */
export function stepDecimals(step: number | undefined): number {
  if (!step) return 10;
  const s = String(step);
  if (s.includes('e-')) return Number(s.split('e-')[1]);
  return s.includes('.') ? s.split('.')[1]!.length : 0;
}

/** Snap to the step grid anchored at `min`, then clamp into bounds. */
export function snap(v: number, { min, max, step }: RangeBounds): number {
  if (!Number.isFinite(v)) return min;
  let out = clamp(v, min, max);
  if (step && step > 0) {
    out = min + Math.round((out - min) / step) * step;
    out = Number(out.toFixed(stepDecimals(step)));
    out = clamp(out, min, max);
  }
  return out;
}

/** 0..1 position along the track for a value. */
export function toRatio(v: number, { min, max }: RangeBounds): number {
  if (max === min) return 0;
  return clamp((v - min) / (max - min), 0, 1);
}

/** Value for a 0..1 track position, snapped. */
export function fromRatio(ratio: number, b: RangeBounds): number {
  return snap(b.min + clamp(ratio, 0, 1) * (b.max - b.min), b);
}

/** Normalise any [a, b] into a valid range: ordered, snapped, inside bounds, gap respected. */
export function normalize([a, b]: readonly [number, number], bounds: RangeBounds): Range {
  let lo = snap(Math.min(a, b), bounds);
  let hi = snap(Math.max(a, b), bounds);
  const gap = bounds.minGap ?? 0;
  if (hi - lo < gap) {
    hi = Math.min(bounds.max, lo + gap);
    lo = Math.max(bounds.min, hi - gap);
  }
  return [lo, hi];
}

/** Move one thumb to `v`, stopping at the other thumb (minus the gap). */
export function setThumb(range: Range, thumb: Thumb, v: number, bounds: RangeBounds): Range {
  const gap = bounds.minGap ?? 0;
  const s = snap(v, bounds);
  if (thumb === 0) return [clamp(s, bounds.min, Math.max(bounds.min, range[1] - gap)), range[1]];
  return [range[0], clamp(s, Math.min(bounds.max, range[0] + gap), bounds.max)];
}

/**
 * Which thumb a press at `v` should grab: the nearer one. When both thumbs sit on the same value,
 * pick by side, so the user can always pull them apart.
 */
export function nearestThumb(range: Range, v: number): Thumb {
  const [lo, hi] = range;
  if (lo === hi) return v > hi ? 1 : 0;
  return Math.abs(v - lo) <= Math.abs(v - hi) ? 0 : 1;
}

/** Keyboard step per the WAI-ARIA slider pattern. Returns null for keys the slider ignores. */
export function keyValue(
  key: string,
  v: number,
  bounds: RangeBounds,
  pageSteps = 10,
): number | null {
  const step = bounds.step && bounds.step > 0 ? bounds.step : (bounds.max - bounds.min) / 100;
  const page = Math.max(step, step * pageSteps);
  switch (key) {
    case 'ArrowRight':
    case 'ArrowUp':
      return snap(v + step, bounds);
    case 'ArrowLeft':
    case 'ArrowDown':
      return snap(v - step, bounds);
    case 'PageUp':
      return snap(v + page, bounds);
    case 'PageDown':
      return snap(v - page, bounds);
    case 'Home':
      return bounds.min;
    case 'End':
      return bounds.max;
    default:
      return null;
  }
}

/** True when the range covers the whole domain, i.e. the filter is not active. */
export function isFullRange(range: Range, { min, max }: RangeBounds): boolean {
  return range[0] <= min && range[1] >= max;
}

/**
 * Bucket values into `bins` equal-width bins over [min, max] for the histogram behind the track.
 * Values outside the bounds go to the edge bins; non-finite values are skipped.
 */
export function histogram(
  values: readonly (number | null | undefined)[],
  bins: number,
  { min, max }: RangeBounds,
): number[] {
  const out = new Array<number>(Math.max(1, bins)).fill(0);
  const w = (max - min) / out.length;
  for (const v of values) {
    if (v == null || !Number.isFinite(v)) continue;
    const i = w > 0 ? Math.floor((v - min) / w) : 0;
    out[clamp(i, 0, out.length - 1)]! += 1;
  }
  return out;
}
