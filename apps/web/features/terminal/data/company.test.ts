import { describe, expect, it } from 'vitest';
import {
  addDays,
  consensusTone,
  fiscalLabel,
  formatAsOf,
  groupBy,
  hourLabel,
  isCompanyCovered,
  matchesQuery,
  median,
  moveCursor,
  sortRows,
  timeAgo,
  weekStart,
} from './company';

describe('isCompanyCovered', () => {
  it('covers US stocks and ETFs only', () => {
    expect(isCompanyCovered({ market: 'US', assetClass: 'EQUITY' })).toBe(true);
    expect(isCompanyCovered({ market: 'US', assetClass: 'ETF' })).toBe(true);
    expect(isCompanyCovered({ market: 'IN', assetClass: 'EQUITY' })).toBe(false);
    expect(isCompanyCovered({ assetClass: 'INDEX' })).toBe(false);
  });
});

describe('timeAgo', () => {
  const now = new Date('2026-12-16T12:00:00Z');
  it('formats recent ages compactly', () => {
    expect(timeAgo('2026-12-16T11:59:30Z', now)).toBe('now');
    expect(timeAgo('2026-12-16T11:15:00Z', now)).toBe('45m');
    expect(timeAgo('2026-12-16T02:00:00Z', now)).toBe('10h');
    expect(timeAgo('2026-12-13T12:00:00Z', now)).toBe('3d');
  });
  it('falls back to a date for older items', () => {
    expect(timeAgo('2026-11-02T12:00:00Z', now)).toBe('Nov 2');
    expect(timeAgo('2025-11-02T12:00:00Z', now)).toBe('Nov 2 2025');
    expect(timeAgo('garbage', now)).toBe('—');
  });
});

describe('sortRows', () => {
  const rows = [{ v: 2 }, { v: null }, { v: 5 }, { v: 1 }];
  it('sorts numbers with nulls last in both directions', () => {
    expect(sortRows(rows, (r) => r.v, false).map((r) => r.v)).toEqual([1, 2, 5, null]);
    expect(sortRows(rows, (r) => r.v, true).map((r) => r.v)).toEqual([5, 2, 1, null]);
  });
  it('sorts strings and does not mutate the input', () => {
    const s = [{ v: 'b' }, { v: 'a' }];
    expect(sortRows(s, (r) => r.v, false).map((r) => r.v)).toEqual(['a', 'b']);
    expect(s[0]!.v).toBe('b');
  });
});

describe('median', () => {
  it('ignores nulls and handles even counts', () => {
    expect(median([3, null, 1, 2])).toBe(2);
    expect(median([1, 2, 3, 4])).toBe(2.5);
    expect(median([null, undefined])).toBeNull();
  });
});

describe('dates', () => {
  it('finds the Monday of a week and adds days', () => {
    expect(weekStart('2026-12-16')).toBe('2026-12-14'); // Wednesday → Monday
    expect(weekStart('2026-12-20')).toBe('2026-12-14'); // Sunday → previous Monday
    expect(weekStart('2026-12-14')).toBe('2026-12-14');
    expect(addDays('2026-12-28', 7)).toBe('2027-01-04');
  });
});

describe('labels', () => {
  it('labels report timing and fiscal quarters', () => {
    expect(hourLabel('bmo')).toBe('Pre-mkt');
    expect(hourLabel('amc')).toBe('Post-mkt');
    expect(hourLabel(null)).toBe('—');
    expect(fiscalLabel(2027, 1, '2026-12-31')).toBe('Q1 FY27');
    expect(fiscalLabel(null, null, '2026-12-31')).toBe('2026-12-31');
  });
  it('maps consensus scores to tones', () => {
    expect(consensusTone(1.7)).toBe('up');
    expect(consensusTone(3)).toBe('flat');
    expect(consensusTone(4)).toBe('down');
    expect(consensusTone(null)).toBe('flat');
  });
});

describe('groupBy', () => {
  it('keeps first-seen order', () => {
    expect(groupBy(['b1', 'a1', 'b2'], (s) => s[0]!)).toEqual([
      ['b', ['b1', 'b2']],
      ['a', ['a1']],
    ]);
  });
});

describe('matchesQuery', () => {
  const a = { title: 'Fed holds rates', description: null, source: 'Wire', keywords: ['FOMC'] };
  it('requires every word, case-insensitively', () => {
    expect(matchesQuery(a, '')).toBe(true);
    expect(matchesQuery(a, 'fed fomc')).toBe(true);
    expect(matchesQuery(a, 'fed ecb')).toBe(false);
  });
});

describe('moveCursor', () => {
  it('clamps and enters the list from either end', () => {
    expect(moveCursor(-1, 1, 5)).toBe(0);
    expect(moveCursor(-1, -1, 5)).toBe(4);
    expect(moveCursor(4, 1, 5)).toBe(4);
    expect(moveCursor(2, -10, 5)).toBe(0);
    expect(moveCursor(0, 1, 0)).toBe(-1);
  });
});

describe('formatAsOf', () => {
  it('formats timestamps in UTC and passes dates through', () => {
    expect(formatAsOf('2026-12-16T09:05:41.123Z')).toBe('2026-12-16 09:05 UTC');
    expect(formatAsOf('2026-12-16')).toBe('2026-12-16');
    expect(formatAsOf(null)).toBeUndefined();
  });
});

describe('quarterLabel', () => {
  it('names the calendar quarter of a period end', async () => {
    const { quarterLabel } = await import('../functions/company-data');
    expect(quarterLabel('2023-12-31')).toBe('4Q23');
    expect(quarterLabel('2026-03-28')).toBe('1Q26');
    expect(quarterLabel('2025-06-30')).toBe('2Q25');
  });
});
