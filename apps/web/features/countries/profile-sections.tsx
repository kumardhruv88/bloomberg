'use client';

import Link from 'next/link';
import { useMemo, useState, type ReactNode } from 'react';
import { NewsList } from '@/features/news/news-list';
import type { ApiCountry, ApiCountryDetail } from '@/lib/api/client';
import type { NewsCategory } from '@/lib/api/site';
import {
  CATEGORIES,
  INCOME_ORDER,
  SOURCE_WB,
  formatIndicator,
  indicator,
  ordinal,
  regionShort,
} from './catalog';
import { SERIES_COLORS, SiteLineChart, yearTime } from './chart';
import {
  band,
  percentile,
  strengthsAndRisks,
  valueOf,
  worldRank,
  type CountryRecord,
  type CountryScore,
  type History,
  type Insight,
  type Scorer,
} from './score';
import {
  Arrow,
  BTN_DARK,
  BTN_WHITE,
  FeatureCard,
  Flag,
  SectionHead,
  NotAdvice,
  Pill,
  Quiet,
  ScoreBar,
  Segmented,
  Source,
  Spark,
  WRAP,
  cx,
} from './ui';

export interface ProfileCtx {
  detail: ApiCountryDetail;
  /** this country's latest values (list payload + detail history merged) */
  rec: CountryRecord;
  hist: Record<string, History>;
  records: CountryRecord[];
  countries: ApiCountry[];
  scorer: Scorer;
  score: CountryScore | null;
  scored: number;
  notes: Insight[];
  moveNotes: Insight[];
  listSource: string;
}

// ── shared bits ──────────────────────────────────────────────────────────────

function Section({
  id,
  eyebrow,
  title,
  lead,
  action,
  children,
}: {
  id: string;
  eyebrow: string;
  title: ReactNode;
  lead?: ReactNode;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section id={id} aria-labelledby={`${id}-h`} className={cx(WRAP, 'scroll-mt-40')}>
      <SectionHead id={`${id}-h`} pill={eyebrow} title={title} lead={lead} action={action} />
      {children}
    </section>
  );
}

function latestOf(ctx: ProfileCtx, key: string) {
  const h = ctx.hist[key];
  if (h && h.values.length) return { value: h.values.at(-1)!, year: h.years.at(-1)! };
  const v = valueOf(ctx.rec, key);
  return v == null ? null : { value: v, year: ctx.rec.years?.[key] };
}

function rankText(ctx: ProfileCtx, key: string, v: number | null | undefined): string | null {
  const meta = indicator(key);
  const dist = ctx.scorer.dist(key);
  if (v == null || dist.sorted.length < 10) return null;
  if (meta.better === 'neutral') {
    const r = worldRank(dist, v, 'higher');
    return r ? `${ordinal(r.rank)} largest of ${r.of}` : null;
  }
  const r = worldRank(dist, v, meta.better);
  return r ? `Ranks ${ordinal(r.rank)} of ${r.of}` : null;
}

function pctAmong(ctx: ProfileCtx, key: string, v: number): number | null {
  const d = ctx.scorer.dist(key);
  return d.sorted.length >= 10 ? Math.round(percentile(d, v)) : null;
}

function median(ctx: ProfileCtx, key: string): number | null {
  const s = ctx.scorer.dist(key).sorted;
  return s.length >= 10 ? s[Math.floor(s.length / 2)]! : null;
}

const lastYears = (h: History | undefined, n = 15) => (h ? h.values.slice(-n) : []);

// ── 02 economy ───────────────────────────────────────────────────────────────

/** Bento tile: white feature card, ink card or sage card, for rhythm. */
function Tile({
  tone,
  i,
  className,
  children,
}: {
  tone: 'ink' | 'sage' | 'white';
  i: number;
  className?: string;
  children: ReactNode;
}) {
  if (tone === 'white')
    return (
      <FeatureCard i={i} className={cx('rounded-tile', className)}>
        {children}
      </FeatureCard>
    );
  return (
    <div
      data-reveal
      style={{ ['--i' as string]: i }}
      className={cx(
        'rounded-tile transition-[translate] duration-500 ease-settle hover:-translate-y-1',
        tone === 'ink' ? 'bg-site-ink text-white shadow-card' : 'bg-site-sage text-site-sage-ink',
        className,
      )}
    >
      {children}
    </div>
  );
}

