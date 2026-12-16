'use client';

import Link from 'next/link';
import { useEffect, useMemo, useRef, useState } from 'react';
import { INVEST_PILLARS, scoreCountries } from '@/features/countries/score';
import { toRecord } from '@/features/countries/data';
import type { ApiCountry } from '@/lib/api/client';
import { pct, usdCompact } from '../format';
import { useCountriesAll } from '../hooks';
import { CONTAINER, cx, Flag, Skeleton, Unavailable } from '../ui';

const STEPS = [
  {
    n: '01',
    title: 'Explore a country',
    body: 'Open any of 217 economies. See how big it is, how fast it grows, what things cost, and how it ranks against the world, with 25 years of history behind every figure.',
    href: '/countries/IND',
    cta: 'See India’s profile',
  },
  {
    n: '02',
    title: 'Compare and score',
    body: 'Put countries side by side and score them on growth, stability, governance and market depth. You set the weights; we show exactly which numbers moved the score.',
    href: '/invest',
    cta: 'Rank where to invest',
  },
  {
    n: '03',
    title: 'Act in the terminal',
    body: 'When you need more depth, open the Terminal: price charts, screeners, filings and crypto, driven by short commands and free to use.',
    href: '/terminal',
    cta: 'Open the Terminal',
  },
];

// ── visuals ───────────────────────────────────────────────────────────────────

function Bar({
  label,
  value,
  max,
  text,
  tone,
}: {
  label: string;
  value: number;
  max: number;
  text: string;
  tone: 'leaf' | 'coral' | 'tide' | 'gold';
}) {
  const color = {
    leaf: 'bg-site-leaf',
    coral: 'bg-site-coral',
    tide: 'bg-site-tide',
    gold: 'bg-site-gold',
  }[tone];
  return (
    <div>
      <div className="flex justify-between text-[13px]">
        <span className="text-site-ink-muted">{label}</span>
        <span className="tabular font-semibold text-site-ink">{text}</span>
      </div>
      <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-site-tint">
        <div
          className={cx(
            'h-full rounded-full transition-[width] duration-1000 ease-out-expo',
            color,
          )}
          style={{ width: `${Math.max(3, Math.min(100, (Math.abs(value) / max) * 100))}%` }}
        />
      </div>
    </div>
  );
}

function ExploreVisual({ c }: { c: ApiCountry | undefined }) {
  if (!c) return <Skeleton className="h-[300px] rounded-[22px]" />;
  const v = (k: string) => c.latest[k]?.value ?? null;
  return (
    <div className="rounded-[22px] border border-site-hairline bg-white p-6 shadow-soft-lg">
      <div className="flex items-center gap-3">
        <Flag iso2={c.iso2} name={c.name} size={40} />
        <div>
          <p className="font-serif text-[26px] leading-none text-site-ink">{c.name}</p>
          <p className="mt-1 text-[13px] text-site-ink-faint">
            {c.capital}, {c.income_level?.toLowerCase()}
          </p>
        </div>
      </div>
      <div className="mt-6 grid grid-cols-2 gap-4">
        {[
          ['GDP', usdCompact(v('gdp'))],
          ['Growth', pct(v('gdp_growth'))],
          ['Inflation', pct(v('inflation'))],
          ['Per person', usdCompact(v('gdp_per_capita'), 1)],
        ].map(([l, val]) => (
          <div key={l} className="rounded-2xl bg-site-tint px-4 py-3">
            <p className="text-[12px] text-site-ink-faint">{l}</p>
            <p className="tabular mt-0.5 font-serif text-[24px] text-site-ink">{val}</p>
          </div>
        ))}
      </div>
      <p className="mt-4 text-[12px] text-site-ink-faint">
        World Bank, latest year {c.latest.gdp?.year ?? ''}
      </p>
    </div>
  );
}

const COMPARE = ['IND', 'VNM', 'BRA', 'DEU'];

