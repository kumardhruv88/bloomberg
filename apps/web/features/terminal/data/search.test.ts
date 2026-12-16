import { describe, expect, it } from 'vitest';
import { findSecurity, sampleBars, UNIVERSE } from './sample';
import { suggest } from './search';
import { deriveQuote, sampleSource, type SecurityInfo } from './source';

const search = (q: string) => sampleSource.search(q, 8);
const labels = async (input: string) => suggest(input, await search(input)).map((s) => s.label);

describe('suggest', () => {
  it('lists global P0 functions for empty input', () => {
    const items = suggest('', []);
    expect(items.length).toBeGreaterThan(0);
    expect(items.every((i) => i.type === 'function' && !i.fn.requiresSecurity)).toBe(true);
  });

  it('finds securities by ticker prefix and by name', async () => {
    expect((await labels('AAP'))[0]).toBe('AAPL US');
    expect(await labels('reliance')).toContain('RELIANCE IN');
  });

  it('puts an exact mnemonic first', async () => {
    expect(suggest('FA', await search('FA'))[0]).toMatchObject({ type: 'function', label: 'FA' });
  });

  it('suggests functions once a security is typed', async () => {
    const items = suggest('AAPL US ', await search('AAPL US '));
    expect(items.length).toBeGreaterThan(0);
    expect(items.every((i) => i.type === 'function' && i.label.startsWith('AAPL US '))).toBe(true);
    expect(suggest('TCS IN F', await search('TCS IN F'))[0]?.command).toBe('TCS IN FA');
  });

  it('builds commands with asset class for non-equities', async () => {
    expect(suggest('BTCUSD', await search('BTCUSD'))[0]?.command).toBe('BTCUSD CRYPTO');
    expect(suggest('BTCUSD ', await search('BTCUSD '))[0]?.command).toMatch(/^BTCUSD CRYPTO /);
  });

  it('does not treat free-text names as a security prefix', () => {
    const apple: SecurityInfo = {
      id: 'x',
      ticker: 'AAPL',
      market: 'US',
      assetClass: 'EQUITY',
      name: 'Apple Inc.',
      currency: 'USD',
      display: 'AAPL US',
    };
    const items = suggest('apple inc', [apple]);
    expect(items[0]).toMatchObject({ type: 'security', label: 'AAPL US' });
  });
});

describe('sample data + derived quote', () => {
  it('resolves securities with and without market', async () => {
    expect(findSecurity({ ticker: 'TCS', market: 'IN' })?.name).toMatch(/Tata/);
    expect((await sampleSource.resolve({ ticker: 'SPX', assetClass: 'INDEX' }))?.assetClass).toBe(
      'INDEX',
    );
    expect(await sampleSource.resolve({ ticker: 'TCS', market: 'US' })).toBeNull();
  });

  it('generates deterministic, consistent bars ending at the current price', () => {
    for (const s of UNIVERSE) {
      const bars = sampleBars(s);
      expect(bars.at(-1)!.close).toBeCloseTo(s.price, 6);
      for (const b of bars) {
        expect(b.low).toBeLessThanOrEqual(Math.min(b.open, b.close));
        expect(b.high).toBeGreaterThanOrEqual(Math.max(b.open, b.close));
      }
    }
    expect(sampleBars(UNIVERSE[0]!)).toBe(sampleBars(UNIVERSE[0]!));
  });

  it('derives quote statistics from bars', () => {
    const bars = [
      { time: '2026-12-11', open: 10, high: 12, low: 9, close: 11, volume: 100 },
      { time: '2026-12-14', open: 11, high: 13, low: 8, close: 12, volume: 300 },
    ];
    const q = deriveQuote(bars)!;
    expect(q).toMatchObject({
      last: 12,
      prevClose: 11,
      change: 1,
      high52: 13,
      low52: 8,
      avgVolume20: 200,
    });
    expect(q.changePct).toBeCloseTo(1 / 11);
    expect(deriveQuote([])).toBeNull();
  });
});
