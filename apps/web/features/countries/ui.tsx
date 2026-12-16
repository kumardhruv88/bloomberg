'use client';

import { useId, type ReactNode } from 'react';
import { flagUrl } from './catalog';

export function cx(...parts: (string | false | null | undefined)[]): string {
  return parts.filter(Boolean).join(' ');
}

export const WRAP = 'mx-auto w-full max-w-[1240px] px-5 sm:px-8';

/** Small mono label used to introduce a section. */
export function Eyebrow({ children, className }: { children: ReactNode; className?: string }) {
  return <p className={cx('eyebrow text-site-ink-faint', className)}>{children}</p>;
}

/** Section head per the site design language: a pill eyebrow, a wiped serif h2, a quiet lead. */
export function SectionHead({
  id,
  pill,
  title,
  lead,
  action,
  live,
  align = 'center',
}: {
  id?: string;
  pill: ReactNode;
  title: ReactNode;
  lead?: ReactNode;
  action?: ReactNode;
  live?: boolean;
  align?: 'center' | 'left';
}) {
  return (
    <div
      className={cx(
        'mb-10 flex flex-col gap-5 sm:mb-14',
        align === 'center' ? 'mx-auto max-w-[760px] items-center text-center' : 'max-w-[760px]',
      )}
    >
      <span className="pill-live" data-reveal>
        <i
          className={cx(live ? 'dot-live' : 'h-[7px] w-[7px] rounded-full bg-site-go')}
          aria-hidden
        />
        {pill}
      </span>
      <h2
        id={id}
        data-reveal
        style={{ ['--i' as string]: 1 }}
        className="text-[2.25rem] leading-[1.06] text-site-ink sm:text-[3rem]"
      >
        <span className="wipe">{title}</span>
      </h2>
      {lead && (
        <p
          data-reveal
          style={{ ['--i' as string]: 2 }}
          className="max-w-[620px] text-[1.0625rem] leading-[1.7] text-site-ink-muted"
        >
          {lead}
        </p>
      )}
      {action && (
        <div data-reveal style={{ ['--i' as string]: 3 }}>
          {action}
        </div>
      )}
    </div>
  );
}

const BTN_BASE =
  'btn-sheen inline-flex min-h-[46px] items-center justify-center gap-2 rounded-[10px] border px-[22px] text-[15px] font-medium shadow-btn transition-[translate,box-shadow] duration-200 hover:-translate-y-px hover:shadow-card-hover';
export const BTN_DARK = cx(
  BTN_BASE,
  'border-black/10 bg-[linear-gradient(180deg,#2b2f2d,#0b0d0c)] text-white',
);
export const BTN_WHITE = cx(BTN_BASE, 'border-site-ink/8 bg-site-surface text-site-ink');
export const BTN_GO = cx(
  BTN_BASE,
  'border-black/5 bg-[linear-gradient(180deg,#4fd672,#34c759)] text-white',
);

