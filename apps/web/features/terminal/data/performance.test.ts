import { describe, expect, it } from 'vitest';
import { drawdowns, monthlyReturns, monthStats, periodReturns, regressWeekly } from './performance';

const bar = (time: string, close: number) => ({ time, close });

describe('monthlyReturns', () => {
  const rows = monthlyReturns([
    bar('2024-11-29', 100),
    bar('2024-12-30', 105),
    bar('2024-12-31', 110),
    bar('2025-01-31', 99),
  ]);

  it('measures from the last close of the month before', () => {
    expect(rows.map((r) => r.year)).toEqual([2025, 2024]);
    expect(rows[1]!.months[10]).toBeNull(); // nothing before November
    expect(rows[1]!.months[11]).toBeCloseTo(0.1);
    expect(rows[0]!.months[0]).toBeCloseTo(-0.1);
    expect(rows[0]!).toMatchObject({ partial: true });
  });

  it('averages each month and can leave out the one in progress', () => {
    expect(monthStats(rows)[0]).toMatchObject({ up: 0, count: 1 });
    expect(monthStats(rows, '2025-01')[0]).toEqual({ average: null, up: null, count: 0 });
  });
});

describe('periodReturns', () => {
  const get = (bars: { time: string; close: number }[]) =>
    Object.fromEntries(periodReturns(bars).map((p) => [p.key, p]));

  it('uses the last close on or before the start, and yearly rates past one year', () => {
    const r = get([
      bar('2022-03-30', 50),
      bar('2024-12-31', 80),
      bar('2025-02-28', 90),
      bar('2025-03-31', 100),
    ]);
    expect(r['1M']).toMatchObject({ from: '2025-02-28', yearly: null }); // 31 March less a month
    expect(r.YTD!.total).toBeCloseTo(0.25);
    expect(r['3Y']!.yearly).toBeCloseTo(2 ** (1 / 3) - 1);
    expect(r['5Y']!.total).toBeNull();
  });

  it('has nothing to say without prices', () => {
    expect(periodReturns([]).every((p) => p.total === null)).toBe(true);
  });
});

it('drawdowns measure from the highest close so far', () => {
  const d = drawdowns([bar('a', 100), bar('b', 80), bar('c', 120), bar('d', 90)]);
  expect(d.map((x) => x.value)).toEqual([0, -0.19999999999999996, 0, -0.25]);
});

describe('regressWeekly', () => {
  const days = Array.from({ length: 200 }, (_, i) =>
    new Date(Date.UTC(2025, 0, 1 + i)).toISOString().slice(0, 10),
  );
  const bench = [100];
  const asset = [100];
  // Weekly moves of the asset are exactly twice the benchmark's.
  for (let i = 1; i < days.length; i++) {
    const monday = new Date(`${days[i]}T00:00:00Z`).getUTCDay() === 1;
    const move = monday ? Math.sin(i) * 0.02 : 0;
    bench.push(bench[i - 1]! * (1 + move));
    asset.push(asset[i - 1]! * (1 + 2 * move));
  }

  it('recovers a known beta', () => {
    const r = regressWeekly({ dates: days, closes: asset }, { dates: days, closes: bench })!;
    expect(r.beta).toBeCloseTo(2);
    expect(r.alpha).toBeCloseTo(0);
    expect(r.r2).toBeCloseTo(1);
  });

  it('needs enough shared weeks', () => {
    const short = { dates: days.slice(0, 60), closes: bench.slice(0, 60) };
    expect(regressWeekly(short, short)).toBeNull();
  });
});
