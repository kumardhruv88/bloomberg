'use client';

import Link from 'next/link';
import { useId, useMemo, useState } from 'react';
import { Flag, Segmented, Skeleton, SourceNote, Unavailable } from '@/features/site/ui';
import type { ApiCountryLive, ApiOutlookSeries, ApiTradeFlow } from '@/lib/api/site';
import { formatIndicator, indicator } from './catalog';
import { SERIES_COLORS, SiteLineChart } from './chart';
import {
  isNotFound,
  useCountryHousing,
  useCountryOutlook,
  useCountryTrade,
  useUsMortgage,
} from './data';
import {
  emi,
  hhiWords,
  rebase,
  restShare,
  shiftWords,
  summariseOutlook,
  tail,
} from './pillars-math';
import { latestOf, type ProfileCtx, Section } from './profile-sections';
import { cx, Quiet } from './ui';

const pct = (v: number | null | undefined, d = 1) =>
  v == null || !Number.isFinite(v) ? '—' : `${v.toFixed(d)}%`;
const signedPct = (v: number | null | undefined, d = 1) =>
  v == null || !Number.isFinite(v)
    ? '—'
    : `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v).toFixed(d)}%`;
const share = (f: number | null | undefined) =>
  f == null ? '—' : `${(f * 100).toFixed(f < 0.1 ? 1 : 0)}%`;
const toneClass = (t: 'good' | 'bad' | 'neutral') =>
  t === 'good' ? 'text-site-leaf' : t === 'bad' ? 'text-site-coral' : 'text-site-ink-muted';
const signTone = (v: number | null | undefined) =>
  v == null
    ? 'text-site-ink-faint'
    : v > 0
      ? 'text-site-leaf'
      : v < 0
        ? 'text-site-coral'
        : 'text-site-ink-muted';

const CARD = 'rounded-card border border-site-hairline bg-white shadow-soft-md';

// ── outlook (IMF WEO) ─────────────────────────────────────────────────────────

const OUTLOOK_KEYS = [
  { key: 'imf_gdp_growth', label: 'Growth' },
  { key: 'imf_inflation', label: 'Inflation' },
  { key: 'imf_unemployment', label: 'Jobless' },
  { key: 'imf_govt_debt', label: 'Debt' },
  { key: 'imf_fiscal_balance', label: 'Budget' },
  { key: 'imf_current_account', label: 'Current acct' },
] as const;

/** Tolerance for "about the same", per metric, in its unit. */
const SHIFT_TOL: Record<string, number> = { imf_govt_debt: 3 };

