/**
 * The country screener's filter engine: pure functions, no React, fully unit-tested
 * (filters.test.ts). The page, the URL, CSV export and presets all go through here.
 *
 * A range filter is open-ended on a side whose bound is null ("growth at least 5%").
 * Slider domains are taken from the data (2nd to 98th percentile, rounded outward to a
 * nice step), so a handful of outliers such as hyperinflation do not squash the track.
 * A thumb parked at the domain edge means "no limit on that side", so the outliers are
 * still included until the user moves it.
 */

import { INDICATOR_BY_KEY } from '@/lib/indicators';

// ── types ─────────────────────────────────────────────────────────────────────

export interface RangeFilter {
  key: string;
  /** Lower bound, inclusive; null = no lower limit. */
  lo: number | null;
  /** Upper bound, inclusive; null = no upper limit. */
  hi: number | null;
}

export type View = 'table' | 'map' | 'cards';

export interface Sort {
  key: string;
  dir: 'asc' | 'desc';
}

export interface ScreenState {
  filters: RangeFilter[];
  regions: string[];
  incomes: string[];
  q: string;
  sort: Sort;
  view: View;
}

/** The fields the screener needs from a country. */
export interface ScreenCountry {
  iso3: string;
  name: string;
  region: string | null;
  income_level: string | null;
  values: Record<string, number | undefined>;
}

export const DEFAULT_SORT: Sort = { key: 'gdp', dir: 'desc' };

export const EMPTY_STATE: ScreenState = {
  filters: [],
  regions: [],
  incomes: [],
  q: '',
  sort: DEFAULT_SORT,
  view: 'table',
};

export const MAX_FILTERS = 8;

// ── regions and income groups (World Bank names ⇄ short URL codes) ────────────

export const REGIONS = [
  { code: 'EAP', name: 'East Asia & Pacific', short: 'East Asia & Pacific' },
  { code: 'ECA', name: 'Europe & Central Asia', short: 'Europe & Central Asia' },
  { code: 'LAC', name: 'Latin America & Caribbean', short: 'Latin America' },
  {
    code: 'MENA',
    name: 'Middle East, North Africa, Afghanistan & Pakistan',
    short: 'Middle East & N. Africa',
  },
  { code: 'NA', name: 'North America', short: 'North America' },
  { code: 'SA', name: 'South Asia', short: 'South Asia' },
  { code: 'SSA', name: 'Sub-Saharan Africa', short: 'Sub-Saharan Africa' },
] as const;

export const INCOMES = [
  { code: 'H', name: 'High income', short: 'High' },
  { code: 'UM', name: 'Upper middle income', short: 'Upper middle' },
  { code: 'LM', name: 'Lower middle income', short: 'Lower middle' },
  { code: 'L', name: 'Low income', short: 'Low' },
] as const;

const REGION_BY_CODE = new Map<string, string>(REGIONS.map((r) => [r.code, r.name]));
const REGION_CODE = new Map<string, string>(REGIONS.map((r) => [r.name, r.code]));
const INCOME_BY_CODE = new Map<string, string>(INCOMES.map((r) => [r.code, r.name]));
const INCOME_CODE = new Map<string, string>(INCOMES.map((r) => [r.name, r.code]));

// ── domains ───────────────────────────────────────────────────────────────────

export interface Domain {
  min: number;
  max: number;
  step: number;
  /** Values present for this metric (countries with data). */
  count: number;
}

/** A 1, 2 or 5 × 10ⁿ step close to `raw`. */
export function niceStep(raw: number): number {
  if (!(raw > 0) || !Number.isFinite(raw)) return 1;
  const exp = Math.floor(Math.log10(raw));
  const base = raw / 10 ** exp;
  const nice = base < 1.5 ? 1 : base < 3.5 ? 2 : base < 7.5 ? 5 : 10;
  const step = nice * 10 ** exp;
  // Strip float noise such as 0.30000000000000004.
  return Number(step.toPrecision(12));
}

/** The q-quantile (0..1) of sorted values, linear interpolation. */
export function quantile(sorted: readonly number[], q: number): number {
  if (!sorted.length) return NaN;
  const pos = (sorted.length - 1) * Math.min(1, Math.max(0, q));
  const i = Math.floor(pos);
  const frac = pos - i;
  const a = sorted[i]!;
  const b = sorted[Math.min(i + 1, sorted.length - 1)]!;
  return a + (b - a) * frac;
}

