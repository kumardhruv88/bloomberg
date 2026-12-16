'use client';

import { formatCompact, formatNumber, type Market, type PanelState } from '@kuber/core';
import type { MoverSort } from '@/lib/api/client';
import { useState } from 'react';
import { useMonitor, useMovers } from '../data/hooks';
import {
  commandRef,
  numberSystemFor,
  priceDecimalsFor,
  type MonitorResult,
  type MonitorRow,
} from '../data/source';
import {
  ChangeText,
  RangeBar,
  SectionLabel,
  Sparkline,
  useOpenElsewhere,
  ViewFooter,
  ViewLoading,
  ViewMessage,
  ViewShell,
} from './ui';

const NO_DATA = <span className="text-text-3">—</span>;

function MonitorTable({
  rows,
  onOpen,
  showRange = true,
}: {
  rows: MonitorRow[];
  onOpen: (row: MonitorRow) => void;
  showRange?: boolean;
}) {
  return (
    <table className="w-full text-[0.75rem]">
      <thead className="sticky top-0 z-10 bg-surface">
        <tr className="border-b border-line text-[0.625rem] uppercase tracking-[0.06em] text-text-2">
          <th scope="col" className="px-3 py-1.5 text-left font-semibold">
            Security
          </th>
          <th scope="col" className="hidden px-3 py-1.5 text-left font-semibold lg:table-cell">
            Name
          </th>
          <th scope="col" className="px-3 py-1.5 text-right font-semibold">
            Last
          </th>
          <th scope="col" className="px-3 py-1.5 text-right font-semibold">
            Chg
          </th>
          <th scope="col" className="px-3 py-1.5 text-right font-semibold">
            %Chg
          </th>
          <th scope="col" className="hidden px-3 py-1.5 text-center font-semibold md:table-cell">
            30D
          </th>
          {showRange && (
            <th scope="col" className="hidden px-3 py-1.5 text-center font-semibold xl:table-cell">
              52W
            </th>
          )}
        </tr>
      </thead>
      <tbody className="tabular font-mono">
        {rows.map((row, i) => {
          const { info, last } = row;
          const dec = priceDecimalsFor(info, last ?? undefined);
          return (
            <tr
              key={info.id}
              onClick={() => onOpen(row)}
              className={`h-6 cursor-pointer hover:bg-amber-50 ${i % 2 ? 'bg-surface-2' : ''}`}
            >
              <td className="px-3 font-semibold">{info.display}</td>
              <td className="hidden max-w-[11.25rem] truncate px-3 font-sans text-text-2 lg:table-cell">
                {info.name}
              </td>
              <td className="px-3 text-right">
                {last === null
                  ? NO_DATA
                  : formatNumber(last, { decimals: dec, system: numberSystemFor(info) })}
              </td>
              <td className="px-3 text-right">
                {row.change === null ? NO_DATA : <ChangeText value={row.change} decimals={dec} />}
              </td>
              <td className="px-3 text-right">
                {row.changePct === null ? NO_DATA : <ChangeText pct={row.changePct} />}
              </td>
              <td className="hidden px-3 text-center md:table-cell">
                {row.spark.length > 1 ? (
                  <Sparkline values={row.spark} width={64} height={16} />
                ) : (
                  NO_DATA
                )}
              </td>
              {showRange && (
                <td className="hidden px-3 text-center xl:table-cell">
                  {row.low52 !== null && row.high52 !== null && last !== null ? (
                    <RangeBar low={row.low52} high={row.high52} value={last} />
                  ) : (
                    NO_DATA
                  )}
                </td>
              )}
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

function monitorFooter(result: MonitorResult | undefined, extraNote?: string) {
  const missing = result?.rows.filter((r) => r.last === null).length ?? 0;
  const notes = [
    result?.note,
    extraNote,
    missing ? `${missing} without prices yet (keyed providers pending)` : undefined,
  ].filter(Boolean);
  return (
    <ViewFooter
      {...(result ? { source: result.source } : {})}
      asOf={result?.asOf}
      note={notes.join(' · ') || undefined}
    />
  );
}

/** Loading / error states shared by the monitor views. */
function monitorState(query: { isLoading: boolean; error: Error | null }) {
  if (query.isLoading) return <ViewLoading />;
  if (query.error)
    return <ViewMessage tone="error">Could not load monitor: {query.error.message}</ViewMessage>;
  return null;
}

const defaultFn = (row: MonitorRow) => (row.info.assetClass === 'EQUITY' ? 'DES' : 'GP');

// ── W: watchlist ──────────────────────────────────────────────────────────────

const DEFAULT_WATCHLIST = [
  'AAPL US',
  'MSFT US',
  'NVDA US',
  'JPM US',
  'GS US',
  'RELIANCE IN',
  'TCS IN',
  'HDFCBANK IN',
  'INFY IN',
  'BAJFINANCE IN',
  'BTCUSD',
  'EURUSD',
] as const;

export function WView({ panel }: { panel: PanelState }) {
  const open = useOpenElsewhere(panel.id);
  const monitor = useMonitor(DEFAULT_WATCHLIST);
  return (
    <ViewShell footer={monitorFooter(monitor.data)}>
      <div className="flex items-center justify-between px-3 py-1.5">
        <span className="text-[0.6875rem] font-semibold uppercase tracking-[0.06em] text-text-2">
          Core watchlist
        </span>
        <span className="text-[0.6875rem] text-text-3">
          Click a row to load it in the linked panel
        </span>
      </div>
      {monitorState(monitor) ?? (
        <MonitorTable
          rows={monitor.data?.rows ?? []}
          onOpen={(row) => open(`${commandRef(row.info)} ${defaultFn(row)}`)}
        />
      )}
    </ViewShell>
  );
}

// ── WEI: world equity indices ─────────────────────────────────────────────────

const INDICES = [
  'SPX',
  'NDX',
  'INDU',
  'RTY',
  'UKX',
  'DAX',
  'CAC',
  'SX5E',
  'NIFTY',
  'BANKNIFTY',
  'SENSEX',
  'NKY',
  'HSI',
  'SHCOMP',
] as const;
const REGIONS = ['Americas', 'EMEA', 'Asia-Pacific'] as const;

export function WeiView({ panel }: { panel: PanelState }) {
  const open = useOpenElsewhere(panel.id);
  const monitor = useMonitor(INDICES);
  const rows = monitor.data?.rows ?? [];
  return (
    <ViewShell footer={monitorFooter(monitor.data)}>
      {monitorState(monitor) ??
        REGIONS.map((region) => {
          const regional = rows.filter((r) => r.info.region === region);
          return regional.length ? (
            <div key={region}>
              <SectionLabel>{region}</SectionLabel>
              <MonitorTable rows={regional} onOpen={(row) => open(`${commandRef(row.info)} GP`)} />
            </div>
          ) : null;
        })}
    </ViewShell>
  );
}

// ── MOST: movers ──────────────────────────────────────────────────────────────

const MOST_TABS = [
  { key: 'gainers', label: 'Gainers' },
  { key: 'losers', label: 'Losers' },
  { key: 'active', label: 'Most active' },
] as const satisfies readonly { key: MoverSort; label: string }[];

/** Liquidity floor so penny stocks with a handful of trades don't top the board. */
const MIN_TRADED_VALUE: Partial<Record<Market, number>> = { IN: 1e7, US: 1e6 };

export function MostView({ panel }: { panel: PanelState }) {
  const open = useOpenElsewhere(panel.id);
  const [tab, setTab] = useState<MoverSort>('gainers');
  const [market, setMarket] = useState<Market>('IN');
  const minValue = MIN_TRADED_VALUE[market];
  const movers = useMovers({
    market,
    sort: tab,
    limit: 25,
    ...(minValue !== undefined ? { minValue } : {}),
  });
  const rows = movers.data?.rows ?? [];
  const floor =
    minValue !== undefined
      ? `Min traded value ${formatCompact(minValue, { system: market === 'IN' ? 'indian' : 'intl' })}`
      : undefined;

  return (
    <ViewShell footer={monitorFooter(movers.data, floor)}>
      <div className="flex items-center gap-4 border-b border-line px-3 py-1.5">
        <div className="flex gap-0.5" role="tablist">
          {MOST_TABS.map((t) => (
            <button
              key={t.key}
              role="tab"
              aria-selected={tab === t.key}
              onClick={() => setTab(t.key)}
              className={`rounded-sm px-2 py-0.5 text-[0.6875rem] font-semibold ${
                tab === t.key ? 'bg-ink-900 text-white' : 'text-text-2 hover:bg-surface-2'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
        <div className="flex gap-0.5">
          {(['IN', 'US'] as const).map((m) => (
            <button
              key={m}
              aria-pressed={market === m}
              onClick={() => setMarket(m)}
              className={`rounded-sm px-2 py-0.5 font-mono text-[0.6875rem] font-semibold ${
                market === m ? 'bg-amber-50 text-amber-text' : 'text-text-2 hover:bg-surface-2'
              }`}
            >
              {m}
            </button>
          ))}
        </div>
        {tab === 'active' && (
          <span className="ml-auto text-[0.6875rem] text-text-3">Ranked by traded value</span>
        )}
      </div>
      {monitorState(movers) ??
        (rows.length ? (
          <MonitorTable
            rows={rows}
            onOpen={(row) => open(`${commandRef(row.info)} DES`)}
            showRange={false}
          />
        ) : (
          <ViewMessage>
            {movers.data?.note ?? `No ${market} equity prices loaded yet.`}
            {market === 'US' && (
              <>
                {' '}
                US equity prices need a free API key (Tiingo, Finnhub or Twelve Data) in{' '}
                <code>.env</code>.
              </>
            )}
          </ViewMessage>
        ))}
    </ViewShell>
  );
}
