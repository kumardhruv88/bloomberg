'use client';

import { formatCompact, formatNumber, formatPercent, squarify, type PanelState } from '@kuber/core';
import type { ApiSnapshotRow } from '@/lib/api/client';
import { Fragment, useEffect, useMemo, useState } from 'react';
import { useSnapshot } from '../data/hooks';
import { useDataMode } from '../data/mode';
import {
  ChangeText,
  useOpenElsewhere,
  ViewFooter,
  ViewLoading,
  ViewMessage,
  ViewShell,
} from './ui';

const errorText = (err: unknown) => (err instanceof Error ? err.message : String(err));
type Row = ApiSnapshotRow;

const UNIVERSES = [
  { key: 'NIFTY50', label: 'NIFTY 50' },
  { key: 'NIFTY100', label: 'NIFTY 100' },
  { key: 'NIFTY500', label: 'NIFTY 500' },
  { key: 'NIFTYTOTAL', label: 'Total market' },
  { key: 'ALL', label: 'All NSE' },
] as const;
type Universe = (typeof UNIVERSES)[number]['key'];

const inUniverse = (r: Row, u: Universe) => u === 'ALL' || r.indices.includes(u);
const crore = (v: number | null) =>
  v == null ? '—' : `₹${formatCompact(v, { decimals: 1, system: 'indian' })}`;

function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const s = [...values].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
}

function useSnapshotView() {
  const mode = useDataMode((s) => s.mode);
  const res = useSnapshot('IN');
  let fallback: React.ReactNode = null;
  if (mode === 'sample')
    fallback = (
      <ViewMessage>
        The screener runs on the KUBER price store. Start the API or set SET → Market data to Auto.
      </ViewMessage>
    );
  else if (res.isLoading)
    fallback = (
      <div>
        <ViewLoading />
        <p className="px-4 font-mono text-[0.6875rem] text-text-3">
          Building today&apos;s market snapshot (first load of the day takes a few seconds)…
        </p>
      </div>
    );
  else if (res.error) fallback = <ViewMessage tone="error">{errorText(res.error)}</ViewMessage>;
  else if (!res.data?.data.rows.length)
    fallback = <ViewMessage>{res.data?.meta.note ?? 'No snapshot data.'}</ViewMessage>;
  return { rows: res.data?.data.rows ?? [], meta: res.data?.meta, fallback };
}

function Select<T extends string>({
  value,
  onChange,
  options,
  label,
}: {
  value: T;
  onChange: (v: T) => void;
  options: readonly { key: T; label: string }[];
  label: string;
}) {
  return (
    <select
      value={value}
      onChange={(e) => onChange(e.target.value as T)}
      aria-label={label}
      className="rounded-sm border border-line bg-surface px-1 py-0.5 text-[0.6875rem]"
    >
      {options.map((o) => (
        <option key={o.key} value={o.key}>
          {o.label}
        </option>
      ))}
    </select>
  );
}

// ── EQS: equity screener ──────────────────────────────────────────────────────

interface Filters {
  universe: Universe;
  sector: string;
  minPrice: string;
  maxPrice: string;
  min1d: string;
  min1m: string;
  min1y: string;
  rsiMin: string;
  rsiMax: string;
  minValueCr: string;
  aboveSma50: boolean;
  aboveSma200: boolean;
  near52wHigh: boolean;
}

const DEFAULT_FILTERS: Filters = {
  universe: 'NIFTY500',
  sector: '',
  minPrice: '',
  maxPrice: '',
  min1d: '',
  min1m: '',
  min1y: '',
  rsiMin: '',
  rsiMax: '',
  minValueCr: '',
  aboveSma50: false,
  aboveSma200: false,
  near52wHigh: false,
};

const PRESETS: { label: string; filters: Partial<Filters>; sort: SortKey }[] = [
  {
    label: 'Momentum leaders',
    filters: { universe: 'NIFTY500', aboveSma50: true, aboveSma200: true, min1y: '20' },
    sort: 'ret_3m',
  },
  {
    label: 'Near 52-week high',
    filters: { universe: 'NIFTY500', near52wHigh: true },
    sort: 'from_high',
  },
  { label: 'Oversold (RSI < 30)', filters: { universe: 'NIFTY500', rsiMax: '30' }, sort: 'rsi14' },
  { label: 'Most traded', filters: { universe: 'ALL', minValueCr: '100' }, sort: 'avg_value_20d' },
  {
    label: "Today's movers (liquid)",
    filters: { universe: 'ALL', minValueCr: '10' },
    sort: 'chg_1d',
  },
];

