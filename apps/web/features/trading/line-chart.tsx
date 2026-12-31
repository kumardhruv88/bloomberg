'use client';

import { cx } from '@/features/site/ui';
import { useEffect, useId, useRef, useState } from 'react';

export interface Series {
  name: string;
  values: number[];
  color: string;
  dashed?: boolean;
}

/** Round axis values (1, 2, 2.5 or 5 times a power of ten) inside a range. */
export function niceTicks(lo: number, hi: number, want = 4): number[] {
  const span = hi - lo;
  if (!(span > 0)) return [lo];
  const rough = span / want;
  const power = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * power).find((v) => v >= rough)!;
  const out: number[] = [];
  for (let i = Math.ceil(lo / step); i * step <= hi + step * 1e-9; i++) out.push(i * step || 0);
  return out;
}

/**
 * A plain SVG line chart: one axis, a crosshair with every value, end labels in text ink and an
 * optional zero line shaded for gain and loss. Used for the backtest and the option payoff.
 */
export function LineChart({
  x,
  series,
  label,
  formatX,
  formatY,
  baseline,
  marker,
  shade = false,
  height = 260,
}: {
  x: (string | number)[];
  series: Series[];
  label: string;
  formatX: (v: string | number) => string;
  formatY: (v: number) => string;
  /** Draw a stronger horizontal line here. */
  baseline?: number;
  /** A labelled vertical line, by numeric x. */
  marker?: { at: number; label: string };
  /** Shade the first series green above the baseline and coral below it. */
  shade?: boolean;
  height?: number;
}) {
  const id = useId().replace(/[^a-zA-Z0-9]/g, '');
  const ref = useRef<SVGSVGElement>(null);
  const [at, setAt] = useState<number | null>(null);
  // Draw at the real width, so text keeps its size on a phone.
  const [W, setW] = useState(720);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => e && setW(Math.max(260, e.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const pad = { l: 8, r: 64, t: marker ? 26 : 14, b: 26 };
  const all = series.flatMap((s) => s.values).filter(Number.isFinite);
  if (x.length < 2 || !all.length) return null;
  const numeric = typeof x[0] === 'number';
  const xs = numeric ? (x as number[]) : x.map((_, i) => i);
  const [x0, x1] = [xs[0]!, xs[xs.length - 1]!];
  let lo = Math.min(...all, baseline ?? Infinity);
  let hi = Math.max(...all, baseline ?? -Infinity);
  const room = (hi - lo || 1) * 0.06;
  lo -= room;
  hi += room;
  const px = (v: number) => pad.l + ((v - x0) / (x1 - x0 || 1)) * (W - pad.l - pad.r);
  const py = (v: number) => pad.t + ((hi - v) / (hi - lo)) * (height - pad.t - pad.b);
  const path = (vs: number[]) =>
    vs.map((v, i) => `${i ? 'L' : 'M'}${px(xs[i]!).toFixed(1)},${py(v).toFixed(1)}`).join('');
  const ticks = niceTicks(lo, hi);
  const find = (clientX: number) => {
    const r = ref.current?.getBoundingClientRect();
    if (!r) return;
    const want =
      x0 + ((((clientX - r.left) / r.width) * W - pad.l) / (W - pad.l - pad.r)) * (x1 - x0);
    let best = 0;
    xs.forEach((v, i) => {
      if (Math.abs(v - want) < Math.abs(xs[best]! - want)) best = i;
    });
    setAt(best);
  };
  const zero = baseline == null ? null : py(baseline);
  const first = series[0]!;
  const area = `${path(first.values)}L${px(x1)},${zero}L${px(x0)},${zero}Z`;
  const step = (d: number) => setAt((i) => Math.max(0, Math.min(x.length - 1, (i ?? 0) + d)));
  const labelXs = [0, Math.floor((x.length - 1) / 2), x.length - 1];

  return (
    <figure className="relative">
      {series.length > 1 && (
        <figcaption className="mb-2 flex flex-wrap gap-x-5 gap-y-1 text-[13px] text-site-ink-muted">
          {series.map((s) => (
            <span key={s.name} className="inline-flex items-center gap-2">
              <svg width="20" height="6" aria-hidden>
                <line
                  x1="0"
                  x2="20"
                  y1="3"
                  y2="3"
                  stroke={s.color}
                  strokeWidth="2.5"
                  strokeDasharray={s.dashed ? '5 3' : undefined}
                />
              </svg>
              {s.name}
            </span>
          ))}
        </figcaption>
      )}
      <svg
        ref={ref}
        viewBox={`0 0 ${W} ${height}`}
        style={{ height }}
        className="block w-full touch-pan-y rounded-[10px] outline-none focus-visible:ring-2 focus-visible:ring-site-tide"
        role="img"
        aria-label={label}
        tabIndex={0}
        onPointerMove={(e) => find(e.clientX)}
        onPointerLeave={() => setAt(null)}
        onBlur={() => setAt(null)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowRight') step(Math.ceil(x.length / 40));
          else if (e.key === 'ArrowLeft') step(-Math.ceil(x.length / 40));
          else return;
          e.preventDefault();
        }}
      >
        {ticks.map((t) => (
          <g key={t}>
            <line x1={pad.l} x2={W - pad.r} y1={py(t)} y2={py(t)} stroke="var(--site-hairline)" />
            <text x={W - pad.r + 8} y={py(t) + 4} fontSize="12" fill="var(--site-ink-muted)">
              {formatY(t)}
            </text>
          </g>
        ))}
        {shade && zero != null && (
          <>
            <clipPath id={`${id}-up`}>
              <rect x="0" y="0" width={W} height={zero} />
            </clipPath>
            <clipPath id={`${id}-dn`}>
              <rect x="0" y={zero} width={W} height={height - zero} />
            </clipPath>
            <path d={area} fill="var(--site-leaf)" opacity="0.12" clipPath={`url(#${id}-up)`} />
            <path d={area} fill="var(--site-coral)" opacity="0.12" clipPath={`url(#${id}-dn)`} />
          </>
        )}
        {zero != null && (
          <line x1={pad.l} x2={W - pad.r} y1={zero} y2={zero} stroke="var(--site-ink-faint)" />
        )}
        {marker && marker.at >= x0 && marker.at <= x1 && (
          <g>
            <line
              x1={px(marker.at)}
              x2={px(marker.at)}
              y1={pad.t}
              y2={height - pad.b}
              stroke="var(--site-ink-faint)"
              strokeDasharray="3 3"
            />
            <text x={px(marker.at) + 6} y={pad.t - 10} fontSize="12" fill="var(--site-ink-muted)">
              {marker.label}
            </text>
          </g>
        )}
        {[...series].reverse().map((s) => (
          <path
            key={s.name}
            d={path(s.values)}
            fill="none"
            stroke={s.color}
            strokeWidth="2"
            strokeLinejoin="round"
            strokeDasharray={s.dashed ? '6 4' : undefined}
          />
        ))}
        {labelXs.map((i, k) => (
          <text
            key={i}
            x={px(xs[i]!)}
            y={height - 7}
            fontSize="12"
            textAnchor={k === 0 ? 'start' : k === 1 ? 'middle' : 'end'}
            fill="var(--site-ink-muted)"
          >
            {formatX(x[i]!)}
          </text>
        ))}
        {at != null && (
          <g>
            <line
              x1={px(xs[at]!)}
              x2={px(xs[at]!)}
              y1={pad.t}
              y2={height - pad.b}
              stroke="var(--site-ink-muted)"
            />
            {series.map((s) => (
              <circle
                key={s.name}
                cx={px(xs[at]!)}
                cy={py(s.values[at]!)}
                r="4.5"
                fill={s.color}
                stroke="#fff"
                strokeWidth="2"
              />
            ))}
          </g>
        )}
      </svg>
      {at != null && (
        <div
          role="status"
          className={cx(
            'pointer-events-none absolute top-8 rounded-[12px] bg-white px-3 py-2 text-[13px] shadow-soft-lg ring-1 ring-site-hairline',
          )}
          style={
            px(xs[at]!) > W / 2
              ? { right: `${100 - (px(xs[at]!) / W) * 100 + 2}%` }
              : { left: `${(px(xs[at]!) / W) * 100 + 2}%` }
          }
        >
          <p className="text-site-ink-muted">{formatX(x[at]!)}</p>
          {series.map((s) => (
            <p key={s.name} className="tabular whitespace-nowrap text-site-ink">
              {formatY(s.values[at]!)}{' '}
              {series.length > 1 && <span className="text-site-ink-muted">{s.name}</span>}
            </p>
          ))}
        </div>
      )}
    </figure>
  );
}
