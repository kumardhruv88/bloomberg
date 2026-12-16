import { useId, type ReactNode } from 'react';
import { pp, signedPct, signedPercent, tone, verdict, verdictText, type Better } from '../format';
import { cx } from './cx';
import { Skeleton } from './states';

/**
 * Numbers and small charts.
 *   Delta      a signed change with ▲/▼, coloured by whether the move is good (`better`).
 *   Change     the bare coloured signed percent (fraction in), for dense tables.
 *   ChangePill the same in a soft pill, for headline moves.
 *   Sparkline  a tiny SVG trend line.
 *   Stat       a KPI tile: label, serif value with unit, delta, sparkline and source.
 */

const DARK_TEXT = {
  good: 'text-site-go-light',
  bad: 'text-site-rose',
  neutral: 'text-white/60',
} as const;

/** How `Delta.value` is expressed. Market moves are fractions; indicator changes are points. */
export type DeltaKind = 'fraction' | 'percent' | 'points' | 'number';

function deltaText(value: number | null | undefined, kind: DeltaKind, decimals?: number): string {
  switch (kind) {
    case 'fraction':
      return signedPct(value, decimals ?? 2);
    case 'percent':
      return signedPercent(value, decimals ?? 1);
    case 'points':
      return pp(value, decimals ?? 1);
    default: {
      if (value == null || !Number.isFinite(value)) return '—';
      const s = Math.abs(value).toFixed(decimals ?? 2);
      return `${Number(s) === 0 ? '' : value > 0 ? '+' : '−'}${s}`;
    }
  }
}

export function Delta({
  value,
  kind = 'fraction',
  better = 'higher',
  decimals,
  arrow = true,
  suffix,
  onDark = false,
  className,
}: {
  value: number | null | undefined;
  kind?: DeltaKind;
  /** Which direction is good news; 'neutral' keeps the move grey. */
  better?: Better;
  decimals?: number;
  arrow?: boolean;
  /** Trailing context, e.g. "today" or "1Y". */
  suffix?: ReactNode;
  /** Use the bright green / soft coral that read on ink, forest and photo backgrounds. */
  onDark?: boolean;
  className?: string;
}) {
  const text = deltaText(value, kind, decimals);
  // Direction follows what is shown: a value that rounds to zero is flat, not "down".
  const shownZero = !/[1-9]/.test(text);
  const t = shownZero ? 'flat' : tone(value);
  const v = shownZero ? 'neutral' : verdict(value, better);
  const colour = onDark ? DARK_TEXT[v] : verdictText[v];
  return (
    <span
      className={cx(
        'tabular inline-flex items-baseline gap-1 whitespace-nowrap',
        colour,
        className,
      )}
    >
      {arrow && t !== 'flat' && (
        <span aria-hidden className="text-[0.72em]">
          {t === 'up' ? '▲' : '▼'}
        </span>
      )}
      <span className="sr-only">{t === 'up' ? 'up ' : t === 'down' ? 'down ' : ''}</span>
      <span>{arrow ? text.replace(/^[+−]/, '') : text}</span>
      {suffix && (
        <span className={onDark ? 'text-current opacity-60' : 'text-site-ink-faint'}>{suffix}</span>
      )}
    </span>
  );
}

/** Coloured signed percent from a FRACTION (0.0123 → +1.23%). Up is green. */
export function Change({
  fraction,
  decimals = 2,
  className,
}: {
  fraction: number | null | undefined;
  decimals?: number;
  className?: string;
}) {
  const v = verdict(fraction, 'higher');
  return (
    <span className={cx('tabular whitespace-nowrap', verdictText[v], className)}>
      {signedPct(fraction, decimals)}
    </span>
  );
}

/** Soft pill for headline moves, from a FRACTION. */
export function ChangePill({
  fraction,
  decimals = 2,
  className,
}: {
  fraction: number | null | undefined;
  decimals?: number;
  className?: string;
}) {
  const t = tone(fraction);
  return (
    <span
      className={cx(
        'tabular inline-flex min-w-[64px] items-center justify-center rounded-[10px] px-2.5 py-0.5 text-[12.5px] font-semibold',
        t === 'up'
          ? 'bg-site-leaf-soft text-site-leaf'
          : t === 'down'
            ? 'bg-site-coral-soft text-site-coral'
            : 'bg-site-cloud text-site-ink-muted',
        className,
      )}
    >
      {signedPct(fraction, decimals)}
    </span>
  );
}

// ── sparkline ─────────────────────────────────────────────────────────────────

export interface SparklineProps {
  values: (number | null | undefined)[];
  width?: number;
  height?: number;
  /** CSS colour. Defaults to green/coral by direction and `better`. */
  color?: string;
  better?: Better;
  fill?: boolean;
  /** Dot on the last point. */
  dot?: boolean;
  /** Stretch to the parent's width (the viewBox scales; stroke stays crisp). */
  fluid?: boolean;
  /** Accessible summary, e.g. "Inflation 2014–2024, from 5.8% to 4.9%". Omit for decorative use. */
  label?: string;
  className?: string;
}

/** Points for a sparkline path, scaled into a width×height box with a 2px inset. Exported for tests. */
export function sparkPoints(values: number[], width: number, height: number): [number, number][] {
  if (values.length < 2) return [];
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const step = width / (values.length - 1);
  return values.map((v, i) => [i * step, height - 2 - ((v - min) / span) * (height - 4)]);
}