type SortKey =
  | 'ticker'
  | 'last'
  | 'chg_1d'
  | 'ret_1w'
  | 'ret_1m'
  | 'ret_3m'
  | 'ret_1y'
  | 'ret_ytd'
  | 'from_high'
  | 'rsi14'
  | 'sma200_gap'
  | 'avg_value_20d';

const COLUMNS: {
  key: SortKey;
  label: string;
  render: (r: Row) => React.ReactNode;
  hide?: string;
}[] = [
  {
    key: 'last',
    label: 'Last',
    render: (r) => formatNumber(r.last, { decimals: 2, system: 'indian' }),
  },
  {
    key: 'chg_1d',
    label: '1D',
    render: (r) => (r.chg_1d == null ? '—' : <ChangeText pct={r.chg_1d} />),
  },
  {
    key: 'ret_1w',
    label: '1W',
    render: (r) => (r.ret_1w == null ? '—' : <ChangeText pct={r.ret_1w} />),
    hide: 'hidden 2xl:table-cell',
  },
  {
    key: 'ret_1m',
    label: '1M',
    render: (r) => (r.ret_1m == null ? '—' : <ChangeText pct={r.ret_1m} />),
  },
  {
    key: 'ret_3m',
    label: '3M',
    render: (r) => (r.ret_3m == null ? '—' : <ChangeText pct={r.ret_3m} />),
    hide: 'hidden xl:table-cell',
  },
  {
    key: 'ret_1y',
    label: '1Y',
    render: (r) => (r.ret_1y == null ? '—' : <ChangeText pct={r.ret_1y} />),
  },
  {
    key: 'ret_ytd',
    label: 'YTD',
    render: (r) => (r.ret_ytd == null ? '—' : <ChangeText pct={r.ret_ytd} />),
    hide: 'hidden 2xl:table-cell',
  },
  {
    key: 'from_high',
    label: 'vs 52W hi',
    render: (r) => (r.from_high == null ? '—' : formatPercent(r.from_high, { decimals: 1 })),
    hide: 'hidden lg:table-cell',
  },
  {
    key: 'rsi14',
    label: 'RSI',
    render: (r) => (r.rsi14 == null ? '—' : r.rsi14.toFixed(0)),
    hide: 'hidden lg:table-cell',
  },
  {
    key: 'sma200_gap',
    label: 'vs SMA200',
    render: (r) => (r.sma200_gap == null ? '—' : <ChangeText pct={r.sma200_gap} />),
    hide: 'hidden xl:table-cell',
  },
  {
    key: 'avg_value_20d',
    label: 'Avg value 20D',
    render: (r) => crore(r.avg_value_20d),
    hide: 'hidden md:table-cell',
  },
];

function num(v: string): number | null {
  const n = parseFloat(v);
  return Number.isFinite(n) ? n : null;
}

function applyFilters(rows: Row[], f: Filters): Row[] {
  const minPrice = num(f.minPrice);
  const maxPrice = num(f.maxPrice);
  const min1d = num(f.min1d);
  const min1m = num(f.min1m);
  const min1y = num(f.min1y);
  const rsiMin = num(f.rsiMin);
  const rsiMax = num(f.rsiMax);
  const minValue = num(f.minValueCr);
  return rows.filter(
    (r) =>
      inUniverse(r, f.universe) &&
      (!f.sector || r.sector === f.sector) &&
      (minPrice === null || r.last >= minPrice) &&
      (maxPrice === null || r.last <= maxPrice) &&
      (min1d === null || (r.chg_1d ?? -Infinity) * 100 >= min1d) &&
      (min1m === null || (r.ret_1m ?? -Infinity) * 100 >= min1m) &&
      (min1y === null || (r.ret_1y ?? -Infinity) * 100 >= min1y) &&
      (rsiMin === null || (r.rsi14 ?? -Infinity) >= rsiMin) &&
      (rsiMax === null || (r.rsi14 ?? Infinity) <= rsiMax) &&
      (minValue === null || (r.avg_value_20d ?? 0) >= minValue * 1e7) &&
      (!f.aboveSma50 || (r.sma50_gap ?? -1) > 0) &&
      (!f.aboveSma200 || (r.sma200_gap ?? -1) > 0) &&
      (!f.near52wHigh || (r.from_high ?? -1) >= -0.05),
  );
}

