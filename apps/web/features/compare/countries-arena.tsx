'use client';

import { type UseQueryResult, useQueries } from '@tanstack/react-query';
import Link from 'next/link';
import { useMemo, useState } from 'react';
import { REGION_SHORT } from '@/features/countries/catalog';
import { SiteLineChart, yearTime } from '@/features/countries/chart';
import { histories } from '@/features/countries/data';
import type { CountryRecord } from '@/features/countries/score';
import { Flag, Segmented, Select, Skeleton } from '@/features/site/ui';
import { api, type ApiCountry, type ApiCountryDetail, type Envelope } from '@/lib/api/client';
import { formatByUnit, getIndicator, INDICATOR_CATEGORIES } from '@/lib/indicators';
import { Arena, Fact, Scene3D, SideCard, sides, Stage } from './arena';
import type { CompareRow } from './compare';
import { Radar, Scatter } from './visuals';

const HOUR = 60 * 60_000;

export interface CountryPick {
  code: string;
  country: ApiCountry;
  record: CountryRecord;
  color: string;
}

const VIEWS = [
  { key: 'shape', label: 'Shape' },
  { key: 'field', label: 'In the world' },
  { key: 'history', label: 'History' },
  { key: '3d', label: '3D history' },
] as const;
type View = (typeof VIEWS)[number]['key'];

/** Radar axes: one headline number per theme, each scored against every country. */
const RADAR: { key: string; label: string }[] = [
  { key: 'gdp_growth', label: 'Growth' },
  { key: 'gdp_per_capita_ppp', label: 'Income' },
  { key: 'inflation', label: 'Stable prices' },
  { key: 'unemployment', label: 'Jobs' },
  { key: 'govt_debt', label: 'Low debt' },
  { key: 'gov_effectiveness', label: 'Governance' },
  { key: 'life_expectancy', label: 'Health' },
  { key: 'internet', label: 'Connected' },
];

const FIELD_AXES = [
  'gdp_per_capita_ppp',
  'gdp_growth',
  'inflation',
  'unemployment',
  'govt_debt',
  'life_expectancy',
  'trade_gdp',
  'gov_effectiveness',
  'internet',
  'imf_gdp_growth',
];

const RANGES = [
  { key: '10', label: '10 years' },
  { key: '20', label: '20 years' },
  { key: 'all', label: 'All' },
] as const;
type Range = (typeof RANGES)[number]['key'];

type DetailResult = UseQueryResult<Envelope<ApiCountryDetail>>;

function combineDetails(results: DetailResult[]) {
  return {
    details: results.map((r) => r.data?.data),
    loading: results.some((r) => r.isPending),
    failed: results.map((r) => r.isError),
  };
}

