/**
 * The world trade board: pure logic, unit-tested in board.test.ts.
 * Dollar values are USD; percentages are percent (46.2 = 46.2%), as the World Bank publishes them.
 */

export interface YearValue {
  value: number;
  year: number;
}

/** The fields of a country list row this board reads. */
export interface CountryLike {
  iso3: string;
  iso2: string;
  name: string;
  region: string | null;
  latest: Record<string, YearValue | undefined>;
}

export interface TradeRow {
  iso3: string;
  iso2: string;
  name: string;
  region: string | null;
  exports: YearValue | null;
  imports: YearValue | null;
  /** Exports minus imports of goods and services, only when both are for the same year. */
  net: YearValue | null;
  openness: YearValue | null;
  currentAccount: YearValue | null;
  hightech: YearValue | null;
  gdp: YearValue | null;
}

export type MetricKey = 'exports' | 'imports' | 'net' | 'openness' | 'currentAccount' | 'hightech';

export interface Metric {
  key: MetricKey;
  label: string;
  /** How the metric is written in a sentence: "ranked by …". */
  phrase: string;
  unit: 'usd' | 'pct';
  /** Signed metrics are drawn as bars either side of zero. */
  signed: boolean;
  help: string;
}

export const METRICS: readonly Metric[] = [
  {
    key: 'exports',
    label: 'Exports',
    phrase: 'exports',
    unit: 'usd',
    signed: false,
    help: 'Goods and services sold abroad in a year, in US dollars.',
  },
  {
    key: 'imports',
    label: 'Imports',
    phrase: 'imports',
    unit: 'usd',
    signed: false,
    help: 'Goods and services bought from abroad in a year, in US dollars.',
  },
  {
    key: 'net',
    label: 'Trade balance',
    phrase: 'trade balance',
    unit: 'usd',
    signed: true,
    help: 'Exports minus imports of goods and services. Above zero is a surplus.',
  },
  {
    key: 'openness',
    label: 'Openness',
    phrase: 'trade as a share of GDP',
    unit: 'pct',
    signed: false,
    help: 'Exports plus imports as a share of GDP. Trading hubs can pass 100%.',
  },
  {
    key: 'currentAccount',
    label: 'Current account',
    phrase: 'current account',
    unit: 'pct',
    signed: true,
    help: 'Trade plus income and transfers from abroad, as a share of GDP. Above zero is a surplus.',
  },
  {
    key: 'hightech',
    label: 'High-tech share',
    phrase: 'high-tech share of manufactured exports',
    unit: 'pct',
    signed: false,
    help: 'Share of manufactured exports that are high technology: chips, aircraft, medicines.',
  },
];

export const METRIC_BY_KEY = Object.fromEntries(METRICS.map((m) => [m.key, m])) as Record<
  MetricKey,
  Metric
>;

const pick = (c: CountryLike, key: string): YearValue | null => {
  const v = c.latest[key];
  return v && Number.isFinite(v.value) ? { value: v.value, year: v.year } : null;
};

export function toTradeRow(c: CountryLike): TradeRow {
  const exports = pick(c, 'exports');
  const imports = pick(c, 'imports');
  return {
    iso3: c.iso3,
    iso2: c.iso2,
    name: c.name,
    region: c.region,
    exports,
    imports,
    net:
      exports && imports && exports.year === imports.year
        ? { value: exports.value - imports.value, year: exports.year }
        : null,
    openness: pick(c, 'trade_gdp'),
    currentAccount: pick(c, 'current_account'),
    hightech: pick(c, 'hightech_exports'),
    gdp: pick(c, 'gdp'),
  };
}

export const metricOf = (r: TradeRow, key: MetricKey): YearValue | null => r[key];

/** The most common year for a metric: the board's "as of", against which older figures are marked. */
export function modalYear(rows: readonly TradeRow[], key: MetricKey): number | null {
  const n = new Map<number, number>();
  for (const r of rows) {
    const y = r[key]?.year;
    if (y != null) n.set(y, (n.get(y) ?? 0) + 1);
  }
  let best: number | null = null;
  let count = 0;
  for (const [y, c] of n)
    if (c > count || (c === count && best != null && y > best)) [best, count] = [y, c];
  return best;
}

/** Rows with a value for the metric, best first (or worst first); ties by name. */
export function rankTrade(
  rows: readonly TradeRow[],
  key: MetricKey,
  dir: 'desc' | 'asc' = 'desc',
): TradeRow[] {
  const sign = dir === 'desc' ? -1 : 1;
  return rows
    .filter((r) => r[key] != null)
    .sort((a, b) => sign * (a[key]!.value - b[key]!.value) || a.name.localeCompare(b.name));
}

/**
 * Bar scale. Unsigned: the largest value. Signed: a symmetric span around zero at the 95th
 * percentile of |value|, so one extreme island economy does not flatten every other bar.
 */
export function barSpan(values: readonly number[], signed: boolean): number {
  const xs = values.filter(Number.isFinite).map(Math.abs);
  if (!xs.length) return 1;
  if (!signed) return Math.max(...xs) || 1;
  xs.sort((a, b) => a - b);
  const p95 = xs[Math.min(xs.length - 1, Math.floor(0.95 * (xs.length - 1)))]!;
  return p95 || Math.max(...xs) || 1;
}

/** Bar geometry in percent of the track: left edge and width, clamped; `clipped` when cut off. */
export function bar(
  value: number,
  span: number,
  signed: boolean,
): { left: number; width: number; clipped: boolean } {
  const s = span > 0 ? span : 1;
  if (!signed) {
    const w = Math.max(0, Math.min(1, value / s)) * 100;
    return { left: 0, width: w, clipped: value > s };
  }
  const w = Math.min(1, Math.abs(value) / s) * 50;
  return { left: value < 0 ? 50 - w : 50, width: w, clipped: Math.abs(value) > s };
}

export interface TradeSummary {
  year: number | null;
  topExporter: TradeRow | null;
  topSurplus: TradeRow | null;
  topDeficit: TradeRow | null;
  /** Share of the counted exports sold by the ten largest exporters (0–1). */
  top10Share: number | null;
  /** How many countries the share is computed over. */
  counted: number;
}

/**
 * Headline numbers over countries whose figures are for the board's year or the year before,
 * so a 2011 figure never sits beside a 2025 one.
 */
export function summariseTrade(rows: readonly TradeRow[]): TradeSummary {
  const year = modalYear(rows, 'exports');
  const recent = (v: YearValue | null) => v != null && year != null && v.year >= year - 1;
  const ex = rankTrade(
    rows.filter((r) => recent(r.exports)),
    'exports',
  );
  const net = rankTrade(
    rows.filter((r) => recent(r.net)),
    'net',
  );
  const total = ex.reduce((s, r) => s + r.exports!.value, 0);
  const top = ex.slice(0, 10).reduce((s, r) => s + r.exports!.value, 0);
  const last = net.at(-1) ?? null;
  return {
    year,
    topExporter: ex[0] ?? null,
    topSurplus: net[0] && net[0].net!.value > 0 ? net[0] : null,
    topDeficit: last && last.net!.value < 0 ? last : null,
    top10Share: total > 0 ? top / total : null,
    counted: ex.length,
  };
}

/** Value as a share of GDP (percent) when both are for the same year. */
export function ofGdp(v: YearValue | null, gdp: YearValue | null): number | null {
  if (!v || !gdp || v.year !== gdp.year || !(gdp.value > 0)) return null;
  return (v.value / gdp.value) * 100;
}
