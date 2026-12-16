'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import type { ApiCountryDetail } from '@/lib/api/client';
import type { ApiCountryLive, ApiWiki } from '@/lib/api/site';
import { SOURCE_WB, formatIndicator, indicator, regionShort } from './catalog';
import { SiteLineChart } from './chart';
import { HousingSection, LoansSection, OutlookSection, TradePartnersSection } from './pillars';
import {
  enrichRecord,
  errorText,
  histories,
  useCountryDetail,
  useCountryLive,
  useCountryRecords,
  useWiki,
} from './data';
import {
  EconomySection,
  HistorySection,
  LivingSection,
  MarketsSection,
  NewsSection,
  RelatedSection,
  VerdictSection,
  type ProfileCtx,
} from './profile-sections';
import { INVEST_PILLARS, INVEST_PRESETS, insights, makeScorer, scoreCountries } from './score';
import {
  Arrow,
  BTN_DARK,
  Eyebrow,
  Flag,
  HeroFrame,
  Pill,
  SectionHead,
  Skeleton,
  Source,
  Spark,
  WRAP,
  cx,
} from './ui';

const SECTIONS = [
  { id: 'live', label: 'Live' },
  { id: 'economy', label: 'Economy' },
  { id: 'outlook', label: 'Outlook' },
  { id: 'verdict', label: 'Verdict' },
  { id: 'housing', label: 'Housing' },
  { id: 'loans', label: 'Loans' },
  { id: 'living', label: 'Live & work' },
  { id: 'trade', label: 'Trade' },
  { id: 'markets', label: 'Markets' },
  { id: 'news', label: 'News' },
  { id: 'history', label: 'History' },
  { id: 'related', label: 'Related' },
] as const;

const signed = (f: number | null | undefined, d = 2) =>
  f == null || !Number.isFinite(f)
    ? '—'
    : `${f > 0 ? '+' : f < 0 ? '−' : ''}${Math.abs(f * 100).toFixed(d)}%`;
const toneOf = (f: number | null | undefined) =>
  f == null
    ? 'text-site-ink-faint'
    : f > 0
      ? 'text-site-leaf'
      : f < 0
        ? 'text-site-coral'
        : 'text-site-ink-muted';
const fmtNum = (v: number, d = 2) =>
  v.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
const fxDigits = (v: number) => (v >= 100 ? 2 : v >= 1 ? 3 : 4);

export function CountryProfile({ code }: { code: string }) {
  const detailQ = useCountryDetail(code);
  const list = useCountryRecords();
  const detail = detailQ.data?.data;
  const iso3 = detail?.iso3;
  const live = useCountryLive(iso3);
  const wiki = useWiki(iso3);

  const ctx = useMemo<ProfileCtx | null>(() => {
    if (!detail) return null;
    const hist = histories(detail);
    const listRec = list.records.find((r) => r.iso3 === detail.iso3);
    const rec = enrichRecord(listRec, detail);
    // Scores and percentiles are computed only over the list payload so every country is
    // judged on the same indicators.
    const records = list.records.length ? list.records : [rec];
    const scorer = makeScorer(records, INVEST_PILLARS);
    const scores = scoreCountries(records, INVEST_PILLARS, INVEST_PRESETS[0]!.weights);
    const score = scores.find((s) => s.iso3 === detail.iso3) ?? null;
    const scored = scores.filter((s) => s.score != null).length;
    const notes = insights(rec, scorer.rawPercentile, 'invest', hist);
    const moveNotes = insights(rec, scorer.rawPercentile, 'move', hist);
    return {
      detail,
      rec,
      hist,
      records,
      countries: list.countries,
      scorer,
      score,
      scored,
      notes,
      moveNotes,
      listSource: list.meta?.source ?? SOURCE_WB,
    };
  }, [detail, list.records, list.countries, list.meta]);

  if (detailQ.isLoading) return <ProfileSkeleton />;
  if (detailQ.error || !detail || !ctx) {
    const notFound = detailQ.error && /not found/i.test(errorText(detailQ.error));
    return (
      <div className={cx(WRAP, 'py-24')}>
        <Eyebrow className="mb-4">Country profile</Eyebrow>
        <h1 className="text-5xl text-site-ink">
          {notFound ? 'We could not find that country.' : 'This profile is unavailable right now.'}
        </h1>
        <p className="mt-4 max-w-xl leading-[1.7] text-site-ink-muted">
          {notFound
            ? `“${code}” is not a country code we know. Use a three-letter code such as IND or a two-letter code such as IN.`
            : `The KUBER API did not respond (${errorText(detailQ.error)}). Check that it is running, then reload.`}
        </p>
        <Link href="/countries" className={cx(BTN_DARK, 'group mt-8')}>
          Browse all countries
          <Arrow />
        </Link>
      </div>
    );
  }

  return (
    <article>
      <Hero
        detail={detail}
        wiki={wiki.data?.data}
        wikiLoading={wiki.isLoading}
        live={live.data?.data}
        liveLoading={live.isLoading}
      />
      <SectionNav />
      <div className="space-y-28 pb-28 pt-14 sm:space-y-36">
        <LiveSection
          live={live.data?.data}
          loading={live.isLoading}
          failed={!!live.error}
          source={live.data?.meta.source}
          asOf={live.data?.meta.as_of}
          ctx={ctx}
        />
        <EconomySection ctx={ctx} />
        <OutlookSection ctx={ctx} />
        <VerdictSection ctx={ctx} />
        <HousingSection ctx={ctx} />
        <LoansSection ctx={ctx} live={live.data?.data} />
        <LivingSection ctx={ctx} />
        <TradePartnersSection ctx={ctx} />
        <MarketsSection ctx={ctx} />
        <NewsSection ctx={ctx} />
        <HistorySection ctx={ctx} />
        <RelatedSection ctx={ctx} />
      </div>
    </article>
  );
}

