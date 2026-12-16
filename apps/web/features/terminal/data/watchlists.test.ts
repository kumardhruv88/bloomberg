import { describe, expect, it } from 'vitest';
import {
  addSymbols,
  findList,
  MAX_SYMBOLS,
  moveSymbol,
  normaliseSymbol,
  parseSymbolList,
  removeSymbol,
  uniqueId,
  type Watchlist,
} from './watchlists';

const list: Watchlist = { id: 'core', name: 'Core', symbols: ['AAPL US', 'TCS IN'] };

describe('watchlist helpers', () => {
  it('normalises symbols from the command line', () => {
    expect(normaliseSymbol('tcs_in')).toBe('TCS IN');
    expect(normaliseSymbol('  brk.b   us ')).toBe('BRK.B US');
    expect(normaliseSymbol('btcusd')).toBe('BTCUSD');
    expect(normaliseSymbol('not a symbol')).toBeNull();
    expect(parseSymbolList('INFY_IN, ,EURUSD;bad bad bad')).toEqual(['INFY IN', 'EURUSD']);
  });

  it('adds without duplicates and caps the size', () => {
    expect(addSymbols(list, ['TCS IN', 'INFY IN']).symbols).toEqual([
      'AAPL US',
      'TCS IN',
      'INFY IN',
    ]);
    const many = Array.from({ length: 100 }, (_, i) => `S${i}`);
    expect(addSymbols(list, many).symbols).toHaveLength(MAX_SYMBOLS);
  });

  it('removes and reorders', () => {
    expect(removeSymbol(list, 'AAPL US').symbols).toEqual(['TCS IN']);
    expect(moveSymbol(list, 'TCS IN', -1).symbols).toEqual(['TCS IN', 'AAPL US']);
    expect(moveSymbol(list, 'AAPL US', -1)).toBe(list);
  });

  it('finds lists by id or name and makes unique ids', () => {
    expect(findList([list], 'core')).toBe(list);
    expect(findList([list], 'CORE')).toBe(list);
    expect(findList([list], 'other')).toBeUndefined();
    expect(uniqueId('My Banks!', ['my-banks'])).toBe('my-banks-2');
  });
});
