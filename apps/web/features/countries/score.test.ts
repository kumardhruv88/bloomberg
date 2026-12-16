import { describe, expect, it } from 'vitest';
import {
  type CountryRecord,
  type PillarDef,
  INVEST_PILLARS,
  LIMITED_COVERAGE,
  MOVE_PILLARS,
  decodeWeights,
  distribution,
  encodeWeights,
  insights,
  makeScorer,
  normaliseWeights,
  oriented,
  percentile,
  scoreCountries,
  strengthsAndRisks,
  valueOf,
  worldRank,
} from './score';

const rec = (iso3: string, values: CountryRecord['values']): CountryRecord => ({
  iso3,
  name: iso3,
  values,
});

describe('percentile', () => {
  const d = distribution([10, 20, 30, 40, 50, null, undefined, Number.NaN]);
  it('ignores missing values', () => expect(d.sorted).toEqual([10, 20, 30, 40, 50]));
  it('maps min → 0 and max → 100', () => {
    expect(percentile(d, 10)).toBe(0);
    expect(percentile(d, 50)).toBe(100);
    expect(percentile(d, 30)).toBe(50);
  });
  it('gives ties the mid rank', () => {
    const t = distribution([1, 2, 2, 3]);
    expect(percentile(t, 2)).toBeCloseTo(50);
  });
  it('is 50 for a single value', () => expect(percentile(distribution([7]), 7)).toBe(50));
});

describe('worldRank', () => {
  const d = distribution([1, 2, 3, 4]);
  it('ranks highest first when higher is better', () =>
    expect(worldRank(d, 4, 'higher')).toEqual({ rank: 1, of: 4 }));
  it('ranks lowest first when lower is better', () =>
    expect(worldRank(d, 1, 'lower')).toEqual({ rank: 1, of: 4 }));
  it('returns null for missing', () => expect(worldRank(d, null, 'higher')).toBeNull());
});

describe('direction', () => {
  it('flips lower-is-better', () => expect(oriented(5, 'lower')).toBe(-5));
  it('scores distance from a target', () => {
    expect(oriented(2.5, { target: 2.5 })).toBe(-0);
    expect(oriented(12, { target: 2.5 })).toBeLessThan(oriented(1, { target: 2.5 }));
    expect(oriented(-4, { target: 2.5 })).toBeLessThan(oriented(4, { target: 2.5 }));
  });
});

describe('scoreCountries', () => {
  const pillars: PillarDef[] = [
    {
      key: 'a',
      label: 'A',
      description: '',
      inputs: [{ key: 'x', label: 'x', direction: 'higher' }],
    },
    {
      key: 'b',
      label: 'B',
      description: '',
      inputs: [{ key: 'y', label: 'y', direction: 'lower' }],
    },
  ];
  const cs = [
    rec('AAA', { x: 10, y: 1 }),
    rec('BBB', { x: 5, y: 5 }),
    rec('CCC', { x: 1, y: 10 }),
    rec('DDD', { x: 7 }),
    rec('EEE', {}),
  ];
  const s = scoreCountries(cs, pillars, { a: 1, b: 1 });
  const by = Object.fromEntries(s.map((x) => [x.iso3, x]));

  it('orders by composite score', () => {
    expect(by.AAA!.score).toBe(100);
    expect(by.CCC!.score).toBe(0);
    expect(by.AAA!.rank).toBe(1);
  });
  it('handles lower-is-better', () => expect(by.AAA!.pillars[1]!.score).toBe(100));
  it('flags limited data when a pillar is missing', () => {
    expect(by.DDD!.coverage).toBe(0.5);
    expect(by.DDD!.score).not.toBeNull();
    expect(by.DDD!.limitedData).toBe(0.5 < LIMITED_COVERAGE);
  });
  it('withholds a score below minimum coverage', () => {
    expect(by.EEE!.score).toBeNull();
    expect(by.EEE!.rank).toBeNull();
  });
  it('respects weights', () => {
    const only = scoreCountries(cs, pillars, { a: 1, b: 0 });
    const d = only.find((x) => x.iso3 === 'DDD')!;
    expect(d.coverage).toBe(1);
    expect(d.limitedData).toBe(false);
  });
  it('requires minInputs per pillar', () => {
    const p: PillarDef[] = [{ ...pillars[0]!, minInputs: 2 }];
    expect(scoreCountries(cs, p, { a: 1 })[0]!.score).toBeNull();
  });
});