// ── hero ─────────────────────────────────────────────────────────────────────

function Hero({
  detail,
  wiki,
  wikiLoading,
  live,
  liveLoading,
}: {
  detail: ApiCountryDetail;
  wiki: ApiWiki | undefined;
  wikiLoading: boolean;
  live: ApiCountryLive | undefined;
  liveLoading: boolean;
}) {
  const extract = wiki?.extract ?? '';
  const cut = extract.length > 640 ? extract.lastIndexOf('.', 620) : -1;
  const lead = cut > 0 ? extract.slice(0, cut + 1) : extract;
  return (
    <HeroFrame>
      <div
        className={cx(
          WRAP,
          'grid gap-12 pb-20 pt-6 sm:pt-10 lg:grid-cols-[minmax(0,1fr)_380px] lg:items-end lg:gap-16',
        )}
      >
        <div>
          <nav aria-label="Breadcrumb" className="animate-rise mb-8 text-sm text-site-sage-ink/75">
            <Link href="/countries" className="link-slide hover:text-site-ink">
              Countries
            </Link>
            <span className="mx-2" aria-hidden>
              /
            </span>
            <span>{regionShort(detail.region)}</span>
          </nav>
          <span className="animate-rise inline-block rounded-[22px] bg-white/75 p-1.5 shadow-float [animation-delay:60ms]">
            <Flag
              iso2={detail.iso2}
              name={detail.name}
              size="xl"
              className="!shadow-none !ring-0"
            />
          </span>
          <h1 className="animate-rise mt-7 text-[3.25rem] text-site-ink [animation-delay:120ms] sm:text-[5.75rem]">
            {detail.name}
          </h1>
          {wiki?.description && (
            <p className="animate-rise mt-3 font-serif text-xl text-site-sage-ink/80 [animation-delay:160ms]">
              {wiki.description.charAt(0).toUpperCase() + wiki.description.slice(1)}
            </p>
          )}
          <div className="animate-rise mt-6 flex flex-wrap gap-2 [animation-delay:200ms]">
            {detail.capital && <Pill tone="glass">Capital {detail.capital}</Pill>}
            {detail.region && (
              <Pill tone="glass" dot>
                {regionShort(detail.region)}
              </Pill>
            )}
            {detail.income_level && <Pill tone="glass">{detail.income_level}</Pill>}
            {live?.currency && (
              <Pill tone="glass">
                {live.currency.name} · {live.currency.code}
              </Pill>
            )}
          </div>
          <div className="animate-rise mt-8 max-w-2xl [animation-delay:260ms]">
            {wikiLoading ? (
              <div className="space-y-2.5" aria-hidden>
                <Skeleton className="h-4 w-full rounded-full" />
                <Skeleton className="h-4 w-11/12 rounded-full" />
                <Skeleton className="h-4 w-4/6 rounded-full" />
              </div>
            ) : lead ? (
              <div className="flex gap-6">
                <div>
                  <p className="text-[1.0625rem] leading-[1.75] text-site-ink-muted">{lead}</p>
                  <a
                    href={wiki!.url}
                    target="_blank"
                    rel="noreferrer"
                    className="link-slide mt-3 inline-block text-sm text-site-sage-ink"
                  >
                    Read more on Wikipedia (CC BY-SA)
                  </a>
                </div>
                {wiki?.thumbnail && (
                  <img
                    src={wiki.thumbnail}
                    alt=""
                    loading="lazy"
                    className="hidden h-28 w-28 shrink-0 rounded-panel object-cover shadow-card sm:block"
                  />
                )}
              </div>
            ) : (
              <p className="text-[1.0625rem] leading-[1.75] text-site-ink-muted">
                {detail.name} is{' '}
                {detail.income_level
                  ? `a ${detail.income_level.toLowerCase()} economy`
                  : 'an economy'}
                {detail.region ? ` in ${detail.region}` : ''}. Below are the latest official
                figures, its live market where one is listed, and how it compares with the rest of
                the world.
              </p>
            )}
          </div>
        </div>
        <LiveCard live={live} loading={liveLoading} name={detail.name} />
      </div>
    </HeroFrame>
  );
}

