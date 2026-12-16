'use client';

import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ordinal, REGION_SHORT } from '@/features/countries/catalog';
import { useCountryLive } from '@/features/countries/data';
import { useCountriesAll } from '@/features/site/hooks';
import { Container, cx, Flag, Select, SourceNote, Unavailable } from '@/features/site/ui';
import type { ApiCountry } from '@/lib/api/client';
import { getIndicator } from '@/lib/indicators';
import {
  DIVERGING,
  extremes,
  fillFor,
  GLOBE_METRICS,
  type GlobeMetric,
  median,
  NO_DATA,
  percentiles,
  REGION_VIEW,
  SEQUENTIAL,
  type Shape,
} from './geo';
import type { Flight } from './globe-scene';
import { loadGlobeShapes } from './texture';

const GlobeScene = dynamic(() => import('./globe-scene'), {
  ssr: false,
  loading: () => <GlobeLoading />,
});

/** Camera distance when looking at one country, and when looking at a region. */
const NEAR = 2.75;
const REGION_FAR = 3.2;
/** Seconds each stop of the tour stays on screen. */
const TOUR_STOP = 6;

const CARD_KEYS = [
  'gdp',
  'gdp_growth',
  'gdp_per_capita_ppp',
  'inflation',
  'unemployment',
  'govt_debt',
  'current_account',
  'population',
] as const;

const terminalHref = (iso3: string) =>
  `/terminal?cmd=${encodeURIComponent(`ECST country=${iso3}`)}`;

function GlobeLoading() {
  return (
    <div className="grid h-full place-items-center" aria-hidden>
      <div className="size-[min(62vh,560px)] animate-pulse rounded-full bg-[radial-gradient(circle_at_35%_35%,#1f5a4b,#0b2f29_70%)] shadow-[0_0_120px_rgba(95,211,162,0.25)]" />
    </div>
  );
}

function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    setReduced(mq.matches);
    const on = () => setReduced(mq.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  return reduced;
}

