'use client';

import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { HEADER_PULL } from '../chrome';
import { inr, num, price, signedPct, tone, usd } from '../format';
import {
  useCommodities,
  useCountriesAll,
  useCrypto,
  useFxMonitor,
  useWorldMarkets,
} from '../hooks';
import { SearchIcon, useSearchPalette } from '../search-palette';
import { BTN_PRIMARY, BTN_SECONDARY, cx, Flag } from '../ui';
import type { GlobePoint } from './globe-3d';

const Globe3D = dynamic(() => import('./globe-3d'), {
  ssr: false,
  loading: () => <GlobeFallback />,
});

/** Static stand-in while WebGL loads (and for no-JS). */
function GlobeFallback() {
  return (
    <svg viewBox="0 0 400 400" className="h-full w-full" aria-hidden>
      <defs>
        <radialGradient id="gf-body" cx="38%" cy="32%" r="70%">
          <stop offset="0%" stopColor="#ffffff" />
          <stop offset="60%" stopColor="#e3eee6" />
          <stop offset="100%" stopColor="#bdd5c4" />
        </radialGradient>
      </defs>
      <circle cx="200" cy="200" r="150" fill="url(#gf-body)" />
      {[-60, -30, 0, 30, 60].map((lat) => (
        <ellipse
          key={lat}
          cx="200"
          cy={200 - lat * 2}
          rx={150 * Math.cos((lat * Math.PI) / 180)}
          ry={18}
          fill="none"
          stroke="#a6dcb8"
          strokeOpacity=".6"
        />
      ))}
      {[0, 30, 60, 90, 120, 150].map((r) => (
        <ellipse
          key={r}
          cx="200"
          cy="200"
          rx={150 * Math.abs(Math.cos((r * Math.PI) / 180))}
          ry="150"
          fill="none"
          stroke="#a6dcb8"
          strokeOpacity=".5"
        />
      ))}
    </svg>
  );
}

const ROTATING = [
  { name: 'India', iso3: 'IND' },
  { name: 'Brazil', iso3: 'BRA' },
  { name: 'Japan', iso3: 'JPN' },
  { name: 'Vietnam', iso3: 'VNM' },
  { name: 'Germany', iso3: 'DEU' },
  { name: 'Mexico', iso3: 'MEX' },
  { name: 'Indonesia', iso3: 'IDN' },
  { name: 'Poland', iso3: 'POL' },
];

const GOALS = [
  { href: '/invest', label: 'Invest abroad' },
  { href: '/move', label: 'Move abroad' },
  { href: '/countries/compare', label: 'Compare countries' },
  { href: '/countries', label: 'Explore all 217' },
];

function RotatingCountry() {
  const [i, setI] = useState(0);
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    const r = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    setReduced(r);
    if (r) return;
    const t = setInterval(() => setI((x) => (x + 1) % ROTATING.length), 2800);
    return () => clearInterval(t);
  }, []);
  const c = ROTATING[i]!;
  return (
    <Link
      href={`/countries/${c.iso3}`}
      className="relative inline-block rounded-lg text-site-leaf outline-offset-4"
      aria-label={`Open ${c.name}`}
    >
      <span
        key={c.iso3}
        className={cx(
          'inline-block',
          !reduced && 'animate-[hero-word_700ms_cubic-bezier(0.16,1,0.3,1)_both]',
        )}
      >
        {c.name}
      </span>
      <svg
        key={`u-${c.iso3}`}
        className="pointer-events-none absolute -bottom-[0.08em] left-0 h-[0.22em] w-full overflow-visible"
        viewBox="0 0 200 12"
        preserveAspectRatio="none"
        aria-hidden
      >
        <path
          d="M2 8.5C38 3.5 92 2 198 6.5"
          fill="none"
          stroke="var(--site-leaf-bright)"
          strokeWidth="3.2"
          strokeLinecap="round"
          pathLength={1}
          className="[stroke-dasharray:1] [stroke-dashoffset:1] animate-[draw_900ms_200ms_cubic-bezier(0.16,1,0.3,1)_forwards]"
        />
      </svg>
    </Link>
  );
}

/**
 * Splits a line into words that rise in one after another (§1.3). Words are separated by
 * ordinary spaces *between* the masks, so lines still wrap and centre correctly; no trailing
 * space after the last word.
 */
function Words({ text, start }: { text: string; start: number }) {
  const words = text.split(' ');
  return (
    <>
      {words.map((w, i) => (
        <span key={i}>
          <span className="inline-block overflow-hidden pb-[0.08em] align-bottom">
            <span
              className="animate-rise inline-block"
              style={{ animationDelay: `${start + i * 70}ms` }}
            >
              {w}
            </span>
          </span>
          {i < words.length - 1 ? ' ' : null}
        </span>
      ))}
    </>
  );
}

