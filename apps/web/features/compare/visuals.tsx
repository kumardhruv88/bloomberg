'use client';

/**
 * The playground's 2D charts, drawn as SVG in the site palette: a radar of percentile scores,
 * a scatter of the field with the picks highlighted, a correlation heatmap and grouped bars.
 * Each has an accessible name and a text summary; none needs a chart library.
 */

import { cx } from '@/features/site/ui';
import { useId, useState } from 'react';
import { correlationWords } from './market-math';

export interface Painted {
  name: string;
  color: string;
}

// ── radar ─────────────────────────────────────────────────────────────────────

export function Radar({
  axes,
  series,
  size = 360,
}: {
  axes: string[];
  /** values are 0–100 (percentiles); null where a series has no reading */
  series: (Painted & { values: (number | null)[] })[];
  size?: number;
}) {
  const c = size / 2;
  const r = c - 54;
  const n = axes.length;
  const at = (i: number, v: number): [number, number] => {
    const a = (Math.PI * 2 * i) / n - Math.PI / 2;
    return [c + Math.cos(a) * r * (v / 100), c + Math.sin(a) * r * (v / 100)];
  };
  const [focus, setFocus] = useState<number | null>(null);
  return (
    <svg
      viewBox={`0 0 ${size} ${size}`}
      className="mx-auto h-auto w-full max-w-[440px]"
      role="img"
      aria-label={`Radar of ${axes.join(', ')} percentiles for ${series.map((s) => s.name).join(', ')}`}
    >
      {[25, 50, 75, 100].map((ring) => (
        <polygon
          key={ring}
          points={axes.map((_, i) => at(i, ring).join(',')).join(' ')}
          fill={ring === 100 ? 'rgba(234,243,248,0.55)' : 'none'}
          stroke="#dbe5ea"
          strokeWidth={1}
        />
      ))}
      {axes.map((label, i) => {
        const [x, y] = at(i, 100);
        const [lx, ly] = at(i, 122);
        return (
          <g key={label}>
            <line x1={c} y1={c} x2={x} y2={y} stroke="#dbe5ea" />
            <text
              x={lx}
              y={ly}
              textAnchor={Math.abs(lx - c) < 8 ? 'middle' : lx > c ? 'start' : 'end'}
              dominantBaseline="middle"
              className="fill-site-ink-muted text-[11.5px]"
            >
              {label}
            </text>
          </g>
        );
      })}
      {series.map((s, si) => {
        const pts = s.values.map((v, i) => at(i, v ?? 0));
        const dim = focus !== null && focus !== si;
        return (
          <g
            key={s.name}
            onMouseEnter={() => setFocus(si)}
            onMouseLeave={() => setFocus(null)}
            className="transition-opacity"
            opacity={dim ? 0.2 : 1}
          >
            <polygon
              points={pts.map((p) => p.join(',')).join(' ')}
              fill={s.color}
              fillOpacity={0.14}
              stroke={s.color}
              strokeWidth={2}
              strokeLinejoin="round"
            />
            {pts.map(([x, y], i) =>
              s.values[i] == null ? null : (
                <circle key={i} cx={x} cy={y} r={3.2} fill={s.color}>
                  <title>{`${s.name}, ${axes[i]}: better than ${Math.round(s.values[i]!)}% of countries`}</title>
                </circle>
              ),
            )}
          </g>
        );
      })}
    </svg>
  );
}

// ── scatter ───────────────────────────────────────────────────────────────────

export interface Dot {
  id: string;
  label: string;
  x: number;
  y: number;
  /** relative size, e.g. population */
  size?: number;
  color?: string;
  highlight?: boolean;
}

