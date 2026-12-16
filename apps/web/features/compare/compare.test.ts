import { describe, expect, it } from 'vitest';
import type { CountryRecord } from '@/features/countries/score';
import { getIndicator, INDICATOR_BY_KEY } from '@/lib/indicators';
import {
  addCode,
  bestIndexes,
  compareCsv,
  compareRows,
  directionOf,
  directionWords,
  GROUPS,
  leads,
  makeCompareScorer,
  MAX_COUNTRIES,
  parseCodes,
  rankingSummaries,
} from './compare';

const R = (
  iso3: string,
  values: Record<string, number>,
  years: Record<string, number> = {},
): CountryRecord => ({ iso3, name: `Country ${iso3}`, region: 'X', values, years });

const KNOWN = new Set(['IND', 'CHN', 'USA', 'DEU', 'BRA']);

describe('parseCodes', () => {
  it('keeps known codes, upper-cased, without repeats', () => {
    expect(parseCodes(' ind,chn,IND,xyz,usa', KNOWN)).toEqual(['IND', 'CHN', 'USA']);
  });
  it('stops at four and ignores junk', () => {
    expect(parseCodes('IND,CHN,USA,DEU,BRA', KNOWN)).toHaveLength(MAX_COUNTRIES);
    expect(parseCodes('', KNOWN)).toEqual([]);
    expect(parseCodes(null, KNOWN)).toEqual([]);
    expect(parseCodes('IN,INDIA,<b>', KNOWN)).toEqual([]);
  });
  it('adds a country only when there is room and it is new', () => {
    expect(addCode(['IND'], 'CHN')).toEqual(['IND', 'CHN']);
    expect(addCode(['IND'], 'IND')).toEqual(['IND']);
    expect(addCode(['IND', 'CHN', 'USA', 'DEU'], 'BRA')).toHaveLength(4);
  });
  it('ships starting groups of at most four valid-looking codes', () => {
    for (const g of GROUPS) {
      expect(g.codes.length).toBeLessThanOrEqual(MAX_COUNTRIES);
      for (const c of g.codes) expect(c).toMatch(/^[A-Z]{3}$/);
    }
  });
});

describe('direction', () => {
  it('scores inflation by distance from a healthy level', () => {
    expect(directionOf(getIndicator('inflation'))).toEqual({ target: 2.5 });
    expect(directionOf(getIndicator('gdp_growth'))).toBe('higher');
    expect(directionOf(getIndicator('unemployment'))).toBe('lower');
    expect(directionWords({ target: 2.5 })).toBe('Closest to 2.5% is best');
    expect(directionWords(null)).toBeNull();
  });
  it('picks the best, and nobody when all tie or there is no direction', () => {
    expect(bestIndexes([3, 7, null, 5], 'higher')).toEqual([1]);
    expect(bestIndexes([3, 7, 1], 'lower')).toEqual([2]);
    expect(bestIndexes([-1, 6, 3], { target: 2.5 })).toEqual([2]);
    expect(bestIndexes([7, 7, 3], 'higher')).toEqual([0, 1]);
    expect(bestIndexes([4, 4], 'higher')).toEqual([]);
    expect(bestIndexes([4, null], 'higher')).toEqual([]);
    expect(bestIndexes([1, 2], null)).toEqual([]);
  });
});

describe('compareRows', () => {
  const world = [
    R('AAA', { gdp_growth: 7, unemployment: 4, population: 1e9 }, { gdp_growth: 2024 }),
    R('BBB', { gdp_growth: 2, unemployment: 9, population: 5e7 }, { gdp_growth: 2024 }),
    R('CCC', { gdp_growth: 4 }, { gdp_growth: 2023 }),
    R('DDD', { gdp_growth: 1, unemployment: 6 }, { gdp_growth: 2024 }),
  ];
  const scorer = makeCompareScorer(world);
  const rows = compareRows([world[0]!, world[1]!], scorer, [
    getIndicator('gdp_growth'),
    getIndicator('unemployment'),
    getIndicator('population'),
    getIndicator('rule_of_law'),
  ]);

  it('skips rows nobody reports and marks the best', () => {
    expect(rows.map((r) => r.indicator.key)).toEqual(['gdp_growth', 'unemployment', 'population']);
    expect(rows[0]!.cells.map((c) => c.best)).toEqual([true, false]);
    expect(rows[1]!.cells.map((c) => c.best)).toEqual([true, false]);
  });
  it('never marks a row without a direction, and gives world percentiles', () => {
    expect(INDICATOR_BY_KEY.population!.better).toBe('neutral');
    expect(rows[2]!.cells.every((c) => !c.best && c.score == null)).toBe(true);
    expect(rows[0]!.cells[0]!.score).toBe(100);
    expect(rows[0]!.cells[1]!.score).toBeCloseTo(100 / 3, 9);
  });
  it('reports a shared year only when every reading has it', () => {
    expect(rows[0]!.commonYear).toBe(2024);
    const mixed = compareRows([world[0]!, world[2]!], scorer, [getIndicator('gdp_growth')]);
    expect(mixed[0]!.commonYear).toBeNull();
    expect(mixed[0]!.cells.map((c) => c.year)).toEqual([2024, 2023]);
  });
  it('finds where each country is clearly ahead', () => {
    const l = leads(rows, 2);
    expect(l[0]!.map((x) => x.key).sort()).toEqual(['gdp_growth', 'unemployment']);
    expect(l[1]).toEqual([]);
    expect(leads(rows, 2, 3, 101)).toEqual([[], []]);
  });
});

describe('rankingSummaries', () => {
  it('returns all five rankings with an entry per country', () => {
    const records = [
      R('AAA', { gdp_growth: 7, inflation: 3, rule_of_law: 1, life_expectancy: 80 }),
      R('BBB', { gdp_growth: 1, inflation: 12, rule_of_law: -1, life_expectancy: 60 }),
    ];
    const s = rankingSummaries(records, ['AAA', 'BBB', 'ZZZ']);
    expect(s.map((x) => x.key)).toEqual(['invest', 'move', 'buyProperty', 'retire', 'study']);
    for (const x of s) expect(x.entries).toHaveLength(3);
    expect(s.find((x) => x.key === 'buyProperty')!.entries.every((e) => e == null)).toBe(true);
    expect(s[0]!.entries[2]).toBeNull();
    expect(s[0]!.href).toBe('/invest');
  });
});

describe('compareCsv', () => {
  it('writes raw values and years, escaping names', () => {
    const scorer = makeCompareScorer([R('AAA', { gdp_growth: 7 }, { gdp_growth: 2024 })]);
    const rows = compareRows([R('AAA', { gdp_growth: 7 }, { gdp_growth: 2024 })], scorer, [
      getIndicator('gdp_growth'),
    ]);
    const csv = compareCsv([{ iso3: 'AAA', name: 'A, "the" land' }], rows);
    const [head, line] = csv.trimEnd().split('\r\n');
    expect(head).toBe('Indicator,Category,Unit,"A, ""the"" land (AAA)","A, ""the"" land year"');
    expect(line).toBe('GDP growth (real),Economy,pct,7,2024');
  });
});
