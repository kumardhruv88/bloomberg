'use client';

import { useCallback, useId, useRef, useState, type PointerEvent as RPointerEvent } from 'react';
import { cx } from './cx';
import {
  fromRatio,
  isFullRange,
  keyValue,
  nearestThumb,
  normalize,
  setThumb,
  toRatio,
  type Range,
  type RangeBounds,
  type Thumb,
} from './range';

/**
 * Dual-thumb range slider for the screener (filter the world on any metric).
 *
 * - Two `role="slider"` thumbs with full WAI-ARIA keyboard support: arrows step, PageUp/PageDown
 *   jump ten steps, Home/End go to the ends. Each thumb has its own label and value text.
 * - Press anywhere on the track: the nearer thumb jumps there and follows the pointer
 *   (pointer capture, so dragging off the track keeps working).
 * - `onChange` fires while dragging; `onCommit` once on release or key-up (update the URL there).
 * - An optional histogram sits behind the track, so users see where countries cluster;
 *   bars inside the selection are sage, outside are faint.
 * All value logic is in ./range.ts and unit-tested.
 */

export interface RangeSliderProps extends RangeBounds {
  value: Range;
  onChange: (v: Range) => void;
  onCommit?: (v: Range) => void;
  /** Visible label for the control, e.g. "Inflation". */
  label: string;
  /** Formats values for the readout and for screen readers. */
  format?: (v: number) => string;
  /** Bin counts to draw behind the track (see `histogram()` in ./range). */
  bins?: readonly number[];
  disabled?: boolean;
  /** Hide the label row (when the parent shows its own). */
  hideHeader?: boolean;
  className?: string;
}

