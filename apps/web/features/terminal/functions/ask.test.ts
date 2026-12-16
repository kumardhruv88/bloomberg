import { describe, expect, it } from 'vitest';
import { summaryQuestion } from './ask';

describe('summaryQuestion', () => {
  it('asks about the security the previous view showed', () => {
    expect(summaryQuestion({ fn: 'FA', args: {}, security: { ticker: 'TCS', market: 'IN' } })).toBe(
      "Summarise TCS IN's financial statements: revenue, profit and cash-flow trends.",
    );
  });

  it('uses view arguments such as the country', () => {
    expect(summaryQuestion({ fn: 'ECST', args: { country: 'vnm' } })).toContain('economy of VNM');
  });

  it('falls back to the function name', () => {
    expect(summaryQuestion({ fn: 'CORR', args: {} })).toBe('Summarise Correlation Matrix.');
  });
});
