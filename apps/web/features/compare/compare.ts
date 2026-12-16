/**
 * Compare: which countries, which rows, and who is ahead on each. Pure functions, no React,
 * tested in compare.test.ts.
 *
 * "Ahead" follows the indicator catalog's direction, with one exception: for inflation the
 * best reading is the one closest to a healthy 2.5%, so deflation never "wins". Rows with no
 * favourable direction (population, say) are shown but never marked.
 */

import {
  type CountryRecord,
  type Direction,
  makeScorer,
  oriented,
  type PillarInput,
  type Scorer,
  valueOf,
} from '@/features/countries/score';
import { RANKINGS, type RankingKey } from '@/features/rankings/configs';
import { rankRows } from '@/features/rankings/rank';
import { ROUTES } from '@/features/site/routes';
import { INDICATORS, type Indicator } from '@/lib/indicators';

export const MAX_COUNTRIES = 4;

/** What the page opens with when the link names no countries. */
export const DEFAULT_CODES = ['IND', 'CHN', 'USA'] as const;

/** One-click starting points. Codes the data does not know are dropped when used. */
export const GROUPS: readonly { key: string; label: string; codes: readonly string[] }[] = [
  { key: 'giants', label: 'Asia’s giants', codes: ['IND', 'CHN', 'IDN', 'JPN'] },
  { key: 'west', label: 'Big Western economies', codes: ['USA', 'DEU', 'GBR', 'FRA'] },
  { key: 'sea', label: 'Southeast Asia', codes: ['VNM', 'IDN', 'THA', 'PHL'] },
  { key: 'gulf', label: 'The Gulf', codes: ['ARE', 'SAU', 'QAT', 'OMN'] },
  { key: 'abroad', label: 'Popular for moving abroad', codes: ['CAN', 'AUS', 'GBR', 'DEU'] },
  { key: 'latam', label: 'Latin America', codes: ['BRA', 'MEX', 'CHL', 'COL'] },
];

/** Read `?c=IND,VNM`: upper-cased, known codes only, no repeats, at most four. */
export function parseCodes(param: string | null | undefined, known: ReadonlySet<string>): string[] {
  if (!param) return [];
  const out: string[] = [];
  for (const raw of param.split(',')) {
    const code = raw.trim().toUpperCase();
    if (!/^[A-Z]{3}$/.test(code) || !known.has(code) || out.includes(code)) continue;
    out.push(code);
    if (out.length === MAX_COUNTRIES) break;
  }
  return out;
}

/** Add a country unless it is already there or the comparison is full. */
export function addCode(codes: readonly string[], code: string): string[] {
  if (codes.includes(code) || codes.length >= MAX_COUNTRIES) return [...codes];
  return [...codes, code];
}

// ── direction ─────────────────────────────────────────────────────────────────

export const HEALTHY_INFLATION = 2.5;
const INFLATION_KEYS = new Set(['inflation', 'inflation_deflator', 'imf_inflation']);

/** Which way is better for a row, or null when neither way is. */
export function directionOf(ind: Pick<Indicator, 'key' | 'better'>): Direction | null {
  if (INFLATION_KEYS.has(ind.key)) return { target: HEALTHY_INFLATION };
  return ind.better === 'neutral' ? null : ind.better;
}

/** How the page says which way is better, for the row label. */
export function directionWords(dir: Direction | null): string | null {
  if (dir == null) return null;
  if (dir === 'higher') return 'Higher is better';
  if (dir === 'lower') return 'Lower is better';
  return `Closest to ${dir.target}% is best`;
}

/**
 * Positions of the best values. Empty when there is no direction, fewer than two values,
 * or every value ties (then nobody is ahead).
 */
export function bestIndexes(values: readonly (number | null)[], dir: Direction | null): number[] {
  if (dir == null) return [];
  const present: { x: number; i: number }[] = [];
  values.forEach((v, i) => {
    if (v != null && Number.isFinite(v)) present.push({ x: oriented(v, dir), i });
  });
  if (present.length < 2) return [];
  const top = Math.max(...present.map((p) => p.x));
  const winners = present.filter((p) => Math.abs(p.x - top) < 1e-9).map((p) => p.i);
  return winners.length === present.length ? [] : winners;
}

// ── the side-by-side rows ────────────────────────────────────────────────────

function inputFor(ind: Indicator, dir: Direction): PillarInput {
  return { key: ind.key, label: ind.label, direction: dir };
}

/** World percentiles for every indicator with a direction, across all countries. */
export function makeCompareScorer(records: readonly CountryRecord[]): Scorer {
  const inputs = INDICATORS.flatMap((ind) => {
    const dir = directionOf(ind);
    return dir ? [inputFor(ind, dir)] : [];
  });
  return makeScorer([...records], [{ key: 'all', label: 'All', description: '', inputs }]);
}

export interface CompareCell {
  value: number | null;
  year: number | undefined;
  /** Better than this share of countries (0–100); null without a direction or a value. */
  score: number | null;
  best: boolean;
}

