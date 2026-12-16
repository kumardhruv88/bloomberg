'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useDeferredValue, useMemo, useState } from 'react';
import type { ApiCountry } from '@/lib/api/client';
import {
  INCOME_ORDER,
  INDICATORS,
  SOURCE_WB,
  formatIndicator,
  indicator,
  ordinal,
  regionShort,
} from './catalog';
import { errorText, useCountryRecords } from './data';
import { distribution, percentile, worldRank, type Distribution } from './score';
import { Chip, Flag, HeroFrame, Quiet, Segmented, Skeleton, Source, WRAP, cx } from './ui';
import { WorldMap } from './world-map';

type View = 'grid' | 'table' | 'map';

const CARD_STATS = ['gdp_growth', 'inflation', 'gdp_per_capita'];
const TABLE_COLS = [
  'gdp',
  'gdp_growth',
  'gdp_per_capita',
  'inflation',
  'unemployment',
  'govt_debt',
];

/** leaf / coral / neutral text class for how favourable a value is among countries */
export function toneFor(key: string, v: number | null | undefined, dist: Distribution | undefined) {
  const meta = indicator(key);
  if (v == null || !dist || meta.better === 'neutral') return 'text-site-ink';
  let p = percentile(dist, v);
  if (key === 'inflation') {
    // favourable near 2–3%, not merely low
    return v > 8 || v < -1
      ? 'text-site-coral'
      : v <= 4 && v >= 0
        ? 'text-site-leaf'
        : 'text-site-ink';
  }
  if (meta.better === 'lower') p = 100 - p;
  return p >= 65 ? 'text-site-leaf' : p <= 30 ? 'text-site-coral' : 'text-site-ink';
}

