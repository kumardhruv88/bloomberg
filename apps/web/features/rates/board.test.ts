import { describe, expect, it } from 'vitest';
import type { ApiCountryRates, ApiRatePoint } from '@/lib/api/site';
import {
  asOf,
  change12m,
  curveAt,
  curveShape,
  divergingSpan,
  inScope,
  isStale,
  latestDate,
  matchQuery,
  monthLabel,
  shiftYears,
  sortRates,
  summariseCentral,
} from './board';

const point = (values: number[]): ApiRatePoint => ({
  value: values.at(-1)!,
  date: '2026-11-01',
  previous: values.at(-2) ?? null,
  series_id: 'X',
  label: 'Policy rate',
  dates: values.map((_, i) => `2025-${String((i % 12) + 1).padStart(2, '0')}-01`),
  values,
});

const months = (from: number, to: number) =>
  Array.from({ length: 13 }, (_, i) => from + ((to - from) * i) / 12);

const C = (iso3: string, name: string, g: Partial<ApiCountryRates>): ApiCountryRates => ({
  iso3,
  iso2: iso3.slice(0, 2),
  name,
  policy_rate: null,
  yield_10y: null,
  cpi_yoy: null,
  real_policy_rate: null,
  lending_rate: null,
  real_interest: null,
  interest_spread: null,
  private_credit: null,
  ...g,
});

const ROWS = [
  C('USA', 'United States', { policy_rate: point(months(4.33, 3.88)), real_policy_rate: 0.15 }),
  C('JPN', 'Japan', { policy_rate: point(months(0.48, 1.23)), real_policy_rate: -1.5 }),
  C('IND', 'India', {
    policy_rate: point(months(5.75, 5.75)),
    lending_rate: { value: 8.57, year: 2022 },
  }),
  C('ALB', 'Albania', { lending_rate: { value: 6.44, year: 2024 } }),
  C('ARE', 'United Arab Emirates', { private_credit: { value: 65, year: 2022 } }),
];

describe('change12m', () => {
  it('compares with 12 months earlier', () => {
    expect(change12m(ROWS[0]!.policy_rate)).toBeCloseTo(-0.45, 9);
    expect(change12m(point([1, 2, 3]))).toBeNull();
    expect(change12m(null)).toBeNull();
  });
});

describe('scope, sorting and summary', () => {
  it('filters by scope', () => {
    expect(inScope(ROWS, 'central').map((r) => r.iso3)).toEqual(['USA', 'JPN', 'IND']);
    expect(inScope(ROWS, 'all').map((r) => r.iso3)).toEqual(['IND', 'ALB']);
  });
  it('sorts with missing values last', () => {
    expect(sortRates(ROWS, 'policy', 'desc').map((r) => r.iso3)).toEqual([
      'IND',
      'USA',
      'JPN',
      'ALB',
      'ARE',
    ]);
    expect(sortRates(ROWS, 'change', 'asc')[0]!.iso3).toBe('USA');
    expect(sortRates(ROWS, 'name', 'asc')[0]!.iso3).toBe('ALB');
  });
  it('counts hikes, cuts, holds and negative real rates', () => {
    expect(summariseCentral(ROWS)).toEqual({
      count: 3,
      hiking: 1,
      cutting: 1,
      holding: 1,
      stale: 0,
      negativeReal: 1,
    });
  });
  it('leaves stale policy series out of the moves', () => {
    const old = {
      ...ROWS[0]!,
      iso3: 'OLD',
      policy_rate: { ...ROWS[0]!.policy_rate!, date: '2025-10-01' },
    };
    const s = summariseCentral([...ROWS, old]);
    expect(s.stale).toBe(1);
    expect(s.count).toBe(4);
    expect(s.hiking + s.cutting + s.holding).toBe(3);
  });
  it('flags readings more than six months apart', () => {
    expect(isStale('2026-10-01', '2026-11-01')).toBe(false);
    expect(isStale('2025-04-01', '2026-11-01')).toBe(true);
    expect(isStale(null, '2026-11-01')).toBe(false);
  });
});

describe('Treasury curve', () => {
  const series = [
    { ticker: 'US2Y', dates: ['2025-12-12', '2026-12-14', '2026-12-15'], closes: [4.2, 4.6, 4.67] },
    { ticker: 'US10Y', dates: ['2025-12-12', '2026-12-15'], closes: [4.4, 4.84] },
    { ticker: 'US30Y', dates: ['2026-12-10'], closes: [5.1] },
  ];
  it('reads the close on or before a date', () => {
    expect(asOf(series[0], '2026-12-14')).toBe(4.6);
    expect(asOf(series[0], '2020-01-01')).toBeNull();
    expect(asOf(undefined, '2026-01-01')).toBeNull();
  });
  it('builds the curve now and a year ago', () => {
    const d = latestDate(series)!;
    expect(d).toBe('2026-12-15');
    expect(curveAt(series, d).map((p) => p.label)).toEqual(['2Y', '10Y', '30Y']);
    const ago = curveAt(series, shiftYears(d, 1));
    expect(ago).toEqual([
      { label: '2Y', years: 2, value: 4.2 },
      { label: '10Y', years: 10, value: 4.4 },
    ]);
  });
  it('reads the shape from the 10y–2y spread', () => {
    expect(
      curveShape([
        { label: '2Y', years: 2, value: 4 },
        { label: '10Y', years: 10, value: 4.5 },
      ]),
    ).toEqual({ spread: 0.5, shape: 'normal' });
    expect(
      curveShape([
        { label: '2Y', years: 2, value: 5 },
        { label: '10Y', years: 10, value: 4.5 },
      ]).shape,
    ).toBe('inverted');
    expect(curveShape([{ label: '2Y', years: 2, value: 4 }]).shape).toBeNull();
  });
});

describe('display helpers', () => {
  it('labels months', () => {
    expect(monthLabel('2026-11-01')).toBe('Nov 2026');
    expect(monthLabel('2026-13-01')).toBe('');
    expect(monthLabel(null)).toBe('');
  });
  it('sizes a diverging axis', () => {
    expect(divergingSpan([0.2, -3.4, null])).toBe(4);
    expect(divergingSpan([])).toBe(1);
    expect(divergingSpan([-42])).toBe(10);
  });
  it('matches names and codes', () => {
    const r = ROWS[0]!;
    expect(matchQuery(r, '')).toBe(true);
    expect(matchQuery(r, r.name.slice(0, 3).toUpperCase())).toBe(true);
    expect(matchQuery(r, r.iso3.toLowerCase())).toBe(true);
    expect(matchQuery(r, 'zzzz')).toBe(false);
  });
});
