'use client';

import { formatCompact, formatNumber, formatPercent, type PanelState } from '@kuber/core';
import type { ApiCoin, ApiCountry, ApiIndicatorMeta } from '@/lib/api/client';
import { useMemo, useState } from 'react';
import { useCommodities, useCountries, useCountry, useCrypto } from '../data/hooks';
import { useDataMode } from '../data/mode';
import { LineChart, type LineSpec } from './line-chart';
import {
  ChangeText,
  KpiTile,
  RangeBar,
  SectionLabel,
  Sparkline,
  useOpenElsewhere,
  ViewFooter,
  ViewLoading,
  ViewMessage,
  ViewShell,
} from './ui';

const errorText = (err: unknown) => (err instanceof Error ? err.message : String(err));

function LiveOnly({ what }: { what: string }) {
  return (
    <ViewMessage>
      {what} comes from the KUBER API, which is offline. Start it (see README) or set SET → Market
      data to Auto.
    </ViewMessage>
  );
}

const usd = (v: number | null | undefined, decimals = 2) =>
  v == null ? '—' : `$${formatCompact(v, { decimals })}`;

function price(v: number | null): string {
  if (v === null) return '—';
  const decimals = v >= 1000 ? 0 : v >= 1 ? 2 : v >= 0.01 ? 4 : 8;
  return formatNumber(v, { decimals });
}

/** Percent values that arrive as percents (e.g. 1.25 meaning 1.25%). */
const PctCell = ({ v }: { v: number | null }) =>
  v === null ? <span className="text-text-3">—</span> : <ChangeText pct={v / 100} />;

// ── CRYP: crypto monitor ──────────────────────────────────────────────────────

const COIN_SORTS = [
  { key: 'rank', label: 'Market cap' },
  { key: 'change_24h', label: '24h %' },
  { key: 'change_7d', label: '7d %' },
  { key: 'volume_24h', label: 'Volume' },
  { key: 'ath_change', label: 'From ATH' },
] as const;
type CoinSort = (typeof COIN_SORTS)[number]['key'];

/** Coins we also hold daily history for (open GP on click). */
const HISTORY = new Set(['BTC', 'ETH', 'SOL', 'BNB', 'XRP']);

