'use client';

import { formatCompact, formatNumber, type Market, type PanelState } from '@kuber/core';
import type { MoverSort } from '@/lib/api/client';
import { useEffect, useState } from 'react';
import { useMonitor, useMovers } from '../data/hooks';
import { findList, parseSymbolList, useWatchlists } from '../data/watchlists';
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
  onRemove,
  onMove,
  showRange = true,
}: {
  rows: MonitorRow[];
  onOpen: (row: MonitorRow) => void;
  /** Watchlists: per-row remove and reorder controls. */
  onRemove?: (row: MonitorRow) => void;
  onMove?: (row: MonitorRow, by: -1 | 1) => void;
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
          {onRemove && (
            <th scope="col" className="w-14 px-2 py-1.5">
              <span className="sr-only">Edit</span>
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
              <td className="whitespace-nowrap px-3 font-semibold">{info.display}</td>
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
              {onRemove && (
                <td className="px-2 text-right font-sans whitespace-nowrap">
                  {onMove && (
                    <>
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          onMove(row, -1);
                        }}
                        disabled={i === 0}
                        aria-label={`Move ${info.display} up`}
                        className="px-0.5 text-text-3 hover:text-text disabled:opacity-20"
                      >
                        ↑
                      </button>
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          onMove(row, 1);
                        }}
                        disabled={i === rows.length - 1}
                        aria-label={`Move ${info.display} down`}
                        className="px-0.5 text-text-3 hover:text-text disabled:opacity-20"
                      >
                        ↓
                      </button>
                    </>
                  )}
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      onRemove(row);
                    }}
                    aria-label={`Remove ${info.display}`}
                    className="px-1 text-text-3 hover:text-down"
                  >
                    ×
                  </button>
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

// ── W: watchlists ─────────────────────────────────────────────────────────────

/**
 * W shows the active watchlist. Arguments: add=TCS_IN,INFY_IN · remove=AAPL_US · list=<name>
 * (opens it, creating it if new). Lists are kept in this browser.
 */
export function WView({ panel }: { panel: PanelState }) {
  const open = useOpenElsewhere(panel.id);
  const { lists, active, setActive, add, remove, move, create, rename, drop } = useWatchlists();
  const list = lists.find((l) => l.id === active) ?? lists[0]!;
  const monitor = useMonitor(list.symbols);
  const [draft, setDraft] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const [naming, setNaming] = useState<'new' | 'rename' | null>(null);
  const [name, setName] = useState('');

  // Command-line arguments act once, when the view opens (it reopens for each new command).
  useEffect(() => {
    const { args } = panel;
    const store = useWatchlists.getState();
    let id = store.active;
    if (args.list) {
      const found = findList(store.lists, args.list);
      id = found ? found.id : (store.create(args.list.replace(/[_+]/g, ' ')) ?? id);
      store.setActive(id);
    }
    if (args.add) store.add(id, parseSymbolList(args.add));
    if (args.remove) {
      for (const sym of parseSymbolList(args.remove)) store.remove(id, sym);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const rows = monitor.data?.rows ?? [];
  // A stored symbol matches a row by its display ("AAPL US", "BTCUSD") or, typed bare, its ticker.
  const matches = (sym: string, row: MonitorRow) =>
    sym === row.info.display || sym === row.info.ticker;
  const storedFor = (row: MonitorRow) =>
    list.symbols.find((sym) => matches(sym, row)) ?? row.info.display;
  const missing = monitor.data
    ? list.symbols.filter((sym) => !rows.some((r) => matches(sym, r)))
    : [];

  const submitAdd = () => {
    const symbols = parseSymbolList(draft);
    if (symbols.length === 0) {
      setProblem('Type a symbol such as TCS IN, AAPL US or BTCUSD.');
      return;
    }
    add(list.id, symbols);
    setDraft('');
    setProblem(null);
  };
  const submitName = () => {
    if (naming === 'new') create(name);
    else if (naming === 'rename') rename(list.id, name);
    setNaming(null);
    setName('');
  };

  return (
    <ViewShell
      footer={monitorFooter(monitor.data, `${list.symbols.length} symbols · saved in this browser`)}
    >
      <div className="flex flex-wrap items-center gap-1 border-b border-line px-3 py-1.5">
        <div role="tablist" aria-label="Watchlists" className="flex flex-wrap gap-1">
          {lists.map((l) => (
            <button
              key={l.id}
              role="tab"
              aria-selected={l.id === list.id}
              onClick={() => setActive(l.id)}
              className={`rounded-sm px-2 py-0.5 text-[0.6875rem] font-semibold ${
                l.id === list.id ? 'bg-amber-500 text-ink-900' : 'text-text-2 hover:bg-surface-2'
              }`}
            >
              {l.name}
            </button>
          ))}
        </div>
        {naming ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              submitName();
            }}
            className="flex items-center gap-1"
          >
            <input
              autoFocus
              value={name}
              onChange={(e) => setName(e.target.value)}
              onKeyDown={(e) => e.key === 'Escape' && setNaming(null)}
              maxLength={30}
              aria-label={naming === 'new' ? 'New watchlist name' : 'Watchlist name'}
              placeholder={naming === 'new' ? 'New list name' : list.name}
              className="h-5 w-32 rounded-sm border border-line bg-surface-2 px-1.5 text-[0.6875rem] focus:border-amber-500 focus:outline-none"
            />
            <button type="submit" className="text-[0.6875rem] font-semibold text-blue-600">
              Save
            </button>
          </form>
        ) : (
          <div className="flex gap-2 text-[0.6875rem] text-text-3">
            <button onClick={() => setNaming('new')} className="hover:text-text">
              + New list
            </button>
            <button onClick={() => setNaming('rename')} className="hover:text-text">
              Rename
            </button>
            {lists.length > 1 && (
              <button
                onClick={() => {
                  if (window.confirm(`Delete the watchlist "${list.name}"?`)) drop(list.id);
                }}
                className="hover:text-down"
              >
                Delete
              </button>
            )}
          </div>
        )}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            submitAdd();
          }}
          className="ml-auto flex items-center gap-1"
        >
          <input
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            aria-label="Add symbols to this watchlist"
            placeholder="Add: TCS IN, ETHUSD…"
            className="h-5 w-40 rounded-sm border border-line bg-surface-2 px-1.5 font-mono text-[0.6875rem] uppercase placeholder:normal-case focus:border-amber-500 focus:outline-none"
          />
          <button type="submit" className="text-[0.6875rem] font-semibold text-blue-600">
            Add
          </button>
        </form>
      </div>
      {problem && <p className="px-3 py-1 text-[0.6875rem] text-down">{problem}</p>}
      {list.symbols.length === 0 ? (
        <ViewMessage>
          This list is empty. Add symbols above, or from the command line: W add=TCS_IN,AAPL_US.
        </ViewMessage>
      ) : (
        (monitorState(monitor) ?? (
          <MonitorTable
            rows={rows}
            onOpen={(row) => open(`${commandRef(row.info)} ${defaultFn(row)}`)}
            onRemove={(row) => remove(list.id, storedFor(row))}
            onMove={(row, by) => move(list.id, storedFor(row), by)}
          />
        ))
      )}
      {missing.length > 0 && (
        <p className="px-3 py-1.5 text-[0.6875rem] text-text-2">
          Not found in KUBER:{' '}
          {missing.map((m) => (
            <button
              key={m}
              onClick={() => remove(list.id, m)}
              title="Remove from this list"
              className="mr-2 font-mono text-down hover:underline"
            >
              {m} ×
            </button>
          ))}
        </p>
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
