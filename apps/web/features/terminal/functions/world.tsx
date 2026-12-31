'use client';

import { formatCompact, formatNumber, formatPercent, type PanelState } from '@kuber/core';
import { SERIES_VARS } from '@kuber/ui';
import { formatIndicator } from '@/features/countries/catalog';
import type { Envelope } from '@/lib/api/client';
import {
  siteApi,
  type ApiCountryRates,
  type ApiHousingRow,
  type ApiRatePoint,
  type ApiTradeFlow,
} from '@/lib/api/site';
import { useQuery, type UseQueryResult } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { useDataMode } from '../data/mode';
import { LineChart, type LineSpec } from './line-chart';
import { FIELD, Kpis, Note, Open, Table, Td, Th, Toolbar } from './table';
import { CountryPick } from './trading';
import {
  ChangeText,
  errorText,
  KpiTile,
  LiveOnly,
  SectionLabel,
  Sparkline,
  useOpenElsewhere,
  ViewFooter,
  ViewLoading,
  ViewMessage,
  ViewShell,
} from './ui';

const HOUR = 60 * 60_000;

/** A live-only query, with the states every view here shares. */
function useLiveQuery<T>(
  key: unknown[],
  load: (s: AbortSignal) => Promise<Envelope<T>>,
  enabled = true,
) {
  const mode = useDataMode((s) => s.mode);
  const q: UseQueryResult<Envelope<T>> = useQuery({
    queryKey: ['world', ...key],
    queryFn: ({ signal }) => load(signal),
    enabled: mode === 'live' && enabled,
    staleTime: HOUR,
    retry: 1,
  });
  let wait: React.ReactNode = null;
  if (mode === 'sample') wait = <LiveOnly />;
  else if (q.error) wait = <ViewMessage tone="error">{errorText(q.error)}</ViewMessage>;
  else if (enabled && !q.data) wait = <ViewLoading />;
  const footer = (
    <ViewFooter
      source={q.data?.meta.source}
      asOf={q.data?.meta.as_of?.slice(0, 10)}
      note={q.data?.meta.note ?? undefined}
    />
  );
  return { data: q.data?.data, wait, footer };
}

/** Rows sorted by a clicked column; blanks always last. */
function useSort<T, K extends string>(
  rows: readonly T[],
  read: (row: T, key: K) => number | string | null | undefined,
  first: K,
) {
  const [key, setKey] = useState<K>(first);
  const [desc, setDesc] = useState(true);
  const sorted = [...rows].sort((a, b) => {
    const [x, y] = [read(a, key), read(b, key)];
    if (x == null || y == null) return x == null ? (y == null ? 0 : 1) : -1;
    const by = typeof x === 'string' ? x.localeCompare(String(y)) : x - Number(y);
    return desc ? -by : by;
  });
  const head = (k: K, label: string) => (
    <button
      aria-pressed={key === k}
      onClick={() => {
        setDesc(key === k ? !desc : k !== 'name');
        setKey(k);
      }}
      className={`uppercase hover:text-text ${key === k ? 'text-text' : ''}`}
    >
      {label}
      {key === k && (desc ? ' ▼' : ' ▲')}
    </button>
  );
  return { sorted, head };
}

const pct = (v: number | null | undefined) => (v == null ? '—' : <ChangeText pct={v} />);

// ── CMKT ─────────────────────────────────────────────────────────────────────

type MarketKey = 'name' | 'change_pct' | 'return_1m' | 'return_ytd' | 'return_1y';

