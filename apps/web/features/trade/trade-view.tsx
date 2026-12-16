'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { type CSSProperties, useMemo, useState } from 'react';
import { REGION_SHORT } from '@/features/countries/catalog';
import { WorldMap } from '@/features/countries/world-map';
import { useCountriesAll } from '@/features/site/hooks';
import {
  Button,
  Container,
  cx,
  FilterChip,
  Flag,
  PageHeader,
  Segmented,
  Select,
  SkeletonRows,
  SourceNote,
  Unavailable,
} from '@/features/site/ui';
import { formatByUnit } from '@/lib/indicators';
import {
  bar,
  barSpan,
  type Metric,
  type MetricKey,
  METRIC_BY_KEY,
  METRICS,
  modalYear,
  ofGdp,
  rankTrade,
  summariseTrade,
  toTradeRow,
  type TradeRow,
} from './board';
import { share, TradeBreakdown } from './breakdown';

const ORDERS = [
  { key: 'desc', label: 'Highest' },
  { key: 'asc', label: 'Lowest' },
] as const;

const VIEWS = [
  { key: 'board', label: 'Board' },
  { key: 'map', label: 'Map' },
] as const;

/** Rows shown before "Show all". */
const FIRST = 25;

const TIDE = '#2c6a8c';

/** A metric value, signed for balances: "+$212B", "−4.1%". */
function fmt(v: number | null | undefined, m: Metric): string {
  if (v == null || !Number.isFinite(v)) return '—';
  const s = formatByUnit(v, m.unit);
  return m.signed && v > 0 ? `+${s}` : s;
}

const signTone = (v: number, m: Metric) =>
  !m.signed
    ? 'text-site-ink'
    : v > 0
      ? 'text-site-leaf'
      : v < 0
        ? 'text-site-coral'
        : 'text-site-ink';

export function TradeView() {
  const q = useCountriesAll();
  const rows = useMemo(() => (q.data?.data ?? []).map(toTradeRow), [q.data]);
  const failed = q.isError || (!q.isLoading && rows.length === 0);
  const iso2 = useMemo(() => new Map(rows.map((r) => [r.iso3, r.iso2])), [rows]);

  return (
    <>
      <PageHeader
        eyebrow="Trade"
        live={!failed && !q.isLoading}
        title="Who sells to the world, and who buys from it"
        lede="Exports, imports and trade balances for every country from the World Bank, then a look inside any one of them: its biggest customers, suppliers and products, from customs records filed with the UN."
      />
      <Container size="nav" className="pb-24">
        <SummaryStrip rows={rows} loading={q.isLoading} failed={failed} />
        <BoardSection
          rows={rows}
          loading={q.isLoading}
          failed={failed}
          onRetry={() => void q.refetch()}
        />
        <Explorer rows={rows} iso2={iso2} loading={q.isLoading} />
      </Container>
    </>
  );
}

// ── summary ───────────────────────────────────────────────────────────────────