export function GlobeView() {
  const countries = useCountriesAll();
  const rows = useMemo(() => countries.data?.data ?? [], [countries.data]);
  const byIso = useMemo(() => new Map(rows.map((r) => [r.iso3, r])), [rows]);
  const reduced = usePrefersReducedMotion();

  const [shapes, setShapes] = useState<Shape[] | null>(null);
  const [shapesFailed, setShapesFailed] = useState(false);
  useEffect(() => {
    let live = true;
    loadGlobeShapes()
      .then((s) => live && setShapes(s))
      .catch(() => live && setShapesFailed(true));
    return () => {
      live = false;
    };
  }, []);
  const shapeBy = useMemo(
    () => new Map((shapes ?? []).filter((s) => s.iso3).map((s) => [s.iso3!, s])),
    [shapes],
  );

  const [metric, setMetric] = useState<GlobeMetric>('gdp_growth');
  const [selected, setSelected] = useState<string | null>(null);
  const [region, setRegion] = useState('');
  const [flight, setFlight] = useState<Flight | null>(null);
  const [spinning, setSpinning] = useState(true);
  const [touring, setTouring] = useState(false);
  const [hover, setHover] = useState<{ name: string; value: string; x: number; y: number } | null>(
    null,
  );
  const stage = useRef<HTMLDivElement>(null);
  const flightId = useRef(0);

  const ind = getIndicator(metric);
  const values = useMemo(() => {
    const out: Record<string, number> = {};
    for (const r of rows) {
      const v = r.latest[metric]?.value;
      if (v != null && Number.isFinite(v)) out[r.iso3] = v;
    }
    return out;
  }, [rows, metric]);
  const pct = useMemo(() => percentiles(values), [values]);
  const fills = useMemo(() => {
    const out: Record<string, string> = {};
    for (const [iso3, p] of Object.entries(pct)) out[iso3] = fillFor(p, ind.better);
    return out;
  }, [pct, ind.better]);
  const focus = useMemo(
    () => (region ? (iso3: string) => byIso.get(iso3)?.region === region : null),
    [region, byIso],
  );
  const paint = useMemo(() => ({ fills, selected, focus }), [fills, selected, focus]);

  const fly = useCallback((lat: number, lon: number, distance: number) => {
    flightId.current += 1;
    setFlight({ id: flightId.current, lat, lon, distance });
  }, []);

  /** Capital if we know it, else the centre of the country's largest landmass. */
  const pinFor = useCallback(
    (iso3: string): { lat: number; lon: number } | null => {
      const r = byIso.get(iso3);
      if (r?.latitude != null && r.longitude != null) return { lat: r.latitude, lon: r.longitude };
      const s = shapeBy.get(iso3);
      return s ? { lat: s.anchor[1], lon: s.anchor[0] } : null;
    },
    [byIso, shapeBy],
  );

  const select = useCallback(
    (iso3: string | null, opts: { fromTour?: boolean } = {}) => {
      if (!opts.fromTour) setTouring(false);
      setSelected(iso3);
      if (!iso3) {
        setSpinning(true);
        return;
      }
      setSpinning(false);
      // A country outside the focused region would sit dimmed: widen the view to the world.
      if (region && byIso.get(iso3)?.region !== region) setRegion('');
      const p = pinFor(iso3);
      if (p) fly(p.lat, p.lon, NEAR);
    },
    [fly, pinFor, region, byIso],
  );

  // Highest and lowest, within the focused region when there is one. Plain "highest" rather than
  // "best": for inflation, the lowest reading can be deflation, which is no good sign.
  const scope = useMemo(
    () => (region ? rows.filter((r) => r.region === region) : rows),
    [rows, region],
  );
  const { top, bottom } = useMemo(() => extremes(scope, (r) => values[r.iso3], 5), [scope, values]);

  // The tour: fly through the five highest, one every TOUR_STOP seconds.
  useEffect(() => {
    if (!touring || top.length === 0) return;
    let i = 0;
    select(top[0]!.iso3, { fromTour: true });
    const t = window.setInterval(() => {
      i = (i + 1) % top.length;
      select(top[i]!.iso3, { fromTour: true });
    }, TOUR_STOP * 1000);
    return () => window.clearInterval(t);
    // Restart only when the tour is switched on or the list changes, not when `select` does.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [touring, top]);

  // Esc closes the card.
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && selected) select(null);
    };
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  }, [selected, select]);

  const tip = useRef<HTMLDivElement>(null);
  const onHover = useCallback(
    (s: Shape | null, x: number, y: number) => {
      const el = stage.current;
      const box = el?.getBoundingClientRect();
      if (!s || !el || !box) {
        setHover(null);
        if (el) el.style.cursor = '';
        return;
      }
      el.style.cursor = s.iso3 ? 'pointer' : '';
      // Move the readout directly; state changes only when the country under the pointer does.
      if (tip.current)
        tip.current.style.transform = `translate(${x - box.left + 14}px, ${y - box.top + 14}px)`;
      const name = (s.iso3 && byIso.get(s.iso3)?.name) || s.name;
      const v = s.iso3 ? values[s.iso3] : undefined;
      const value = v == null ? 'No data' : ind.format(v);
      setHover((h) =>
        h?.name === name && h.value === value
          ? h
          : { name, value, x: x - box.left, y: y - box.top },
      );
    },
    [byIso, values, ind],
  );

  const regions = useMemo(
    () => [...new Set(rows.map((r) => r.region).filter((x): x is string => !!x))].sort(),
    [rows],
  );
  const chooseRegion = (r: string) => {
    setRegion(r);
    setTouring(false);
    setSelected(null);
    if (r && REGION_VIEW[r]) {
      setSpinning(false);
      fly(REGION_VIEW[r][0], REGION_VIEW[r][1], REGION_FAR);
    } else setSpinning(true);
  };

  const sel = selected ? byIso.get(selected) : undefined;
  const failed = countries.isError || shapesFailed;
  const sortedRows = useMemo(
    () => rows.slice().sort((a, b) => a.name.localeCompare(b.name)),
    [rows],
  );
  const lo = Math.min(...Object.values(values));
  const hi = Math.max(...Object.values(values));

  /** The three pickers: over the globe on wide screens, under it on narrow ones. */
  const controls = (wide: boolean) => (
    <>
      <Select
        label="Shade by"
        hideLabel
        value={metric}
        onChange={(e) => {
          setMetric(e.target.value as GlobeMetric);
          setTouring(false);
        }}
        options={GLOBE_METRICS.map((k) => ({ value: k, label: getIndicator(k).label }))}
        className={wide ? 'w-[min(230px,100%)]' : 'w-full'}
      />
      <Select
        label="Region"
        hideLabel
        value={region}
        onChange={(e) => chooseRegion(e.target.value)}
        options={[
          { value: '', label: 'Whole world' },
          ...regions.map((r) => ({ value: r, label: REGION_SHORT[r] ?? r })),
        ]}
        className={wide ? 'w-[min(180px,100%)]' : 'w-full'}
      />
      <Select
        label="Fly to a country"
        hideLabel
        value={selected ?? ''}
        onChange={(e) => select(e.target.value || null)}
        options={[
          { value: '', label: 'Fly to a country…' },
          ...sortedRows.map((r) => ({ value: r.iso3, label: r.name })),
        ]}
        className={wide ? 'w-[min(200px,100%)]' : 'w-full'}
      />
    </>
  );

  return (
    <>
      <section aria-labelledby="globe-h" className="px-[clamp(8px,1.6vw,24px)] pt-1">
        <div
          ref={stage}
          className="relative mx-auto h-[calc(100svh-var(--site-header-space)-12px)] max-h-[980px] min-h-[600px] max-w-[1760px] overflow-hidden rounded-[clamp(24px,3vw,40px)] bg-[radial-gradient(ellipse_at_50%_42%,#123f36_0%,#082620_55%,#041814_100%)] shadow-card"
        >
          {failed ? (
            <div className="grid h-full place-items-center p-6">
              <Unavailable
                what="The globe"
                onRetry={() => {
                  setShapesFailed(false);
                  void countries.refetch();
                  loadGlobeShapes()
                    .then(setShapes)
                    .catch(() => setShapesFailed(true));
                }}
              />
            </div>
          ) : shapes ? (
            <div
              className={cx(
                'absolute inset-0 transition-transform duration-[900ms] ease-out-expo motion-reduce:transition-none',
                sel && 'lg:-translate-x-[15%]',
              )}
            >
              <GlobeScene
                shapes={shapes}
                paint={paint}
                pin={selected ? pinFor(selected) : null}
                flight={flight}
                spinning={spinning}
                reduced={reduced}
                onHover={onHover}
                onPick={(s) => s.iso3 && select(s.iso3)}
                onGrab={() => {
                  setTouring(false);
                  setSpinning(false);
                }}
              />
            </div>
          ) : (
            <GlobeLoading />
          )}

          {/* Title and controls */}
          <div className="pointer-events-none absolute inset-x-0 top-0 flex flex-col gap-4 p-[clamp(16px,2.6vw,36px)] lg:flex-row lg:items-start lg:justify-between">
            <div className="max-w-[30rem]">
              <p className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1 text-[12.5px] text-white/80 ring-1 ring-white/15 backdrop-blur">
                <span className="size-1.5 rounded-full bg-site-leaf-bright" aria-hidden />
                The globe
              </p>
              <h1
                id="globe-h"
                className="mt-3 font-serif text-[clamp(32px,4vw,56px)] leading-[1.02] text-white [text-shadow:0_2px_24px_rgba(0,0,0,0.45)]"
              >
                The world economy, turning
              </h1>
              <p className="mt-3 hidden max-w-[44ch] text-[15px] leading-relaxed text-white/70 sm:block">
                Each country is shaded by how it compares with the rest of the world. Drag to spin,
                scroll to zoom, and click a country for its numbers.
              </p>
            </div>
            <div className="pointer-events-auto hidden flex-wrap items-center gap-2 self-start rounded-[22px] bg-white/92 p-2 shadow-soft-lg backdrop-blur lg:flex">
              {controls(true)}
            </div>
          </div>

          {/* Legend and motion controls */}
          <div className="pointer-events-none absolute inset-x-0 bottom-0 flex flex-wrap items-end justify-between gap-3 p-[clamp(16px,2.6vw,36px)]">
            <div className="pointer-events-auto rounded-[18px] bg-black/25 px-4 py-3 text-white ring-1 ring-white/10 backdrop-blur-md">
              <p className="text-[12.5px] text-white/75">{ind.label}</p>
              <div
                className="mt-2 h-2 w-[min(260px,60vw)] rounded-full"
                style={{
                  background: `linear-gradient(90deg, ${(ind.better === 'neutral'
                    ? SEQUENTIAL
                    : ind.better === 'lower'
                      ? [...DIVERGING].reverse()
                      : DIVERGING
                  ).join(',')})`,
                }}
                aria-hidden
              />
              <div className="tabular mt-1.5 flex justify-between gap-4 text-[11.5px] text-white/65">
                <span>{Number.isFinite(lo) ? ind.format(lo) : ''}</span>
                <span className="flex items-center gap-1.5">
                  <span className="size-2 rounded-sm" style={{ background: NO_DATA }} /> no data
                </span>
                <span>{Number.isFinite(hi) ? ind.format(hi) : ''}</span>
              </div>
            </div>
            <div className="pointer-events-auto flex flex-wrap gap-2">
              <GlassButton
                pressed={touring}
                onClick={() => setTouring((t) => !t)}
                disabled={top.length === 0}
              >
                {touring ? 'Stop the tour' : 'Tour the five highest'}
              </GlassButton>
              <GlassButton
                pressed={spinning && !reduced}
                onClick={() => setSpinning((s) => !s)}
                disabled={reduced}
              >
                {spinning && !reduced ? 'Pause spin' : 'Spin'}
              </GlassButton>
            </div>
          </div>

          {/* Hover readout */}
          {hover && !sel && (
            <div
              ref={tip}
              className="pointer-events-none absolute top-0 left-0 z-10 hidden rounded-[12px] bg-white/95 px-3 py-2 text-[13px] shadow-soft-md md:block"
              style={{ transform: `translate(${hover.x + 14}px, ${hover.y + 14}px)` }}
              role="presentation"
            >
              <p className="font-semibold text-site-ink">{hover.name}</p>
              <p className="tabular text-site-ink-muted">{hover.value}</p>
            </div>
          )}

          {/* The country card: over the globe on wide screens */}
          {sel && (
            <div className="absolute top-[clamp(150px,20vh,200px)] right-[clamp(16px,2.6vw,36px)] bottom-[96px] hidden w-[min(380px,34vw)] lg:flex lg:items-start">
              <CountryCard row={sel} metric={metric} values={values} onClose={() => select(null)} />
            </div>
          )}
        </div>

        <div className="mx-auto mt-3 grid max-w-[640px] grid-cols-1 gap-2 sm:grid-cols-3 lg:hidden">
          {controls(false)}
        </div>
        {/* …and under it on phones and tablets */}
        {sel && (
          <div className="mx-auto mt-4 max-w-[640px] lg:hidden">
            <CountryCard row={sel} metric={metric} values={values} onClose={() => select(null)} />
          </div>
        )}
        <p className="sr-only" aria-live="polite">
          {sel ? `${sel.name} selected.` : ''}
        </p>
      </section>

      <Container size="nav" className="pt-16 pb-24">
        <ListsSection
          label={ind.label}
          region={region ? (REGION_SHORT[region] ?? region) : null}
          top={top}
          bottom={bottom}
          format={ind.format}
          onPick={(iso3) => {
            select(iso3);
            stage.current?.scrollIntoView({
              behavior: reduced ? 'auto' : 'smooth',
              block: 'start',
            });
          }}
        />
        <RegionsSection
          rows={rows}
          values={values}
          format={ind.format}
          label={ind.label}
          active={region}
          onPick={(r) => {
            chooseRegion(r);
            stage.current?.scrollIntoView({
              behavior: reduced ? 'auto' : 'smooth',
              block: 'start',
            });
          }}
        />
        <SourceNote
          className="mt-10"
          source="World Bank, IMF and BIS figures via KUBER; borders from Natural Earth (world-atlas)"
          href="https://www.naturalearthdata.com"
          note="Colours rank each country against all others that report the figure, so one extreme value does not wash out the rest. Borders are simplified and do not imply a view on disputed territory"
        />
      </Container>
    </>
  );
}

