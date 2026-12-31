import type { Stats } from '@/lib/api/trading';

/** One sentence that states the test result without flattering it. */
export function verdict(s: Stats, b: Stats, t: number): string {
  const gap = Math.abs(s.cagr - b.cagr) * 100;
  const side = s.cagr >= b.cagr ? 'more' : 'less';
  const sure =
    Math.abs(t) >= 2
      ? 'The gap is larger than chance usually explains.'
      : 'The gap is small enough to be chance.';
  return `The rules made ${gap.toFixed(1)} points a year ${side} than simply owning every member equally. ${sure}`;
}