function downloadCsv(rows: Row[]) {
  const cols: (keyof Row)[] = [
    'ticker',
    'name',
    'sector',
    'last',
    'chg_1d',
    'ret_1w',
    'ret_1m',
    'ret_3m',
    'ret_1y',
    'ret_ytd',
    'high_52w',
    'low_52w',
    'from_high',
    'rsi14',
    'sma50_gap',
    'sma200_gap',
    'avg_value_20d',
  ];
  const esc = (v: unknown) =>
    v == null ? '' : /[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v);
  const csv = [cols.join(','), ...rows.map((r) => cols.map((c) => esc(r[c])).join(','))].join('\n');
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = `kuber-screen-${rows[0]?.as_of ?? 'export'}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

export function EqsView({ panel }: { panel: PanelState }) {
  const { rows, meta, fallback } = useSnapshotView();
  const open = useOpenElsewhere(panel.id);
  const [f, setF] = useState<Filters>(DEFAULT_FILTERS);
  const [sort, setSort] = useState<SortKey>('avg_value_20d');
  const [desc, setDesc] = useState(true);
  const sectors = useMemo(
    () => [...new Set(rows.map((r) => r.sector).filter(Boolean))].sort() as string[],
    [rows],
  );
  const results = useMemo(() => {
    const out = applyFilters(rows, f);
    const key = (r: Row) => (sort === 'ticker' ? 0 : (r[sort] ?? null));
    return out.sort((a, b) => {
      if (sort === 'ticker')
        return desc ? b.ticker.localeCompare(a.ticker) : a.ticker.localeCompare(b.ticker);
      const ka = key(a) as number | null;
      const kb = key(b) as number | null;
      if (ka === null) return 1;
      if (kb === null) return -1;
      return desc ? kb - ka : ka - kb;
    });
  }, [rows, f, sort, desc]);

  if (fallback) return fallback;
  const set = <K extends keyof Filters>(k: K, v: Filters[K]) => setF({ ...f, [k]: v });
  const input = (k: keyof Filters, placeholder: string, w = 'w-14') => (
    <input
      value={f[k] as string}
      onChange={(e) => set(k, e.target.value as never)}
      placeholder={placeholder}
      aria-label={placeholder}
      inputMode="decimal"
      className={`${w} rounded-sm border border-line bg-surface px-1.5 py-0.5 font-mono text-[0.6875rem] outline-none focus:border-amber-500`}
    />
  );
  const check = (k: 'aboveSma50' | 'aboveSma200' | 'near52wHigh', label: string) => (
    <label className="flex items-center gap-1 text-[0.6875rem] text-text-2">
      <input type="checkbox" checked={f[k]} onChange={(e) => set(k, e.target.checked)} /> {label}
    </label>
  );
  const sortBy = (k: SortKey) => {
    if (sort === k) setDesc(!desc);
    else {
      setSort(k);
      setDesc(k !== 'ticker' && k !== 'rsi14');
    }
  };

  return (
    <ViewShell
      footer={
        <ViewFooter
          source={meta?.source}
          asOf={meta?.as_of as string | undefined}
          note={`${results.length} matches of ${rows.length} · click a row for DES in the linked panel`}
        />
      }
    >
      <div className="flex flex-wrap items-center gap-1.5 border-b border-line px-3 py-1.5">
        <span className="mr-1 text-[0.625rem] font-semibold uppercase tracking-[0.06em] text-text-3">
          Presets
        </span>
        {PRESETS.map((p) => (
          <button
            key={p.label}
            onClick={() => {
              setF({ ...DEFAULT_FILTERS, ...p.filters });
              setSort(p.sort);
              setDesc(p.sort !== 'rsi14');
            }}
            className="rounded-sm border border-line px-2 py-0.5 text-[0.6875rem] font-semibold hover:bg-amber-50"
          >
            {p.label}
          </button>
        ))}
        <button
          onClick={() => setF(DEFAULT_FILTERS)}
          className="ml-auto rounded-sm px-2 py-0.5 text-[0.6875rem] text-text-2 hover:bg-surface-2"
        >
          Reset
        </button>
        <button
          onClick={() => downloadCsv(results)}
          className="rounded-sm border border-line px-2 py-0.5 font-mono text-[0.6875rem] hover:bg-surface-2"
        >
          Export CSV
        </button>
      </div>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 border-b border-line bg-surface-2 px-3 py-1.5">
        <Select
          value={f.universe}
          onChange={(v) => set('universe', v)}
          options={UNIVERSES}
          label="Universe"
        />
        <select
          value={f.sector}
          onChange={(e) => set('sector', e.target.value)}
          aria-label="Sector"
          className="max-w-[12rem] rounded-sm border border-line bg-surface px-1 py-0.5 text-[0.6875rem]"
        >
          <option value="">All sectors</option>
          {sectors.map((s) => (
            <option key={s}>{s}</option>
          ))}
        </select>
        <span className="flex items-center gap-1 text-[0.6875rem] text-text-2">
          Price ₹ {input('minPrice', 'min')}–{input('maxPrice', 'max')}
        </span>
        <span className="flex items-center gap-1 text-[0.6875rem] text-text-2">
          1D ≥ {input('min1d', '%')}
        </span>
        <span className="flex items-center gap-1 text-[0.6875rem] text-text-2">
          1M ≥ {input('min1m', '%')}
        </span>
        <span className="flex items-center gap-1 text-[0.6875rem] text-text-2">
          1Y ≥ {input('min1y', '%')}
        </span>
        <span className="flex items-center gap-1 text-[0.6875rem] text-text-2">
          RSI {input('rsiMin', 'min', 'w-10')}–{input('rsiMax', 'max', 'w-10')}
        </span>
        <span className="flex items-center gap-1 text-[0.6875rem] text-text-2">
          Avg value ≥ ₹{input('minValueCr', 'cr')} cr
        </span>
        {check('aboveSma50', 'Above SMA50')}
        {check('aboveSma200', 'Above SMA200')}
        {check('near52wHigh', 'Within 5% of 52W high')}
      </div>
      <table className="w-full text-[0.75rem]">
        <thead className="sticky top-0 z-10 bg-surface">
          <tr className="border-b border-line text-[0.625rem] uppercase tracking-[0.06em] text-text-2">
            <th scope="col" className="px-2 py-1.5 text-left font-semibold">
              <button onClick={() => sortBy('ticker')}>
                Security{sort === 'ticker' ? (desc ? ' ↓' : ' ↑') : ''}
              </button>
            </th>
            <th scope="col" className="hidden px-2 py-1.5 text-left font-semibold lg:table-cell">
              Sector
            </th>
            {COLUMNS.map((c) => (
              <th
                key={c.key}
                scope="col"
                className={`whitespace-nowrap px-2 py-1.5 text-right font-semibold ${c.hide ?? ''}`}
              >
                <button onClick={() => sortBy(c.key)}>
                  {c.label}
                  {sort === c.key ? (desc ? ' ↓' : ' ↑') : ''}
                </button>
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="tabular font-mono">
          {results.slice(0, 300).map((r, i) => (
            <tr
              key={r.security_id}
              onClick={() => open(`${r.ticker} IN DES`)}
              className={`h-6 cursor-pointer hover:bg-amber-50 ${i % 2 ? 'bg-surface-2' : ''}`}
            >
              <td className="max-w-[14rem] truncate px-2" title={r.name}>
                <span className="font-semibold">{r.ticker}</span>{' '}
                <span className="font-sans text-text-2">{r.name}</span>
              </td>
              <td className="hidden max-w-[10rem] truncate px-2 font-sans text-text-2 lg:table-cell">
                {r.sector ?? '—'}
              </td>
              {COLUMNS.map((c) => (
                <td key={c.key} className={`whitespace-nowrap px-2 text-right ${c.hide ?? ''}`}>
                  {c.render(r)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {results.length > 300 && (
        <p className="px-3 py-2 text-[0.6875rem] text-text-3">
          Showing 300 of {results.length}; narrow the filters or export CSV for all.
        </p>
      )}
      {results.length === 0 && <ViewMessage>No securities match these filters.</ViewMessage>}
    </ViewShell>
  );
}

// ── SECT: sector performance board ────────────────────────────────────────────

const SECT_COLS = [
  { key: 'chg_1d', label: '1D' },
  { key: 'ret_1w', label: '1W' },
  { key: 'ret_1m', label: '1M' },
  { key: 'ret_3m', label: '3M' },
  { key: 'ret_1y', label: '1Y' },
  { key: 'ret_ytd', label: 'YTD' },
] as const;
type SectKey = (typeof SECT_COLS)[number]['key'];

function heat(v: number | null, scale: number): string {
  if (v == null) return 'transparent';
  const a = Math.min(Math.abs(v) / scale, 1) * 0.55;
  return v >= 0 ? `rgba(22, 163, 74, ${a})` : `rgba(220, 38, 38, ${a})`;
}
const SCALE: Record<SectKey, number> = {
  chg_1d: 0.03,
  ret_1w: 0.06,
  ret_1m: 0.1,
  ret_3m: 0.2,
  ret_1y: 0.4,
  ret_ytd: 0.4,
};

export function SectView({ panel }: { panel: PanelState }) {
  const { rows, meta, fallback } = useSnapshotView();
  const open = useOpenElsewhere(panel.id);
  const [universe, setUniverse] = useState<Universe>('NIFTYTOTAL');
  const [sort, setSort] = useState<SectKey>('chg_1d');
  const [expanded, setExpanded] = useState<string | null>(null);

  const sectors = useMemo(() => {
    const groups = new Map<string, Row[]>();
    for (const r of rows) {
      if (!r.sector || !inUniverse(r, universe)) continue;
      groups.set(r.sector, [...(groups.get(r.sector) ?? []), r]);
    }
    return [...groups.entries()]
      .map(([sector, members]) => {
        const med = (k: SectKey) =>
          median(members.map((m) => m[k]).filter((v): v is number => v != null));
        const sorted1d = [...members].sort((a, b) => (b.chg_1d ?? 0) - (a.chg_1d ?? 0));
        return {
          sector,
          members: sorted1d,
          n: members.length,
          values: Object.fromEntries(SECT_COLS.map((c) => [c.key, med(c.key)])) as Record<
            SectKey,
            number | null
          >,
          breadth: members.filter((m) => (m.chg_1d ?? 0) > 0).length / members.length,
          above200: members.filter((m) => (m.sma200_gap ?? -1) > 0).length / members.length,
          value: members.reduce((a, m) => a + (m.avg_value_20d ?? 0), 0),
          best: sorted1d[0],
          worst: sorted1d.at(-1),
        };
      })
      .sort((a, b) => (b.values[sort] ?? -Infinity) - (a.values[sort] ?? -Infinity));
  }, [rows, universe, sort]);

  if (fallback) return fallback;
  return (
    <ViewShell
      footer={
        <ViewFooter
          source={meta?.source}
          asOf={meta?.as_of as string | undefined}
          note="Median member return (equal weight) · NSE industry classification · click a sector to expand"
        />
      }
    >
      <div className="flex flex-wrap items-center gap-3 border-b border-line px-3 py-1.5">
        <span className="text-[0.6875rem] font-semibold uppercase tracking-[0.06em] text-text-2">
          Sector performance
        </span>
        <Select
          value={universe}
          onChange={setUniverse}
          options={UNIVERSES.filter((u) => u.key !== 'ALL')}
          label="Universe"
        />
      </div>
      <table className="w-full text-[0.75rem]">
        <thead className="sticky top-0 z-10 bg-surface">
          <tr className="border-b border-line text-[0.625rem] uppercase tracking-[0.06em] text-text-2">
            <th scope="col" className="px-2 py-1.5 text-left font-semibold">
              Sector
            </th>
            <th scope="col" className="px-2 py-1.5 text-right font-semibold">
              #
            </th>
            {SECT_COLS.map((c) => (
              <th key={c.key} scope="col" className="px-2 py-1.5 text-right font-semibold">
                <button onClick={() => setSort(c.key)}>
                  {c.label}
                  {sort === c.key ? ' ↓' : ''}
                </button>
              </th>
            ))}
            <th scope="col" className="hidden px-2 py-1.5 text-right font-semibold md:table-cell">
              Advancing
            </th>
            <th scope="col" className="hidden px-2 py-1.5 text-right font-semibold lg:table-cell">
              &gt; SMA200
            </th>
            <th scope="col" className="hidden px-2 py-1.5 text-right font-semibold xl:table-cell">
              Traded value
            </th>
            <th scope="col" className="hidden px-2 py-1.5 text-left font-semibold xl:table-cell">
              Best / worst today
            </th>
          </tr>
        </thead>
        <tbody className="tabular font-mono">
          {sectors.map((s) => (
            <Fragment key={s.sector}>
              <tr
                onClick={() => setExpanded(expanded === s.sector ? null : s.sector)}
                className="h-7 cursor-pointer border-b border-line hover:bg-amber-50"
              >
                <td className="px-2 font-sans font-semibold">
                  {expanded === s.sector ? '▾' : '▸'} {s.sector}
                </td>
                <td className="px-2 text-right text-text-2">{s.n}</td>
                {SECT_COLS.map((c) => (
                  <td
                    key={c.key}
                    className="px-2 text-right"
                    style={{ background: heat(s.values[c.key], SCALE[c.key]) }}
                  >
                    {s.values[c.key] == null
                      ? '—'
                      : formatPercent(s.values[c.key]!, { decimals: 1 })}
                  </td>
                ))}
                <td className="hidden px-2 text-right md:table-cell">
                  {formatPercent(s.breadth, { decimals: 0, signed: false })}
                </td>
                <td className="hidden px-2 text-right lg:table-cell">
                  {formatPercent(s.above200, { decimals: 0, signed: false })}
                </td>
                <td className="hidden px-2 text-right xl:table-cell">{crore(s.value)}</td>
                <td className="hidden max-w-[14rem] truncate px-2 xl:table-cell">
                  <span className="text-up">{s.best?.ticker}</span> /{' '}
                  <span className="text-down">{s.worst?.ticker}</span>
                </td>
              </tr>
              {expanded === s.sector &&
                s.members.map((m) => (
                  <tr
                    key={m.security_id}
                    onClick={() => open(`${m.ticker} IN DES`)}
                    className="h-6 cursor-pointer bg-surface-2 hover:bg-amber-50"
                  >
                    <td className="truncate pl-7 pr-2" title={m.name}>
                      <span className="font-semibold">{m.ticker}</span>{' '}
                      <span className="font-sans text-text-2">{m.name}</span>
                    </td>
                    <td />
                    {SECT_COLS.map((c) => (
                      <td key={c.key} className="px-2 text-right">
                        {m[c.key] == null ? '—' : <ChangeText pct={m[c.key]!} />}
                      </td>
                    ))}
                    <td className="hidden md:table-cell" />
                    <td className="hidden px-2 text-right lg:table-cell">
                      {m.sma200_gap == null ? '—' : m.sma200_gap > 0 ? 'yes' : 'no'}
                    </td>
                    <td className="hidden px-2 text-right xl:table-cell">
                      {crore(m.avg_value_20d)}
                    </td>
                    <td className="hidden xl:table-cell" />
                  </tr>
                ))}
            </Fragment>
          ))}
        </tbody>
      </table>
    </ViewShell>
  );
}

// ── IMAP: market heatmap ──────────────────────────────────────────────────────

const IMAP_METRICS = [
  { key: 'chg_1d', label: '1D' },
  { key: 'ret_1w', label: '1W' },
  { key: 'ret_1m', label: '1M' },
  { key: 'ret_3m', label: '3M' },
  { key: 'ret_1y', label: '1Y' },
] as const;
type ImapMetric = (typeof IMAP_METRICS)[number]['key'];

/** Size of an element that may mount later than the hook, e.g. once data has loaded. */
function useSize() {
  const [el, ref] = useState<HTMLDivElement | null>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  useEffect(() => {
    if (!el) return;
    const ro = new ResizeObserver(([e]) =>
      setSize({ w: e!.contentRect.width, h: e!.contentRect.height }),
    );
    ro.observe(el);
    return () => ro.disconnect();
  }, [el]);
  return { ...size, ref };
}

function tileColor(v: number | null, scale: number): string {
  if (v == null) return 'var(--surface-2)';
  const t = Math.min(Math.abs(v) / scale, 1);
  // From neutral grey to saturated green/red.
  const [r, g, b] = v >= 0 ? [22, 163, 74] : [220, 38, 38];
  const mix = (c: number) => Math.round(110 + (c - 110) * t);
  return `rgb(${mix(r)}, ${mix(g)}, ${mix(b)})`;
}

export function ImapView({ panel }: { panel: PanelState }) {
  const { rows, meta, fallback } = useSnapshotView();
  const open = useOpenElsewhere(panel.id);
  const [universe, setUniverse] = useState<Universe>('NIFTY100');
  const [metric, setMetric] = useState<ImapMetric>('chg_1d');
  const { w, h, ref } = useSize();
  const scale = SCALE[metric];

  const layout = useMemo(() => {
    if (w < 50 || h < 50) return [];
    const groups = new Map<string, Row[]>();
    for (const r of rows) {
      if (!inUniverse(r, universe) || !r.avg_value_20d) continue;
      const key = r.sector ?? 'Unclassified';
      groups.set(key, [...(groups.get(key) ?? []), r]);
    }
    const sectors = squarify(
      [...groups.entries()].map(([sector, members]) => ({
        value: members.reduce((a, m) => a + Math.sqrt(m.avg_value_20d!), 0),
        data: { sector, members },
      })),
      { x: 0, y: 0, w, h },
    );
    const HEADER = 14;
    return sectors.map((s) => ({
      ...s,
      tiles: squarify(
        s.data.members.map((m) => ({ value: Math.sqrt(m.avg_value_20d!), data: m })),
        { x: s.x + 1, y: s.y + HEADER, w: Math.max(s.w - 2, 0), h: Math.max(s.h - HEADER - 1, 0) },
      ),
    }));
  }, [rows, universe, w, h]);

  if (fallback) return fallback;
  return (
    <div className="flex h-full min-h-[24rem] flex-col">
      <div className="flex flex-wrap items-center gap-3 border-b border-line px-3 py-1.5">
        <Select
          value={universe}
          onChange={setUniverse}
          options={UNIVERSES.filter((u) => u.key !== 'ALL')}
          label="Universe"
        />
        <div className="flex gap-0.5" role="group" aria-label="Metric">
          {IMAP_METRICS.map((m) => (
            <button
              key={m.key}
              aria-pressed={metric === m.key}
              onClick={() => setMetric(m.key)}
              className={`rounded-sm px-2 py-0.5 font-mono text-[0.6875rem] font-semibold ${metric === m.key ? 'bg-ink-900 text-white' : 'text-text-2 hover:bg-surface-2'}`}
            >
              {m.label}
            </button>
          ))}
        </div>
        <span className="ml-auto flex items-center gap-1 font-mono text-[0.625rem] text-text-2">
          <span className="h-2.5 w-6" style={{ background: tileColor(-scale, scale) }} /> −
          {formatPercent(scale, { decimals: 0, signed: false })}
          <span className="h-2.5 w-6" style={{ background: tileColor(0, scale) }} /> 0
          <span className="h-2.5 w-6" style={{ background: tileColor(scale, scale) }} /> +
          {formatPercent(scale, { decimals: 0, signed: false })}
        </span>
      </div>
      <div ref={ref} className="relative min-h-0 flex-1 overflow-hidden bg-surface">
        {layout.map((s) => (
          <div key={s.data.sector}>
            <div
              className="absolute truncate border border-line-strong px-1 text-[0.625rem] font-semibold uppercase tracking-[0.04em] text-text"
              style={{ left: s.x, top: s.y, width: s.w, height: s.h }}
              title={s.data.sector}
            >
              {s.w > 60 ? s.data.sector : ''}
            </div>
            {s.tiles.map((t) => {
              const v = t.data[metric];
              const big = t.w > 46 && t.h > 26;
              return (
                <button
                  key={t.data.security_id}
                  onClick={() => open(`${t.data.ticker} IN GP`)}
                  title={`${t.data.ticker} · ${t.data.name}\n${IMAP_METRICS.find((m) => m.key === metric)!.label}: ${v == null ? 'n/a' : formatPercent(v, { decimals: 2 })}\nAvg traded value 20D: ${crore(t.data.avg_value_20d)}`}
                  className="absolute flex flex-col items-center justify-center overflow-hidden border border-surface text-white hover:brightness-110"
                  style={{
                    left: t.x,
                    top: t.y,
                    width: t.w,
                    height: t.h,
                    background: tileColor(v, scale),
                  }}
                >
                  {big && (
                    <span className="truncate px-0.5 font-mono text-[0.6875rem] font-bold leading-tight">
                      {t.data.ticker}
                    </span>
                  )}
                  {big && t.h > 38 && (
                    <span className="font-mono text-[0.625rem] leading-tight">
                      {v == null ? '' : formatPercent(v, { decimals: 1 })}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        ))}
      </div>
      <ViewFooter
        source={meta?.source}
        asOf={meta?.as_of as string | undefined}
        note="Tiles sized by √(20-day average traded value) · grouped by NSE industry · click for GP"
      />
    </div>
  );
}
