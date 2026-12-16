'use client';

import Link from 'next/link';
import { type CSSProperties, useEffect, useId, useMemo, useState } from 'react';
import { REGION_SHORT } from '@/features/countries/catalog';
import { useCountryRecords } from '@/features/countries/data';
import {
  band,
  decodeWeights,
  encodeWeights,
  insights,
  strengthsAndRisks,
  type Weights,
} from '@/features/countries/score';
import { cleanNumber } from '@/features/loans/math';
import { useWorldMarkets } from '@/features/site/hooks';
import {
  Button,
  Container,
  cx,
  FilterChip,
  Flag,
  PageHeader,
  Select,
  SkeletonRows,
  SourceNote,
  Unavailable,
} from '@/features/site/ui';
import type { ApiCountry } from '@/lib/api/client';
import type { ApiCountryMarket } from '@/lib/api/site';
import { getIndicator } from '@/lib/indicators';
import { RANKINGS, type RankingConfig, type RankingKey } from './configs';
import {
  contributions,
  equivalent,
  feelsLike,
  inputDetails,
  matchingPreset,
  type RankedRow,
  rankRows,
} from './rank';

const FIRST = 30;
const usd = (v: number | null | undefined) =>
  v == null || !Number.isFinite(v) ? '—' : `$${Math.round(v).toLocaleString('en-US')}`;
const pct1 = (f: number | null | undefined) =>
  f == null ? '—' : `${f > 0 ? '+' : f < 0 ? '−' : ''}${Math.abs(f * 100).toFixed(1)}%`;

/** Colour for a 0–100 score: coral → sand → leaf. */
function scoreColor(s: number): string {
  if (s >= 60) return 'var(--site-leaf)';
  if (s >= 45) return '#c9a227';
  return 'var(--site-coral)';
}

function readUrlWeights(cfg: RankingConfig): Weights | null {
  if (typeof window === 'undefined') return null;
  return decodeWeights(cfg.pillars, new URLSearchParams(window.location.search).get('w'));
}