function LiveCard({
  live,
  loading,
  name,
}: {
  live: ApiCountryLive | undefined;
  loading: boolean;
  name: string;
}) {
  const m = live?.market;
  const c = live?.currency;
  return (
    <aside
      aria-label="Live now"
      className="animate-rise rounded-[26px] bg-white/[0.93] p-6 shadow-panel [animation-delay:320ms] sm:p-7"
    >
      <div className="flex items-center justify-between gap-3">
        <span className="pill-live !py-1 !text-[12.5px]">
          <i
            className={cx(m ? 'dot-live' : 'h-[7px] w-[7px] rounded-full bg-site-ink-faint')}
            aria-hidden
          />
          Live now
        </span>
        {m && <span className="text-xs text-site-ink-faint">as of {m.as_of.slice(0, 10)}</span>}
      </div>
      {loading ? (
        <div className="mt-6 space-y-3" aria-hidden>
          <Skeleton className="h-10 w-2/3" />
          <Skeleton className="h-16 w-full" />
          <Skeleton className="h-10 w-full" />
        </div>
      ) : m ? (
        <div className="mt-5">
          <p className="text-sm text-site-ink-muted">
            Stock market, via <span className="text-site-ink">{m.ticker}</span>
          </p>
          <div className="mt-1 flex items-baseline gap-3">
            <span className="tabular animate-value font-serif text-[2.75rem] leading-none text-site-ink">
              ${fmtNum(m.last)}
            </span>
            <span className={cx('tabular text-base', toneOf(m.change_pct))}>
              {signed(m.change_pct)}
            </span>
          </div>
          <div className="mt-4">
            <Spark values={m.closes} better="higher" width={300} height={56} className="w-full" />
          </div>
          <dl className="mt-4 grid grid-cols-3 gap-3 text-sm">
            {(
              [
                ['1 month', m.return_1m],
                ['This year', m.return_ytd],
                ['1 year', m.return_1y],
              ] as const
            ).map(([l, v]) => (
              <div key={l}>
                <dt className="text-xs text-site-ink-faint">{l}</dt>
                <dd className={cx('tabular mt-0.5', toneOf(v))}>{signed(v, 1)}</dd>
              </div>
            ))}
          </dl>
        </div>
      ) : (
        <p className="mt-5 text-sm leading-relaxed text-site-ink-muted">
          No listed country fund tracks {name}&rsquo;s stock market yet, so there is no live price
          here. The official data below is still current.
        </p>
      )}
      {c && (c.per_usd != null || c.per_inr != null) && (
        <dl className="mt-5 grid grid-cols-2 gap-3 border-t border-site-hairline pt-4 text-sm">
          {c.per_usd != null && (
            <div>
              <dt className="text-xs text-site-ink-faint">{c.code} per US dollar</dt>
              <dd className="tabular animate-value mt-0.5 font-serif text-xl text-site-ink">
                {fmtNum(c.per_usd, fxDigits(c.per_usd))}
              </dd>
            </div>
          )}
          {c.per_inr != null && c.code !== 'INR' && (
            <div>
              <dt className="text-xs text-site-ink-faint">{c.code} per Indian rupee</dt>
              <dd className="tabular animate-value mt-0.5 font-serif text-xl text-site-ink">
                {fmtNum(c.per_inr, fxDigits(c.per_inr))}
              </dd>
            </div>
          )}
        </dl>
      )}
    </aside>
  );
}