export function Scatter({
  dots,
  xLabel,
  yLabel,
  xFormat,
  yFormat,
  logX = false,
  zeroY = true,
}: {
  dots: Dot[];
  xLabel: string;
  yLabel: string;
  xFormat: (v: number) => string;
  yFormat: (v: number) => string;
  logX?: boolean;
  zeroY?: boolean;
}) {
  const W = 640;
  const H = 380;
  const P = { l: 56, r: 18, t: 16, b: 44 };
  const [hover, setHover] = useState<Dot | null>(null);
  const usable = dots.filter(
    (d) => Number.isFinite(d.x) && Number.isFinite(d.y) && (!logX || d.x > 0),
  );
  if (usable.length < 2) {
    return (
      <p className="grid h-[260px] place-items-center text-[14px] text-site-ink-faint">
        Not enough data to plot.
      </p>
    );
  }
  const tx = (v: number) => (logX ? Math.log10(v) : v);
  const xs = usable.map((d) => tx(d.x));
  const ys = usable.map((d) => d.y);
  // Clip extreme outliers to the 2nd–98th percentile so the picks stay readable.
  const q = (arr: number[], p: number) =>
    [...arr].sort((a, b) => a - b)[Math.floor(p * (arr.length - 1))]!;
  const x0 = q(xs, 0.02);
  const x1 = q(xs, 0.98);
  const y0 = Math.min(q(ys, 0.02), zeroY ? 0 : Infinity);
  const y1 = Math.max(q(ys, 0.98), zeroY ? 0 : -Infinity);
  const sx = (v: number) =>
    P.l + ((Math.min(x1, Math.max(x0, tx(v))) - x0) / (x1 - x0 || 1)) * (W - P.l - P.r);
  const sy = (v: number) =>
    H - P.b - ((Math.min(y1, Math.max(y0, v)) - y0) / (y1 - y0 || 1)) * (H - P.t - P.b);
  const maxSize = Math.max(1, ...usable.map((d) => d.size ?? 1));
  const radius = (d: Dot) =>
    d.size ? 3 + Math.sqrt(d.size / maxSize) * (d.highlight ? 22 : 14) : d.highlight ? 7 : 3.5;
  const ticks = (a: number, b: number) =>
    Array.from({ length: 5 }, (_, i) => a + ((b - a) * i) / 4);
  const ordered = [...usable].sort((a, b) => Number(!!a.highlight) - Number(!!b.highlight));
  return (
    <div className="relative">
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="h-auto w-full"
        role="img"
        aria-label={`${yLabel} against ${xLabel}`}
      >
        {ticks(y0, y1).map((v) => (
          <g key={`y${v}`}>
            <line x1={P.l} x2={W - P.r} y1={sy(v)} y2={sy(v)} stroke="#edf1ee" />
            <text
              x={P.l - 8}
              y={sy(v)}
              textAnchor="end"
              dominantBaseline="middle"
              className="fill-site-ink-faint text-[11px]"
            >
              {yFormat(v)}
            </text>
          </g>
        ))}
        {zeroY && y0 < 0 && (
          <line
            x1={P.l}
            x2={W - P.r}
            y1={sy(0)}
            y2={sy(0)}
            stroke="#c8d0cc"
            strokeDasharray="4 4"
          />
        )}
        {ticks(x0, x1).map((v) => {
          const raw = logX ? 10 ** v : v;
          return (
            <text
              key={`x${v}`}
              x={sx(raw)}
              y={H - P.b + 18}
              textAnchor="middle"
              className="fill-site-ink-faint text-[11px]"
            >
              {xFormat(raw)}
            </text>
          );
        })}
        <text
          x={(W + P.l) / 2}
          y={H - 6}
          textAnchor="middle"
          className="fill-site-ink-muted text-[12px]"
        >
          {xLabel}
          {logX ? ' (log scale)' : ''}
        </text>
        <text
          x={14}
          y={(H - P.b) / 2}
          textAnchor="middle"
          transform={`rotate(-90 14 ${(H - P.b) / 2})`}
          className="fill-site-ink-muted text-[12px]"
        >
          {yLabel}
        </text>
        {ordered.map((d) => (
          <circle
            key={d.id}
            cx={sx(d.x)}
            cy={sy(d.y)}
            r={radius(d)}
            fill={d.highlight ? (d.color ?? '#16884a') : '#a9b6b0'}
            fillOpacity={d.highlight ? 0.85 : 0.32}
            stroke={d.highlight ? '#fff' : 'none'}
            strokeWidth={2}
            onMouseEnter={() => setHover(d)}
            onMouseLeave={() => setHover(null)}
            onFocus={() => setHover(d)}
            onBlur={() => setHover(null)}
            tabIndex={d.highlight ? 0 : -1}
            className="outline-none"
          >
            <title>{`${d.label}: ${xFormat(d.x)}, ${yFormat(d.y)}`}</title>
          </circle>
        ))}
        {usable
          .filter((d) => d.highlight)
          .map((d) => (
            <text
              key={`l${d.id}`}
              x={sx(d.x) + radius(d) + 5}
              y={sy(d.y)}
              dominantBaseline="middle"
              className="pointer-events-none fill-site-ink text-[12px] font-semibold"
            >
              {d.label}
            </text>
          ))}
      </svg>
      {hover && !hover.highlight && (
        <p className="pointer-events-none absolute top-2 right-3 rounded-[10px] bg-site-ink px-2.5 py-1 text-[12px] text-white">
          {hover.label}: {xFormat(hover.x)}, {yFormat(hover.y)}
        </p>
      )}
    </div>
  );
}

