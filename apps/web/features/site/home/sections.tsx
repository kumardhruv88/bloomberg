'use client';

/* eslint-disable @next/next/no-img-element */
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useMemo, useState } from 'react';
import { indicator } from '@/features/countries/catalog';
import { WorldMap } from '@/features/countries/world-map';
import { MarketsWire } from '@/features/news/markets-wire';
import { NewsList } from '@/features/news/news-list';
import type { ApiCountry } from '@/lib/api/client';
import type { ApiCountryMarket } from '@/lib/api/site';
import { DATA_SOURCES } from '../chrome';
import { compact, inr, num, pct, signedPct, usd, usdCompact } from '../format';
import { useCommodities, useCountriesAll, useCrypto, useWorldMarkets } from '../hooks';
import {
  BTN_GREEN,
  Change,
  ChangePill,
  CONTAINER,
  cx,
  Flag,
  SectionHeading,
  Segmented,
  Skeleton,
  inSentence,
  SkeletonRows,
  SourceNote,
  Spark,
  Unavailable,
} from '../ui';

// ── country marquee ───────────────────────────────────────────────────────────

const MARQUEE = [
  ['in', 'IND', 'India'],
  ['us', 'USA', 'United States'],
  ['br', 'BRA', 'Brazil'],
  ['jp', 'JPN', 'Japan'],
  ['de', 'DEU', 'Germany'],
  ['vn', 'VNM', 'Vietnam'],
  ['ng', 'NGA', 'Nigeria'],
  ['mx', 'MEX', 'Mexico'],
  ['id', 'IDN', 'Indonesia'],
  ['gb', 'GBR', 'United Kingdom'],
  ['ae', 'ARE', 'UAE'],
  ['kr', 'KOR', 'South Korea'],
  ['za', 'ZAF', 'South Africa'],
  ['pl', 'POL', 'Poland'],
  ['ca', 'CAN', 'Canada'],
  ['sg', 'SGP', 'Singapore'],
] as const;

export function CountryMarquee() {
  const row = (hidden: boolean) => (
    <ul className="flex shrink-0 items-center gap-10 pr-10" aria-hidden={hidden || undefined}>
      {MARQUEE.map(([iso2, iso3, name]) => (
        <li key={iso3}>
          <Link
            href={`/countries/${iso3}`}
            tabIndex={hidden ? -1 : undefined}
            className="group flex items-center gap-3 whitespace-nowrap font-serif text-[30px] text-site-ink-muted transition-colors duration-300 hover:text-site-ink sm:text-[38px]"
          >
            <Flag
              iso2={iso2}
              name={name}
              size={34}
              className="opacity-90 transition-transform duration-500 ease-spring group-hover:scale-110"
            />
            {name}
          </Link>
        </li>
      ))}
    </ul>
  );
  return (
    <section
      aria-label="Countries"
      className="site-marquee overflow-hidden border-y border-site-hairline bg-white/50 py-7"
    >
      <div className="animate-marquee flex w-max [animation-duration:70s] hover:[animation-play-state:paused]">
        {row(false)}
        {row(true)}
      </div>
    </section>
  );
}

// ── (b) world economic conditions ─────────────────────────────────────────────

const MAP_KEYS = [
  { key: 'gdp_growth', label: 'Growth', fallback: null },
  { key: 'inflation', label: 'Inflation', fallback: null },
  { key: 'unemployment', label: 'Unemployment', fallback: null },
  { key: 'govt_debt', label: 'Debt', fallback: null },
  { key: 'gdp_per_capita_ppp', label: 'Income (PPP)', fallback: 'gdp_per_capita' },
  { key: 'fdi_gdp', label: 'Foreign investment', fallback: null },
] as const;

function valueFmt(key: string) {
  const def = indicator(key);
  return (v: number) =>
    def.unit === 'usd'
      ? usdCompact(v, def.key.includes('capita') ? 1 : 1)
      : def.unit === 'pct'
        ? pct(v)
        : compact(v);
}

