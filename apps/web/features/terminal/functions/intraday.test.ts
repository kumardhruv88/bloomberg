import { describe, expect, it } from 'vitest';
import { latestSession, localDate, zoneOffset } from './intraday';

const bar = (iso: string) => ({ t: Date.parse(iso) / 1000, o: 1, h: 1, low: 1, c: 1, v: null });

describe('intraday time helpers', () => {
  it('finds the market offset, daylight saving included', () => {
    expect(zoneOffset(Date.parse('2026-12-16T15:00:00Z') / 1000, 'America/New_York')).toBe(
      -5 * 3600,
    );
    expect(zoneOffset(Date.parse('2026-07-01T15:00:00Z') / 1000, 'America/New_York')).toBe(
      -4 * 3600,
    );
    expect(zoneOffset(Date.parse('2026-07-01T15:00:00Z') / 1000, 'UTC')).toBe(0);
  });

  it('dates bars by the local calendar', () => {
    // 02:00 UTC on the 16th is still the 15th in New York.
    expect(localDate(Date.parse('2026-12-16T02:00:00Z') / 1000, 'America/New_York')).toBe(
      '2026-12-15',
    );
  });

  it('keeps only the latest local session, or the last 24 hours for round-the-clock markets', () => {
    const us = [
      bar('2026-12-15T20:55:00Z'),
      bar('2026-12-16T14:30:00Z'),
      bar('2026-12-16T20:55:00Z'),
    ];
    expect(latestSession(us, 'America/New_York')).toHaveLength(2);
    const crypto = [
      bar('2026-12-15T10:00:00Z'),
      bar('2026-12-15T12:00:00Z'),
      bar('2026-12-16T11:00:00Z'),
    ];
    expect(latestSession(crypto, 'UTC')).toHaveLength(2);
    expect(latestSession([], 'UTC')).toEqual([]);
  });
});