export function RankingView({ rankKey }: { rankKey: RankingKey }) {
  const cfg: RankingConfig = RANKINGS[rankKey];
  const q = useCountryRecords();
  const balanced = cfg.presets[0]!.weights;
  const [weights, setWeights] = useState<Weights>(balanced);
  const [region, setRegion] = useState('');
  const [hideLimited, setHideLimited] = useState(true);
  const [open, setOpen] = useState<string | null>(null);
  const [showAll, setShowAll] = useState(false);
  const [amount, setAmount] = useState(cfg.extras.includes('budget') ? '1200' : '2000');

  // Weights live in the URL (?w=growth:3,…) so a ranking can be shared as it looks.
  useEffect(() => {
    const w = readUrlWeights(cfg);
    if (w) setWeights({ ...Object.fromEntries(cfg.pillars.map((p) => [p.key, 0])), ...w });
  }, [cfg]);
  useEffect(() => {
    const url = new URL(window.location.href);
    if (matchingPreset([cfg.presets[0]!], cfg.pillars, weights)) url.searchParams.delete('w');
    else url.searchParams.set('w', encodeWeights(cfg.pillars, weights));
    window.history.replaceState(window.history.state, '', url);
  }, [weights, cfg]);

  const result = useMemo(
    () =>
      rankRows(q.records, cfg.pillars, weights, {
        requireKeys: cfg.requireKeys,
        region,
        hideLimited,
      }),
    [q.records, cfg, weights, region, hideLimited],
  );
  const regions = useMemo(
    () => [...new Set(q.records.map((r) => r.region).filter((x): x is string => !!x))].sort(),
    [q.records],
  );
  const preset = matchingPreset(cfg.presets, cfg.pillars, weights);
  const failed = q.isError || (!q.isLoading && q.records.length === 0);
  const shown = showAll ? result.rows : result.rows.slice(0, FIRST);
  const allZero = cfg.pillars.every((p) => !(weights[p.key]! > 0));
  const money = Number(amount);

  return (
    <>
      <PageHeader
        eyebrow={cfg.eyebrow}
        live={!failed && !q.isLoading}
        title={cfg.title}
        lede={cfg.lede}
      />
      <Container size="nav" className="pb-24">
        <div className="mt-10 grid grid-cols-[minmax(0,1fr)] gap-8 lg:grid-cols-[minmax(0,19rem)_minmax(0,1fr)]">
          <aside className="lg:sticky lg:top-[calc(var(--site-header-space)+16px)] lg:self-start">
            <WeightsPanel
              cfg={cfg}
              weights={weights}
              presetKey={preset?.key ?? null}
              onPreset={(w) => setWeights(w)}
              onWeight={(k, v) => setWeights((cur) => ({ ...cur, [k]: v }))}
            />
            <div className="mt-5 space-y-3 rounded-card border border-site-hairline bg-white p-5 shadow-soft-sm">
              <Select
                label="Region"
                value={region}
                onChange={(e) => setRegion(e.target.value)}
                options={[
                  { value: '', label: 'Whole world' },
                  ...regions.map((r) => ({ value: r, label: REGION_SHORT[r] ?? r })),
                ]}
              />
              <label className="flex cursor-pointer items-start gap-2.5 text-[13.5px] text-site-ink">
                <input
                  type="checkbox"
                  checked={hideLimited}
                  onChange={(e) => setHideLimited(e.target.checked)}
                  className="mt-0.5 size-4 accent-[var(--site-leaf)]"
                />
                <span>
                  Hide countries with limited data
                  <span className="block text-[12px] text-site-ink-faint">
                    Scored on less than 80% of the weights.
                  </span>
                </span>
              </label>
            </div>
            {(cfg.extras.includes('pension') || cfg.extras.includes('budget')) && (
              <AmountCard
                kind={cfg.extras.includes('pension') ? 'pension' : 'budget'}
                value={amount}
                onChange={setAmount}
              />
            )}
          </aside>

          <section aria-labelledby="results-h" className="min-w-0">
            <div className="flex flex-wrap items-baseline justify-between gap-3">
              <h2
                id="results-h"
                className="font-serif text-[clamp(26px,3vw,36px)] leading-tight text-site-ink"
              >
                {preset ? `${preset.label}: the ranking` : 'Your ranking'}
              </h2>
              {!q.isLoading && !failed && (
                <p className="text-[13px] text-site-ink-faint">
                  {result.rows.length} {result.rows.length === 1 ? 'country' : 'countries'}
                  {result.hiddenLimited > 0
                    ? `, ${result.hiddenLimited} with limited data hidden`
                    : ''}
                  {result.unscored > 0 ? `; ${result.unscored} lack the data to score` : ''}
                </p>
              )}
            </div>
            {preset && <p className="mt-1 text-[14.5px] text-site-ink-muted">{preset.blurb}</p>}

            <div className="mt-5">
              {failed ? (
                <Unavailable what="Country data" onRetry={() => void q.refetch()} />
              ) : q.isLoading ? (
                <div className="rounded-card border border-site-hairline bg-white p-6 shadow-soft-md">
                  <SkeletonRows rows={10} />
                </div>
              ) : allZero ? (
                <p className="rounded-card border border-site-hairline bg-white px-6 py-12 text-center text-[15px] text-site-ink-muted shadow-soft-md">
                  Every weight is at zero. Raise one to rank the countries.
                </p>
              ) : shown.length === 0 ? (
                <p className="rounded-card border border-site-hairline bg-white px-6 py-12 text-center text-[15px] text-site-ink-muted shadow-soft-md">
                  No country in this region has enough data for this ranking.
                </p>
              ) : (
                <ResultsList
                  cfg={cfg}
                  rows={shown}
                  weights={weights}
                  scorer={result.scorer}
                  byIso3={q.byIso3}
                  open={open}
                  onToggle={(iso3) => setOpen((o) => (o === iso3 ? null : iso3))}
                  amount={Number.isFinite(money) ? money : 0}
                />
              )}
            </div>
            {!showAll && result.rows.length > FIRST && (
              <div className="mt-4 flex justify-center">
                <Button variant="ghost" onClick={() => setShowAll(true)}>
                  Show all {result.rows.length}
                </Button>
              </div>
            )}
            {cfg.extras.includes('salary') && (
              <SalaryCheck records={q.countries} defaultTo={result.rows[0]?.record.iso3 ?? 'DEU'} />
            )}
            <SourceNote
              className="mt-8"
              source="KUBER scoring on World Bank, IMF and BIS data"
              href="/methodology"
              note="Each input is ranked against every country as a percentile, pillars average their inputs, and the score is the weighted average of the pillars a country has data for. It describes the data; it is not a recommendation"
              advice
            />
          </section>
        </div>
      </Container>
    </>
  );
}

// ── weights ───────────────────────────────────────────────────────────────────

