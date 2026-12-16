import { describe, expect, it } from 'vitest';
import {
  emi,
  hhiWords,
  pctChange,
  rebase,
  restShare,
  shiftWords,
  summariseOutlook,
  tail,
} from './pillars-math';

describe('emi', () => {
  it('matches the standard amortisation formula', () => {
    // ₹50 lakh at 8.5% for 20 years: about ₹43,391 a month.
    const r = emi(5_000_000, 8.5, 20)!;
    expect(r.monthly).toBeCloseTo(43391.16, 0);
    expect(r.totalPaid).toBeCloseTo(r.monthly * 240, 6);
    expect(r.totalInterest).toBeCloseTo(r.totalPaid - 5_000_000, 6);
  });
  it('splits evenly at a zero rate and rejects bad input', () => {
    expect(emi(1200, 0, 1)!.monthly).toBe(100);
    expect(emi(0, 5, 10)).toBeNull();
    expect(emi(1000, -1, 10)).toBeNull();
    expect(emi(1000, 5, 0)).toBeNull();
    expect(emi(1000, Number.NaN, 5)).toBeNull();
  });
});

describe('summariseOutlook', () => {
  const s = {
    years: [2021, 2022, 2023, 2024, 2025, 2026, 2027, 2028],
    values: [9, 7, 8, 6, 6.5, 6.4, 6.5, 6.6],
    is_forecast: [false, false, false, false, false, true, true, true],
  };
  it('splits actuals from projections', () => {
    const o = summariseOutlook(s, 3);
    expect(o.lastActual).toEqual({ year: 2025, value: 6.5 });
    expect(o.lastForecast).toEqual({ year: 2028, value: 6.6 });
    expect(o.pastAvg).toBeCloseTo((8 + 6 + 6.5) / 3, 9);
    expect(o.forecastAvg).toBeCloseTo(6.5, 9);
    expect(o.shift).toBeCloseTo(6.5 - (8 + 6 + 6.5) / 3, 9);
  });
  it('handles a series with no projections', () => {
    const o = summariseOutlook({ years: [2020], values: [1], is_forecast: [false] });
    expect(o.forecastAvg).toBeNull();
    expect(o.shift).toBeNull();
  });
});

describe('shiftWords', () => {
  it('reads direction against what is better', () => {
    expect(shiftWords(1, 'higher').tone).toBe('good');
    expect(shiftWords(1, 'lower').tone).toBe('bad');
    expect(shiftWords(-1, 'lower')).toEqual({ text: 'Lower than recent years', tone: 'good' });
    expect(shiftWords(0.1, 'higher').text).toBe('About the same as recent years');
    expect(shiftWords(2, 'neutral').tone).toBe('neutral');
    expect(shiftWords(null, 'higher').text).toBe('No projection');
  });
});

describe('housing helpers', () => {
  it('computes changes and rebases', () => {
    expect(pctChange(100, 150)).toBe(50);
    expect(pctChange(0, 1)).toBeNull();
    expect(rebase([null, 50, 75])).toEqual([null, 100, 150]);
    expect(rebase([null, null])).toEqual([null, null]);
    expect(tail([1, 2, 3, 4], 2)).toEqual([3, 4]);
  });
});

describe('trade helpers', () => {
  it('describes concentration and the remainder', () => {
    expect(hhiWords(0.06)).toBe('Diversified');
    expect(hhiWords(0.2)).toBe('Moderately concentrated');
    expect(hhiWords(0.4)).toBe('Concentrated');
    expect(hhiWords(null)).toBe('Not enough data');
    expect(restShare([0.2, 0.3])).toBeCloseTo(0.5, 9);
    expect(restShare([0.7, 0.4])).toBe(0);
  });
});