/** The slider domain for one metric across countries; null when nobody has data. */
export function domainFor(values: readonly (number | null | undefined)[]): Domain | null {
  const v = values
    .filter((x): x is number => x != null && Number.isFinite(x))
    .sort((a, b) => a - b);
  if (!v.length) return null;
  let lo = quantile(v, 0.02);
  let hi = quantile(v, 0.98);
  if (hi === lo) {
    lo = v[0]!;
    hi = v[v.length - 1]!;
  }
  if (hi === lo) hi = lo + 1;
  const step = niceStep((hi - lo) / 100);
  const min = Number((Math.floor(lo / step) * step).toPrecision(12));
  const max = Number((Math.ceil(hi / step) * step).toPrecision(12));
  return { min, max, step, count: v.length };
}

/** Slider value for a filter: open sides sit at the domain edges. */
export function sliderValue(f: RangeFilter, d: Domain): [number, number] {
  return [f.lo ?? d.min, f.hi ?? d.max];
}

/** Filter from a slider value: a thumb at the edge opens that side. */
export function fromSlider(key: string, [a, b]: readonly [number, number], d: Domain): RangeFilter {
  return { key, lo: a <= d.min ? null : a, hi: b >= d.max ? null : b };
}

export const isOpen = (f: RangeFilter) => f.lo == null && f.hi == null;

// ── matching ──────────────────────────────────────────────────────────────────

/** True when the country passes one range filter. Missing data fails an active filter. */
export function passes(c: ScreenCountry, f: RangeFilter): boolean {
  if (isOpen(f)) return true;
  const v = c.values[f.key];
  if (v == null || !Number.isFinite(v)) return false;
  if (f.lo != null && v < f.lo) return false;
  if (f.hi != null && v > f.hi) return false;
  return true;
}

const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

export function matchesText(c: ScreenCountry, q: string): boolean {
  const t = norm(q.trim());
  if (!t) return true;
  return norm(c.name).includes(t) || c.iso3.toLowerCase() === t;
}

export function matchesGroups(c: ScreenCountry, s: Pick<ScreenState, 'regions' | 'incomes'>) {
  if (s.regions.length && !s.regions.includes(c.region ?? '')) return false;
  if (s.incomes.length && !s.incomes.includes(c.income_level ?? '')) return false;
  return true;
}

/** Countries passing every filter, the region and income choices and the text search. */
export function applyScreen(list: readonly ScreenCountry[], s: ScreenState): ScreenCountry[] {
  return list.filter(
    (c) => matchesText(c, s.q) && matchesGroups(c, s) && s.filters.every((f) => passes(c, f)),
  );
}

export interface FunnelStep {
  label: string;
  /** Countries left after this step. */
  count: number;
  /** Filter key, for range steps. */
  key?: string;
}

/**
 * How the world narrows, step by step: groups first, then each active range filter in order.
 * The last step's count equals applyScreen(...).length (without the text search).
 */
export function funnel(
  list: readonly ScreenCountry[],
  s: ScreenState,
  labelOf: (key: string) => string,
): FunnelStep[] {
  const steps: FunnelStep[] = [{ label: 'All economies', count: list.length }];
  let left = list.slice();
  if (s.regions.length || s.incomes.length) {
    left = left.filter((c) => matchesGroups(c, s));
    const parts = [
      s.regions.length
        ? `${s.regions.length === 1 ? 'Region' : `${s.regions.length} regions`}`
        : '',
      s.incomes.length
        ? `${s.incomes.length === 1 ? 'Income group' : `${s.incomes.length} income groups`}`
        : '',
    ].filter(Boolean);
    steps.push({ label: parts.join(' and '), count: left.length });
  }
  for (const f of s.filters) {
    if (isOpen(f)) continue;
    left = left.filter((c) => passes(c, f));
    steps.push({ label: labelOf(f.key), count: left.length, key: f.key });
  }
  return steps;
}

/** How many countries lack a value for `key` (they drop out once a filter on it is active). */
export function missingCount(list: readonly ScreenCountry[], key: string): number {
  return list.reduce((n, c) => (c.values[key] == null ? n + 1 : n), 0);
}