export function CmktView({ panel }: { panel: PanelState }) {
  const open = useOpenElsewhere(panel.id);
  const { data, wait, footer } = useLiveQuery(['markets'], siteApi.worldMarkets);
  const { sorted, head } = useSort(
    data ?? [],
    (r, k: MarketKey) => r[k],
    'return_ytd' as MarketKey,
  );
  if (wait) return wait;
  return (
    <ViewShell footer={footer}>
      <Table
        head={
          <>
            <Th left>{head('name', 'Country')}</Th>
            <Th left>Fund</Th>
            <Th>Last, USD</Th>
            <Th>{head('change_pct', '1 day')}</Th>
            <Th>{head('return_1m', '1 month')}</Th>
            <Th>{head('return_ytd', 'This year')}</Th>
            <Th>{head('return_1y', '1 year')}</Th>
          </>
        }
      >
        {sorted.map((r) => (
          <tr key={r.iso3 + r.ticker} className="hover:bg-surface-2">
            <Td left>
              <Open onClick={() => open(`ECST country=${r.iso3}`)}>{r.name}</Open>
            </Td>
            <Td left>
              <Open onClick={() => open(`${r.ticker} US ETF GP`)}>
                <span className="font-mono" title={r.tracks}>
                  {r.ticker}
                </span>
              </Open>
            </Td>
            <Td>{formatNumber(r.last)}</Td>
            <Td>{pct(r.change_pct)}</Td>
            <Td>{pct(r.return_1m)}</Td>
            <Td>{pct(r.return_ytd)}</Td>
            <Td>{pct(r.return_1y)}</Td>
          </tr>
        ))}
      </Table>
      <Note>
        Each country is shown by a US-listed fund, so returns are in dollars and include currency
        moves.
      </Note>
    </ViewShell>
  );
}

// ── FXCA ─────────────────────────────────────────────────────────────────────

const MAJORS = 'USD EUR GBP JPY INR CNY CHF AUD CAD SGD HKD AED KRW BRL ZAR MXN SEK NZD'.split(' ');