function CompareVisual({ all }: { all: ApiCountry[] }) {
  const scored = useMemo(() => {
    if (all.length === 0) return [];
    const weights = Object.fromEntries(INVEST_PILLARS.map((p) => [p.key, 1]));
    const scores = scoreCountries(all.map(toRecord), INVEST_PILLARS, weights);
    const byIso = new Map(scores.map((s) => [s.iso3, s]));
    return COMPARE.map((iso) => ({ c: all.find((x) => x.iso3 === iso), s: byIso.get(iso) })).filter(
      (x) => x.c && x.s,
    );
  }, [all]);
  if (scored.length === 0) return <Skeleton className="h-[300px] rounded-[22px]" />;
  return (
    <div className="rounded-[22px] border border-site-hairline bg-white p-6 shadow-soft-lg">
      <p className="text-[13px] text-site-ink-faint">Investment score, equal weights, out of 100</p>
      <ul className="mt-4 space-y-4">
        {scored.map(({ c, s }) => (
          <li key={c!.iso3} className="flex items-center gap-3">
            <Flag iso2={c!.iso2} name={c!.name} size={26} />
            <span className="w-24 shrink-0 text-[14px] font-medium text-site-ink">{c!.name}</span>
            <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-site-tint">
              <div
                className="h-full rounded-full bg-gradient-to-r from-site-leaf to-site-leaf-bright transition-[width] duration-1000 ease-out-expo"
                style={{ width: `${s!.score ?? 0}%` }}
              />
            </div>
            <span className="tabular w-10 text-right font-serif text-[20px] text-site-ink">
              {s!.score == null ? '—' : Math.round(s!.score)}
            </span>
          </li>
        ))}
      </ul>
      <div className="mt-6 space-y-3 border-t border-site-hairline pt-5">
        {(() => {
          const top = scored[0]!;
          return top
            .s!.pillars.slice(0, 3)
            .map((p, i) => (
              <Bar
                key={p.key}
                label={`${top.c!.name}: ${p.label.toLowerCase()}`}
                value={p.score ?? 0}
                max={100}
                text={p.score == null ? 'no data' : String(Math.round(p.score))}
                tone={(['leaf', 'tide', 'gold'] as const)[i]!}
              />
            ));
        })()}
      </div>
    </div>
  );
}

/** What each command opens. Descriptions only: no invented results. */
const LINES: { cmd: string; out: string[] }[] = [
  { cmd: 'INDA US GP', out: ['iShares MSCI India ETF · daily price chart'] },
  { cmd: 'ECST country=IND', out: ['India · World Bank indicators since 2000'] },
  { cmd: 'EQS', out: ['Equity screener · NSE · filter on returns, size and sector'] },
];

function TerminalVisual({ active }: { active: boolean }) {
  const [shown, setShown] = useState(0);
  useEffect(() => {
    if (!active) return;
    setShown(0);
    const t = setInterval(() => setShown((s) => (s >= LINES.length ? s : s + 1)), 700);
    return () => clearInterval(t);
  }, [active]);
  return (
    <div className="overflow-hidden rounded-[22px] bg-site-ink shadow-soft-lg">
      <div className="flex items-center gap-1.5 border-b border-white/10 px-4 py-3">
        {['#e0362b', '#c97a1f', '#2dbd5f'].map((c) => (
          <span
            key={c}
            className="h-2.5 w-2.5 rounded-full"
            style={{ background: c, opacity: 0.85 }}
          />
        ))}
        <span className="ml-3 text-[12px] text-white/40">KUBER Terminal</span>
      </div>
      <div className="min-h-[260px] space-y-4 p-5 font-mono text-[13px]">
        {LINES.slice(0, Math.max(1, shown)).map((l) => (
          <div key={l.cmd} className="animate-rise">
            <p>
              <span className="text-site-leaf-bright">›</span>{' '}
              <span className="text-white">{l.cmd}</span>
            </p>
            {l.out.map((o) => (
              <p key={o} className="mt-1 pl-4 text-white/50">
                {o}
              </p>
            ))}
          </div>
        ))}
        <p>
          <span className="text-site-leaf-bright">›</span>{' '}
          <span className="inline-block h-4 w-2 translate-y-0.5 animate-pulse bg-site-leaf-bright" />
        </p>
      </div>
    </div>
  );
}

// ── section ───────────────────────────────────────────────────────────────────

