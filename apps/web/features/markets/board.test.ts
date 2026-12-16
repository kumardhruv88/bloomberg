import { describe, expect, it } from 'vitest';
import type { ApiCountryMarket } from '@/lib/api/site';
import {
  fmtBig,
  fmtPrice,
  heatColor,
  heatScale,
  latestAsOf,
  pairMeaning,
  pairName,
  periodReturn,
  rangePosition,
  rankMarkets,
  splitPair,
  summarise,
} from './board';

const M = (
  name: string,
  day: number | null,
  year: number | null = null,
  as_of = '2026-12-15',
): ApiCountryMarket => ({
  iso3: name.slice(0, 3).toUpperCase(),
  iso2: name.slice(0, 2).toUpperCase(),
  name,
  ticker: `E${name.slice(0, 3).toUpperCase()}`,
  tracks: `MSCI ${name}`,
  last: 50,
  change_pct: day,
  return_1m: null,
  return_ytd: null,
  return_1y: year,
  as_of,
});

const WORLD = [
  M('India', 0.012, 0.2),
  M('Brazil', -0.03, -0.1),
  M('Chile', null, 0.05),
  M('Japan', 0.004),
];

describe('returns and ranking', () => {
  it('reads the period asked for', () => {
    expect(periodReturn(WORLD[0]!, 'day')).toBe(0.012);
    expect(periodReturn(WORLD[0]!, 'year')).toBe(0.2);
    expect(periodReturn(WORLD[0]!, 'month')).toBeNull();
  });
  it('ranks best first with missing values last', () => {
    expect(rankMarkets(WORLD, 'day').map((m) => m.name)).toEqual([
      'India',
      'Japan',
      'Brazil',
      'Chile',
    ]);
    expect(rankMarkets(WORLD, 'day', 'asc').map((m) => m.name)).toEqual([
      'Brazil',
      'Japan',
      'India',
      'Chile',
    ]);
  });
  it('summarises a period', () => {
    const s = summarise(WORLD, 'day');
    expect(s).toMatchObject({ count: 3, up: 2, down: 1, median: 0.004 });
    expect(s.best!.market.name).toBe('India');
    expect(s.worst!.market.name).toBe('Brazil');
    expect(summarise(WORLD, 'year').median).toBeCloseTo(0.05, 12);
    expect(summarise([], 'day')).toMatchObject({ count: 0, best: null, median: null });
  });
  it('finds the newest as-of date', () => {
    expect(
      latestAsOf([{ as_of: '2026-12-12' }, { as_of: '2026-12-15T00:00' }, { as_of: null }]),
    ).toBe('2026-12-15');
    expect(latestAsOf([])).toBeNull();
  });
});

describe('heatmap colour', () => {
  it('scales to the 90th percentile but never below the floor', () => {
    expect(heatScale([0.001, -0.002], 'day')).toBe(0.015);
    const many = Array.from({ length: 10 }, (_, i) => (i + 1) / 100);
    expect(heatScale([...many, 0.9], 'day')).toBe(0.1);
    expect(heatScale([], 'year')).toBe(0.15);
  });
  it('goes leaf for gains, coral for losses, mist for nothing', () => {
    expect(heatColor(0.05, 0.05)).toEqual({ fill: 'rgb(22, 136, 74)', ink: 'light' });
    expect(heatColor(-0.05, 0.05)).toEqual({ fill: 'rgb(208, 84, 74)', ink: 'light' });
    expect(heatColor(null, 0.05)).toEqual({ fill: 'rgb(238, 242, 239)', ink: 'dark' });
    expect(heatColor(0.001, 0.05).ink).toBe('dark');
    expect(heatColor(9, 0.05).fill).toBe('rgb(22, 136, 74)');
  });
});

describe('prices and ranges', () => {
  it('places a price in its range', () => {
    expect(rangePosition(15, 10, 20)).toBe(0.5);
    expect(rangePosition(25, 10, 20)).toBe(1);
    expect(rangePosition(15, 20, 20)).toBeNull();
    expect(rangePosition(null, 10, 20)).toBeNull();
  });
  it('formats prices and big numbers', () => {
    expect(fmtPrice(43871.2)).toBe('$43,871');
    expect(fmtPrice(1.07)).toBe('$1.07');
    expect(fmtPrice(0.000123456)).toBe('$0.0001235');
    expect(fmtPrice(92, '₹')).toBe('₹92.00');
    expect(fmtPrice(null)).toBe('—');
    expect(fmtBig(2.41e12)).toBe('$2.41T');
    expect(fmtBig(8.123e11)).toBe('$812.3B');
  });
});

describe('currencies', () => {
  it('names a pair in plain words', () => {
    expect(splitPair('USD/INR')).toEqual({ base: 'USD', quote: 'INR' });
    expect(splitPair('BTC')).toBeNull();
    expect(pairName('USDINR')).toBe('US dollar in rupees');
    expect(pairName('EURUSD')).toBe('Euro in dollars');
  });
  it('says which currency moved', () => {
    expect(pairMeaning('USDINR', 0.002)).toBe('rupee weaker');
    expect(pairMeaning('USDJPY', -0.01)).toBe('yen stronger');
    expect(pairMeaning('EURUSD', 0.003)).toBe('euro stronger');
    expect(pairMeaning('EURUSD', 0)).toBeNull();
  });
});