// ── sorting ───────────────────────────────────────────────────────────────────

/** Sort by a metric or 'name'; countries without the value always go last. */
export function sortCountries(list: readonly ScreenCountry[], sort: Sort): ScreenCountry[] {
  const out = list.slice();
  const sign = sort.dir === 'asc' ? 1 : -1;
  if (sort.key === 'name') {
    return out.sort((a, b) => sign * a.name.localeCompare(b.name));
  }
  return out.sort((a, b) => {
    const x = a.values[sort.key];
    const y = b.values[sort.key];
    if (x == null && y == null) return a.name.localeCompare(b.name);
    if (x == null) return 1;
    if (y == null) return -1;
    return sign * (x - y) || a.name.localeCompare(b.name);
  });
}

// ── URL state ─────────────────────────────────────────────────────────────────

const fmtNum = (n: number) => String(Number(n.toPrecision(10)));

function encodeFilter(f: RangeFilter): string {
  return `${f.key}:${f.lo == null ? '' : fmtNum(f.lo)}~${f.hi == null ? '' : fmtNum(f.hi)}`;
}

function parseBound(s: string | undefined): number | null | undefined {
  if (s == null || s === '') return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : undefined;
}

/** `?f=gdp_growth:5~,inflation:~4&r=SA,EAP&i=UM&s=-gdp&v=map&q=ind` ⇄ state. */
export function encodeState(s: ScreenState): URLSearchParams {
  const p = new URLSearchParams();
  if (s.filters.length) p.set('f', s.filters.map(encodeFilter).join(','));
  const r = s.regions.map((n) => REGION_CODE.get(n)).filter(Boolean);
  if (r.length) p.set('r', r.join(','));
  const i = s.incomes.map((n) => INCOME_CODE.get(n)).filter(Boolean);
  if (i.length) p.set('i', i.join(','));
  if (s.sort.key !== DEFAULT_SORT.key || s.sort.dir !== DEFAULT_SORT.dir) {
    p.set('s', `${s.sort.dir === 'desc' ? '-' : ''}${s.sort.key}`);
  }
  if (s.view !== 'table') p.set('v', s.view);
  if (s.q.trim()) p.set('q', s.q.trim());
  return p;
}

/** Parse URL params; unknown metrics, codes and malformed parts are dropped, never thrown. */
export function decodeState(p: URLSearchParams): ScreenState {
  const filters: RangeFilter[] = [];
  const seen = new Set<string>();
  for (const part of (p.get('f') ?? '').split(',')) {
    const m = /^([a-z0-9_]+):([^~]*)~(.*)$/.exec(part.trim());
    if (!m) continue;
    const key = m[1]!;
    if (!INDICATOR_BY_KEY[key] || seen.has(key)) continue;
    const lo = parseBound(m[2]);
    const hi = parseBound(m[3]);
    if (lo === undefined || hi === undefined) continue;
    seen.add(key);
    filters.push(lo != null && hi != null && lo > hi ? { key, lo: hi, hi: lo } : { key, lo, hi });
    if (filters.length >= MAX_FILTERS) break;
  }
  const list = (k: string, map: Map<string, string>) =>
    (p.get(k) ?? '')
      .split(',')
      .map((c) => map.get(c.trim().toUpperCase()))
      .filter((x): x is string => !!x);
  const rawSort = p.get('s') ?? '';
  const sortKey = rawSort.replace(/^-/, '');
  const sort: Sort =
    sortKey && (sortKey === 'name' || INDICATOR_BY_KEY[sortKey])
      ? { key: sortKey, dir: rawSort.startsWith('-') ? 'desc' : 'asc' }
      : DEFAULT_SORT;
  const v = p.get('v');
  return {
    filters,
    regions: [...new Set(list('r', REGION_BY_CODE))],
    incomes: [...new Set(list('i', INCOME_BY_CODE))],
    q: (p.get('q') ?? '').slice(0, 60),
    sort,
    view: v === 'map' || v === 'cards' ? v : 'table',
  };
}

// ── CSV ───────────────────────────────────────────────────────────────────────

