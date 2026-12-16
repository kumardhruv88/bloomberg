'use client';

import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { type CSSProperties, useId, useMemo, useState } from 'react';
import { WorldMap } from '@/features/countries/world-map';
import { BAND_TEXT, affordability, cleanNumber } from '@/features/loans/math';
import { useCountriesAll } from '@/features/site/hooks';
import {
  Container,
  cx,
  Flag,
  PageHeader,
  Segmented,
  Select,
  SkeletonRows,
  SourceNote,
  Sparkline,
  Unavailable,
} from '@/features/site/ui';
import { type ApiHousingRow, siteApi } from '@/lib/api/site';
import {
  axis,
  type Basis,
  BASES,
  growth,
  type Horizon,
  HORIZONS,
  inflationBite,
  pos,
  quarterLabel,
  rankRows,
  summarise,
} from './board';

const signed = (v: number | null | undefined, d = 1) =>
  v == null || !Number.isFinite(v)
    ? '—'
    : `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v).toFixed(d)}%`;
const tone = (v: number | null | undefined) =>
  v == null
    ? 'text-site-ink-faint'
    : v > 0
      ? 'text-site-leaf'
      : v < 0
        ? 'text-site-coral'
        : 'text-site-ink-muted';

const VIEWS = [
  { key: 'board', label: 'Board' },
  { key: 'map', label: 'Map' },
] as const;

const NOMINAL = '#2c6a8c';
const REAL = '#16884a';

function useHousingBoard() {
  return useQuery({
    queryKey: ['site', 'housing'],
    queryFn: ({ signal }) => siteApi.housing(signal),
    staleTime: 6 * 60 * 60_000,
  });
}

export function HousingView() {
  const q = useHousingBoard();
  const countries = useCountriesAll();
  const rows = useMemo(() => q.data?.data ?? [], [q.data]);
  const [basis, setBasis] = useState<Basis>('real');
  const [horizon, setHorizon] = useState<Horizon>('yoy');
  const [view, setView] = useState<'board' | 'map'>('board');
  const region = useMemo(
    () => new Map((countries.data?.data ?? []).map((c) => [c.iso3, c.region ?? ''])),
    [countries.data],
  );
  const [regionSel, setRegionSel] = useState('');
  const regions = useMemo(
    () => [...new Set(rows.map((r) => region.get(r.iso3)).filter((x): x is string => !!x))].sort(),
    [rows, region],
  );
  const shown = useMemo(
    () => (regionSel ? rows.filter((r) => region.get(r.iso3) === regionSel) : rows),
    [rows, region, regionSel],
  );
  const ranked = useMemo(() => rankRows(shown, basis, horizon), [shown, basis, horizon]);
  const sum = useMemo(() => summarise(shown, basis, horizon), [shown, basis, horizon]);
  const failed = q.isError || (!q.isLoading && rows.length === 0);
  const h = HORIZONS.find((x) => x.key === horizon)!;
  const asOf = q.data?.meta.as_of ? quarterLabel(String(q.data.meta.as_of).slice(0, 10)) : null;

  return (
    <>
      <PageHeader
        eyebrow="House prices"
        live={!failed && !q.isLoading}
        title="Are homes getting dearer, once you count inflation?"
        lede="Residential property prices for 58 economies from the Bank for International Settlements. A rise in local money can still be a fall in real terms when prices in the shops rise faster."
      />

      <Container size="nav" className="pb-24">
        <SummaryStrip
          loading={q.isLoading}
          failed={failed}
          sum={sum}
          basis={basis}
          horizonLong={h.long}
        />

        <section aria-labelledby="board-h" className="mt-14">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <h2
                id="board-h"
                className="font-serif text-[clamp(28px,3.2vw,40px)] leading-tight text-site-ink"
              >
                The board
              </h2>
              <p className="mt-2 max-w-[60ch] text-[15px] leading-relaxed text-site-ink-muted">
                Each line runs from the rise in local money to the rise after inflation; its length
                is what inflation took away.
              </p>
            </div>
            <div className="flex flex-wrap items-end gap-2">
              <Segmented
                label="Period"
                size="sm"
                value={horizon}
                onChange={setHorizon}
                options={HORIZONS}
              />
              <Segmented
                label="Rank by"
                size="sm"
                value={basis}
                onChange={setBasis}
                options={BASES}
              />
              <Segmented label="View" size="sm" value={view} onChange={setView} options={VIEWS} />
              <Select
                label="Region"
                hideLabel
                value={regionSel}
                onChange={(e) => setRegionSel(e.target.value)}
                options={[
                  { value: '', label: 'All regions' },
                  ...regions.map((r) => ({ value: r, label: r })),
                ]}
                className="w-[min(240px,100%)]"
              />
            </div>
          </div>

          <div className="mt-6">
            {failed ? (
              <Unavailable what="House-price data" onRetry={() => void q.refetch()} />
            ) : q.isLoading ? (
              <div className="rounded-card border border-site-hairline bg-white p-6 shadow-soft-md">
                <SkeletonRows rows={10} />
              </div>
            ) : view === 'map' ? (
              <HousingMap rows={shown} basis={basis} horizon={horizon} />
            ) : (
              <Board rows={ranked} basis={basis} horizon={horizon} />
            )}
          </div>
          <SourceNote
            className="mt-5"
            source="BIS residential property prices, via FRED"
            href="https://data.bis.org/topics/RPP"
            asOf={asOf}
            note="Quarterly indices. Growth compares the same quarter in earlier years; real figures are deflated by consumer prices. Where BIS covers only one city, the row says so"
          />
        </section>

        <AffordabilitySection
          countries={(countries.data?.data ?? []).map((c) => ({
            iso3: c.iso3,
            name: c.name,
            lending: c.latest.lending_rate?.value ?? null,
            lendingYear: c.latest.lending_rate?.year ?? null,
          }))}
        />
      </Container>
    </>
  );
}

