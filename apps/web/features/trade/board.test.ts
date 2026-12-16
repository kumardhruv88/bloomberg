import { describe, expect, it } from 'vitest';
import {
  bar,
  barSpan,
  type CountryLike,
  modalYear,
  ofGdp,
  rankTrade,
  summariseTrade,
  toTradeRow,
} from './board';

const C = (
  iso3: string,
  name: string,
  latest: Record<string, { value: number; year: number }>,
): CountryLike => ({ iso3, iso2: iso3.slice(0, 2), name, region: 'Test', latest });

const ROWS = [
  C('USA', 'United States', {
    exports: { value: 3000, year: 2025 },
    imports: { value: 3900, year: 2025 },
    gdp: { value: 30000, year: 2025 },
  }),
  C('DEU', 'Germany', {
    exports: { value: 2000, year: 2025 },
    imports: { value: 1800, year: 2025 },
  }),
  C('CHN', 'China', {
    exports: { value: 3600, year: 2025 },
    imports: { value: 3000, year: 2024 },
  }),
  C('OLD', 'Oldland', {
    exports: { value: 9999, year: 2011 },
    imports: { value: 1, year: 2011 },
  }),
  C('NIL', 'Nilland', {}),
].map(toTradeRow);

describe('toTradeRow', () => {
  it('nets exports and imports only for the same year', () => {
    expect(ROWS[0]!.net).toEqual({ value: -900, year: 2025 });
    expect(ROWS[2]!.net).toBeNull();
    expect(ROWS[4]!.exports).toBeNull();
  });
});

describe('ranking', () => {
  it('drops missing values and ranks both ways', () => {
    expect(rankTrade(ROWS, 'exports').map((r) => r.iso3)).toEqual(['OLD', 'CHN', 'USA', 'DEU']);
    expect(rankTrade(ROWS, 'net', 'asc').map((r) => r.iso3)).toEqual(['USA', 'DEU', 'OLD']);
  });
  it('finds the usual year', () => {
    expect(modalYear(ROWS, 'exports')).toBe(2025);
    expect(modalYear([], 'exports')).toBeNull();
  });
});

describe('summary', () => {
  it('leaves old figures out of the headline numbers', () => {
    const s = summariseTrade(ROWS);
    expect(s.year).toBe(2025);
    expect(s.topExporter?.iso3).toBe('CHN');
    expect(s.topSurplus?.iso3).toBe('DEU');
    expect(s.topDeficit?.iso3).toBe('USA');
    expect(s.counted).toBe(3);
    expect(s.top10Share).toBe(1);
  });
});

describe('bars', () => {
  it('scales unsigned bars to the largest value', () => {
    expect(barSpan([1, 4, -2], false)).toBe(4);
    expect(bar(2, 4, false)).toEqual({ left: 0, width: 50, clipped: false });
  });
  it('centres signed bars and clips outliers', () => {
    const span = barSpan([...Array.from({ length: 19 }, () => 2), 50], true);
    expect(span).toBe(2);
    expect(bar(-1, 2, true)).toEqual({ left: 25, width: 25, clipped: false });
    expect(bar(50, 2, true)).toEqual({ left: 50, width: 50, clipped: true });
  });
  it('relates a value to GDP of the same year', () => {
    expect(ofGdp(ROWS[0]!.exports, ROWS[0]!.gdp)).toBe(10);
    expect(ofGdp(ROWS[1]!.exports, null)).toBeNull();
  });
});