function rankOf(all: ApiCountry[], key: string, iso3: string, better: string): number | null {
  const vals = all
    .map((c) => ({ iso3: c.iso3, v: c.latest[key]?.value }))
    .filter((x): x is { iso3: string; v: number } => x.v != null);
  vals.sort((a, b) => (better === 'lower' ? a.v - b.v : b.v - a.v));
  const i = vals.findIndex((x) => x.iso3 === iso3);
  return i < 0 ? null : i + 1;
}

export function WorldConditions() {
  const router = useRouter();
  const q = useCountriesAll();
  const all = useMemo(() => q.data?.data ?? [], [q.data]);
  const present = useMemo(() => {
    const s = new Set<string>();
    all.forEach((c) => Object.keys(c.latest).forEach((k) => s.add(k)));
    return s;
  }, [all]);
  const options = MAP_KEYS.map((m) => {
    const key = present.has(m.key)
      ? m.key
      : m.fallback && present.has(m.fallback)
        ? m.fallback
        : m.key;
    return {
      key: m.key as string,
      use: key,
      label: m.label,
      disabled: all.length > 0 && !present.has(key),
    };
  });
  const [sel, setSel] = useState<string>('gdp_growth');
  const [picked, setPicked] = useState<string | null>('IND');
  const opt = options.find((o) => o.key === sel) ?? options[0]!;
  const def = indicator(opt.use);
  const fmt = useMemo(() => valueFmt(opt.use), [opt.use]);
  const values = useMemo(() => {
    const out: Record<string, number> = {};
    for (const c of all) {
      const v = c.latest[opt.use]?.value;
      if (v != null) out[c.iso3] = v;
    }
    return out;
  }, [all, opt.use]);
  const ranked = useMemo(() => {
    const list = all.filter(
      (c) => values[c.iso3] != null && (c.latest.population?.value ?? 2e6) > 1e6,
    );
    list.sort((a, b) => values[b.iso3]! - values[a.iso3]!);
    return def.better === 'lower' ? list.reverse() : list;
  }, [all, values, def.better]);
  const country = all.find((c) => c.iso3 === picked);
  const failed = q.isError || (!q.isLoading && all.length === 0);
  const year = useMemo(() => {
    const ys = all.map((c) => c.latest[opt.use]?.year).filter((y): y is number => !!y);
    return ys.length ? Math.max(...ys) : null;
  }, [all, opt.use]);

  return (
    <section aria-labelledby="world-h" className="py-24 sm:py-28">
      <div className={CONTAINER}>
        <SectionHeading
          id="world-h"
          eyebrow="World economy"
          title="How every economy is doing, on one map"
          lede={def.blurb}
          action={
            <Segmented
              label="Indicator"
              options={options.map((o) => ({ key: o.key, label: o.label, disabled: o.disabled }))}
              value={sel}
              onChange={setSel}
              size="sm"
            />
          }
        />
        <div className={cx('grid gap-5', !failed && 'lg:grid-cols-[1fr_340px]')}>
          <div className="flex flex-col justify-center rounded-card border border-site-hairline bg-white p-4 shadow-soft-md sm:p-6">
            {failed ? (
              <Unavailable what="Country data" />
            ) : q.isLoading ? (
              <Skeleton className="h-[420px] rounded-[20px]" />
            ) : (
              <WorldMap
                values={values}
                format={fmt}
                better={def.better}
                onSelect={(iso) => setPicked(iso)}
                height={440}
              />
            )}
            {!failed && (
              <p className="mt-3 text-center text-[13px] text-site-ink-faint">
                Click a country to see its numbers. Colours run from weaker (coral) to stronger
                (green).
              </p>
            )}
          </div>

          <div className={cx('flex flex-col gap-5', failed && 'hidden')}>
            <div className="rounded-card border border-site-hairline bg-white p-6 shadow-soft-md">
              {country ? (
                <>
                  <div className="flex items-center gap-3">
                    <Flag iso2={country.iso2} name={country.name} size={36} />
                    <div className="min-w-0">
                      <p className="truncate font-serif text-[22px] leading-tight text-site-ink">
                        {country.name}
                      </p>
                      <p className="truncate text-[12.5px] text-site-ink-faint">{country.region}</p>
                    </div>
                  </div>
                  <p className="tabular mt-5 font-serif text-[44px] leading-none text-site-ink">
                    {values[country.iso3] != null ? fmt(values[country.iso3]!) : '—'}
                  </p>
                  <p className="mt-2 text-[13px] text-site-ink-muted">
                    {def.label}
                    {(() => {
                      const r = rankOf(all, opt.use, country.iso3, def.better);
                      return r ? `, ranked ${r} of ${Object.keys(values).length}` : '';
                    })()}
                  </p>
                  <dl className="mt-5 grid grid-cols-2 gap-x-4 gap-y-3 border-t border-site-hairline pt-4 text-[13px]">
                    {MAP_KEYS.filter((m) => m.key !== sel)
                      .slice(0, 4)
                      .map((m) => {
                        const k = present.has(m.key) ? m.key : (m.fallback ?? m.key);
                        const v = country.latest[k]?.value;
                        return (
                          <div key={m.key}>
                            <dt className="text-site-ink-faint">{m.label}</dt>
                            <dd className="tabular font-semibold text-site-ink">
                              {v == null ? '—' : valueFmt(k)(v)}
                            </dd>
                          </div>
                        );
                      })}
                  </dl>
                  <Link
                    href={`/countries/${country.iso3}`}
                    className={cx(BTN_GREEN, 'mt-6 h-11 w-full text-[14px]')}
                  >
                    Open {country.name}
                  </Link>
                </>
              ) : (
                <SkeletonRows rows={4} />
              )}
            </div>
            <div className="rounded-card border border-site-hairline bg-white p-6 shadow-soft-md">
              <p className="text-[13px] font-semibold text-site-ink">
                Strongest on {inSentence(def.label)}
              </p>
              <ol className="mt-3 space-y-2">
                {ranked.slice(0, 5).map((c, i) => (
                  <li key={c.iso3}>
                    <button
                      type="button"
                      onClick={() => setPicked(c.iso3)}
                      onDoubleClick={() => router.push(`/countries/${c.iso3}`)}
                      className="flex w-full items-center gap-2.5 rounded-xl px-2 py-1.5 text-left text-[14px] transition-colors hover:bg-site-tint"
                    >
                      <span className="tabular w-4 text-[12px] text-site-ink-faint">{i + 1}</span>
                      <Flag iso2={c.iso2} name={c.name} size={20} />
                      <span className="min-w-0 flex-1 truncate text-site-ink">{c.name}</span>
                      <span className="tabular font-semibold text-site-leaf">
                        {fmt(values[c.iso3]!)}
                      </span>
                    </button>
                  </li>
                ))}
              </ol>
            </div>
          </div>
        </div>
        <SourceNote
          source="World Bank WDI"
          note={`Latest annual value${year ? ` (up to ${year})` : ''}; economies under 1 million people left out of the list`}
        />
      </div>
    </section>
  );
}

