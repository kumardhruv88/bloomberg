'use client';

import { direction, formatNumber, formatPercent } from '@kuber/core';
import { TAPE, UNIVERSE, changePct, priceDecimals, toRef } from '../data/sample';
import { useTerminal } from '../store';

const ITEMS = TAPE.map((t) => UNIVERSE.find((s) => s.ticker === t)).filter(
  (s): s is NonNullable<typeof s> => s !== undefined,
);

const DIR = { up: 'text-up', down: 'text-down', flat: 'text-flat' } as const;

function TapeRow({ hidden }: { hidden?: boolean }) {
  const run = useTerminal((s) => s.run);
  const focused = useTerminal((s) => s.workspace.focused);
  return (
    <div className="flex shrink-0 items-center gap-6 pr-6" aria-hidden={hidden}>
      {ITEMS.map((s) => {
        const pct = changePct(s);
        const dir = direction(pct);
        const ref = toRef(s);
        return (
          <button
            key={s.ticker}
            tabIndex={hidden ? -1 : 0}
            onClick={() => run(focused, `${s.ticker} ${ref.assetClass ?? ''} GP`)}
            className="flex items-center gap-2 whitespace-nowrap hover:underline"
          >
            <span className="font-semibold text-text">{s.ticker}</span>
            <span className="tabular text-text">
              {formatNumber(s.price, { decimals: priceDecimals(s) })}
            </span>
            <span className={`tabular ${DIR[dir]}`}>
              {dir === 'up' ? '▲' : dir === 'down' ? '▼' : '■'} {formatPercent(pct)}
            </span>
          </button>
        );
      })}
    </div>
  );
}

export function TickerTape() {
  return (
    <div
      className="group relative flex h-6 shrink-0 overflow-hidden border-b border-line-strong bg-surface font-mono text-[11px]"
      aria-label="Market ticker (sample data)"
    >
      <div className="flex animate-[tape_60s_linear_infinite] group-hover:[animation-play-state:paused] motion-reduce:animate-none">
        <TapeRow />
        <TapeRow hidden />
      </div>
    </div>
  );
}
