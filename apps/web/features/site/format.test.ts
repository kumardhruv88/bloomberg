import { describe, expect, it } from 'vitest';
import {
  DASH,
  MINUS,
  asOfDate,
  compact,
  fractionPct,
  inr,
  inrCompact,
  int,
  money,
  monthYear,
  num,
  ordinal,
  parseDate,
  pct,
  pp,
  price,
  quarterLabel,
  relativeTime,
  signedPct,
  signedPercent,
  tone,
  usd,
  usdCompact,
  verdict,
} from './format';

describe('missing values', () => {
  it.each([null, undefined, NaN, Infinity, -Infinity])('returns a dash for %s', (v) => {
    for (const f of [
      num,
      int,
      price,
      compact,
      usd,
      usdCompact,
      inr,
      inrCompact,
      signedPct,
      fractionPct,
      pct,
      signedPercent,
      pp,
    ])
      expect(f(v as number)).toBe(DASH);
    expect(money(v as number, 'EUR')).toBe(DASH);
  });
});

describe('fractions vs percents', () => {
  it('signedPct takes a fraction', () => {
    expect(signedPct(0.0123)).toBe('+1.23%');
    expect(signedPct(-0.004)).toBe(`${MINUS}0.40%`);
    expect(signedPct(0.5, 0)).toBe('+50%');
  });
  it('never signs a value that rounds to zero', () => {
    expect(signedPct(0)).toBe('0.00%');
    expect(signedPct(-0.00001)).toBe('0.00%');
    expect(signedPercent(0.04)).toBe('0.0%');
    expect(pp(-0.01)).toBe('0.0 pp');
  });
  it('fractionPct is unsigned for gains', () => {
    expect(fractionPct(0.0123)).toBe('1.23%');
    expect(fractionPct(-0.0123)).toBe(`${MINUS}1.23%`);
  });
  it('pct and signedPercent take percent values', () => {
    expect(pct(3.42)).toBe('3.4%');
    expect(pct(-1.25, 2)).toBe(`${MINUS}1.25%`);
    expect(signedPercent(3.42)).toBe('+3.4%');
    expect(signedPercent(-3.42)).toBe(`${MINUS}3.4%`);
  });
  it('pp formats percentage-point changes', () => {
    expect(pp(0.4)).toBe('+0.4 pp');
    expect(pp(-1.26)).toBe(`${MINUS}1.3 pp`);
  });
});

describe('numbers and money', () => {
  it('num groups thousands and fixes decimals', () => {
    expect(num(1234.5)).toBe('1,234.50');
    expect(num(-1234.5, 0)).toBe(`${MINUS}1,235`);
    expect(int(999.6)).toBe('1,000');
  });
  it('price picks precision by magnitude', () => {
    expect(price(18234.4)).toBe('18,234');
    expect(price(123.456)).toBe('123.46');
    expect(price(0.45213)).toBe('0.4521');
    expect(price(0.000123)).toBe('0.000123');
  });
  it('compact uses K/M/B/T', () => {
    expect(compact(999)).toBe('999');
    expect(compact(1_234_000)).toBe('1.2M');
    expect(compact(-3.94e12, 2)).toBe(`${MINUS}3.94T`);
  });
  it('usd and usdCompact put the sign before the symbol', () => {
    expect(usd(1234.5)).toBe('$1,235');
    expect(usd(123.4)).toBe('$123.40');
    expect(usd(-12.5)).toBe(`${MINUS}$12.50`);
    expect(usdCompact(3.94e12)).toBe('$3.9T');
    expect(usdCompact(-4.5e9)).toBe(`${MINUS}$4.5B`);
  });
  it('inr uses Indian grouping', () => {
    expect(inr(108288)).toBe('₹1,08,288');
    expect(inr(12345678.9, 2)).toBe('₹1,23,45,678.90');
  });
  it('inrCompact speaks lakh and crore', () => {
    expect(inrCompact(12_500)).toBe('₹12,500');
    expect(inrCompact(420_000)).toBe('₹4.2 L');
    expect(inrCompact(13_500_000)).toBe('₹1.35 Cr');
    expect(inrCompact(25_000_000_000)).toBe('₹2500 Cr');
  });
  it('money uses the currency symbol and survives bad codes', () => {
    expect(money(1234.5, 'EUR')).toBe('€1,234.50');
    expect(money(-5, 'USD', 0)).toBe(`${MINUS}$5`);
    expect(money(5, 'NOT_A_CODE')).toBe('5.00 NOT_A_CODE');
  });
});

describe('direction', () => {
  it('tone is up, down or flat', () => {
    expect(tone(0.01)).toBe('up');
    expect(tone(-0.01)).toBe('down');
    expect(tone(0)).toBe('flat');
    expect(tone(null)).toBe('flat');
    expect(tone(0.0004, 0.0005)).toBe('flat');
  });
  it('verdict respects which direction is better', () => {
    expect(verdict(1, 'higher')).toBe('good');
    expect(verdict(1, 'lower')).toBe('bad');
    expect(verdict(-1, 'lower')).toBe('good');
    expect(verdict(1, 'neutral')).toBe('neutral');
    expect(verdict(0, 'higher')).toBe('neutral');
  });
});

describe('dates', () => {
  it('parses years, months, days and stamps as UTC', () => {
    expect(parseDate('2024')?.toISOString()).toBe('2024-01-01T00:00:00.000Z');
    expect(parseDate('2024-07')?.toISOString()).toBe('2024-07-01T00:00:00.000Z');
    expect(parseDate('2024-07-15')?.toISOString()).toBe('2024-07-15T00:00:00.000Z');
    expect(parseDate('nonsense')).toBeNull();
    expect(parseDate('')).toBeNull();
  });
  it('asOfDate keeps bare years and formats days', () => {
    expect(asOfDate('2024')).toBe('2024');
    expect(asOfDate('2026-12-15')).toBe('15 Dec 2026');
    expect(asOfDate('2026-12-15T23:30:00Z')).toBe('15 Dec 2026');
    expect(asOfDate('not a date')).toBe('not a date');
    expect(asOfDate(null)).toBeNull();
  });
  it('monthYear and quarterLabel', () => {
    expect(monthYear('2026-12-15')).toBe('Dec 2026');
    expect(quarterLabel('2024-08-01')).toBe('Q3 2024');
    expect(quarterLabel('2024-01-01')).toBe('Q1 2024');
    expect(quarterLabel(null)).toBe(DASH);
  });
  it('relativeTime steps from seconds to days to a date', () => {
    const now = Date.parse('2026-12-16T12:00:00Z');
    expect(relativeTime('2026-12-16T11:59:40Z', now)).toBe('just now');
    expect(relativeTime('2026-12-16T11:55:00Z', now)).toBe('5 min ago');
    expect(relativeTime('2026-12-16T09:00:00Z', now)).toBe('3 h ago');
    expect(relativeTime('2026-12-15T12:00:00Z', now)).toBe('1 day ago');
    expect(relativeTime('2026-12-01T12:00:00Z', now)).toBe('1 Dec 2026');
  });
});

describe('ordinal', () => {
  it.each([
    [1, '1st'],
    [2, '2nd'],
    [3, '3rd'],
    [4, '4th'],
    [11, '11th'],
    [12, '12th'],
    [13, '13th'],
    [21, '21st'],
    [112, '112th'],
  ])('%i → %s', (n, s) => expect(ordinal(n)).toBe(s));
});