export interface CompareRow {
  indicator: Indicator;
  direction: Direction | null;
  cells: CompareCell[];
  /** The year every reading shares, when they all share one. */
  commonYear: number | null;
}

/** One row per indicator that at least one of the countries reports. */
export function compareRows(
  selected: readonly CountryRecord[],
  scorer: Scorer,
  indicators: readonly Indicator[] = INDICATORS,
): CompareRow[] {
  return indicators.flatMap((ind) => {
    const values = selected.map((r) => valueOf(r, ind.key));
    if (values.every((v) => v == null)) return [];
    const direction = directionOf(ind);
    const best = new Set(bestIndexes(values, direction));
    const cells = selected.map((r, i): CompareCell => {
      const value = values[i] ?? null;
      return {
        value,
        year: value == null ? undefined : r.years?.[ind.key],
        score: value != null && direction ? scorer.inputScore(r, inputFor(ind, direction)) : null,
        best: best.has(i),
      };
    });
    const years = new Set(cells.filter((c) => c.value != null).map((c) => c.year));
    const only = years.size === 1 ? [...years][0] : undefined;
    return [{ indicator: ind, direction, cells, commonYear: only ?? null }];
  });
}

// ── who leads where ───────────────────────────────────────────────────────────

export interface Lead {
  key: string;
  label: string;
  /** World-percentile points between this country and the next best of the group. */
  margin: number;
  value: number;
}

/**
 * For each country, the rows where it is furthest ahead of the rest of the group, measured
 * in world percentiles so units never matter. Small leads (under `minMargin`) are left out.
 */
export function leads(rows: readonly CompareRow[], count: number, n = 3, minMargin = 10): Lead[][] {
  const out: Lead[][] = Array.from({ length: count }, () => []);
  for (const row of rows) {
    const scored = row.cells
      .map((c, i) => ({ s: c.score, v: c.value, i }))
      .filter((x): x is { s: number; v: number; i: number } => x.s != null && x.v != null)
      .sort((a, b) => b.s - a.s);
    if (scored.length < 2) continue;
    const [first, second] = [scored[0]!, scored[1]!];
    const margin = first.s - second.s;
    if (margin < minMargin || first.i >= count) continue;
    out[first.i]!.push({
      key: row.indicator.key,
      label: row.indicator.label,
      margin,
      value: first.v,
    });
  }
  return out.map((list) =>
    list.sort((a, b) => b.margin - a.margin || a.key.localeCompare(b.key)).slice(0, n),
  );
}

// ── the five rankings ─────────────────────────────────────────────────────────

export interface RankingEntry {
  score: number;
  rank: number;
  limited: boolean;
}

export interface RankingSummary {
  key: RankingKey;
  label: string;
  href: string;
  /** Countries ranked in that ranking. */
  of: number;
  /** One per selected country; null when it is outside the ranking or lacks the data. */
  entries: (RankingEntry | null)[];
  best: number[];
}

/** Where each country stands in every ranking, at the balanced weights. */
export function rankingSummaries(
  records: readonly CountryRecord[],
  codes: readonly string[],
): RankingSummary[] {
  return (Object.keys(RANKINGS) as RankingKey[]).map((key) => {
    const cfg = RANKINGS[key];
    const res = rankRows(records, cfg.pillars, cfg.presets[0]!.weights, {
      requireKeys: 'requireKeys' in cfg ? cfg.requireKeys : undefined,
    });
    const by = new Map(res.rows.map((r) => [r.record.iso3, r.score]));
    const entries = codes.map((code): RankingEntry | null => {
      const s = by.get(code);
      return s?.score != null && s.rank != null
        ? { score: s.score, rank: s.rank, limited: s.limitedData }
        : null;
    });
    const route = ROUTES[cfg.route];
    return {
      key,
      label: route.label,
      href: route.href,
      of: res.ranked,
      entries,
      best: bestIndexes(
        entries.map((e) => e?.score ?? null),
        'higher',
      ),
    };
  });
}

// ── CSV ───────────────────────────────────────────────────────────────────────

function csvCell(v: string | number | null | undefined): string {
  if (v == null) return '';
  const s = String(v);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** The comparison as a spreadsheet: raw values with their years, one row per indicator. */
export function compareCsv(
  countries: readonly { iso3: string; name: string }[],
  rows: readonly CompareRow[],
): string {
  const head = [
    'Indicator',
    'Category',
    'Unit',
    ...countries.flatMap((c) => [`${c.name} (${c.iso3})`, `${c.name} year`]),
  ];
  const lines = [head.map(csvCell).join(',')];
  for (const r of rows) {
    lines.push(
      [
        r.indicator.label,
        r.indicator.category,
        r.indicator.unit,
        ...r.cells.flatMap((c) => [c.value, c.year]),
      ]
        .map(csvCell)
        .join(','),
    );
  }
  return lines.join('\r\n') + '\r\n';
}
