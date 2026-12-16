import { describe, expect, it } from 'vitest';
import { inSentence } from './states';

describe('inSentence', () => {
  it('lowercases an ordinary leading word', () => {
    expect(inSentence('Country market prices')).toBe('country market prices');
  });
  it('leaves acronyms and single letters alone', () => {
    expect(inSentence('IMF forecasts')).toBe('IMF forecasts');
    expect(inSentence('X')).toBe('X');
  });
});
