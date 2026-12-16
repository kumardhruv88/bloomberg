import { describe, expect, it } from 'vitest';
import { sampleSource } from './source';

describe('sampleSource monitors', () => {
  it('returns monitor rows in request order and skips unknown symbols', async () => {
    const res = await sampleSource.monitor(['RELIANCE IN', 'NOPE', 'BTCUSD']);
    expect(res.rows.map((r) => r.info.display)).toEqual(['RELIANCE IN', 'BTCUSD']);
    const [reliance] = res.rows;
    expect(reliance!.last).toBeGreaterThan(0);
    expect(reliance!.spark).toHaveLength(30);
    expect(reliance!.changePct).toBeCloseTo(reliance!.change! / reliance!.prevClose!);
  });

  it('ranks movers by direction', async () => {
    const gainers = (await sampleSource.movers({ market: 'IN', sort: 'gainers' })).rows;
    const losers = (await sampleSource.movers({ market: 'IN', sort: 'losers' })).rows;
    expect(gainers.length).toBeGreaterThan(1);
    expect(gainers.every((r) => r.info.market === 'IN' && r.info.assetClass === 'EQUITY')).toBe(
      true,
    );
    const pct = (rows: typeof gainers) => rows.map((r) => r.changePct!);
    expect(pct(gainers)).toEqual([...pct(gainers)].sort((a, b) => b - a));
    expect(losers[0]!.info.id).toBe(gainers.at(-1)!.info.id);
  });

  it('respects the movers limit', async () => {
    const res = await sampleSource.movers({ market: 'US', sort: 'active', limit: 3 });
    expect(res.rows).toHaveLength(3);
  });
});