function SummaryStrip({
  rows,
  loading,
  failed,
}: {
  rows: TradeRow[];
  loading: boolean;
  failed: boolean;
}) {
  const s = useMemo(() => summariseTrade(rows), [rows]);
  if (failed) return null;
  /** The country, and its year when it is older than the board's. */
  const who = (r: TradeRow | null, k: 'exports' | 'net') =>
    !r ? '' : r[k] && s.year != null && r[k]!.year < s.year ? `${r.name}, ${r[k]!.year}` : r.name;
  const usd = METRIC_BY_KEY.exports;
  const net = METRIC_BY_KEY.net;
  const items = [
    {
      label: 'Largest exporter',
      value: loading || !s.topExporter ? '…' : fmt(s.topExporter.exports!.value, usd),
      sub: who(s.topExporter, 'exports'),
    },
    {
      label: 'Largest trade surplus',
      value: loading || !s.topSurplus ? '…' : fmt(s.topSurplus.net!.value, net),
      sub: who(s.topSurplus, 'net'),
      tone: 'text-site-leaf',
    },
    {
      label: 'Largest trade deficit',
      value: loading || !s.topDeficit ? '…' : fmt(s.topDeficit.net!.value, net),
      sub: who(s.topDeficit, 'net'),
      tone: 'text-site-coral',
    },
    {
      label: 'Sold by the ten largest exporters',
      value: loading ? '…' : share(s.top10Share),
      sub: loading ? '' : `of exports from ${s.counted} countries, ${s.year}`,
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

function BoardSection({
  rows,
  loading,
  failed,
  onRetry,
}: {
  rows: TradeRow[];
  loading: boolean;
  failed: boolean;
  onRetry: () => void;
}) {
  const [key, setKey] = useState<MetricKey>('exports');
  const [order, setOrder] = useState<'desc' | 'asc'>('desc');
  const [view, setView] = useState<'board' | 'map'>('board');
  const [region, setRegion] = useState('');
  const [all, setAll] = useState(false);
  const m = METRIC_BY_KEY[key];

  const regions = useMemo(
    () => [...new Set(rows.map((r) => r.region).filter((x): x is string => !!x))].sort(),
    [rows],
  );
  const inRegion = useMemo(
    () => (region ? rows.filter((r) => r.region === region) : rows),
    [rows, region],
  );
  const ranked = useMemo(() => rankTrade(inRegion, key, order), [inRegion, key, order]);
  const year = useMemo(() => modalYear(rows, key), [rows, key]);
  const missing = inRegion.length - ranked.length;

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
          <p className="mt-2 max-w-[60ch] text-[15px] leading-relaxed text-site-ink-muted">
            {m.help}
          </p>
        </div>
        <div className="flex flex-wrap items-end gap-2">
          <Select
            label="Rank by"
            hideLabel
            value={key}
            onChange={(e) => {
              setKey(e.target.value as MetricKey);
              setAll(false);
            }}
            options={METRICS.map((x) => ({
              value: x.key,
              label: `Rank by ${x.label.toLowerCase()}`,
            }))}
            className="w-[min(260px,100%)]"
          />
          <Segmented
            label="Order"
            size="sm"
            value={order}
            onChange={(o) => {
              setOrder(o);
              setAll(false);
            }}
            options={ORDERS}
          />
          <Segmented label="View" size="sm" value={view} onChange={setView} options={VIEWS} />
          <Select
            label="Region"
            hideLabel
            value={region}
            onChange={(e) => {
              setRegion(e.target.value);
              setAll(false);
            }}
            options={[
              { value: '', label: 'All regions' },
              ...regions.map((r) => ({ value: r, label: REGION_SHORT[r] ?? r })),
            ]}
            className="w-[min(240px,100%)]"
          />
        </div>
      </div>

      <div className="mt-6">
        {failed ? (
          <Unavailable what="Trade figures" onRetry={onRetry} />
        ) : loading ? (
          <div className="rounded-card border border-site-hairline bg-white p-6 shadow-soft-md">
            <SkeletonRows rows={10} />
          </div>
        ) : view === 'map' ? (
          <TradeMap rows={inRegion} metric={m} />
        ) : (
          <Board
            rows={ranked}
            metric={m}
            year={year}
            showAll={all}
            onShowAll={() => setAll(true)}
            missing={missing}
          />
        )}
      </div>
      <SourceNote
        className="mt-5"
        source="World Bank World Development Indicators"
        href="https://data.worldbank.org/topic/trade"
        asOf={year ? String(year) : null}
        note="Goods and services, current US dollars. Each figure is the latest a country has published; a year in grey is older than the board’s. The trade balance is shown only when exports and imports are for the same year"
      />
    </section>
  );
}

function Board({
  rows,
  metric,
  year,
  showAll,
  onShowAll,
  missing,
}: {
  rows: TradeRow[];
  metric: Metric;
  year: number | null;
  showAll: boolean;
  onShowAll: () => void;
  missing: number;
}) {
  const span = useMemo(
    () =>
      barSpan(
        rows.map((r) => r[metric.key]!.value),
        metric.signed,
      ),
    [rows, metric],
  );
  const shown = showAll ? rows : rows.slice(0, FIRST);
  const context = metric.unit === 'usd' ? 'Share of GDP' : 'Exports';
  const grid =
    'grid-cols-[minmax(0,1fr)_auto] md:grid-cols-[minmax(0,15rem)_minmax(0,1fr)_7.5rem] lg:grid-cols-[minmax(0,16rem)_minmax(0,1fr)_7.5rem_7rem]';

  if (!rows.length) {
    return (
      <div className="rounded-card border border-site-hairline bg-white px-6 py-12 text-center text-[15px] text-site-ink-muted shadow-soft-md">
        No country in this region publishes this figure.
      </div>
    );
  }
  return (
    <div className="overflow-hidden rounded-card border border-site-hairline bg-white shadow-soft-md">
      <div
        className={cx(
          'hidden items-end gap-4 border-b border-site-hairline px-5 py-3 text-[12.5px] text-site-ink-muted md:grid',
          grid,
        )}
      >
        <span>Country</span>
        <span className="tabular text-site-ink-faint">
          {metric.signed ? 'Deficit ← 0 → Surplus' : `0 to ${fmt(span, metric)}`}
        </span>
        <span className="text-right">{metric.label}</span>
        <span className="hidden text-right lg:block">{context}</span>
      </div>
      <ol>
        {shown.map((r, i) => {
          const v = r[metric.key]!;
          const b = bar(v.value, span, metric.signed);
          const old = year != null && v.year < year;
          const ctx =
            metric.unit === 'usd'
              ? formatByUnit(ofGdp(v, r.gdp), 'pct')
              : formatByUnit(r.exports?.value, 'usd');
          return (
            <li key={r.iso3} className="border-b border-site-hairline/70 last:border-0">
              <Link
                href={`/countries/${r.iso3}#trade`}
                className={cx(
                  'grid items-center gap-x-4 gap-y-2 px-5 py-3 transition-colors hover:bg-site-tint/50 focus-visible:bg-site-tint focus-visible:outline-none',
                  grid,
                )}
                aria-label={`${i + 1}. ${r.name}: ${metric.label.toLowerCase()} ${fmt(v.value, metric)} in ${v.year}`}
              >
                <span className="flex min-w-0 items-center gap-3">
                  <span className="tabular w-6 shrink-0 text-right text-[12px] text-site-ink-faint">
                    {i + 1}
                  </span>
                  <Flag iso2={r.iso2} name={r.name} size={24} />
                  <span className="min-w-0">
                    <span className="block truncate text-[14.5px] font-medium text-site-ink">
                      {r.name}
                    </span>
                    <span className="block truncate text-[12px] text-site-ink-faint">
                      {r.region ? (REGION_SHORT[r.region] ?? r.region) : ''}
                    </span>
                  </span>
                </span>
                <span
                  aria-hidden
                  className="relative col-span-2 row-start-2 block h-3 md:col-span-1 md:row-start-auto"
                >
                  <span className="absolute inset-0 rounded-full bg-site-tint/70" />
                  {metric.signed && (
                    <span className="absolute top-[-3px] bottom-[-3px] left-1/2 w-px bg-site-ink/25" />
                  )}
                  <span
                    className={cx(
                      'absolute inset-y-0 rounded-full',
                      metric.signed
                        ? v.value < 0
                          ? 'bg-site-coral/75'
                          : 'bg-site-leaf/80'
                        : undefined,
                    )}
                    style={{
                      left: `${b.left}%`,
                      width: `${Math.max(b.width, 0.6)}%`,
                      ...(metric.signed ? {} : { background: TIDE }),
                    }}
                  />
                  {b.clipped && (
                    <span
                      className={cx(
                        'absolute top-1/2 -translate-y-1/2 text-[10px] leading-none text-white',
                        v.value < 0 ? 'left-1' : 'right-1',
                      )}
                    >
                      {v.value < 0 ? '‹' : '›'}
                    </span>
                  )}
                </span>
                <span className="text-right">
                  <span
                    className={cx(
                      'tabular block text-[15px] font-semibold',
                      signTone(v.value, metric),
                    )}
                  >
                    {fmt(v.value, metric)}
                  </span>
                  {old && <span className="block text-[11.5px] text-site-ink-faint">{v.year}</span>}
                </span>
                <span className="tabular hidden text-right text-[13.5px] text-site-ink-muted lg:block">
                  {ctx}
                </span>
              </Link>
            </li>
          );
        })}
      </ol>
      {(!showAll && rows.length > FIRST) || missing > 0 ? (
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-site-hairline px-5 py-3">
          <p className="text-[12.5px] text-site-ink-faint">
            {missing > 0
              ? `${missing} ${missing === 1 ? 'country does' : 'countries do'} not publish this figure.`
              : ''}
          </p>
          {!showAll && rows.length > FIRST && (
            <Button variant="ghost" size="sm" onClick={onShowAll}>
              Show all {rows.length}
            </Button>
          )}
        </div>
      ) : null}
    </div>
  );
}

function TradeMap({ rows, metric }: { rows: TradeRow[]; metric: Metric }) {
  const router = useRouter();
  const values = useMemo(() => {
    const out: Record<string, number> = {};
    for (const r of rows) {
      const v = r[metric.key];
      if (v) out[r.iso3] = v.value;
    }
    return out;
  }, [rows, metric]);
  return (
    <div className="rounded-card border border-site-hairline bg-white p-4 shadow-soft-md sm:p-6">
      <WorldMap
        values={values}
        format={(v) => fmt(v, metric)}
        better={metric.signed ? 'higher' : 'neutral'}
        onSelect={(iso3) => {
          if (values[iso3] != null) router.push(`/countries/${iso3}#trade`);
        }}
        height={460}
      />
      <p className="mt-3 text-center text-[13px] text-site-ink-faint">
        Grey: no figure. Click a coloured country for its profile.
      </p>
    </div>
  );
}

// ── one country's trade ───────────────────────────────────────────────────────

const QUICK = ['IND', 'USA', 'CHN', 'DEU', 'JPN', 'ARE', 'BRA', 'GBR'] as const;

function Explorer({
  rows,
  iso2,
  loading,
}: {
  rows: TradeRow[];
  iso2: ReadonlyMap<string, string>;
  loading: boolean;
}) {
  const options = useMemo(
    () => rows.filter((r) => r.exports).sort((a, b) => a.name.localeCompare(b.name)),
    [rows],
  );
  const [iso3, setIso3] = useState('IND');
  const picked = options.find((r) => r.iso3 === iso3);
  const quick = QUICK.map((c) => options.find((r) => r.iso3 === c)).filter(
    (r): r is TradeRow => !!r,
  );

  return (
    <section aria-labelledby="explore-h" className="mt-24">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2
            id="explore-h"
            className="font-serif text-[clamp(28px,3.2vw,40px)] leading-tight text-site-ink"
          >
            Inside one country&rsquo;s trade
          </h2>
          <p className="mt-2 max-w-[62ch] text-[15px] leading-relaxed text-site-ink-muted">
            Who buys its goods, who supplies it, what it sells, and how much rides on China, the
            United States and the European Union. A country that sells to one buyer, or sells one
            product, is more exposed to a single shock.
          </p>
        </div>
        {options.length > 0 && (
          <Select
            label="Country"
            hideLabel
            value={iso3}
            onChange={(e) => setIso3(e.target.value)}
            options={options.map((r) => ({ value: r.iso3, label: r.name }))}
            className="w-[min(260px,100%)]"
          />
        )}
      </div>
      {quick.length > 0 && (
        <div className="mt-5 flex flex-wrap gap-2" role="group" aria-label="Quick picks">
          {quick.map((r) => (
            <FilterChip key={r.iso3} selected={r.iso3 === iso3} onClick={() => setIso3(r.iso3)}>
              {r.name}
            </FilterChip>
          ))}
        </div>
      )}
      <div className="mt-8">
        {loading ? (
          <div className="rounded-card border border-site-hairline bg-white p-6 shadow-soft-md">
            <SkeletonRows rows={6} />
          </div>
        ) : picked ? (
          <>
            <TradeBreakdown
              key={picked.iso3}
              iso3={picked.iso3}
              name={picked.name}
              iso2ByIso3={iso2}
            />
            <Link
              href={`/countries/${picked.iso3}`}
              className="link-slide mt-4 inline-block text-[14px] font-medium text-site-tide"
            >
              The full {picked.name} profile
            </Link>
          </>
        ) : (
          <Unavailable what="The country list" />
        )}
      </div>
    </section>
  );
}