export function CountriesIndex() {
  const router = useRouter();
  const { countries, keys, meta, isLoading, error } = useCountryRecords();
  const [q, setQ] = useState('');
  const query = useDeferredValue(q);
  const [region, setRegion] = useState<string | null>(null);
  const [income, setIncome] = useState<string | null>(null);
  const [sortKey, setSortKey] = useState('gdp');
  const [desc, setDesc] = useState(true);
  const [view, setView] = useState<View>('grid');

  const regions = useMemo(
    () => [...new Set(countries.map((c) => c.region).filter(Boolean) as string[])].sort(),
    [countries],
  );
  const incomes = useMemo(
    () =>
      INCOME_ORDER.filter((i) => countries.some((c) => c.income_level === i)).concat(
        [...new Set(countries.map((c) => c.income_level).filter(Boolean) as string[])].filter(
          (i) => !INCOME_ORDER.includes(i),
        ),
      ),
    [countries],
  );

  const sortable = useMemo(() => INDICATORS.filter((i) => keys.has(i.key)), [keys]);

  const dists = useMemo(() => {
    const m = new Map<string, Distribution>();
    const all = new Set([...CARD_STATS, ...TABLE_COLS, sortKey]);
    all.forEach((k) => m.set(k, distribution(countries.map((c) => c.latest?.[k]?.value))));
    return m;
  }, [countries, sortKey]);

  const sortMeta = indicator(sortKey);
  const rankOf = (c: ApiCountry) =>
    worldRank(
      dists.get(sortKey)!,
      c.latest?.[sortKey]?.value,
      sortMeta.better === 'lower' ? 'lower' : 'higher',
    );

  const shown = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const list = countries.filter(
      (c) =>
        (!region || c.region === region) &&
        (!income || c.income_level === income) &&
        (!needle ||
          c.name.toLowerCase().includes(needle) ||
          c.iso3.toLowerCase() === needle ||
          c.iso2.toLowerCase() === needle ||
          (c.capital ?? '').toLowerCase().includes(needle)),
    );
    const val = (c: ApiCountry) => c.latest?.[sortKey]?.value;
    return list.sort((a, b) => {
      const va = val(a);
      const vb = val(b);
      if (va == null && vb == null) return a.name.localeCompare(b.name);
      if (va == null) return 1;
      if (vb == null) return -1;
      return desc ? vb - va : va - vb;
    });
  }, [countries, query, region, income, sortKey, desc]);

  const mapValues = useMemo(() => {
    const o: Record<string, number> = {};
    shown.forEach((c) => {
      const v = c.latest?.[sortKey]?.value;
      if (v != null) o[c.iso3] = v;
    });
    return o;
  }, [shown, sortKey]);

  return (
    <div>
      <HeroFrame>
        <div className={cx(WRAP, 'pb-16 pt-10 sm:pt-16')}>
          <span className="pill-live animate-rise">
            <i className="h-[7px] w-[7px] rounded-full bg-site-go" aria-hidden />
            Country encyclopedia
          </span>
          <h1 className="animate-rise mt-6 max-w-4xl text-[2.75rem] text-site-ink [animation-delay:80ms] sm:text-[4.5rem]">
            Every economy, in plain numbers.
          </h1>
          <p className="animate-rise mt-6 max-w-2xl text-[1.0625rem] leading-[1.7] text-site-ink-muted [animation-delay:160ms]">
            {countries.length || 217} countries with official World Bank data on growth, prices,
            jobs, trade, markets and governance. Open any one for its full profile, live market and
            an honest verdict.
          </p>
          <div className="animate-rise relative mt-9 max-w-xl [animation-delay:240ms]">
            <svg
              className="pointer-events-none absolute left-5 top-1/2 h-5 w-5 -translate-y-1/2 text-site-ink-faint"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth={1.8}
              aria-hidden
            >
              <circle cx="11" cy="11" r="7" />
              <path d="m20 20-3.5-3.5" strokeLinecap="round" />
            </svg>
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search a country, capital or code"
              aria-label="Search countries"
              className="glass h-14 w-full rounded-full pl-13 pr-5 text-base text-site-ink outline-none transition-shadow duration-300 placeholder:text-site-ink-faint focus:ring-2 focus:ring-site-leaf-line"
              style={{ paddingLeft: '3.25rem' }}
            />
          </div>
        </div>
      </HeroFrame>

      <section className={cx(WRAP, 'py-10')}>
        <div className="flex flex-col gap-5">
          <div className="flex flex-wrap items-center gap-2" aria-label="Filter by region">
            <span className="mr-1 text-sm text-site-ink-faint">Region</span>
            <Chip on={!region} onClick={() => setRegion(null)}>
              All
            </Chip>
            {regions.map((r) => (
              <Chip key={r} on={region === r} onClick={() => setRegion(region === r ? null : r)}>
                {regionShort(r)}
              </Chip>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-2" aria-label="Filter by income">
            <span className="mr-1 text-sm text-site-ink-faint">Income</span>
            <Chip on={!income} onClick={() => setIncome(null)}>
              All
            </Chip>
            {incomes.map((r) => (
              <Chip key={r} on={income === r} onClick={() => setIncome(income === r ? null : r)}>
                {r.replace(' income', '')}
              </Chip>
            ))}
          </div>
          <div className="flex flex-wrap items-center justify-between gap-4 border-t border-site-hairline pt-5">
            <div className="flex flex-wrap items-center gap-3">
              <label className="flex items-center gap-2 text-sm text-site-ink-muted">
                Sort by
                <select
                  value={sortKey}
                  onChange={(e) => {
                    setSortKey(e.target.value);
                    setDesc(indicator(e.target.value).better !== 'lower');
                  }}
                  className="h-10 rounded-[10px] border border-site-hairline bg-site-surface px-3 text-sm text-site-ink shadow-btn outline-none focus:border-site-leaf-line"
                >
                  {(sortable.length ? sortable : INDICATORS.slice(0, 6)).map((i) => (
                    <option key={i.key} value={i.key}>
                      {i.label}
                    </option>
                  ))}
                </select>
              </label>
              <button
                type="button"
                onClick={() => setDesc(!desc)}
                className="h-10 rounded-[10px] border border-site-hairline bg-site-surface px-4 text-sm text-site-ink-muted shadow-btn transition-colors hover:text-site-ink"
              >
                {desc ? 'Highest first' : 'Lowest first'}
              </button>
              <span className="text-sm text-site-ink-faint tabular">
                {shown.length} {shown.length === 1 ? 'country' : 'countries'}
              </span>
            </div>
            <Segmented
              label="View"
              value={view}
              onChange={setView}
              options={[
                { value: 'grid', label: 'Cards' },
                { value: 'table', label: 'Table' },
                { value: 'map', label: 'Map' },
              ]}
            />
          </div>
        </div>

        <div className="mt-8">
          {isLoading && (
            <p role="status" className="sr-only">
              Loading countries
            </p>
          )}
          {isLoading ? (
            <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {Array.from({ length: 9 }, (_, i) => (
                <Skeleton key={i} className="h-[214px] rounded-panel" />
              ))}
            </div>
          ) : error ? (
            <Quiet>
              Country data is unavailable right now ({errorText(error)}). Check that the KUBER API
              is running, then reload.
            </Quiet>
          ) : shown.length === 0 ? (
            <Quiet>No country matches those filters. Clear a filter or try another name.</Quiet>
          ) : view === 'map' ? (
            <div className="rounded-card border border-site-hairline bg-site-surface p-4 shadow-card sm:p-6">
              <div className="mb-2 flex items-baseline justify-between gap-4 px-1">
                <h2 className="text-xl text-site-ink">{sortMeta.label}</h2>
                <p className="text-sm text-site-ink-faint">Click a country to open its profile</p>
              </div>
              <WorldMap
                values={mapValues}
                format={(v) => formatIndicator(v, sortMeta.unit)}
                better={sortMeta.better}
                onSelect={(iso3) => router.push(`/countries/${iso3}`)}
                height={520}
              />
            </div>
          ) : view === 'grid' ? (
            <ul className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {shown.map((c, i) => (
                <li key={c.iso3} data-reveal style={{ ['--i' as string]: i % 6 }}>
                  <CountryCard c={c} sortKey={sortKey} rank={rankOf(c)} dists={dists} />
                </li>
              ))}
            </ul>
          ) : (
            <CountryTable rows={shown} sortKey={sortKey} rankOf={rankOf} dists={dists} />
          )}
        </div>
        <Source className="mt-8">
          Source: {meta?.source ?? SOURCE_WB}. Latest available year shown per indicator; ranks are
          among countries that report it.
        </Source>
      </section>
    </div>
  );
}

function CountryCard({
  c,
  sortKey,
  rank,
  dists,
}: {
  c: ApiCountry;
  sortKey: string;
  rank: { rank: number; of: number } | null;
  dists: Map<string, Distribution>;
}) {
  const stats = [sortKey, ...CARD_STATS.filter((k) => k !== sortKey)].slice(0, 3);
  return (
    <Link
      href={`/countries/${c.iso3}`}
      onPointerMove={(e) => {
        const r = e.currentTarget.getBoundingClientRect();
        e.currentTarget.style.setProperty('--gx', `${e.clientX - r.left}px`);
        e.currentTarget.style.setProperty('--gy', `${e.clientY - r.top}px`);
      }}
      className="group relative isolate flex h-full flex-col overflow-hidden rounded-panel border border-white/90 bg-white/[0.84] p-6 shadow-card transition-[translate,box-shadow] duration-500 ease-settle hover:-translate-y-1 hover:shadow-card-hover"
    >
      <span
        aria-hidden
        className="pointer-events-none absolute inset-0 -z-10 opacity-0 transition-opacity duration-300 group-hover:opacity-100"
        style={{
          background:
            'radial-gradient(260px circle at var(--gx, 50%) var(--gy, 50%), rgba(79,214,114,0.16), transparent 65%)',
        }}
      />
      <span
        aria-hidden
        className="bg-go-line pointer-events-none absolute inset-x-0 bottom-0 h-[2px] origin-left scale-x-0 transition-transform duration-[600ms] ease-out-expo group-hover:scale-x-100"
      />
      <div className="flex items-start gap-4">
        <Flag iso2={c.iso2} name={c.name} size="lg" />
        <div className="min-w-0 flex-1">
          <h3 className="truncate text-[1.375rem] leading-tight text-site-ink">{c.name}</h3>
          <p className="mt-1 truncate text-sm text-site-ink-faint">
            {[c.capital, regionShort(c.region)].filter(Boolean).join(', ')}
          </p>
        </div>
        {rank && (
          <span className="tabular rounded-full bg-site-tint px-2.5 py-1 text-xs text-site-ink-muted">
            {ordinal(rank.rank)}
          </span>
        )}
      </div>
      <dl className="mt-6 grid grid-cols-3 gap-3 border-t border-site-hairline pt-4">
        {stats.map((k) => {
          const m = indicator(k);
          const v = c.latest?.[k]?.value;
          return (
            <div key={k} className="min-w-0">
              <dt className="truncate text-xs text-site-ink-faint">{m.label}</dt>
              <dd className={cx('tabular mt-1 font-serif text-lg', toneFor(k, v, dists.get(k)))}>
                {formatIndicator(v, m.unit)}
              </dd>
            </div>
          );
        })}
      </dl>
    </Link>
  );
}

function CountryTable({
  rows,
  sortKey,
  rankOf,
  dists,
}: {
  rows: ApiCountry[];
  sortKey: string;
  rankOf: (c: ApiCountry) => { rank: number; of: number } | null;
  dists: Map<string, Distribution>;
}) {
  const cols = TABLE_COLS.filter((k) => k !== sortKey);
  const sm = indicator(sortKey);
  return (
    <div className="overflow-x-auto rounded-card border border-site-hairline bg-site-surface shadow-card">
      <table className="w-full min-w-[860px] text-sm">
        <thead>
          <tr className="border-b border-site-hairline text-left text-xs text-site-ink-faint">
            <th className="px-5 py-4 font-normal">Country</th>
            <th className="px-3 py-4 font-normal">Region</th>
            <th className="px-3 py-4 text-right font-normal text-site-ink">{sm.label}</th>
            <th className="px-3 py-4 text-right font-normal">World rank</th>
            {cols.map((k) => (
              <th key={k} className="px-3 py-4 text-right font-normal">
                {indicator(k).label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((c) => {
            const r = rankOf(c);
            return (
              <tr
                key={c.iso3}
                className="border-b border-site-hairline/70 transition-colors last:border-0 hover:bg-site-paper"
              >
                <td className="px-5 py-3">
                  <Link
                    href={`/countries/${c.iso3}`}
                    className="flex items-center gap-3 text-site-ink"
                  >
                    <Flag iso2={c.iso2} name={c.name} size="sm" />
                    <span className="font-medium hover:underline">{c.name}</span>
                  </Link>
                </td>
                <td className="px-3 py-3 text-site-ink-muted">{regionShort(c.region)}</td>
                <td
                  className={cx(
                    'tabular px-3 py-3 text-right font-medium',
                    toneFor(sortKey, c.latest?.[sortKey]?.value, dists.get(sortKey)),
                  )}
                >
                  {formatIndicator(c.latest?.[sortKey]?.value, sm.unit)}
                </td>
                <td className="tabular px-3 py-3 text-right text-site-ink-faint">
                  {r ? `${r.rank} / ${r.of}` : '—'}
                </td>
                {cols.map((k) => (
                  <td
                    key={k}
                    className={cx(
                      'tabular px-3 py-3 text-right',
                      toneFor(k, c.latest?.[k]?.value, dists.get(k)),
                    )}
                  >
                    {formatIndicator(c.latest?.[k]?.value, indicator(k).unit)}
                  </td>
                ))}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