// ── summary ───────────────────────────────────────────────────────────────────

function SummaryStrip({
  loading,
  failed,
  sum,
  basis,
  horizonLong,
}: {
  loading: boolean;
  failed: boolean;
  sum: ReturnType<typeof summarise>;
  basis: Basis;
  horizonLong: string;
}) {
  if (failed) return null;
  const basisWord = basis === 'real' ? 'after inflation' : 'in local money';
  const items = [
    {
      label: `Markets rising ${basisWord}`,
      value: loading ? '…' : `${sum.rising} of ${sum.count}`,
      sub: horizonLong,
    },
    {
      label: 'Typical change (median)',
      value: loading ? '…' : signed(sum.median),
      sub: basisWord,
      tone: tone(sum.median),
    },
    {
      label: 'Fastest rise',
      value: loading || !sum.top ? '…' : signed(sum.top.value),
      sub: sum.top?.row.name ?? '',
      tone: tone(sum.top?.value),
    },
    {
      label: 'Steepest fall',
      value: loading || !sum.bottom ? '…' : signed(sum.bottom.value),
      sub: sum.bottom?.row.name ?? '',
      tone: tone(sum.bottom?.value),
    },
  ];
  return (
    <div className="relative -mt-6 grid grid-cols-2 gap-px overflow-hidden rounded-card border border-site-hairline bg-site-hairline shadow-soft-md lg:grid-cols-4">
      {items.map((it, i) => (
        <div
          key={it.label}
          data-reveal
          style={{ '--i': i } as CSSProperties}
          className="bg-white/95 px-5 py-5 backdrop-blur sm:px-6"
        >
          <p className="text-[13px] text-site-ink-muted">{it.label}</p>
          <p
            className={cx(
              'tabular mt-2 font-serif text-[clamp(26px,3vw,36px)] leading-none',
              it.tone ?? 'text-site-ink',
            )}
          >
            {it.value}
          </p>
          <p className="mt-2 truncate text-[12.5px] text-site-ink-faint">{it.sub}</p>
        </div>
      ))}
    </div>
  );
}

// ── board ─────────────────────────────────────────────────────────────────────

