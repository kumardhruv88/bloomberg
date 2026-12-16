'use client';

import { ApiError } from '@/lib/api/client';
import { macroApi, type ApiEconomicRelease, type FredUnits } from '@/lib/api/macro';
import { siteApi, type ApiCountryRates } from '@/lib/api/site';
import { formatNumber, type PanelState } from '@kuber/core';
import { useQueries, useQuery } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import {
  diffSeries,
  lastYears,
  percentileOf,
  stressLevel,
  valueAgo,
  type DatedSeries,
} from '../data/gauges';
import { useDataMode } from '../data/mode';
import { useTerminal } from '../store';
import { SampleEco } from './info';
import { LineChart } from './line-chart';
import {
  SectionLabel,
  Sparkline,
  useOpenElsewhere,
  ViewFooter,
  ViewLoading,
  ViewMessage,
  ViewShell,
} from './ui';

function errorText(err: unknown): string {
  if (err instanceof ApiError) return err.message;
  return 'Could not reach the KUBER API.';
}

function LiveOnly({ what }: { what: string }) {
  return (
    <ViewMessage>
      {what} comes from FRED through the KUBER API, which is not reachable. Start the API (see
      README) and the terminal switches over by itself.
    </ViewMessage>
  );
}

function useLive(): boolean {
  return useDataMode((s) => s.mode) === 'live';
}

const fmt = (v: number, d = 2) => formatNumber(v, { decimals: d });

// ── FRED ─────────────────────────────────────────────────────────────────────

const UNIT_OPTIONS: { key: FredUnits; label: string }[] = [
  { key: 'lin', label: 'Level' },
  { key: 'chg', label: 'Change' },
  { key: 'pch', label: '% change' },
  { key: 'pc1', label: '% vs a year ago' },
];

const POPULAR: { id: string; units?: FredUnits; label: string }[] = [
  { id: 'UNRATE', label: 'US unemployment rate' },
  { id: 'CPIAUCSL', units: 'pc1', label: 'US CPI inflation' },
  { id: 'FEDFUNDS', label: 'Fed funds rate' },
  { id: 'DGS10', label: 'US 10-year Treasury yield' },
  { id: 'T10Y2Y', label: '10-year minus 2-year spread' },
  { id: 'MORTGAGE30US', label: '30-year mortgage rate' },
  { id: 'GDPC1', units: 'pc1', label: 'US real GDP growth' },
  { id: 'VIXCLS', label: 'VIX volatility index' },
  { id: 'BAMLH0A0HYM2', label: 'High-yield credit spread' },
  { id: 'DTWEXBGS', label: 'Broad US dollar index' },
  { id: 'DCOILWTICO', label: 'WTI crude oil' },
  { id: 'M2SL', units: 'pc1', label: 'M2 money supply growth' },
];

const WINDOWS = [
  { key: '1Y', years: 1 },
  { key: '5Y', years: 5 },
  { key: '10Y', years: 10 },
  { key: 'MAX', years: 0 },
] as const;
type WindowKey = (typeof WINDOWS)[number]['key'];

function cutoff(years: number, last: string): string {
  if (!years) return '';
  const d = new Date(last);
  d.setFullYear(d.getFullYear() - years);
  return d.toISOString().slice(0, 10);
}