export function CrypView({ panel }: { panel: PanelState }) {
  const mode = useDataMode((s) => s.mode);
  const res = useCrypto();
  const open = useOpenElsewhere(panel.id);
  const [q, setQ] = useState('');
  const [sort, setSort] = useState<CoinSort>('rank');
  const [desc, setDesc] = useState(true);
  const [top, setTop] = useState<50 | 100 | 250>(100);

  const coins = useMemo(() => {
    const all: ApiCoin[] = res.data?.data.coins ?? [];
    const needle = q.trim().toLowerCase();
    const filtered = all
      .filter((c) => (c.rank ?? 9999) <= top)
      .filter(
        (c) =>
          !needle ||
          c.symbol.toLowerCase().includes(needle) ||
          (c.name ?? '').toLowerCase().includes(needle),
      );
    const key = (c: ApiCoin) => (sort === 'rank' ? -(c.rank ?? 9999) : (c[sort] ?? -Infinity));
    return [...filtered].sort((a, b) => (desc ? key(b) - key(a) : key(a) - key(b)));
  }, [res.data, q, sort, desc, top]);

  if (mode === 'sample') return <LiveOnly what="The crypto monitor" />;
  if (res.isLoading) return <ViewLoading />;
  if (res.error) return <ViewMessage tone="error">{errorText(res.error)}</ViewMessage>;
  const g = res.data!.data.global;
  const gainers = coins.filter((c) => (c.change_24h ?? 0) > 0).length;

  return (
    <ViewShell
      footer={
        <ViewFooter
          source={res.data?.meta.source}
          asOf={res.data?.meta.as_of?.slice(0, 16).replace('T', ' ')}
          note={res.data?.meta.note ?? undefined}
        />
      }
    >
      <div className="grid grid-cols-2 border-l border-line sm:grid-cols-3 lg:grid-cols-6">
        <KpiTile
          label="Total market cap"
          value={usd(g.total_market_cap)}
          sub={
            g.market_cap_change_24h != null ? (
              <ChangeText pct={g.market_cap_change_24h / 100} />
            ) : undefined
          }
        />
        <KpiTile label="24h volume" value={usd(g.total_volume)} />
        <KpiTile
          label="BTC dominance"
          value={g.btc_dominance == null ? '—' : `${g.btc_dominance.toFixed(1)}%`}
        />
        <KpiTile
          label="ETH dominance"
          value={g.eth_dominance == null ? '—' : `${g.eth_dominance.toFixed(1)}%`}
        />
        <KpiTile
          label="Active coins"
          value={
            g.active_cryptocurrencies == null
              ? '—'
              : formatNumber(g.active_cryptocurrencies, { decimals: 0 })
          }
        />
        <KpiTile label="Breadth (shown)" value={`${gainers} ▲ / ${coins.length - gainers} ▼`} />
      </div>
      <div className="flex flex-wrap items-center gap-3 border-b border-line px-3 py-1.5">
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search coin…"
          aria-label="Search coins"
          className="w-40 rounded-sm border border-line bg-surface px-2 py-0.5 font-mono text-[0.6875rem] outline-none focus:border-amber-500"
        />
        <label className="flex items-center gap-1 text-[0.6875rem] text-text-2">
          Sort
          <select
            value={sort}
            onChange={(e) => setSort(e.target.value as CoinSort)}
            className="rounded-sm border border-line bg-surface px-1 py-0.5 font-mono text-[0.6875rem]"
          >
            {COIN_SORTS.map((s) => (
              <option key={s.key} value={s.key}>
                {s.label}
              </option>
            ))}
          </select>
        </label>
        <button
          onClick={() => setDesc(!desc)}
          className="rounded-sm border border-line px-1.5 py-0.5 font-mono text-[0.6875rem]"
          aria-label="Toggle sort direction"
        >
          {desc ? '↓ desc' : '↑ asc'}
        </button>
        <div className="ml-auto flex gap-0.5">
          {([50, 100, 250] as const).map((n) => (
            <button
              key={n}
              aria-pressed={top === n}
              onClick={() => setTop(n)}
              className={`rounded-sm px-2 py-0.5 font-mono text-[0.6875rem] font-semibold ${top === n ? 'bg-ink-900 text-white' : 'text-text-2 hover:bg-surface-2'}`}
            >
              Top {n}
            </button>
          ))}
        </div>
      </div>
      <table className="w-full text-[0.75rem]">
        <thead className="sticky top-0 z-10 bg-surface">
          <tr className="border-b border-line text-[0.625rem] uppercase tracking-[0.06em] text-text-2">
            {[
              '#',
              'Coin',
              'Price',
              '1h',
              '24h',
              '7d',
              '30d',
              '1Y',
              'Market cap',
              'Volume 24h',
              'From ATH',
              '7 days',
            ].map((h, i) => (
              <th
                key={h}
                scope="col"
                className={`px-2 py-1.5 font-semibold ${i < 2 ? 'text-left' : i === 11 ? 'text-center' : 'text-right'} ${[3, 6, 7, 10].includes(i) ? 'hidden xl:table-cell' : ''}`}
              >
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="tabular font-mono">
          {coins.map((c, i) => (
            <tr
              key={c.id}
              onClick={() => HISTORY.has(c.symbol) && open(`${c.symbol}USD CRYPTO GP`)}
              title={HISTORY.has(c.symbol) ? 'Open price graph in linked panel' : undefined}
              className={`h-6 ${HISTORY.has(c.symbol) ? 'cursor-pointer' : ''} hover:bg-amber-50 ${i % 2 ? 'bg-surface-2' : ''}`}
            >
              <td className="px-2 text-text-3">{c.rank ?? '—'}</td>
              <td className="max-w-[12rem] px-2">
                <span className="flex items-center gap-1.5 truncate">
                  {c.image && (
                    <img
                      src={c.image}
                      alt=""
                      width={14}
                      height={14}
                      className="shrink-0 rounded-full"
                      loading="lazy"
                    />
                  )}
                  <span className="font-semibold">{c.symbol}</span>
                  <span className="truncate font-sans text-text-2">{c.name}</span>
                </span>
              </td>
              <td className="px-2 text-right">{price(c.price)}</td>
              <td className="hidden px-2 text-right xl:table-cell">
                <PctCell v={c.change_1h} />
              </td>
              <td className="px-2 text-right">
                <PctCell v={c.change_24h} />
              </td>
              <td className="px-2 text-right">
                <PctCell v={c.change_7d} />
              </td>
              <td className="hidden px-2 text-right xl:table-cell">
                <PctCell v={c.change_30d} />
              </td>
              <td className="hidden px-2 text-right xl:table-cell">
                <PctCell v={c.change_1y} />
              </td>
              <td className="px-2 text-right">{usd(c.market_cap)}</td>
              <td className="px-2 text-right">{usd(c.volume_24h)}</td>
              <td className="hidden px-2 text-right text-down xl:table-cell">
                {c.ath_change === null ? '—' : `${c.ath_change.toFixed(0)}%`}
              </td>
              <td className="px-2 text-center">
                {c.spark_7d.length > 1 && <Sparkline values={c.spark_7d} width={72} height={16} />}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </ViewShell>
  );
}

// ── GLCO: global commodities ──────────────────────────────────────────────────

export function GlcoView() {
  const mode = useDataMode((s) => s.mode);
  const res = useCommodities();
  const charts = useMemo(
    () =>
      (res.data?.data.items ?? []).map((c, i): LineSpec => ({
        name: c.name,
        color: i === 0 ? 'var(--series-1)' : 'var(--series-3)',
        points: c.dates.map((d, j) => ({ time: d, value: c.closes[j]! })),
      })),
    [res.data],
  );
  const fmt = useMemo(() => (v: number) => `$${formatNumber(v, { decimals: 2 })}`, []);

  if (mode === 'sample') return <LiveOnly what="Commodity data" />;
  if (res.isLoading) return <ViewLoading />;
  if (res.error) return <ViewMessage tone="error">{errorText(res.error)}</ViewMessage>;
  const d = res.data!.data;

  return (
    <ViewShell
      footer={
        <ViewFooter
          source={res.data?.meta.source}
          asOf={res.data?.meta.as_of?.slice(0, 10)}
          note={res.data?.meta.note ?? undefined}
        />
      }
    >
      <SectionLabel>Precious metals · USD per troy ounce</SectionLabel>
      <div className="grid grid-cols-2 border-l border-line lg:grid-cols-4">
        {d.items.map((c) => (
          <KpiTile
            key={c.key}
            label={c.name}
            value={`$${formatNumber(c.price, { decimals: 2 })}`}
            sub={
              <span className="flex flex-col gap-1">
                {c.change_pct !== null && <ChangeText pct={c.change_pct} />}
                <RangeBar low={c.low_52w} high={c.high_52w} value={c.price} />
              </span>
            }
          />
        ))}
        <KpiTile
          label="Gold / silver ratio"
          value={d.gold_silver_ratio == null ? '—' : d.gold_silver_ratio.toFixed(1)}
          sub={<span className="text-[0.625rem] text-text-3">oz of silver per oz of gold</span>}
        />
        <KpiTile
          label="1Y return · gold / silver"
          value={d.items
            .map((c) => (c.return_1y == null ? '—' : formatPercent(c.return_1y, { decimals: 1 })))
            .join(' / ')}
        />
      </div>
      {(d.gold_inr_10g != null || d.silver_inr_kg != null) && (
        <>
          <SectionLabel>
            India retail units (converted at USDINR {d.usdinr?.toFixed(2)})
          </SectionLabel>
          <div className="grid grid-cols-2 border-l border-line lg:grid-cols-4">
            <KpiTile
              label="Gold ₹ / 10 g"
              value={
                d.gold_inr_10g == null
                  ? '—'
                  : `₹${formatNumber(d.gold_inr_10g, { decimals: 0, system: 'indian' })}`
              }
              sub={<span className="text-[0.625rem] text-text-3">ex-duty, ex-GST</span>}
            />
            <KpiTile
              label="Silver ₹ / kg"
              value={
                d.silver_inr_kg == null
                  ? '—'
                  : `₹${formatNumber(d.silver_inr_kg, { decimals: 0, system: 'indian' })}`
              }
              sub={<span className="text-[0.625rem] text-text-3">ex-duty, ex-GST</span>}
            />
          </div>
        </>
      )}
      {charts.map((line) => (
        <div key={line.name}>
          <SectionLabel>{line.name} · 1 year</SectionLabel>
          <LineChart lines={[line]} format={fmt} height={200} />
        </div>
      ))}
      <SectionLabel>Proxies &amp; coverage</SectionLabel>
      <ul className="list-disc space-y-1 px-8 pb-3 text-[0.75rem] text-text-2">
        {d.items.map((c) => (
          <li key={c.key}>
            {c.name}: {c.proxy}
          </li>
        ))}
        <li>
          Crude oil, natural gas, copper and agriculture need a market-data key (Twelve Data) and
          arrive with it.
        </li>
      </ul>
    </ViewShell>
  );
}

// ── ECST: country economic statistics ─────────────────────────────────────────

function formatIndicator(v: number | null | undefined, unit: string): string {
  if (v == null) return '—';
  switch (unit) {
    case 'usd':
      return `$${formatCompact(v, { decimals: 2 })}`;
    case 'pct':
      return `${v.toFixed(1)}%`;
    case 'count':
      return formatCompact(v, { decimals: 1 });
    case 'score':
      return `${v >= 0 ? '+' : ''}${v.toFixed(2)}`;
    default:
      return v.toFixed(1);
  }
}

function tone(
  v: number | null | undefined,
  meta: Pick<ApiIndicatorMeta, 'better' | 'unit' | 'key'>,
): string {
  if (v == null || meta.better === 'neutral') return '';
  // Only colour indicators with a meaningful zero/threshold.
  const t =
    meta.unit === 'score' || ['gdp_growth', 'current_account'].includes(meta.key) ? 0 : null;
  if (t === null) return '';
  const good = meta.better === 'higher' ? v > t : v < t;
  return good ? 'text-up' : 'text-down';
}

function flag(iso2: string) {
  return `https://flagcdn.com/w40/${iso2.toLowerCase()}.png`;
}

export function EcstView({ panel }: { panel: PanelState }) {
  const mode = useDataMode((s) => s.mode);
  const [selected, setSelected] = useState<string | null>(
    panel.args.country?.toUpperCase() ?? null,
  );
  if (mode === 'sample') return <LiveOnly what="Country statistics" />;
  return selected ? (
    <CountryDetail code={selected} onBack={() => setSelected(null)} />
  ) : (
    <CountryList onOpen={setSelected} />
  );
}

function CountryList({ onOpen }: { onOpen: (iso3: string) => void }) {
  const res = useCountries();
  const [q, setQ] = useState('');
  const [region, setRegion] = useState('');
  const [income, setIncome] = useState('');
  const [sort, setSort] = useState('gdp');
  const [desc, setDesc] = useState(true);

  const all: ApiCountry[] = useMemo(() => res.data?.data ?? [], [res.data]);
  const indicators = res.data?.indicators ?? [];
  const regions = useMemo(
    () => [...new Set(all.map((c) => c.region).filter(Boolean))].sort() as string[],
    [all],
  );
  const incomes = useMemo(
    () => [...new Set(all.map((c) => c.income_level).filter(Boolean))].sort() as string[],
    [all],
  );
  const rows = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const filtered = all.filter(
      (c) =>
        (!region || c.region === region) &&
        (!income || c.income_level === income) &&
        (!needle ||
          c.name.toLowerCase().includes(needle) ||
          c.iso3.toLowerCase() === needle ||
          c.iso2.toLowerCase() === needle),
    );
    const key = (c: ApiCountry) => (sort === 'name' ? 0 : (c.latest[sort]?.value ?? null));
    return [...filtered].sort((a, b) => {
      if (sort === 'name')
        return desc ? b.name.localeCompare(a.name) : a.name.localeCompare(b.name);
      const ka = key(a);
      const kb = key(b);
      if (ka === null) return 1;
      if (kb === null) return -1;
      return desc ? kb - ka : ka - kb;
    });
  }, [all, q, region, income, sort, desc]);

  if (res.isLoading) return <ViewLoading />;
  if (res.error) return <ViewMessage tone="error">{errorText(res.error)}</ViewMessage>;
  if (all.length === 0)
    return (
      <ViewMessage>No countries loaded yet. Run: python -m kuber_ingest countries</ViewMessage>
    );
  const cols = indicators.filter((i) =>
    [
      'gdp',
      'gdp_growth',
      'gdp_per_capita',
      'inflation',
      'unemployment',
      'govt_debt',
      'current_account',
      'population',
      'fdi_inflows',
      'rule_of_law',
    ].includes(i.key),
  );
  const sortBy = (key: string) => {
    if (sort === key) setDesc(!desc);
    else {
      setSort(key);
      setDesc(key !== 'name');
    }
  };
  const select = 'rounded-sm border border-line bg-surface px-1 py-0.5 text-[0.6875rem]';

  return (
    <ViewShell
      footer={
        <ViewFooter
          source={res.data?.meta.source}
          note={`${rows.length} of ${all.length} economies · latest available year per indicator · click a country for its full profile`}
        />
      }
    >
      <div className="flex flex-wrap items-center gap-2 border-b border-line px-3 py-1.5">
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Country or ISO code…"
          aria-label="Search countries"
          className="w-44 rounded-sm border border-line bg-surface px-2 py-0.5 font-mono text-[0.6875rem] outline-none focus:border-amber-500"
        />
        <select
          value={region}
          onChange={(e) => setRegion(e.target.value)}
          aria-label="Region"
          className={select}
        >
          <option value="">All regions</option>
          {regions.map((r) => (
            <option key={r}>{r}</option>
          ))}
        </select>
        <select
          value={income}
          onChange={(e) => setIncome(e.target.value)}
          aria-label="Income group"
          className={select}
        >
          <option value="">All income groups</option>
          {incomes.map((r) => (
            <option key={r}>{r}</option>
          ))}
        </select>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-[0.75rem]">
          <thead className="sticky top-0 z-10 bg-surface">
            <tr className="border-b border-line text-[0.625rem] uppercase tracking-[0.06em] text-text-2">
              <th scope="col" className="px-2 py-1.5 text-left font-semibold">
                <button onClick={() => sortBy('name')}>
                  Country {sort === 'name' ? (desc ? '↓' : '↑') : ''}
                </button>
              </th>
              <th scope="col" className="hidden px-2 py-1.5 text-left font-semibold lg:table-cell">
                Region
              </th>
              {cols.map((c) => (
                <th
                  key={c.key}
                  scope="col"
                  className="whitespace-nowrap px-2 py-1.5 text-right font-semibold"
                >
                  <button onClick={() => sortBy(c.key)} title={c.label}>
                    {c.label
                      .replace(/ \(.*\)$/, '')
                      .replace('Central government debt', 'Govt debt')}
                    {sort === c.key ? (desc ? ' ↓' : ' ↑') : ''}
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="tabular font-mono">
            {rows.map((c, i) => (
              <tr
                key={c.iso3}
                onClick={() => onOpen(c.iso3)}
                className={`h-6 cursor-pointer hover:bg-amber-50 ${i % 2 ? 'bg-surface-2' : ''}`}
              >
                <td className="whitespace-nowrap px-2 font-sans font-semibold">
                  <img
                    src={flag(c.iso2)}
                    alt=""
                    width={16}
                    height={11}
                    className="mr-1.5 inline-block align-[-1px]"
                    loading="lazy"
                  />
                  {c.name}
                </td>
                <td className="hidden max-w-[10rem] truncate px-2 font-sans text-text-2 lg:table-cell">
                  {c.region}
                </td>
                {cols.map((col) => {
                  const v = c.latest[col.key];
                  return (
                    <td
                      key={col.key}
                      className={`whitespace-nowrap px-2 text-right ${tone(v?.value, col)}`}
                      title={v ? `${col.label}, ${v.year}` : undefined}
                    >
                      {formatIndicator(v?.value, col.unit)}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </ViewShell>
  );
}

function CountryDetail({ code, onBack }: { code: string; onBack: () => void }) {
  const res = useCountry(code);
  const [category, setCategory] = useState<string | null>(null);
  const [chartKey, setChartKey] = useState('gdp_growth');

  const d = res.data?.data;
  const chart = useMemo((): LineSpec[] => {
    const s = d?.series.find((x) => x.key === chartKey);
    if (!s || s.years.length === 0) return [];
    return [
      {
        name: s.label,
        color: 'var(--series-2)',
        points: s.years.map((y, i) => ({ time: `${y}-12-31`, value: s.values[i]! })),
      },
    ];
  }, [d, chartKey]);
  const unit = d?.series.find((x) => x.key === chartKey)?.unit ?? '';
  const fmt = useMemo(() => (v: number) => formatIndicator(v, unit), [unit]);

  if (res.isLoading) return <ViewLoading />;
  if (res.error) return <ViewMessage tone="error">{errorText(res.error)}</ViewMessage>;
  if (!d) return null;
  const cat = category ?? d.categories[0]!;
  const latest = (key: string) => {
    const s = d.series.find((x) => x.key === key);
    return s && s.values.length ? { v: s.values.at(-1)!, y: s.years.at(-1)!, unit: s.unit } : null;
  };
  const headline = [
    'gdp',
    'gdp_growth',
    'gdp_per_capita',
    'inflation',
    'unemployment',
    'population',
    'govt_debt',
    'current_account',
  ];

  return (
    <ViewShell
      footer={<ViewFooter source={res.data?.meta.source} note={res.data?.meta.note ?? undefined} />}
    >
      <div className="flex flex-wrap items-center gap-3 border-b border-line px-3 py-2">
        <button
          onClick={onBack}
          className="rounded-sm border border-line px-1.5 py-0.5 font-mono text-[0.6875rem] hover:bg-surface-2"
        >
          ← All countries
        </button>
        <img src={flag(d.iso2)} alt="" width={28} height={19} />
        <h2 className="text-[1.125rem] font-bold">{d.name}</h2>
        <span className="font-mono text-[0.6875rem] text-text-2">
          {d.iso3} · {d.region} · {d.income_level} · Capital {d.capital}
        </span>
        {d.securities_listed > 0 && (
          <span className="ml-auto font-mono text-[0.6875rem] text-text-2">
            {formatNumber(d.securities_listed, { decimals: 0 })} securities in KUBER
          </span>
        )}
      </div>
      <div className="grid grid-cols-2 border-l border-line sm:grid-cols-4">
        {headline.map((k) => {
          const l = latest(k);
          const meta = d.series.find((x) => x.key === k);
          return (
            <KpiTile
              key={k}
              label={meta?.label ?? k}
              value={
                <span className={l && meta ? tone(l.v, meta) : ''}>
                  {formatIndicator(l?.v, l?.unit ?? '')}
                </span>
              }
              sub={l ? <span className="text-[0.625rem] text-text-3">{l.y}</span> : undefined}
            />
          );
        })}
      </div>
      <SectionLabel>
        {d.series.find((x) => x.key === chartKey)?.label ?? ''} · history (click any row below)
      </SectionLabel>
      <LineChart lines={chart} format={fmt} height={180} />
      <div className="flex flex-wrap gap-0.5 border-y border-line px-3 py-1.5" role="tablist">
        {d.categories.map((c) => (
          <button
            key={c}
            role="tab"
            aria-selected={cat === c}
            onClick={() => setCategory(c)}
            className={`rounded-sm px-2 py-0.5 text-[0.6875rem] font-semibold ${cat === c ? 'bg-ink-900 text-white' : 'text-text-2 hover:bg-surface-2'}`}
          >
            {c}
          </button>
        ))}
      </div>
      <table className="w-full text-[0.75rem]">
        <thead>
          <tr className="border-b border-line text-[0.625rem] uppercase tracking-[0.06em] text-text-2">
            {['Indicator', 'Latest', 'Year', '5 years earlier', 'Trend'].map((h, i) => (
              <th
                key={h}
                scope="col"
                className={`px-3 py-1.5 font-semibold ${i === 0 ? 'text-left' : i === 4 ? 'text-center' : 'text-right'}`}
              >
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="tabular font-mono">
          {d.series
            .filter((s) => s.category === cat)
            .map((s, i) => {
              const last = s.values.at(-1);
              const year = s.years.at(-1);
              const idx = year !== undefined ? s.years.indexOf(year - 5) : -1;
              const earlier = idx >= 0 ? s.values[idx] : undefined;
              return (
                <tr
                  key={s.key}
                  onClick={() => setChartKey(s.key)}
                  className={`h-6 cursor-pointer hover:bg-amber-50 ${s.key === chartKey ? 'bg-amber-50' : i % 2 ? 'bg-surface-2' : ''}`}
                >
                  <th scope="row" className="px-3 text-left font-sans font-normal">
                    {s.label}
                  </th>
                  <td className={`px-3 text-right ${tone(last, s)}`}>
                    {formatIndicator(last, s.unit)}
                  </td>
                  <td className="px-3 text-right text-text-2">{year ?? '—'}</td>
                  <td className="px-3 text-right text-text-2">
                    {formatIndicator(earlier, s.unit)}
                  </td>
                  <td className="px-3 text-center">
                    {s.values.length > 2 ? (
                      <Sparkline values={s.values.slice(-15)} width={80} height={16} />
                    ) : (
                      <span className="text-text-3">—</span>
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
