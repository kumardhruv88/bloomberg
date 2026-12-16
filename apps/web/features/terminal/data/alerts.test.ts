import { describe, expect, it } from 'vitest';
import { alertFromArgs, checkAlerts, describeAlert, type PriceAlert } from './alerts';

const alert = (over: Partial<PriceAlert>): PriceAlert => ({
  id: 'a',
  symbol: 'TCS IN',
  kind: 'above',
  value: 4000,
  createdAt: '2026-12-01',
  status: 'active',
  ...over,
});

describe('checkAlerts', () => {
  const quotes = [
    { symbol: 'TCS IN', last: 4010, changePct: 0.012 },
    { symbol: 'BTCUSD', last: 90000, changePct: -0.051 },
  ];

  it('fires price levels at or through the level', () => {
    expect(checkAlerts([alert({})], quotes)).toEqual([{ id: 'a', value: 4010 }]);
    expect(checkAlerts([alert({ value: 4010 })], quotes)).toHaveLength(1);
    expect(checkAlerts([alert({ value: 4011 })], quotes)).toEqual([]);
    expect(checkAlerts([alert({ kind: 'below', value: 4100 })], quotes)).toHaveLength(1);
  });

  it('fires daily moves in either direction, in percent', () => {
    const move = alert({ symbol: 'BTCUSD', kind: 'move', value: 5 });
    expect(checkAlerts([move], quotes)).toEqual([{ id: 'a', value: -5.1 }]);
    expect(checkAlerts([{ ...move, value: 6 }], quotes)).toEqual([]);
  });

  it('skips triggered alerts and symbols without prices', () => {
    expect(checkAlerts([alert({ status: 'triggered' })], quotes)).toEqual([]);
    expect(checkAlerts([alert({ symbol: 'INFY IN' })], quotes)).toEqual([]);
    expect(checkAlerts([alert({})], [{ symbol: 'TCS IN', last: null, changePct: null }])).toEqual(
      [],
    );
  });
});

describe('alert arguments', () => {
  it('reads one condition', () => {
    expect(alertFromArgs({ above: '4,000' })).toEqual({ kind: 'above', value: 4000 });
    expect(alertFromArgs({ move: '3%' })).toEqual({ kind: 'move', value: 3 });
    expect(alertFromArgs({ below: '-1' })).toBeNull();
    expect(alertFromArgs({})).toBeNull();
  });

  it('describes alerts in words', () => {
    expect(describeAlert({ symbol: 'TCS IN', kind: 'below', value: 3500 })).toBe(
      'TCS IN at or below 3500',
    );
  });
});