export function Hero() {
  const { open } = useSearchPalette();
  const [q, setQ] = useState('');
  const countries = useCountriesAll();

  const points: GlobePoint[] = useMemo(() => {
    const all = countries.data?.data ?? [];
    const maxGdp = Math.max(1, ...all.map((c) => c.latest.gdp?.value ?? 0));
    return all
      .filter((c) => c.latitude != null && c.longitude != null)
      .map((c) => {
        const g = c.latest.gdp_growth?.value ?? 0;
        return {
          lat: c.latitude!,
          lon: c.longitude!,
          tone: Math.max(-1, Math.min(1, (g - 1.5) / 5)),
          weight: Math.sqrt((c.latest.gdp?.value ?? 0) / maxGdp),
        };
      });
  }, [countries.data]);

  return (
    <section className={cx('relative overflow-hidden', HEADER_PULL)}>
      {/* sky */}
      <div aria-hidden className="bg-sky-wash pointer-events-none absolute inset-0" />
      <div aria-hidden className="pointer-events-none absolute inset-0">
        <span className="absolute top-[18%] left-[-8%] h-[340px] w-[520px] rounded-full bg-white/60 blur-[70px]" />
        <span className="absolute top-[8%] right-[-6%] h-[300px] w-[460px] rounded-full bg-site-sky/40 blur-[80px]" />
        <span className="absolute bottom-[6%] left-[8%] h-[220px] w-[380px] rounded-full bg-site-leaf-bright/15 blur-[80px]" />
        <span className="absolute right-[10%] bottom-[10%] h-[200px] w-[340px] rounded-full bg-site-gold/15 blur-[80px]" />
        <svg
          className="absolute top-[20%] left-1/2 h-[620px] w-[1200px] -translate-x-1/2 opacity-60"
          viewBox="0 0 1200 620"
          fill="none"
        >
          <ellipse cx="600" cy="420" rx="580" ry="180" stroke="white" strokeWidth="1.2" />
          <ellipse cx="600" cy="420" rx="460" ry="130" stroke="white" strokeOpacity=".8" />
          <ellipse
            cx="600"
            cy="420"
            rx="330"
            ry="86"
            stroke="#a6dcb8"
            strokeOpacity=".6"
            strokeDasharray="2 7"
          />
        </svg>
      </div>

      <div className="relative mx-auto max-w-[1200px] px-5 pt-[calc(var(--site-header-space)+20px)] text-center sm:px-8 sm:pt-[calc(var(--site-header-space)+16px)]">
        <p className="glass animate-rise mx-auto inline-flex items-center gap-2 rounded-full px-4 py-1.5 text-[13px] text-site-ink-muted shadow-soft-sm">
          <span className="relative flex h-2 w-2">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-site-leaf-bright opacity-60" />
            <span className="relative inline-flex h-2 w-2 rounded-full bg-site-leaf-bright" />
          </span>
          Live data on 217 economies, free and open source
        </p>

        <h1 className="mx-auto mt-8 max-w-[15ch] text-[3rem] leading-[0.98] text-site-ink sm:text-[4.4rem] lg:text-[5.6rem]">
          <Words text="Understand any economy." start={80} />
          <br />
          <Words text="Start with" start={300} /> <RotatingCountry />
        </h1>

        <p
          className="animate-rise mx-auto mt-7 max-w-[560px] text-[17px] leading-[1.7] text-site-ink-muted sm:text-[18px]"
          style={{ animationDelay: '520ms' }}
        >
          Growth, prices, debt and currency for every country, its stock market today and the news
          that moves it. Official sources, with the working shown.
        </p>

        <div
          className="animate-rise mt-9 flex flex-col items-center justify-center gap-3 sm:flex-row"
          style={{ animationDelay: '620ms' }}
        >
          <Link href="/countries" className={BTN_PRIMARY}>
            Explore countries
          </Link>
          <Link href="/terminal" className={BTN_SECONDARY}>
            Open the Terminal
          </Link>
        </div>

        <form
          role="search"
          className="animate-rise mx-auto mt-8 max-w-[540px]"
          style={{ animationDelay: '720ms' }}
          onSubmit={(e) => {
            e.preventDefault();
            open(q);
          }}
        >
          <label htmlFor="hero-search" className="sr-only">
            Search countries, companies and coins
          </label>
          <div className="glass flex items-center gap-3 rounded-full py-1.5 pr-1.5 pl-5 transition-shadow duration-300 focus-within:shadow-[0_0_0_4px_var(--site-leaf-soft),var(--shadow-float)]">
            <SearchIcon className="h-[18px] w-[18px] shrink-0 text-site-ink-faint" />
            <input
              id="hero-search"
              value={q}
              onChange={(e) => {
                const v = e.target.value;
                if (v.trim().length >= 2) {
                  open(v);
                  setQ('');
                } else setQ(v);
              }}
              placeholder="Search a country, company or coin"
              className="h-10 min-w-0 flex-1 bg-transparent text-[15px] text-site-ink outline-none placeholder:text-site-ink-faint"
              autoComplete="off"
            />
            <kbd className="hidden rounded-md border border-site-hairline bg-white px-1.5 py-0.5 font-mono text-[10.5px] text-site-ink-faint sm:inline">
              Ctrl K
            </kbd>
          </div>
          <nav
            aria-label="Start from a goal"
            className="mt-4 flex flex-wrap items-center justify-center gap-2 text-[13.5px]"
          >
            <span className="text-site-ink-faint">I want to</span>
            {GOALS.map((g) => (
              <Link
                key={g.href}
                href={g.href}
                className="rounded-full border border-site-hairline bg-white/70 px-3.5 py-1.5 text-site-ink transition-all duration-300 ease-out-expo hover:-translate-y-0.5 hover:border-site-leaf-line hover:bg-white"
              >
                {g.label.toLowerCase()}
              </Link>
            ))}
          </nav>
        </form>
      </div>

      {/* the planet: globe rising as a horizon, flanked by the live pulse */}
      <div className="relative mx-auto mt-6 max-w-[1240px] px-5 sm:px-8">
        <div className="relative mx-auto h-[360px] max-w-[640px] sm:h-[520px] lg:h-[580px]">
          <div className="absolute inset-0 [mask-image:linear-gradient(180deg,#000_62%,transparent_96%)]">
            <Globe3D points={points} />
          </div>
          <p className="absolute inset-x-0 bottom-6 text-center text-[12.5px] text-site-ink-muted">
            Each dot is an economy at its capital, sized by GDP and coloured by growth. Drag to
            turn, or{' '}
            <Link href="/globe" className="link-slide font-medium text-site-leaf">
              open the full globe
            </Link>
            .
          </p>
        </div>
        <div className="relative z-10 -mt-6 grid gap-4 pb-6 lg:absolute lg:inset-x-8 lg:top-10 lg:mt-0 lg:grid-cols-[300px_1fr_300px] lg:pb-0">
          <PulseMarkets />
          <span className="hidden lg:block" />
          <PulseAssets />
        </div>
      </div>
    </section>
  );
}