// ── sticky section nav ───────────────────────────────────────────────────────

function SectionNav() {
  const [active, setActive] = useState<string>('live');
  useEffect(() => {
    const els = SECTIONS.map((s) => document.getElementById(s.id)).filter(Boolean) as HTMLElement[];
    const io = new IntersectionObserver(
      (entries) => {
        const vis = entries
          .filter((e) => e.isIntersecting)
          .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
        if (vis[0]) setActive(vis[0].target.id);
      },
      { rootMargin: '-30% 0px -60% 0px' },
    );
    els.forEach((e) => io.observe(e));
    return () => io.disconnect();
  }, []);
  return (
    <div className="sticky top-[92px] z-30 mt-6 sm:top-[100px]">
      <div className={WRAP}>
        <nav
          aria-label="Sections"
          className="glass mx-auto flex w-fit max-w-full gap-0.5 overflow-x-auto rounded-[14px] p-[5px] [scrollbar-width:none]"
        >
          {SECTIONS.map((s) => (
            <a
              key={s.id}
              href={`#${s.id}`}
              aria-current={active === s.id ? 'true' : undefined}
              className={cx(
                'whitespace-nowrap rounded-[10px] px-3.5 py-2 text-[0.8125rem] font-medium transition-colors duration-300 ease-out-expo',
                active === s.id
                  ? 'bg-site-ink text-white shadow-btn'
                  : 'text-site-ink-muted hover:bg-white/70 hover:text-site-ink',
              )}
            >
              {s.label}
            </a>
          ))}
        </nav>
      </div>
    </div>
  );
}

// ── live section: bento tray ─────────────────────────────────────────────────

/** Annual fallbacks for the tray when FRED has no monthly series. */
const MACRO_FALLBACK: Record<string, string> = {
  cpi_yoy: 'inflation',
  unemployment: 'unemployment',
  policy_rate: 'lending_rate',
  yield_10y: 'real_interest',
};

