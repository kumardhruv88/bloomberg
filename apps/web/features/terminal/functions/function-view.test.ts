import { FUNCTIONS } from '@kuber/core';
import { describe, expect, it } from 'vitest';
import { AVAILABLE_FUNCTIONS } from './available';
import { VIEWS } from './function-view';

describe('function registry', () => {
  it('lists exactly the functions that have a view', () => {
    expect([...AVAILABLE_FUNCTIONS].sort()).toEqual(Object.keys(VIEWS).sort());
  });

  it('only routes mnemonics that the catalog defines', () => {
    const known = new Set(FUNCTIONS.map((f) => f.mnemonic));
    expect(Object.keys(VIEWS).filter((m) => !known.has(m))).toEqual([]);
  });
});
