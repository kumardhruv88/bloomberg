'use client';

import { useQueries, useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { SERIES_COLORS, SiteLineChart } from '@/features/countries/chart';
import { fractionPct, num, price, signedPct, usdCompact } from '@/features/site/format';
import {
  Button,
  ChangePill,
  cx,
  FilterChip,
  Segmented,
  Skeleton,
  Unavailable,
} from '@/features/site/ui';
import { api, type ApiCloseSeries, type ApiSecurity } from '@/lib/api/client';
import { terminalApi, type ApiMetrics } from '@/lib/api/terminal';
import { Arena, Fact, Scene3D, SideCard, sides, Stage } from './arena';
import {
  addSymbol,
  type AssetMode,
  DEFAULT_PRESET,
  displaySymbol,
  insights,
  MAX_ASSETS,
  parseSymbols,
  PRESETS,
} from './assets';
import {
  correlationMatrix,
  correlationWords,
  drawdowns,
  periodsPerYear,
  rebase,
  type SeriesStats,
  stats,
  thin,
} from './market-math';
import { GroupedBars, Heatmap, Scatter, type BarRow } from './visuals';

const RANGES = [
  { key: '90', label: '3M', words: 'three months' },
  { key: '182', label: '6M', words: 'six months' },
  { key: '365', label: '1Y', words: 'a year' },
  { key: '1095', label: '3Y', words: 'three years' },
  { key: '1825', label: '5Y', words: 'five years' },
] as const;
type Range = (typeof RANGES)[number]['key'];

const MARKET_VIEWS = [
  { key: 'performance', label: 'Performance' },
  { key: 'drawdown', label: 'Falls' },
  { key: 'risk', label: 'Risk vs return' },
  { key: 'correlation', label: 'Moves together' },
  { key: '3d', label: '3D' },
] as const;

const COMPANY_VIEWS = [
  { key: 'performance', label: 'Performance' },
  { key: 'fundamentals', label: 'Fundamentals' },
  { key: 'value', label: 'Value vs growth' },
  { key: 'correlation', label: 'Moves together' },
  { key: '3d', label: '3D' },
] as const;

type View = (typeof MARKET_VIEWS)[number]['key'] | (typeof COMPANY_VIEWS)[number]['key'];

const HOUR = 60 * 60_000;

interface Asset {
  symbol: string;
  series: ApiCloseSeries;
  color: string;
  stats: SeriesStats | null;
}

/** The URL parameter holding each mode's symbols. */
const PARAM: Record<AssetMode, string> = { markets: 'a', companies: 'co' };

export function PriceTab({ mode }: { mode: AssetMode }) {
  const [symbols, setSymbols] = useState<string[] | null>(null);
  const [range, setRange] = useState<Range>('365');
  const views = mode === 'markets' ? MARKET_VIEWS : COMPANY_VIEWS;
  const [view, setView] = useState<View>('performance');

  // Symbols come from the link first, then the default group; the link follows every change.
  useEffect(() => {
    if (symbols !== null) return;
    const fromUrl = parseSymbols(new URLSearchParams(window.location.search).get(PARAM[mode]));
    const preset = PRESETS[mode].find((p) => p.key === DEFAULT_PRESET[mode])!;
    setSymbols(fromUrl.length ? fromUrl : [...preset.symbols]);
  }, [symbols, mode]);
  useEffect(() => {
    if (symbols === null) return;
    const url = new URL(window.location.href);
    if (symbols.length) url.searchParams.set(PARAM[mode], symbols.join(','));
    else url.searchParams.delete(PARAM[mode]);
    window.history.replaceState(window.history.state, '', url);
  }, [symbols, mode]);

  const list = symbols ?? [];
  const q = useQuery({
    queryKey: ['closes', list.join(','), range],
    queryFn: ({ signal }) => api.closes(list, Number(range), signal),
    enabled: list.length > 0,
    staleTime: HOUR,
    retry: 1,
  });

  const assets: Asset[] = useMemo(() => {
    const rows = q.data?.data ?? [];
    return rows
      .filter((s) => s.closes.length > 1)
      .map((s, i) => ({
        symbol: displaySymbol(s.ticker, s.market),
        series: s,
        color: SERIES_COLORS[i % SERIES_COLORS.length]!,
        stats: stats(s.closes, periodsPerYear(s.asset_class)),
      }));
  }, [q.data]);
  const missing = list.filter(
    (s) => q.isSuccess && !assets.some((a) => a.symbol === s || a.series.ticker === s),
  );
  const windowWords = RANGES.find((r) => r.key === range)!.words;

  const metrics = useQueries({
    queries: assets.map((a) => ({
      queryKey: ['metrics', a.series.security_id],
      queryFn: ({ signal }: { signal: AbortSignal }) =>
        terminalApi.metrics(a.series.security_id, signal),
      enabled: mode === 'companies',
      staleTime: 6 * HOUR,
      retry: 0,
    })),
    combine: (rs) => ({
      data: rs.map((r) => r.data?.data),
      loading: rs.some((r) => r.isPending && r.fetchStatus !== 'idle'),
    }),
  });

  const [left, right] = sides(assets);
  const card = (a: Asset) => (
    <AssetCard
      key={a.symbol}
      asset={a}
      metrics={mode === 'companies' ? metrics.data[assets.indexOf(a)] : undefined}
      mode={mode}
    />
  );
  const lines = insights(
    assets.map((a) => ({ name: a.series.name || a.symbol, stats: a.stats })),
    windowWords,
  );

  return (
    <div>
      <Picker mode={mode} symbols={list} assets={assets} onChange={setSymbols} />
      <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
        <Segmented label="Time range" value={range} onChange={setRange} options={RANGES} />
        {missing.length > 0 && (
          <p className="text-[13px] text-site-ink-muted">
            No price history for {missing.join(', ')}.
          </p>
        )}
      </div>

      {list.length === 0 ? (
        <p className="mt-8 rounded-[22px] bg-white/80 px-6 py-12 text-center text-[15px] text-site-ink-muted ring-1 ring-site-hairline">
          Pick up to four {mode === 'markets' ? 'markets or assets' : 'companies'} above, or start
          from a group.
        </p>
      ) : q.isError ? (
        <Unavailable className="mt-8" what="Price history" onRetry={() => void q.refetch()} />
      ) : q.isPending ? (
        <div className="mt-8 grid gap-4 lg:grid-cols-[230px_1fr_230px]">
          <Skeleton className="h-[260px]" style={{ borderRadius: 22 }} />
          <Skeleton className="h-[460px]" style={{ borderRadius: 28 }} />
          <Skeleton className="h-[260px]" style={{ borderRadius: 22 }} />
        </div>
      ) : (
        <>
          <Arena left={left.map(card)} right={right.map(card)}>
            <Stage
              title={STAGE_TITLE[view]}
              views={views as readonly { key: View; label: string }[]}
              view={views.some((v) => v.key === view) ? view : 'performance'}
              onView={setView}
              note={stageNote(view, assets, mode)}
            >
              <StageBody view={view} assets={assets} metrics={metrics.data} mode={mode} />
            </Stage>
          </Arena>
          {lines.length > 0 && (
            <section
              aria-label="What this shows"
              className="mt-4 rounded-[22px] bg-site-tide-soft/70 p-5 ring-1 ring-site-tide/10 sm:p-6"
            >
              <h3 className="font-display text-[20px] text-site-ink">What this shows</h3>
              <ul className="mt-2 space-y-1.5 text-[15px] leading-relaxed text-site-ink">
                {lines.map((l) => (
                  <li key={l}>{l}</li>
                ))}
              </ul>
              <p className="mt-3 text-[12.5px] text-site-ink-muted">
                Past prices from {q.data?.meta.source ?? 'KUBER market data'}, daily closes in each
                asset’s own currency. Not investment advice.
              </p>
            </section>
          )}
        </>
      )}
    </div>
  );
}

const STAGE_TITLE: Record<View, string> = {
  performance: 'Growth of 100',
  drawdown: 'How far each fell from its high',
  risk: 'Return against risk',
  correlation: 'Which ones move together',
  fundamentals: 'Fundamentals side by side',
  value: 'Valuation against growth',
  '3d': 'Prices in three dimensions',
};

function stageNote(view: View, assets: Asset[], mode: AssetMode): string {
  switch (view) {
    case 'performance':
      return 'Each line starts at 100, so the gap between lines is the gap in returns, whatever the price or currency.';
    case 'drawdown':
      return 'At 0% an asset is at its highest close of the window; the dips show how deep each fall went and how long recovery took.';
    case 'risk':
      return 'Up is more return, right is bigger daily swings (annualised volatility). Up and to the left is the better trade-off.';
    case 'correlation': {
      if (assets.length < 2) return 'Add a second one to see how they move together.';
      const m = correlationMatrix(assets.map((a) => a.series));
      return `${assets[0]!.series.name} and ${assets[1]!.series.name} ${correlationWords(m[0]![1] ?? null)}. Lower correlation means more diversification.`;
    }
    case 'fundamentals':
      return 'Trailing twelve months from company filings via Finnhub. Green marks the best of these on each row.';
    case 'value':
      return 'Right is more expensive (price to earnings), up is faster revenue growth. Bubble size is market value.';
    case '3d':
      return `Each ribbon is one ${mode === 'markets' ? 'asset' : 'company'}’s growth of 100 through the window.`;
  }
}

function StageBody({
  view,
  assets,
  metrics,
  mode,
}: {
  view: View;
  assets: Asset[];
  metrics: (ApiMetrics | undefined)[];
  mode: AssetMode;
}) {
  const rebased = useMemo(
    () => assets.map((a) => ({ a, values: rebase(a.series.closes) })),
    [assets],
  );
  if (!assets.length) return null;
  switch (view) {
    case 'performance':
      return (
        <SiteLineChart
          height={380}
          format={(v) => num(v, 1)}
          lines={rebased.map(({ a, values }) => ({
            name: a.series.name,
            color: a.color,
            points: a.series.dates.map((d, i) => ({ time: d, value: values[i]! })),
          }))}
        />
      );
    case 'drawdown':
      return (
        <SiteLineChart
          height={380}
          format={(v) => `${num(v, 1)}%`}
          lines={assets.map((a) => {
            const dd = drawdowns(a.series.closes);
            return {
              name: a.series.name,
              color: a.color,
              points: a.series.dates.map((d, i) => ({ time: d, value: dd[i]! * 100 })),
            };
          })}
        />
      );
    case 'risk':
      return (
        <Scatter
          dots={assets.flatMap((a) =>
            a.stats?.vol != null
              ? [
                  {
                    id: a.symbol,
                    label: a.symbol,
                    x: a.stats.vol,
                    y: a.stats.change,
                    color: a.color,
                    highlight: true,
                  },
                ]
              : [],
          )}
          xLabel="Volatility, annualised"
          yLabel="Return over the window"
          xFormat={(v) => fractionPct(v, 0)}
          yFormat={(v) => signedPct(v, 0)}
          zeroY
        />
      );
    case 'correlation':
      return assets.length < 2 ? (
        <p className="grid h-[240px] place-items-center text-[14px] text-site-ink-faint">
          Add a second {mode === 'markets' ? 'asset' : 'company'} to compare.
        </p>
      ) : (
        <Heatmap
          labels={assets.map((a) => ({ name: a.symbol, color: a.color }))}
          matrix={correlationMatrix(assets.map((a) => a.series))}
        />
      );
    case 'fundamentals':
      return (
        <GroupedBars
          series={assets.map((a) => ({ name: a.symbol, color: a.color }))}
          rows={FUNDAMENTALS.map((f) => ({
            ...f,
            values: metrics.map((m) => metricValue(m, f.metric)),
          }))}
        />
      );
    case 'value':
      return (
        <Scatter
          dots={assets.flatMap((a, i) => {
            const pe = metricValue(metrics[i], 'peTTM');
            const g = metricValue(metrics[i], 'revenueGrowthTTMYoy');
            return pe != null && g != null && pe > 0
              ? [
                  {
                    id: a.symbol,
                    label: a.symbol,
                    x: pe,
                    y: g,
                    size: metricValue(metrics[i], 'marketCapitalization') ?? undefined,
                    color: a.color,
                    highlight: true,
                  },
                ]
              : [];
          })}
          xLabel="Price / earnings (TTM)"
          yLabel="Revenue growth (TTM, year on year)"
          xFormat={(v) => `${num(v, 0)}×`}
          yFormat={(v) => signedPct(v, 0)}
        />
      );
    case '3d':
      return (
        <Scene3D
          format={(v) => num(v, 0)}
          series={rebased.map(({ a, values }) => ({
            name: a.symbol,
            color: a.color,
            points: thin(
              a.series.dates.map((d, i) => ({ label: d, value: values[i]! })),
              160,
            ),
          }))}
        />
      );
  }
}

const FUNDAMENTALS: (Omit<BarRow, 'values'> & { metric: string })[] = [
  { metric: 'peTTM', label: 'Price / earnings', format: (v) => `${num(v, 1)}×`, better: 'lower' },
  { metric: 'psTTM', label: 'Price / sales', format: (v) => `${num(v, 1)}×`, better: 'lower' },
  {
    metric: 'grossMarginTTM',
    label: 'Gross margin',
    format: (v) => fractionPct(v, 1),
    better: 'higher',
  },
  {
    metric: 'netProfitMarginTTM',
    label: 'Net margin',
    format: (v) => fractionPct(v, 1),
    better: 'higher',
  },
  {
    metric: 'roeTTM',
    label: 'Return on equity',
    format: (v) => fractionPct(v, 1),
    better: 'higher',
  },
  {
    metric: 'revenueGrowthTTMYoy',
    label: 'Revenue growth',
    format: (v) => signedPct(v, 1),
    better: 'higher',
  },
  {
    metric: 'currentDividendYieldTTM',
    label: 'Dividend yield',
    format: (v) => fractionPct(v, 2),
    better: 'higher',
  },
  {
    metric: 'totalDebt/totalEquityQuarterly',
    label: 'Debt / equity',
    format: (v) => `${num(v, 2)}×`,
    better: 'lower',
  },
  { metric: 'beta', label: 'Beta (market sensitivity)', format: (v) => num(v, 2) },
];

export function metricValue(m: ApiMetrics | undefined, key: string): number | null {
  for (const g of m?.groups ?? []) {
    const item = g.items.find((i) => i.key === key);
    if (item)
      return typeof item.value === 'number' && Number.isFinite(item.value) ? item.value : null;
  }
  return null;
}

function AssetCard({
  asset,
  metrics,
  mode,
}: {
  asset: Asset;
  metrics: ApiMetrics | undefined;
  mode: AssetMode;
}) {
  const s = asset.stats;
  const sparkPoints = thin(asset.series.closes, 60);
  const lo = Math.min(...sparkPoints);
  const hi = Math.max(...sparkPoints);
  const path = sparkPoints
    .map(
      (v, i) =>
        `${i ? 'L' : 'M'}${((i / (sparkPoints.length - 1)) * 100).toFixed(1)},${(28 - ((v - lo) / (hi - lo || 1)) * 26).toFixed(1)}`,
    )
    .join(' ');
  return (
    <SideCard
      color={asset.color}
      title={asset.series.name}
      subtitle={`${asset.symbol}, ${asset.series.currency}`}
      footer={
        <Link
          href={`/terminal?cmd=${encodeURIComponent(`${asset.symbol} GP`)}`}
          className="link-slide text-[13px] font-medium text-site-tide"
        >
          Chart in the terminal
        </Link>
      }
    >
      <div className="flex items-end justify-between gap-2">
        <span className="font-display text-[26px] leading-none text-site-ink tabular-nums">
          {price(s?.last)}
        </span>
        <ChangePill fraction={s?.change} decimals={1} />
      </div>
      <svg viewBox="0 0 100 30" preserveAspectRatio="none" className="mt-2 h-8 w-full" aria-hidden>
        <path
          d={path}
          fill="none"
          stroke={asset.color}
          strokeWidth="1.6"
          vectorEffect="non-scaling-stroke"
        />
      </svg>
      <dl className="mt-2">
        <Fact label="Volatility" value={fractionPct(s?.vol, 0)} />
        <Fact
          label="Worst fall"
          value={fractionPct(s ? -s.maxDrawdown : null, 1)}
          tone={s && s.maxDrawdown < -0.2 ? 'bad' : undefined}
        />
        {mode === 'markets' ? (
          <Fact label="Return per unit of risk" value={s?.ratio != null ? num(s.ratio, 2) : '–'} />
        ) : (
          <>
            <Fact
              label="Market value"
              value={usdCompact(metricValue(metrics, 'marketCapitalization'))}
            />
            <Fact
              label="P/E"
              value={(() => {
                const pe = metricValue(metrics, 'peTTM');
                return pe != null ? `${num(pe, 1)}×` : '–';
              })()}
            />
          </>
        )}
      </dl>
    </SideCard>
  );
}

// ── picker ────────────────────────────────────────────────────────────────────

function Picker({
  mode,
  symbols,
  assets,
  onChange,
}: {
  mode: AssetMode;
  symbols: string[];
  assets: Asset[];
  onChange: (s: string[]) => void;
}) {
  const [query, setQuery] = useState('');
  const [debounced, setDebounced] = useState('');
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const t = window.setTimeout(() => setDebounced(query.trim()), 250);
    return () => window.clearTimeout(t);
  }, [query]);
  const search = useQuery({
    queryKey: ['search', debounced],
    queryFn: ({ signal }) => api.search(debounced, 10, signal),
    enabled: debounced.length >= 2,
    staleTime: HOUR,
  });
  const results = (search.data?.data ?? [])
    .filter((s: ApiSecurity) =>
      mode === 'companies' ? s.asset_class === 'equity' : s.asset_class !== 'equity',
    )
    .slice(0, 6);
  const full = symbols.length >= MAX_ASSETS;
  const colorOf = (sym: string) => assets.find((a) => a.symbol === sym)?.color;
  const active = PRESETS[mode].find(
    (p) => p.symbols.length === symbols.length && p.symbols.every((s) => symbols.includes(s)),
  );

  return (
    <section
      aria-label={mode === 'markets' ? 'Markets to compare' : 'Companies to compare'}
      className="rounded-card border border-site-hairline bg-white/95 p-5 shadow-soft-lg backdrop-blur sm:p-6"
    >
      <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <ul className="flex flex-wrap gap-2.5" aria-label="Chosen">
          {symbols.map((s) => (
            <li
              key={s}
              className="flex items-center gap-2 rounded-full border border-site-hairline bg-site-surface py-1.5 pr-1.5 pl-3"
            >
              <span
                aria-hidden
                className="h-5 w-1.5 rounded-full"
                style={{ background: colorOf(s) ?? '#c8d0cc' }}
              />
              <span className="text-[14.5px] font-medium text-site-ink">{s}</span>
              <button
                type="button"
                onClick={() => onChange(symbols.filter((x) => x !== s))}
                aria-label={`Remove ${s}`}
                className="grid size-8 place-items-center rounded-full text-site-ink-faint transition-colors hover:bg-site-ink/[0.06] hover:text-site-ink"
              >
                <svg viewBox="0 0 12 12" className="size-3" aria-hidden>
                  <path
                    d="M3 3l6 6M9 3l-6 6"
                    stroke="currentColor"
                    strokeWidth="1.6"
                    strokeLinecap="round"
                  />
                </svg>
              </button>
            </li>
          ))}
          {symbols.length === 0 && (
            <li className="py-2 text-[14px] text-site-ink-faint">Nothing chosen yet.</li>
          )}
        </ul>
        <div className="relative w-full lg:w-80">
          <label className="flex flex-col gap-1.5">
            <span className="text-[12.5px] font-medium text-site-ink-muted">
              {full
                ? 'Four is the most you can compare'
                : mode === 'markets'
                  ? 'Add an index, ETF, coin or currency'
                  : 'Add a company'}
            </span>
            <input
              type="search"
              value={query}
              disabled={full}
              onChange={(e) => {
                setQuery(e.target.value);
                setOpen(true);
              }}
              onFocus={() => setOpen(true)}
              // Delay so a click on a result lands before the list closes.
              onBlur={() => window.setTimeout(() => setOpen(false), 150)}
              onKeyDown={(e) => {
                if (e.key === 'Escape') setOpen(false);
              }}
              aria-expanded={open && debounced.length >= 2}
              aria-controls="compare-search-results"
              placeholder={mode === 'markets' ? 'Try “Japan” or “BTC”' : 'Try “Infosys” or “AAPL”'}
              className="min-h-[44px] w-full rounded-[12px] bg-site-surface px-3.5 text-[14px] text-site-ink ring-1 ring-site-hairline outline-none placeholder:text-site-ink-faint focus-visible:ring-2 focus-visible:ring-site-tide disabled:opacity-60"
            />
          </label>
          {open && debounced.length >= 2 && query && (
            <ul
              id="compare-search-results"
              className="absolute inset-x-0 top-full z-20 mt-1.5 overflow-hidden rounded-[14px] bg-white shadow-soft-lg ring-1 ring-site-hairline"
            >
              {results.length ? (
                results.map((r) => {
                  const sym = displaySymbol(r.ticker, r.market);
                  return (
                    <li key={r.security_id}>
                      <button
                        type="button"
                        onClick={() => {
                          onChange(addSymbol(symbols, sym));
                          setQuery('');
                        }}
                        className="flex w-full items-center justify-between gap-3 px-3.5 py-2.5 text-left text-[14px] hover:bg-site-tide-soft"
                      >
                        <span className="min-w-0 truncate text-site-ink">{r.name}</span>
                        <span className="shrink-0 text-[12.5px] text-site-ink-faint">{sym}</span>
                      </button>
                    </li>
                  );
                })
              ) : (
                <li className="px-3.5 py-3 text-[13.5px] text-site-ink-faint">
                  {search.isFetching ? 'Searching…' : 'No match with price history here.'}
                </li>
              )}
            </ul>
          )}
        </div>
      </div>
      <div className="mt-5 flex flex-wrap items-center gap-2 border-t border-site-hairline pt-4">
        <span className="mr-1 text-[13px] text-site-ink-faint">Or start from</span>
        {PRESETS[mode].map((p) => (
          <FilterChip
            key={p.key}
            selected={active?.key === p.key}
            onClick={() => onChange([...p.symbols])}
          >
            {p.label}
          </FilterChip>
        ))}
        {symbols.length > 0 && (
          <Button variant="ghost" size="sm" className={cx('ml-auto')} onClick={() => onChange([])}>
            Clear all
          </Button>
        )}
      </div>
    </section>
  );
}
