import { describe, expect, it } from 'vitest';
import {
  convert,
  daysBetween,
  deflate,
  indexOnOrAfter,
  indexOnOrBefore,
  invested,
  localDefault,
  yearsBefore,
} from './math';

const DATES = ['2020-01-02', '2020-07-01', '2021-01-04', '2022-01-03'];

describe('dates', () => {
  it('finds points on or around a date', () => {
    expect(indexOnOrAfter(DATES, '2020-01-01')).toBe(0);
    expect(indexOnOrAfter(DATES, '2020-07-01')).toBe(1);
    expect(indexOnOrAfter(DATES, '2020-07-02')).toBe(2);
    expect(indexOnOrAfter(DATES, '2023-01-01')).toBe(-1);
    expect(indexOnOrBefore(DATES, '2020-07-02')).toBe(1);
    expect(indexOnOrBefore(DATES, '2020-07-01')).toBe(1);
    expect(indexOnOrBefore(DATES, '2019-01-01')).toBe(-1);
    expect(indexOnOrBefore(DATES, '2030-01-01')).toBe(3);
  });
  it('goes back whole years and counts days', () => {
    expect(yearsBefore('2026-12-15', 5)).toBe('2021-12-15');
    expect(yearsBefore('2024-02-29', 1)).toBe('2023-02-28');
    expect(daysBetween('2021-01-01', '2022-01-01')).toBe(365);
  });
});

describe('invested', () => {
  const fund = { dates: DATES, closes: [100, 50, 150, 200] };

  it('grows a dollar amount with the fund and tracks the worst fall', () => {
    const r = invested({ amount: 1000, money: 'USD', fund, startIso: '2020-01-01' })!;
    expect(r.value).toBe(2000);
    expect(r.multiple).toBe(2);
    expect(r.maxDrawdown).toBe(-0.5);
    expect(r.fundReturnUsd).toBe(1);
    expect(r.dollarMove).toBeNull();
    expect(r.cagr).toBeCloseTo(
      2 ** (1 / (daysBetween('2020-01-02', '2022-01-03') / 365.25)) - 1,
      9,
    );
    expect(r.path).toHaveLength(4);
  });

  it('adds the rupee’s move for a rupee amount', () => {
    const usdinr = { dates: ['2019-12-31', '2021-01-01'], closes: [70, 84] };
    const r = invested({ amount: 70_000, money: 'INR', fund, usdinr, startIso: '2020-01-01' })!;
    // ₹70,000 = $1,000 at 70; the fund doubles to $2,000; at 84 that is ₹1,68,000.
    expect(r.value).toBeCloseTo(168_000, 6);
    expect(r.dollarMove).toBeCloseTo(0.2, 9);
    expect(r.path[1]!.value).toBeCloseTo(35_000, 6);
  });

  it('refuses what it cannot price honestly', () => {
    expect(invested({ amount: 0, money: 'USD', fund, startIso: '2020-01-01' })).toBeNull();
    expect(invested({ amount: 1, money: 'USD', fund, startIso: '2022-01-03' })).toBeNull();
    expect(invested({ amount: 1, money: 'INR', fund, startIso: '2020-01-01' })).toBeNull();
    const late = { dates: ['2021-06-01'], closes: [80] };
    expect(
      invested({ amount: 1, money: 'INR', fund, usdinr: late, startIso: '2020-01-01' }),
    ).toBeNull();
  });
});

describe('deflate', () => {
  it('divides by the price rise over the years after the start', () => {
    const r = deflate(121, { 2021: 10, 2022: 10 }, 2020, 2022);
    expect(r.real).toBeCloseTo(100, 9);
    expect(r.missing).toEqual([]);
    expect(deflate(100, { 2021: 5 }, 2020, 2022).missing).toEqual([2022]);
  });
});

describe('convert and defaults', () => {
  it('converts through the dollar', () => {
    const per = { INR: 90, EUR: 0.9 };
    expect(convert(90, 'INR', 'USD', per)).toBe(1);
    expect(convert(1, 'EUR', 'INR', per)).toBeCloseTo(100, 9);
    expect(convert(5, 'USD', 'USD', per)).toBe(5);
    expect(convert(5, 'XXX', 'USD', per)).toBeNull();
  });
  it('sizes a default to the economy, rounded', () => {
    expect(localDefault(2500, 90, 2.5)).toBe(560_000);
    expect(localDefault(null, 1, 1)).toBe(10_000);
  });
});
