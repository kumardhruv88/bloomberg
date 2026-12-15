import { describe, expect, it } from 'vitest';
import { direction, formatChange, formatCompact, formatNumber, formatPercent } from './format';

describe('formatNumber', () => {
  it('formats international grouping', () => {
    expect(formatNumber(1234567.891)).toBe('1,234,567.89');
  });
  it('formats Indian grouping', () => {
    expect(formatNumber(1234567.891, { system: 'indian' })).toBe('12,34,567.89');
  });
  it('returns dash for missing values', () => {
    expect(formatNumber(null)).toBe('—');
    expect(formatNumber(Number.NaN)).toBe('—');
  });
});

describe('formatCompact', () => {
  it('uses K/M/B/T', () => {
    expect(formatCompact(2_950_000_000)).toBe('2.95B');
    expect(formatCompact(3_400_000_000_000)).toBe('3.40T');
    expect(formatCompact(-1500)).toBe('-1.50K');
    expect(formatCompact(999)).toBe('999.00');
  });
  it('uses lakh/crore for Indian system', () => {
    expect(formatCompact(2_950_000_000, { system: 'indian' })).toBe('295.00Cr');
    expect(formatCompact(250_000, { system: 'indian' })).toBe('2.50L');
  });
});

describe('formatPercent', () => {
  it('signs values', () => {
    expect(formatPercent(0.0123)).toBe('+1.23%');
    expect(formatPercent(-0.005)).toBe('-0.50%');
    expect(formatPercent(0)).toBe('0.00%');
    expect(formatPercent(0.0123, { signed: false })).toBe('1.23%');
  });
  it('does not produce negative zero', () => {
    expect(formatPercent(-0.000001)).toBe('0.00%');
  });
});

describe('formatChange / direction', () => {
  it('signs changes', () => {
    expect(formatChange(1.5)).toBe('+1.50');
    expect(formatChange(-0.2)).toBe('-0.20');
    expect(formatChange(0)).toBe('0.00');
  });
  it('classifies direction', () => {
    expect(direction(2)).toBe('up');
    expect(direction(-2)).toBe('down');
    expect(direction(0)).toBe('flat');
    expect(direction(undefined)).toBe('flat');
  });
});