// ── live pulse cards ──────────────────────────────────────────────────────────

function Row({
  label,
  sub,
  value,
  change,
  icon,
}: {
  label: string;
  sub?: string;
  value: string;
  change?: number | null;
  icon?: React.ReactNode;
}) {
  const t = tone(change);
  return (
    <div className="flex items-center gap-3 py-2">
      {icon}
      <div className="min-w-0 flex-1 text-left">
        <p className="truncate text-[14px] font-medium text-site-ink">{label}</p>
        {sub && <p className="truncate text-[12px] text-site-ink-faint">{sub}</p>}
      </div>
      <div className="text-right">
        <p className="tabular text-[14px] font-semibold text-site-ink">{value}</p>
        {change !== undefined && (
          <p
            className={cx(
              'tabular text-[12px] font-medium',
              t === 'up'
                ? 'text-site-leaf'
                : t === 'down'
                  ? 'text-site-coral'
                  : 'text-site-ink-faint',
            )}
          >
            {signedPct(change)}
          </p>
        )}
      </div>
    </div>
  );
}

function PulseCard({
  title,
  children,
  delay,
}: {
  title: string;
  children: React.ReactNode;
  delay: number;
}) {
  return (
    <aside
      aria-label={title}
      className="glass animate-rise rounded-[22px] p-5 text-left shadow-soft-lg"
      style={{ animationDelay: `${delay}ms` }}
    >
      <div className="mb-1 flex items-center justify-between">
        <h2 className="text-[19px] text-site-ink">{title}</h2>
        <span className="flex items-center gap-1.5 text-[11.5px] text-site-ink-faint">
          <span className="h-1.5 w-1.5 rounded-full bg-site-leaf-bright" /> live
        </span>
      </div>
      {children}
    </aside>
  );
}

function Group({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="mt-3 border-t border-site-hairline pt-2.5">
      <p className="text-[12px] font-medium text-site-ink-faint">{label}</p>
      <div className="divide-y divide-site-hairline/70">{children}</div>
    </div>
  );
}