function Board({
  rows,
  basis,
  horizon,
}: {
  rows: ApiHousingRow[];
  basis: Basis;
  horizon: Horizon;
}) {
  const ax = useMemo(() => axis(rows, horizon), [rows, horizon]);
  const zero = pos(0, ax);
  const withData = rows.filter((r) => growth(r, basis, horizon) != null);
  const missing = rows.length - withData.length;
  return (
    <div className="overflow-hidden rounded-card border border-site-hairline bg-white shadow-soft-md">
      <div className="hidden grid-cols-[minmax(0,15rem)_minmax(0,1fr)_5.5rem_5.5rem_6.5rem] items-end gap-4 border-b border-site-hairline px-5 py-3 text-[12.5px] text-site-ink-muted md:grid">
        <span>Economy</span>
        <span className="flex items-center gap-4">
          <span className="flex items-center gap-1.5">
            <span className="size-2.5 rounded-full" style={{ background: NOMINAL }} aria-hidden />{' '}
            Local money
          </span>
          <span className="flex items-center gap-1.5">
            <span className="size-2.5 rounded-full" style={{ background: REAL }} aria-hidden />{' '}
            After inflation
          </span>
          <span className="ml-auto tabular text-site-ink-faint">
            {signed(ax[0], 0)} to {signed(ax[1], 0)}
          </span>
        </span>
        <span className="text-right">After inflation</span>
        <span className="text-right">Local money</span>
        <span className="text-right">Real, 10 years</span>
      </div>
      <p className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-site-hairline px-5 py-3 text-[12.5px] text-site-ink-muted md:hidden">
        <span className="flex items-center gap-1.5">
          <span className="size-2.5 rounded-full" style={{ background: NOMINAL }} aria-hidden />{' '}
          Local money
        </span>
        <span className="flex items-center gap-1.5">
          <span className="size-2.5 rounded-full" style={{ background: REAL }} aria-hidden /> After
          inflation
        </span>
        <span className="text-site-ink-faint">Line: zero</span>
      </p>
      <ol>
        {withData.map((r, i) => {
          const real = growth(r, 'real', horizon);
          const nom = growth(r, 'nominal', horizon);
          const bite = inflationBite(r, horizon);
          const a = real == null ? null : pos(real, ax);
          const b = nom == null ? null : pos(nom, ax);
          const spark = r.spark_real.filter((v): v is number => v != null);
          return (
            <li key={r.iso3} className="border-b border-site-hairline/70 last:border-0">
              <Link
                href={`/countries/${r.iso3}#housing`}
                className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-2 px-5 py-3 transition-colors hover:bg-site-tint/50 focus-visible:bg-site-tint focus-visible:outline-none md:grid-cols-[minmax(0,15rem)_minmax(0,1fr)_5.5rem_5.5rem_6.5rem]"
                aria-label={`${r.name}: ${signed(real)} after inflation, ${signed(nom)} in local money${bite != null ? `; inflation took ${bite.toFixed(1)} points` : ''}`}
              >
                <span className="flex min-w-0 items-center gap-3">
                  <span className="tabular w-5 shrink-0 text-right text-[12px] text-site-ink-faint">
                    {i + 1}
                  </span>
                  <Flag iso2={r.iso2} name={r.name} size={24} />
                  <span className="min-w-0">
                    <span className="block truncate text-[14.5px] font-medium text-site-ink">
                      {r.name}
                    </span>
                    {r.coverage && (
                      <span className="block truncate text-[12px] text-site-ink-faint">
                        {r.coverage} only
                      </span>
                    )}
                  </span>
                </span>
                <span
                  className="col-span-2 row-start-2 md:col-span-1 md:row-start-auto"
                  aria-hidden
                >
                  <span className="relative block h-6">
                    <span className="absolute inset-x-0 top-1/2 h-px -translate-y-1/2 bg-site-hairline" />
                    <span
                      className="absolute top-0 bottom-0 w-px bg-site-ink/25"
                      style={{ left: `${zero}%` }}
                    />
                    {a != null && b != null && (
                      <span
                        className="absolute top-1/2 h-[3px] -translate-y-1/2 rounded-full bg-[linear-gradient(90deg,rgba(208,84,74,.35),rgba(208,84,74,.6))]"
                        style={{ left: `${Math.min(a, b)}%`, width: `${Math.abs(b - a)}%` }}
                      />
                    )}
                    {b != null && (
                      <span
                        className="absolute top-1/2 size-3 -translate-x-1/2 -translate-y-1/2 rounded-full ring-2 ring-white"
                        style={{ left: `${b}%`, background: NOMINAL }}
                      />
                    )}
                    {a != null && (
                      <span
                        className="absolute top-1/2 size-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full ring-2 ring-white"
                        style={{ left: `${a}%`, background: REAL }}
                      />
                    )}
                  </span>
                </span>
                <span className={cx('tabular text-right text-[14.5px] font-semibold', tone(real))}>
                  {signed(real)}
                </span>
                <span className="tabular hidden text-right text-[14px] text-site-ink-muted md:block">
                  {signed(nom)}
                </span>
                <span className="hidden justify-end md:flex">
                  {spark.length > 3 ? (
                    <Sparkline values={spark} width={96} height={28} />
                  ) : (
                    <span className="text-site-ink-faint">—</span>
                  )}
                </span>
              </Link>
            </li>
          );
        })}
      </ol>
      {missing > 0 && (
        <p className="border-t border-site-hairline px-5 py-3 text-[12.5px] text-site-ink-faint">
          {missing} {missing === 1 ? 'economy has' : 'economies have'} too little history for this
          period.
        </p>
      )}
    </div>
  );
}