/** FRED: any series. FRED id=UNRATE units=pc1 · FRED q=mortgage · plain FRED for a starting list. */
export function FredView({ panel }: { panel: PanelState }) {
  const live = useLive();
  const run = useTerminal((s) => s.run);
  const id = panel.args.id?.toUpperCase();
  const units = (UNIT_OPTIONS.find((u) => u.key === panel.args.units)?.key ?? 'lin') as FredUnits;
  const [q, setQ] = useState(panel.args.q?.replace(/[_+]/g, ' ') ?? '');
  const [search, setSearch] = useState(q);
  const [win, setWin] = useState<WindowKey>('10Y');

  const series = useQuery({
    queryKey: ['fred', id, units],
    queryFn: ({ signal }) => macroApi.fredSeries(id!, units, signal),
    enabled: live && !!id,
    staleTime: 30 * 60_000,
    retry: false,
  });
  const hits = useQuery({
    queryKey: ['fred-search', search],
    queryFn: ({ signal }) => macroApi.fredSearch(search, signal),
    enabled: live && search.trim().length >= 2,
    staleTime: 60 * 60_000,
    retry: false,
  });

  const openSeries = (sid: string, u: FredUnits = 'lin') =>
    run(panel.id, `FRED id=${sid}${u !== 'lin' ? ` units=${u}` : ''}`);

  const d = series.data?.data;
  const points = useMemo(() => {
    if (!d) return [];
    const from = cutoff(WINDOWS.find((w) => w.key === win)!.years, d.dates.at(-1)!);
    return d.dates
      .map((t, i) => ({ time: t, value: d.values[i]! }))
      .filter((p) => !from || p.time >= from);
  }, [d, win]);

  if (!live) return <LiveOnly what="FRED data" />;

  const searchBar = (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        setSearch(q.trim());
      }}
      className="flex items-center gap-2 border-b border-line px-3 py-1.5"
    >
      <input
        value={q}
        onChange={(e) => setQ(e.target.value)}
        aria-label="Search FRED series"
        placeholder="Search FRED, e.g. mortgage rate, payrolls, India CPI"
        className="h-6 min-w-0 flex-1 rounded-sm border border-line bg-surface-2 px-1.5 text-[0.75rem] focus:border-amber-500 focus:outline-none"
      />
      <button type="submit" className="text-[0.75rem] font-semibold text-blue-600">
        Search
      </button>
      {id && (
        <span className="font-mono text-[0.6875rem] text-text-3">
          or type FRED id=SERIES in the command line
        </span>
      )}
    </form>
  );

  const results = search && (
    <div className="border-b border-line">
      <SectionLabel>Results for “{search}”</SectionLabel>
      {hits.isLoading ? (
        <ViewLoading />
      ) : hits.error ? (
        <ViewMessage tone="error">{errorText(hits.error)}</ViewMessage>
      ) : (hits.data?.data.length ?? 0) === 0 ? (
        <ViewMessage>No FRED series match. Try fewer or broader words.</ViewMessage>
      ) : (
        <ul className="max-h-60 overflow-auto text-[0.75rem]">
          {hits.data!.data.map((h) => (
            <li key={h.id}>
              <button
                onClick={() => {
                  setSearch('');
                  openSeries(h.id);
                }}
                className="flex w-full items-baseline gap-3 px-3 py-1 text-left hover:bg-amber-50"
              >
                <span className="w-32 shrink-0 font-mono font-semibold text-blue-600">{h.id}</span>
                <span className="flex-1 truncate">{h.title}</span>
                <span className="shrink-0 font-mono text-[0.625rem] text-text-3">
                  {h.frequency} · to {h.observation_end?.slice(0, 7)}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );

  if (!id) {
    return (
      <ViewShell footer={<ViewFooter source="FRED, Federal Reserve Bank of St. Louis" />}>
        {searchBar}
        {results}
        <SectionLabel>Popular series</SectionLabel>
        <ul className="grid gap-x-4 px-3 pb-3 text-[0.75rem] @lg:grid-cols-2">
          {POPULAR.map((p) => (
            <li key={p.id + (p.units ?? '')}>
              <button
                onClick={() => openSeries(p.id, p.units)}
                className="flex w-full items-baseline gap-3 rounded-sm px-1 py-0.5 text-left hover:bg-amber-50"
              >
                <span className="w-28 shrink-0 font-mono font-semibold text-blue-600">{p.id}</span>
                <span className="truncate">{p.label}</span>
              </button>
            </li>
          ))}
        </ul>
      </ViewShell>
    );
  }

  const last = d ? d.values.at(-1)! : null;
  const prev = d && d.values.length > 1 ? d.values.at(-2)! : null;
  return (
    <ViewShell
      footer={
        <ViewFooter
          source="FRED, Federal Reserve Bank of St. Louis"
          asOf={d?.dates.at(-1)}
          note={d?.last_updated ? `updated ${d.last_updated.slice(0, 10)}` : undefined}
        />
      }
    >
      {searchBar}
      {results}
      {series.isLoading ? (
        <ViewLoading />
      ) : series.error ? (
        <ViewMessage tone="error">
          {errorText(series.error)}. Check the series ID, or search above.
        </ViewMessage>
      ) : d ? (
        <div className="px-3 py-2">
          <div className="flex flex-wrap items-baseline gap-x-3">
            <span className="font-mono text-[0.875rem] font-bold text-amber-text">{d.id}</span>
            <h2 className="text-[0.875rem] font-semibold">{d.title}</h2>
          </div>
          <p className="mt-0.5 text-[0.6875rem] text-text-3">
            {d.units} · {d.frequency}
            {d.seasonal_adjustment ? ` · ${d.seasonal_adjustment}` : ''}
          </p>
          <div className="mt-2 flex flex-wrap items-end gap-6">
            <div>
              <p className="font-mono text-[1.25rem] font-bold tabular">{fmt(last!)}</p>
              <p className="text-[0.6875rem] text-text-3">
                {d.dates.at(-1)}
                {prev !== null &&
                  ` · previous ${fmt(prev)} (${last! - prev >= 0 ? '+' : ''}${fmt(last! - prev)})`}
              </p>
            </div>
            <div className="ml-auto flex flex-wrap items-center gap-1 text-[0.6875rem]">
              {UNIT_OPTIONS.map((u) => (
                <button
                  key={u.key}
                  aria-pressed={u.key === units}
                  onClick={() => openSeries(d.id, u.key)}
                  className={`rounded-sm px-1.5 py-0.5 ${u.key === units ? 'bg-amber-500 font-semibold text-ink-900' : 'text-text-2 hover:bg-surface-2'}`}
                >
                  {u.label}
                </button>
              ))}
              <span className="mx-1 text-line-strong">|</span>
              {WINDOWS.map((w) => (
                <button
                  key={w.key}
                  aria-pressed={w.key === win}
                  onClick={() => setWin(w.key)}
                  className={`rounded-sm px-1.5 py-0.5 font-mono ${w.key === win ? 'bg-amber-500 font-semibold text-ink-900' : 'text-text-2 hover:bg-surface-2'}`}
                >
                  {w.key}
                </button>
              ))}
            </div>
          </div>
          <div className="mt-2">
            <LineChart
              lines={[{ name: d.id, color: 'var(--series-1)', points }]}
              format={(v) => fmt(v)}
              height={280}
              zeroLine={units !== 'lin'}
            />
          </div>
          {d.notes && (
            <p className="mt-2 max-w-3xl text-[0.6875rem] leading-relaxed text-text-3">{d.notes}</p>
          )}
        </div>
      ) : null}
    </ViewShell>
  );
}

// ── ECO ──────────────────────────────────────────────────────────────────────

function isoDay(d: Date): string {
  return d.toISOString().slice(0, 10);
}

/** Monday of the week containing `day`, as ISO, in UTC. */
export function mondayOf(day: string): string {
  const d = new Date(`${day}T00:00:00Z`);
  const shift = (d.getUTCDay() + 6) % 7;
  d.setUTCDate(d.getUTCDate() - shift);
  return isoDay(d);
}

export function addDays(day: string, n: number): string {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return isoDay(d);
}

const IMPORTANCE = [
  { key: 3, label: 'High' },
  { key: 2, label: 'Medium and high' },
  { key: 1, label: 'All' },
] as const;

function headlineText(h: NonNullable<ApiEconomicRelease['headline']>): string {
  const d = h.unit === '%' ? 2 : h.unit === 'index' ? 1 : 0;
  const v = (x: number) => `${fmt(x, d)}${h.unit === '%' ? '%' : ''}`;
  return `${h.label}: ${v(h.value)} (${h.date.slice(0, 7)})${h.previous !== null ? `, before ${v(h.previous)}` : ''}`;
}

/** ECO: US economic calendar from FRED, a week at a time. ECO from=2026-12-01 · ECO all=1 */
export function EcoView({ panel }: { panel: PanelState }) {
  const live = useLive();
  const mode = useDataMode((s) => s.mode);
  const open = useOpenElsewhere(panel.id);
  const today = isoDay(new Date());
  const [week, setWeek] = useState(() => mondayOf(panel.args.from ?? today));
  const [minImportance, setMin] = useState<1 | 2 | 3>(panel.args.all ? 1 : 2);
  const to = addDays(week, 6);

  const cal = useQuery({
    queryKey: ['eco', week, minImportance],
    queryFn: ({ signal }) =>
      macroApi.economicCalendar({ from: week, to, min_importance: minImportance }, signal),
    enabled: live,
    staleTime: 30 * 60_000,
    retry: false,
    placeholderData: (prev) => prev,
  });

  if (mode === 'sample') return <SampleEco />;
  if (!live) return <ViewLoading />;

  const rows = cal.data?.data ?? [];
  const days = [...new Set(rows.map((r) => r.date))];

  return (
    <ViewShell
      footer={
        <ViewFooter
          source="FRED release calendar"
          note="US releases · importance is KUBER's rating · figures are the latest published reading, not forecasts"
        />
      }
    >
      <div className="flex flex-wrap items-center gap-2 border-b border-line px-3 py-1.5 text-[0.75rem]">
        <button
          onClick={() => setWeek(addDays(week, -7))}
          aria-label="Previous week"
          className="px-1 text-text-2 hover:text-text"
        >
          ←
        </button>
        <span className="font-mono font-semibold">
          {week} to {to}
        </span>
        <button
          onClick={() => setWeek(addDays(week, 7))}
          aria-label="Next week"
          className="px-1 text-text-2 hover:text-text"
        >
          →
        </button>
        {week !== mondayOf(today) && (
          <button
            onClick={() => setWeek(mondayOf(today))}
            className="text-blue-600 hover:underline"
          >
            This week
          </button>
        )}
        <div role="radiogroup" aria-label="Importance" className="ml-auto flex gap-1">
          {IMPORTANCE.map((i) => (
            <button
              key={i.key}
              role="radio"
              aria-checked={minImportance === i.key}
              onClick={() => setMin(i.key)}
              className={`rounded-sm px-1.5 py-0.5 text-[0.6875rem] ${minImportance === i.key ? 'bg-amber-500 font-semibold text-ink-900' : 'text-text-2 hover:bg-surface-2'}`}
            >
              {i.label}
            </button>
          ))}
        </div>
      </div>
      {cal.isLoading ? (
        <ViewLoading />
      ) : cal.error ? (
        <ViewMessage tone="error">{errorText(cal.error)}</ViewMessage>
      ) : rows.length === 0 ? (
        <ViewMessage>No releases at this importance in this week.</ViewMessage>
      ) : (
        <table className="w-full text-[0.75rem]">
          <thead className="sr-only">
            <tr>
              <th scope="col">Release</th>
              <th scope="col">Importance</th>
              <th scope="col">Latest reading</th>
            </tr>
          </thead>
          {days.map((day) => (
            <tbody key={day}>
              <tr>
                <th
                  colSpan={3}
                  scope="rowgroup"
                  className={`bg-surface-2 px-3 py-1 text-left font-mono text-[0.6875rem] font-semibold ${day === today ? 'text-amber-text' : 'text-text-2'}`}
                >
                  {new Date(`${day}T00:00:00Z`).toLocaleDateString('en-GB', {
                    weekday: 'short',
                    day: 'numeric',
                    month: 'short',
                    timeZone: 'UTC',
                  })}
                  {day === today && ' · today'}
                  {day < today && ' · released'}
                </th>
              </tr>
              {rows
                .filter((r) => r.date === day)
                .map((r) => (
                  <tr
                    key={`${r.date}-${r.release_id}`}
                    onClick={() =>
                      r.headline &&
                      open(
                        `FRED id=${r.headline.series_id}${r.headline.units !== 'lin' ? ` units=${r.headline.units}` : ''}`,
                      )
                    }
                    className={`h-6 border-b border-line ${r.headline ? 'cursor-pointer hover:bg-amber-50' : ''}`}
                  >
                    <td className="px-3">{r.name}</td>
                    <td
                      className="w-14 px-2 text-amber-text"
                      aria-label={`Importance ${r.importance} of 3`}
                    >
                      {'●'.repeat(r.importance)}
                      <span className="text-line-strong">{'●'.repeat(3 - r.importance)}</span>
                    </td>
                    <td className="px-3 text-right font-mono text-text-2">
                      {r.headline ? headlineText(r.headline) : ''}
                    </td>
                  </tr>
                ))}
            </tbody>
          ))}
        </table>
      )}
    </ViewShell>
  );
}

// ── CBNK ─────────────────────────────────────────────────────────────────────

type CbnkSort = 'rate' | 'real' | 'name' | 'recent';

function moveOf(c: ApiCountryRates): number | null {
  const p = c.policy_rate;
  return p && p.previous !== null ? p.value - p.previous : null;
}

/** CBNK: policy rates around the world. CBNK sort=real */
export function CbnkView({ panel }: { panel: PanelState }) {
  const live = useLive();
  const open = useOpenElsewhere(panel.id);
  const [sort, setSort] = useState<CbnkSort>(
    (['rate', 'real', 'name', 'recent'] as const).find((s) => s === panel.args.sort) ?? 'rate',
  );
  const [filter, setFilter] = useState('');
  const res = useQuery({
    queryKey: ['rates-board'],
    queryFn: ({ signal }) => siteApi.rates(signal),
    enabled: live,
    staleTime: 60 * 60_000,
    retry: false,
  });

  const rows = useMemo(() => {
    const list = (res.data?.data.countries ?? []).filter(
      (c) => c.policy_rate && c.name.toLowerCase().includes(filter.toLowerCase()),
    );
    const by: Record<CbnkSort, (a: ApiCountryRates, b: ApiCountryRates) => number> = {
      rate: (a, b) => b.policy_rate!.value - a.policy_rate!.value,
      real: (a, b) => (b.real_policy_rate ?? -99) - (a.real_policy_rate ?? -99),
      name: (a, b) => a.name.localeCompare(b.name),
      recent: (a, b) => b.policy_rate!.date.localeCompare(a.policy_rate!.date),
    };
    return list.sort(by[sort]);
  }, [res.data, filter, sort]);

  if (!live) return <LiveOnly what="Central bank data" />;
  if (res.isLoading)
    return (
      <ViewMessage>
        Loading policy rates. The first load after the API starts reads about 150 FRED series and
        takes up to a minute; after that it is instant.
      </ViewMessage>
    );
  if (res.error) return <ViewMessage tone="error">{errorText(res.error)}</ViewMessage>;

  const cutting = rows.filter((c) => (moveOf(c) ?? 0) < 0).length;
  const hiking = rows.filter((c) => (moveOf(c) ?? 0) > 0).length;

  return (
    <ViewShell
      footer={
        <ViewFooter
          source="FRED (OECD MEI, central banks)"
          note={`${rows.length} central banks · ${cutting} lower and ${hiking} higher than the month before · real rate = policy minus CPI`}
        />
      }
    >
      <div className="flex flex-wrap items-center gap-2 border-b border-line px-3 py-1.5 text-[0.75rem]">
        <input
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          aria-label="Filter countries"
          placeholder="Filter country"
          className="h-6 w-36 rounded-sm border border-line bg-surface-2 px-1.5 focus:border-amber-500 focus:outline-none"
        />
        <div role="radiogroup" aria-label="Sort" className="ml-auto flex gap-1">
          {(
            [
              ['rate', 'Highest rate'],
              ['real', 'Highest real rate'],
              ['recent', 'Latest data'],
              ['name', 'Country'],
            ] as const
          ).map(([k, label]) => (
            <button
              key={k}
              role="radio"
              aria-checked={sort === k}
              onClick={() => setSort(k)}
              className={`rounded-sm px-1.5 py-0.5 text-[0.6875rem] ${sort === k ? 'bg-amber-500 font-semibold text-ink-900' : 'text-text-2 hover:bg-surface-2'}`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      <table className="w-full text-[0.75rem]">
        <thead className="sticky top-0 bg-surface">
          <tr className="border-b border-line text-[0.625rem] uppercase tracking-[0.06em] text-text-2">
            {[
              'Country',
              'Policy rate',
              'Vs prior month',
              'As of',
              'CPI y/y',
              'Real rate',
              '10Y yield',
              '2Y trend',
            ].map((h, i) => (
              <th
                key={h}
                scope="col"
                className={`px-3 py-1.5 font-semibold ${i === 0 ? 'text-left' : i === 7 ? 'hidden text-center md:table-cell' : 'text-right'}`}
              >
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="font-mono tabular">
          {rows.map((c, i) => {
            const mv = moveOf(c);
            const p = c.policy_rate!;
            return (
              <tr
                key={c.iso3}
                onClick={() => open(`ECST country=${c.iso3}`)}
                className={`h-6 cursor-pointer hover:bg-amber-50 ${i % 2 ? 'bg-surface-2' : ''}`}
              >
                <td className="px-3 font-sans font-semibold">{c.name}</td>
                <td className="px-3 text-right font-semibold">{fmt(p.value)}%</td>
                <td
                  className={`px-3 text-right ${mv === null || Math.abs(mv) < 0.005 ? 'text-text-3' : mv < 0 ? 'text-down' : 'text-up'}`}
                >
                  {mv === null
                    ? '—'
                    : Math.abs(mv) < 0.005
                      ? 'held'
                      : `${mv > 0 ? '▲ +' : '▼ '}${fmt(mv)}`}
                </td>
                <td className="px-3 text-right text-text-3">{p.date.slice(0, 7)}</td>
                <td className="px-3 text-right">
                  {c.cpi_yoy ? `${fmt(c.cpi_yoy.value, 1)}%` : '—'}
                </td>
                <td
                  className={`px-3 text-right ${c.real_policy_rate === null ? 'text-text-3' : c.real_policy_rate < 0 ? 'text-down' : ''}`}
                >
                  {c.real_policy_rate === null ? '—' : `${fmt(c.real_policy_rate)}`}
                </td>
                <td className="px-3 text-right">
                  {c.yield_10y ? `${fmt(c.yield_10y.value)}%` : '—'}
                </td>
                <td className="hidden px-3 text-center md:table-cell">
                  {p.values.length > 1 ? (
                    <Sparkline values={p.values} width={64} height={16} />
                  ) : (
                    '—'
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </ViewShell>
  );
}

// ── SPRD and FEAR: boards of FRED gauges ─────────────────────────────────────

interface Gauge {
  key: string;
  label: string;
  /** One FRED id, or two for a spread (first minus second). */
  ids: [string] | [string, string];
  unit: 'pp' | 'index' | 'pct';
  hint: string;
  /** For FEAR: a higher reading means more stress (true) or less (false). */
  stressUp?: boolean;
}

const SPRD_GAUGES: Gauge[] = [
  {
    key: '2s10s',
    label: 'US 10-year minus 2-year',
    ids: ['T10Y2Y'],
    unit: 'pp',
    hint: 'Below zero (inverted) has preceded most US recessions',
  },
  {
    key: '3m10y',
    label: 'US 10-year minus 3-month',
    ids: ['T10Y3M'],
    unit: 'pp',
    hint: "The Fed's preferred recession signal",
  },
  {
    key: 'inus',
    label: 'India 10-year minus US 10-year',
    ids: ['INDIRLTLT01STM', 'GS10'],
    unit: 'pp',
    hint: 'Monthly. A narrower gap makes Indian bonds less attractive to foreign money',
  },
  {
    key: 'mortgage',
    label: '30-year mortgage minus 10-year Treasury',
    ids: ['MORTGAGE30US', 'DGS10'],
    unit: 'pp',
    hint: 'Weekly. Wide when lenders price in risk or rate volatility',
  },
  {
    key: 'ig',
    label: 'Investment-grade corporate spread',
    ids: ['BAMLC0A0CM'],
    unit: 'pp',
    hint: 'Extra yield on high-quality company bonds over Treasuries',
  },
  {
    key: 'breakeven',
    label: '10-year breakeven inflation',
    ids: ['T10YIE'],
    unit: 'pct',
    hint: 'Inflation the bond market expects over ten years',
  },
];

const FEAR_GAUGES: Gauge[] = [
  {
    key: 'vix',
    label: 'VIX (S&P 500 implied volatility)',
    ids: ['VIXCLS'],
    unit: 'index',
    hint: 'Above 30 is fear, below 15 is calm',
    stressUp: true,
  },
  {
    key: 'hy',
    label: 'High-yield credit spread',
    ids: ['BAMLH0A0HYM2'],
    unit: 'pp',
    hint: 'Extra yield on junk bonds; widens when default fears rise',
    stressUp: true,
  },
  {
    key: 'stlfsi',
    label: 'St. Louis Fed Financial Stress Index',
    ids: ['STLFSI4'],
    unit: 'index',
    hint: 'Weekly. Zero is normal; above zero is more stress than usual',
    stressUp: true,
  },
  {
    key: 'nfci',
    label: 'Chicago Fed Financial Conditions',
    ids: ['NFCI'],
    unit: 'index',
    hint: 'Weekly. Above zero means tighter than average conditions',
    stressUp: true,
  },
  {
    key: 'usd',
    label: 'Broad US dollar index',
    ids: ['DTWEXBGS'],
    unit: 'index',
    hint: 'A fast-rising dollar tightens money for the rest of the world',
    stressUp: true,
  },
];

const BOARD_WINDOWS = [
  { key: '1Y', years: 1 },
  { key: '5Y', years: 5 },
  { key: '10Y', years: 10 },
] as const;
type BoardWindow = (typeof BOARD_WINDOWS)[number]['key'];

function gaugeValue(v: number | null, unit: Gauge['unit']): string {
  if (v === null || !Number.isFinite(v)) return '—';
  if (unit === 'index') return fmt(v, 2);
  return `${fmt(v, 2)}${unit === 'pct' ? '%' : ' pp'}`;
}

function gaugeChange(v: number | null, unit: Gauge['unit']): React.ReactNode {
  if (v === null || !Number.isFinite(v)) return <span className="text-text-3">—</span>;
  const tone = v > 0 ? 'text-up' : v < 0 ? 'text-down' : 'text-text-2';
  return (
    <span className={tone}>
      {v > 0 ? '+' : ''}
      {fmt(v, 2)}
      {unit === 'index' ? '' : unit === 'pct' ? ' pp' : ' pp'}
    </span>
  );
}

function GaugeBoard({
  panel,
  gauges,
  title,
  stress,
}: {
  panel: PanelState;
  gauges: Gauge[];
  title: string;
  stress?: boolean;
}) {
  const live = useLive();
  const run = useTerminal((s) => s.run);
  const ids = useMemo(() => [...new Set(gauges.flatMap((g) => g.ids))], [gauges]);
  const queries = useQueries({
    queries: ids.map((id) => ({
      queryKey: ['fred', id, 'lin'],
      queryFn: ({ signal }: { signal: AbortSignal }) => macroApi.fredSeries(id, 'lin', signal),
      enabled: live,
      staleTime: 30 * 60_000,
      retry: false,
    })),
  });
  const [selected, setSelected] = useState(gauges[0]!.key);
  const [win, setWin] = useState<BoardWindow>('5Y');

  const byId = new Map(ids.map((id, i) => [id, queries[i]?.data?.data]));
  const loading = queries.some((q) => q.isLoading);
  const rows = gauges.map((g) => {
    const parts = g.ids.map((id) => byId.get(id));
    let series: DatedSeries | null = null;
    if (parts.every(Boolean)) {
      const [a, b] = parts as { dates: string[]; values: number[] }[];
      series = b ? diffSeries(a!, b) : { dates: a!.dates, values: a!.values };
    }
    const last = series?.values.at(-1) ?? null;
    const ten = series ? lastYears(series, 10) : null;
    const pct = last !== null && ten ? percentileOf(ten.values, last) : null;
    return {
      g,
      series,
      last,
      date: series?.dates.at(-1) ?? null,
      m1: series && last !== null ? last - (valueAgo(series, 30) ?? NaN) : null,
      y1: series && last !== null ? last - (valueAgo(series, 365) ?? NaN) : null,
      pct,
      spark: series ? lastYears(series, 1).values : [],
    };
  });
  const failed = gauges.filter((g) => g.ids.some((id) => queries[ids.indexOf(id)]?.error));

  const chosen = rows.find((r) => r.g.key === selected) ?? rows[0]!;
  const points = useMemo(() => {
    if (!chosen.series) return [];
    const years = BOARD_WINDOWS.find((w) => w.key === win)!.years;
    const s = lastYears(chosen.series, years);
    return s.dates.map((t, i) => ({ time: t, value: s.values[i]! }));
  }, [chosen.series, win]);

  if (!live) return <LiveOnly what={title} />;
  if (loading && rows.every((r) => !r.series)) return <ViewLoading />;

  const scored = rows.filter((r) => r.g.stressUp !== undefined && r.pct !== null);
  const avg =
    scored.length > 0
      ? scored.reduce((s, r) => s + (r.g.stressUp ? r.pct! : 1 - r.pct!), 0) / scored.length
      : null;
  const asOf = rows
    .map((r) => r.date)
    .filter(Boolean)
    .sort()
    .at(-1);

  return (
    <ViewShell
      footer={
        <ViewFooter
          source="FRED, Federal Reserve Bank of St. Louis"
          {...(asOf ? { asOf } : {})}
          note="Percentile: where today sits in up to 10 years of history · pp = percentage points"
        />
      }
    >
      {stress && avg !== null && (
        <div className="flex items-baseline gap-3 border-b border-line px-3 py-2">
          <span className="text-[0.6875rem] text-text-2">Market stress</span>
          <span
            className={`text-[1.0625rem] font-semibold ${
              avg >= 0.85
                ? 'text-down'
                : avg >= 0.6
                  ? 'text-warn'
                  : avg < 0.25
                    ? 'text-up'
                    : 'text-text'
            }`}
          >
            {stressLevel(avg)}
          </span>
          <span className="font-mono text-[0.6875rem] text-text-3">
            average gauge at the {Math.round(avg * 100)}th percentile of its history (up to 10
            years)
          </span>
        </div>
      )}
      <table className="w-full text-[0.75rem]">
        <thead>
          <tr className="h-6 border-b border-line text-right text-[0.625rem] uppercase tracking-[0.06em] text-text-3">
            <th scope="col" className="px-3 text-left font-semibold">
              Gauge
            </th>
            <th scope="col" className="px-3 font-semibold">
              Latest
            </th>
            <th scope="col" className="px-3 font-semibold">
              1 month
            </th>
            <th scope="col" className="px-3 font-semibold">
              1 year
            </th>
            <th scope="col" className="px-3 font-semibold">
              Percentile
            </th>
            <th scope="col" className="px-3 font-semibold">
              <span className="sr-only">Past year</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr
              key={r.g.key}
              onClick={() => setSelected(r.g.key)}
              aria-selected={r.g.key === chosen.g.key}
              className={`h-7 cursor-pointer border-b border-line text-right hover:bg-surface-2 ${
                r.g.key === chosen.g.key ? 'bg-surface-2' : ''
              }`}
            >
              <td className="px-3 text-left">
                <span className="font-semibold text-text">{r.g.label}</span>
                <span className="block text-[0.6875rem] text-text-3">{r.g.hint}</span>
              </td>
              <td className="px-3 font-mono tabular">{gaugeValue(r.last, r.g.unit)}</td>
              <td className="px-3 font-mono tabular">{gaugeChange(r.m1, r.g.unit)}</td>
              <td className="px-3 font-mono tabular">{gaugeChange(r.y1, r.g.unit)}</td>
              <td className="px-3 font-mono tabular">
                {r.pct === null ? '—' : `${Math.round(r.pct * 100)}%`}
              </td>
              <td className="px-3">{r.spark.length > 1 && <Sparkline values={r.spark} />}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {failed.length > 0 && (
        <p className="px-3 py-1 text-[0.6875rem] text-warn">
          Not available right now: {failed.map((g) => g.label).join(', ')}.
        </p>
      )}

      <div className="flex items-center gap-3 px-3 pt-3">
        <SectionLabel>{chosen.g.label}</SectionLabel>
        <div className="ml-auto flex gap-0.5" role="radiogroup" aria-label="Window">
          {BOARD_WINDOWS.map((w) => (
            <button
              key={w.key}
              role="radio"
              aria-checked={win === w.key}
              onClick={() => setWin(w.key)}
              className={`rounded-sm px-1.5 py-0.5 font-mono text-[0.6875rem] font-semibold ${
                win === w.key ? 'bg-ink-900 text-white' : 'text-text-2 hover:bg-surface-2'
              }`}
            >
              {w.key}
            </button>
          ))}
        </div>
        {chosen.g.ids.length === 1 && (
          <button
            onClick={() => run(panel.id, `FRED id=${chosen.g.ids[0]}`)}
            className="text-[0.6875rem] text-blue-600 hover:underline"
          >
            Open in FRED
          </button>
        )}
      </div>
      {points.length > 1 ? (
        <LineChart
          lines={[{ name: chosen.g.label, color: 'var(--series-1)', points }]}
          height={220}
          zeroLine={chosen.g.unit === 'pp' || chosen.g.key === 'stlfsi' || chosen.g.key === 'nfci'}
        />
      ) : (
        <p className="px-3 pb-3 text-[0.6875rem] text-text-2">No data for this gauge.</p>
      )}
    </ViewShell>
  );
}

/** SPRD: yield-curve, credit and cross-country rate spreads, with history. */
export function SprdView({ panel }: { panel: PanelState }) {
  return <GaugeBoard panel={panel} gauges={SPRD_GAUGES} title="Rate spread data" />;
}

/** FEAR: risk gauges and a plain-language stress reading from where they sit historically. */
export function FearView({ panel }: { panel: PanelState }) {
  return <GaugeBoard panel={panel} gauges={FEAR_GAUGES} title="Risk gauge data" stress />;
}
