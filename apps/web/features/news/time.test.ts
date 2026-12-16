import { describe, expect, it } from 'vitest';
import { fullTime, relativeTime } from './time';

const NOW = Date.parse('2026-12-16T12:00:00Z');

describe('relativeTime', () => {
  it('reads just now under a minute and for future times', () => {
    expect(relativeTime('2026-12-16T11:59:30Z', NOW)).toBe('just now');
    expect(relativeTime('2026-12-16T12:05:00Z', NOW)).toBe('just now');
  });
  it('minutes, hours, days', () => {
    expect(relativeTime('2026-12-16T11:48:00Z', NOW)).toBe('12m ago');
    expect(relativeTime('2026-12-16T10:00:00Z', NOW)).toBe('2h ago');
    expect(relativeTime('2026-12-13T12:00:00Z', NOW)).toBe('3d ago');
  });
  it('falls back to a date after a week', () => {
    expect(relativeTime('2026-12-04T09:00:00Z', NOW)).toBe('4 Dec');
    expect(relativeTime('2025-11-30T09:00:00Z', NOW)).toBe('30 Nov 2025');
  });
  it('handles garbage', () => {
    expect(relativeTime('not a date', NOW)).toBe('');
  });
});

describe('fullTime', () => {
  it('formats in UTC', () => {
    expect(fullTime('2026-12-16T04:05:00Z')).toBe('16 Dec 2026, 04:05 UTC');
  });
});
