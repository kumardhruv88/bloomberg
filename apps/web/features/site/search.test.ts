import { describe, expect, it } from 'vitest';
import { matchScore } from './search';

describe('matchScore', () => {
  it('ranks exact over prefix over contains', () => {
    expect(matchScore('ind', 'IND')).toBe(3);
    expect(matchScore('ind', 'India')).toBe(2);
    expect(matchScore('dia', 'India')).toBe(1);
    expect(matchScore('xyz', 'India')).toBe(0);
  });
  it('matches the start of any word', () => {
    expect(matchScore('loans', 'Rates & loans')).toBe(2);
    expect(matchScore('kong', 'Hong Kong SAR, China')).toBe(2);
  });
  it('takes the best haystack and ignores blanks', () => {
    expect(matchScore('in', null, undefined, 'IN')).toBe(3);
    expect(matchScore('', 'India')).toBe(0);
  });
});
