'use client';

import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { type CSSProperties, useId, useMemo, useState } from 'react';
import { useCountryLive } from '@/features/countries/data';
import { LoanCalculator } from '@/features/loans/loan-calculator';
import { niceAmount } from '@/features/loans/math';
import {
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
import { api } from '@/lib/api/client';
import { type ApiCountryRates, type ApiRatePoint, siteApi } from '@/lib/api/site';
import {
  change12m,
  type CloseSeries,
  type CurvePoint,
  curveAt,
  curveShape,
  divergingSpan,
  inScope,
  isStale,
  latestDate,
  matchQuery,
  monthLabel,
  type Scope,
  SCOPES,
  shiftYears,
  type SortKey,
  sortRates,
  summariseCentral,
  TENORS,
} from './board';

const MIN = 60_000;
const TIDE = 'var(--site-tide)';
const PAST = '#9fb3bf';

const pct = (v: number | null | undefined, d = 2) =>
  v == null || !Number.isFinite(v) ? '—' : `${v < 0 ? '−' : ''}${Math.abs(v).toFixed(d)}%`;
const pts = (v: number | null | undefined) =>
  v == null || !Number.isFinite(v)
    ? '—'
    : Math.abs(v) < 0.005
      ? '0.00'
      : `${v > 0 ? '+' : '−'}${Math.abs(v).toFixed(2)}`;
/** For a borrower a cut is good news, so cuts are green and hikes red. */
const moveTone = (v: number | null | undefined) =>
  v == null || Math.abs(v) <= 0.05
    ? 'text-site-ink-muted'
    : v < 0
      ? 'text-site-leaf'
      : 'text-site-coral';
const realTone = (v: number | null | undefined) =>
  v == null ? 'text-site-ink-faint' : v < 0 ? 'text-site-coral' : 'text-site-ink';

export function useRatesBoard() {
  return useQuery({
    queryKey: ['rates', 'board'],
    queryFn: ({ signal }) => siteApi.rates(signal),
    staleTime: 60 * MIN,
    retry: 1,
  });
}

export function RatesView() {
  const q = useRatesBoard();
  const rows = useMemo(() => q.data?.data.countries ?? [], [q.data]);
  const failed = q.isError || (!q.isLoading && rows.length === 0);
  const usa = rows.find((r) => r.iso3 === 'USA');

  return (
    <>
      <PageHeader
        eyebrow="Rates and loans"
        live={!failed && !q.isLoading}
        title="What money costs, country by country"
        lede="Central-bank rates, government bond yields and what banks charge to lend, set against inflation. A rate below inflation means savers lose ground and borrowers gain it."
      />

      <Container size="nav" className="pb-24">
        <SummaryStrip loading={q.isLoading} failed={failed} rows={rows} />

        <BoardSection
          rows={rows}
          loading={q.isLoading}
          failed={failed}
          onRetry={() => void q.refetch()}
        />

        <CurveSection fedFunds={usa?.policy_rate ?? null} mortgage={q.data?.data.us_mortgage_30y} />

        <LoanSection
          rows={rows}
          loading={q.isLoading}
          mortgage={q.data?.data.us_mortgage_30y ?? null}
        />
      </Container>
    </>
  );
}

// ── summary ───────────────────────────────────────────────────────────────────

function SummaryStrip({
  loading,
  failed,
  rows,
}: {
  loading: boolean;
  failed: boolean;
  rows: ApiCountryRates[];
}) {
  const s = useMemo(() => summariseCentral(rows), [rows]);
  if (failed) return null;
  const of = (n: number) => (loading ? '…' : `${n}`);
  const items = [
    {
      label: 'Cut rates in the last year',
      value: of(s.cutting),
      sub: loading ? '' : `of ${s.count - s.stale} central banks with a recent reading`,
      tone: 'text-site-leaf',
    },
    {
      label: 'Raised rates',
      value: of(s.hiking),
      sub: loading ? '' : 'higher than 12 months ago',
      tone: 'text-site-coral',
    },
    {
      label: 'Held steady',
      value: of(s.holding),
      sub: loading ? '' : 'within 0.05 points',
    },
    {
      label: 'Rate below inflation',
      value: of(s.negativeReal),
      sub: loading ? '' : 'negative real policy rate',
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

const DEFAULT_SORT: Record<Scope, SortKey> = { central: 'policy', all: 'lending' };

interface Column {
  key: SortKey;
  label: string;
  /** Short help shown as the header's title. */
  help: string;
  className?: string;
}

const CENTRAL_COLS: Column[] = [
  { key: 'policy', label: 'Policy rate', help: 'The rate the central bank sets' },
  { key: 'change', label: '12-month move', help: 'Points up or down on a year ago' },
  { key: 'yield', label: '10-year bond', help: 'Government 10-year yield' },
  { key: 'cpi', label: 'Inflation', help: 'Consumer prices, year on year' },
  { key: 'real', label: 'Real rate', help: 'Policy rate minus inflation' },
];

const ALL_COLS: Column[] = [
  { key: 'lending', label: 'Bank lending', help: 'Average rate banks charge on loans' },
  { key: 'real_interest', label: 'Real lending', help: 'Lending rate less GDP inflation' },
  { key: 'spread', label: 'Spread', help: 'Lending rate minus deposit rate' },
  { key: 'credit', label: 'Credit, % of GDP', help: 'Bank credit to the private sector' },
];

const CENTRAL_GRID =
  'md:grid-cols-[minmax(0,14rem)_6.5rem_7rem_6rem_6rem_minmax(0,1fr)] lg:grid-cols-[minmax(0,15rem)_7rem_minmax(0,9rem)_6.5rem_6.5rem_minmax(0,1fr)]';
const ALL_GRID = 'md:grid-cols-[minmax(0,1fr)_8rem_8rem_7rem_9rem]';

function BoardSection({
  rows,
  loading,
  failed,
  onRetry,
}: {
  rows: ApiCountryRates[];
  loading: boolean;
  failed: boolean;
  onRetry: () => void;
}) {
  const searchId = useId();
  const [scope, setScope] = useState<Scope>('central');
  const [sort, setSort] = useState<{ key: SortKey; dir: 'asc' | 'desc' }>({
    key: 'policy',
    dir: 'desc',
  });
  const [query, setQuery] = useState('');
  const scoped = useMemo(() => inScope(rows, scope), [rows, scope]);
  const shown = useMemo(
    () =>
      sortRates(
        scoped.filter((r) => matchQuery(r, query)),
        sort.key,
        sort.dir,
      ),
    [scoped, query, sort],
  );
  const span = useMemo(() => divergingSpan(scoped.map((r) => r.real_policy_rate)), [scoped]);

  const changeScope = (s: Scope) => {
    setScope(s);
    setSort({ key: DEFAULT_SORT[s], dir: 'desc' });
  };
  const toggle = (key: SortKey) =>
    setSort((cur) =>
      cur.key === key
        ? { key, dir: cur.dir === 'desc' ? 'asc' : 'desc' }
        : { key, dir: key === 'name' ? 'asc' : 'desc' },
    );
  const cols = scope === 'central' ? CENTRAL_COLS : ALL_COLS;

  return (
    <section aria-labelledby="board-h" className="mt-14">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2
            id="board-h"
            className="font-serif text-[clamp(28px,3.2vw,40px)] leading-tight text-site-ink"
          >
            The board
          </h2>
          <p className="mt-2 max-w-[62ch] text-[15px] leading-relaxed text-site-ink-muted">
            {scope === 'central'
              ? 'Monthly readings for the economies whose central-bank rate is published. The bar shows the real rate: left of the line, inflation is running ahead of the rate.'
              : 'Annual World Bank figures for every country that reports them. Bank rates lag by a year or more, so each figure carries its year.'}
          </p>
        </div>
        <div className="flex flex-wrap items-end gap-2">
          <Segmented
            label="Which rates"
            size="sm"
            value={scope}
            onChange={changeScope}
            options={SCOPES}
          />
          <label htmlFor={searchId} className="sr-only">
            Find a country
          </label>
          <input
            id={searchId}
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value.slice(0, 60))}
            placeholder="Find a country"
            className="min-h-[40px] w-[min(220px,100%)] rounded-full bg-white px-4 text-[14px] text-site-ink shadow-soft-sm ring-1 ring-site-hairline outline-none placeholder:text-site-ink-faint focus-visible:ring-2 focus-visible:ring-site-tide"
          />
        </div>
      </div>

      <div className="mt-6">
        {failed ? (
          <Unavailable what="Rates data" onRetry={onRetry} />
        ) : loading ? (
          <div className="rounded-card border border-site-hairline bg-white p-6 shadow-soft-md">
            <p className="mb-4 text-[13.5px] text-site-ink-muted">
              Gathering rates from FRED and the World Bank. The first load of the day can take up to
              a minute.
            </p>
            <SkeletonRows rows={10} />
          </div>
        ) : (
          <div className="overflow-hidden rounded-card border border-site-hairline bg-white shadow-soft-md">
            <div
              className={cx(
                'hidden items-end gap-4 border-b border-site-hairline px-5 py-3 text-[12.5px] text-site-ink-muted md:grid',
                scope === 'central' ? CENTRAL_GRID : ALL_GRID,
              )}
            >
              <SortHeader
                label="Country"
                help="Sort by name"
                active={sort.key === 'name'}
                dir={sort.dir}
                onClick={() => toggle('name')}
                align="left"
              />
              {cols.map((c) => (
                <SortHeader
                  key={c.key}
                  label={c.label}
                  help={c.help}
                  active={sort.key === c.key}
                  dir={sort.dir}
                  onClick={() => toggle(c.key)}
                  align={c.key === 'real' ? 'left' : 'right'}
                />
              ))}
            </div>
            {/* Phones: one sort control instead of the header row. */}
            <div className="flex items-center justify-between gap-3 border-b border-site-hairline px-5 py-3 md:hidden">
              <Select
                label="Sort by"
                hideLabel
                value={sort.key}
                onChange={(e) => {
                  const key = e.target.value as SortKey;
                  setSort({ key, dir: key === 'name' ? 'asc' : 'desc' });
                }}
                options={[
                  { value: 'name', label: 'Sort: country' },
                  ...cols.map((c) => ({ value: c.key, label: `Sort: ${c.label.toLowerCase()}` })),
                ]}
                className="w-[min(240px,100%)]"
              />
              <button
                type="button"
                onClick={() => setSort((s) => ({ ...s, dir: s.dir === 'desc' ? 'asc' : 'desc' }))}
                className="min-h-[40px] shrink-0 rounded-full px-3 text-[13px] whitespace-nowrap text-site-ink-muted ring-1 ring-site-hairline focus-visible:ring-2 focus-visible:ring-site-tide focus-visible:outline-none"
                aria-label={`Order: ${sort.dir === 'desc' ? 'highest first' : 'lowest first'}. Switch.`}
              >
                {sort.dir === 'desc' ? 'Highest first' : 'Lowest first'}
              </button>
            </div>
            {shown.length === 0 ? (
              <p className="px-5 py-10 text-center text-[14.5px] text-site-ink-muted">
                No country matches “{query}” in this view.{' '}
                <button
                  type="button"
                  onClick={() => setQuery('')}
                  className="font-medium text-site-tide underline underline-offset-2"
                >
                  Clear the search
                </button>
              </p>
            ) : (
              <ol>
                {shown.map((r) => (
                  <li key={r.iso3} className="border-b border-site-hairline/70 last:border-0">
                    {scope === 'central' ? <CentralRow r={r} span={span} /> : <WideRow r={r} />}
                  </li>
                ))}
              </ol>
            )}
          </div>
        )}
      </div>
      <SourceNote
        className="mt-5"
        source="FRED (OECD, Eurostat, Federal Reserve) and World Bank WDI"
        href="https://fred.stlouisfed.org"
        note="Policy rates, yields and inflation are monthly. An inflation or yield reading more than six months away from the rate shows its month in grey, and the real rate is left blank. Bank lending figures are annual"
      />
    </section>
  );
}

function SortHeader({
  label,
  help,
  active,
  dir,
  onClick,
  align,
}: {
  label: string;
  help: string;
  active: boolean;
  dir: 'asc' | 'desc';
  onClick: () => void;
  align: 'left' | 'right';
}) {
  return (
    <span className={align === 'right' ? 'text-right' : 'text-left'}>
      <button
        type="button"
        onClick={onClick}
        title={help}
        aria-pressed={active}
        aria-label={`Sort by ${label.toLowerCase()}${active ? `, now ${dir === 'asc' ? 'lowest' : 'highest'} first` : ''}`}
        className={cx(
          'inline-flex items-center gap-1 rounded-md transition-colors hover:text-site-ink focus-visible:ring-2 focus-visible:ring-site-tide focus-visible:outline-none',
          active && 'font-semibold text-site-ink',
        )}
      >
        {label}
        <span aria-hidden className={cx('text-[10px]', !active && 'opacity-0')}>
          {dir === 'asc' ? '▲' : '▼'}
        </span>
      </button>
    </span>
  );
}

function CountryCell({ r, sub }: { r: ApiCountryRates; sub?: string }) {
  return (
    <span className="flex min-w-0 items-center gap-3">
      <Flag iso2={r.iso2} name={r.name} size={24} />
      <span className="min-w-0">
        <span className="block truncate text-[14.5px] font-medium text-site-ink">{r.name}</span>
        {sub && <span className="block truncate text-[12px] text-site-ink-faint">{sub}</span>}
      </span>
    </span>
  );
}

function CentralRow({ r, span }: { r: ApiCountryRates; span: number }) {
  const p = r.policy_rate!;
  const move = change12m(p);
  const real = r.real_policy_rate;
  const spark = p.values.slice(-24);
  return (
    <Link
      href={`/countries/${r.iso3}#loans`}
      className={cx(
        'grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-2 px-5 py-3 transition-colors hover:bg-site-tint/50 focus-visible:bg-site-tint focus-visible:outline-none',
        CENTRAL_GRID,
      )}
      aria-label={`${r.name}: policy rate ${pct(p.value)} (${monthLabel(p.date)}), ${move == null ? 'no 12-month history' : `${pts(move)} points on a year ago`}, 10-year yield ${dated(r.yield_10y, p.date)}, inflation ${dated(r.cpi_yoy, p.date, 1)}, real rate ${real == null ? 'not available' : pct(real)}`}
    >
      <CountryCell r={r} sub={`${p.label}, ${monthLabel(p.date)}`} />
      <span className="flex items-center justify-end gap-3">
        <span className="hidden lg:inline-flex" aria-hidden>
          {spark.length > 3 && <Sparkline values={spark} width={56} height={22} color={TIDE} />}
        </span>
        <span className="tabular text-right font-serif text-[20px] leading-none text-site-ink">
          {pct(p.value)}
        </span>
      </span>
      <span
        className={cx(
          'tabular col-start-1 row-start-2 text-[13px] md:col-auto md:row-auto md:text-right md:text-[14px]',
          moveTone(move),
        )}
      >
        <span className="md:hidden text-site-ink-faint">12 months: </span>
        {move == null ? '—' : `${pts(move)} pts`}
      </span>
      <Reading point={r.yield_10y} refDate={p.date} />
      <Reading point={r.cpi_yoy} refDate={p.date} digits={1} />
      <span className="col-start-2 row-start-2 flex items-center justify-end gap-3 md:col-auto md:row-auto md:justify-start">
        <RealBar value={real} span={span} />
        <span
          className={cx(
            'tabular text-right text-[13px] font-semibold md:w-[4.5rem] md:text-[14px]',
            realTone(real),
          )}
        >
          <span className="font-normal text-site-ink-faint md:hidden">Real rate </span>
          {real == null ? '—' : pct(real)}
        </span>
      </span>
    </Link>
  );
}

/** Text for screen readers: the value, and its month when it is out of step with the rate. */
const dated = (pt: ApiRatePoint | null, ref: string, d = 2) =>
  !pt
    ? 'not available'
    : `${pct(pt.value, d)}${isStale(pt.date, ref) ? ` (${monthLabel(pt.date)})` : ''}`;

/** A monthly reading; when it is over six months away from the policy rate, its month is shown. */
function Reading({
  point,
  refDate,
  digits = 2,
}: {
  point: ApiRatePoint | null;
  refDate: string;
  digits?: number;
}) {
  const old = !!point && isStale(point.date, refDate);
  return (
    <span className="hidden text-right text-[14px] md:block">
      <span className={cx('tabular block', old ? 'text-site-ink-faint' : 'text-site-ink-muted')}>
        {pct(point?.value, digits)}
      </span>
      {old && (
        <span className="block text-[11px] text-site-ink-faint" title="Latest published reading">
          {monthLabel(point.date)}
        </span>
      )}
    </span>
  );
}

/** A bar from zero to the real rate on a symmetric axis; red when below zero. */
function RealBar({ value, span }: { value: number | null; span: number }) {
  const w = value == null ? 0 : (Math.min(span, Math.abs(value)) / span) * 50;
  return (
    <span aria-hidden className="relative hidden h-5 min-w-[5rem] flex-1 sm:block">
      <span className="absolute inset-x-0 top-1/2 h-px -translate-y-1/2 bg-site-hairline" />
      <span className="absolute top-0 bottom-0 left-1/2 w-px bg-site-ink/25" />
      {value != null && (
        <span
          className={cx(
            'absolute top-1/2 h-2 -translate-y-1/2',
            value < 0 ? 'rounded-l-full bg-site-coral/70' : 'rounded-r-full bg-site-leaf/70',
          )}
          style={value < 0 ? { right: '50%', width: `${w}%` } : { left: '50%', width: `${w}%` }}
        />
      )}
    </span>
  );
}

function YearValue({
  v,
  d = 2,
  suffix = '%',
}: {
  v: { value: number; year: number } | null;
  d?: number;
  suffix?: string;
}) {
  if (!v) return <span className="text-site-ink-faint">—</span>;
  return (
    <span className="tabular">
      {v.value < 0 ? '−' : ''}
      {Math.abs(v.value).toFixed(d)}
      {suffix}
      <span className="ml-1.5 text-[11.5px] text-site-ink-faint">{v.year}</span>
    </span>
  );
}

function WideRow({ r }: { r: ApiCountryRates }) {
  const ri = r.real_interest;
  return (
    <Link
      href={`/countries/${r.iso3}#loans`}
      className={cx(
        'grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 px-5 py-3 transition-colors hover:bg-site-tint/50 focus-visible:bg-site-tint focus-visible:outline-none',
        ALL_GRID,
      )}
      aria-label={`${r.name}: bank lending ${r.lending_rate ? `${pct(r.lending_rate.value)} in ${r.lending_rate.year}` : 'not reported'}, real lending ${ri ? `${pct(ri.value)} in ${ri.year}` : 'not reported'}`}
    >
      <CountryCell r={r} />
      <span className="text-right font-serif text-[19px] leading-none text-site-ink">
        <YearValue v={r.lending_rate} />
      </span>
      <span
        className={cx(
          'col-span-2 text-[13px] md:col-span-1 md:text-right md:text-[14px]',
          ri && ri.value < 0 ? 'text-site-coral' : 'text-site-ink-muted',
        )}
      >
        <span className="md:hidden text-site-ink-faint">Real lending: </span>
        <YearValue v={ri} />
      </span>
      <span className="hidden text-right text-[14px] text-site-ink-muted md:block">
        <YearValue v={r.interest_spread} />
      </span>
      <span className="hidden text-right text-[14px] text-site-ink-muted md:block">
        <YearValue v={r.private_credit} d={0} />
      </span>
    </Link>
  );
}

// ── US Treasury curve ─────────────────────────────────────────────────────────

const SHAPE_TEXT = {
  normal:
    'Normal: long-term borrowing costs more than short-term, as lenders ask to be paid for waiting.',
  flat: 'Flat: lenders want about the same for two years as for ten. Often a sign that markets expect rates to fall.',
  inverted:
    'Inverted: two-year money costs more than ten-year. Historically this has come before many US recessions, though not every time.',
} as const;

function useTreasuryCloses() {
  return useQuery({
    queryKey: ['rates', 'ust-closes'],
    queryFn: ({ signal }) =>
      api.closes(
        TENORS.map(([s]) => s),
        400,
        signal,
      ),
    staleTime: 30 * MIN,
    retry: 1,
  });
}

function CurveSection({
  fedFunds,
  mortgage,
}: {
  fedFunds: ApiRatePoint | null;
  mortgage: ApiRatePoint | null | undefined;
}) {
  const q = useTreasuryCloses();
  const series = useMemo<CloseSeries[]>(() => q.data?.data ?? [], [q.data]);
  const last = latestDate(series);
  const yearAgo = last ? shiftYears(last, 1) : null;
  const now = useMemo(() => (last ? curveAt(series, last) : []), [series, last]);
  const then = useMemo(() => (yearAgo ? curveAt(series, yearAgo) : []), [series, yearAgo]);
  const hasPast = !!series.length && series.some((s) => s.dates[0]! <= yearAgo!);
  const shape = curveShape(now);
  const failed = q.isError || (!q.isLoading && now.length < 3);

  return (
    <section aria-labelledby="curve-h" className="mt-24">
      <h2
        id="curve-h"
        className="font-serif text-[clamp(28px,3.2vw,40px)] leading-tight text-site-ink"
      >
        The US Treasury curve
      </h2>
      <p className="mt-2 max-w-[62ch] text-[15px] leading-relaxed text-site-ink-muted">
        What the US government pays to borrow for one month up to thirty years. Most of the
        world&rsquo;s loans are priced off these yields, so the shape of the curve travels well
        beyond the United States.
      </p>
      <div className="mt-8 grid grid-cols-[minmax(0,1fr)] gap-5 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <div className="rounded-card border border-site-hairline bg-white p-5 shadow-soft-md sm:p-6">
          {failed ? (
            <Unavailable what="Treasury yields" onRetry={() => void q.refetch()} />
          ) : q.isLoading ? (
            <Skeleton className="h-[300px] w-full" style={{ borderRadius: 22 }} />
          ) : (
            <>
              <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-[12.5px] text-site-ink-muted">
                <span className="flex items-center gap-1.5">
                  <span className="h-[3px] w-4 rounded-full" style={{ background: TIDE }} />
                  {shortDay(last)}
                </span>
                {hasPast && (
                  <span className="flex items-center gap-1.5">
                    <span
                      className="h-0 w-4 border-t-2 border-dashed"
                      style={{ borderColor: PAST }}
                    />
                    A year earlier, {shortDay(yearAgo)}
                  </span>
                )}
              </div>
              <CurveChart now={now} then={hasPast ? then : []} />
              <TenorTable now={now} then={hasPast ? then : []} />
            </>
          )}
        </div>

        <div className="flex flex-col gap-5">
          <div className="bg-forest rounded-card p-6 text-white shadow-card sm:p-7">
            <p className="text-[13px] text-white/60">10-year minus 2-year</p>
            <p className="tabular mt-1 font-serif text-[clamp(34px,4vw,44px)] leading-none">
              {shape.spread == null ? '—' : `${pts(shape.spread)} pts`}
            </p>
            <p className="mt-4 text-[14px] leading-relaxed text-white/80">
              {shape.shape ? SHAPE_TEXT[shape.shape] : 'Waiting for the 2- and 10-year yields.'}
            </p>
          </div>
          <div className="grid grid-cols-[minmax(0,1fr)] gap-5 sm:grid-cols-2 lg:grid-cols-1">
            <RateStat
              label="30-year fixed mortgage"
              point={mortgage ?? null}
              sparkPoints={104}
              yearBack={52}
              note="Freddie Mac weekly survey"
            />
            <RateStat
              label="Fed funds rate"
              point={fedFunds}
              sparkPoints={24}
              yearBack={12}
              note="Monthly effective rate"
            />
          </div>
        </div>
      </div>
      <SourceNote
        className="mt-5"
        source="US Treasury par yields, end of day; Freddie Mac PMMS and Federal Reserve via FRED"
        href="https://home.treasury.gov/resource-center/data-chart-center/interest-rates"
        asOf={last}
      />
    </section>
  );
}

const shortDay = (iso: string | null) => {
  if (!iso) return '';
  const d = new Date(`${iso}T00:00:00Z`);
  return d.toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });
};

