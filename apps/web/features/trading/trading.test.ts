import { pickCompanies, shortName } from './companies';
import type { AnalysisEvent, Mark, OrderReply } from '@/lib/api/trading';
import { describe, expect, it } from 'vitest';
import {
  applyReply,
  emptyAccount,
  heldQuantity,
  positionKey,
  settleExpired,
  summarise,
  winRate,
} from './account';
import { newRun, reduceRun } from './analysis';
import { niceTicks } from './line-chart';
import { nearest, PRESETS } from './strategies';
import { verdict } from './verdict';
import { tabOf } from './trading-view';

const reply = (over: Partial<OrderReply>): OrderReply => ({
  status: 'filled',
  reason: null,
  symbol: 'AAPL US',
  name: 'Apple',
  currency: 'USD',
  price: 100,
  price_is_live: true,
  price_date: '2026-12-31',
  fill_price: 100,
  units: 10,
  gross: 1000,
  fees: [],
  fee_total: 1,
  slippage_cost: 0,
  cash_change: -1001,
  ...over,
});
const buy = { symbol: 'AAPL US', side: 'buy', quantity: 10, order_type: 'market' } as const;
const sell = { ...buy, side: 'sell' } as const;
const mark = (price: number | null, expired = false): Mark => ({
  price,
  previous: null,
  currency: 'USD',
  expired,
});

describe('practice account', () => {
  it('keeps cash, cost and quantity in step through buys and a part sale', () => {
    let a = applyReply(emptyAccount(), buy, reply({}), '1', 't');
    a = applyReply(a, buy, reply({ cash_change: -1201 }), '2', 't');
    expect(a.cash.USD).toBe(100_000 - 2202);
    expect(a.positions[0]).toMatchObject({ quantity: 20, cost: 2202, multiplier: 1 });
    a = applyReply(a, { ...sell, quantity: 5 }, reply({ units: 5, cash_change: 700 }), '3', 't');
    expect(a.positions[0]).toMatchObject({ quantity: 15, cost: 1651.5 });
    expect(a.orders[0]!.realised).toBeCloseTo(149.5);
    // Money is conserved: cash + remaining cost = opening + realised.
    expect(a.cash.USD! + a.positions[0]!.cost).toBeCloseTo(100_000 + 149.5);
  });

  it('removes a position sold in full and counts the win', () => {
    let a = applyReply(emptyAccount(), buy, reply({}), '1', 't');
    a = applyReply(a, sell, reply({ cash_change: 1500 }), '2', 't');
    expect(a.positions).toEqual([]);
    expect(winRate(a)).toEqual({ wins: 1, closed: 1 });
  });

  it('leaves money alone for waiting and rejected orders, and fills a waiting one in place', () => {
    let a = applyReply(emptyAccount(), buy, reply({ status: 'waiting' }), '1', 't');
    expect(a.cash.USD).toBe(100_000);
    expect(a.orders).toHaveLength(1);
    a = applyReply(a, buy, reply({}), '1', 't2');
    expect(a.orders).toHaveLength(1);
    expect(a.orders[0]!.status).toBe('filled');
    expect(heldQuantity(a, 'AAPL US')).toBe(10);
  });

  it('settles expired options once and values unpriced holdings at cost', () => {
    const option = { kind: 'call', strike: 100, expiry: '2026-12-18' } as const;
    const key = positionKey('AAPL US', option);
    let a = applyReply(
      emptyAccount(),
      { ...buy, quantity: 2, option },
      reply({ units: 200, cash_change: -500 }),
      '1',
      't',
    );
    expect(a.positions[0]!.multiplier).toBe(100);
    expect(summarise(a, { [key]: mark(null) }, 'USD')).toMatchObject({
      total: 100_000,
      unpriced: 1,
    });
    a = settleExpired(a, { [key]: mark(4, true) }, 't');
    expect(a.cash.USD).toBe(100_000 - 500 + 800);
    expect(a.orders[0]).toMatchObject({ status: 'expired', realised: 300 });
    expect(settleExpired(a, { [key]: mark(4, true) }, 't')).toBe(a);
  });
});