// ── correlation heatmap ──────────────────────────────────────────────────────

function corrColor(r: number | null): string {
  if (r == null) return '#f1f4f2';
  // Leaf for moving together, coral for opposite, white near zero.
  const a = Math.min(1, Math.abs(r));
  const [cr, cg, cb] = r >= 0 ? [22, 136, 74] : [224, 54, 43];
  const mix = (c: number) => Math.round(255 + (c - 255) * a);
  return `rgb(${mix(cr)},${mix(cg)},${mix(cb)})`;
}

export function Heatmap({ labels, matrix }: { labels: Painted[]; matrix: (number | null)[][] }) {
  const id = useId();
  return (
    <div className="overflow-x-auto">
      <table className="mx-auto border-separate border-spacing-1" aria-describedby={id}>
        <thead>
          <tr>
            <th />
            {labels.map((l) => (
              <th
                key={l.name}
                scope="col"
                className="px-1 pb-1 text-[12px] font-medium text-site-ink-muted"
              >
                <span
                  className="mx-auto mb-1 block h-1 w-6 rounded-full"
                  style={{ background: l.color }}
                />
                {l.name}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {labels.map((row, i) => (
            <tr key={row.name}>
              <th
                scope="row"
                className="pr-2 text-right text-[12px] font-medium text-site-ink-muted"
              >
                {row.name}
              </th>
              {matrix[i]!.map((r, j) => (
                <td
                  key={j}
                  className="size-[clamp(56px,9vw,92px)] rounded-[12px] text-center text-[15px] font-semibold tabular-nums"
                  style={{
                    background: corrColor(r),
                    color: r != null && Math.abs(r) > 0.55 ? '#fff' : '#0e1110',
                  }}
                  title={
                    i === j ? row.name : `${row.name} and ${labels[j]!.name} ${correlationWords(r)}`
                  }
                >
                  {r == null ? '–' : r.toFixed(2)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      <p id={id} className="mt-3 text-center text-[12.5px] text-site-ink-faint">
        Correlation of daily returns on shared trading days: 1 moves in step, 0 unrelated, −1
        opposite.
      </p>
    </div>
  );
}

// ── grouped bars ──────────────────────────────────────────────────────────────

export interface BarRow {
  label: string;
  values: (number | null)[];
  format: (v: number) => string;
  /** 'higher' marks the largest as best; 'lower' the smallest; undefined marks none */
  better?: 'higher' | 'lower';
}

export function GroupedBars({ rows, series }: { rows: BarRow[]; series: Painted[] }) {
  return (
    <ul className="space-y-4" aria-label="Side-by-side metrics">
      {rows.map((row) => {
        const present = row.values.filter((v): v is number => v != null && Number.isFinite(v));
        const span = Math.max(...present.map(Math.abs), 1e-9);
        const best =
          row.better && present.length > 1
            ? (row.better === 'higher' ? Math.max : Math.min)(...present)
            : null;
        return (
          <li key={row.label}>
            <p className="text-[13px] font-medium text-site-ink">
              {row.label}
              {row.better && (
                <span className="ml-1.5 font-normal text-site-ink-faint">
                  ({row.better === 'higher' ? 'higher' : 'lower'} is better)
                </span>
              )}
            </p>
            <div className="mt-1.5 space-y-1">
              {row.values.map((v, i) => (
                <div key={series[i]!.name} className="flex items-center gap-2">
                  <span className="w-[86px] shrink-0 truncate text-[12px] text-site-ink-muted">
                    {series[i]!.name}
                  </span>
                  <span className="relative h-3 flex-1 overflow-hidden rounded-full bg-site-ink/[0.05]">
                    {v != null && (
                      <span
                        className="absolute inset-y-0 left-0 rounded-full transition-[width] duration-500"
                        style={{
                          width: `${Math.max(2, (Math.abs(v) / span) * 100)}%`,
                          background: series[i]!.color,
                          opacity: v < 0 ? 0.45 : 0.9,
                        }}
                      />
                    )}
                  </span>
                  <span
                    className={cx(
                      'w-[72px] shrink-0 text-right text-[12.5px] tabular-nums',
                      v != null && v === best ? 'font-semibold text-site-leaf' : 'text-site-ink',
                    )}
                  >
                    {v == null ? '–' : row.format(v)}
                  </span>
                </div>
              ))}
            </div>
          </li>
        );
      })}
    </ul>
  );
}