function RateStat({
  label,
  point,
  sparkPoints,
  yearBack,
  note,
}: {
  label: string;
  point: ApiRatePoint | null;
  sparkPoints: number;
  /** How many observations make a year in this series (52 weekly, 12 monthly). */
  yearBack: number;
  note: string;
}) {
  if (!point) {
    return (
      <div className="rounded-card border border-site-hairline bg-white p-5 shadow-soft-sm">
        <p className="text-[13px] text-site-ink-muted">{label}</p>
        <p className="mt-2 text-[14px] text-site-ink-faint">Not available right now.</p>
      </div>
    );
  }
  const ago = point.values.length > yearBack ? point.values.at(-1 - yearBack) : undefined;
  const move = ago == null ? null : point.value - ago;
  return (
    <div className="rounded-card border border-site-hairline bg-white p-5 shadow-soft-sm">
      <p className="text-[13px] text-site-ink-muted">{label}</p>
      <div className="mt-2 flex items-end justify-between gap-3">
        <p className="tabular font-serif text-[30px] leading-none text-site-ink">
          {pct(point.value)}
        </p>
        <Sparkline
          values={point.values.slice(-sparkPoints)}
          width={88}
          height={30}
          color={TIDE}
          label={`${label}, recent history`}
        />
      </div>
      <p className="mt-2 text-[12.5px] text-site-ink-faint">
        <span className={moveTone(move)}>
          {move == null ? '' : `${pts(move)} pts on a year ago. `}
        </span>
        {note}, {shortDay(point.date.slice(0, 10))}
      </p>
    </div>
  );
}