function WeightsPanel({
  cfg,
  weights,
  presetKey,
  onPreset,
  onWeight,
}: {
  cfg: RankingConfig;
  weights: Weights;
  presetKey: string | null;
  onPreset: (w: Weights) => void;
  onWeight: (key: string, v: number) => void;
}) {
  const id = useId();
  const total = cfg.pillars.reduce((s, p) => s + Math.max(0, weights[p.key] ?? 0), 0);
  return (
    <div className="rounded-card border border-site-hairline bg-white p-5 shadow-soft-md">
      <h2 className="text-[15px] font-semibold text-site-ink">What matters to you</h2>
      <div className="mt-3 flex flex-wrap gap-2" role="group" aria-label="Presets">
        {cfg.presets.map((p) => (
          <FilterChip
            key={p.key}
            selected={presetKey === p.key}
            onClick={() => onPreset(p.weights)}
          >
            {p.label}
          </FilterChip>
        ))}
      </div>
      <div className="mt-5 space-y-4">
        {cfg.pillars.map((p) => {
          const w = weights[p.key] ?? 0;
          const share = total > 0 ? Math.round((Math.max(0, w) / total) * 100) : 0;
          return (
            <div key={p.key}>
              <label
                htmlFor={`${id}-${p.key}`}
                className="flex items-baseline justify-between gap-2"
              >
                <span className="text-[14px] font-medium text-site-ink">{p.label}</span>
                <span className="tabular text-[12.5px] text-site-ink-muted">{share}%</span>
              </label>
              <input
                id={`${id}-${p.key}`}
                type="range"
                min={0}
                max={5}
                step={0.5}
                value={w}
                onChange={(e) => onWeight(p.key, Number(e.target.value))}
                aria-valuetext={`weight ${w}, ${share}% of the score`}
                className="mt-1.5 w-full accent-[var(--site-leaf)]"
              />
              <p className="text-[12px] leading-snug text-site-ink-faint">{p.description}</p>
            </div>
          );
        })}
      </div>
      {presetKey !== cfg.presets[0]!.key && (
        <button
          type="button"
          onClick={() => onPreset(cfg.presets[0]!.weights)}
          className="mt-4 text-[13px] font-medium text-site-tide underline-offset-4 hover:underline"
        >
          Reset to balanced
        </button>
      )}
    </div>
  );
}

function AmountCard({
  kind,
  value,
  onChange,
}: {
  kind: 'pension' | 'budget';
  value: string;
  onChange: (v: string) => void;
}) {
  const id = useId();
  return (
    <div className="bg-forest mt-5 rounded-card p-5 text-white shadow-card">
      <label htmlFor={id} className="text-[14px] font-medium">
        {kind === 'pension' ? 'Your monthly pension' : 'Your monthly budget'} (US dollars)
      </label>
      <input
        id={id}
        inputMode="decimal"
        value={value}
        onChange={(e) => onChange(cleanNumber(e.target.value, 9))}
        className="tabular mt-2 min-h-[44px] w-full rounded-[12px] bg-white/10 px-3.5 text-[16px] text-white ring-1 ring-white/15 outline-none focus-visible:ring-2 focus-visible:ring-site-leaf-bright"
      />
      <p className="mt-2 text-[12.5px] leading-relaxed text-white/65">
        Each country shows what this buys there, in US prices. It uses the World Bank price level,
        so rent, healthcare and tuition can differ.
      </p>
    </div>
  );
}

// ── results ───────────────────────────────────────────────────────────────────

function ResultsList({
  cfg,
  rows,
  weights,
  scorer,
  byIso3,
  open,
  onToggle,
  amount,
}: {
  cfg: RankingConfig;
  rows: RankedRow[];
  weights: Weights;
  scorer: ReturnType<typeof rankRows>['scorer'];
  byIso3: Map<string, ApiCountry>;
  open: string | null;
  onToggle: (iso3: string) => void;
  amount: number;
}) {
  const markets = useWorldMarkets();
  const etf = useMemo(
    () =>
      new Map(
        (cfg.extras.includes('etf') ? (markets.data?.data ?? []) : []).map((m) => [m.iso3, m]),
      ),
    [markets.data, cfg],
  );
  return (
    <ol className="overflow-hidden rounded-card border border-site-hairline bg-white shadow-soft-md">
      {rows.map((r, i) => (
        <ResultRow
          key={r.record.iso3}
          cfg={cfg}
          row={r}
          index={i}
          weights={weights}
          scorer={scorer}
          country={byIso3.get(r.record.iso3)}
          market={etf.get(r.record.iso3)}
          expanded={open === r.record.iso3}
          onToggle={() => onToggle(r.record.iso3)}
          amount={amount}
        />
      ))}
    </ol>
  );
}