// ── (c) leaders and laggards ──────────────────────────────────────────────────

const PERIODS = [
  { key: 'change_pct', label: '1 day' },
  { key: 'return_1m', label: '1 month' },
  { key: 'return_ytd', label: 'This year' },
  { key: 'return_1y', label: '1 year' },
] as const;
type Period = (typeof PERIODS)[number]['key'];

function MoverList({
  title,
  rows,
  period,
  max,
}: {
  title: string;
  rows: ApiCountryMarket[];
  period: Period;
  max: number;
}) {
  return (
    <div className="rounded-card border border-site-hairline bg-white p-6 shadow-soft-md">
      <h3 className="text-[22px] text-site-ink">{title}</h3>
      <ul className="mt-4 divide-y divide-site-hairline">
        {rows.map((r) => {
          const v = r[period] ?? 0;
          return (
            <li key={r.iso3}>
              <Link href={`/countries/${r.iso3}`} className="group flex items-center gap-3 py-3">
                <Flag iso2={r.iso2} name={r.name} size={26} />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[15px] font-medium text-site-ink group-hover:text-site-leaf">
                    {r.name}
                  </p>
                  <p className="truncate text-[12px] text-site-ink-faint">
                    {r.tracks}, via {r.ticker}
                  </p>
                </div>
                <div className="hidden h-1.5 w-24 overflow-hidden rounded-full bg-site-tint sm:block">
                  <div
                    className={cx(
                      'h-full rounded-full',
                      v >= 0 ? 'bg-site-leaf' : 'ml-auto bg-site-coral',
                    )}
                    style={{ width: `${Math.max(4, (Math.abs(v) / max) * 100)}%` }}
                  />
                </div>
                <ChangePill fraction={r[period]} />
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

export function LeadersLaggards() {
  const q = useWorldMarkets();
  const [period, setPeriod] = useState<Period>('change_pct');
  const rows = (q.data?.data ?? []).filter((r) => r[period] != null);
  const sorted = [...rows].sort((a, b) => b[period]! - a[period]!);
  const max = Math.max(0.0001, ...rows.map((r) => Math.abs(r[period]!)));
  return (
    <section aria-labelledby="movers-h" className="py-20">
      <div className={CONTAINER}>
        <SectionHeading
          id="movers-h"
          eyebrow="Where the money is moving"
          title="Best and worst country markets"
          lede="Each country’s stock market, followed through the exchange-traded fund that tracks it, priced in US dollars."
          action={
            <Segmented
              label="Period"
              options={PERIODS}
              value={period}
              onChange={setPeriod}
              size="sm"
            />
          }
        />
        {q.isLoading ? (
          <div className="grid gap-5 md:grid-cols-2">
            <SkeletonRows rows={5} />
            <SkeletonRows rows={5} />
          </div>
        ) : rows.length === 0 ? (
          <Unavailable what="Country market prices" />
        ) : (
          <div className="grid gap-5 md:grid-cols-2">
            <MoverList title="Leading" rows={sorted.slice(0, 5)} period={period} max={max} />
            <MoverList
              title="Lagging"
              rows={sorted.slice(-5).reverse()}
              period={period}
              max={max}
            />
          </div>
        )}
        <SourceNote
          source="Country ETFs, daily bars from Twelve Data"
          asOf={q.data?.meta.as_of}
          advice
        />
        <Link
          href="/markets#countries"
          className="mt-2 inline-block text-[14px] font-semibold text-site-leaf hover:underline"
        >
          See every country market on the heatmap
        </Link>
      </div>
    </section>
  );
}

// ── (d) headlines ─────────────────────────────────────────────────────────────

export function Headlines() {
  return (
    <section aria-labelledby="news-h" className="py-20">
      <div className={CONTAINER}>
        <SectionHeading
          id="news-h"
          eyebrow="Headlines"
          title="What’s moving economies today"
          action={
            <Link href="/news" className="text-[14px] font-semibold text-site-leaf hover:underline">
              All news
            </Link>
          }
        />
        <div className="grid gap-6 lg:grid-cols-[1.65fr_1fr]">
          <div className="rounded-card border border-site-hairline bg-white p-5 shadow-soft-md sm:p-7">
            <NewsList category="business" limit={6} variant="compact" />
          </div>
          <MarketsWire limit={6} />
        </div>
      </div>
    </section>
  );
}

// ── (e) crypto and metals ─────────────────────────────────────────────────────

/** "Source: X (gold via A, silver via B)." with the per-metal price proxy the API reports. */
function metalsSourceLine(source: string | undefined, gold?: string, silver?: string): string {
  const via = [gold && `gold via ${gold}`, silver && `silver via ${silver}`].filter(Boolean);
  return `Source: ${source ?? 'unavailable'}${via.length ? ` (${via.join(', ')})` : ''}.`;
}

export function CryptoMetals() {
  const crypto = useCrypto();
  const metals = useCommodities();
  const g = crypto.data?.data.global;
  const coins = (crypto.data?.data.coins ?? []).slice(0, 6);
  const m = metals.data?.data;
  const gold = m?.items.find((i) => i.key === 'gold');
  const silver = m?.items.find((i) => i.key === 'silver');

  return (
    <section aria-labelledby="assets-h" className="py-20">
      <div className={CONTAINER}>
        <SectionHeading
          id="assets-h"
          eyebrow="Crypto and metals"
          title="The other places money hides"
        />
        <div className="grid gap-5 lg:grid-cols-[1.35fr_1fr]">
          <div className="rounded-card border border-site-hairline bg-white p-6 shadow-soft-md sm:p-7">
            {crypto.isLoading ? (
              <SkeletonRows rows={7} />
            ) : !g ? (
              <Unavailable what="Crypto data" />
            ) : (
              <>
                <div className="grid grid-cols-3 gap-3">
                  {[
                    [
                      'Total value',
                      usdCompact(g.total_market_cap, 2),
                      g.market_cap_change_24h == null ? null : g.market_cap_change_24h / 100,
                    ],
                    ['Bitcoin’s share', pct(g.btc_dominance), undefined],
                    ['Traded, 24h', usdCompact(g.total_volume), undefined],
                  ].map(([l, v, c]) => (
                    <div key={l as string} className="rounded-2xl bg-site-tint px-4 py-3">
                      <p className="text-[12px] text-site-ink-faint">{l as string}</p>
                      <p className="tabular mt-0.5 font-serif text-[22px] text-site-ink sm:text-[26px]">
                        {v as string}
                      </p>
                      {c !== undefined && (
                        <Change fraction={c as number | null} className="text-[12px]" />
                      )}
                    </div>
                  ))}
                </div>
                <ul className="mt-5 divide-y divide-site-hairline">
                  {coins.map((c) => (
                    <li key={c.id} className="flex items-center gap-3 py-2.5">
                      {c.image ? (
                        <img
                          src={c.image}
                          alt=""
                          width={26}
                          height={26}
                          className="h-[26px] w-[26px] rounded-full"
                        />
                      ) : (
                        <span className="h-[26px] w-[26px]" />
                      )}
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[14.5px] font-medium text-site-ink">{c.name}</p>
                        <p className="text-[12px] text-site-ink-faint">{c.symbol}</p>
                      </div>
                      <Spark
                        values={c.spark_7d}
                        width={88}
                        height={28}
                        label={`${c.symbol} 7 day price`}
                      />
                      <div className="w-24 text-right">
                        <p className="tabular text-[14.5px] font-semibold text-site-ink">
                          {usd(c.price)}
                        </p>
                        <Change
                          fraction={c.change_24h == null ? null : c.change_24h / 100}
                          className="text-[12px]"
                        />
                      </div>
                    </li>
                  ))}
                </ul>
                <SourceNote
                  source={crypto.data?.meta.source ?? 'CoinGecko'}
                  asOf={crypto.data?.meta.as_of}
                  note="Sparklines show 7 days"
                  advice
                />
                <Link
                  href="/markets#crypto"
                  className="mt-1 inline-block text-[14px] font-semibold text-site-leaf hover:underline"
                >
                  Top 100 coins
                </Link>
              </>
            )}
          </div>

          <div className="relative overflow-hidden rounded-card bg-site-sage-ink p-6 text-white shadow-soft-lg sm:p-7">
            <div
              aria-hidden
              className="pointer-events-none absolute -right-24 -bottom-24 h-72 w-72 rounded-full bg-site-gold/30 blur-[70px]"
            />
            {metals.isLoading ? (
              <div className="space-y-3">
                {[0, 1, 2].map((i) => (
                  <div key={i} className="h-20 animate-pulse rounded-2xl bg-white/10" />
                ))}
              </div>
            ) : !gold ? (
              <p className="text-white/70">Gold and silver prices are unavailable right now.</p>
            ) : (
              <div className="relative">
                <p className="text-[13px] text-white/60">Gold, per troy ounce</p>
                <p className="tabular mt-1 font-serif text-[52px] leading-none">
                  {usd(gold.price)}
                </p>
                <p className="mt-2 flex flex-wrap items-center gap-x-3 text-[13px] text-white/70">
                  <span className="tabular">{inr(m?.gold_inr_10g)} per 10 g</span>
                  <span
                    className={cx(
                      'tabular font-semibold',
                      (gold.change_pct ?? 0) >= 0 ? 'text-site-leaf-line' : 'text-[#ff9d94]',
                    )}
                  >
                    {signedPct(gold.change_pct)} on the day
                  </span>
                </p>
                <div className="mt-4 rounded-2xl bg-white/[0.06] p-3 ring-1 ring-white/10 backdrop-blur-sm">
                  <Spark
                    values={gold.closes}
                    width={420}
                    height={70}
                    color="#f3c27a"
                    className="h-[70px] w-full"
                    label="Gold, 1 year"
                  />
                  <p className="mt-1 text-[11.5px] text-white/50">
                    1 year, {signedPct(gold.return_1y, 1)}
                  </p>
                </div>
                <div className="mt-4 grid grid-cols-2 gap-3">
                  <div className="rounded-2xl bg-white/[0.06] p-4 ring-1 ring-white/10">
                    <p className="text-[12px] text-white/55">Silver, per oz</p>
                    <p className="tabular mt-0.5 font-serif text-[26px]">{usd(silver?.price)}</p>
                    <p className="tabular text-[12px] text-white/60">
                      {inr(m?.silver_inr_kg)} per kg
                    </p>
                  </div>
                  <div className="rounded-2xl bg-white/[0.06] p-4 ring-1 ring-white/10">
                    <p className="text-[12px] text-white/55">Gold to silver</p>
                    <p className="tabular mt-0.5 font-serif text-[26px]">
                      {num(m?.gold_silver_ratio, 1)}
                    </p>
                    <p className="text-[12px] text-white/60">ounces of silver per ounce of gold</p>
                  </div>
                </div>
                <p className="mt-4 text-[11.5px] leading-[1.6] text-white/50">
                  {metalsSourceLine(metals.data?.meta.source, gold.proxy, silver?.proxy)} Rupee
                  prices at USD/INR {num(m?.usdinr, 2)}, before Indian duties and GST. Not
                  investment advice.
                </p>
                <Link
                  href="/markets#metals"
                  className="mt-3 inline-block text-[14px] font-semibold text-site-leaf-line hover:underline"
                >
                  Gold and silver charts
                </Link>
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}

// ── (f) economies at a glance ─────────────────────────────────────────────────

const GLANCE = [
  { key: 'big', label: 'Biggest economies' },
  { key: 'fast', label: 'Fastest growing' },
  { key: 'rich', label: 'Highest income' },
] as const;
type GlanceKey = (typeof GLANCE)[number]['key'];

function MiniBar({
  label,
  value,
  scale,
  good,
}: {
  label: string;
  value: number | null | undefined;
  scale: number;
  good: 'high' | 'low';
}) {
  const v = value ?? null;
  const ok = v == null ? null : good === 'high' ? v >= 0 : v <= scale / 2;
  return (
    <div className="flex items-center gap-2 text-[12px]">
      <span className="w-[72px] shrink-0 text-site-ink-faint">{label}</span>
      <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-site-tint">
        {v != null && (
          <div
            className={cx('h-full rounded-full', ok ? 'bg-site-leaf' : 'bg-site-coral')}
            style={{ width: `${Math.max(4, Math.min(100, (Math.abs(v) / scale) * 100))}%` }}
          />
        )}
      </div>
      <span className="tabular w-12 text-right font-medium text-site-ink">{pct(v)}</span>
    </div>
  );
}

export function EconomiesAtGlance() {
  const q = useCountriesAll();
  const [tab, setTab] = useState<GlanceKey>('big');
  const list = useMemo(() => {
    const all = (q.data?.data ?? []).filter((c) => (c.latest.population?.value ?? 0) >= 5e6);
    const by = (k: string) =>
      [...all]
        .filter((c) => c.latest[k] != null)
        .sort((a, b) => b.latest[k]!.value - a.latest[k]!.value);
    return (
      tab === 'big' ? by('gdp') : tab === 'fast' ? by('gdp_growth') : by('gdp_per_capita')
    ).slice(0, 8);
  }, [q.data, tab]);
  const maxGdp = Math.max(1, ...list.map((c) => c.latest.gdp?.value ?? 0));

  return (
    <section aria-labelledby="glance-h" className="py-20">
      <div className={CONTAINER}>
        <SectionHeading
          id="glance-h"
          eyebrow="Economies at a glance"
          title="The big, the fast and the rich"
          lede="Ranked from the latest World Bank data, among economies of 5 million people or more."
          action={
            <Segmented label="Ranking" options={GLANCE} value={tab} onChange={setTab} size="sm" />
          }
        />
        {q.isLoading ? (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {Array.from({ length: 8 }, (_, i) => (
              <Skeleton key={i} className="h-[210px] rounded-[24px]" />
            ))}
          </div>
        ) : list.length === 0 ? (
          <Unavailable what="Country data" />
        ) : (
          <ol className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {list.map((c, i) => {
              const gdp = c.latest.gdp?.value;
              const headline =
                tab === 'big'
                  ? usdCompact(gdp, 2)
                  : tab === 'fast'
                    ? pct(c.latest.gdp_growth?.value)
                    : usdCompact(c.latest.gdp_per_capita?.value, 1);
              const caption =
                tab === 'big' ? 'GDP' : tab === 'fast' ? 'real GDP growth' : 'GDP per person';
              return (
                <li key={c.iso3}>
                  <Link
                    href={`/countries/${c.iso3}`}
                    className="group block h-full rounded-[24px] border border-site-hairline bg-white p-5 shadow-soft-sm transition-all duration-500 ease-out-expo hover:-translate-y-1 hover:shadow-soft-lg"
                  >
                    <div className="flex items-center gap-3">
                      <span className="tabular font-mono text-[12px] text-site-ink-faint">
                        {String(i + 1).padStart(2, '0')}
                      </span>
                      <Flag iso2={c.iso2} name={c.name} size={28} />
                      <span className="min-w-0 flex-1 truncate text-[15px] font-semibold text-site-ink group-hover:text-site-leaf">
                        {c.name}
                      </span>
                    </div>
                    <p className="tabular mt-4 font-serif text-[34px] leading-none text-site-ink">
                      {headline}
                    </p>
                    <p className="mt-1 text-[12px] text-site-ink-faint">
                      {caption},{' '}
                      {
                        c.latest[
                          tab === 'big' ? 'gdp' : tab === 'fast' ? 'gdp_growth' : 'gdp_per_capita'
                        ]?.year
                      }
                    </p>
                    {tab === 'big' && gdp != null && (
                      <div className="mt-3 h-1 overflow-hidden rounded-full bg-site-tint">
                        <div
                          className="h-full rounded-full bg-site-tide"
                          style={{ width: `${(gdp / maxGdp) * 100}%` }}
                        />
                      </div>
                    )}
                    <div className="mt-4 space-y-1.5">
                      <MiniBar
                        label="Growth"
                        value={c.latest.gdp_growth?.value}
                        scale={10}
                        good="high"
                      />
                      <MiniBar
                        label="Inflation"
                        value={c.latest.inflation?.value}
                        scale={12}
                        good="low"
                      />
                      <MiniBar
                        label="Jobless"
                        value={c.latest.unemployment?.value}
                        scale={20}
                        good="low"
                      />
                    </div>
                  </Link>
                </li>
              );
            })}
          </ol>
        )}
        <SourceNote source="World Bank WDI" note="Latest available year per country" />
      </div>
    </section>
  );
}

// ── (g) terminal band ─────────────────────────────────────────────────────────

/** Function chips; each opens a working example (functions that need a security get one). */
const FUNCTIONS = [
  ['DES', 'Company description', 'AAPL US DES'],
  ['FA', 'Financial statements', 'AAPL US FA'],
  ['GP', 'Price chart', 'INDA US GP'],
  ['EQS', 'Equity screener', 'EQS'],
  ['IMAP', 'Market heatmap', 'IMAP'],
  ['CRYP', 'Crypto monitor', 'CRYP'],
  ['ECST', 'Country statistics', 'ECST country=IND'],
  ['YC', 'Yield curve', 'YC'],
  ['GLCO', 'Commodities', 'GLCO'],
  ['CF', 'Company filings', 'AAPL US CF'],
  ['COMP', 'Compare returns', 'AAPL US COMP'],
  ['CORR', 'Correlations', 'CORR'],
] as const;

export function TerminalBand() {
  return (
    <section aria-labelledby="term-h" className="py-20">
      <div className="mx-auto max-w-[1240px] px-3 sm:px-5">
        <div className="relative overflow-hidden rounded-card bg-site-sage-ink px-6 py-14 text-white sm:px-12 sm:py-16">
          <div
            aria-hidden
            className="pointer-events-none absolute -top-32 -left-24 h-96 w-96 rounded-full bg-site-leaf-bright/25 blur-[90px]"
          />
          <div
            aria-hidden
            className="pointer-events-none absolute -right-20 -bottom-40 h-96 w-96 rounded-full bg-site-sky/20 blur-[90px]"
          />
          <div className="relative grid gap-12 lg:grid-cols-[1fr_1.15fr] lg:items-center">
            <div>
              <p className="eyebrow text-site-leaf-line">The Terminal</p>
              <h2
                id="term-h"
                className="mt-4 text-[2.3rem] leading-[1.06] text-white sm:text-[3rem]"
              >
                When you need more depth, type a command.
              </h2>
              <p className="mt-5 max-w-md text-[16px] leading-[1.7] text-white/70">
                A free, keyboard-first terminal for charts, screeners, filings and macro data. Type
                a ticker and a function, press enter, and link panels together.
              </p>
              <div className="mt-8 flex flex-wrap gap-3">
                <Link href="/terminal" className={cx(BTN_GREEN, 'h-12 px-6 text-[15px]')}>
                  Open the Terminal
                </Link>
                <Link
                  href={`/terminal?cmd=${encodeURIComponent('ECST country=IND')}`}
                  className="inline-flex h-12 items-center rounded-full bg-white/10 px-6 text-[15px] font-semibold text-white ring-1 ring-white/20 transition-colors hover:bg-white/15"
                >
                  Try India in the terminal
                </Link>
              </div>
            </div>
            <ul className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
              {FUNCTIONS.map(([code, name, cmd]) => (
                <li key={code}>
                  <Link
                    href={`/terminal?cmd=${encodeURIComponent(cmd)}`}
                    className="group block rounded-2xl bg-white/[0.07] px-4 py-3.5 ring-1 ring-white/10 backdrop-blur-sm transition-all duration-500 ease-out-expo hover:-translate-y-0.5 hover:bg-white/[0.12]"
                  >
                    <span className="font-mono text-[14px] font-semibold text-site-leaf-line">
                      {code}
                    </span>
                    <span className="mt-0.5 block text-[13px] text-white/70 group-hover:text-white">
                      {name}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </section>
  );
}

// ── (h) data sources strip ────────────────────────────────────────────────────

export function SourcesStrip() {
  return (
    <section aria-labelledby="src-h" className="py-16">
      <div className={cx(CONTAINER, 'text-center')}>
        <h2 id="src-h" className="text-[1.6rem] text-site-ink sm:text-[2rem]">
          Built on public, official data
        </h2>
        <p className="mx-auto mt-3 max-w-lg text-[15px] leading-[1.7] text-site-ink-muted">
          Every chart and table names its source and date. Nothing is paywalled and nothing is made
          up.
        </p>
        <ul className="mx-auto mt-9 flex max-w-4xl flex-wrap justify-center gap-x-10 gap-y-5">
          {DATA_SOURCES.map((s) => (
            <li key={s.name} className="text-center">
              <p className="font-serif text-[22px] text-site-ink">{s.name}</p>
              <p className="text-[12.5px] text-site-ink-faint">{s.what}</p>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