describe('real pillar sets', () => {
  it('computes derived migration rate', () => {
    expect(
      valueOf(rec('X', { net_migration: 5000, population: 1_000_000 }), 'migration_rate'),
    ).toBe(5);
  });
  it('scores invest and move pillars without crashing on sparse data', () => {
    const cs = [
      rec('A', { gdp_growth: 6, inflation: 2.5, govt_debt: 30, rule_of_law: 1.5 }),
      rec('B', { gdp_growth: -1, inflation: 40, govt_debt: 130, rule_of_law: -1.5 }),
      rec('C', { gdp_growth: 3 }),
    ];
    const inv = scoreCountries(cs, INVEST_PILLARS, {
      growth: 1,
      stability: 1,
      governance: 1,
      depth: 0,
      openness: 0,
    });
    expect(inv[0]!.score!).toBeGreaterThan(inv[1]!.score!);
    expect(inv[2]!.score).toBeNull();
    const mv = scoreCountries(cs, MOVE_PILLARS, { income: 1 });
    expect(mv.every((m) => m.score === null)).toBe(true);
  });
  it('normalises weights', () => {
    const w = normaliseWeights(INVEST_PILLARS, { growth: 2, stability: 2 });
    expect(w.growth).toBe(0.5);
    expect(w.depth).toBe(0);
    const eq = normaliseWeights(INVEST_PILLARS, {});
    expect(eq.growth).toBeCloseTo(0.2);
  });
});

describe('insights', () => {
  const cs = Array.from({ length: 20 }, (_, i) =>
    rec(`C${i}`, { gdp_growth: i - 2, rule_of_law: -2 + i * 0.2, inflation: 2 + i }),
  );
  const scorer = makeScorer(cs, INVEST_PILLARS);

  it('writes strengths and risks in plain sentences', () => {
    const top = cs[19]!;
    const list = insights(top, scorer.rawPercentile, 'invest');
    const { strengths, risks } = strengthsAndRisks(list);
    expect(strengths.some((s) => s.key === 'gdp_growth')).toBe(true);
    expect(strengths.some((s) => /Rule of law ranks in the top/.test(s.text))).toBe(true);
    expect(risks.some((r) => r.key === 'inflation')).toBe(true);
  });
  it('uses history for multi-year claims', () => {
    const c = rec('LOW', { inflation: 2 });
    const list = insights(c, scorer.rawPercentile, 'invest', {
      inflation: { years: [2020, 2021, 2022, 2023, 2024], values: [1, 2, 2.5, 2.2, 2] },
    });
    expect(list.find((i) => i.key === 'inflation')!.text).toBe(
      'Inflation has stayed below 3% for five years.',
    );
  });
  it('flags contraction as a risk', () => {
    const list = insights(cs[0]!, scorer.rawPercentile);
    expect(list.find((i) => i.key === 'gdp_growth')!.kind).toBe('risk');
  });
});

describe('weights in the URL', () => {
  it('round-trips', () => {
    const w = { growth: 3, stability: 0.5, governance: 1, depth: 1, openness: 0 };
    expect(decodeWeights(INVEST_PILLARS, encodeWeights(INVEST_PILLARS, w))).toEqual(w);
  });
  it('rejects junk', () => {
    expect(decodeWeights(INVEST_PILLARS, 'foo:2,growth:-1')).toBeNull();
    expect(decodeWeights(INVEST_PILLARS, null)).toBeNull();
    expect(decodeWeights(INVEST_PILLARS, 'growth:99')).toEqual({ growth: 5 });
  });
});
