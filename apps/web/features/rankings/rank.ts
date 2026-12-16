/**
 * Ranking pages: scoring on top of features/countries/score.ts, the "why this rank" working,
 * and purchasing-power sums. Pure functions, tested in rank.test.ts.
 */

import {
  type CountryRecord,
  type CountryScore,
  makeScorer,
  type PillarDef,
  type Scorer,
  scoreCountries,
  valueOf,
  type Weights,
} from '@/features/countries/score';

export interface RankedRow {
  record: CountryRecord;
  score: CountryScore;
}

/** Countries a ranking covers: those with every required indicator. */
export function universe(records: readonly CountryRecord[], requireKeys: readonly string[] = []) {
  return records.filter((r) => requireKeys.every((k) => valueOf(r, k) != null));
}

/**
 * Score and rank. Ranks are world ranks within the ranking's universe; the region and
 * limited-data filters only hide rows, so a country keeps its rank when you filter.
 */
export function rankRows(
  records: readonly CountryRecord[],
  pillars: PillarDef[],
  weights: Weights,
  opts: { requireKeys?: readonly string[]; region?: string; hideLimited?: boolean } = {},
): {
  rows: RankedRow[];
  scorer: Scorer;
  ranked: number;
  unscored: number;
  /** Rows in the region hidden because their data is limited. */
  hiddenLimited: number;
} {
  const pool = universe(records, opts.requireKeys);
  const scores = scoreCountries(pool, pillars, weights);
  const scorer = makeScorer(pool, pillars);
  const by = new Map(pool.map((r) => [r.iso3, r]));
  const all = scores
    .filter((s) => s.rank != null)
    .sort((a, b) => a.rank! - b.rank!)
    .map((s) => ({ record: by.get(s.iso3)!, score: s }));
  const inRegion = all.filter((r) => !opts.region || r.record.region === opts.region);
  const rows = opts.hideLimited ? inRegion.filter((r) => !r.score.limitedData) : inRegion;
  return {
    rows,
    scorer,
    ranked: all.length,
    unscored: pool.length - all.length,
    hiddenLimited: inRegion.length - rows.length,
  };
}

export interface Contribution {
  key: string;
  label: string;
  /** Pillar score 0–100, null when the country lacks the data. */
  score: number | null;
  /** Share of the final score's weight (0–1) among the pillars with data. */
  share: number;
  /** Points this pillar adds to the final score: share × score. They sum to the score. */
  points: number;
}

/** How each pillar builds up a country's score: the working behind the rank. */
export function contributions(
  s: CountryScore,
  pillars: PillarDef[],
  weights: Weights,
): Contribution[] {
  const w = (k: string) => Math.max(0, weights[k] ?? 0);
  const total = s.pillars.reduce((acc, p) => acc + (p.score != null ? w(p.key) : 0), 0);
  return pillars.map((def) => {
    const p = s.pillars.find((x) => x.key === def.key);
    const score = p?.score ?? null;
    const share = score != null && total > 0 ? w(def.key) / total : 0;
    return {
      key: def.key,
      label: def.label,
      score,
      share,
      points: score == null ? 0 : share * score,
    };
  });
}

export interface InputDetail {
  key: string;
  label: string;
  value: number | null;
  year: number | undefined;
  /** Goodness percentile 0–100 against all countries in the ranking. */
  score: number | null;
}

export function inputDetails(r: CountryRecord, pillar: PillarDef, scorer: Scorer): InputDetail[] {
  return pillar.inputs.map((i) => ({
    key: i.key,
    label: i.label,
    value: valueOf(r, i.key),
    year: r.years?.[i.key],
    score: scorer.inputScore(r, i),
  }));
}

/** The preset whose weights match, if any (so the chip stays lit after a URL round trip). */
export function matchingPreset<T extends { key: string; weights: Weights }>(
  presets: readonly T[],
  pillars: PillarDef[],
  weights: Weights,
): T | null {
  return (
    presets.find((p) =>
      pillars.every((d) => Math.abs((p.weights[d.key] ?? 0) - (weights[d.key] ?? 0)) < 1e-9),
    ) ?? null
  );
}

// ── purchasing power ──────────────────────────────────────────────────────────

/**
 * What an amount in US dollars buys in a country, in "US prices": with a price level of 40
 * (US = 100), $1,000 buys what $2,500 buys in the US.
 */
export function feelsLike(amountUsd: number, priceLevel: number | null): number | null {
  if (!(amountUsd >= 0) || priceLevel == null || !(priceLevel > 0)) return null;
  return (amountUsd * 100) / priceLevel;
}

/** The salary in `to` that buys what `amount` buys in `from`, both in US dollars. */
export function equivalent(
  amountUsd: number,
  fromLevel: number | null,
  toLevel: number | null,
): number | null {
  if (!(amountUsd >= 0) || !fromLevel || !toLevel || fromLevel <= 0 || toLevel <= 0) return null;
  return (amountUsd * toLevel) / fromLevel;
}