export function CountryArena({
  picks,
  records,
  rows,
}: {
  picks: CountryPick[];
  records: CountryRecord[];
  rows: CompareRow[];
}) {
  const [view, setView] = useState<View>('shape');
  const [indicator, setIndicator] = useState('gdp_growth');
  const [range, setRange] = useState<Range>('20');
  const [fx, setFx] = useState('gdp_per_capita_ppp');
  const [fy, setFy] = useState('gdp_growth');

  const needHistory = view === 'history' || view === '3d';
  const { details, loading, failed } = useQueries({
    queries: picks.map((p) => ({
      queryKey: ['countries', 'detail', p.code],
      queryFn: ({ signal }: { signal: AbortSignal }) => api.country(p.code, signal),
      staleTime: HOUR,
      retry: 1,
      enabled: needHistory,
    })),
    combine: combineDetails,
  });
  const hist = useMemo(() => details.map((d) => (d ? histories(d) : undefined)), [details]);

  const historyOptions = useMemo(() => {
    const keys = new Set<string>();
    hist.forEach((h) =>
      Object.entries(h ?? {}).forEach(([k, s]) => s.values.length > 1 && keys.add(k)),
    );
    return INDICATOR_CATEGORIES.map((c) => ({
      group: c,
      options: [...keys]
        .map((k) => getIndicator(k))
        .filter((ind) => ind.category === c)
        .map((ind) => ({ value: ind.key, label: ind.label })),
    })).filter((g) => g.options.length);
  }, [hist]);
  const available = historyOptions.some((g) => g.options.some((o) => o.value === indicator));
  const active = available ? indicator : (historyOptions[0]?.options[0]?.value ?? indicator);
  const ind = getIndicator(active);
  const fmt = useMemo(() => (v: number) => formatByUnit(v, ind.unit), [ind.unit]);

  const historyLines = useMemo(() => {
    const last = Math.max(
      ...hist.flatMap((h) => (h?.[active]?.years.length ? [h[active]!.years.at(-1)!] : [])),
    );
    const from = range === 'all' || !Number.isFinite(last) ? -Infinity : last - Number(range);
    return picks.flatMap((p, i) => {
      const h = hist[i]?.[active];
      if (!h) return [];
      const pts = h.years.map((y, j) => ({ y, v: h.values[j]! })).filter((x) => x.y > from);
      return pts.length ? [{ name: p.country.name, color: p.color, pts }] : [];
    });
  }, [hist, picks, active, range]);

  const radarSeries = picks.map((p, i) => ({
    name: p.country.name,
    color: p.color,
    values: RADAR.map((a) => {
      const row = rows.find((r) => r.indicator.key === a.key);
      return row?.cells[i]?.score ?? null;
    }),
  }));

  const pickColor = new Map(picks.map((p) => [p.code, p.color]));
  const dots = records.flatMap((r) => {
    const x = r.values[fx];
    const y = r.values[fy];
    if (x == null || y == null) return [];
    return [
      {
        id: r.iso3,
        label: r.name,
        x,
        y,
        size: r.values.population ?? undefined,
        color: pickColor.get(r.iso3),
        highlight: pickColor.has(r.iso3),
      },
    ];
  });
  const xi = getIndicator(fx);
  const yi = getIndicator(fy);
  const fieldOptions = FIELD_AXES.map((k) => ({ value: k, label: getIndicator(k).label }));
  const missing = picks.filter((_, i) => failed[i]).map((p) => p.country.name);

  const [left, right] = sides(picks);
  const card = (p: CountryPick) => <CountryCard key={p.code} pick={p} />;

  return (
    <Arena left={left.map(card)} right={right.map(card)}>
      <Stage
        title={
          {
            shape: 'Each economy’s shape',
            field: 'Where they sit among all countries',
            history: 'How they got here',
            '3d': 'History in three dimensions',
          }[view]
        }
        views={VIEWS}
        view={view}
        onView={setView}
        controls={
          view === 'field' ? (
            <>
              <Select
                label="Across"
                className="w-full sm:w-56"
                value={fx}
                onChange={(e) => setFx(e.target.value)}
                options={fieldOptions}
              />
              <Select
                label="Up"
                className="w-full sm:w-56"
                value={fy}
                onChange={(e) => setFy(e.target.value)}
                options={fieldOptions}
              />
            </>
          ) : needHistory ? (
            <>
              <Select
                label="Indicator"
                className="w-full sm:w-72"
                value={active}
                onChange={(e) => setIndicator(e.target.value)}
                disabled={!historyOptions.length}
                options={
                  historyOptions.length
                    ? historyOptions
                    : [{ value: active, label: loading ? 'Loading indicators' : ind.label }]
                }
              />
              <Segmented
                label="Years shown"
                size="sm"
                value={range}
                onChange={setRange}
                options={RANGES}
              />
            </>
          ) : null
        }
        note={
          view === 'shape'
            ? 'Each point is a percentile against every country that reports it, oriented so further out is better (for prices, closest to 2.5% inflation). Hover a shape to bring it forward.'
            : view === 'field'
              ? 'Every grey dot is a country; bubble size is population. The countries you picked are in colour.'
              : `${ind.description}${missing.length ? ` History for ${missing.join(', ')} did not load.` : ''}`
        }
      >
        {view === 'shape' && <Radar axes={RADAR.map((a) => a.label)} series={radarSeries} />}
        {view === 'field' && (
          <Scatter
            dots={dots}
            xLabel={xi.label}
            yLabel={yi.label}
            xFormat={(v) => formatByUnit(v, xi.unit)}
            yFormat={(v) => formatByUnit(v, yi.unit)}
            logX={xi.unit === 'usd' || fx === 'gdp_per_capita_ppp'}
          />
        )}
        {needHistory &&
          (loading ? (
            <Skeleton className="h-[360px] w-full" style={{ borderRadius: 18 }} />
          ) : view === 'history' ? (
            historyLines.some((l) => l.pts.length > 1) ? (
              <SiteLineChart
                height={360}
                format={fmt}
                lines={historyLines.map((l) => ({
                  name: l.name,
                  color: l.color,
                  points: l.pts.map((x) => ({ time: yearTime(x.y), value: x.v })),
                }))}
              />
            ) : (
              <p className="grid h-[240px] place-items-center text-[14px] text-site-ink-faint">
                Not enough yearly readings to chart {ind.label.toLowerCase()} here.
              </p>
            )
          ) : (
            <Scene3D
              format={fmt}
              series={historyLines.map((l) => ({
                name: l.name,
                color: l.color,
                points: l.pts.map((x) => ({ label: String(x.y), value: x.v })),
              }))}
            />
          ))}
      </Stage>
    </Arena>
  );
}

const CARD_FACTS = [
  'gdp',
  'gdp_per_capita_ppp',
  'gdp_growth',
  'inflation',
  'unemployment',
] as const;

function CountryCard({ pick }: { pick: CountryPick }) {
  const c = pick.country;
  return (
    <SideCard
      color={pick.color}
      title={
        <span className="flex items-center gap-2">
          <Flag iso2={c.iso2} name={c.name} size={20} />
          {c.name}
        </span>
      }
      subtitle={[c.region ? (REGION_SHORT[c.region] ?? c.region) : null, c.income_level]
        .filter(Boolean)
        .join(', ')}
      footer={
        <Link
          href={`/countries/${pick.code}`}
          className="link-slide text-[13px] font-medium text-site-tide"
        >
          Full profile
        </Link>
      }
    >
      <dl>
        {CARD_FACTS.map((k) => {
          const ind = getIndicator(k);
          return <Fact key={k} label={ind.short} value={ind.format(pick.record.values[k])} />;
        })}
      </dl>
    </SideCard>
  );
}