export function OutlookSection({ ctx }: { ctx: ProfileCtx }) {
  const q = useCountryOutlook(ctx.detail.iso3);
  const data = q.data?.data;
  const series = useMemo(() => {
    const m = new Map<string, ApiOutlookSeries>();
    for (const s of data?.series ?? []) m.set(s.key, s);
    return m;
  }, [data]);
  const available = OUTLOOK_KEYS.filter((k) => series.get(k.key)?.values.length);
  const [sel, setSel] = useState<string>('imf_gdp_growth');
  const current = series.get(sel) ?? series.get(available[0]?.key ?? '');
  const name = ctx.detail.name;

  return (
    <Section
      id="outlook"
      eyebrow="Outlook"
      title="Where the IMF sees it heading"
      lead={`The IMF's World Economic Outlook: actual figures, then its projections for ${name} over the next few years. Projections are estimates and get revised twice a year.`}
    >
      {q.isLoading ? (
        <Skeleton className="h-[380px] rounded-card" />
      ) : q.isError && !isNotFound(q.error) ? (
        <Unavailable what="The IMF outlook" onRetry={() => void q.refetch()} />
      ) : !available.length || !current ? (
        <Quiet>The IMF does not publish an outlook for {name}.</Quiet>
      ) : (
        <>
          <div className="grid grid-cols-[minmax(0,1fr)] gap-5 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
            <div className={cx(CARD, 'p-5 sm:p-7')}>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <Segmented
                  label="Measure"
                  size="sm"
                  value={current.key}
                  onChange={setSel}
                  options={OUTLOOK_KEYS.map((k) => ({
                    key: k.key,
                    label: k.label,
                    disabled: !series.get(k.key)?.values.length,
                  }))}
                />
                <p className="flex items-center gap-4 text-[12.5px] text-site-ink-muted">
                  <span className="flex items-center gap-1.5">
                    <span className="size-2.5 rounded-[3px] bg-site-leaf" aria-hidden /> Actual
                  </span>
                  <span className="flex items-center gap-1.5">
                    <span
                      className="size-2.5 rounded-[3px] border border-site-leaf/60 bg-[repeating-linear-gradient(135deg,rgba(22,136,74,.45)_0_2px,transparent_2px_4px)]"
                      aria-hidden
                    />{' '}
                    IMF projection
                  </span>
                </p>
              </div>
              <p className="mt-5 text-[15px] text-site-ink">{current.label}</p>
              <OutlookBars series={current} />
            </div>
            <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-1">
              {available.map((k) => {
                const s = series.get(k.key)!;
                const o = summariseOutlook(s);
                const w = shiftWords(
                  o.shift,
                  s.better as 'higher' | 'lower' | 'neutral',
                  SHIFT_TOL[k.key],
                );
                const on = k.key === current.key;
                return (
                  <li key={k.key}>
                    <button
                      type="button"
                      onClick={() => setSel(k.key)}
                      aria-pressed={on}
                      className={cx(
                        'flex w-full items-center justify-between gap-4 rounded-panel px-4 py-3 text-left ring-1 transition-[background-color,box-shadow] focus-visible:ring-2 focus-visible:ring-site-tide focus-visible:outline-none',
                        on
                          ? 'bg-site-tint ring-site-hairline-strong'
                          : 'bg-white ring-site-hairline hover:bg-site-tint/50',
                      )}
                    >
                      <span className="min-w-0">
                        <span className="block truncate text-[14px] text-site-ink">
                          {s.label.replace(' (IMF)', '').replace(', IMF)', ')')}
                        </span>
                        <span className={cx('block text-[12.5px]', toneClass(w.tone))}>
                          {w.text}
                        </span>
                      </span>
                      <span className="shrink-0 text-right">
                        <span className="tabular block font-serif text-[22px] leading-none text-site-ink">
                          {o.forecastAvg == null ? '—' : formatIndicator(o.forecastAvg, s.unit)}
                        </span>
                        <span className="block text-[11.5px] text-site-ink-faint">
                          avg {data?.forecast_from}–{o.lastForecast?.year ?? ''}
                        </span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
          <SourceNote
            className="mt-5"
            source={`IMF World Economic Outlook${data?.vintage ? `, ${data.vintage}` : ''}`}
            href="https://www.imf.org/external/datamapper"
            note={
              data?.forecast_from
                ? `Years from ${data.forecast_from} on are IMF projections. Averages compare the projection years with the last five actual years`
                : undefined
            }
            advice
          />
        </>
      )}
    </Section>
  );
}

/** Bars per year: actual years solid, projections hatched, split by a marked line. */
function OutlookBars({ series }: { series: ApiOutlookSeries }) {
  const pid = useId().replace(/:/g, '');
  const pts = useMemo(() => {
    const all = series.years.map((year, i) => ({
      year,
      value: series.values[i]!,
      forecast: !!series.is_forecast[i],
    }));
    const firstF = all.findIndex((p) => p.forecast);
    const start = Math.max(0, (firstF < 0 ? all.length : firstF) - 12);
    return all.slice(start);
  }, [series]);
  if (!pts.length) return null;
  const W = 640;
  const H = 260;
  const padT = 22;
  const padB = 28;
  const vals = pts.map((p) => p.value);
  const hi = Math.max(0, ...vals);
  const lo = Math.min(0, ...vals);
  const span = hi - lo || 1;
  const y = (v: number) => padT + ((hi - v) / span) * (H - padT - padB);
  const slot = W / pts.length;
  const bw = Math.min(30, slot * 0.62);
  const split = pts.findIndex((p) => p.forecast);
  const fmt = (v: number) => formatIndicator(v, series.unit);
  return (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      className="mt-3 h-auto w-full"
      role="img"
      aria-label={`${series.label} by year, ${pts[0]!.year} to ${pts.at(-1)!.year}; projections from ${split >= 0 ? pts[split]!.year : 'none'}`}
    >
      <defs>
        <pattern
          id={`h${pid}`}
          width="6"
          height="6"
          patternUnits="userSpaceOnUse"
          patternTransform="rotate(45)"
        >
          <rect width="6" height="6" fill="rgba(22,136,74,0.14)" />
          <line x1="0" y1="0" x2="0" y2="6" stroke="rgba(22,136,74,0.55)" strokeWidth="2.4" />
        </pattern>
        <pattern
          id={`n${pid}`}
          width="6"
          height="6"
          patternUnits="userSpaceOnUse"
          patternTransform="rotate(45)"
        >
          <rect width="6" height="6" fill="rgba(208,84,74,0.12)" />
          <line x1="0" y1="0" x2="0" y2="6" stroke="rgba(208,84,74,0.55)" strokeWidth="2.4" />
        </pattern>
      </defs>
      {split > 0 && (
        <g>
          <rect
            x={split * slot}
            y={0}
            width={W - split * slot}
            height={H - padB + 4}
            fill="rgba(44,106,140,0.05)"
            rx="10"
          />
          <text x={split * slot + 8} y={13} className="fill-site-ink-faint" fontSize="11">
            IMF projection
          </text>
        </g>
      )}
      <line x1={0} x2={W} y1={y(0)} y2={y(0)} stroke="rgba(14,17,16,0.18)" />
      {pts.map((p, i) => {
        const x = i * slot + (slot - bw) / 2;
        const top = Math.min(y(p.value), y(0));
        const h = Math.max(1.5, Math.abs(y(p.value) - y(0)));
        const neg = p.value < 0;
        const fill = p.forecast ? `url(#${neg ? 'n' : 'h'}${pid})` : neg ? '#d0544a' : '#16884a';
        const showLabel = pts.length <= 14 || i % 2 === (pts.length - 1) % 2;
        return (
          <g key={p.year}>
            <title>{`${p.year}${p.forecast ? ' (projection)' : ''}: ${fmt(p.value)}`}</title>
            <rect
              x={x}
              y={top}
              width={bw}
              height={h}
              rx={4}
              fill={fill}
              stroke={p.forecast ? (neg ? 'rgba(208,84,74,0.6)' : 'rgba(22,136,74,0.6)') : 'none'}
            />
            {(i === pts.length - 1 || i === split - 1) && (
              <text
                x={x + bw / 2}
                y={neg ? top + h + 13 : top - 6}
                textAnchor="middle"
                fontSize="11.5"
                className="fill-site-ink"
                fontWeight={600}
              >
                {fmt(p.value)}
              </text>
            )}
            {showLabel && (
              <text
                x={x + bw / 2}
                y={H - 8}
                textAnchor="middle"
                fontSize="11"
                className="fill-site-ink-faint"
              >
                {`'${String(p.year).slice(2)}`}
              </text>
            )}
          </g>
        );
      })}
    </svg>
  );
}

// ── housing (BIS) ─────────────────────────────────────────────────────────────

const HOUSE_RANGES = [
  { key: '10', label: '10 years', quarters: 40 },
  { key: '20', label: '20 years', quarters: 80 },
  { key: 'all', label: 'All', quarters: 10_000 },
] as const;

export function HousingSection({ ctx }: { ctx: ProfileCtx }) {
  const q = useCountryHousing(ctx.detail.iso3);
  const d = q.data?.data;
  const [range, setRange] = useState<(typeof HOUSE_RANGES)[number]['key']>('20');
  const lines = useMemo(() => {
    if (!d) return [];
    const n = HOUSE_RANGES.find((r) => r.key === range)!.quarters;
    const dates = tail(d.history.dates, n);
    const mk = (name: string, color: string, vals: (number | null)[]) => {
      const reb = rebase(tail(vals, n));
      return {
        name,
        color,
        points: dates
          .map((t, i) => ({ time: t, value: reb[i] }))
          .filter((p): p is { time: string; value: number } => p.value != null),
      };
    };
    return [
      mk('Price in local money', SERIES_COLORS[1]!, d.history.nominal),
      mk('After inflation', SERIES_COLORS[0]!, d.history.real),
    ].filter((l) => l.points.length > 1);
  }, [d, range]);
  const name = ctx.detail.name;
  const quarter = d ? quarterName(d.date) : '';

  return (
    <Section
      id="housing"
      eyebrow="Housing"
      title="What homes cost, and whether it beats inflation"
      lead="The BIS residential property price index: how home prices have moved in local currency, and after taking out consumer-price inflation. It tracks price changes, not the price of a typical home."
    >
      {q.isLoading ? (
        <Skeleton className="h-[360px] rounded-card" />
      ) : q.isError && isNotFound(q.error) ? (
        <Quiet>
          The BIS does not publish a house-price index for {name}. See{' '}
          <Link href="/housing" className="link-slide text-site-leaf">
            the 58 economies it covers
          </Link>
          .
        </Quiet>
      ) : q.isError || !d ? (
        <Unavailable what="House-price data" onRetry={() => void q.refetch()} />
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <HouseStat
              label="Last 12 months, after inflation"
              value={signedPct(d.real_yoy)}
              tone={signTone(d.real_yoy)}
              sub={`${signedPct(d.nominal_yoy)} in local money`}
            />
            <HouseStat
              label="Yearly, last 5 years, after inflation"
              value={signedPct(d.real_cagr_5y)}
              tone={signTone(d.real_cagr_5y)}
              sub={`${signedPct(d.nominal_cagr_5y)} a year in local money`}
            />
            <HouseStat
              label="Yearly, last 10 years, after inflation"
              value={signedPct(d.real_cagr_10y)}
              tone={signTone(d.real_cagr_10y)}
              sub={`${signedPct(d.nominal_cagr_10y)} a year in local money`}
            />
            <HouseStat
              label="Latest reading"
              value={quarter}
              tone="text-site-ink"
              sub={d.coverage ? `${d.coverage} only, not national` : 'National index'}
            />
          </div>
          <div className={cx(CARD, 'mt-5 p-5 sm:p-7')}>
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <p className="flex flex-wrap items-center gap-4 text-[13px] text-site-ink-muted">
                {lines.map((l) => (
                  <span key={l.name} className="flex items-center gap-2">
                    <span
                      className="h-0.5 w-5 rounded-full"
                      style={{ background: l.color }}
                      aria-hidden
                    />
                    {l.name}
                  </span>
                ))}
                <span className="text-site-ink-faint">Start of period = 100</span>
              </p>
              <Segmented
                label="Period"
                size="sm"
                value={range}
                onChange={setRange}
                options={HOUSE_RANGES.map((r) => ({ key: r.key, label: r.label }))}
              />
            </div>
            {lines.length ? (
              <SiteLineChart lines={lines} format={(v) => v.toFixed(0)} height={300} />
            ) : (
              <Quiet>Not enough history to draw.</Quiet>
            )}
          </div>
          <SourceNote
            className="mt-5"
            source="BIS residential property prices, via FRED"
            href="https://data.bis.org/topics/RPP"
            asOf={quarter}
            note="Quarterly. Growth rates compare the same quarter in earlier years"
          />
        </>
      )}
    </Section>
  );
}

function quarterName(iso: string): string {
  const m = Number(iso.slice(5, 7));
  return `Q${Math.ceil(m / 3)} ${iso.slice(0, 4)}`;
}

function HouseStat({
  label,
  value,
  sub,
  tone,
}: {
  label: string;
  value: string;
  sub: string;
  tone: string;
}) {
  return (
    <div className="rounded-panel border border-site-hairline bg-white p-5">
      <p className="text-[13px] leading-snug text-site-ink-muted">{label}</p>
      <p className={cx('tabular mt-2 font-serif text-[32px] leading-none', tone)}>{value}</p>
      <p className="mt-2 text-[12.5px] text-site-ink-faint">{sub}</p>
    </div>
  );
}

// ── money and loans ───────────────────────────────────────────────────────────

const LOAN_YEARS = ['5', '10', '15', '20', '25', '30'] as const;

export function LoansSection({ ctx, live }: { ctx: ProfileCtx; live: ApiCountryLive | undefined }) {
  const macro = useMemo(() => new Map((live?.macro ?? []).map((m) => [m.key, m])), [live]);
  const policy = macro.get('policy_rate');
  const y10 = macro.get('yield_10y');
  const cpi = macro.get('cpi_yoy');
  const lending = latestOf(ctx, 'lending_rate');
  const realRate = latestOf(ctx, 'real_interest');
  const spread = latestOf(ctx, 'interest_spread');
  const credit = latestOf(ctx, 'private_credit');
  const isUs = ctx.detail.iso3 === 'USA';
  const mortgage = useUsMortgage(isUs);

  const rows: { label: string; value: string; when: string; note: string }[] = [
    policy && {
      label: policy.label,
      value: pct(policy.value, 2),
      when: monthName(policy.date),
      note: 'The central bank’s short-term rate; loans and deposits follow it.',
    },
    y10 && {
      label: '10-year government bond',
      value: pct(y10.value, 2),
      when: monthName(y10.date),
      note: 'What the government pays to borrow for ten years.',
    },
    isUs &&
      mortgage.data && {
        label: '30-year fixed mortgage',
        value: pct(mortgage.data.value, 2),
        when: dayName(mortgage.data.date),
        note: 'Freddie Mac weekly average for US home loans.',
      },
    lending && {
      label: 'Bank lending rate',
      value: pct(lending.value, 2),
      when: String(lending.year ?? ''),
      note: 'Average rate banks charge prime borrowers.',
    },
    realRate && {
      label: 'Real interest rate',
      value: pct(realRate.value, 2),
      when: String(realRate.year ?? ''),
      note: 'Lending rate minus inflation: the true cost of borrowing.',
    },
    spread && {
      label: 'Lending minus deposit rate',
      value: pct(spread.value, 2),
      when: String(spread.year ?? ''),
      note: 'The bank margin; wide spreads mean expensive credit.',
    },
    cpi && {
      label: 'Inflation (CPI, yearly)',
      value: pct(cpi.value, 1),
      when: monthName(cpi.date),
      note: 'Compare with rates: a rate below inflation is negative in real terms.',
    },
    credit && {
      label: 'Bank credit to the private sector',
      value: formatIndicator(credit.value, 'pct') + ' of GDP',
      when: String(credit.year ?? ''),
      note: 'How much households and firms borrow from banks.',
    },
  ].filter((r): r is { label: string; value: string; when: string; note: string } => !!r);

  const suggested =
    (isUs && mortgage.data?.value) || lending?.value || (policy ? policy.value + 2 : 8);
  return (
    <Section
      id="loans"
      eyebrow="Money and loans"
      title="What it costs to borrow"
      lead="Central-bank and market rates, what banks charge, and a loan calculator you can set to this country’s rates."
    >
      <div className="grid grid-cols-[minmax(0,1fr)] gap-5 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
        <div className={cx(CARD, 'p-2 sm:p-3')}>
          {rows.length ? (
            <dl className="divide-y divide-site-hairline">
              {rows.map((r) => (
                <div key={r.label} className="flex items-start justify-between gap-4 px-4 py-4">
                  <div className="min-w-0">
                    <dt className="text-[14.5px] text-site-ink">{r.label}</dt>
                    <dd className="mt-0.5 text-[12.5px] leading-relaxed text-site-ink-faint">
                      {r.note}
                    </dd>
                  </div>
                  <dd className="shrink-0 text-right">
                    <span className="tabular block font-serif text-[24px] leading-none text-site-ink">
                      {r.value}
                    </span>
                    <span className="block pt-1 text-[11.5px] text-site-ink-faint">{r.when}</span>
                  </dd>
                </div>
              ))}
            </dl>
          ) : (
            <Quiet>No rate data is published for {ctx.detail.name}.</Quiet>
          )}
        </div>
        <LoanCalculator
          key={live?.currency?.code ?? 'USD'}
          currency={live?.currency?.code ?? 'USD'}
          defaultAmount={niceAmount(100_000 * (live?.currency?.per_usd ?? 1))}
          suggestedRate={Math.round(suggested * 100) / 100}
          rateSource={
            isUs && mortgage.data
              ? 'the US 30-year mortgage rate'
              : lending
                ? `the ${lending.year} bank lending rate`
                : policy
                  ? 'the policy rate plus 2 points'
                  : 'a placeholder 8%'
          }
        />
      </div>
      <SourceNote
        className="mt-5"
        source="FRED (OECD, Eurostat, Federal Reserve, Freddie Mac) and World Bank WDI"
        href="https://fred.stlouisfed.org"
        note="Monthly market rates where published; bank rates are annual"
        advice
      />
    </Section>
  );
}

const monthName = (iso: string) =>
  new Date(`${iso.slice(0, 10)}T00:00:00Z`).toLocaleDateString('en-US', {
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });
const dayName = (iso: string) =>
  new Date(`${iso.slice(0, 10)}T00:00:00Z`).toLocaleDateString('en-US', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });

function money(v: number, currency: string): string {
  try {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency,
      maximumFractionDigits: 0,
    }).format(v);
  } catch {
    return `${currency} ${Math.round(v).toLocaleString('en-US')}`;
  }
}

/** Round to two significant digits, for a friendly default amount. */
function niceAmount(v: number): number {
  if (!(v > 0)) return 100_000;
  const p = 10 ** (Math.floor(Math.log10(v)) - 1);
  return Math.round(v / p) * p;
}

function LoanCalculator({
  currency,
  defaultAmount,
  suggestedRate,
  rateSource,
}: {
  currency: string;
  defaultAmount: number;
  suggestedRate: number;
  rateSource: string;
}) {
  const id = useId();
  const [amount, setAmount] = useState(String(defaultAmount));
  const [rate, setRate] = useState<string | null>(null);
  const [years, setYears] = useState<(typeof LOAN_YEARS)[number]>('20');
  const r = rate ?? String(suggestedRate);
  const res = emi(Number(amount), Number(r), Number(years));
  const field =
    'tabular min-h-[44px] w-full rounded-[12px] bg-white/10 px-3.5 text-[15px] text-white ring-1 ring-white/15 outline-none placeholder:text-white/40 focus-visible:ring-2 focus-visible:ring-site-leaf-bright';
  return (
    <div className="bg-forest relative overflow-hidden rounded-card p-6 text-white shadow-card sm:p-7">
      <h3 className="font-serif text-[24px] leading-tight">Loan calculator</h3>
      <p className="mt-1 text-[13px] leading-relaxed text-white/60">
        Rate starts at {rateSource}. Banks price each loan differently, so treat this as a guide.
      </p>
      <div className="mt-5 grid gap-4 sm:grid-cols-2">
        <label htmlFor={`${id}-a`} className="flex flex-col gap-1.5 sm:col-span-2">
          <span className="text-[12.5px] text-white/70">Amount ({currency})</span>
          <input
            id={`${id}-a`}
            inputMode="decimal"
            value={amount}
            onChange={(e) => setAmount(e.target.value.replace(/[^\d.]/g, '').slice(0, 14))}
            className={field}
          />
        </label>
        <label htmlFor={`${id}-r`} className="flex flex-col gap-1.5">
          <span className="text-[12.5px] text-white/70">Interest rate (% a year)</span>
          <input
            id={`${id}-r`}
            inputMode="decimal"
            value={r}
            onChange={(e) => setRate(e.target.value.replace(/[^\d.]/g, '').slice(0, 6))}
            className={field}
          />
        </label>
        <label htmlFor={`${id}-y`} className="flex flex-col gap-1.5">
          <span className="text-[12.5px] text-white/70">Term</span>
          <select
            id={`${id}-y`}
            value={years}
            onChange={(e) => setYears(e.target.value as (typeof LOAN_YEARS)[number])}
            className={cx(field, 'cursor-pointer appearance-none')}
          >
            {LOAN_YEARS.map((y) => (
              <option key={y} value={y} className="text-site-ink">
                {y} years
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="mt-6 border-t border-white/12 pt-5" aria-live="polite">
        {res ? (
          <>
            <p className="text-[13px] text-white/60">Monthly payment</p>
            <p className="tabular font-serif text-[40px] leading-none">
              {money(res.monthly, currency)}
            </p>
            <p className="mt-3 text-[13px] text-white/70">
              Total interest {money(res.totalInterest, currency)} over {years} years; you repay{' '}
              {money(res.totalPaid, currency)} in all.
            </p>
          </>
        ) : (
          <p className="text-[14px] text-white/70">
            Enter an amount above zero and a rate to see the payment.
          </p>
        )}
      </div>
    </div>
  );
}

// ── trade (UN Comtrade) ───────────────────────────────────────────────────────

const FLOWS = [
  { key: 'exports', label: 'Exports' },
  { key: 'imports', label: 'Imports' },
] as const;

export function TradePartnersSection({ ctx }: { ctx: ProfileCtx }) {
  const q = useCountryTrade(ctx.detail.iso3);
  const t = q.data?.data;
  const [flow, setFlow] = useState<'exports' | 'imports'>('exports');
  const iso2 = useMemo(() => new Map(ctx.countries.map((c) => [c.iso3, c.iso2])), [ctx.countries]);
  const f: ApiTradeFlow | undefined = t?.[flow];
  const name = ctx.detail.name;
  return (
    <Section
      id="trade"
      eyebrow="Trade"
      title="Who it trades with, and in what"
      lead={`Goods ${name} sells and buys, by partner and by product group, from customs records reported to the UN. It shows how dependent the economy is on a few buyers or a few products.`}
    >
      {q.isLoading ? (
        <div className="grid gap-5">
          <Skeleton className="h-[120px] rounded-card" />
          <Skeleton className="h-[380px] rounded-card" />
          <p className="text-[13px] text-site-ink-faint">
            Fetching customs data from UN Comtrade; the first load can take up to half a minute.
          </p>
        </div>
      ) : q.isError && isNotFound(q.error) ? (
        <Quiet>UN Comtrade has no recent goods-trade data reported by {name}.</Quiet>
      ) : q.isError || !t || !f ? (
        <Unavailable what="Trade partner data" onRetry={() => void q.refetch()} />
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <HouseStat
              label={`Goods exports, ${t.year}`}
              value={formatIndicator(t.exports.total, 'usd')}
              tone="text-site-ink"
              sub={`${hhiWords(t.exports.partner_hhi).toLowerCase()} buyers`}
            />
            <HouseStat
              label={`Goods imports, ${t.year}`}
              value={formatIndicator(t.imports.total, 'usd')}
              tone="text-site-ink"
              sub={`${hhiWords(t.imports.partner_hhi).toLowerCase()} suppliers`}
            />
            <HouseStat
              label="Trade balance"
              value={`${t.balance >= 0 ? '+' : '−'}${formatIndicator(Math.abs(t.balance), 'usd')}`}
              tone={t.balance >= 0 ? 'text-site-leaf' : 'text-site-coral'}
              sub={
                t.balance >= 0 ? 'Sells more goods than it buys' : 'Buys more goods than it sells'
              }
            />
            <div className="rounded-panel border border-site-hairline bg-white p-5">
              <p className="text-[13px] text-site-ink-muted">Share of {flow} with</p>
              <dl className="mt-2 grid grid-cols-3 gap-2">
                {[
                  ['China', f.share_china],
                  ['US', f.share_us],
                  ['EU-27', f.share_eu27],
                ].map(([k, v]) => (
                  <div key={k as string}>
                    <dt className="text-[12px] text-site-ink-faint">{k}</dt>
                    <dd className="tabular font-serif text-[22px] leading-tight text-site-ink">
                      {share(v as number | null)}
                    </dd>
                  </div>
                ))}
              </dl>
            </div>
          </div>

          <div className={cx(CARD, 'mt-5 p-5 sm:p-7')}>
            <Segmented label="Flow" size="sm" value={flow} onChange={setFlow} options={FLOWS} />
            <div className="mt-6 grid gap-8 lg:grid-cols-2">
              <ShareList
                title={flow === 'exports' ? 'Top buyers' : 'Top suppliers'}
                rows={f.partners.slice(0, 10).map((p) => ({
                  key: String(p.code),
                  label: p.name,
                  value: p.value,
                  share: p.share,
                  iso2: p.iso3 ? (iso2.get(p.iso3) ?? null) : null,
                  href: p.iso3 && iso2.has(p.iso3) ? `/countries/${p.iso3}` : undefined,
                }))}
                rest={restShare(f.partners.slice(0, 10).map((p) => p.share))}
              />
              <ShareList
                title={flow === 'exports' ? 'Top products sold' : 'Top products bought'}
                rows={f.products.slice(0, 10).map((p) => ({
                  key: p.code,
                  label: p.name,
                  value: p.value,
                  share: p.share,
                  code: p.code,
                }))}
                rest={restShare(f.products.slice(0, 10).map((p) => p.share))}
              />
            </div>
          </div>
          <SourceNote
            className="mt-5"
            source="UN Comtrade"
            href="https://comtradeplus.un.org"
            asOf={String(t.year)}
            note="Goods only, as reported by this country. Products are HS chapters; partner concentration uses the Herfindahl index"
          />
        </>
      )}
    </Section>
  );
}

function ShareList({
  title,
  rows,
  rest,
}: {
  title: string;
  rows: {
    key: string;
    label: string;
    value: number;
    share: number;
    iso2?: string | null;
    href?: string;
    code?: string;
  }[];
  rest: number;
}) {
  const max = Math.max(...rows.map((r) => r.share), 0.0001);
  return (
    <div>
      <h3 className="text-[15px] font-semibold text-site-ink">{title}</h3>
      <ol className="mt-3 space-y-2.5">
        {rows.map((r) => {
          const label = (
            <span className="flex min-w-0 items-center gap-2">
              {r.iso2 !== undefined &&
                (r.iso2 ? (
                  <Flag iso2={r.iso2} name={r.label} size={20} />
                ) : (
                  <span className="h-[14px] w-5 rounded-[3px] bg-site-tint" aria-hidden />
                ))}
              {r.code && (
                <span className="tabular w-6 shrink-0 text-[12px] text-site-ink-faint">
                  {r.code}
                </span>
              )}
              <span className="truncate">{r.label}</span>
            </span>
          );
          return (
            <li key={r.key} className="text-[14px]">
              <div className="flex items-baseline justify-between gap-3">
                {r.href ? (
                  <Link
                    href={r.href}
                    className="min-w-0 text-site-ink hover:underline hover:underline-offset-4"
                  >
                    {label}
                  </Link>
                ) : (
                  <span className="min-w-0 text-site-ink">{label}</span>
                )}
                <span className="tabular shrink-0 text-site-ink-muted">
                  {formatIndicator(r.value, 'usd')}{' '}
                  <span className="font-semibold text-site-ink">{share(r.share)}</span>
                </span>
              </div>
              <div className="mt-1 h-1.5 rounded-full bg-site-tint">
                <div
                  className="h-full rounded-full bg-site-leaf/80"
                  style={{ width: `${(r.share / max) * 100}%` }}
                />
              </div>
            </li>
          );
        })}
      </ol>
      {rest > 0.001 && (
        <p className="mt-3 text-[12.5px] text-site-ink-faint">All others: {share(rest)}</p>
      )}
    </div>
  );
}
