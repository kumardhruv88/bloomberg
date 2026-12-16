import { describe, expect, it } from 'vitest';
import {
  alignedReturns,
  beta,
  breakdown,
  convert,
  expectedShortfall,
  growth,
  historicalVaR,
  holdingsCsv,
  mergeHolding,
  parseHoldingsCsv,
  portfolioReturns,
  riskContributions,
  SCENARIOS,
  stress,
  value,
  type PricedHolding,
} from './portfolio';

const perUsd = { INR: 80, EUR: 0.5 };

const priced = (over: Partial<PricedHolding>): PricedHolding => ({
  symbol: 'AAPL US',
  quantity: 10,
  cost: 100,
  name: 'Apple',
  currency: 'USD',
  assetClass: 'EQUITY',
  last: 110,
  changePct: 0.1,
  ...over,
});

describe('currency', () => {
  it('converts through the dollar', () => {
    expect(convert(100, 'USD', 'INR', perUsd)).toBe(8000);
    expect(convert(8000, 'INR', 'USD', perUsd)).toBe(100);
    expect(convert(80, 'INR', 'EUR', perUsd)).toBe(0.5);
    expect(convert(1, 'XYZ', 'USD', perUsd)).toBeNull();
  });
});

describe('valuation', () => {
  it('values, weights and totals positions in the base currency', () => {
    const v = value(
      [
        priced({}),
        priced({
          symbol: 'TCS IN',
          currency: 'INR',
          last: 4000,
          cost: 3000,
          quantity: 2,
          changePct: 0,
        }),
      ],
      'USD',
      perUsd,
    );
    expect(v.value).toBe(1100 + 100);
    expect(v.positions[0]!.pnl).toBe(100);
    expect(v.positions[1]!.pnl).toBe(25);
    expect(v.positions[0]!.weight).toBeCloseTo(1100 / 1200);
    expect(v.dayPnl).toBeCloseTo(100); // 1000 → 1100
    expect(v.dayPct).toBeCloseTo(100 / 1100);
  });

  it('keeps unpriced holdings out of the totals and names them', () => {
    const v = value([priced({}), priced({ symbol: 'X', last: null })], 'USD', perUsd);
    expect(v.value).toBe(1100);
    expect(v.unpriced).toEqual(['X']);
  });

  it('breaks down by any key', () => {
    const v = value(
      [priced({}), priced({ symbol: 'BTCUSD', assetClass: 'CRYPTO', last: 1100, quantity: 1 })],
      'USD',
      perUsd,
    );
    expect(breakdown(v.positions, (p) => p.assetClass)).toEqual([
      { key: 'EQUITY', weight: 0.5 },
      { key: 'CRYPTO', weight: 0.5 },
    ]);
  });
});

describe('returns and risk', () => {
  const a = { symbol: 'A', dates: ['d1', 'd2', 'd3', 'd4'], closes: [100, 110, 99, 99] };
  const b = { symbol: 'B', dates: ['d1', 'd3', 'd4'], closes: [50, 55, 60.5] };

  it('aligns on shared dates', () => {
    const { dates, returns } = alignedReturns([a, b]);
    expect(dates).toEqual(['d3', 'd4']);
    expect(returns[0]![0]).toBeCloseTo(-0.01);
    expect(returns[1]![1]).toBeCloseTo(0.1);
  });

  it('weights portfolio returns', () => {
    expect(
      portfolioReturns(
        [
          [0.1, -0.1],
          [0, 0.2],
        ],
        [0.5, 0.5],
      ),
    ).toEqual([0.05, 0.05]);
  });

  it('measures VaR, shortfall and drawdown', () => {
    const r = [-0.05, -0.02, 0.01, 0.02, 0.03, -0.01, 0.0, 0.01, 0.02, -0.03];
    expect(historicalVaR(r, 0.9)).toBe(0.05);
    expect(expectedShortfall(r, 0.8)).toBeCloseTo(0.04);
    const g = growth([0.1, -0.5, 0.2]);
    expect(g.path.at(-1)).toBeCloseTo(0.66);
    expect(g.maxDrawdown).toBeCloseTo(0.5);
  });

  it('computes beta and risk shares that sum to one', () => {
    const m = [0.01, -0.02, 0.015, 0.005, -0.01];
    expect(
      beta(
        m.map((x) => 2 * x),
        m,
      ),
    ).toBeCloseTo(2);
    const shares = riskContributions([m, m.map((x) => -x * 0.5 + 0.001)], [0.7, 0.3]);
    expect(shares[0]! + shares[1]!).toBeCloseTo(1);
  });
});

describe('stress tests', () => {
  it('applies asset and currency shocks', () => {
    const v = value(
      [priced({}), priced({ symbol: 'BTCUSD', assetClass: 'CRYPTO', last: 1100, quantity: 1 })],
      'INR',
      perUsd,
    );
    const crypto = stress(
      v.positions,
      SCENARIOS.find((s) => s.id === 'crypto40')!,
      'INR',
    );
    expect(crypto.pct).toBeCloseTo(-0.2);
    const usd = stress(
      v.positions,
      SCENARIOS.find((s) => s.id === 'usd10')!,
      'INR',
    );
    expect(usd.pct).toBeCloseTo(-0.1); // dollar holdings are worth 10% fewer rupees
  });
});

describe('holdings import and merge', () => {
  it('parses CSV with a header, optional cost and bad lines', () => {
    const { holdings, errors } = parseHoldingsCsv(
      'symbol,quantity,cost\ntcs_in,10,3200\nBTCUSD;0.5\nbad line here,x',
    );
    expect(holdings).toEqual([
      { symbol: 'TCS IN', quantity: 10, cost: 3200 },
      { symbol: 'BTCUSD', quantity: 0.5, cost: null },
    ]);
    expect(errors).toHaveLength(1);
    expect(parseHoldingsCsv(holdingsCsv(holdings)).holdings).toEqual(holdings);
  });

  it('merges buys at a weighted-average cost', () => {
    const merged = mergeHolding([{ symbol: 'A', quantity: 10, cost: 100 }], {
      symbol: 'A',
      quantity: 30,
      cost: 200,
    });
    expect(merged).toEqual([{ symbol: 'A', quantity: 40, cost: 175 }]);
  });
});