export function HowItHelps() {
  const q = useCountriesAll();
  const all = useMemo(() => q.data?.data ?? [], [q.data]);
  const india = all.find((c) => c.iso3 === 'IND');
  const [active, setActive] = useState(0);
  const panels = useRef<(HTMLDivElement | null)[]>([]);

  useEffect(() => {
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries)
          if (e.isIntersecting) setActive(Number((e.target as HTMLElement).dataset.step));
      },
      { rootMargin: '-45% 0px -45% 0px' },
    );
    panels.current.forEach((p) => p && io.observe(p));
    return () => io.disconnect();
  }, []);

  // When the country data fails to load, say so rather than shimmer forever.
  const failed = q.isError || (!q.isLoading && all.length === 0);
  const visual = (i: number) =>
    failed && i < 2 ? (
      <Unavailable what="Country data" />
    ) : i === 0 ? (
      <ExploreVisual c={india} />
    ) : i === 1 ? (
      <CompareVisual all={all} />
    ) : (
      <TerminalVisual active={active === 2} />
    );

  return (
    <section aria-labelledby="how-h" className="py-24 sm:py-32">
      <div className={CONTAINER}>
        <div className="grid gap-12 lg:grid-cols-[0.9fr_1fr] lg:gap-20">
          <div className="lg:sticky lg:top-40 lg:self-start">
            <h2 id="how-h" className="text-[2.3rem] leading-[1.06] text-site-ink sm:text-[3rem]">
              From a question about a country to an answer you can check.
            </h2>
            <ol className="mt-10 hidden space-y-2 lg:block">
              {STEPS.map((s, i) => {
                const on = active === i;
                // The step header is the button (it scrolls its visual into view); the body and
                // link sit beside it, not inside it, so the markup stays valid and the link is
                // reachable by keyboard only while its step is open.
                return (
                  <li
                    key={s.n}
                    aria-current={on ? 'step' : undefined}
                    className={cx(
                      'rounded-[22px] px-5 py-4 transition-all duration-500 ease-out-expo',
                      on ? 'bg-white shadow-soft-lg' : 'hover:bg-white/60',
                    )}
                  >
                    <button
                      type="button"
                      onClick={() =>
                        panels.current[i]?.scrollIntoView({ behavior: 'smooth', block: 'center' })
                      }
                      aria-expanded={on}
                      aria-controls={`how-step-${i}`}
                      className="flex w-full items-baseline gap-4 text-left"
                    >
                      <span
                        className={cx(
                          'font-mono text-[12px] transition-colors',
                          on ? 'text-site-leaf' : 'text-site-ink-faint',
                        )}
                      >
                        {s.n}
                      </span>
                      <span
                        className={cx(
                          'font-serif text-[22px] transition-colors',
                          on ? 'text-site-ink' : 'text-site-ink-muted',
                        )}
                      >
                        {s.title}
                      </span>
                    </button>
                    <div
                      id={`how-step-${i}`}
                      className={cx(
                        'grid pl-9 transition-[grid-template-rows,opacity] duration-500 ease-out-expo',
                        on ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0',
                      )}
                      inert={!on}
                    >
                      <div className="overflow-hidden">
                        <p className="pt-2 text-[15px] leading-[1.7] text-site-ink-muted">
                          {s.body}
                        </p>
                        <Link
                          href={s.href}
                          className="link-slide mt-3 inline-block text-[14px] font-semibold text-site-leaf"
                        >
                          {s.cta}
                        </Link>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ol>
          </div>

          <div className="space-y-16 lg:space-y-0">
            {STEPS.map((s, i) => (
              <div
                key={s.n}
                data-step={i}
                ref={(el) => {
                  panels.current[i] = el;
                }}
                className="lg:flex lg:min-h-[78vh] lg:items-center"
              >
                <div className="w-full">
                  <div className="mb-6 lg:hidden">
                    <p className="font-mono text-[12px] text-site-leaf">{s.n}</p>
                    <h3 className="mt-1 text-[26px] text-site-ink">{s.title}</h3>
                    <p className="mt-2 text-[15px] leading-[1.7] text-site-ink-muted">{s.body}</p>
                    <Link
                      href={s.href}
                      className="mt-3 inline-block text-[14px] font-semibold text-site-leaf"
                    >
                      {s.cta}
                    </Link>
                  </div>
                  <div className="relative">
                    {/* Backdrop tray: inset less than the page gutter on phones so it never
                        pushes past the viewport edge. */}
                    <div
                      aria-hidden
                      className="absolute -inset-3 -z-10 rounded-[30px] bg-site-sage-soft/70 sm:-inset-6 sm:rounded-[36px]"
                    />
                    {visual(i)}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