function LiveSection({
  live,
  loading,
  failed,
  source,
  asOf,
  ctx,
}: {
  live: ApiCountryLive | undefined;
  loading: boolean;
  failed: boolean;
  source?: string;
  asOf?: string | null;
  ctx: ProfileCtx;
}) {
  const name = ctx.detail.name;
  const m = live?.market;
  const lines = useMemo(
    () =>
      m && m.dates.length > 1
        ? [
            {
              name: m.ticker,
              color: '#4fd672',
              points: m.dates.map((d, i) => ({ time: d.slice(0, 10), value: m.closes[i]! })),
            },
          ]
        : [],
    [m],
  );
  const fmt = useMemo(() => (v: number) => `$${fmtNum(v)}`, []);

  // Four tiles: monthly FRED where available, else the latest annual World Bank figure.
  const tiles = (['cpi_yoy', 'policy_rate', 'yield_10y', 'unemployment'] as const).map((k) => {
    const p = live?.macro.find((x) => x.key === k);
    if (p)
      return {
        key: k,
        label: p.label,
        value: `${p.value.toFixed(2)}%`,
        when: p.date.slice(0, 7),
        spark: p.values.slice(-36),
        better: (k === 'cpi_yoy' || k === 'unemployment' ? 'lower' : 'neutral') as
          'lower' | 'neutral',
        delta: p.previous != null ? p.value - p.previous : null,
        src: 'FRED monthly',
      };
    const wk = MACRO_FALLBACK[k]!;
    const h = ctx.hist[wk];
    if (!h || !h.values.length) return null;
    const meta = indicator(wk);
    return {
      key: k,
      label: meta.label,
      value: formatIndicator(h.values.at(-1)!, meta.unit),
      when: String(h.years.at(-1)),
      spark: h.values.slice(-15),
      better: meta.better,
      delta: null as number | null,
      src: 'World Bank annual',
    };
  });
  const shown = tiles.filter(Boolean).slice(0, 3) as NonNullable<(typeof tiles)[number]>[];
  const tones = ['white', 'ink', 'sage'] as const;

  return (
    <section id="live" aria-labelledby="live-h" className={cx(WRAP, 'scroll-mt-40')}>
      <SectionHead
        id="live-h"
        pill="Live now"
        live={!!m}
        title="What the market and the latest data say today"
        lead={`The stock market through its country fund, plus the most recent monthly or annual readings for ${name}.`}
      />
      {loading ? (
        <div
          className="grid gap-3 rounded-tray bg-site-cloud p-3 shadow-stage lg:grid-cols-[1.25fr_1fr]"
          aria-hidden
        >
          <Skeleton className="h-[420px] rounded-[26px]" />
          <div className="grid grid-cols-2 gap-3">
            {[0, 1, 2, 3].map((i) => (
              <Skeleton key={i} className="h-full min-h-[200px] rounded-tile" />
            ))}
          </div>
        </div>
      ) : (
        <div
          data-reveal
          className="grid gap-3 rounded-tray bg-site-cloud p-3 shadow-stage lg:grid-cols-[1.25fr_1fr]"
        >
          <div className="bg-forest relative isolate flex min-h-[420px] flex-col overflow-hidden rounded-[26px] p-6 sm:p-8">
            <div aria-hidden className="bg-schematic pointer-events-none absolute inset-0 -z-10" />
            {m ? (
              <>
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div>
                    <p className="eyebrow text-white/60">
                      {m.ticker} · {m.tracks}
                    </p>
                    <p className="tabular animate-value mt-3 font-serif text-[3.25rem] leading-none">
                      ${fmtNum(m.last)}
                    </p>
                  </div>
                  <span className="relative mt-1 flex h-3 w-3" aria-hidden>
                    <span className="dot-live !h-3 !w-3" />
                  </span>
                </div>
                <div className="mt-5 flex gap-7 text-sm">
                  {(
                    [
                      ['Today', m.change_pct],
                      ['This year', m.return_ytd],
                      ['1 year', m.return_1y],
                    ] as const
                  ).map(([l, v]) => (
                    <div key={l}>
                      <p className="text-xs text-white/55">{l}</p>
                      <p
                        className={cx(
                          'tabular mt-0.5 text-lg',
                          v == null
                            ? 'text-white/50'
                            : v >= 0
                              ? 'text-[#8ff0a8]'
                              : 'text-[#ffb4ad]',
                        )}
                      >
                        {signed(v, 1)}
                      </p>
                    </div>
                  ))}
                </div>
                <div className="mt-auto pt-6">
                  {lines.length ? (
                    <SiteLineChart
                      lines={lines}
                      format={fmt}
                      height={220}
                      interactive={false}
                      dark
                    />
                  ) : null}
                </div>
                <p className="mt-3 text-xs text-white/45">
                  US-listed country fund used as a proxy for the market, in US dollars.
                  {source ? ` Source: ${source}.` : ''}
                </p>
              </>
            ) : (
              <div className="my-auto max-w-sm">
                <p className="eyebrow text-white/55">Stock market</p>
                <p className="mt-4 font-serif text-[2rem] leading-tight">
                  {failed ? 'Live prices are offline right now.' : 'No country fund is listed yet.'}
                </p>
                <p className="mt-3 text-sm leading-relaxed text-white/65">
                  {failed
                    ? `The live service did not respond. Annual World Bank data for ${name} below is unaffected.`
                    : `No US-listed fund tracks ${name}’s stock market, so there is no daily price. The official figures still tell the story.`}
                </p>
              </div>
            )}
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            {shown.map((t, i) => {
              const tone = tones[i % 3]!;
              const dark = tone === 'ink';
              return (
                <div
                  key={t.key}
                  className={cx(
                    'flex min-h-[200px] flex-col rounded-tile p-5',
                    tone === 'white' && 'bg-site-surface',
                    dark && 'bg-site-ink text-white',
                    tone === 'sage' && 'bg-site-sage text-site-sage-ink',
                    i === 2 && shown.length === 3 && 'sm:col-span-2',
                  )}
                >
                  <p
                    className={cx('eyebrow !text-[0.66rem]', dark ? 'text-white/55' : 'opacity-60')}
                  >
                    {t.src}
                  </p>
                  <p className={cx('mt-2 text-[0.9375rem]', dark ? 'text-white/80' : '')}>
                    {t.label}
                  </p>
                  <div className="mt-auto flex items-end justify-between gap-3 pt-4">
                    <div>
                      <p className="tabular animate-value font-serif text-[2.25rem] leading-none">
                        {t.value}
                      </p>
                      <p className={cx('mt-1.5 text-xs', dark ? 'text-white/50' : 'opacity-60')}>
                        {t.when}
                        {t.delta != null &&
                          ` · ${t.delta >= 0 ? '+' : '−'}${Math.abs(t.delta).toFixed(2)} pts`}
                      </p>
                    </div>
                    <Spark values={t.spark} better={t.better} width={84} height={30} />
                  </div>
                </div>
              );
            })}
            <CurrencyTile live={live} span={shown.length !== 3} />
          </div>
        </div>
      )}
      <Source className="mt-4 text-center">
        Monthly data: FRED, Federal Reserve Bank of St. Louis. Annual data: World Bank.
        {asOf ? ` Updated ${asOf.slice(0, 16).replace('T', ' ')} UTC.` : ''}
      </Source>
    </section>
  );
}

