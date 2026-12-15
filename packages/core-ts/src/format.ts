/** Number formatting for dense financial UIs. All output uses tabular-friendly ASCII. */

export type NumberSystem = 'intl' | 'indian';

export interface FormatOptions {
  decimals?: number;
  system?: NumberSystem;
}

const DASH = '—';

function isFiniteNumber(v: number | null | undefined): v is number {
  return typeof v === 'number' && Number.isFinite(v);
}

/** 1234567.891 → "1,234,567.89" (intl) or "12,34,567.89" (indian). */
export function formatNumber(value: number | null | undefined, opts: FormatOptions = {}): string {
  if (!isFiniteNumber(value)) return DASH;
  const { decimals = 2, system = 'intl' } = opts;
  return new Intl.NumberFormat(system === 'indian' ? 'en-IN' : 'en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(value);
}

const INTL_UNITS: [number, string][] = [
  [1e12, 'T'],
  [1e9, 'B'],
  [1e6, 'M'],
  [1e3, 'K'],
];
const INDIAN_UNITS: [number, string][] = [
  [1e7, 'Cr'],
  [1e5, 'L'],
  [1e3, 'K'],
];

/** 2_950_000_000 → "2.95B" (intl) · 2_950_000_000 → "295.00Cr" (indian). */
export function formatCompact(value: number | null | undefined, opts: FormatOptions = {}): string {
  if (!isFiniteNumber(value)) return DASH;
  const { decimals = 2, system = 'intl' } = opts;
  const abs = Math.abs(value);
  const units = system === 'indian' ? INDIAN_UNITS : INTL_UNITS;
  for (const [size, suffix] of units) {
    if (abs >= size) {
      return `${formatNumber(value / size, { decimals, system })}${suffix}`;
    }
  }
  return formatNumber(value, { decimals, system });
}

/** 0.0123 → "+1.23%" ; values are fractions, not percentages. */
export function formatPercent(
  fraction: number | null | undefined,
  { decimals = 2, signed = true }: { decimals?: number; signed?: boolean } = {},
): string {
  if (!isFiniteNumber(fraction)) return DASH;
  const pct = fraction * 100;
  const text = Math.abs(pct).toFixed(decimals);
  if (Number(text) === 0) return `${(0).toFixed(decimals)}%`;
  const sign = pct < 0 ? '-' : signed ? '+' : '';
  return `${sign}${text}%`;
}

/** Signed absolute change: 1.5 → "+1.50", -0.2 → "-0.20". */
export function formatChange(value: number | null | undefined, decimals = 2): string {
  if (!isFiniteNumber(value)) return DASH;
  const text = Math.abs(value).toFixed(decimals);
  if (Number(text) === 0) return (0).toFixed(decimals);
  return `${value < 0 ? '-' : '+'}${text}`;
}

export type Direction = 'up' | 'down' | 'flat';

export function direction(value: number | null | undefined): Direction {
  if (!isFiniteNumber(value) || value === 0) return 'flat';
  return value > 0 ? 'up' : 'down';
}