const W = 640;
const H = 300;
const PAD = { l: 44, r: 16, t: 16, b: 30 };

function niceTicks(lo: number, hi: number): { ticks: number[]; digits: number } {
  const step = hi - lo > 3 ? 1 : hi - lo > 1.2 ? 0.5 : 0.25;
  const ticks: number[] = [];
  for (let v = Math.ceil(lo / step) * step; v <= hi + 1e-9; v += step)
    ticks.push(Number(v.toFixed(2)));
  return { ticks, digits: step === 1 ? 0 : step === 0.5 ? 1 : 2 };
}

function CurveChart({ now, then }: { now: CurvePoint[]; then: CurvePoint[] }) {
  const [hover, setHover] = useState<number | null>(null);
  const labels = TENORS.map(([, l]) => l);
  const all = [...now, ...then].map((p) => p.value);
  const lo = Math.floor((Math.min(...all) - 0.15) * 4) / 4;
  const hi = Math.ceil((Math.max(...all) + 0.15) * 4) / 4;
  const x = (label: string) =>
    PAD.l +
    (labels.indexOf(label as (typeof labels)[number]) / (labels.length - 1)) * (W - PAD.l - PAD.r);
  const y = (v: number) => PAD.t + ((hi - v) / (hi - lo)) * (H - PAD.t - PAD.b);
  const path = (ps: CurvePoint[]) =>
    ps.map((p, i) => `${i ? 'L' : 'M'}${x(p.label).toFixed(1)},${y(p.value).toFixed(1)}`).join('');
  const { ticks, digits } = niceTicks(lo, hi);
  const h = hover == null ? null : labels[hover]!;
  const hn = h ? now.find((p) => p.label === h) : undefined;
  const ht = h ? then.find((p) => p.label === h) : undefined;

  return (
    <div className="relative mt-3">
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="block h-auto w-full"
        role="img"
        aria-label={`US Treasury yield curve: ${now.map((p) => `${p.label} ${p.value.toFixed(2)}%`).join(', ')}`}
        onMouseLeave={() => setHover(null)}
        onMouseMove={(e) => {
          const rect = e.currentTarget.getBoundingClientRect();
          const px = ((e.clientX - rect.left) / rect.width) * W;
          const i = Math.round(((px - PAD.l) / (W - PAD.l - PAD.r)) * (labels.length - 1));
          setHover(Math.max(0, Math.min(labels.length - 1, i)));
        }}
      >
        {ticks.map((t) => (
          <g key={t}>
            <line x1={PAD.l} x2={W - PAD.r} y1={y(t)} y2={y(t)} stroke="var(--site-hairline)" />
            <text
              x={PAD.l - 8}
              y={y(t)}
              textAnchor="end"
              dominantBaseline="middle"
              className="tabular fill-site-ink-faint text-[11px]"
            >
              {t.toFixed(digits)}%
            </text>
          </g>
        ))}
        {labels.map((l) => (
          <text
            key={l}
            x={x(l)}
            y={H - 8}
            textAnchor="middle"
            className="fill-site-ink-faint text-[11px]"
          >
            {l}
          </text>
        ))}
        {h && (
          <line
            x1={x(h)}
            x2={x(h)}
            y1={PAD.t}
            y2={H - PAD.b}
            stroke="var(--site-ink)"
            strokeOpacity={0.18}
          />
        )}
        {then.length > 1 && (
          <path
            d={path(then)}
            fill="none"
            stroke={PAST}
            strokeWidth={2}
            strokeDasharray="5 5"
            strokeLinejoin="round"
          />
        )}
        <path d={path(now)} fill="none" stroke={TIDE} strokeWidth={3} strokeLinejoin="round" />
        {now.map((p) => (
          <circle
            key={p.label}
            cx={x(p.label)}
            cy={y(p.value)}
            r={p.label === h ? 5 : 3.5}
            fill="white"
            stroke={TIDE}
            strokeWidth={2}
          />
        ))}
      </svg>
      {h && hn && (
        <div
          className="pointer-events-none absolute top-2 rounded-tile bg-white/95 px-3 py-2 text-[12.5px] shadow-soft-md ring-1 ring-site-hairline backdrop-blur"
          style={
            hover! > labels.length / 2
              ? { right: `${100 - (x(h) / W) * 100 + 2}%` }
              : { left: `${(x(h) / W) * 100 + 2}%` }
          }
        >
          <p className="font-semibold text-site-ink">{h}</p>
          <p className="tabular text-site-ink">Now {pct(hn.value)}</p>
          {ht && (
            <p className="tabular text-site-ink-muted">
              Year ago {pct(ht.value)}{' '}
              <span className={moveTone(hn.value - ht.value)}>({pts(hn.value - ht.value)})</span>
            </p>
          )}
        </div>
      )}
    </div>
  );
}