const ECONOMY: { key: string; tone: 'ink' | 'sage' | 'white'; span?: string }[] = [
  { key: 'gdp', tone: 'ink', span: 'sm:col-span-2' },
  { key: 'gdp_growth', tone: 'sage' },
  { key: 'gdp_per_capita_ppp', tone: 'white' },
  { key: 'inflation', tone: 'white' },
  { key: 'unemployment', tone: 'white' },
  { key: 'govt_debt', tone: 'white', span: 'sm:col-span-2' },
];

export function EconomySection({ ctx }: { ctx: ProfileCtx }) {
  return (
    <Section
      id="economy"
      eyebrow="Economy"
      title="The economy at a glance"
      lead={`Six numbers that describe how big ${ctx.detail.name}’s economy is, how fast it is growing and how much pressure it is under.`}
    >
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {ECONOMY.map(({ key, tone, span }, idx) => {
          const meta = indicator(key);
          const l = latestOf(ctx, key);
          const rank = rankText(ctx, key, l?.value);
          const dark = tone === 'ink';
          return (
            <Tile
              key={key}
              tone={tone}
              i={idx}
              className={cx('flex min-h-[230px] flex-col justify-between p-6 sm:p-7', span)}
            >
              <div className="flex items-start justify-between gap-4">
                <div>
                  <p
                    className={cx(
                      'text-[0.9375rem]',
                      dark ? 'text-white/70' : 'text-site-ink-muted',
                    )}
                  >
                    {meta.label}
                  </p>
                  <p
                    className={cx('mt-0.5 text-xs', dark ? 'text-white/45' : 'text-site-ink-faint')}
                  >
                    {l?.year ?? 'No data'}
                  </p>
                </div>
                {rank && (
                  <span
                    className={cx(
                      'rounded-full px-2.5 py-1 text-xs',
                      dark
                        ? 'bg-white/10 text-white/80'
                        : 'bg-white/80 text-site-ink-muted ring-1 ring-site-hairline',
                    )}
                  >
                    {rank}
                  </span>
                )}
              </div>
              <div className="mt-6 flex items-end justify-between gap-4">
                <p
                  className={cx(
                    'tabular font-serif leading-none',
                    span ? 'text-[3.25rem]' : 'text-[2.5rem]',
                    dark ? 'text-white' : 'text-site-ink',
                  )}
                >
                  {formatIndicator(l?.value, meta.unit)}
                </p>
                <Spark
                  values={lastYears(ctx.hist[key])}
                  better={meta.better}
                  width={span ? 160 : 92}
                  height={span ? 48 : 32}
                />
              </div>
              <p
                className={cx(
                  'mt-4 text-sm leading-relaxed',
                  dark ? 'text-white/55' : 'text-site-ink-faint',
                )}
              >
                {meta.blurb}
              </p>
            </Tile>
          );
        })}
      </div>
      <Source className="mt-5">
        Source: {SOURCE_WB}. Trend lines show up to 15 years; ranks are among countries reporting
        each indicator.
      </Source>
    </Section>
  );
}

// ── 03 verdict ───────────────────────────────────────────────────────────────