export function RangeSlider({
  value,
  onChange,
  onCommit,
  label,
  min,
  max,
  step,
  minGap,
  format = (v) => String(v),
  bins,
  disabled = false,
  hideHeader = false,
  className,
}: RangeSliderProps) {
  const bounds: RangeBounds = { min, max, step, minGap };
  const id = useId();
  const track = useRef<HTMLDivElement>(null);
  const thumbs = useRef<(HTMLSpanElement | null)[]>([]);
  const [drag, setDragState] = useState<Thumb | null>(null);
  const dragRef = useRef<Thumb | null>(null);
  const setDrag = (t: Thumb | null) => {
    dragRef.current = t;
    setDragState(t);
  };
  // Latest value for pointer handlers without re-binding them every render.
  const live = useRef(value);
  live.current = value;

  const [lo, hi] = normalize(value, bounds);
  const r0 = toRatio(lo, bounds);
  const r1 = toRatio(hi, bounds);
  const active = !isFullRange([lo, hi], bounds);

  const ratioAt = useCallback((clientX: number) => {
    const el = track.current;
    if (!el) return 0;
    const r = el.getBoundingClientRect();
    return r.width ? (clientX - r.left) / r.width : 0;
  }, []);

  const onPointerDown = (e: RPointerEvent<HTMLDivElement>) => {
    if (disabled || e.button !== 0) return;
    e.preventDefault();
    const v = fromRatio(ratioAt(e.clientX), bounds);
    const cur = normalize(live.current, bounds);
    const t = nearestThumb(cur, v);
    setDrag(t);
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    thumbs.current[t]?.focus({ preventScroll: true });
    const next = setThumb(cur, t, v, bounds);
    if (next[0] !== cur[0] || next[1] !== cur[1]) onChange(next);
  };

  const onPointerMove = (e: RPointerEvent<HTMLDivElement>) => {
    const d = dragRef.current;
    if (d === null) return;
    const cur = normalize(live.current, bounds);
    const next = setThumb(cur, d, fromRatio(ratioAt(e.clientX), bounds), bounds);
    if (next[0] !== cur[0] || next[1] !== cur[1]) onChange(next);
  };

  const end = () => {
    if (dragRef.current === null) return;
    setDrag(null);
    onCommit?.(normalize(live.current, bounds));
  };

  // Commit after keyboard changes once the key is released.
  const keyed = useRef(false);
  const onKeyDown = (t: Thumb) => (e: React.KeyboardEvent) => {
    if (disabled) return;
    const cur = normalize(live.current, bounds);
    const v = keyValue(e.key, cur[t], bounds);
    if (v === null) return;
    e.preventDefault();
    keyed.current = true;
    onChange(setThumb(cur, t, v, bounds));
  };
  const onKeyUp = () => {
    if (!keyed.current) return;
    keyed.current = false;
    onCommit?.(normalize(live.current, bounds));
  };

  const maxBin = bins && bins.length ? Math.max(1, ...bins) : 1;

  return (
    <div className={cx('select-none', disabled && 'opacity-50', className)}>
      {!hideHeader && (
        <div className="mb-2 flex items-baseline justify-between gap-3">
          <span id={`${id}-label`} className="text-[13.5px] font-medium text-site-ink">
            {label}
          </span>
          <span
            className={cx('tabular text-[13px]', active ? 'text-site-ink' : 'text-site-ink-faint')}
            aria-hidden
          >
            {format(lo)} – {format(hi)}
          </span>
        </div>
      )}
      <div
        ref={track}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={end}
        onPointerCancel={end}
        onLostPointerCapture={end}
        className={cx(
          'relative touch-none py-3',
          disabled ? 'cursor-not-allowed' : 'cursor-pointer',
        )}
        style={{ paddingTop: bins ? 34 : undefined }}
      >
        {bins && bins.length > 0 && (
          <div
            aria-hidden
            className="pointer-events-none absolute inset-x-0 top-1 flex h-7 items-end gap-[2px]"
          >
            {bins.map((n, i) => {
              const mid = (i + 0.5) / bins.length;
              const inside = mid >= r0 && mid <= r1;
              return (
                <span
                  key={i}
                  className={cx(
                    'flex-1 rounded-t-[2px] transition-colors duration-200',
                    inside ? 'bg-site-sage' : 'bg-site-hairline',
                  )}
                  style={{ height: `${n ? Math.max(8, (n / maxBin) * 100) : 0}%` }}
                />
              );
            })}
          </div>
        )}
        <div className="relative h-[6px] rounded-full bg-site-hairline">
          <div
            className={cx('bg-go-line absolute inset-y-0 rounded-full', !active && 'opacity-40')}
            style={{ left: `${r0 * 100}%`, right: `${(1 - r1) * 100}%` }}
          />
        </div>
        {([0, 1] as const).map((t) => {
          const v = t === 0 ? lo : hi;
          const r = t === 0 ? r0 : r1;
          return (
            <span
              key={t}
              ref={(el) => {
                thumbs.current[t] = el;
              }}
              role="slider"
              tabIndex={disabled ? -1 : 0}
              aria-label={t === 0 ? `${label}, minimum` : `${label}, maximum`}
              aria-valuemin={t === 0 ? min : lo}
              aria-valuemax={t === 0 ? hi : max}
              aria-valuenow={v}
              aria-valuetext={format(v)}
              aria-disabled={disabled || undefined}
              onKeyDown={onKeyDown(t)}
              onKeyUp={onKeyUp}
              className={cx(
                'absolute z-[1] block h-[22px] w-[22px] -translate-x-1/2 translate-y-1/2 rounded-full bg-white shadow-[0_2px_8px_-2px_rgba(14,40,26,0.45),0_0_0_1px_rgba(14,40,26,0.12)] transition-[scale,box-shadow] duration-200 ease-spring outline-none',
                'hover:scale-110 focus-visible:shadow-[0_0_0_4px_rgba(44,106,140,0.28),0_2px_8px_-2px_rgba(14,40,26,0.45)]',
                drag === t && 'scale-[1.18]',
                // the later thumb sits on top when they meet at the max end
                t === 1 && r0 > 0.5 && 'z-[2]',
              )}
              style={{ left: `${r * 100}%`, bottom: 15 }}
            >
              <span aria-hidden className="absolute inset-[7px] rounded-full bg-site-leaf-deep" />
            </span>
          );
        })}
      </div>
    </div>
  );
}