function HousingMap({
  rows,
  basis,
  horizon,
}: {
  rows: ApiHousingRow[];
  basis: Basis;
  horizon: Horizon;
}) {
  const router = useRouter();
  const values = useMemo(() => {
    const out: Record<string, number> = {};
    for (const r of rows) {
      const v = growth(r, basis, horizon);
      if (v != null) out[r.iso3] = v;
    }
    return out;
  }, [rows, basis, horizon]);
  return (
    <div className="rounded-card border border-site-hairline bg-white p-4 shadow-soft-md sm:p-6">
      <WorldMap
        values={values}
        format={(v) => signed(v)}
        better="neutral"
        onSelect={(iso3) => {
          if (values[iso3] != null) router.push(`/countries/${iso3}#housing`);
        }}
        height={460}
      />
      <p className="mt-3 text-center text-[13px] text-site-ink-faint">
        Grey: no BIS index. Click a coloured country for its full history.
      </p>
    </div>
  );
}

// ── affordability ─────────────────────────────────────────────────────────────

function AffordabilitySection({
  countries,
}: {
  countries: { iso3: string; name: string; lending: number | null; lendingYear: number | null }[];
}) {
  const id = useId();
  const withRate = useMemo(
    () => countries.filter((c) => c.lending != null).sort((a, b) => a.name.localeCompare(b.name)),
    [countries],
  );
  const [iso3, setIso3] = useState('IND');
  const picked = withRate.find((c) => c.iso3 === iso3);
  const [price, setPrice] = useState('5000000');
  const [income, setIncome] = useState('1800000');
  const [down, setDown] = useState('20');
  const [rate, setRate] = useState<string | null>(null);
  const [years, setYears] = useState('20');
  const r = rate ?? (picked?.lending != null ? picked.lending.toFixed(2) : '8');
  const res = affordability({
    price: Number(price),
    annualIncome: Number(income),
    downPct: Number(down),
    ratePct: Number(r),
    years: Number(years),
  });
  const fmt = (v: number) => Math.round(v).toLocaleString('en-US');
  const field =
    'tabular min-h-[44px] w-full rounded-[12px] bg-site-surface px-3.5 text-[15px] text-site-ink ring-1 ring-site-hairline outline-none focus-visible:ring-2 focus-visible:ring-site-tide';
  const bandTone =
    res?.band === 'comfortable'
      ? 'bg-site-leaf'
      : res?.band === 'stretched'
        ? 'bg-[#c97a1f]'
        : 'bg-site-coral';
  return (
    <section aria-labelledby="afford-h" className="mt-24">
      <h2
        id="afford-h"
        className="font-serif text-[clamp(28px,3.2vw,40px)] leading-tight text-site-ink"
      >
        Could you afford it?
      </h2>
      <p className="mt-2 max-w-[62ch] text-[15px] leading-relaxed text-site-ink-muted">
        The index shows how prices move, not what a home costs. Enter a real price and your income,
        in any one currency, and see the monthly payment and how much of your pay it would take.
      </p>
      <div className="mt-8 grid grid-cols-[minmax(0,1fr)] gap-5 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
        <div className="rounded-card border border-site-hairline bg-white p-6 shadow-soft-md sm:p-7">
          <div className="grid gap-4 sm:grid-cols-2">
            <Select
              label="Use this country’s bank lending rate"
              value={iso3}
              onChange={(e) => {
                setIso3(e.target.value);
                setRate(null);
              }}
              options={withRate.map((c) => ({ value: c.iso3, label: c.name }))}
              className="sm:col-span-2"
            />
            {(
              [
                ['Home price', price, setPrice, 14],
                ['Household income a year', income, setIncome, 14],
                ['Down payment (%)', down, setDown, 4],
                ['Interest rate (% a year)', r, setRate, 6],
              ] as const
            ).map(([label, value, set, len]) => (
              <label key={label} htmlFor={`${id}-${label}`} className="flex flex-col gap-1.5">
                <span className="flex items-baseline justify-between gap-2 text-[12.5px] font-medium text-site-ink-muted">
                  <span>{label}</span>
                  {len === 14 && Number(value) >= 1000 && (
                    <span className="tabular font-normal text-site-ink-faint">
                      {fmt(Number(value))}
                    </span>
                  )}
                </span>
                <input
                  id={`${id}-${label}`}
                  inputMode="decimal"
                  value={value}
                  onChange={(e) => (set as (v: string) => void)(cleanNumber(e.target.value, len))}
                  className={field}
                />
              </label>
            ))}
            <Select
              label="Term"
              value={years}
              onChange={(e) => setYears(e.target.value)}
              options={['10', '15', '20', '25', '30'].map((y) => ({
                value: y,
                label: `${y} years`,
              }))}
            />
          </div>
          <p className="mt-4 text-[12.5px] leading-relaxed text-site-ink-faint">
            {picked
              ? `${picked.name}: average bank lending rate ${picked.lending!.toFixed(2)}% (World Bank, ${picked.lendingYear}). Mortgage rates are often a little lower.`
              : 'Pick a country to start from its bank lending rate.'}
          </p>
        </div>

        <div
          className="bg-forest rounded-card p-6 text-white shadow-card sm:p-7"
          aria-live="polite"
        >
          {res ? (
            <>
              <p className="text-[13px] text-white/60">Monthly payment</p>
              <p className="tabular font-serif text-[clamp(36px,4vw,48px)] leading-none">
                {fmt(res.monthly)}
              </p>
              <div className="mt-6">
                <div className="flex items-baseline justify-between text-[13px]">
                  <span className="text-white/70">Share of monthly income</span>
                  <span className="tabular text-[18px] font-semibold">
                    {(res.share * 100).toFixed(0)}%
                  </span>
                </div>
                <div className="relative mt-2 h-2.5 overflow-hidden rounded-full bg-white/12">
                  <div
                    className={cx(
                      'h-full rounded-full transition-[width] duration-500 ease-out-expo',
                      bandTone,
                    )}
                    style={{ width: `${Math.min(100, res.share * 100)}%` }}
                  />
                  <span
                    className="absolute inset-y-0 w-px bg-white/50"
                    style={{ left: '30%' }}
                    aria-hidden
                  />
                  <span
                    className="absolute inset-y-0 w-px bg-white/30"
                    style={{ left: '40%' }}
                    aria-hidden
                  />
                </div>
                <p className="mt-2 text-[13px] text-white/80">{BAND_TEXT[res.band]}</p>
              </div>
              <dl className="mt-6 grid grid-cols-2 gap-4 border-t border-white/12 pt-5 text-[13px]">
                <div>
                  <dt className="text-white/60">Price in years of income</dt>
                  <dd className="tabular mt-1 font-serif text-[24px]">
                    {res.priceToIncome.toFixed(1)}
                  </dd>
                </div>
                <div>
                  <dt className="text-white/60">Loan</dt>
                  <dd className="tabular mt-1 font-serif text-[24px]">{fmt(res.loan)}</dd>
                </div>
                <div className="col-span-2">
                  <dt className="text-white/60">Total interest over {years} years</dt>
                  <dd className="tabular mt-1 font-serif text-[24px]">{fmt(res.totalInterest)}</dd>
                </div>
              </dl>
            </>
          ) : (
            <p className="text-[15px] leading-relaxed text-white/75">
              Enter a price and an income above zero, a down payment under 100% and a rate to see
              the result.
            </p>
          )}
        </div>
      </div>
      <SourceNote
        className="mt-5"
        source="KUBER calculation; lending rates from the World Bank"
        href="https://data.worldbank.org/indicator/FR.INR.LEND"
        note="Gross income, fixed rate, no fees or taxes. The 30% and 40% marks are common lender rules of thumb"
        advice
      />
    </section>
  );
}