function ExtraCell({
  cfg,
  row,
  market,
  amount,
}: {
  cfg: RankingConfig;
  row: RankedRow;
  market: ApiCountryMarket | undefined;
  amount: number;
}) {
  const v = row.record.values;
  if (cfg.extras.includes('etf')) {
    return market ? (
      <span className="block">
        <span className="font-medium text-site-ink">{market.ticker}</span>{' '}
        <span
          className={cx(
            'tabular',
            market.return_1y != null && market.return_1y < 0 ? 'text-site-coral' : 'text-site-leaf',
          )}
        >
          {pct1(market.return_1y)}
        </span>
        <span className="block text-[11.5px] text-site-ink-faint">ETF, 1 year</span>
      </span>
    ) : (
      <span className="text-site-ink-faint">No ETF</span>
    );
  }
  if (cfg.extras.includes('housing')) {
    const h = v.housing_real_cagr_5y;
    return (
      <span className="block">
        <span
          className={cx(
            'tabular font-medium',
            h != null && h < 0 ? 'text-site-coral' : 'text-site-ink',
          )}
        >
          {h == null ? '—' : `${h > 0 ? '+' : h < 0 ? '−' : ''}${Math.abs(h).toFixed(1)}%`}
        </span>
        <span className="block text-[11.5px] text-site-ink-faint">real, a year over 5 years</span>
      </span>
    );
  }
  if (cfg.extras.includes('pension') || cfg.extras.includes('budget')) {
    const f = feelsLike(amount, v.price_level ?? null);
    return (
      <span className="block">
        <span className="tabular font-medium text-site-ink">{f == null ? '—' : usd(f)}</span>
        <span className="block text-[11.5px] text-site-ink-faint">feels like, at US prices</span>
      </span>
    );
  }
  if (cfg.extras.includes('salary')) {
    const ppp = v.gdp_per_capita_ppp;
    return (
      <span className="block">
        <span className="tabular font-medium text-site-ink">{ppp == null ? '—' : usd(ppp)}</span>
        <span className="block text-[11.5px] text-site-ink-faint">income per person, PPP</span>
      </span>
    );
  }
  return null;
}

function ResultRow({
  cfg,
  row,
  index,
  weights,
  scorer,
  country,
  market,
  expanded,
  onToggle,
  amount,
}: {
  cfg: RankingConfig;
  row: RankedRow;
  index: number;
  weights: Weights;
  scorer: ReturnType<typeof rankRows>['scorer'];
  country: ApiCountry | undefined;
  market: ApiCountryMarket | undefined;
  expanded: boolean;
  onToggle: () => void;
  amount: number;
}) {
  const panel = useId();
  const s = row.score;
  const score = s.score!;
  const top = s.rank! <= 3;
  return (
    <li
      className={cx(
        'border-b border-site-hairline/70 last:border-0',
        top && 'bg-site-leaf-soft/35',
      )}
      data-reveal={index < 8 ? '' : undefined}
      style={index < 8 ? ({ '--i': index } as CSSProperties) : undefined}
    >
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={expanded}
        aria-controls={panel}
        className="grid w-full grid-cols-[2.25rem_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 px-4 py-3.5 text-left transition-colors hover:bg-site-tint/50 focus-visible:bg-site-tint focus-visible:outline-none sm:px-5 md:grid-cols-[2.75rem_minmax(0,1fr)_minmax(0,12rem)_8.5rem_1.5rem]"
      >
        <span
          className={cx(
            'tabular text-center font-serif leading-none text-site-ink',
            top ? 'text-[26px]' : 'text-[19px]',
          )}
        >
          {s.rank}
        </span>
        <span className="flex min-w-0 items-center gap-3">
          <Flag iso2={country?.iso2 ?? ''} name={row.record.name} size={top ? 30 : 24} />
          <span className="min-w-0">
            <span className="block truncate text-[15px] font-medium text-site-ink">
              {row.record.name}
            </span>
            <span className="block truncate text-[12px] text-site-ink-faint">
              {row.record.region ? (REGION_SHORT[row.record.region] ?? row.record.region) : ''}
              {s.limitedData ? ' · limited data' : ''}
            </span>
          </span>
        </span>
        <span className="col-span-3 row-start-2 md:col-span-1 md:row-start-auto">
          <span className="flex items-center gap-3">
            <span className="relative h-2 flex-1 overflow-hidden rounded-full bg-site-tint">
              <span
                className="absolute inset-y-0 left-0 rounded-full"
                style={{ width: `${score}%`, background: scoreColor(score) }}
              />
            </span>
            <span className="tabular w-8 text-right text-[15px] font-semibold text-site-ink">
              {Math.round(score)}
            </span>
          </span>
          <span className="mt-0.5 block text-[11.5px] text-site-ink-faint">{band(score)}</span>
        </span>
        <span className="col-start-3 row-start-1 text-right text-[13.5px] md:col-auto md:row-auto">
          <ExtraCell cfg={cfg} row={row} market={market} amount={amount} />
        </span>
        <span
          aria-hidden
          className={cx(
            'hidden text-site-ink-faint transition-transform md:block',
            expanded && 'rotate-180',
          )}
        >
          <svg viewBox="0 0 16 16" className="size-4">
            <path
              d="M4 6l4 4 4-4"
              stroke="currentColor"
              strokeWidth="1.6"
              fill="none"
              strokeLinecap="round"
            />
          </svg>
        </span>
      </button>
      {expanded && (
        <div
          id={panel}
          className="border-t border-site-hairline bg-site-surface/60 px-4 py-5 sm:px-5"
        >
          <Why cfg={cfg} row={row} weights={weights} scorer={scorer} />
        </div>
      )}
    </li>
  );
}

