/**
 * Country scoring: pure functions, no React, no fetching.
 *
 * Method
 * 1. Every input indicator is turned into a percentile (0–100) across all countries that report
 *    it, so units never matter and outliers cannot dominate. Ties share the midpoint.
 * 2. Direction: for "lower is better" indicators the percentile is flipped; for "target"
 *    indicators (inflation) we score the distance from a healthy level, so 2–3% beats both 15%
 *    and deflation.
 * 3. A pillar is the weighted mean of its available inputs. It needs at least `minInputs`
 *    inputs, otherwise it is missing.
 * 4. The composite is the weighted mean of available pillars, with weights renormalised. If the
 *    available pillars carry less than `MIN_COVERAGE` of the total weight, the country gets no
 *    score; below `LIMITED_COVERAGE` it is scored but flagged "limited data".
 * 5. Strengths and risks are generated from percentile thresholds and raw values, in plain
 *    sentences. They describe data; they are not advice.
 */

export type Direction = 'higher' | 'lower' | { target: number };

export interface CountryRecord {
  iso3: string;
  name: string;
  region?: string | null;
  income_level?: string | null;
  /** latest value per indicator key */
  values: Record<string, number | null | undefined>;
  /** year of the latest value per key, for citations */
  years?: Record<string, number | undefined>;
}

export interface PillarInput {
  /** indicator key, or a derived key computed by `derive` */
  key: string;
  label: string;
  direction: Direction;
  weight?: number;
}

export interface PillarDef {
  key: string;
  label: string;
  description: string;
  inputs: PillarInput[];
  /** minimum inputs with data for the pillar to count (default 1) */
  minInputs?: number;
}

export interface PillarScore {
  key: string;
  label: string;
  /** 0–100, null when not enough data */
  score: number | null;
  inputsUsed: number;
  inputsTotal: number;
}

export interface CountryScore {
  iso3: string;
  /** 0–100, null when coverage is below MIN_COVERAGE */
  score: number | null;
  pillars: PillarScore[];
  /** share of total pillar weight with data, 0–1 */
  coverage: number;
  limitedData: boolean;
  rank: number | null;
}

export const MIN_COVERAGE = 0.5;
export const LIMITED_COVERAGE = 0.8;

// ── Derived values ────────────────────────────────────────────────────────────

/** Values that are not raw indicators: computed per country from its raw values. */
export const DERIVED: Record<string, (v: CountryRecord['values']) => number | null> = {
  /** net migrants per 1,000 residents per year */
  migration_rate: (v) =>
    v.net_migration != null && v.population ? (v.net_migration / v.population) * 1000 : null,
};

export function valueOf(c: CountryRecord, key: string): number | null {
  const fn = DERIVED[key];
  const raw = fn ? fn(c.values) : c.values[key];
  return raw == null || !Number.isFinite(raw) ? null : raw;
}

// ── Percentiles ───────────────────────────────────────────────────────────────

export interface Distribution {
  /** ascending, finite values only */
  sorted: number[];
}

export function distribution(values: (number | null | undefined)[]): Distribution {
  const sorted = values
    .filter((v): v is number => v != null && Number.isFinite(v))
    .sort((a, b) => a - b);
  return { sorted };
}

function lowerBound(a: number[], x: number): number {
  let lo = 0;
  let hi = a.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (a[mid]! < x) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}