export function FxcaView({ panel }: { panel: PanelState }) {
  const [amount, setAmount] = useState(panel.args.amount ?? '1000');
  const [base, setBase] = useState(panel.args.from?.toUpperCase() ?? 'USD');
  const [text, setText] = useState('');
  const { data, wait, footer } = useLiveQuery(['fx', 'USD'], (s) => siteApi.fx('USD', s));
  const rates = useMemo<Record<string, number>>(() => ({ ...data?.rates, USD: 1 }), [data]);
  if (wait) return wait;
  const codes = Object.keys(rates).sort();
  const want = text.trim().toUpperCase();
  const shown = want ? codes.filter((c) => c.startsWith(want)) : MAJORS.filter((c) => rates[c]);
  const n = Number(amount);
  const per = (c: string) => rates[c]! / (rates[base] ?? 1);
  return (
    <ViewShell footer={footer}>
      <Toolbar>
        <input
          aria-label="Amount"
          type="number"
          min={0}
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          className={`${FIELD} w-28`}
        />
        <select
          aria-label="From currency"
          value={base}
          onChange={(e) => setBase(e.target.value)}
          className={FIELD}
        >
          {codes.map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
        <input
          aria-label="Find a currency"
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={`Find one of ${codes.length}`}
          className={`${FIELD} w-32`}
        />
      </Toolbar>
      <Table
        head={
          <>
            <Th left>Currency</Th>
            <Th>Amount</Th>
            <Th>Per 1 {base}</Th>
            <Th>{base} per 1</Th>
          </>
        }
      >
        {shown
          .filter((c) => c !== base)
          .map((c) => (
            <tr key={c} className="hover:bg-surface-2">
              <Td left>
                <button
                  onClick={() => setBase(c)}
                  title={`Convert from ${c}`}
                  className="font-mono font-semibold text-blue-600 hover:underline"
                >
                  {c}
                </button>
              </Td>
              <Td className="font-semibold">
                {Number.isFinite(n)
                  ? formatNumber(n * per(c), { system: c === 'INR' ? 'indian' : 'intl' })
                  : '—'}
              </Td>
              <Td>{formatNumber(per(c), { decimals: 4 })}</Td>
              <Td>{formatNumber(1 / per(c), { decimals: 4 })}</Td>
            </tr>
          ))}
      </Table>
      <Note>Daily reference rates. A bank or card will charge more than this.</Note>
    </ViewShell>
  );
}

// ── WB ───────────────────────────────────────────────────────────────────────

type RateKey = 'name' | 'policy' | 'yield' | 'cpi' | 'real';
const readRate = (r: ApiCountryRates, k: RateKey) =>
  ({
    name: r.name,
    policy: r.policy_rate?.value,
    yield: r.yield_10y?.value,
    cpi: r.cpi_yoy?.value,
    real: r.real_policy_rate,
  })[k];

export function WbView({ panel }: { panel: PanelState }) {
  const open = useOpenElsewhere(panel.id);
  const { data, wait, footer } = useLiveQuery(['rates'], siteApi.rates);
  const rows = useMemo(
    () => (data?.countries ?? []).filter((c) => c.policy_rate || c.yield_10y || c.cpi_yoy),
    [data],
  );
  const { sorted, head } = useSort(rows, readRate, 'yield' as RateKey);
  if (wait) return wait;
  const cell = (p: ApiRatePoint | null) => (
    <Td>
      {p ? (
        <span title={`${p.label}, ${p.date}`}>
          {p.value.toFixed(2)}%
          <span className="ml-1 text-[0.625rem] text-text-3">
            {p.previous == null || p.previous === p.value ? '' : p.value > p.previous ? '▲' : '▼'}
          </span>
        </span>
      ) : (
        '—'
      )}
    </Td>
  );
  return (
    <ViewShell footer={footer}>
      <Table
        head={
          <>
            <Th left>{head('name', 'Country')}</Th>
            <Th>{head('policy', 'Policy rate')}</Th>
            <Th>{head('yield', '10-year yield')}</Th>
            <Th>{head('cpi', 'Inflation')}</Th>
            <Th>{head('real', 'Policy less inflation')}</Th>
            <Th>Yield trend</Th>
          </>
        }
      >
        {sorted.map((r) => (
          <tr key={r.iso3} className="hover:bg-surface-2">
            <Td left>
              <Open onClick={() => open(`ECST country=${r.iso3}`)}>{r.name}</Open>
            </Td>
            {cell(r.policy_rate)}
            {cell(r.yield_10y)}
            {cell(r.cpi_yoy)}
            <Td>{r.real_policy_rate == null ? '—' : `${r.real_policy_rate.toFixed(2)}%`}</Td>
            <Td>
              {r.yield_10y && <Sparkline values={r.yield_10y.values.slice(-36)} width={64} />}
            </Td>
          </tr>
        ))}
      </Table>
    </ViewShell>
  );
}

// ── WEO ──────────────────────────────────────────────────────────────────────

export function WeoView({ panel }: { panel: PanelState }) {
  const [country, setCountry] = useState(panel.args.country?.toUpperCase() ?? 'IND');
  const { data, wait, footer } = useLiveQuery(['outlook', country], (s) =>
    siteApi.countryOutlook(country, s),
  );
  const years = useMemo(() => {
    const all = new Set(data?.series.flatMap((s) => s.years) ?? []);
    const from = (data?.forecast_from ?? new Date().getFullYear()) - 3;
    return [...all].filter((y) => y >= from).sort((a, b) => a - b);
  }, [data]);
  return (
    <ViewShell footer={footer}>
      <Toolbar>
        <CountryPick value={country} onChange={setCountry} />
        {data?.vintage && <span className="text-text-3">Published {data.vintage}</span>}
      </Toolbar>
      {wait ??
        (data!.series.length ? (
          <>
            <Table
              head={
                <>
                  <Th left>Measure</Th>
                  {years.map((y) => (
                    <Th key={y}>
                      {y}
                      {data!.forecast_from && y >= data!.forecast_from ? 'f' : ''}
                    </Th>
                  ))}
                </>
              }
            >
              {data!.series.map((s) => (
                <tr key={s.code}>
                  <Td left>{s.label}</Td>
                  {years.map((y) => {
                    const i = s.years.indexOf(y);
                    return (
                      <Td key={y} className={s.is_forecast[i] ? 'bg-amber-50' : ''}>
                        {i < 0 ? '—' : formatIndicator(s.values[i], s.unit)}
                      </Td>
                    );
                  })}
                </tr>
              ))}
            </Table>
            <Note>Shaded years (f) are IMF forecasts, not results.</Note>
          </>
        ) : (
          <Note>The IMF publishes no outlook for this country.</Note>
        ))}
    </ViewShell>
  );
}

// ── HPI ──────────────────────────────────────────────────────────────────────

type HomeKey = 'name' | 'nominal_yoy' | 'real_yoy' | 'nominal_cagr_5y' | 'real_cagr_10y';
const point = (v: number | null) => (v == null ? '—' : <ChangeText pct={v / 100} decimals={1} />);

export function HpiView({ panel }: { panel: PanelState }) {
  const [country, setCountry] = useState<string | null>(panel.args.country?.toUpperCase() ?? null);
  return country ? (
    <HomeDetail code={country} onBack={() => setCountry(null)} />
  ) : (
    <HomeList onOpen={setCountry} />
  );
}

function HomeList({ onOpen }: { onOpen: (iso3: string) => void }) {
  const { data, wait, footer } = useLiveQuery(['housing'], siteApi.housing);
  const { sorted, head } = useSort(
    data ?? [],
    (r: ApiHousingRow, k: HomeKey) => r[k],
    'real_yoy' as HomeKey,
  );
  if (wait) return wait;
  return (
    <ViewShell footer={footer}>
      <Table
        head={
          <>
            <Th left>{head('name', 'Country')}</Th>
            <Th>{head('nominal_yoy', '1 year')}</Th>
            <Th>{head('real_yoy', 'After inflation')}</Th>
            <Th>{head('nominal_cagr_5y', '5 years, a year')}</Th>
            <Th>{head('real_cagr_10y', '10 years real, a year')}</Th>
            <Th>Trend</Th>
          </>
        }
      >
        {sorted.map((r) => (
          <tr key={r.iso3} className="hover:bg-surface-2">
            <Td left>
              <Open onClick={() => onOpen(r.iso3)}>{r.name}</Open>
              {r.coverage && <span className="text-text-3"> ({r.coverage})</span>}
            </Td>
            <Td>{point(r.nominal_yoy)}</Td>
            <Td>{point(r.real_yoy)}</Td>
            <Td>{point(r.nominal_cagr_5y)}</Td>
            <Td>{point(r.real_cagr_10y)}</Td>
            <Td>
              <Sparkline
                values={r.spark_nominal.filter((v): v is number => v !== null)}
                width={64}
              />
            </Td>
          </tr>
        ))}
      </Table>
    </ViewShell>
  );
}

function HomeDetail({ code, onBack }: { code: string; onBack: () => void }) {
  const { data, wait, footer } = useLiveQuery(['housing', code], (s) =>
    siteApi.countryHousing(code, s),
  );
  const lines = useMemo<LineSpec[]>(() => {
    if (!data) return [];
    const h = data.history;
    const line = (name: string, values: (number | null)[], i: number) => ({
      name,
      color: SERIES_VARS[i]!,
      points: h.dates.flatMap((time, k) => (values[k] == null ? [] : [{ time, value: values[k] }])),
    });
    return [line('Price', h.nominal, 0), line('After inflation', h.real, 1)];
  }, [data]);
  return (
    <ViewShell footer={footer}>
      <Toolbar>
        <Open onClick={onBack}>← All countries</Open>
        {data && <span className="font-semibold">{data.name}</span>}
      </Toolbar>
      {wait ?? (
        <>
          <Kpis>
            <KpiTile label="1 year" value={point(data!.nominal_yoy)} />
            <KpiTile label="1 year, after inflation" value={point(data!.real_yoy)} />
            <KpiTile label="5 years, a year" value={point(data!.nominal_cagr_5y)} />
            <KpiTile label="10 years, a year" value={point(data!.nominal_cagr_10y)} />
          </Kpis>
          <SectionLabel>House price index, 2010 = 100</SectionLabel>
          <LineChart lines={lines} />
        </>
      )}
    </ViewShell>
  );
}

// ── TRDE ─────────────────────────────────────────────────────────────────────

const usd = (v: number) => `$${formatCompact(v, { decimals: 1 })}`;
const part = (v: number | null) => formatPercent(v, { decimals: 1, signed: false });

export function TrdeView({ panel }: { panel: PanelState }) {
  const [country, setCountry] = useState(panel.args.country?.toUpperCase() ?? 'IND');
  const { data, wait, footer } = useLiveQuery(['trade', country], (s) =>
    siteApi.countryTrade(country, s),
  );
  return (
    <ViewShell footer={footer}>
      <Toolbar>
        <CountryPick value={country} onChange={setCountry} />
        {data && <span className="text-text-3">Goods, {data.year}</span>}
      </Toolbar>
      {wait ?? (
        <>
          <Kpis>
            <KpiTile label="Exports" value={usd(data!.exports.total)} />
            <KpiTile label="Imports" value={usd(data!.imports.total)} />
            <KpiTile
              label={data!.balance < 0 ? 'Deficit' : 'Surplus'}
              value={usd(Math.abs(data!.balance))}
            />
            <KpiTile label="Imports from China" value={part(data!.imports.share_china)} />
          </Kpis>
          <div className="grid @2xl:grid-cols-2">
            <Flow title="Exports" flow={data!.exports} onOpen={setCountry} />
            <Flow title="Imports" flow={data!.imports} onOpen={setCountry} />
          </div>
        </>
      )}
    </ViewShell>
  );
}

function Flow({
  title,
  flow,
  onOpen,
}: {
  title: string;
  flow: ApiTradeFlow;
  onOpen: (iso3: string) => void;
}) {
  const rows = (items: { id: string; name: React.ReactNode; value: number; share: number }[]) =>
    items.slice(0, 10).map((r) => (
      <tr key={r.id}>
        <Td left>{r.name}</Td>
        <Td>{usd(r.value)}</Td>
        <Td>{part(r.share)}</Td>
      </tr>
    ));
  const head = (label: string) => (
    <>
      <Th left>{label}</Th>
      <Th>Value</Th>
      <Th>Share</Th>
    </>
  );
  return (
    <div>
      <SectionLabel>{title}</SectionLabel>
      <Table head={head('Partner')}>
        {rows(
          flow.partners.map((p) => ({
            ...p,
            id: String(p.code),
            name: p.iso3 ? <Open onClick={() => onOpen(p.iso3!)}>{p.name}</Open> : p.name,
          })),
        )}
      </Table>
      <Table head={head('Product')}>{rows(flow.products.map((p) => ({ ...p, id: p.code })))}</Table>
    </div>
  );
}

// ── WEB ──────────────────────────────────────────────────────────────────────

export function WebView({ panel }: { panel: PanelState }) {
  const [draft, setDraft] = useState('');
  const [query, setQuery] = useState(panel.args.q?.replace(/[_+]/g, ' ').trim() ?? '');
  const { data, wait, footer } = useLiveQuery(
    ['web', query],
    (s) => siteApi.webSearch(query, s),
    query.length > 1,
  );
  return (
    <ViewShell footer={footer}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (draft.trim().length > 1) setQuery(draft.trim().slice(0, 300));
        }}
        className="flex gap-2 border-b border-line px-3 py-1.5"
      >
        <input
          aria-label="Search the web"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder={query || 'Search the web'}
          className={`${FIELD} min-w-0 flex-1`}
        />
        <button
          type="submit"
          className="h-6 rounded-sm bg-blue-600 px-2.5 text-[0.75rem] font-semibold text-white hover:bg-blue-700"
        >
          Search
        </button>
      </form>
      {wait ??
        (!data ? (
          <Note>Type a question or a company name. Or run WEB q=reserve_bank_rate_decision.</Note>
        ) : data.length ? (
          <ul>
            {data.map((r) => (
              <li key={r.url} className="border-b border-line px-3 py-2 text-[0.75rem]">
                {/^https?:/.test(r.url) ? (
                  <a
                    href={r.url}
                    target="_blank"
                    rel="noreferrer"
                    className="font-semibold text-blue-600 hover:underline"
                  >
                    {r.title}
                  </a>
                ) : (
                  <span className="font-semibold">{r.title}</span>
                )}
                <p className="font-mono text-[0.625rem] text-text-3">
                  {r.domain}
                  {r.published && ` · ${r.published.slice(0, 10)}`}
                  {r.trusted && ' · official or major source'}
                </p>
                {r.text && <p className="mt-0.5 line-clamp-3 text-text-2">{r.text}</p>}
              </li>
            ))}
          </ul>
        ) : (
          <Note>No pages found for “{query}”.</Note>
        ))}
    </ViewShell>
  );
}