describe('analysis progress', () => {
  const go = (events: AnalysisEvent[]) => events.reduce(reduceRun, newRun());
  it('tracks sources and desks', () => {
    const src = { tool: 'get_country', label: 'IND' };
    const run = go([
      { event: 'source', data: { ...src, status: 'reading' } },
      { event: 'source', data: { ...src, status: 'read' } },
      { event: 'desk', data: { desk: 'world', title: 'World', status: 'thinking' } },
      { event: 'stage', data: { stage: 'lead' } },
    ]);
    expect(run.sources).toEqual([{ label: 'Economic data: IND', status: 'read' }]);
    expect(run.desks.world).toBe('working');
    expect(run.lead).toBe('working');
  });
  it('reports a stream that ends without an answer', () => {
    expect(go([{ event: 'done', data: {} }]).error).toMatch(/stopped early/);
  });
});

describe('page helpers', () => {
  it('opens the right section from a link', () => {
    const at = (q: string) => tabOf(new URLSearchParams(q));
    expect(at('')).toBe('ideas');
    expect(at('symbol=AAPL US')).toBe('stock');
    expect(at('country=IND')).toBe('industries');
    expect(at('tab=options&symbol=AAPL US')).toBe('options');
    expect(at('tab=nope')).toBe('ideas');
  });
  it('states a losing backtest plainly', () => {
    const s = { cagr: 0.144, volatility: 0, sharpe: 0, max_drawdown: 0, total_return: 0 };
    expect(verdict(s, { ...s, cagr: 0.183 }, -1.33)).toMatch(/3\.9 points a year less .* chance/);
  });
  it('picks round axis values', () => {
    expect(niceTicks(0.6, 18)).toEqual([5, 10, 15]);
    expect(niceTicks(-120, 260)).toEqual([-100, 0, 100, 200]);
  });
  it('builds presets around the nearest strike', () => {
    expect(nearest([{ strike: 90 }, { strike: 100 }, { strike: 110 }], 103)).toBe(1);
    const condor = PRESETS.find((p) => p.name === 'Iron condor')!.legs((n) => 100 + n * 5);
    expect(condor.map((l) => l.strike)).toEqual([80, 90, 110, 120]);
  });
});

describe('companies in an industry', () => {
  const co = (symbol: string, name: string, traded: number, indices: string[] = []) => ({
    symbol,
    name,
    score: 50,
    return_1y: 0,
    traded,
    indices,
  });
  const row = {
    key: 'technology',
    label: 'Technology',
    drivers: '',
    count: 3,
    median_score: 50,
    median_return_1y: 0,
    share_rising: 0,
    companies: [
      co('CYIENT IN', 'Cyient Limited', 1),
      co('INFY IN', 'Infosys Limited', 9, ['SENSEX']),
    ],
    global: [{ symbol: 'ACN US', name: 'Accenture' }],
  };
  const pick = (text: string, members: 'all' | 'SENSEX' = 'all') =>
    pickCompanies([row], { text, members, order: 'size' });

  it('puts the most traded first and keeps the rest', () => {
    expect(pick('')[0]!.companies.map((c) => c.symbol)).toEqual(['INFY IN', 'CYIENT IN']);
    const hot = {
      ...row,
      companies: [co('CUPID IN', 'Cupid', 99), co('ITC IN', 'ITC', 1, ['NIFTY50'])],
    };
    const got = pickCompanies([hot], { text: '', members: 'all', order: 'size' });
    expect(got[0]!.companies[0]!.symbol).toBe('ITC IN');
  });
  it('filters by index, and finds foreign names too', () => {
    expect(pick('', 'SENSEX')[0]!.companies).toHaveLength(1);
    expect(pick('', 'SENSEX')[0]!.global).toEqual([]);
    expect(pick('accen')[0]!.global).toHaveLength(1);
    expect(pick('zzz')).toEqual([]);
  });
  it('shortens names', () => {
    expect(shortName('Infosys Limited')).toBe('Infosys');
  });
});
