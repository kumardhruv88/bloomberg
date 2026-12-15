import { describe, expect, it } from 'vitest';
import { findSecurity, sampleBars, UNIVERSE } from './sample';
import { suggest } from './search';

const labels = (input: string) => suggest(input).map((s) => s.label);

describe('suggest', () => {
  it('lists global P0 functions for empty input', () => {
    const items = suggest('');
    expect(items.length).toBeGreaterThan(0);
    expect(items.every((i) => i.type === 'function' && !i.fn.requiresSecurity)).toBe(true);
  });

  it('finds securities by ticker prefix and by name', () => {
    expect(labels('AAP')[0]).toBe('AAPL US');
    expect(labels('reliance')).toContain('RELIANCE IN');
    expect(labels('bank')).toEqual(expect.arrayContaining(['HDFCBANK IN', 'ICICIBANK IN']));
  });

  it('puts an exact mnemonic first', () => {
    expect(suggest('FA')[0]).toMatchObject({ type: 'function', label: 'FA' });
  });

  it('suggests functions once a security is typed', () => {
    const items = suggest('AAPL US ');
    expect(items.length).toBeGreaterThan(0);
    expect(items.every((i) => i.type === 'function' && i.label.startsWith('AAPL US '))).toBe(true);
    expect(suggest('TCS IN F')[0]?.command).toBe('TCS IN FA');
  });

  it('builds commands with asset class for non-equities', () => {
    expect(suggest('BTCUSD')[0]?.command).toBe('BTCUSD CRYPTO');
  });
});

describe('sample data', () => {
  it('resolves securities with and without market', () => {
    expect(findSecurity({ ticker: 'TCS', market: 'IN' })?.name).toMatch(/Tata/);
    expect(findSecurity({ ticker: 'SPX', assetClass: 'INDEX' })?.assetClass).toBe('INDEX');
    expect(findSecurity({ ticker: 'TCS', market: 'US' })).toBeUndefined();
  });

  it('generates deterministic, consistent bars ending at the current price', () => {
    for (const s of UNIVERSE) {
      const bars = sampleBars(s);
      const last = bars.at(-1)!;
      expect(last.close).toBeCloseTo(s.price, 6);
      for (const b of bars) {
        expect(b.low).toBeLessThanOrEqual(Math.min(b.open, b.close));
        expect(b.high).toBeGreaterThanOrEqual(Math.max(b.open, b.close));
      }
    }
    expect(sampleBars(UNIVERSE[0]!)).toBe(sampleBars(UNIVERSE[0]!));
  });
});