function upperBound(a: number[], x: number): number {
  let lo = 0;
  let hi = a.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (a[mid]! <= x) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

/**
 * Mid-rank percentile of `x` in the distribution, 0–100 (higher value → higher percentile).
 * With a single value the percentile is 50.
 */
export function percentile(dist: Distribution, x: number): number {
  const n = dist.sorted.length;
  if (n === 0) return 50;
  if (n === 1) return 50;
  const below = lowerBound(dist.sorted, x);
  const equal = upperBound(dist.sorted, x) - below;
  return ((below + (equal - 1) / 2) / (n - 1)) * 100;
}

/** World rank (1 = best) given a direction; null when value missing or neutral. */
export function worldRank(
  dist: Distribution,
  x: number | null | undefined,
  better: 'higher' | 'lower' | 'neutral',
): { rank: number; of: number } | null {
  if (x == null || !Number.isFinite(x) || dist.sorted.length === 0) return null;
  const n = dist.sorted.length;
  if (better === 'lower') return { rank: lowerBound(dist.sorted, x) + 1, of: n };
  // higher (or neutral: rank by size, largest first)
  return { rank: n - upperBound(dist.sorted, x) + 1, of: n };
}

/** Transform a raw value so that bigger is always better for the given direction. */
export function oriented(x: number, dir: Direction): number {
  if (dir === 'higher') return x;
  if (dir === 'lower') return -x;
  return -Math.abs(x - dir.target);
}

// ── Scoring ───────────────────────────────────────────────────────────────────

export type Weights = Record<string, number>;

export interface Scorer {
  /** goodness percentile (0–100) of an input for a country, null if missing */
  inputScore: (c: CountryRecord, input: PillarInput) => number | null;
  /** raw percentile (0–100) of an indicator value among countries, higher value → higher */
  rawPercentile: (key: string, x: number) => number;
  dist: (key: string) => Distribution;
}

export function makeScorer(countries: CountryRecord[], pillars: PillarDef[]): Scorer {
  const oDists = new Map<string, Distribution>();
  const rDists = new Map<string, Distribution>();
  const dirKey = (i: PillarInput) =>
    `${i.key}|${typeof i.direction === 'string' ? i.direction : `t${i.direction.target}`}`;

  const rawDist = (key: string) => {
    let d = rDists.get(key);
    if (!d) {
      d = distribution(countries.map((c) => valueOf(c, key)));
      rDists.set(key, d);
    }
    return d;
  };

  for (const p of pillars)
    for (const i of p.inputs) {
      const k = dirKey(i);
      if (oDists.has(k)) continue;
      oDists.set(
        k,
        distribution(
          countries.map((c) => {
            const v = valueOf(c, i.key);
            return v == null ? null : oriented(v, i.direction);
          }),
        ),
      );
    }

  return {
    inputScore: (c, i) => {
      const v = valueOf(c, i.key);
      if (v == null) return null;
      const dist = oDists.get(dirKey(i)) ?? distribution([]);
      return percentile(dist, oriented(v, i.direction));
    },
    rawPercentile: (key, x) => percentile(rawDist(key), x),
    dist: rawDist,
  };
}

export function scorePillar(c: CountryRecord, p: PillarDef, scorer: Scorer): PillarScore {
  let sum = 0;
  let wsum = 0;
  let used = 0;
  for (const i of p.inputs) {
    const s = scorer.inputScore(c, i);
    if (s == null) continue;
    const w = i.weight ?? 1;
    sum += s * w;
    wsum += w;
    used++;
  }
  const ok = used >= (p.minInputs ?? 1) && wsum > 0;
  return {
    key: p.key,
    label: p.label,
    score: ok ? sum / wsum : null,
    inputsUsed: used,
    inputsTotal: p.inputs.length,
  };
}

export function scoreCountries(
  countries: CountryRecord[],
  pillars: PillarDef[],
  weights: Weights,
): CountryScore[] {
  const scorer = makeScorer(countries, pillars);
  const totalW = pillars.reduce((s, p) => s + Math.max(0, weights[p.key] ?? 0), 0);

  const out: CountryScore[] = countries.map((c) => {
    const ps = pillars.map((p) => scorePillar(c, p, scorer));
    let sum = 0;
    let wsum = 0;
    ps.forEach((p) => {
      const w = Math.max(0, weights[p.key] ?? 0);
      if (p.score == null || w === 0) return;
      sum += p.score * w;
      wsum += w;
    });
    const coverage = totalW > 0 ? wsum / totalW : 0;
    const score = coverage >= MIN_COVERAGE && wsum > 0 ? sum / wsum : null;
    return {
      iso3: c.iso3,
      score,
      pillars: ps,
      coverage,
      limitedData: score != null && coverage < LIMITED_COVERAGE,
      rank: null,
    };
  });

  const ranked = out
    .filter((s) => s.score != null)
    .sort((a, b) => b.score! - a.score! || a.iso3.localeCompare(b.iso3));
  ranked.forEach((s, i) => (s.rank = i + 1));
  return out;
}

/** Normalise weights so they sum to 1 (all-zero → equal weights). */
export function normaliseWeights(pillars: PillarDef[], weights: Weights): Weights {
  const total = pillars.reduce((s, p) => s + Math.max(0, weights[p.key] ?? 0), 0);
  return Object.fromEntries(
    pillars.map((p) => [
      p.key,
      total > 0 ? Math.max(0, weights[p.key] ?? 0) / total : 1 / pillars.length,
    ]),
  );
}

// ── Pillar sets ───────────────────────────────────────────────────────────────

export const INVEST_PILLARS: PillarDef[] = [
  {
    key: 'growth',
    label: 'Growth',
    description: 'Real GDP growth and the pace of foreign investment.',
    inputs: [
      { key: 'gdp_growth', label: 'GDP growth', direction: 'higher', weight: 2 },
      { key: 'pop_growth', label: 'Population growth', direction: 'higher', weight: 0.5 },
      { key: 'fdi_gdp', label: 'FDI (% of GDP)', direction: 'higher', weight: 0.5 },
    ],
  },
  {
    key: 'stability',
    label: 'Stability',
    description: 'Inflation near 2–3%, manageable government debt, and a balanced current account.',
    inputs: [
      { key: 'inflation', label: 'Inflation', direction: { target: 2.5 }, weight: 1.5 },
      { key: 'govt_debt', label: 'Government debt', direction: 'lower' },
      { key: 'current_account', label: 'Current account', direction: 'higher' },
    ],
    minInputs: 2,
  },
  {
    key: 'governance',
    label: 'Governance',
    description: 'Worldwide Governance Indicators: rule of law, corruption control, regulation.',
    inputs: [
      { key: 'rule_of_law', label: 'Rule of law', direction: 'higher' },
      { key: 'corruption_control', label: 'Control of corruption', direction: 'higher' },
      { key: 'regulatory_quality', label: 'Regulatory quality', direction: 'higher' },
      { key: 'political_stability', label: 'Political stability', direction: 'higher' },
      { key: 'gov_effectiveness', label: 'Government effectiveness', direction: 'higher' },
    ],
  },
  {
    key: 'depth',
    label: 'Market depth',
    description: 'Size of the stock market, number of listed companies and foreign investment.',
    inputs: [
      { key: 'market_cap_gdp', label: 'Market cap (% of GDP)', direction: 'higher' },
      { key: 'market_cap', label: 'Market cap', direction: 'higher' },
      { key: 'listed_companies', label: 'Listed companies', direction: 'higher' },
      { key: 'fdi_inflows', label: 'FDI inflows', direction: 'higher', weight: 0.5 },
    ],
  },
  {
    key: 'openness',
    label: 'Openness',
    description: 'Trade relative to GDP and high-tech exports.',
    inputs: [
      { key: 'trade_gdp', label: 'Trade (% of GDP)', direction: 'higher' },
      { key: 'hightech_exports', label: 'High-tech exports', direction: 'higher', weight: 0.5 },
      { key: 'exports', label: 'Exports', direction: 'higher', weight: 0.5 },
    ],
  },
];

export const MOVE_PILLARS: PillarDef[] = [
  {
    key: 'income',
    label: 'Income',
    description: 'GDP per person adjusted for local prices (PPP).',
    inputs: [
      { key: 'gdp_per_capita_ppp', label: 'GDP per capita (PPP)', direction: 'higher', weight: 2 },
      { key: 'gdp_per_capita', label: 'GDP per capita', direction: 'higher', weight: 0.5 },
    ],
  },
  {
    key: 'jobs',
    label: 'Jobs',
    description: 'Low unemployment and a growing economy.',
    inputs: [
      { key: 'unemployment', label: 'Unemployment', direction: 'lower', weight: 2 },
      { key: 'gdp_growth', label: 'GDP growth', direction: 'higher', weight: 0.5 },
    ],
  },
  {
    key: 'safety',
    label: 'Safety and institutions',
    description: 'Rule of law, control of corruption and political stability.',
    inputs: [
      { key: 'rule_of_law', label: 'Rule of law', direction: 'higher' },
      { key: 'corruption_control', label: 'Control of corruption', direction: 'higher' },
      { key: 'political_stability', label: 'Political stability', direction: 'higher' },
    ],
  },
  {
    key: 'health',
    label: 'Health',
    description: 'Life expectancy at birth.',
    inputs: [{ key: 'life_expectancy', label: 'Life expectancy', direction: 'higher' }],
  },
  {
    key: 'connectivity',
    label: 'Connectivity',
    description: 'Internet use and access to electricity.',
    inputs: [
      { key: 'internet', label: 'Internet users', direction: 'higher' },
      { key: 'electricity', label: 'Access to electricity', direction: 'higher', weight: 0.5 },
    ],
  },
  {
    key: 'openness',
    label: 'Openness to migrants',
    description: 'Net migration per 1,000 residents: where people choose to move.',
    inputs: [{ key: 'migration_rate', label: 'Net migration rate', direction: 'higher' }],
  },
];

export interface Preset {
  key: string;
  label: string;
  blurb: string;
  weights: Weights;
}

export const INVEST_PRESETS: Preset[] = [
  {
    key: 'balanced',
    label: 'Balanced',
    blurb: 'Every pillar counts the same.',
    weights: { growth: 1, stability: 1, governance: 1, depth: 1, openness: 1 },
  },
  {
    key: 'growth',
    label: 'Growth hunter',
    blurb: 'Fast-growing economies, accepting more risk.',
    weights: { growth: 3, stability: 0.5, governance: 0.5, depth: 1, openness: 1 },
  },
  {
    key: 'safety',
    label: 'Safety first',
    blurb: 'Strong institutions and low macro risk.',
    weights: { growth: 0.5, stability: 3, governance: 3, depth: 1, openness: 0.5 },
  },
  {
    key: 'income',
    label: 'Income',
    blurb: 'Deep, stable markets where dividends and bonds are dependable.',
    weights: { growth: 0.5, stability: 2, governance: 1.5, depth: 3, openness: 0.5 },
  },
];

export const MOVE_PRESETS: Preset[] = [
  {
    key: 'balanced',
    label: 'Balanced',
    blurb: 'Every pillar counts the same.',
    weights: { income: 1, jobs: 1, safety: 1, health: 1, connectivity: 1, openness: 1 },
  },
  {
    key: 'career',
    label: 'Career move',
    blurb: 'High incomes and a strong job market.',
    weights: { income: 3, jobs: 3, safety: 1, health: 0.5, connectivity: 1, openness: 1 },
  },
  {
    key: 'family',
    label: 'Family life',
    blurb: 'Safety, health and dependable institutions.',
    weights: { income: 1, jobs: 1, safety: 3, health: 3, connectivity: 1, openness: 0.5 },
  },
  {
    key: 'remote',
    label: 'Remote worker',
    blurb: 'Great connectivity, safety and a welcome for newcomers.',
    weights: { income: 0.5, jobs: 0, safety: 2, health: 1, connectivity: 3, openness: 2 },
  },
];

// ── Strengths and risks ───────────────────────────────────────────────────────

export interface Insight {
  key: string;
  kind: 'strength' | 'risk';
  text: string;
  /** how extreme the evidence is, 0–1, for ordering */
  strength: number;
}

export interface History {
  years: number[];
  values: number[];
}

const pct1 = (v: number) => `${v.toFixed(1)}%`;
const topShare = (p: number) => Math.max(1, Math.round(100 - p));
const bottomShare = (p: number) => Math.max(1, Math.round(p));

/** The last `n` observations of a series, or null if it has fewer. */
function lastN(h: History | undefined, n: number): number[] | null {
  if (!h || h.values.length < n) return null;
  return h.values.slice(-n);
}

/**
 * Plain-language strengths and risks for one country. `pctOf(key, value)` gives the raw
 * percentile among countries; `history` enables multi-year statements.
 */
export function insights(
  c: CountryRecord,
  pctOf: (key: string, x: number) => number,
  focus: 'invest' | 'move' = 'invest',
  history: Record<string, History> = {},
): Insight[] {
  const out: Insight[] = [];
  const v = (k: string) => valueOf(c, k);
  const yr = (k: string) => (c.years?.[k] ? ` in ${c.years[k]}` : '');
  const add = (key: string, kind: Insight['kind'], text: string, strength: number) =>
    out.push({ key, kind, text, strength: Math.max(0, Math.min(1, strength)) });

  // Growth
  const g = v('gdp_growth');
  const g5 = lastN(history.gdp_growth, 5);
  if (g5 && g5.every((x) => x > 4)) {
    const avg = g5.reduce((s, x) => s + x, 0) / 5;
    add(
      'gdp_growth',
      'strength',
      `The economy has grown faster than 4% a year for five years running, averaging ${pct1(avg)}.`,
      0.9,
    );
  } else if (g != null) {
    const p = pctOf('gdp_growth', g);
    if (g < 0)
      add(
        'gdp_growth',
        'risk',
        `The economy shrank by ${pct1(Math.abs(g))}${yr('gdp_growth')}.`,
        0.85,
      );
    else if (p >= 75)
      add(
        'gdp_growth',
        'strength',
        `The economy grew ${pct1(g)}${yr('gdp_growth')}, faster than ${Math.round(p)}% of countries.`,
        p / 100,
      );
    else if (p <= 20)
      add(
        'gdp_growth',
        'risk',
        `Growth is slow at ${pct1(g)}${yr('gdp_growth')}, in the bottom ${bottomShare(p)}% worldwide.`,
        0.5 + (20 - p) / 40,
      );
  }

  // Inflation
  const inf = v('inflation');
  const i5 = lastN(history.inflation, 5);
  if (i5 && i5.every((x) => x >= -0.5 && x < 3)) {
    add('inflation', 'strength', 'Inflation has stayed below 3% for five years.', 0.85);
  } else if (inf != null) {
    if (inf > 10)
      add(
        'inflation',
        'risk',
        `Inflation is running at ${pct1(inf)}${yr('inflation')}, which erodes savings and local-currency returns.`,
        Math.min(1, 0.6 + inf / 100),
      );
    else if (inf > 6)
      add('inflation', 'risk', `Inflation is elevated at ${pct1(inf)}${yr('inflation')}.`, 0.5);
    else if (inf < -1)
      add(
        'inflation',
        'risk',
        `Prices are falling (${pct1(inf)}${yr('inflation')}), a sign of weak demand.`,
        0.5,
      );
    else if (inf >= 0.5 && inf <= 3.5)
      add(
        'inflation',
        'strength',
        `Inflation is under control at ${pct1(inf)}${yr('inflation')}.`,
        0.55,
      );
  }

  // Debt
  const debt = v('govt_debt');
  if (debt != null) {
    if (debt > 100)
      add(
        'govt_debt',
        'risk',
        `Government debt is ${Math.round(debt)}% of GDP, among the heaviest burdens in the world.`,
        0.8,
      );
    else if (debt > 80)
      add('govt_debt', 'risk', `Government debt is high at ${Math.round(debt)}% of GDP.`, 0.55);
    else if (debt < 40)
      add(
        'govt_debt',
        'strength',
        `Government debt is a modest ${Math.round(debt)}% of GDP, leaving room to respond to shocks.`,
        0.6,
      );
  }

  // Current account
  const ca = v('current_account');
  if (ca != null && focus === 'invest') {
    if (ca < -5)
      add(
        'current_account',
        'risk',
        `A current-account deficit of ${pct1(Math.abs(ca))} of GDP leaves the currency reliant on foreign money.`,
        Math.min(1, 0.5 + Math.abs(ca) / 30),
      );
    else if (ca > 3)
      add(
        'current_account',
        'strength',
        `The country earns more abroad than it spends, with a current-account surplus of ${pct1(ca)} of GDP.`,
        Math.min(1, 0.5 + ca / 30),
      );
  }

  // Governance
  const gov: [string, string, string][] = [
    ['rule_of_law', 'Rule of law', 'Courts and contracts are weak'],
    ['corruption_control', 'Control of corruption', 'Corruption is a serious problem'],
    ['political_stability', 'Political stability', 'Political instability is high'],
    ['regulatory_quality', 'Regulatory quality', 'Business regulation is weak'],
  ];
  for (const [k, label, weak] of gov) {
    if (focus === 'move' && k === 'regulatory_quality') continue;
    const x = v(k);
    if (x == null) continue;
    const p = pctOf(k, x);
    if (p >= 80)
      add(
        k,
        'strength',
        `${label} ranks in the top ${topShare(p)}% of countries worldwide.`,
        p / 100,
      );
    else if (p <= 25)
      add(
        k,
        'risk',
        `${weak}: ${label.toLowerCase()} is in the bottom ${bottomShare(p)}% worldwide.`,
        0.5 + (25 - p) / 50,
      );
  }

  if (focus === 'invest') {
    const mc = v('market_cap_gdp');
    if (mc != null) {
      const p = pctOf('market_cap_gdp', mc);
      if (p >= 80)
        add(
          'market_cap_gdp',
          'strength',
          `A deep stock market worth ${Math.round(mc)}% of GDP.`,
          p / 100,
        );
      else if (p <= 25)
        add(
          'market_cap_gdp',
          'risk',
          `A shallow stock market, worth ${Math.round(mc)}% of GDP, limits the choice of investments.`,
          0.5,
        );
    }
    const fdi = v('fdi_gdp');
    if (fdi != null) {
      const p = pctOf('fdi_gdp', fdi);
      if (p >= 85 && fdi > 3)
        add(
          'fdi_gdp',
          'strength',
          `Attracts strong foreign investment, ${pct1(fdi)} of GDP${yr('fdi_gdp')}.`,
          p / 100,
        );
      else if (fdi < 0)
        add('fdi_gdp', 'risk', 'Foreign direct investment is flowing out on balance.', 0.45);
    }
    const res = v('reserves');
    if (res != null) {
      const p = pctOf('reserves', res);
      if (p >= 90)
        add(
          'reserves',
          'strength',
          'Holds some of the largest foreign-exchange reserves in the world.',
          p / 100,
        );
    }
  }

  // People
  const ppp = v('gdp_per_capita_ppp');
  if (ppp != null) {
    const p = pctOf('gdp_per_capita_ppp', ppp);
    if (p >= 80)
      add(
        'gdp_per_capita_ppp',
        'strength',
        `Incomes are among the highest ${topShare(p)}% in the world, adjusted for local prices.`,
        p / 100 - (focus === 'invest' ? 0.2 : 0),
      );
    else if (p <= 25 && focus === 'move')
      add(
        'gdp_per_capita_ppp',
        'risk',
        `Incomes are low, in the bottom ${bottomShare(p)}% even after adjusting for prices.`,
        0.6,
      );
  }
  const un = v('unemployment');
  if (un != null) {
    if (un > 12)
      add(
        'unemployment',
        'risk',
        `Unemployment is high at ${pct1(un)}${yr('unemployment')}.`,
        Math.min(1, 0.5 + un / 50),
      );
    else if (un < 4)
      add(
        'unemployment',
        'strength',
        `Jobs are plentiful: unemployment is just ${pct1(un)}.`,
        focus === 'move' ? 0.75 : 0.45,
      );
  }
  if (focus === 'move') {
    const le = v('life_expectancy');
    if (le != null) {
      if (le >= 80)
        add(
          'life_expectancy',
          'strength',
          `People live long lives here: life expectancy is ${le.toFixed(1)} years.`,
          0.7,
        );
      else if (le < 65)
        add('life_expectancy', 'risk', `Life expectancy is low at ${le.toFixed(1)} years.`, 0.65);
    }
    const net = v('internet');
    if (net != null) {
      if (net >= 90) add('internet', 'strength', `${Math.round(net)}% of people are online.`, 0.55);
      else if (net < 50)
        add('internet', 'risk', `Only ${Math.round(net)}% of people use the internet.`, 0.6);
    }
    const mig = v('migration_rate');
    if (mig != null) {
      if (mig >= 3)
        add(
          'migration_rate',
          'strength',
          `More people move in than leave: about ${mig.toFixed(1)} net arrivals per 1,000 residents a year.`,
          0.6,
        );
      else if (mig <= -3)
        add(
          'migration_rate',
          'risk',
          `More people leave than arrive: about ${Math.abs(mig).toFixed(1)} net departures per 1,000 residents a year.`,
          0.5,
        );
    }
  }

  return out.sort((a, b) => b.strength - a.strength);
}

export function strengthsAndRisks(list: Insight[], n = 4) {
  return {
    strengths: list.filter((i) => i.kind === 'strength').slice(0, n),
    risks: list.filter((i) => i.kind === 'risk').slice(0, n),
  };
}

/** A one-word verdict band for a 0–100 score. */
export function band(score: number | null): string {
  if (score == null) return 'Not enough data';
  if (score >= 75) return 'Very strong';
  if (score >= 60) return 'Strong';
  if (score >= 45) return 'Mixed';
  if (score >= 30) return 'Weak';
  return 'Very weak';
}

// ── URL weights ───────────────────────────────────────────────────────────────

/** "growth:3,stability:1" ⇄ weights */
export function encodeWeights(pillars: PillarDef[], w: Weights): string {
  return pillars.map((p) => `${p.key}:${+(w[p.key] ?? 0).toFixed(2)}`).join(',');
}

export function decodeWeights(pillars: PillarDef[], s: string | null | undefined): Weights | null {
  if (!s) return null;
  const out: Weights = {};
  for (const part of s.split(',')) {
    const [k, raw] = part.split(':');
    const n = Number(raw);
    if (k && pillars.some((p) => p.key === k) && Number.isFinite(n) && n >= 0)
      out[k] = Math.min(n, 5);
  }
  return Object.keys(out).length ? out : null;
}
