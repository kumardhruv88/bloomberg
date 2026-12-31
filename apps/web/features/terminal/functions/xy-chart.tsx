'use client';

import { useEffect, useRef, useState } from 'react';

export interface XySeries {
  name: string;
  color: string;
  y: number[];
  dashed?: boolean;
}

function ticks(lo: number, hi: number, want: number): number[] {
  const rough = (hi - lo) / want;
  if (!(rough > 0)) return [lo];
  const power = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * power).find((v) => v >= rough)!;
  const out: number[] = [];
  for (let i = Math.ceil(lo / step); i * step <= hi + step * 1e-9; i++) out.push(i * step || 0);
  return out;
}

/**
 * SVG chart over a numeric x axis (prices, benchmark returns), where lightweight-charts only takes
 * dates. Lines, dots or both, with a readout at the pointer.
 */
export function XyChart({
  x,
  lines = [],
  dots,
  marker,
  label,
  formatX,
  formatY,
  xTitle,
  height = 240,
}: {
  x: number[];
  lines?: XySeries[];
  dots?: { x: number; y: number; title: string }[];
  /** A labelled vertical line. */
  marker?: { at: number; label: string };
  label: string;
  formatX: (v: number) => string;
  formatY: (v: number) => string;
  xTitle?: string;
  height?: number;
}) {
  const ref = useRef<SVGSVGElement>(null);
  const [W, setW] = useState(480);
  const [at, setAt] = useState<number | null>(null);
  useEffect(() => {
    if (!ref.current) return;
    const ro = new ResizeObserver(([e]) => e && setW(Math.max(220, e.contentRect.width)));
    ro.observe(ref.current);
    return () => ro.disconnect();
  }, []);

  const ys = [...lines.flatMap((l) => l.y), ...(dots ?? []).map((d) => d.y), 0];
  const xsAll = [...x, ...(dots ?? []).map((d) => d.x)];
  const [x0, x1] = [Math.min(...xsAll), Math.max(...xsAll)];
  const room = (Math.max(...ys) - Math.min(...ys) || 1) * 0.06;
  const [lo, hi] = [Math.min(...ys) - room, Math.max(...ys) + room];
  const pad = { l: 8, r: 66, t: marker ? 22 : 10, b: xTitle ? 36 : 22 };
  const px = (v: number) => pad.l + ((v - x0) / (x1 - x0 || 1)) * (W - pad.l - pad.r);
  const py = (v: number) => pad.t + ((hi - v) / (hi - lo)) * (height - pad.t - pad.b);
  const move = (clientX: number) => {
    const box = ref.current!.getBoundingClientRect();
    const want = x0 + ((clientX - box.left - pad.l) / (W - pad.l - pad.r)) * (x1 - x0);
    let best = 0;
    x.forEach((v, i) => {
      if (Math.abs(v - want) < Math.abs(x[best]! - want)) best = i;
    });
    setAt(best);
  };
  const text = { fontSize: 11, fill: 'var(--text-2)', fontFamily: 'var(--font-jetbrains)' };

  return (
    <figure className="px-3 py-2">
      <figcaption className="flex min-h-5 flex-wrap items-center gap-x-4 font-mono text-[0.6875rem] text-text-2">
        {lines.map((l) => (
          <span key={l.name} className="inline-flex items-center gap-1.5">
            <svg width="16" height="4" aria-hidden>
              <line
                x2="16"
                y1="2"
                y2="2"
                stroke={l.color}
                strokeWidth="2"
                strokeDasharray={l.dashed ? '4 3' : undefined}
              />
            </svg>
            {l.name}
            {at !== null && <b className="text-text">{formatY(l.y[at]!)}</b>}
          </span>
        ))}
        {at !== null && <span>at {formatX(x[at]!)}</span>}
      </figcaption>
      <svg
        ref={ref}
        role="img"
        aria-label={label}
        viewBox={`0 0 ${W} ${height}`}
        style={{ height }}
        className="block w-full touch-pan-y"
        onPointerMove={(e) => lines.length > 0 && move(e.clientX)}
        onPointerLeave={() => setAt(null)}
      >
        {ticks(lo, hi, 4).map((t) => (
          <g key={t}>
            <line x1={pad.l} x2={W - pad.r} y1={py(t)} y2={py(t)} stroke="var(--line)" />
            <text x={W - pad.r + 6} y={py(t) + 4} {...text}>
              {formatY(t)}
            </text>
          </g>
        ))}
        {ticks(x0, x1, W > 420 ? 5 : 3).map((t) => (
          <text key={t} x={px(t)} y={height - pad.b + 14} textAnchor="middle" {...text}>
            {formatX(t)}
          </text>
        ))}
        {xTitle && (
          <text x={(W - pad.r) / 2} y={height - 4} textAnchor="middle" {...text}>
            {xTitle}
          </text>
        )}
        <line x1={pad.l} x2={W - pad.r} y1={py(0)} y2={py(0)} stroke="var(--text-3)" />
        {marker && marker.at >= x0 && marker.at <= x1 && (
          <g>
            <line
              x1={px(marker.at)}
              x2={px(marker.at)}
              y1={pad.t}
              y2={height - pad.b}
              stroke="var(--text-3)"
              strokeDasharray="3 3"
            />
            <text x={px(marker.at)} y={14} textAnchor="middle" {...text}>
              {marker.label}
            </text>
          </g>
        )}
        {dots?.map((d) => (
          <circle
            key={d.title}
            cx={px(d.x)}
            cy={py(d.y)}
            r="4"
            fill="var(--series-2)"
            fillOpacity="0.55"
            stroke="var(--surface)"
          >
            <title>{d.title}</title>
          </circle>
        ))}
        {lines.map((l) => (
          <polyline
            key={l.name}
            points={l.y.map((v, i) => `${px(x[i]!).toFixed(1)},${py(v).toFixed(1)}`).join(' ')}
            fill="none"
            stroke={l.color}
            strokeWidth="2"
            strokeDasharray={l.dashed ? '5 4' : undefined}
          />
        ))}
        {at !== null && (
          <line
            x1={px(x[at]!)}
            x2={px(x[at]!)}
            y1={pad.t}
            y2={height - pad.b}
            stroke="var(--text-2)"
          />
        )}
      </svg>
    </figure>
  );
}