/** Arrow that nudges on hover of a parent `.group`. */
export function Arrow() {
  return (
    <svg
      viewBox="0 0 16 16"
      className="h-4 w-4 transition-[translate] duration-300 ease-spring group-hover:translate-x-1"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.6}
      aria-hidden
    >
      <path d="M3 8h10M9 4l4 4-4 4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/**
 * Light feature card: lifts on hover, a soft green light follows the pointer and a go-line
 * grows along its foot.
 */
export function FeatureCard({
  children,
  className,
  i = 0,
}: {
  children: ReactNode;
  className?: string;
  i?: number;
}) {
  return (
    <div
      data-reveal
      style={{ ['--i' as string]: i }}
      onPointerMove={(e) => {
        const r = e.currentTarget.getBoundingClientRect();
        e.currentTarget.style.setProperty('--gx', `${e.clientX - r.left}px`);
        e.currentTarget.style.setProperty('--gy', `${e.clientY - r.top}px`);
      }}
      className={cx(
        'group relative isolate overflow-hidden rounded-panel border border-white/90 bg-white/[0.84] shadow-card transition-[translate,box-shadow] duration-500 ease-settle hover:-translate-y-1 hover:shadow-card-hover',
        className,
      )}
    >
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 -z-10 opacity-0 transition-opacity duration-300 group-hover:opacity-100"
        style={{
          background:
            'radial-gradient(260px circle at var(--gx, 50%) var(--gy, 50%), rgba(79,214,114,0.16), transparent 65%)',
        }}
      />
      <div
        aria-hidden
        className="bg-go-line pointer-events-none absolute inset-x-0 bottom-0 h-[2px] origin-left scale-x-0 transition-transform duration-[600ms] ease-out-expo group-hover:scale-x-100"
      />
      {children}
    </div>
  );
}

export function Pill({
  children,
  dot,
  tone = 'plain',
  className,
}: {
  children: ReactNode;
  dot?: boolean;
  tone?: 'plain' | 'leaf' | 'coral' | 'gold' | 'tide' | 'glass';
  className?: string;
}) {
  const tones = {
    plain: 'bg-site-surface text-site-ink-muted border border-site-hairline',
    leaf: 'bg-site-leaf-soft text-site-leaf border border-site-leaf-line/60',
    coral: 'bg-site-coral-soft text-site-coral border border-site-coral/15',
    gold: 'bg-site-gold-soft text-site-gold border border-site-gold/15',
    tide: 'bg-site-tide-soft text-site-tide border border-site-tide/15',
    glass: 'glass text-site-ink',
  };
  const dots = {
    plain: 'bg-site-ink-faint',
    leaf: 'bg-site-leaf-bright',
    coral: 'bg-site-coral',
    gold: 'bg-site-gold',
    tide: 'bg-site-tide',
    glass: 'bg-site-leaf-bright',
  };
  return (
    <span
      className={cx(
        'inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-3 py-1 text-[0.8125rem]',
        tones[tone],
        className,
      )}
    >
      {dot && <span className={cx('h-1.5 w-1.5 rounded-full', dots[tone])} aria-hidden />}
      {children}
    </span>
  );
}

export function Flag({
  iso2,
  name,
  size = 'md',
  className,
}: {
  iso2: string | null | undefined;
  name: string;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  className?: string;
}) {
  const dims = {
    sm: 'h-4 w-6 rounded-[4px]',
    md: 'h-7 w-10 rounded-[7px]',
    lg: 'h-12 w-[4.5rem] rounded-[10px]',
    xl: 'h-[4.5rem] w-[6.75rem] rounded-[16px]',
  }[size];
  if (!iso2)
    return <span className={cx(dims, 'inline-block bg-site-tint', className)} aria-hidden />;
  return (
    <img
      src={flagUrl(iso2, size === 'xl' || size === 'lg' ? 320 : 80)}
      alt={`Flag of ${name}`}
      loading="lazy"
      className={cx(
        dims,
        'inline-block shrink-0 object-cover shadow-soft-sm ring-1 ring-black/5',
        className,
      )}
    />
  );
}

/** Small SVG trend line with a soft fill; colour follows whether the move is good. */
export function Spark({
  values,
  better = 'higher',
  width = 96,
  height = 28,
  className,
}: {
  values: number[];
  better?: 'higher' | 'lower' | 'neutral';
  width?: number;
  height?: number;
  className?: string;
}) {
  const uid = useId();
  const v = values.filter((x) => Number.isFinite(x));
  if (v.length < 2)
    return <span className={cx('inline-block', className)} style={{ width, height }} />;
  const min = Math.min(...v);
  const max = Math.max(...v);
  const span = max - min || 1;
  const pts = v.map((x, i) => [
    (i / (v.length - 1)) * width,
    height - 2 - ((x - min) / span) * (height - 4),
  ]);
  const line = pts.map(([x, y]) => `${x!.toFixed(1)},${y!.toFixed(1)}`).join(' ');
  const delta = v.at(-1)! - v[0]!;
  const good = better === 'neutral' ? null : better === 'higher' ? delta > 0 : delta < 0;
  const color = good == null ? 'var(--site-tide)' : good ? 'var(--site-leaf)' : 'var(--site-coral)';
  const id = `sp${uid.replace(/[^\w]/g, '')}`;
  return (
    <svg
      width={width}
      height={height}
      className={cx('inline-block overflow-visible', className)}
      aria-hidden
    >
      <defs>
        <linearGradient id={id} x1="0" x2="0" y1="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity={0.18} />
          <stop offset="100%" stopColor={color} stopOpacity={0} />
        </linearGradient>
      </defs>
      <polygon points={`0,${height} ${line} ${width},${height}`} fill={`url(#${id})`} />
      <polyline
        points={line}
        fill="none"
        stroke={color}
        strokeWidth={1.6}
        strokeLinejoin="round"
        strokeLinecap="round"
      />
      <circle cx={pts.at(-1)![0]} cy={pts.at(-1)![1]} r={2.4} fill={color} />
    </svg>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cx('skeleton rounded-panel', className)} aria-hidden />;
}

/** Quiet inline note for missing or not-yet-available data. */
export function Quiet({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <p
      className={cx(
        'rounded-panel border border-dashed border-site-hairline-strong px-4 py-3 text-sm leading-relaxed text-site-ink-faint',
        className,
      )}
    >
      {children}
    </p>
  );
}

export function Source({ children, className }: { children: ReactNode; className?: string }) {
  return <p className={cx('text-xs leading-relaxed text-site-ink-faint', className)}>{children}</p>;
}

export function NotAdvice({ className, dark }: { className?: string; dark?: boolean }) {
  return (
    <p
      className={cx(
        'text-xs leading-relaxed',
        dark ? 'text-white/60' : 'text-site-ink-faint',
        className,
      )}
    >
      Not investment advice. Scores summarise public data so you can ask better questions; they do
      not predict returns.
    </p>
  );
}

/** Horizontal bar for a 0–100 score. */
export function ScoreBar({
  value,
  dark,
  className,
  thick,
}: {
  value: number | null;
  dark?: boolean;
  className?: string;
  thick?: boolean;
}) {
  return (
    <div
      className={cx(
        'relative w-full overflow-hidden rounded-full',
        thick ? 'h-2.5' : 'h-1.5',
        dark ? 'bg-white/12' : 'bg-site-tint',
        className,
      )}
    >
      {value != null && (
        <div
          className={cx(
            'absolute inset-y-0 left-0 rounded-full transition-[width] duration-700 ease-out-expo',
            dark ? 'bg-gradient-to-r from-site-sage to-white' : scoreColor(value),
          )}
          style={{ width: `${Math.max(2, Math.min(100, value))}%` }}
        />
      )}
    </div>
  );
}

export function scoreColor(v: number): string {
  if (v >= 65) return 'bg-site-leaf';
  if (v >= 45) return 'bg-site-sage-deep';
  if (v >= 30) return 'bg-site-gold';
  return 'bg-site-coral';
}

export function Segmented<T extends string>({
  options,
  value,
  onChange,
  label,
  size = 'md',
}: {
  options: readonly { value: T; label: ReactNode }[];
  value: T;
  onChange: (v: T) => void;
  label: string;
  size?: 'sm' | 'md';
}) {
  return (
    <div
      role="radiogroup"
      aria-label={label}
      className="inline-flex max-w-full gap-0.5 overflow-x-auto rounded-[14px] bg-site-surface p-[5px] shadow-soft-sm ring-1 ring-site-hairline [scrollbar-width:none]"
    >
      {options.map((o) => {
        const on = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={on}
            onClick={() => onChange(o.value)}
            className={cx(
              'whitespace-nowrap rounded-[10px] font-medium transition-colors duration-300 ease-out-expo',
              size === 'sm' ? 'h-[34px] px-3 text-[0.8125rem]' : 'h-[38px] px-4 text-sm',
              on
                ? 'bg-site-ink text-white shadow-btn'
                : 'text-site-ink-muted hover:bg-site-cloud hover:text-site-ink',
            )}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

export function Chip({
  on,
  onClick,
  children,
}: {
  on: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={cx(
        'whitespace-nowrap rounded-full border px-3.5 py-1.5 text-[0.8125rem] transition-all duration-300 ease-out-expo',
        on
          ? 'border-site-leaf-line bg-site-leaf-soft text-site-leaf'
          : 'border-site-hairline bg-site-surface text-site-ink-muted hover:border-site-hairline-strong hover:text-site-ink',
      )}
    >
      {children}
    </button>
  );
}

/** Custom range input styled by `.kuber-range` in features/countries/range.css (inline). */
export function WeightSlider({
  label,
  hint,
  value,
  onChange,
  max = 3,
}: {
  label: string;
  hint?: string;
  value: number;
  onChange: (v: number) => void;
  max?: number;
}) {
  const pct = (value / max) * 100;
  return (
    <label className="block">
      <span className="flex items-baseline justify-between gap-3">
        <span className="text-[0.9375rem] text-site-ink">{label}</span>
        <span className="tabular text-sm text-site-ink-muted">
          {value === 0 ? 'Off' : `×${value.toFixed(1)}`}
        </span>
      </span>
      {hint && (
        <span className="mt-0.5 block text-xs leading-relaxed text-site-ink-faint">{hint}</span>
      )}
      <input
        type="range"
        min={0}
        max={max}
        step={0.5}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="kuber-range mt-3 w-full"
        style={{ ['--fill' as string]: `${pct}%` }}
        aria-label={`${label} weight`}
      />
    </label>
  );
}

export function RangeStyles() {
  return (
    <style>{`
.kuber-range{-webkit-appearance:none;appearance:none;height:22px;background:transparent;cursor:pointer}
.kuber-range:focus{outline:none}
.kuber-range::-webkit-slider-runnable-track{height:6px;border-radius:999px;background:linear-gradient(90deg,var(--site-leaf) 0,var(--site-leaf) var(--fill),var(--site-tint) var(--fill))}
.kuber-range::-moz-range-track{height:6px;border-radius:999px;background:var(--site-tint)}
.kuber-range::-moz-range-progress{height:6px;border-radius:999px;background:var(--site-leaf)}
.kuber-range::-webkit-slider-thumb{-webkit-appearance:none;margin-top:-7px;width:20px;height:20px;border-radius:50%;background:#fff;border:1px solid var(--site-hairline-strong);box-shadow:0 4px 12px -4px rgba(14,40,26,.35);transition:transform .35s cubic-bezier(.34,1.56,.64,1)}
.kuber-range::-moz-range-thumb{width:20px;height:20px;border-radius:50%;background:#fff;border:1px solid var(--site-hairline-strong);box-shadow:0 4px 12px -4px rgba(14,40,26,.35)}
.kuber-range:hover::-webkit-slider-thumb,.kuber-range:active::-webkit-slider-thumb{transform:scale(1.15)}
.kuber-range:focus-visible::-webkit-slider-thumb{outline:2px solid var(--site-leaf);outline-offset:2px}
`}</style>
  );
}

export function Card({
  children,
  className,
  tone = 'white',
}: {
  children: ReactNode;
  className?: string;
  tone?: 'white' | 'tint' | 'sage' | 'ink';
}) {
  const tones = {
    white: 'bg-site-surface border border-site-hairline shadow-card',
    tint: 'bg-site-paper border border-site-hairline',
    sage: 'bg-forest shadow-stage',
    ink: 'bg-site-ink text-white shadow-soft-lg',
  };
  return <div className={cx('rounded-card', tones[tone], className)}>{children}</div>;
}

/**
 * Inset hero "window": a sky-wash frame with top-only radius that starts under the floating
 * nav (it cancels the layout's header offset and re-adds it as inner padding).
 */
export function HeroFrame({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className="-mt-[128px] sm:-mt-[136px]">
      <header
        className={cx(
          'bg-sky-wash relative isolate mx-2 mt-2.5 overflow-hidden rounded-t-[clamp(20px,2.6vw,34px)] pt-[118px] sm:mx-3 sm:pt-[126px] lg:mx-5',
          className,
        )}
      >
        <div
          aria-hidden
          className="pointer-events-none absolute left-1/2 top-[58%] -z-10 h-[520px] w-[1100px] -translate-x-1/2 -translate-y-1/2 rounded-[50%] border border-[rgba(14,40,26,0.12)]"
        />
        <div
          aria-hidden
          className="pointer-events-none absolute inset-x-0 bottom-0 -z-10 h-[30%] bg-[linear-gradient(180deg,transparent,var(--site-bg)_90%)]"
        />
        {children}
      </header>
    </div>
  );
}
