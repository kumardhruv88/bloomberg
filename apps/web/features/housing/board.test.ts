import { describe, expect, it } from 'vitest';
import type { ApiHousingRow } from '@/lib/api/site';
import { axis, growth, inflationBite, pos, quarterLabel, rankRows, summarise } from './board';

const row = (iso3: string, name: string, g: Partial<ApiHousingRow>): ApiHousingRow => ({
  iso3,
  iso2: iso3.slice(0, 2),
  name,
  coverage: null,
  date: '2026-04-01',
  nominal: 150,
  real: 120,
  nominal_yoy: null,
  real_yoy: null,
  nominal_cagr_5y: null,
  real_cagr_5y: null,
  nominal_cagr_10y: null,
  real_cagr_10y: null,
  spark_dates: [],
  spark_nominal: [],
  spark_real: [],
  ...g,
});

const ROWS = [
  row('IND', 'India', { nominal_yoy: 3.6, real_yoy: -0.3, real_cagr_5y: -0.3 }),
  row('USA', 'United States', { nominal_yoy: 4.0, real_yoy: 1.1 }),
  row('TUR', 'Turkey', { nominal_yoy: 40.2, real_yoy: -8.0 }),
  row('ARE', 'United Arab Emirates', { nominal_yoy: 18.4, real_yoy: 16.2 }),
  row('XXX', 'Nowhere', {}),
];

describe('growth and inflation bite', () => {
  it('reads the right field', () => {
    expect(growth(ROWS[0]!, 'real', 'yoy')).toBe(-0.3);
    expect(growth(ROWS[0]!, 'real', 'cagr_5y')).toBe(-0.3);
    expect(growth(ROWS[4]!, 'nominal', 'yoy')).toBeNull();
  });
  it('is nominal minus real', () => {
    expect(inflationBite(ROWS[2]!, 'yoy')).toBeCloseTo(48.2, 9);
    expect(inflationBite(ROWS[4]!, 'yoy')).toBeNull();
  });
});

describe('rankRows', () => {
  it('ranks by the measure with missing rows last', () => {
    expect(rankRows(ROWS, 'real', 'yoy').map((r) => r.iso3)).toEqual([
      'ARE',
      'USA',
      'IND',
      'TUR',
      'XXX',
    ]);
    expect(rankRows(ROWS, 'nominal', 'yoy', 'asc').map((r) => r.iso3)).toEqual([
      'IND',
      'USA',
      'ARE',
      'TUR',
      'XXX',
    ]);
  });
});

describe('summarise', () => {
  it('counts rises and falls and finds the median and extremes', () => {
    const s = summarise(ROWS, 'real', 'yoy');
    expect(s.count).toBe(4);
    expect(s.rising).toBe(2);
    expect(s.falling).toBe(2);
    expect(s.median).toBeCloseTo((-0.3 + 1.1) / 2, 9);
    expect(s.top?.row.iso3).toBe('ARE');
    expect(s.bottom?.row.iso3).toBe('TUR');
  });
  it('copes with no data', () => {
    const s = summarise([ROWS[4]!], 'real', 'yoy');
    expect(s).toMatchObject({ count: 0, median: null, top: null, bottom: null });
  });
});

describe('axis and position', () => {
  it('includes zero and both bases', () => {
    const [lo, hi] = axis(ROWS, 'yoy');
    expect(lo).toBeLessThanOrEqual(-8);
    expect(hi).toBeGreaterThanOrEqual(40.2);
    expect(axis([], 'yoy')).toEqual([-1, 1]);
  });
  it('maps values to clamped percentages', () => {
    expect(pos(0, [-10, 10])).toBe(50);
    expect(pos(99, [-10, 10])).toBe(100);
    expect(pos(5, [5, 5])).toBe(50);
  });
  it('names quarters', () => {
    expect(quarterLabel('2026-04-01')).toBe('Q2 2026');
    expect(quarterLabel('2024-10-01')).toBe('Q4 2024');
  });
});
