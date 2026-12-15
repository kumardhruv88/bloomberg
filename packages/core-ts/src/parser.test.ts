import { describe, expect, it } from 'vitest';
import { formatSecurity, parseCommand } from './parser';

describe('parseCommand', () => {
  it('returns empty for blank input', () => {
    expect(parseCommand('   ')).toEqual({ kind: 'empty' });
  });

  it('parses security + market + function', () => {
    expect(parseCommand('aapl us fa')).toEqual({
      kind: 'run',
      security: { ticker: 'AAPL', market: 'US' },
      fn: 'FA',
      args: {},
    });
  });

  it('parses security + market + class + function', () => {
    expect(parseCommand('AAPL US EQUITY GP')).toEqual({
      kind: 'run',
      security: { ticker: 'AAPL', market: 'US', assetClass: 'EQUITY' },
      fn: 'GP',
      args: {},
    });
  });

  it('parses a global function with no security', () => {
    expect(parseCommand('WEI')).toEqual({ kind: 'run', fn: 'WEI', args: {} });
  });

  it('parses a security alone (load with default function)', () => {
    expect(parseCommand('TCS IN')).toEqual({
      kind: 'run',
      security: { ticker: 'TCS', market: 'IN' },
      fn: undefined,
      args: {},
    });
  });

  it('parses ticker without market', () => {
    expect(parseCommand('BTCUSD CRYPTO GP')).toEqual({
      kind: 'run',
      security: { ticker: 'BTCUSD', assetClass: 'CRYPTO' },
      fn: 'GP',
      args: {},
    });
  });

  it('parses key=value args preserving value case', () => {
    expect(parseCommand('AAPL US GP period=5Y Interval=1W')).toEqual({
      kind: 'run',
      security: { ticker: 'AAPL', market: 'US' },
      fn: 'GP',
      args: { period: '5Y', interval: '1W' },
    });
  });

  it('parses function-only with args (uses loaded security)', () => {
    expect(parseCommand('FA period=quarterly')).toEqual({
      kind: 'run',
      fn: 'FA',
      args: { period: 'quarterly' },
    });
  });

  it('parses numbered menu selection', () => {
    expect(parseCommand('3')).toEqual({ kind: 'menu', item: 3 });
  });

  it('parses help forms', () => {
    expect(parseCommand('HELP')).toEqual({ kind: 'help' });
    expect(parseCommand('help fa')).toEqual({ kind: 'help', fn: 'FA' });
    expect(parseCommand('gp?')).toEqual({ kind: 'help', fn: 'GP' });
  });

  it('handles tickers with dots and ampersands', () => {
    expect(parseCommand('BRK.B US DES')).toMatchObject({ security: { ticker: 'BRK.B' } });
    expect(parseCommand('M&M IN')).toMatchObject({ security: { ticker: 'M&M', market: 'IN' } });
  });

  it('errors on unknown market', () => {
    expect(parseCommand('AAPL XX GP')).toEqual({ kind: 'error', message: 'Unknown market "XX"' });
  });

  it('errors on unknown help target', () => {
    expect(parseCommand('HELP ZZZ')).toMatchObject({ kind: 'error' });
    expect(parseCommand('ZZZ?')).toMatchObject({ kind: 'error' });
  });

  it('errors on too many words', () => {
    expect(parseCommand('A B C D')).toMatchObject({ kind: 'error' });
  });

  it('errors on class without security', () => {
    expect(parseCommand('EQUITY GP')).toMatchObject({ kind: 'error' });
  });

  it('errors on empty arg value', () => {
    expect(parseCommand('GP period=')).toEqual({
      kind: 'error',
      message: 'Missing value for "period"',
    });
  });
});

describe('formatSecurity', () => {
  it('defaults to Equity class', () => {
    expect(formatSecurity({ ticker: 'AAPL', market: 'US' })).toBe('AAPL US Equity');
  });
  it('uses explicit class', () => {
    expect(formatSecurity({ ticker: 'EURUSD', assetClass: 'FX' })).toBe('EURUSD FX');
  });
});