export function Sparkline({
  values,
  width = 96,
  height = 28,
  color,
  better = 'higher',
  fill = true,
  dot = false,
  fluid = false,
  label,
  className,
}: SparklineProps) {
  const gid = useId().replace(/[^a-zA-Z0-9]/g, '');
  const pts = values.filter((v): v is number => v != null && Number.isFinite(v));
  const box = { width: fluid ? '100%' : width, height };
  if (pts.length < 2)
    return <span aria-hidden className={cx('inline-block', className)} style={box} />;
  const coords = sparkPoints(pts, width, height);
  const d = coords.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)}`).join('');
  const v = verdict(pts[pts.length - 1]! - pts[0]!, better);
  const stroke =
    color ??
    (v === 'good'
      ? 'var(--site-leaf)'
      : v === 'bad'
        ? 'var(--site-coral)'
        : 'var(--site-sage-deep)');
  const [lx, ly] = coords[coords.length - 1]!;
  return (
    <svg
      width={box.width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      preserveAspectRatio="none"
      className={cx('overflow-visible', className)}
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
    >
      {fill && (
        <>
          <defs>
            <linearGradient id={`sp${gid}`} x1="0" x2="0" y1="0" y2="1">
              <stop offset="0%" stopColor={stroke} stopOpacity="0.2" />
              <stop offset="100%" stopColor={stroke} stopOpacity="0" />
            </linearGradient>
          </defs>
          <path d={`${d}L${width},${height}L0,${height}Z`} fill={`url(#sp${gid})`} />
        </>
      )}
      <path
        d={d}
        fill="none"
        stroke={stroke}
        strokeWidth="1.6"
        strokeLinejoin="round"
        strokeLinecap="round"
        vectorEffect="non-scaling-stroke"
      />
      {dot && !fluid && <circle cx={lx} cy={ly} r="2.6" fill={stroke} />}
    </svg>
  );
}

/** Kept for existing callers. */
export const Spark = Sparkline;

// ── stat / KPI tile ───────────────────────────────────────────────────────────

export type StatTone = 'light' | 'ink' | 'sage' | 'forest';

const STAT_TONE: Record<StatTone, { box: string; label: string; value: string; foot: string }> = {
  light: {
    box: 'bg-site-surface',
    label: 'text-site-ink-faint',
    value: 'text-site-ink',
    foot: 'text-site-ink-faint',
  },
  ink: {
    box: 'bg-site-ink text-white',
    label: 'text-white/60',
    value: 'text-white',
    foot: 'text-white/55',
  },
  sage: {
    box: 'bg-site-sage text-site-sage-ink',
    label: 'text-site-sage-ink/75',
    value: 'text-site-sage-ink',
    foot: 'text-site-sage-ink/70',
  },
  forest: { box: 'bg-forest', label: 'text-white/60', value: 'text-white', foot: 'text-white/55' },
};

export function Stat({
  label,
  value,
  unit,
  delta,
  spark,
  source,
  hint,
  tone: t = 'light',
  loading = false,
  size = 'md',
  className,
}: {
  label: ReactNode;
  /** The formatted value ("4.9", "$3.9T"). */
  value: ReactNode;
  /** Small unit after the value ("%", "yrs"). */
  unit?: ReactNode;
  /** A <Delta/> or any small node under the value. */
  delta?: ReactNode;
  spark?: SparklineProps;
  /** "World Bank · 2024" */
  source?: ReactNode;
  /** One plain-language line under the label. */
  hint?: ReactNode;
  tone?: StatTone;
  loading?: boolean;
  size?: 'sm' | 'md';
  className?: string;
}) {
  const s = STAT_TONE[t];
  return (
    <div
      className={cx(
        'flex min-w-0 flex-col rounded-tile p-5',
        t === 'light' && 'shadow-[0_1px_2px_rgba(14,17,16,0.04)] ring-1 ring-site-hairline/70',
        s.box,
        className,
      )}
      aria-busy={loading || undefined}
    >
      <p className={cx('text-[13px] font-medium', s.label)}>{label}</p>
      {hint && <p className={cx('mt-0.5 text-[12px] leading-snug', s.foot)}>{hint}</p>}
      <div className="mt-auto flex items-end justify-between gap-3 pt-4">
        <div className="min-w-0">
          {loading ? (
            <Skeleton
              className={cx('h-[0.9em] w-24', size === 'sm' ? 'text-[30px]' : 'text-[42px]')}
            />
          ) : (
            <p
              className={cx(
                'tabular animate-value font-serif leading-none tracking-[-0.03em]',
                size === 'sm' ? 'text-[30px]' : 'text-[42px]',
                s.value,
              )}
            >
              {value}
              {unit && (
                <small className="ml-1 font-ui text-[15px] font-normal tracking-normal opacity-70">
                  {unit}
                </small>
              )}
            </p>
          )}
          {delta && !loading && <div className="mt-2 text-[13px]">{delta}</div>}
        </div>
        {spark && !loading && (
          <Sparkline width={84} height={32} dot {...spark} className="mb-1 shrink-0" />
        )}
      </div>
      {source && <p className={cx('mt-4 text-[11.5px]', s.foot)}>{source}</p>}
    </div>
  );
}

/** Alias: some pages call it a KPI tile. */
export const KpiTile = Stat;