function GlassButton({
  pressed,
  onClick,
  disabled,
  children,
}: {
  pressed: boolean;
  onClick: () => void;
  disabled?: boolean;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      onClick={onClick}
      disabled={disabled}
      className={cx(
        'min-h-[42px] rounded-full px-4 text-[13.5px] font-medium ring-1 backdrop-blur-md transition-colors focus-visible:ring-2 focus-visible:ring-site-leaf-bright focus-visible:outline-none disabled:opacity-40',
        pressed
          ? 'bg-white text-site-ink ring-white'
          : 'bg-white/10 text-white ring-white/20 hover:bg-white/20',
      )}
    >
      {children}
    </button>
  );
}

// ── the card ──────────────────────────────────────────────────────────────────

function CountryCard({
  row,
  metric,
  values,
  onClose,
}: {
  row: ApiCountry;
  metric: GlobeMetric;
  values: Record<string, number>;
  onClose: () => void;
}) {
  const live = useCountryLive(row.iso3);
  const ind = getIndicator(metric);
  const v = values[row.iso3];
  const all = Object.values(values);
  const rank = v == null ? null : all.filter((x) => x > v).length + 1;
  const cur = live.data?.data.currency;
  const mkt = live.data?.data.market;
  const pctF = (f: number | null | undefined) =>
    f == null ? '—' : `${f > 0 ? '+' : f < 0 ? '−' : ''}${Math.abs(f * 100).toFixed(1)}%`;
  const tone = (f: number | null | undefined) =>
    f == null ? 'text-site-ink-faint' : f > 0 ? 'text-site-leaf' : f < 0 ? 'text-site-coral' : '';

  return (
    <article
      aria-label={`${row.name}: key figures`}
      className="max-h-full w-full overflow-y-auto rounded-[26px] bg-white/95 p-5 shadow-soft-lg ring-1 ring-white/60 backdrop-blur-xl sm:p-6"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <Flag iso2={row.iso2} name={row.name} size={36} />
          <div className="min-w-0">
            <h2 className="truncate font-serif text-[26px] leading-tight text-site-ink">
              {row.name}
            </h2>
            <p className="truncate text-[12.5px] text-site-ink-faint">
              {[row.region ? (REGION_SHORT[row.region] ?? row.region) : null, row.capital]
                .filter(Boolean)
                .join(', capital ')}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close"
          className="grid size-9 shrink-0 place-items-center rounded-full text-site-ink-muted ring-1 ring-site-hairline hover:bg-site-tint focus-visible:ring-2 focus-visible:ring-site-tide focus-visible:outline-none"
        >
          <svg viewBox="0 0 16 16" className="size-3.5" aria-hidden>
            <path
              d="M3 3l10 10M13 3L3 13"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
            />
          </svg>
        </button>
      </div>

      <div className="mt-4 rounded-[18px] bg-site-tint/70 px-4 py-3">
        <p className="text-[12.5px] text-site-ink-muted">{ind.label}</p>
        <p className="tabular mt-0.5 font-serif text-[30px] leading-none text-site-ink">
          {v == null ? '—' : ind.format(v)}
        </p>
        <p className="mt-1.5 text-[12.5px] text-site-ink-faint">
          {rank == null
            ? 'Not reported for this country.'
            : `${ordinal(rank)} highest of ${all.length}${row.latest[metric]?.year ? `, ${row.latest[metric]!.year}` : ''}`}
        </p>
      </div>

      <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-3">
        {CARD_KEYS.filter((k) => k !== metric).map((k) => {
          const x = row.latest[k];
          const i = getIndicator(k);
          return (
            <div key={k} className="min-w-0">
              <dt className="truncate text-[12px] text-site-ink-faint">{i.short}</dt>
              <dd className="tabular text-[15px] font-medium text-site-ink">
                {x ? i.format(x.value) : '—'}
                {x && (
                  <span className="ml-1 text-[11px] font-normal text-site-ink-faint">{x.year}</span>
                )}
              </dd>
            </div>
          );
        })}
      </dl>

      <div className="mt-4 space-y-1.5 border-t border-site-hairline pt-4 text-[13px] text-site-ink-muted">
        {live.isLoading ? (
          <p className="text-site-ink-faint">Loading today’s currency and market…</p>
        ) : (
          <>
            {cur?.per_usd != null && (
              <p>
                <span className="text-site-ink-faint">Currency </span>
                <span className="tabular text-site-ink">
                  1 USD ={' '}
                  {cur.per_usd.toLocaleString('en-US', {
                    maximumFractionDigits: cur.per_usd < 10 ? 4 : 2,
                  })}{' '}
                  {cur.code}
                </span>
              </p>
            )}
            {mkt && (
              <p>
                <span className="text-site-ink-faint">Stocks ({mkt.tracks}) </span>
                <span className={cx('tabular', tone(mkt.change_pct))}>
                  {pctF(mkt.change_pct)} today
                </span>
                <span className="text-site-ink-faint">, </span>
                <span className={cx('tabular', tone(mkt.return_1y))}>
                  {pctF(mkt.return_1y)} over a year
                </span>
              </p>
            )}
            {!cur && !mkt && (
              <p className="text-site-ink-faint">No live currency or market feed.</p>
            )}
          </>
        )}
      </div>

      <div className="mt-5 flex flex-wrap gap-2">
        <Link
          href={`/countries/${row.iso3}`}
          className="inline-flex min-h-[40px] items-center rounded-full bg-site-ink px-4 text-[13.5px] font-medium text-white hover:bg-site-ink/90 focus-visible:ring-2 focus-visible:ring-site-tide focus-visible:outline-none"
        >
          Full profile
        </Link>
        <Link
          href={terminalHref(row.iso3)}
          className="inline-flex min-h-[40px] items-center rounded-full px-4 text-[13.5px] font-medium text-site-ink ring-1 ring-site-hairline hover:bg-site-tint focus-visible:ring-2 focus-visible:ring-site-tide focus-visible:outline-none"
        >
          Open in the terminal
        </Link>
      </div>
    </article>
  );
}

