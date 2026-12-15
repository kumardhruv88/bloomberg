import { describe, expect, it } from 'vitest';
import { FUNCTIONS, getFunction } from './functions';

describe('function registry', () => {
  it('has unique, upper-case mnemonics of 1–6 chars', () => {
    const seen = new Set<string>();
    for (const f of FUNCTIONS) {
      expect(f.mnemonic).toMatch(/^[A-Z]{1,6}$/);
      expect(seen.has(f.mnemonic)).toBe(false);
      seen.add(f.mnemonic);
    }
  });

  it('contains every MVP (P0) function from the catalog', () => {
    const p0 = FUNCTIONS.filter((f) => f.phase === 'P0')
      .map((f) => f.mnemonic)
      .sort();
    expect(p0).toEqual(
      [
        'ASK',
        'CF',
        'CN',
        'DES',
        'ECO',
        'FA',
        'GP',
        'HELP',
        'HP',
        'MOST',
        'N',
        'Q',
        'SET',
        'TOP',
        'W',
        'WEI',
      ].sort(),
    );
  });

  it('looks up case-insensitively', () => {
    expect(getFunction('fa')?.name).toBe('Financial Analysis');
    expect(getFunction('nope')).toBeUndefined();
  });
});