const PILLAR_COLORS = ['#2c6a8c', '#16884a', '#c97a1f', '#7a5aa6', '#3b9c9c', '#b0574a'];

function Why({
  cfg,
  row,
  weights,
  scorer,
}: {
  cfg: RankingConfig;
  row: RankedRow;
  weights: Weights;
  scorer: ReturnType<typeof rankRows>['scorer'];
}) {
  const parts = contributions(row.score, cfg.pillars, weights);
  const notes = useMemo(
    () => strengthsAndRisks(insights(row.record, scorer.rawPercentile, cfg.focus), 3),
    [row.record, scorer, cfg.focus],
  );
  const year = (k: string) => row.record.years?.[k];
  return (
    <div>
      <p className="text-[13px] text-site-ink-muted">
        How the score of{' '}
        <span className="font-semibold text-site-ink">{Math.round(row.score.score!)}</span> adds up
      </p>
      <div className="mt-2 flex h-3 overflow-hidden rounded-full bg-site-tint" aria-hidden>
        {parts.map((p, i) =>
          p.points > 0 ? (
            <span
              key={p.key}
              style={{ width: `${p.points}%`, background: PILLAR_COLORS[i % PILLAR_COLORS.length] }}
            />
          ) : null,
        )}
      </div>
      <div className="mt-4 grid grid-cols-[minmax(0,1fr)] gap-4 md:grid-cols-2">
        {cfg.pillars.map((def, i) => {
          const c = parts[i]!;
          return (
            <div key={def.key} className="rounded-[16px] border border-site-hairline bg-white p-4">
              <div className="flex items-baseline justify-between gap-2">
                <span className="flex items-center gap-2 text-[14px] font-medium text-site-ink">
                  <span
                    className="size-2.5 rounded-sm"
                    style={{ background: PILLAR_COLORS[i % PILLAR_COLORS.length] }}
                    aria-hidden
                  />
                  {def.label}
                </span>
                <span className="tabular text-[13px] text-site-ink-muted">
                  {c.score == null
                    ? 'no data'
                    : `${Math.round(c.score)} × ${Math.round(c.share * 100)}% = ${c.points.toFixed(1)}`}
                </span>
              </div>
              <ul className="mt-2 space-y-1">
                {inputDetails(row.record, def, scorer).map((d) => {
                  const ind = getIndicator(d.key);
                  return (
                    <li
                      key={d.key}
                      className="flex items-baseline justify-between gap-3 text-[12.5px]"
                    >
                      <span className="min-w-0 truncate text-site-ink-muted">{d.label}</span>
                      <span className="tabular shrink-0 text-site-ink">
                        {d.value == null ? '—' : ind.format(d.value)}
                        {year(d.key) && (
                          <span className="ml-1 text-site-ink-faint">{year(d.key)}</span>
                        )}
                        {d.score != null && (
                          <span className="ml-2 text-site-ink-faint">
                            better than {Math.round(d.score)}%
                          </span>
                        )}
                      </span>
                    </li>
                  );
                })}
              </ul>
            </div>
          );
        })}
      </div>
      {(notes.strengths.length > 0 || notes.risks.length > 0) && (
        <div className="mt-4 grid grid-cols-[minmax(0,1fr)] gap-4 md:grid-cols-2">
          {(
            [
              ['Strengths', notes.strengths, 'text-site-leaf'],
              ['Watch out for', notes.risks, 'text-site-coral'],
            ] as const
          ).map(([title, list, tone]) =>
            list.length ? (
              <div key={title}>
                <p className={cx('text-[13px] font-semibold', tone)}>{title}</p>
                <ul className="mt-1.5 space-y-1.5 text-[13.5px] leading-relaxed text-site-ink">
                  {list.map((n) => (
                    <li key={n.key}>{n.text}</li>
                  ))}
                </ul>
              </div>
            ) : null,
          )}
        </div>
      )}
      <Link
        href={`/countries/${row.record.iso3}`}
        className="link-slide mt-4 inline-block text-[14px] font-medium text-site-tide"
      >
        The full {row.record.name} profile
      </Link>
    </div>
  );
}