export function VerdictSection({ ctx }: { ctx: ProfileCtx }) {
  const s = ctx.score;
  const { strengths, risks } = strengthsAndRisks(ctx.notes, 4);
  return (
    <Section
      id="verdict"
      eyebrow="Investment verdict"
      title="Investment verdict"
      lead="A transparent score from public data: each pillar compares this country with every other, so 50 is the world middle."
    >
      <div
        data-reveal
        className="bg-forest relative isolate overflow-hidden rounded-tray p-6 shadow-stage sm:p-10 lg:p-12"
      >
        <div aria-hidden className="bg-schematic pointer-events-none absolute inset-0 -z-10" />
        <div
          aria-hidden
          className="pointer-events-none absolute -right-16 top-10 -z-10 h-72 w-72 rotate-[-8deg] rounded-full border-[1.5px] border-white/20"
        />
        <div className="relative grid gap-10 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)]">
          <div>
            <p className="text-sm text-white/65">KUBER investment score</p>
            <div className="mt-2 flex items-end gap-3">
              <span className="tabular animate-value font-serif text-[7rem] leading-[0.85] tracking-[-0.04em]">
                {s?.score != null ? Math.round(s.score) : '—'}
              </span>
              <span className="mb-2 text-lg text-white/55">/ 100</span>
            </div>
            <p className="mt-4 font-serif text-2xl">{band(s?.score ?? null)}</p>
            <p className="mt-1 text-sm text-white/60">
              {s?.rank
                ? `${ordinal(s.rank)} of ${ctx.scored} countries scored`
                : 'Too little data to rank'}
              {s?.limitedData && ' · limited data'}
            </p>
            <ul className="mt-8 space-y-4">
              {(s?.pillars ?? []).map((p) => (
                <li key={p.key}>
                  <div className="mb-1.5 flex justify-between text-sm">
                    <span className="text-white/85">{p.label}</span>
                    <span className="tabular text-white/60">
                      {p.score != null ? Math.round(p.score) : 'No data'}
                    </span>
                  </div>
                  <ScoreBar value={p.score} dark />
                </li>
              ))}
            </ul>
            <Link href="/invest" className={cx(BTN_WHITE, 'group mt-9')}>
              Rank every country with your own weights
              <Arrow />
            </Link>
          </div>
          <div className="grid gap-4">
            <InsightCard
              title="Strengths"
              items={strengths}
              tone="leaf"
              empty="No standout strengths in the data we have."
            />
            <InsightCard
              title="Risks"
              items={risks}
              tone="coral"
              empty="No standout risks in the data we have."
            />
          </div>
        </div>
        <div className="relative mt-8 border-t border-white/10 pt-5">
          <NotAdvice dark />
          <p className="mt-1 text-xs text-white/45">
            Pillars: growth (GDP and population growth, FDI), stability (inflation near 2.5%, debt,
            current account), governance (World Bank WGI), market depth (market size, listings, FDI)
            and openness (trade). Each input is a percentile among countries. Source:{' '}
            {ctx.listSource}.
          </p>
        </div>
      </div>
    </Section>
  );
}