function csvCell(v: string | number | null | undefined): string {
  if (v == null) return '';
  const s = typeof v === 'number' ? fmtNum(v) : v;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** CSV with raw values (no formatting) so spreadsheets can compute with them. */
export function toCsv(
  rows: readonly ScreenCountry[],
  columns: readonly { key: string; label: string }[],
): string {
  const head = ['Country', 'ISO3', 'Region', 'Income group', ...columns.map((c) => c.label)];
  const lines = [head.map(csvCell).join(',')];
  for (const r of rows) {
    lines.push(
      [r.name, r.iso3, r.region, r.income_level, ...columns.map((c) => r.values[c.key])]
        .map(csvCell)
        .join(','),
    );
  }
  return lines.join('\r\n') + '\r\n';
}

// ── presets ───────────────────────────────────────────────────────────────────

export interface Preset {
  id: string;
  label: string;
  /** Who it is for, in one short sentence. */
  blurb: string;
  filters: RangeFilter[];
  sort: Sort;
  incomes?: string[];
}

export const PRESETS: readonly Preset[] = [
  {
    id: 'growth',
    label: 'Fast growth, tame prices',
    blurb: 'Economies growing at least 4% a year with inflation under 5%.',
    filters: [
      { key: 'gdp_growth', lo: 4, hi: null },
      { key: 'inflation', lo: null, hi: 5 },
    ],
    sort: { key: 'gdp_growth', dir: 'desc' },
  },
  {
    id: 'outlook',
    label: 'Strong IMF outlook',
    blurb: 'IMF expects 4%+ growth this year, with government debt under 70% of GDP.',
    filters: [
      { key: 'imf_gdp_growth', lo: 4, hi: null },
      { key: 'imf_govt_debt', lo: null, hi: 70 },
    ],
    sort: { key: 'imf_gdp_growth', dir: 'desc' },
  },
  {
    id: 'stable',
    label: 'Stable and well run',
    blurb: 'Above-average rule of law and political stability, inflation under 4%.',
    filters: [
      { key: 'rule_of_law', lo: 0.5, hi: null },
      { key: 'political_stability', lo: 0.3, hi: null },
      { key: 'inflation', lo: null, hi: 4 },
    ],
    sort: { key: 'rule_of_law', dir: 'desc' },
  },
  {
    id: 'affordable',
    label: 'Good income, lower prices',
    blurb: 'Incomes above $20k (PPP) where prices are under 70% of US levels.',
    filters: [
      { key: 'gdp_per_capita_ppp', lo: 20000, hi: null },
      { key: 'price_level', lo: null, hi: 70 },
    ],
    sort: { key: 'price_level', dir: 'asc' },
  },
  {
    id: 'housing',
    label: 'House prices beating inflation',
    blurb: 'Real house prices up more than 2% over the last year (BIS data).',
    filters: [{ key: 'housing_real_yoy', lo: 2, hi: null }],
    sort: { key: 'housing_real_yoy', dir: 'desc' },
  },
  {
    id: 'jobs',
    label: 'Low unemployment, rich',
    blurb: 'High-income economies with unemployment under 5%.',
    filters: [{ key: 'unemployment', lo: null, hi: 5 }],
    incomes: ['High income'],
    sort: { key: 'unemployment', dir: 'asc' },
  },
  {
    id: 'cushion',
    label: 'Big FX cushion',
    blurb: 'Reserves covering at least 8 months of imports and a current-account surplus.',
    filters: [
      { key: 'reserves_months', lo: 8, hi: null },
      { key: 'current_account', lo: 0, hi: null },
    ],
    sort: { key: 'reserves_months', dir: 'desc' },
  },
];

export function presetState(p: Preset, view: View): ScreenState {
  return {
    ...EMPTY_STATE,
    filters: p.filters.map((f) => ({ ...f })),
    incomes: p.incomes ? [...p.incomes] : [],
    sort: { ...p.sort },
    view,
  };
}

/** The preset the state currently equals, if any (to highlight its chip). */
export function activePreset(s: ScreenState): string | null {
  const same = (a: RangeFilter[], b: RangeFilter[]) =>
    a.length === b.length &&
    a.every((f, i) => f.key === b[i]!.key && f.lo === b[i]!.lo && f.hi === b[i]!.hi);
  const p = PRESETS.find(
    (p) =>
      same(s.filters, p.filters) &&
      s.regions.length === 0 &&
      (p.incomes ?? []).join() === s.incomes.join(),
  );
  return p?.id ?? null;
}
