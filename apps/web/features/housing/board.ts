/**
 * The global house-price board: pure selection, sorting and summary logic over the BIS rows.
 * Growth values are percent (3.2 = 3.2%). Unit-tested in board.test.ts.
 */

import type { ApiHousingRow } from '@/lib/api/site';

export type Basis = 'real' | 'nominal';
export type Horizon = 'yoy' | 'cagr_5y' | 'cagr_10y';

export const HORIZONS: readonly { key: Horizon; label: string; long: string }[] = [
  { key: 'yoy', label: 'Last year', long: 'over the last 12 months' },
  { key: 'cagr_5y', label: '5 years', long: 'a year over the last 5 years' },
  { key: 'cagr_10y', label: '10 years', long: 'a year over the last 10 years' },
];

export const BASES: readonly { key: Basis; label: string }[] = [
  { key: 'real', label: 'After inflation' },
  { key: 'nominal', label: 'In local money' },
];

type GrowthField = `${Basis}_${Horizon}`;

/** The growth value for a basis and horizon, or null when BIS lacks the history. */
export function growth(row: ApiHousingRow, basis: Basis, horizon: Horizon): number | null {
  const v = row[`${basis}_${horizon}` as GrowthField];
  return v == null || !Number.isFinite(v) ? null : v;
}

/** How much of the nominal rise consumer inflation took away (nominal − real), in points. */
export function inflationBite(row: ApiHousingRow, horizon: Horizon): number | null {
  const n = growth(row, 'nominal', horizon);
  const r = growth(row, 'real', horizon);
  return n == null || r == null ? null : n - r;
}

/** Rows with a value for the measure, highest first (ties by name); rows without go last. */
export function rankRows(
  rows: readonly ApiHousingRow[],
  basis: Basis,
  horizon: Horizon,
  dir: 'desc' | 'asc' = 'desc',
): ApiHousingRow[] {
  const sign = dir === 'desc' ? -1 : 1;
  return rows.slice().sort((a, b) => {
    const x = growth(a, basis, horizon);
    const y = growth(b, basis, horizon);
    if (x == null && y == null) return a.name.localeCompare(b.name);
    if (x == null) return 1;
    if (y == null) return -1;
    return sign * (x - y) || a.name.localeCompare(b.name);
  });
}

export interface BoardSummary {
  /** Rows with a value for the measure. */
  count: number;
  rising: number;
  falling: number;
  median: number | null;
  top: { row: ApiHousingRow; value: number } | null;
  bottom: { row: ApiHousingRow; value: number } | null;
}

export function summarise(
  rows: readonly ApiHousingRow[],
  basis: Basis,
  horizon: Horizon,
): BoardSummary {
  const vals = rows
    .map((row) => ({ row, value: growth(row, basis, horizon) }))
    .filter((x): x is { row: ApiHousingRow; value: number } => x.value != null)
    .sort((a, b) => a.value - b.value);
  const n = vals.length;
  const median =
    n === 0
      ? null
      : n % 2
        ? vals[(n - 1) / 2]!.value
        : (vals[n / 2 - 1]!.value + vals[n / 2]!.value) / 2;
  return {
    count: n,
    rising: vals.filter((v) => v.value > 0).length,
    falling: vals.filter((v) => v.value < 0).length,
    median,
    top: vals.at(-1) ?? null,
    bottom: vals[0] ?? null,
  };
}

/** A symmetric-enough axis for the dot plot: covers both bases and always includes zero. */
export function axis(rows: readonly ApiHousingRow[], horizon: Horizon): [number, number] {
  let lo = 0;
  let hi = 0;
  for (const r of rows) {
    for (const b of ['real', 'nominal'] as const) {
      const v = growth(r, b, horizon);
      if (v == null) continue;
      lo = Math.min(lo, v);
      hi = Math.max(hi, v);
    }
  }
  const pad = Math.max(1, (hi - lo) * 0.06);
  return [Math.floor(lo - pad), Math.ceil(hi + pad)];
}

/** Position of a value on [lo, hi] as a 0–100 percentage, clamped. */
export function pos(v: number, [lo, hi]: readonly [number, number]): number {
  if (hi === lo) return 50;
  return Math.min(100, Math.max(0, ((v - lo) / (hi - lo)) * 100));
}

/** "Q2 2026" for a quarter-start ISO date. */
export function quarterLabel(iso: string): string {
  const m = Number(iso.slice(5, 7));
  return `Q${Math.ceil(m / 3)} ${iso.slice(0, 4)}`;
}
