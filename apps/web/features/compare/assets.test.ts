import { describe, expect, it } from 'vitest';
import {
  addSymbol,
  displaySymbol,
  insights,
  normaliseSymbol,
  parseSymbols,
  PRESETS,
} from './assets';
import type { SeriesStats } from './market-math';

const st = (change: number, vol: number | null, maxDrawdown = 0): SeriesStats => ({
  first: 100,
  last: 100 * (1 + change),
  change,
  vol,
  maxDrawdown,
  ratio: vol ? change / vol : null,
});

describe('symbols', () => {
  it('normalises and rejects junk', () => {
    expect(normaliseSymbol(' aapl  us ')).toBe('AAPL US');
    expect(normaliseSymbol('btcusd')).toBe('BTCUSD');
    expect(normaliseSymbol('AAPL USA')).toBeNull();
    expect(normaliseSymbol('a b c')).toBeNull();
    expect(normaliseSymbol('<script>')).toBeNull();
    expect(normaliseSymbol('')).toBeNull();
  });

  it('parses the link: unique, valid, at most four', () => {
    expect(parseSymbols('spy us,SPY US,bad symbol here,INDA US,NIFTY,BTCUSD,ETHUSD')).toEqual([
      'SPY US',
      'INDA US',
      'NIFTY',
      'BTCUSD',
    ]);
    expect(parseSymbols(null)).toEqual([]);
  });

  it('adds without repeats or overflow', () => {
    expect(addSymbol(['SPY US'], 'spy us')).toEqual(['SPY US']);
    expect(addSymbol(['A', 'B', 'C', 'D'], 'E')).toHaveLength(4);
    expect(addSymbol([], 'QQQ US')).toEqual(['QQQ US']);
  });

  it('formats display symbols', () => {
    expect(displaySymbol('TCS', 'IN')).toBe('TCS IN');
    expect(displaySymbol('NIFTY', null)).toBe('NIFTY');
  });

  it('keeps presets within the limit', () => {
    for (const list of Object.values(PRESETS))
      for (const p of list) expect(parseSymbols(p.symbols.join(','))).toEqual([...p.symbols]);
  });
});

describe('insights', () => {
  it('names the leader, the laggard, the steadiest and the deepest fall', () => {
    const lines = insights(
      [
        { name: 'India', stats: st(0.12, 0.15, -0.08) },
        { name: 'China', stats: st(-0.05, 0.28, -0.22) },
        { name: 'US', stats: st(0.2, 0.18, -0.04) },
      ],
      'a year',
    );
    expect(lines[0]).toBe('Over a year, US did best (+20.0%) and China did worst (−5.0%).');
    expect(lines[1]).toContain('India was the steadiest');
    expect(lines[1]).toContain('China swung the most');
    expect(lines[2]).toContain("China's, 22.0%");
  });

  it('says nothing with fewer than two series', () => {
    expect(
      insights(
        [
          { name: 'A', stats: st(0.1, 0.1) },
          { name: 'B', stats: null },
        ],
        'x',
      ),
    ).toEqual([]);
  });

  it('skips the drawdown line when falls were shallow', () => {
    const lines = insights(
      [
        { name: 'A', stats: st(0.01, null, -0.01) },
        { name: 'B', stats: st(0.02, null, -0.02) },
      ],
      'a month',
    );
    expect(lines).toHaveLength(1);
  });
});