function CurrencyTile({ live, span }: { live: ApiCountryLive | undefined; span: boolean }) {
  const c = live?.currency;
  return (
    <div
      className={cx(
        'flex min-h-[200px] flex-col rounded-tile bg-site-surface p-5',
        span && 'sm:col-span-2',
      )}
    >
      <p className="eyebrow !text-[0.66rem] opacity-60">Currency</p>
      <p className="mt-2 text-[0.9375rem]">{c ? `${c.name} (${c.code})` : 'Exchange rate'}</p>
      {c && (c.per_usd != null || c.per_inr != null) ? (
        <div className="mt-auto grid grid-cols-2 gap-3 pt-4">
          {c.per_usd != null && (
            <div>
              <p className="tabular animate-value font-serif text-[1.75rem] leading-none">
                {fmtNum(c.per_usd, fxDigits(c.per_usd))}
              </p>
              <p className="mt-1.5 text-xs text-site-ink-faint">per US dollar</p>
            </div>
          )}
          {c.per_inr != null && c.code !== 'INR' && (
            <div>
              <p className="tabular animate-value font-serif text-[1.75rem] leading-none">
                {fmtNum(c.per_inr, fxDigits(c.per_inr))}
              </p>
              <p className="mt-1.5 text-xs text-site-ink-faint">per Indian rupee</p>
            </div>
          )}
        </div>
      ) : (
        <p className="mt-auto pt-4 text-sm text-site-ink-faint">
          Live exchange rates are not available yet.
        </p>
      )}
      {c?.as_of && <p className="mt-2 text-xs text-site-ink-faint">as of {c.as_of.slice(0, 10)}</p>}
    </div>
  );
}

function ProfileSkeleton() {
  return (
    <div>
      <p role="status" className="sr-only">
        Loading country profile
      </p>
      <HeroFrame>
        <div
          className={cx(WRAP, 'grid gap-12 pb-20 pt-10 lg:grid-cols-[1fr_380px] lg:items-end')}
          aria-hidden
        >
          <div>
            <Skeleton className="h-4 w-40 rounded-full" />
            <Skeleton className="mt-8 h-[4.5rem] w-[6.75rem] rounded-[16px]" />
            <Skeleton className="mt-8 h-20 w-2/3" />
            <Skeleton className="mt-6 h-8 w-1/2 rounded-full" />
            <Skeleton className="mt-8 h-24 w-full" />
          </div>
          <Skeleton className="h-[380px] rounded-[26px]" />
        </div>
      </HeroFrame>
      <div className={cx(WRAP, 'grid gap-4 py-16 sm:grid-cols-2 lg:grid-cols-4')} aria-hidden>
        {Array.from({ length: 6 }, (_, i) => (
          <Skeleton
            key={i}
            className={cx('h-[230px] rounded-tile', (i === 0 || i === 5) && 'sm:col-span-2')}
          />
        ))}
      </div>
    </div>
  );
}
