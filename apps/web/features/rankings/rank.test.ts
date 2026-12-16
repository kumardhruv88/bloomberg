import { describe, expect, it } from 'vitest';
import { DERIVED, type CountryRecord } from '@/features/countries/score';
import { INDICATOR_BY_KEY } from '@/lib/indicators';
import { RANKINGS } from './configs';
import {
  contributions,
  equivalent,
  feelsLike,
  inputDetails,
  matchingPreset,
  rankRows,
  universe,
} from './rank';

const R = (iso3: string, region: string, values: Record<string, number>): CountryRecord => ({
  iso3,
  name: iso3,
  region,
  values,
  years: { a: 2025 },
});

const PILLARS = [
  {
    key: 'p',
    label: 'P',
    description: '',
    inputs: [{ key: 'a', label: 'A', direction: 'higher' as const }],
  },
  {
    key: 'q',
    label: 'Q',
    description: '',
    inputs: [{ key: 'b', label: 'B', direction: 'lower' as const }],
  },
];

const RECORDS = [
  R('AAA', 'North', { a: 10, b: 1 }),
  R('BBB', 'South', { a: 5, b: 5 }),
  R('CCC', 'North', { a: 1, b: 9 }),
  R('DDD', 'South', { a: 7 }),
];

describe('configs', () => {
  it('only uses indicators that exist', () => {
    for (const cfg of Object.values(RANKINGS)) {
      for (const p of cfg.pillars)
        for (const i of p.inputs)
          expect(INDICATOR_BY_KEY[i.key] ?? DERIVED[i.key], `${cfg.route}: ${i.key}`).toBeTruthy();
      for (const k of 'requireKeys' in cfg ? cfg.requireKeys : [])
        expect(INDICATOR_BY_KEY[k]).toBeTruthy();
    }
  });
  it('gives every preset a weight for every pillar, and starts with Balanced', () => {
    for (const cfg of Object.values(RANKINGS)) {
      expect(cfg.presets[0]!.key).toBe('balanced');
      for (const preset of cfg.presets)
        for (const p of cfg.pillars)
          expect(preset.weights[p.key], `${cfg.route}/${preset.key}/${p.key}`).toBeTypeOf('number');
    }
  });
});

describe('rankRows', () => {
  const w = { p: 1, q: 1 };
  it('ranks best first and keeps world ranks when filtering', () => {
    const all = rankRows(RECORDS, PILLARS, w);
    expect(all.rows.map((r) => r.record.iso3)).toEqual(['AAA', 'DDD', 'BBB', 'CCC']);
    const south = rankRows(RECORDS, PILLARS, w, { region: 'South' });
    expect(south.rows.map((r) => [r.record.iso3, r.score.rank])).toEqual([
      ['DDD', 2],
      ['BBB', 3],
    ]);
  });
  it('hides limited-data rows on request and limits the universe', () => {
    const hidden = rankRows(RECORDS, PILLARS, w, { hideLimited: true });
    expect(hidden.rows.some((r) => r.record.iso3 === 'DDD')).toBe(false);
    expect(hidden.hiddenLimited).toBe(1);
    expect(universe(RECORDS, ['b']).map((r) => r.iso3)).toEqual(['AAA', 'BBB', 'CCC']);
    expect(rankRows(RECORDS, PILLARS, w, { requireKeys: ['b'] }).ranked).toBe(3);
  });
});

describe('the working', () => {
  it('splits a score into pillar points that add up', () => {
    const { rows } = rankRows(RECORDS, PILLARS, { p: 3, q: 1 });
    for (const r of rows) {
      const c = contributions(r.score, PILLARS, { p: 3, q: 1 });
      expect(c.reduce((s, x) => s + x.points, 0)).toBeCloseTo(r.score.score!, 9);
    }
    const ddd = rows.find((r) => r.record.iso3 === 'DDD')!;
    const c = contributions(ddd.score, PILLARS, { p: 3, q: 1 });
    expect(c.find((x) => x.key === 'q')).toMatchObject({ score: null, share: 0, points: 0 });
    expect(c.find((x) => x.key === 'p')!.share).toBe(1);
  });
  it('lists the inputs with values and years', () => {
    const { scorer } = rankRows(RECORDS, PILLARS, { p: 1, q: 1 });
    expect(inputDetails(RECORDS[0]!, PILLARS[0]!, scorer)[0]).toMatchObject({
      key: 'a',
      value: 10,
      year: 2025,
      score: 100,
    });
  });
  it('recognises a preset from its weights', () => {
    const presets = [{ key: 'x', weights: { p: 2, q: 1 } }];
    expect(matchingPreset(presets, PILLARS, { p: 2, q: 1 })?.key).toBe('x');
    expect(matchingPreset(presets, PILLARS, { p: 2, q: 2 })).toBeNull();
  });
});

describe('purchasing power', () => {
  it('converts at the price level', () => {
    expect(feelsLike(1000, 40)).toBe(2500);
    expect(feelsLike(1000, null)).toBeNull();
    expect(equivalent(5000, 100, 25)).toBe(1250);
    expect(equivalent(5000, 0, 25)).toBeNull();
  });
});
