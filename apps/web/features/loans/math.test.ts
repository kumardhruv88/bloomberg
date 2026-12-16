import { describe, expect, it } from 'vitest';
import { affordability, cleanNumber, money, niceAmount } from './math';

describe('money and amounts', () => {
  it('formats known and unknown currencies', () => {
    expect(money(1234.6, 'USD')).toBe('$1,235');
    expect(money(5_000_000, 'INR')).toBe('₹5,000,000');
    expect(money(10, 'NOTACODE')).toBe('NOTACODE 10');
  });
  it('rounds defaults to two significant digits', () => {
    expect(niceAmount(9_206_000)).toBe(9_200_000);
    expect(niceAmount(100_000)).toBe(100_000);
    expect(niceAmount(1534)).toBe(1500);
    expect(niceAmount(0)).toBe(100_000);
    expect(niceAmount(Number.NaN)).toBe(100_000);
  });
  it('keeps digits and a single dot', () => {
    expect(cleanNumber('8.5.1%')).toBe('8.51');
    expect(cleanNumber('1,000,000')).toBe('1000000');
    expect(cleanNumber('12345678', 4)).toBe('1234');
  });
});

describe('affordability', () => {
  it('computes the loan, payment share and price-to-income', () => {
    const a = affordability({
      price: 5_000_000,
      downPct: 20,
      annualIncome: 1_800_000,
      ratePct: 8.5,
      years: 20,
    })!;
    expect(a.loan).toBe(4_000_000);
    expect(a.monthly).toBeCloseTo(34712.93, 0);
    expect(a.share).toBeCloseTo((a.monthly * 12) / 1_800_000, 9);
    expect(a.priceToIncome).toBeCloseTo(2.78, 2);
    expect(a.band).toBe('comfortable');
  });
  it('bands by the share of income', () => {
    const base = { price: 1_000_000, downPct: 0, ratePct: 6, years: 25 };
    // A loan of 1,000,000 at 6% for 25 years costs about 77,300 a year.
    expect(affordability({ ...base, annualIncome: 300_000 })!.band).toBe('comfortable');
    expect(affordability({ ...base, annualIncome: 220_000 })!.band).toBe('stretched');
    expect(affordability({ ...base, annualIncome: 150_000 })!.band).toBe('hard');
  });
  it('rejects impossible input', () => {
    const ok = { price: 1, downPct: 10, annualIncome: 1, ratePct: 5, years: 10 };
    expect(affordability({ ...ok, price: 0 })).toBeNull();
    expect(affordability({ ...ok, annualIncome: 0 })).toBeNull();
    expect(affordability({ ...ok, downPct: 100 })).toBeNull();
    expect(affordability({ ...ok, downPct: -5 })).toBeNull();
    expect(affordability({ ...ok, years: 0 })).toBeNull();
  });
});