// ── below the globe ───────────────────────────────────────────────────────────

function ListsSection({
  label,
  region,
  top,
  bottom,
  format,
  onPick,
}: {
  label: string;
  region: string | null;
  top: (ApiCountry & { v: number })[];
  bottom: (ApiCountry & { v: number })[];
  format: (v: number) => string;
  onPick: (iso3: string) => void;
}) {
  const where = region ? ` in ${region}` : '';
  const lists = [
    { title: `Highest${where}`, rows: top },
    { title: `Lowest${where}`, rows: bottom },
  ];
  return (
    <section aria-labelledby="lists-h">
      <h2
        id="lists-h"
        className="font-serif text-[clamp(28px,3.2vw,40px)] leading-tight text-site-ink"
      >
        {label}: the ends of the scale
      </h2>
      <p className="mt-2 max-w-[60ch] text-[15px] leading-relaxed text-site-ink-muted">
        Pick a country to fly the globe to it.
      </p>
      <div className="mt-6 grid grid-cols-[minmax(0,1fr)] gap-5 md:grid-cols-2">
        {lists.map((l) => (
          <div
            key={l.title}
            className="rounded-card border border-site-hairline bg-white p-3 shadow-soft-md"
          >
            <h3 className="px-3 pt-2 pb-1 text-[14px] font-semibold text-site-ink">{l.title}</h3>
            <ol>
              {l.rows.map((r, i) => (
                <li key={r.iso3}>
                  <button
                    type="button"
                    onClick={() => onPick(r.iso3)}
                    className="flex w-full items-center gap-3 rounded-[14px] px-3 py-2.5 text-left transition-colors hover:bg-site-tint/60 focus-visible:bg-site-tint focus-visible:outline-none"
                  >
                    <span className="tabular w-4 text-[12px] text-site-ink-faint">{i + 1}</span>
                    <Flag iso2={r.iso2} name={r.name} size={22} />
                    <span className="min-w-0 flex-1 truncate text-[14.5px] text-site-ink">
                      {r.name}
                    </span>
                    <span className="tabular text-[14.5px] font-semibold text-site-ink">
                      {format(r.v)}
                    </span>
                  </button>
                </li>
              ))}
            </ol>
          </div>
        ))}
      </div>
    </section>
  );
}

