'use client';

import Link from 'next/link';
import { type CSSProperties, type ReactNode, useId, useMemo, useState } from 'react';
import { REGION_SHORT } from '@/features/countries/catalog';
import { useCountryRecords } from '@/features/countries/data';
import { useCommodities, useCrypto, useFxMonitor, useWorldMarkets } from '@/features/site/hooks';
import {
  Button,
  Change,
  Container,
  cx,
  Flag,
  PageHeader,
  Segmented,
  Select,
  Skeleton,
  SkeletonRows,
  SourceNote,
  Sparkline,
  Unavailable,
} from '@/features/site/ui';
import type { ApiCoin, ApiCommodity } from '@/lib/api/client';
import type { ApiCountryMarket } from '@/lib/api/site';
import {
  fmtBig,
  fmtPrice,
  heatColor,
  heatScale,
  latestAsOf,
  pairMeaning,
  pairName,
  type Period,
  PERIODS,
  periodReturn,
  rangePosition,
  rankMarkets,
  splitPair,
  summarise,
} from './board';

const pct = (f: number | null | undefined, d = 1) =>
  f == null || !Number.isFinite(f)
    ? '—'
    : `${f > 0 ? '+' : f < 0 ? '−' : ''}${Math.abs(f * 100).toFixed(d)}%`;
const inr = (v: number | null | undefined) =>
  v == null ? '—' : `₹${Math.round(v).toLocaleString('en-IN')}`;
/** CoinGecko reports percent; the rest of the page works in fractions. */
const frac = (p: number | null | undefined) => (p == null ? null : p / 100);

export function MarketsView() {
  return (
    <>
      <PageHeader
        eyebrow="Markets"
        title="World markets today"
        lede="Country stock markets through the funds that track them, the main currencies, gold and silver, and the largest coins. Every price says when it was taken."
      />
      <Container size="nav" className="pb-24">
        <Summary />
        <CountryMarkets />
        <Currencies />
        <Metals />
        <Crypto />
      </Container>
    </>
  );
}

// ── summary strip ─────────────────────────────────────────────────────────────

function Summary() {
  const markets = useWorldMarkets();
  const crypto = useCrypto();
  const metals = useCommodities();
  const list = markets.data?.data ?? [];
  const s = summarise(list, 'day');
  const btc = crypto.data?.data.coins.find((c) => c.id === 'bitcoin');
  const gold = metals.data?.data.items.find((i) => i.key === 'gold');
  const tiles: { label: string; value: ReactNode; foot: ReactNode; loading: boolean }[] = [
    {
      label: 'Country markets up today',
      value: s.count ? `${s.up} of ${s.count}` : '—',
      foot: s.median != null ? <>Middle market {pct(s.median, 2)}</> : 'Waiting for prices',
      loading: markets.isPending,
    },
    {
      label: 'Best today',
      value: s.best ? s.best.market.name : '—',
      foot: s.best ? <Change fraction={s.best.value} /> : 'No prices yet',
      loading: markets.isPending,
    },
    {
      label: 'Bitcoin, 24 hours',
      value: fmtPrice(btc?.price),
      foot: <Change fraction={frac(btc?.change_24h)} />,
      loading: crypto.isPending,
    },
    {
      label: 'Gold, an ounce',
      value: fmtPrice(gold?.price),
      foot: <Change fraction={gold?.change_pct} />,
      loading: metals.isPending,
    },
  ];
  return (
    <section
      aria-label="Markets at a glance"
      className="relative z-10 -mt-6 grid grid-cols-[minmax(0,1fr)] gap-3 sm:grid-cols-2 lg:grid-cols-4"
    >
      {tiles.map((t, i) => (
        <div
          key={t.label}
          data-reveal
          style={{ '--i': i } as CSSProperties}
          className="rounded-tile border border-site-hairline bg-white/95 p-5 shadow-soft-md backdrop-blur"
        >
          <p className="text-[12.5px] text-site-ink-faint">{t.label}</p>
          {t.loading ? (
            <Skeleton className="mt-2 h-7 w-28" style={{ borderRadius: 8 }} />
          ) : (
            <p className="tabular mt-1 truncate font-serif text-[26px] leading-tight text-site-ink">
              {t.value}
            </p>
          )}
          <p className="mt-1 text-[13px] text-site-ink-muted">{t.loading ? ' ' : t.foot}</p>
        </div>
      ))}
    </section>
  );
}