function Shimmer({ rows = 2 }: { rows?: number }) {
  return (
    <div className="space-y-2.5 py-2" aria-hidden>
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="h-7 animate-pulse rounded-lg bg-site-sage-soft" />
      ))}
    </div>
  );
}

function PulseMarkets() {
  const q = useWorldMarkets();
  const metals = useCommodities();
  const rows = (q.data?.data ?? []).filter((r) => r.change_pct != null);
  const sorted = [...rows].sort((a, b) => b.change_pct! - a.change_pct!);
  const pick = sorted.length > 4 ? [...sorted.slice(0, 2), ...sorted.slice(-2).reverse()] : sorted;
  const m = metals.data?.data;
  const gold = m?.items.find((i) => i.key === 'gold');
  const silver = m?.items.find((i) => i.key === 'silver');

  return (
    <PulseCard title="Market pulse" delay={850}>
      <Group label="Country markets today">
        {q.isLoading ? (
          <Shimmer rows={3} />
        ) : pick.length === 0 ? (
          <p className="py-2 text-[13px] leading-[1.6] text-site-ink-muted">
            Country market prices are still loading in.{' '}
            <Link
              href="/markets"
              className="text-site-leaf underline decoration-site-leaf-line underline-offset-2"
            >
              See all markets
            </Link>
          </p>
        ) : (
          pick.map((r) => (
            <Row
              key={r.iso3}
              label={r.name}
              sub={r.tracks}
              value={usd(r.last)}
              change={r.change_pct}
              icon={<Flag iso2={r.iso2} name={r.name} size={22} />}
            />
          ))
        )}
      </Group>
      <Group label="Gold and silver">
        {metals.isLoading ? (
          <Shimmer />
        ) : !gold ? (
          <p className="py-2 text-[13px] text-site-ink-muted">Metal prices are unavailable.</p>
        ) : (
          <>
            <Row
              label="Gold"
              sub={`${inr(m?.gold_inr_10g)} per 10 g`}
              value={`${usd(gold.price)}/oz`}
              change={gold.change_pct}
            />
            {silver && (
              <Row
                label="Silver"
                sub={`${inr(m?.silver_inr_kg)} per kg`}
                value={`${usd(silver.price)}/oz`}
                change={silver.change_pct}
              />
            )}
          </>
        )}
      </Group>
      <p className="mt-3 text-[11px] leading-[1.6] text-site-ink-faint">
        Markets: {q.data?.meta.source ?? 'US-listed country ETFs'}
        {q.data?.meta.as_of ? `, last close ${q.data.meta.as_of}` : ''}. Gold and silver:{' '}
        {metals.data?.meta.source ?? 'unavailable'}.
      </p>
    </PulseCard>
  );
}

function PulseAssets() {
  const crypto = useCrypto();
  const fx = useFxMonitor();
  const coins = crypto.data?.data.coins ?? [];
  const pair = (t: string) => fx.data?.data.find((r) => r.ticker === t);
  return (
    <PulseCard title="Crypto and currencies" delay={950}>
      <Group label="Crypto, 24 hours">
        {crypto.isLoading ? (
          <Shimmer />
        ) : (
          ['BTC', 'ETH'].map((s) => {
            const c = coins.find((x) => x.symbol === s);
            return c ? (
              <Row
                key={s}
                label={c.name ?? s}
                sub={s}
                value={usd(c.price)}
                change={c.change_24h == null ? null : c.change_24h / 100}
                // eslint-disable-next-line @next/next/no-img-element
                icon={
                  c.image ? (
                    <img
                      src={c.image}
                      alt=""
                      width={22}
                      height={22}
                      className="h-[22px] w-[22px] rounded-full"
                    />
                  ) : undefined
                }
              />
            ) : null;
          })
        )}
      </Group>
      <Group label="Currencies">
        {fx.isLoading ? (
          <Shimmer />
        ) : (
          <>
            {pair('USDINR')?.last != null && (
              <Row
                label="US dollar in rupees"
                sub="USD/INR"
                value={`₹${num(pair('USDINR')!.last, 2)}`}
                change={pair('USDINR')!.change_pct}
              />
            )}
            {pair('EURUSD')?.last != null && (
              <Row
                label="Euro in dollars"
                sub="EUR/USD"
                value={`$${price(pair('EURUSD')!.last)}`}
                change={pair('EURUSD')!.change_pct}
              />
            )}
          </>
        )}
      </Group>
      <p className="mt-3 text-[11px] leading-[1.6] text-site-ink-faint">
        {crypto.data?.meta.source ?? 'CoinGecko'} and {fx.data?.meta.source ?? 'ECB'}. Not
        investment advice.
      </p>
    </PulseCard>
  );
}