function RegionsSection({
  rows,
  values,
  format,
  label,
  active,
  onPick,
}: {
  rows: ApiCountry[];
  values: Record<string, number>;
  format: (v: number) => string;
  label: string;
  active: string;
  onPick: (region: string) => void;
}) {
  const stats = useMemo(() => {
    const by = new Map<string, number[]>();
    for (const r of rows) {
      const v = values[r.iso3];
      if (!r.region || v == null) continue;
      by.set(r.region, [...(by.get(r.region) ?? []), v]);
    }
    return [...by.entries()]
      .map(([region, xs]) => ({ region, median: median(xs), n: xs.length }))
      .sort((a, b) => a.region.localeCompare(b.region));
  }, [rows, values]);
  return (
    <section aria-labelledby="regions-h" className="mt-16">
      <h2
        id="regions-h"
        className="font-serif text-[clamp(28px,3.2vw,40px)] leading-tight text-site-ink"
      >
        Region by region
      </h2>
      <p className="mt-2 max-w-[60ch] text-[15px] leading-relaxed text-site-ink-muted">
        The median country in each region on {label}. Pick a region to turn the globe to it and dim
        the rest.
      </p>
      <div className="mt-6 grid grid-cols-[minmax(0,1fr)] gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {stats.map((s) => (
          <button
            key={s.region}
            type="button"
            aria-pressed={active === s.region}
            onClick={() => onPick(active === s.region ? '' : s.region)}
            className={cx(
              'rounded-panel border p-5 text-left transition-colors focus-visible:ring-2 focus-visible:ring-site-tide focus-visible:outline-none',
              active === s.region
                ? 'border-site-ink bg-site-ink text-white'
                : 'border-site-hairline bg-white hover:bg-site-tint/50',
            )}
          >
            <p
              className={cx(
                'text-[13px]',
                active === s.region ? 'text-white/70' : 'text-site-ink-muted',
              )}
            >
              {REGION_SHORT[s.region] ?? s.region}
            </p>
            <p className="tabular mt-2 font-serif text-[28px] leading-none">
              {s.median == null ? '—' : format(s.median)}
            </p>
            <p
              className={cx(
                'mt-2 text-[12.5px]',
                active === s.region ? 'text-white/60' : 'text-site-ink-faint',
              )}
            >
              median of {s.n} {s.n === 1 ? 'country' : 'countries'}
            </p>
          </button>
        ))}
      </div>
    </section>
  );
}