// ── shared bits ───────────────────────────────────────────────────────────────

function SectionTitle({
  id,
  title,
  lede,
  action,
}: {
  id: string;
  title: string;
  lede: string;
  action?: ReactNode;
}) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-4">
      <div>
        <h2 id={id} className="font-serif text-[clamp(26px,3vw,36px)] leading-tight text-site-ink">
          {title}
        </h2>
        <p className="mt-2 max-w-[64ch] text-[15px] leading-relaxed text-site-ink-muted">{lede}</p>
      </div>
      {action}
    </div>
  );
}

/** A 52-week range bar with a marker for today's price. */
function RangeBar({
  price,
  low,
  high,
  format,
}: {
  price: number | null | undefined;
  low: number | null | undefined;
  high: number | null | undefined;
  format: (v: number) => string;
}) {
  const at = rangePosition(price, low, high);
  if (at == null || low == null || high == null)
    return <span className="text-site-ink-faint">—</span>;
  return (
    <span className="block min-w-[120px]">
      <span className="relative block h-1.5 rounded-full bg-site-tint">
        <span
          className="absolute top-1/2 size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white bg-site-ink shadow"
          style={{ left: `${at * 100}%` }}
        />
      </span>
      <span className="tabular mt-1 flex justify-between text-[11px] text-site-ink-faint">
        <span>{format(low)}</span>
        <span>{format(high)}</span>
      </span>
      <span className="sr-only">
        {Math.round(at * 100)}% of the way from the 52-week low to the high
      </span>
    </span>
  );
}

// ── country markets ───────────────────────────────────────────────────────────

type View = 'map' | 'list';

function CountryMarkets() {
  const id = useId();
  const q = useWorldMarkets();
  const countries = useCountryRecords();
  const [period, setPeriod] = useState<Period>('day');
  const [view, setView] = useState<View>('map');
  const [region, setRegion] = useState('');
  const [asc, setAsc] = useState(false);

  const regionOf = useMemo(
    () => new Map(countries.countries.map((c) => [c.iso3, c.region ?? ''])),
    [countries.countries],
  );
  const all = q.data?.data ?? [];
  const regions = [
    ...new Set(all.map((m) => regionOf.get(m.iso3)).filter(Boolean)),
  ].sort() as string[];
  const shown = rankMarkets(
    region ? all.filter((m) => regionOf.get(m.iso3) === region) : all,
    period,
    asc ? 'asc' : 'desc',
  );
  const scale = heatScale(
    all.map((m) => periodReturn(m, period)),
    period,
  );
  const words = PERIODS.find((p) => p.key === period)!.words;
  const s = summarise(shown, period);

  return (
    <section aria-labelledby={id} className="mt-14">
      <SectionTitle
        id={id}
        title="Country stock markets"
        lede={`Each market through the US-listed fund that tracks it, so every return is in US dollars and includes the currency’s move. Green rose ${words}, coral fell.`}
      />
      <div className="mb-5 flex flex-wrap items-end gap-3">
        <Segmented
          label="Period"
          size="sm"
          value={period}
          onChange={setPeriod}
          options={PERIODS.map((p) => ({ key: p.key, label: p.label }))}
        />
        <Segmented
          label="View"
          size="sm"
          value={view}
          onChange={setView}
          options={[
            { key: 'map', label: 'Heatmap' },
            { key: 'list', label: 'Ranked list' },
          ]}
        />
        <Select
          label="Region"
          hideLabel
          className="w-full sm:w-56"
          value={region}
          onChange={(e) => setRegion(e.target.value)}
          options={[
            { value: '', label: 'All regions' },
            ...regions.map((r) => ({ value: r, label: REGION_SHORT[r] ?? r })),
          ]}
        />
        <Button variant="ghost" size="sm" onClick={() => setAsc((a) => !a)} aria-pressed={asc}>
          {asc ? 'Weakest first' : 'Strongest first'}
        </Button>
      </div>

      {q.isError ? (
        <Unavailable what="Country market prices" onRetry={() => void q.refetch()} />
      ) : q.isPending ? (
        <div className="grid grid-cols-[repeat(auto-fill,minmax(150px,1fr))] gap-2.5">
          {Array.from({ length: 16 }, (_, i) => (
            <Skeleton key={i} className="h-[96px]" style={{ borderRadius: 16 }} />
          ))}
        </div>
      ) : shown.length === 0 ? (
        <p className="rounded-card border border-site-hairline bg-white px-6 py-12 text-center text-[15px] text-site-ink-muted">
          No country fund is listed for this region.
        </p>
      ) : (
        <>
          <p className="mb-3 text-[13.5px] text-site-ink-muted">
            {s.up} of {s.count} up {words}
            {s.median != null && <>, the middle market {pct(s.median)}</>}.
          </p>
          {view === 'map' ? (
            <Heatmap markets={shown} period={period} scale={scale} />
          ) : (
            <MarketList markets={shown} period={period} onPeriod={setPeriod} />
          )}
        </>
      )}
      <SourceNote
        className="mt-5"
        source="Country ETFs listed in the US, daily closes"
        asOf={latestAsOf(all)}
        note="A fund follows its market closely but not exactly: fees and the fund’s own mix of shares differ from the index"
        advice
      />
    </section>
  );
}