// ── salary check (Move) ───────────────────────────────────────────────────────

function SalaryCheck({ records, defaultTo }: { records: ApiCountry[]; defaultTo: string }) {
  const id = useId();
  const options = useMemo(
    () =>
      records
        .filter((c) => c.latest.price_level)
        .sort((a, b) => a.name.localeCompare(b.name))
        .map((c) => ({ value: c.iso3, label: c.name })),
    [records],
  );
  const [from, setFrom] = useState('IND');
  const [to, setTo] = useState<string | null>(null);
  const [salary, setSalary] = useState('20000');
  const dest = to ?? defaultTo;
  const pl = (iso3: string) =>
    records.find((c) => c.iso3 === iso3)?.latest.price_level?.value ?? null;
  const name = (iso3: string) => records.find((c) => c.iso3 === iso3)?.name ?? iso3;
  const need = equivalent(Number(salary), pl(from), pl(dest));
  if (!options.length) return null;
  return (
    <section aria-labelledby={`${id}-h`} className="mt-12">
      <h2
        id={`${id}-h`}
        className="font-serif text-[clamp(26px,3vw,36px)] leading-tight text-site-ink"
      >
        What salary would you need?
      </h2>
      <p className="mt-2 max-w-[62ch] text-[15px] leading-relaxed text-site-ink-muted">
        Enter what you earn now, in US dollars a year, and see what you would need to earn in
        another country to live the same way, judged by the general price level.
      </p>
      <div className="mt-6 grid grid-cols-[minmax(0,1fr)] gap-5 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <div className="grid gap-4 rounded-card border border-site-hairline bg-white p-6 shadow-soft-md">
          <label htmlFor={`${id}-s`} className="flex flex-col gap-1.5">
            <span className="text-[12.5px] font-medium text-site-ink-muted">
              Your salary (US dollars a year)
            </span>
            <input
              id={`${id}-s`}
              inputMode="decimal"
              value={salary}
              onChange={(e) => setSalary(cleanNumber(e.target.value, 10))}
              className="tabular min-h-[44px] w-full rounded-[12px] bg-site-surface px-3.5 text-[15px] text-site-ink ring-1 ring-site-hairline outline-none focus-visible:ring-2 focus-visible:ring-site-tide"
            />
          </label>
          <Select
            label="Where you live now"
            value={from}
            onChange={(e) => setFrom(e.target.value)}
            options={options}
          />
          <Select
            label="Where you might move"
            value={dest}
            onChange={(e) => setTo(e.target.value)}
            options={options}
          />
        </div>
        <div className="bg-forest rounded-card p-6 text-white shadow-card" aria-live="polite">
          <p className="text-[13px] text-white/60">To live as you do now, you would need about</p>
          <p className="tabular mt-1 font-serif text-[clamp(34px,4vw,46px)] leading-none">
            {need == null ? '—' : usd(need)}
          </p>
          <p className="mt-1 text-[13px] text-white/70">a year in {name(dest)}</p>
          {need != null && (
            <p className="mt-5 border-t border-white/12 pt-4 text-[13.5px] leading-relaxed text-white/80">
              Prices in {name(dest)} are about {Math.round(pl(dest)!)}% of US prices, against{' '}
              {Math.round(pl(from)!)}% in {name(from)}. Rent, schools and taxes can shift this a
              lot, so treat it as a first guide.
            </p>
          )}
        </div>
      </div>
    </section>
  );
}