/** Every tenor as numbers: the readable version of the chart, and the one phones rely on. */
function TenorTable({ now, then }: { now: CurvePoint[]; then: CurvePoint[] }) {
  const past = new Map(then.map((p) => [p.label, p.value]));
  return (
    <div className="-mx-1 mt-4 overflow-x-auto px-1">
      <table className="w-full min-w-[34rem] text-[12.5px]">
        <caption className="sr-only">
          US Treasury yields by maturity, now and a year earlier
        </caption>
        <thead>
          <tr className="text-site-ink-faint">
            <th scope="row" className="py-1 pr-2 text-left font-normal">
              Maturity
            </th>
            {now.map((p) => (
              <th key={p.label} scope="col" className="py-1 text-right font-normal">
                {p.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          <tr className="border-t border-site-hairline">
            <th scope="row" className="py-1.5 pr-2 text-left font-normal text-site-ink-muted">
              Yield
            </th>
            {now.map((p) => (
              <td key={p.label} className="tabular py-1.5 text-right font-medium text-site-ink">
                {p.value.toFixed(2)}
              </td>
            ))}
          </tr>
          {then.length > 0 && (
            <tr className="border-t border-site-hairline">
              <th scope="row" className="py-1.5 pr-2 text-left font-normal text-site-ink-muted">
                1-year move
              </th>
              {now.map((p) => {
                const b = past.get(p.label);
                const d = b == null ? null : p.value - b;
                return (
                  <td key={p.label} className={cx('tabular py-1.5 text-right', moveTone(d))}>
                    {pts(d)}
                  </td>
                );
              })}
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}

// ── loan calculator ───────────────────────────────────────────────────────────

const GLOSSARY = [
  [
    'Policy rate',
    'What the central bank charges banks for overnight money. Every other rate in the country is built on top of it.',
  ],
  [
    '10-year bond yield',
    'What the government pays to borrow for ten years. Long fixed-rate mortgages tend to follow it more than the policy rate.',
  ],
  [
    'Real rate',
    'The rate minus inflation. Positive, and savers gain buying power; negative, and debts shrink in real terms.',
  ],
  [
    'Lending spread',
    'What banks charge borrowers minus what they pay savers. A wide spread usually means risky lending or little competition.',
  ],
] as const;

function LoanSection({
  rows,
  loading,
  mortgage,
}: {
  rows: ApiCountryRates[];
  loading: boolean;
  mortgage: ApiRatePoint | null;
}) {
  const options = useMemo(() => rows.slice().sort((a, b) => a.name.localeCompare(b.name)), [rows]);
  const [iso3, setIso3] = useState('IND');
  const picked = options.find((r) => r.iso3 === iso3);
  const live = useCountryLive(picked ? iso3 : undefined);
  const currency = live.data?.data.currency;
  const isUs = iso3 === 'USA';
  const suggested =
    isUs && mortgage
      ? mortgage.value
      : picked?.lending_rate
        ? picked.lending_rate.value
        : picked?.policy_rate
          ? picked.policy_rate.value + 2
          : 8;
  const rateSource =
    isUs && mortgage
      ? 'the US 30-year mortgage rate'
      : picked?.lending_rate
        ? `${picked.name}’s ${picked.lending_rate.year} bank lending rate`
        : picked?.policy_rate
          ? `${picked.name}’s policy rate plus 2 points`
          : 'a placeholder 8%, as no rate is published';
  const code = currency?.code ?? 'USD';

  return (
    <section aria-labelledby="loan-h" className="mt-24">
      <h2
        id="loan-h"
        className="font-serif text-[clamp(28px,3.2vw,40px)] leading-tight text-site-ink"
      >
        What would a loan cost you?
      </h2>
      <p className="mt-2 max-w-[62ch] text-[15px] leading-relaxed text-site-ink-muted">
        Pick a country to start from its rate and currency, then change the amount, rate and term.
        The payment is a fixed monthly instalment (EMI).
      </p>
      <div className="mt-8 grid grid-cols-[minmax(0,1fr)] gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
        <div className="flex flex-col gap-5">
          <div className="rounded-card border border-site-hairline bg-white p-6 shadow-soft-md">
            {options.length ? (
              <Select
                label="Country"
                value={iso3}
                onChange={(e) => setIso3(e.target.value)}
                options={options.map((r) => ({ value: r.iso3, label: r.name }))}
              />
            ) : (
              <Skeleton className="h-[44px] w-full" style={{ borderRadius: 12 }} />
            )}
            {picked && (
              <dl className="mt-5 grid grid-cols-2 gap-4 text-[13px]">
                <div>
                  <dt className="text-site-ink-muted">Policy rate</dt>
                  <dd className="tabular mt-1 font-serif text-[22px] text-site-ink">
                    {pct(picked.policy_rate?.value)}
                  </dd>
                </div>
                <div>
                  <dt className="text-site-ink-muted">Bank lending</dt>
                  <dd className="tabular mt-1 font-serif text-[22px] text-site-ink">
                    {pct(picked.lending_rate?.value)}
                    {picked.lending_rate && (
                      <span className="ml-1.5 font-sans text-[12px] text-site-ink-faint">
                        {picked.lending_rate.year}
                      </span>
                    )}
                  </dd>
                </div>
              </dl>
            )}
            {picked && (
              <Link
                href={`/countries/${picked.iso3}#loans`}
                className="link-slide mt-5 inline-block text-[14px] font-medium text-site-tide"
              >
                More on {picked.name}
              </Link>
            )}
          </div>
          <dl className="rounded-card border border-site-hairline bg-white/70 p-6 shadow-soft-sm">
            {GLOSSARY.map(([term, def], i) => (
              <div key={term} className={cx(i > 0 && 'mt-4 border-t border-site-hairline pt-4')}>
                <dt className="text-[14.5px] font-medium text-site-ink">{term}</dt>
                <dd className="mt-1 text-[13.5px] leading-relaxed text-site-ink-muted">{def}</dd>
              </div>
            ))}
          </dl>
        </div>
        {loading || (picked && live.isLoading) ? (
          <Skeleton className="min-h-[420px] w-full" style={{ borderRadius: 28 }} />
        ) : (
          <div>
            <LoanCalculator
              key={`${iso3}-${code}`}
              currency={code}
              defaultAmount={niceAmount(100_000 * (currency?.per_usd ?? 1))}
              suggestedRate={Math.round(suggested * 100) / 100}
              rateSource={rateSource}
            />
            {picked && !currency && !live.isLoading && (
              <p className="mt-3 text-[12.5px] text-site-ink-faint">
                The local currency could not be loaded, so amounts are in US dollars.
              </p>
            )}
          </div>
        )}
      </div>
      <SourceNote
        className="mt-5"
        source="KUBER calculation; rates from FRED and the World Bank; currency from the KUBER FX feed"
        href="https://data.worldbank.org/indicator/FR.INR.LEND"
        note="Fixed rate, monthly payments, no fees or taxes. The default amount is about 100,000 US dollars in local money"
        advice
      />
    </section>
  );
}