function Heatmap({
  markets,
  period,
  scale,
}: {
  markets: ApiCountryMarket[];
  period: Period;
  scale: number;
}) {
  return (
    <ul className="grid grid-cols-[repeat(auto-fill,minmax(150px,1fr))] gap-2.5">
      {markets.map((m) => {
        const v = periodReturn(m, period);
        const c = heatColor(v, scale);
        const light = c.ink === 'light';
        return (
          <li key={m.ticker}>
            <Link
              href={`/countries/${m.iso3}`}
              className="flex h-full min-h-[96px] flex-col justify-between rounded-[16px] p-3.5 ring-1 ring-black/[0.04] transition-transform duration-300 ease-out-expo hover:-translate-y-0.5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-site-tide"
              style={{ background: c.fill }}
              aria-label={`${m.name}: ${pct(v, 2)}, fund ${m.ticker}`}
            >
              <span className="flex items-center gap-2">
                <Flag iso2={m.iso2} name={m.name} size={20} />
                <span
                  className={cx(
                    'truncate text-[13.5px] font-medium',
                    light ? 'text-white' : 'text-site-ink',
                  )}
                >
                  {m.name}
                </span>
              </span>
              <span className="flex items-end justify-between gap-2">
                <span
                  className={cx(
                    'tabular text-[20px] leading-none font-semibold',
                    light ? 'text-white' : 'text-site-ink',
                  )}
                >
                  {pct(v)}
                </span>
                <span
                  className={cx('text-[11px]', light ? 'text-white/75' : 'text-site-ink-faint')}
                >
                  {m.ticker}
                </span>
              </span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

function MarketList({
  markets,
  period,
  onPeriod,
}: {
  markets: ApiCountryMarket[];
  period: Period;
  onPeriod: (p: Period) => void;
}) {
  return (
    <div className="overflow-x-auto rounded-card border border-site-hairline bg-white shadow-soft-md">
      <table className="w-full min-w-[640px] border-separate border-spacing-0 text-[14px]">
        <caption className="sr-only">Country stock markets, ranked</caption>
        <thead>
          <tr className="text-[12.5px] text-site-ink-faint">
            <th
              scope="col"
              className="border-b border-site-hairline px-4 py-3 text-left font-medium"
            >
              Market
            </th>
            <th
              scope="col"
              className="border-b border-site-hairline px-4 py-3 text-right font-medium"
            >
              Price
            </th>
            {PERIODS.map((p) => (
              <th
                key={p.key}
                scope="col"
                aria-sort={p.key === period ? 'descending' : undefined}
                className="border-b border-site-hairline px-2 py-2 text-right font-medium"
              >
                <button
                  type="button"
                  onClick={() => onPeriod(p.key)}
                  className={cx(
                    'rounded-lg px-2 py-1 whitespace-nowrap transition-colors hover:bg-site-tint',
                    p.key === period && 'bg-site-tint font-semibold text-site-ink',
                  )}
                >
                  {p.label}
                </button>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {markets.map((m, i) => (
            <tr key={m.ticker} className="group">
              <th
                scope="row"
                className="border-b border-site-hairline/70 px-4 py-3 text-left font-normal group-last:border-0"
              >
                <Link href={`/countries/${m.iso3}`} className="flex items-center gap-3">
                  <span className="tabular w-6 text-right text-[12.5px] text-site-ink-faint">
                    {i + 1}
                  </span>
                  <Flag iso2={m.iso2} name={m.name} size={22} />
                  <span className="min-w-0">
                    <span className="block truncate font-medium text-site-ink">{m.name}</span>
                    <span className="block truncate text-[12px] text-site-ink-faint">
                      {m.ticker}, {m.tracks}
                    </span>
                  </span>
                </Link>
              </th>
              <td className="tabular border-b border-site-hairline/70 px-4 py-3 text-right group-last:border-0">
                {fmtPrice(m.last)}
              </td>
              {PERIODS.map((p) => (
                <td
                  key={p.key}
                  className={cx(
                    'border-b border-site-hairline/70 px-4 py-3 text-right group-last:border-0',
                    p.key === period && 'bg-site-tint/40',
                  )}
                >
                  <Change fraction={periodReturn(m, p.key)} decimals={1} />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// ── currencies ────────────────────────────────────────────────────────────────

function Currencies() {
  const id = useId();
  const q = useFxMonitor();
  const rows = q.data?.data ?? [];
  return (
    <section aria-labelledby={id} className="mt-16">
      <SectionTitle
        id={id}
        title="Currencies"
        lede="The main exchange rates and today’s move, with what the move means for the currency that is not the dollar."
      />
      {q.isError ? (
        <Unavailable what="Exchange rates" onRetry={() => void q.refetch()} />
      ) : q.isPending ? (
        <div className="rounded-card border border-site-hairline bg-white p-6 shadow-soft-md">
          <SkeletonRows rows={6} />
        </div>
      ) : (
        <div className="overflow-x-auto rounded-card border border-site-hairline bg-white shadow-soft-md">
          <table className="w-full min-w-[680px] border-separate border-spacing-0 text-[14px]">
            <caption className="sr-only">Exchange rates</caption>
            <thead>
              <tr className="text-[12.5px] text-site-ink-faint">
                {['Rate', 'Price', 'Today', '52-week range', 'Recent'].map((h, i) => (
                  <th
                    key={h}
                    scope="col"
                    className={cx(
                      'border-b border-site-hairline px-4 py-3 font-medium',
                      i === 0 ? 'text-left' : 'text-right',
                    )}
                  >
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const pair = splitPair(r.ticker);
                const prefix = pair?.quote === 'INR' ? '₹' : pair?.quote === 'USD' ? '$' : '';
                const fmt = (v: number) =>
                  prefix
                    ? fmtPrice(v, prefix)
                    : v.toLocaleString('en-US', { maximumFractionDigits: 4 });
                const meaning = pairMeaning(r.ticker, r.change_pct);
                return (
                  <tr key={r.security_id} className="group">
                    <th
                      scope="row"
                      className="border-b border-site-hairline/70 px-4 py-3 text-left font-normal group-last:border-0"
                    >
                      <span className="block font-medium text-site-ink">{pairName(r.ticker)}</span>
                      <span className="block text-[12px] text-site-ink-faint">{r.display}</span>
                    </th>
                    <td className="tabular border-b border-site-hairline/70 px-4 py-3 text-right font-semibold text-site-ink group-last:border-0">
                      {r.last == null ? '—' : fmt(r.last)}
                    </td>
                    <td className="border-b border-site-hairline/70 px-4 py-3 text-right group-last:border-0">
                      <Change fraction={r.change_pct} />
                      {meaning && (
                        <span className="block text-[11.5px] text-site-ink-faint">{meaning}</span>
                      )}
                    </td>
                    <td className="border-b border-site-hairline/70 px-4 py-3 group-last:border-0">
                      <RangeBar price={r.last} low={r.low52} high={r.high52} format={fmt} />
                    </td>
                    <td className="border-b border-site-hairline/70 px-4 py-3 text-right group-last:border-0">
                      <Sparkline
                        values={r.spark}
                        width={96}
                        height={28}
                        color="var(--site-tide)"
                        label={`${pairName(r.ticker)}, recent closes`}
                      />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <SourceNote
        className="mt-5"
        source="ECB reference rates"
        asOf={latestAsOf(rows)}
        note="Reference rates are set once each working day; banks and card networks add their own margin"
      />
    </section>
  );
}

// ── gold and silver ───────────────────────────────────────────────────────────

function Metals() {
  const id = useId();
  const q = useCommodities();
  const d = q.data?.data;
  return (
    <section aria-labelledby={id} className="mt-16">
      <SectionTitle
        id={id}
        title="Gold and silver"
        lede="Spot prices per troy ounce in dollars, and what that means in rupees for the units Indian buyers use."
      />
      {q.isError ? (
        <Unavailable what="Metal prices" onRetry={() => void q.refetch()} />
      ) : q.isPending || !d ? (
        <div className="grid gap-4 md:grid-cols-2">
          <Skeleton className="h-[260px]" style={{ borderRadius: 22 }} />
          <Skeleton className="h-[260px]" style={{ borderRadius: 22 }} />
        </div>
      ) : (
        <>
          <div className="grid grid-cols-[minmax(0,1fr)] gap-4 md:grid-cols-2">
            {d.items.map((m) => (
              <MetalCard
                key={m.key}
                metal={m}
                inrLabel={
                  m.key === 'gold'
                    ? { value: d.gold_inr_10g, unit: 'per 10 grams' }
                    : m.key === 'silver'
                      ? { value: d.silver_inr_kg, unit: 'per kilogram' }
                      : null
                }
              />
            ))}
          </div>
          {d.gold_silver_ratio != null && (
            <p className="mt-4 text-[14px] text-site-ink-muted">
              An ounce of gold buys{' '}
              <span className="tabular font-semibold text-site-ink">
                {d.gold_silver_ratio.toFixed(1)}
              </span>{' '}
              ounces of silver.
              {d.usdinr != null && (
                <>
                  {' '}
                  Rupee prices use {fmtPrice(d.usdinr, '₹')} to the dollar, before duties and GST.
                </>
              )}
            </p>
          )}
        </>
      )}
      <SourceNote
        className="mt-5"
        source="Spot gold and silver, daily closes"
        asOf={latestAsOf((d?.items ?? []).map((i) => ({ as_of: i.dates.at(-1) ?? null })))}
        note="Indian retail prices add import duty, GST and the jeweller’s margin"
        advice
      />
    </section>
  );
}

function MetalCard({
  metal,
  inrLabel,
}: {
  metal: ApiCommodity;
  inrLabel: { value: number | null; unit: string } | null;
}) {
  return (
    <article className="rounded-tile border border-site-hairline bg-white p-6 shadow-soft-md">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h3 className="font-serif text-[24px] text-site-ink">{metal.name}</h3>
          <p className="text-[12.5px] text-site-ink-faint">{metal.unit}</p>
        </div>
        <div className="text-right">
          <p className="tabular font-serif text-[30px] leading-none text-site-ink">
            {fmtPrice(metal.price)}
          </p>
          <p className="mt-1 text-[13px]">
            <Change fraction={metal.change_pct} />{' '}
            <span className="text-site-ink-faint">today</span>
          </p>
        </div>
      </div>
      <div className="mt-4">
        <Sparkline
          values={metal.closes}
          fluid
          width={400}
          height={64}
          label={`${metal.name}, daily closes over the past year`}
        />
      </div>
      <dl className="mt-4 grid grid-cols-[minmax(0,1fr)] gap-4 sm:grid-cols-3">
        <div>
          <dt className="text-[12px] text-site-ink-faint">Over a year</dt>
          <dd className="mt-0.5 text-[15px] font-semibold">
            <Change fraction={metal.return_1y} decimals={1} />
          </dd>
        </div>
        {inrLabel && (
          <div>
            <dt className="text-[12px] text-site-ink-faint">In rupees, {inrLabel.unit}</dt>
            <dd className="tabular mt-0.5 text-[15px] font-semibold text-site-ink">
              {inr(inrLabel.value)}
            </dd>
          </div>
        )}
        <div>
          <dt className="text-[12px] text-site-ink-faint">52-week range</dt>
          <dd className="mt-1.5">
            <RangeBar
              price={metal.price}
              low={metal.low_52w}
              high={metal.high_52w}
              format={(v) => fmtPrice(v)}
            />
          </dd>
        </div>
      </dl>
    </article>
  );
}

// ── crypto ────────────────────────────────────────────────────────────────────

const FIRST_COINS = 20;

function Crypto() {
  const id = useId();
  const q = useCrypto();
  const [all, setAll] = useState(false);
  const [query, setQuery] = useState('');
  const coins = q.data?.data.coins ?? [];
  const g = q.data?.data.global;
  const needle = query.trim().toLowerCase();
  const matched = needle
    ? coins.filter(
        (c) => c.symbol.toLowerCase().includes(needle) || c.name?.toLowerCase().includes(needle),
      )
    : coins;
  const shown = all || needle ? matched : matched.slice(0, FIRST_COINS);

  return (
    <section aria-labelledby={id} className="mt-16">
      <SectionTitle
        id={id}
        title="Crypto"
        lede="The largest coins by market value. Prices move around the clock, so these refresh every two minutes."
      />
      {q.isError ? (
        <Unavailable what="Crypto prices" onRetry={() => void q.refetch()} />
      ) : q.isPending ? (
        <div className="rounded-card border border-site-hairline bg-white p-6 shadow-soft-md">
          <SkeletonRows rows={8} />
        </div>
      ) : (
        <>
          {g && (
            <dl className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
              {(
                [
                  ['All coins together', fmtBig(g.total_market_cap)],
                  ['Change, 24 hours', <Change key="c" fraction={frac(g.market_cap_change_24h)} />],
                  [
                    'Bitcoin’s share',
                    g.btc_dominance == null ? '—' : `${g.btc_dominance.toFixed(1)}%`,
                  ],
                  ['Traded, 24 hours', fmtBig(g.total_volume)],
                ] as const
              ).map(([label, value]) => (
                <div
                  key={label}
                  className="rounded-[16px] border border-site-hairline bg-white px-4 py-3"
                >
                  <dt className="text-[12px] text-site-ink-faint">{label}</dt>
                  <dd className="tabular mt-0.5 text-[17px] font-semibold text-site-ink">
                    {value}
                  </dd>
                </div>
              ))}
            </dl>
          )}
          <label className="mb-3 flex max-w-sm items-center gap-2 rounded-[12px] bg-white px-3.5 ring-1 ring-site-hairline focus-within:ring-2 focus-within:ring-site-tide">
            <span className="sr-only">Find a coin</span>
            <svg viewBox="0 0 16 16" className="size-4 text-site-ink-faint" aria-hidden>
              <circle cx="7" cy="7" r="4.5" fill="none" stroke="currentColor" strokeWidth="1.5" />
              <path
                d="M10.5 10.5L14 14"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinecap="round"
              />
            </svg>
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Find a coin by name or symbol"
              className="min-h-[44px] w-full bg-transparent text-[14px] text-site-ink outline-none placeholder:text-site-ink-faint"
            />
          </label>
          {shown.length === 0 ? (
            <p className="rounded-card border border-site-hairline bg-white px-6 py-10 text-center text-[15px] text-site-ink-muted">
              No coin in the top {coins.length} matches “{query.trim()}”.
            </p>
          ) : (
            <CoinTable coins={shown} />
          )}
          {!all && !needle && coins.length > FIRST_COINS && (
            <div className="mt-4 flex justify-center">
              <Button variant="ghost" onClick={() => setAll(true)}>
                Show all {coins.length}
              </Button>
            </div>
          )}
        </>
      )}
      <SourceNote
        className="mt-5"
        source="CoinGecko"
        href="https://www.coingecko.com"
        note="Crypto prices swing far more than shares or currencies"
        advice
      />
    </section>
  );
}

function CoinTable({ coins }: { coins: ApiCoin[] }) {
  return (
    <div className="overflow-x-auto rounded-card border border-site-hairline bg-white shadow-soft-md">
      <table className="w-full min-w-[720px] border-separate border-spacing-0 text-[14px]">
        <caption className="sr-only">Coins by market value</caption>
        <thead>
          <tr className="text-[12.5px] text-site-ink-faint">
            {['Coin', 'Price', '24 hours', '7 days', '1 year', 'Market value', '7 days'].map(
              (h, i) => (
                <th
                  key={`${h}${i}`}
                  scope="col"
                  className={cx(
                    'border-b border-site-hairline px-4 py-3 font-medium',
                    i === 0 ? 'text-left' : 'text-right',
                  )}
                >
                  {i === 6 ? <span className="sr-only">Last 7 days, chart</span> : h}
                </th>
              ),
            )}
          </tr>
        </thead>
        <tbody>
          {coins.map((c) => (
            <tr key={c.id} className="group">
              <th
                scope="row"
                className="border-b border-site-hairline/70 px-4 py-3 text-left font-normal group-last:border-0"
              >
                <span className="flex items-center gap-3">
                  <span className="tabular w-6 text-right text-[12.5px] text-site-ink-faint">
                    {c.rank ?? ''}
                  </span>
                  {c.image ? (
                    <img
                      src={c.image}
                      alt=""
                      width={22}
                      height={22}
                      loading="lazy"
                      className="size-[22px] rounded-full"
                    />
                  ) : (
                    <span aria-hidden className="size-[22px] rounded-full bg-site-tint" />
                  )}
                  <span className="min-w-0">
                    <span className="block truncate font-medium text-site-ink">
                      {c.name ?? c.symbol.toUpperCase()}
                    </span>
                    <span className="block text-[12px] text-site-ink-faint">
                      {c.symbol.toUpperCase()}
                    </span>
                  </span>
                </span>
              </th>
              <td className="tabular border-b border-site-hairline/70 px-4 py-3 text-right font-semibold text-site-ink group-last:border-0">
                {fmtPrice(c.price)}
              </td>
              {[c.change_24h, c.change_7d, c.change_1y].map((v, i) => (
                <td
                  key={i}
                  className="border-b border-site-hairline/70 px-4 py-3 text-right group-last:border-0"
                >
                  <Change fraction={frac(v)} decimals={1} />
                </td>
              ))}
              <td className="tabular border-b border-site-hairline/70 px-4 py-3 text-right text-site-ink-muted group-last:border-0">
                {fmtBig(c.market_cap)}
              </td>
              <td className="border-b border-site-hairline/70 px-4 py-3 text-right group-last:border-0">
                <Sparkline values={c.spark_7d} width={88} height={26} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
