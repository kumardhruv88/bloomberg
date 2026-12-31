import type { Leg } from '@/lib/api/trading';

/** Ready-made positions, as steps away from the strike nearest the price. */
export const PRESETS: { name: string; use: string; legs: (at: (n: number) => number) => Leg[] }[] =
  [
    {
      name: 'Buy a call',
      use: 'Gains if the price rises well above the strike. The most you can lose is what you pay.',
      legs: (k) => [{ kind: 'call', side: 'buy', strike: k(0), contracts: 1 }],
    },
    {
      name: 'Buy a put',
      use: 'Gains if the price falls well below the strike. The most you can lose is what you pay.',
      legs: (k) => [{ kind: 'put', side: 'buy', strike: k(0), contracts: 1 }],
    },
    {
      name: 'Covered call',
      use: 'You own the shares and are paid to cap their gain. You keep the risk of a fall.',
      legs: (k) => [
        { kind: 'stock', side: 'buy', strike: 0, contracts: 1 },
        { kind: 'call', side: 'sell', strike: k(2), contracts: 1 },
      ],
    },
    {
      name: 'Protective put',
      use: 'You own the shares and pay for a floor under them, like insurance.',
      legs: (k) => [
        { kind: 'stock', side: 'buy', strike: 0, contracts: 1 },
        { kind: 'put', side: 'buy', strike: k(-2), contracts: 1 },
      ],
    },
    {
      name: 'Bull call spread',
      use: 'A cheaper bet on a rise: selling a higher call pays part of the cost and caps the gain.',
      legs: (k) => [
        { kind: 'call', side: 'buy', strike: k(0), contracts: 1 },
        { kind: 'call', side: 'sell', strike: k(3), contracts: 1 },
      ],
    },
    {
      name: 'Straddle',
      use: 'Gains on a big move either way, and loses if the price stays put.',
      legs: (k) => [
        { kind: 'call', side: 'buy', strike: k(0), contracts: 1 },
        { kind: 'put', side: 'buy', strike: k(0), contracts: 1 },
      ],
    },
    {
      name: 'Iron condor',
      use: 'You are paid if the price stays in a range. A large move costs more than you were paid.',
      legs: (k) => [
        { kind: 'put', side: 'buy', strike: k(-4), contracts: 1 },
        { kind: 'put', side: 'sell', strike: k(-2), contracts: 1 },
        { kind: 'call', side: 'sell', strike: k(2), contracts: 1 },
        { kind: 'call', side: 'buy', strike: k(4), contracts: 1 },
      ],
    },
  ];

/** Index of the strike closest to the price. */
export function nearest(rows: { strike: number }[], spot: number): number {
  let best = 0;
  rows.forEach((r, i) => {
    if (Math.abs(r.strike - spot) < Math.abs(rows[best]!.strike - spot)) best = i;
  });
  return best;
}
