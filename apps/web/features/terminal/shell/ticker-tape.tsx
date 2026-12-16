'use client';

import { direction, formatNumber, formatPercent } from '@kuber/core';
import { useMonitor } from '../data/hooks';
import { useDataMode } from '../data/mode';
import { commandRef, numberSystemFor, priceDecimalsFor, type MonitorRow } from '../data/source';
import { useTerminal } from '../store';

/** Ticker-tape order: global indices, rates, FX, crypto. */
const TAPE = [
  'SPX',
  'NDX',
  'INDU',
  'NIFTY',
  'BANKNIFTY',
  'SENSEX',
  'UKX',
  'DAX',
  'NKY',
  'HSI',
  'US10Y',
  'US2Y',
  'EURUSD',
  'USDINR',
  'USDJPY',
  'GBPUSD',
  'BTCUSD',
  'ETHUSD',
  'SOLUSD',
] as const;

const DIR = { up: 'text-up', down: 'text-down', flat: 'text-flat' } as const;

function TapeRow({ rows, hidden }: { rows: MonitorRow[]; hidden?: boolean }) {
  const run = useTerminal((s) => s.run);
  const focused = useTerminal((s) => s.workspace.focused);
  return (
    <div className="flex shrink-0 items-center gap-6 pr-6" aria-hidden={hidden}>
      {rows.map(({ info, last, changePct }) => {
        const dir = direction(changePct ?? 0);
        return (
          <button
            key={info.id}
            tabIndex={hidden ? -1 : 0}
            onClick={() => run(focused, `${commandRef(info)} GP`)}
            className="flex items-center gap-2 whitespace-nowrap hover:underline"
          >
            <span className="font-semibold text-text">{info.ticker}</span>
            <span className="tabular text-text">
              {formatNumber(last!, {
                decimals: priceDecimalsFor(info, last!),
                system: numberSystemFor(info),
              })}
            </span>
            {changePct !== null && (
              <span className={`tabular ${DIR[dir]}`}>
                {dir === 'up' ? '▲' : dir === 'down' ? '▼' : '■'} {formatPercent(changePct)}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

export function TickerTape() {
  const mode = useDataMode((s) => s.mode);
  const monitor = useMonitor(TAPE);
  // The tape only carries instruments with prices; missing ones simply don't scroll by.
  const rows = (monitor.data?.rows ?? []).filter((r) => r.last !== null);
  return (
    <div
      className="group relative flex h-6 shrink-0 overflow-hidden border-b border-line-strong bg-surface font-mono text-[0.6875rem]"
      aria-label={`Market ticker (${mode === 'live' ? 'end-of-day' : 'sample'} data)`}
    >
      {rows.length > 0 && (
        <div className="flex animate-[tape_60s_linear_infinite] group-hover:[animation-play-state:paused] motion-reduce:animate-none">
          <TapeRow rows={rows} />
          <TapeRow rows={rows} hidden />
        </div>
      )}
    </div>
  );
}