function InsightCard({
  title,
  items,
  tone,
  empty,
}: {
  title: string;
  items: Insight[];
  tone: 'leaf' | 'coral';
  empty: string;
}) {
  return (
    <div className="rounded-[26px] bg-white/[0.93] p-6 text-site-ink shadow-panel sm:p-7">
      <h3 className="flex items-center gap-2.5 text-[1.375rem]">
        <span
          aria-hidden
          className={cx(
            'h-2 w-2 rounded-full',
            tone === 'leaf'
              ? 'bg-site-go shadow-[0_0_0_3px_rgba(52,199,89,0.2)]'
              : 'bg-site-coral shadow-[0_0_0_3px_rgba(224,54,43,0.15)]',
          )}
        />
        {title}
      </h3>
      {items.length ? (
        <ul className="mt-4 divide-y divide-site-hairline">
          {items.map((i) => (
            <li
              key={i.key + i.text}
              className="py-3 text-[0.9375rem] leading-[1.6] text-site-ink-muted first:pt-0 last:pb-0"
            >
              {i.text}
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-4 text-sm text-site-ink-faint">{empty}</p>
      )}
    </div>
  );
}

// ── 04 living ────────────────────────────────────────────────────────────────

function livingContext(ctx: ProfileCtx, key: string, v: number): string {
  const p = pctAmong(ctx, key, v);
  const med = median(ctx, key);
  switch (key) {
    case 'gdp_per_capita_ppp':
      return `About $${Math.round(v).toLocaleString('en-US')} of output per person a year at local prices${p != null ? `, more than ${p}% of countries` : ''}.`;
    case 'unemployment':
      return `Roughly ${Math.round(v)} in every 100 people who want a job are looking for one${med != null ? ` (world median ${med.toFixed(1)}%)` : ''}.`;
    case 'life_expectancy':
      return med != null
        ? `A newborn can expect to live ${v.toFixed(0)} years, ${Math.abs(v - med).toFixed(1)} years ${v >= med ? 'more' : 'less'} than the world median.`
        : `A newborn can expect to live ${v.toFixed(0)} years.`;
    case 'rule_of_law':
      return p != null
        ? `Stronger than in ${p}% of countries. Covers courts, police, contracts and property rights.`
        : 'Covers courts, police, contracts and property rights.';
    case 'internet':
      return `About ${Math.round(v / 10)} in 10 people are online.`;
    case 'electricity':
      return v >= 99.5
        ? 'Practically every home has power.'
        : `${Math.round(100 - v)}% of people still live without electricity at home.`;
    case 'urban_pop':
      return `${Math.round(v)}% of people live in towns and cities.`;
    case 'migration_rate':
      return v >= 0
        ? `About ${v.toFixed(1)} more people arrive than leave for every 1,000 residents each year.`
        : `About ${Math.abs(v).toFixed(1)} more people leave than arrive for every 1,000 residents each year.`;
    default:
      return indicator(key).blurb;
  }
}

const LIVING = [
  'gdp_per_capita_ppp',
  'unemployment',
  'life_expectancy',
  'rule_of_law',
  'internet',
  'electricity',
  'urban_pop',
  'migration_rate',
];

export function LivingSection({ ctx }: { ctx: ProfileCtx }) {
  const { strengths, risks } = strengthsAndRisks(ctx.moveNotes, 3);
  return (
    <Section
      id="living"
      eyebrow="Live and work"
      title={`Living and working in ${ctx.detail.name}`}
      lead="Incomes, jobs, safety and everyday infrastructure, in plain language for anyone thinking about moving."
      action={
        <Link href="/move" className={cx(BTN_WHITE, 'group')}>
          Compare places to live
          <Arrow />
        </Link>
      }
    >
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {LIVING.map((key, idx) => {
          const isRate = key === 'migration_rate';
          const v = isRate ? valueOf(ctx.rec, key) : latestOf(ctx, key)?.value;
          const year = isRate ? ctx.rec.years?.net_migration : latestOf(ctx, key)?.year;
          const meta = isRate
            ? { label: 'Net migration', unit: 'count' as const, better: 'neutral' as const }
            : indicator(key);
          return (
            <FeatureCard key={key} i={idx} className="p-5">
              <div className="flex items-baseline justify-between gap-2">
                <p className="text-sm text-site-ink-muted">{meta.label}</p>
                <p className="text-xs text-site-ink-faint">{year ?? ''}</p>
              </div>
              <p className="tabular mt-2 font-serif text-[1.875rem] leading-tight text-site-ink">
                {v == null
                  ? '—'
                  : isRate
                    ? `${v >= 0 ? '+' : '−'}${Math.abs(v).toFixed(1)}‰`
                    : formatIndicator(v, meta.unit)}
              </p>
              <p className="mt-2 text-sm leading-[1.6] text-site-ink-muted">
                {v == null ? 'Not reported recently.' : livingContext(ctx, key, v)}
              </p>
            </FeatureCard>
          );
        })}
      </div>
      {(strengths.length > 0 || risks.length > 0) && (
        <div className="mt-6 grid gap-4 md:grid-cols-2">
          <div data-reveal className="rounded-tile bg-site-leaf-soft p-6 sm:p-7">
            <h3 className="text-lg text-site-ink">Good for newcomers</h3>
            <ul className="mt-3 space-y-2 text-[0.9375rem] leading-[1.6] text-site-ink-muted">
              {strengths.length ? (
                strengths.map((s) => <li key={s.key}>{s.text}</li>)
              ) : (
                <li>Nothing stands out in the data.</li>
              )}
            </ul>
          </div>
          <div
            data-reveal
            style={{ ['--i' as string]: 1 }}
            className="rounded-tile bg-site-rose-soft p-6 sm:p-7"
          >
            <h3 className="text-lg text-site-ink">Worth knowing</h3>
            <ul className="mt-3 space-y-2 text-[0.9375rem] leading-[1.6] text-site-ink-muted">
              {risks.length ? (
                risks.map((s) => <li key={s.key}>{s.text}</li>)
              ) : (
                <li>No major red flags in the data.</li>
              )}
            </ul>
          </div>
        </div>
      )}
      <Source className="mt-5">
        Source: {SOURCE_WB}. Net migration is shown per 1,000 residents.
      </Source>
    </Section>
  );
}

// ── 05 trade ─────────────────────────────────────────────────────────────────

export function TradeSection({ ctx }: { ctx: ProfileCtx }) {
  const lines = useMemo(() => {
    const mk = (key: string, name: string, color: string) => {
      const h = ctx.hist[key];
      return {
        name,
        color,
        points: h ? h.years.map((y, i) => ({ time: yearTime(y), value: h.values[i]! })) : [],
      };
    };
    return [
      mk('exports', 'Exports', SERIES_COLORS[0]!),
      mk('imports', 'Imports', SERIES_COLORS[1]!),
    ].filter((l) => l.points.length > 1);
  }, [ctx.hist]);
  const fmt = useMemo(() => (v: number) => formatIndicator(v, 'usd'), []);
  const ex = latestOf(ctx, 'exports');
  const im = latestOf(ctx, 'imports');
  const balance = ex && im && ex.year === im.year ? ex.value - im.value : null;
  return (
    <Section
      id="trade"
      eyebrow="Trade"
      title="What it sells and buys"
      lead="Exports and imports of goods and services over time, with how open the economy is to the rest of the world."
    >
      <div className="grid gap-5 lg:grid-cols-[1.7fr_1fr]">
        <div className="rounded-card border border-site-hairline bg-site-surface p-6 shadow-card sm:p-8">
          <div className="mb-4 flex flex-wrap items-center gap-4 text-sm text-site-ink-muted">
            {lines.map((l) => (
              <span key={l.name} className="flex items-center gap-2">
                <span className="h-0.5 w-5 rounded-full" style={{ background: l.color }} />
                {l.name}
              </span>
            ))}
            {balance != null && (
              <span className="ml-auto">
                Balance {ex?.year}:{' '}
                <span
                  className={cx('tabular', balance >= 0 ? 'text-site-leaf' : 'text-site-coral')}
                >
                  {balance >= 0 ? '+' : '−'}
                  {formatIndicator(Math.abs(balance), 'usd')}
                </span>
              </span>
            )}
          </div>
          {lines.length ? (
            <SiteLineChart lines={lines} format={fmt} height={300} />
          ) : (
            <Quiet>No trade history reported.</Quiet>
          )}
        </div>
        <div className="grid gap-4">
          {['trade_gdp', 'current_account', 'hightech_exports'].map((k) => {
            const meta = indicator(k);
            const l = latestOf(ctx, k);
            return (
              <div
                key={k}
                className="flex items-center justify-between gap-4 rounded-panel border border-site-hairline bg-site-paper p-5"
              >
                <div className="min-w-0">
                  <p className="text-[0.9375rem] text-site-ink">{meta.label}</p>
                  <p className="mt-1 text-xs leading-relaxed text-site-ink-faint">{meta.blurb}</p>
                </div>
                <div className="text-right">
                  <p className="tabular font-serif text-2xl text-site-ink">
                    {formatIndicator(l?.value, meta.unit)}
                  </p>
                  <p className="text-xs text-site-ink-faint">{l?.year ?? ''}</p>
                </div>
              </div>
            );
          })}
        </div>
      </div>
      <Source className="mt-5">Source: {SOURCE_WB}. Current US dollars.</Source>
    </Section>
  );
}

// ── 06 markets ───────────────────────────────────────────────────────────────

export function MarketsSection({ ctx }: { ctx: ProfileCtx }) {
  const iso3 = ctx.detail.iso3;
  return (
    <Section
      id="markets"
      eyebrow="Markets"
      title="Markets and investment"
      lead="How large the stock market is, how much foreign capital arrives, and the reserves that protect the currency."
    >
      <div className="grid gap-4 lg:grid-cols-[1fr_1fr_340px]">
        <div className="grid gap-4 sm:grid-cols-2 lg:col-span-2">
          {[
            'market_cap',
            'market_cap_gdp',
            'listed_companies',
            'fdi_inflows',
            'reserves',
            'fdi_gdp',
          ].map((k, idx) => {
            const meta = indicator(k);
            const l = latestOf(ctx, k);
            const rank = rankText(ctx, k, l?.value);
            return (
              <FeatureCard key={k} i={idx} className="p-5">
                <div className="flex items-baseline justify-between gap-2">
                  <p className="text-sm text-site-ink-muted">{meta.label}</p>
                  <p className="text-xs text-site-ink-faint">{l?.year ?? ''}</p>
                </div>
                <div className="mt-2 flex items-end justify-between gap-3">
                  <p className="tabular font-serif text-[1.875rem] leading-tight text-site-ink">
                    {formatIndicator(l?.value, meta.unit)}
                  </p>
                  <Spark
                    values={lastYears(ctx.hist[k])}
                    better={meta.better}
                    width={80}
                    height={28}
                  />
                </div>
                {rank && <p className="mt-2 text-xs text-site-ink-faint">{rank}</p>}
              </FeatureCard>
            );
          })}
        </div>
        <div
          data-reveal
          className="bg-forest relative isolate flex flex-col justify-between overflow-hidden rounded-card p-7 shadow-stage"
        >
          <div aria-hidden className="bg-schematic pointer-events-none absolute inset-0 -z-10" />
          <div>
            <Pill tone="glass" className="!bg-white/10 !text-white !border-white/10" dot>
              KUBER Terminal
            </Pill>
            <h3 className="mt-5 text-[1.75rem] leading-tight">Go deeper in the terminal</h3>
            <p className="mt-3 text-sm leading-[1.7] text-white/65">
              Full indicator tables, cross-country screens and charts for {ctx.detail.name}, with
              keyboard-first speed.
            </p>
            <p className="mt-6 text-sm text-white/65">
              <span className="tabular font-serif text-3xl text-white">
                {ctx.detail.securities_listed.toLocaleString('en-US')}
              </span>{' '}
              securities listed here in our database
            </p>
          </div>
          <Link
            href={`/terminal?cmd=${encodeURIComponent(`ECST country=${iso3}`)}`}
            className={cx(BTN_WHITE, 'group mt-8')}
          >
            Open {iso3} in the Terminal
            <Arrow />
          </Link>
        </div>
      </div>
      <Source className="mt-5">Source: {SOURCE_WB}.</Source>
    </Section>
  );
}

// ── 07 news ──────────────────────────────────────────────────────────────────

const NEWS_TABS = [
  { value: 'business', label: 'Business' },
  { value: 'technology', label: 'Technology' },
  { value: 'politics', label: 'Politics' },
] as const;

export function NewsSection({ ctx }: { ctx: ProfileCtx }) {
  const [cat, setCat] = useState<(typeof NEWS_TABS)[number]['value']>('business');
  return (
    <Section
      id="news"
      eyebrow="News"
      title={`Latest from ${ctx.detail.name}`}
      action={
        <Segmented label="News topic" value={cat} onChange={setCat} options={NEWS_TABS} size="sm" />
      }
    >
      <div className="rounded-card border border-site-hairline bg-site-surface p-4 shadow-card sm:p-6">
        <NewsList
          country={ctx.detail.iso2.toLowerCase()}
          category={cat as NewsCategory}
          limit={6}
        />
      </div>
    </Section>
  );
}

// ── 08 history ───────────────────────────────────────────────────────────────

function csvEscape(s: string) {
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function downloadCsv(filename: string, rows: (string | number)[][]) {
  const text = rows.map((r) => r.map((c) => csvEscape(String(c))).join(',')).join('\n');
  const url = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function HistorySection({ ctx }: { ctx: ProfileCtx }) {
  const series = ctx.detail.series.filter((s) => s.values.some((v) => v != null));
  const cats = CATEGORIES.filter((c) => series.some((s) => s.category === c));
  const [cat, setCat] = useState<string>(cats[0] ?? 'Economy');
  const inCat = series.filter((s) => s.category === cat);
  const [key, setKey] = useState<string | null>(null);
  const sel = inCat.find((s) => s.key === key) ?? inCat[0];
  const lines = useMemo(() => {
    if (!sel) return [];
    const h = ctx.hist[sel.key];
    return h
      ? [
          {
            name: sel.label,
            color: SERIES_COLORS[0]!,
            points: h.years.map((y, i) => ({ time: yearTime(y), value: h.values[i]! })),
          },
        ]
      : [];
  }, [sel, ctx.hist]);
  const unit = sel?.unit ?? 'index';
  const fmt = useMemo(() => (v: number) => formatIndicator(v, unit), [unit]);
  const h = sel ? ctx.hist[sel.key] : undefined;

  const exportOne = () => {
    if (!sel || !h) return;
    downloadCsv(`${ctx.detail.iso3}-${sel.key}.csv`, [
      ['country', 'iso3', 'indicator', 'unit', 'year', 'value'],
      ...h.years.map((y, i) => [
        ctx.detail.name,
        ctx.detail.iso3,
        sel.label,
        sel.unit,
        y,
        h.values[i]!,
      ]),
    ]);
  };
  const exportAll = () => {
    const rows: (string | number)[][] = [
      ['country', 'iso3', 'category', 'indicator', 'key', 'unit', 'year', 'value'],
    ];
    series.forEach((s) =>
      s.years.forEach((y, i) => {
        const v = s.values[i];
        if (v != null)
          rows.push([ctx.detail.name, ctx.detail.iso3, s.category, s.label, s.key, s.unit, y, v]);
      }),
    );
    downloadCsv(`${ctx.detail.iso3}-all-indicators.csv`, rows);
  };

  return (
    <Section
      id="history"
      eyebrow="History"
      title="The full record"
      lead="Every indicator we hold, year by year. Pick one to chart it, or download the data."
      action={
        <button type="button" onClick={exportAll} className={BTN_WHITE}>
          Download all (CSV)
        </button>
      }
    >
      {series.length === 0 ? (
        <Quiet>No history is available for this country.</Quiet>
      ) : (
        <div className="rounded-card border border-site-hairline bg-site-surface p-5 shadow-card sm:p-8">
          <div className="-mx-1 overflow-x-auto px-1 pb-1">
            <Segmented
              label="Category"
              value={cat}
              onChange={(c) => {
                setCat(c);
                setKey(null);
              }}
              options={cats.map((c) => ({ value: c, label: c }))}
              size="sm"
            />
          </div>
          <div className="mt-6 grid gap-6 lg:grid-cols-[260px_1fr]">
            <ul
              className="flex gap-1 overflow-x-auto lg:flex-col"
              role="listbox"
              aria-label="Indicator"
            >
              {inCat.map((s) => {
                const on = s.key === sel?.key;
                return (
                  <li key={s.key}>
                    <button
                      type="button"
                      role="option"
                      aria-selected={on}
                      onClick={() => setKey(s.key)}
                      className={cx(
                        'w-full whitespace-nowrap rounded-xl px-3.5 py-2.5 text-left text-sm transition-colors duration-300 lg:whitespace-normal',
                        on
                          ? 'bg-site-leaf-soft text-site-leaf'
                          : 'text-site-ink-muted hover:bg-site-paper hover:text-site-ink',
                      )}
                    >
                      {s.label}
                    </button>
                  </li>
                );
              })}
            </ul>
            <div className="min-w-0">
              {sel && (
                <div className="mb-3 flex flex-wrap items-baseline justify-between gap-3">
                  <div>
                    <h3 className="text-2xl text-site-ink">{sel.label}</h3>
                    <p className="mt-1 text-sm text-site-ink-faint">
                      {indicator(sel.key).blurb}
                      {h && h.years.length > 0 && ` ${h.years[0]}–${h.years.at(-1)}.`}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={exportOne}
                    className="text-sm text-site-sage-ink underline decoration-site-sage underline-offset-4 hover:decoration-site-sage-ink"
                  >
                    Download this series
                  </button>
                </div>
              )}
              {lines.length && lines[0]!.points.length > 1 ? (
                <SiteLineChart lines={lines} format={fmt} height={320} />
              ) : (
                <Quiet>Not enough observations to chart.</Quiet>
              )}
            </div>
          </div>
        </div>
      )}
      <Source className="mt-5">Source: {SOURCE_WB}. Annual data.</Source>
    </Section>
  );
}

// ── 09 related ───────────────────────────────────────────────────────────────

export function RelatedSection({ ctx }: { ctx: ProfileCtx }) {
  const me = ctx.detail;
  const peers = useMemo(() => {
    const gdp = (c: ApiCountry) => c.latest?.gdp?.value ?? 0;
    const myGdp = ctx.rec.values.gdp ?? 0;
    const others = ctx.countries.filter((c) => c.iso3 !== me.iso3);
    const sameBoth = others.filter(
      (c) => c.region === me.region && c.income_level === me.income_level,
    );
    const sameRegion = others.filter((c) => c.region === me.region && !sameBoth.includes(c));
    const near = (a: ApiCountry, b: ApiCountry) =>
      Math.abs(Math.log((gdp(a) || 1) / (myGdp || 1))) -
      Math.abs(Math.log((gdp(b) || 1) / (myGdp || 1)));
    return [...sameBoth.sort(near), ...sameRegion.sort(near)].slice(0, 6);
  }, [ctx.countries, ctx.rec, me]);
  const compareHref = `/countries/compare?c=${[me.iso3, ...peers.slice(0, 2).map((p) => p.iso3)].join(',')}`;
  const incomeRank = me.income_level ? INCOME_ORDER.indexOf(me.income_level) : -1;
  return (
    <Section
      id="related"
      eyebrow="Related"
      title="Countries like this one"
      lead={`Neighbours in ${regionShort(me.region)}${incomeRank >= 0 ? ` with a similar income level` : ''}, closest in economic size first.`}
      action={
        <Link href={compareHref} className={cx(BTN_DARK, 'group')}>
          Compare {me.name} with others
          <Arrow />
        </Link>
      }
    >
      {peers.length ? (
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {peers.map((p) => (
            <li key={p.iso3}>
              <Link
                href={`/countries/${p.iso3}`}
                className="flex items-center gap-4 rounded-panel border border-white/90 bg-white/[0.84] p-4 shadow-card transition-[translate,box-shadow] duration-500 ease-settle hover:-translate-y-1 hover:shadow-card-hover"
              >
                <Flag iso2={p.iso2} name={p.name} size="md" />
                <div className="min-w-0 flex-1">
                  <p className="truncate font-serif text-lg text-site-ink">{p.name}</p>
                  <p className="truncate text-xs text-site-ink-faint">{p.income_level}</p>
                </div>
                <div className="text-right text-sm">
                  <p className="tabular text-site-ink">
                    {formatIndicator(p.latest?.gdp?.value, 'usd')}
                  </p>
                  <p className="text-xs text-site-ink-faint">GDP</p>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <Quiet>Related countries appear once the country list has loaded.</Quiet>
      )}
    </Section>
  );
}
