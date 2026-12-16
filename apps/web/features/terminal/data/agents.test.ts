import { describe, expect, it } from 'vitest';
import { buildQuestion, isDue, PRESET_AGENTS, type Agent } from './agents';

const preset = (id: string) => PRESET_AGENTS.find((a) => a.id === id)!;
const at = (y: number, mo: number, d: number, h: number, mi = 0) => new Date(y, mo - 1, d, h, mi);

describe('agent questions', () => {
  it('asks about the context it is given', () => {
    const ctx = { watchlist: ['TCS IN', 'AAPL US'], holdings: [] };
    expect(buildQuestion(preset('watchlist'), ctx)).toContain('TCS IN, AAPL US');
    expect(buildQuestion(preset('portfolio'), ctx)).toBeNull();
    expect(buildQuestion(preset('morning'), ctx)).toMatch(/morning note/);
  });

  it('keeps long symbol lists inside the question limit', () => {
    const many = Array.from({ length: 40 }, (_, i) => `SYM${i} IN`);
    const q = buildQuestion(preset('watchlist'), { watchlist: many, holdings: [] })!;
    expect(q).toContain('and 25 more');
    expect(q.length).toBeLessThan(1000);
  });

  it('uses a custom prompt as written, if long enough', () => {
    const custom: Agent = { ...preset('macro'), kind: 'custom', prompt: '  Why did gold move?  ' };
    expect(buildQuestion(custom, { watchlist: [], holdings: [] })).toBe('Why did gold move?');
    expect(buildQuestion({ ...custom, prompt: ' ' }, { watchlist: [], holdings: [] })).toBeNull();
  });
});

describe('agent schedules', () => {
  const daily: Agent = { ...preset('morning'), time: '08:30', enabled: true, lastRunAt: null };

  it('runs a daily agent once after its time', () => {
    expect(isDue(daily, at(2026, 12, 16, 8, 0))).toBe(false);
    expect(isDue(daily, at(2026, 12, 16, 9, 0))).toBe(true);
    const ran = { ...daily, lastRunAt: at(2026, 12, 16, 8, 45).toISOString() };
    expect(isDue(ran, at(2026, 12, 16, 22, 0))).toBe(false);
    expect(isDue(ran, at(2026, 12, 17, 8, 31))).toBe(true);
  });

  it('respects every-4-hours, manual and disabled agents', () => {
    const four: Agent = {
      ...daily,
      schedule: 'every4h',
      lastRunAt: at(2026, 12, 16, 8).toISOString(),
    };
    expect(isDue(four, at(2026, 12, 16, 11, 59))).toBe(false);
    expect(isDue(four, at(2026, 12, 16, 12, 0))).toBe(true);
    expect(isDue({ ...daily, schedule: 'manual' }, at(2026, 12, 16, 9))).toBe(false);
    expect(isDue({ ...daily, enabled: false }, at(2026, 12, 16, 9))).toBe(false);
  });
});
