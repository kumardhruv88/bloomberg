import { describe, expect, it } from 'vitest';
import { addDays, mondayOf } from './macro';

describe('calendar weeks', () => {
  it('finds the Monday of any day', () => {
    expect(mondayOf('2026-12-16')).toBe('2026-12-14'); // Wednesday
    expect(mondayOf('2026-12-14')).toBe('2026-12-14');
    expect(mondayOf('2026-12-20')).toBe('2026-12-14'); // Sunday
    expect(mondayOf('2027-01-01')).toBe('2026-12-28');
  });

  it('adds days across months', () => {
    expect(addDays('2026-12-28', 6)).toBe('2027-01-03');
    expect(addDays('2026-12-14', -7)).toBe('2026-12-07');
  });
});
