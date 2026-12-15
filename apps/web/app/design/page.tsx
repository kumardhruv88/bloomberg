import { direction, formatChange, formatCompact, formatNumber, formatPercent } from '@kuber/core';
import type { Metadata } from 'next';
import { ThemeSwitcher } from './theme-switcher';

export const metadata: Metadata = { title: 'Design system' };

const BRAND = [
  ['ink-900', 'Chrome, nav, chips'],
  ['slate-700', 'Hero bands'],
  ['amber-500', 'Accent, rules, icons'],
  ['amber-200', 'Highlights'],
  ['amber-50', 'Selected rows'],
  ['blue-600', 'Primary actions'],
] as const;

const NEUTRALS = [
  'paper',
  'surface',
  'surface-2',
  'line',
  'line-strong',
  'text',
  'text-2',
  'text-3',
];

const SAMPLE_ROWS = [
  { ticker: 'AAPL US', name: 'Apple Inc', last: 248.13, chg: 2.31, pct: 0.0094, cap: 3.74e12 },
  {
    ticker: 'RELIANCE IN',
    name: 'Reliance Industries',
    last: 1287.4,
    chg: -14.6,
    pct: -0.0112,
    cap: 1.742e13,
  },
  { ticker: 'HDFCBANK IN', name: 'HDFC Bank', last: 1821.05, chg: 0, pct: 0, cap: 1.39e13 },
  { ticker: 'JPM US', name: 'JPMorgan Chase', last: 241.77, chg: -1.02, pct: -0.0042, cap: 6.8e11 },
];

const DIR_CLASS = { up: 'text-up', down: 'text-down', flat: 'text-flat' } as const;

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="border-t border-line py-10">
      <h2 className="mb-6 text-[11px] font-semibold uppercase tracking-[0.04em] text-text-2">
        {title}
      </h2>
      {children}
    </section>
  );
}

export default function DesignPage() {
  return (
    <main className="min-h-screen bg-paper">
      <header className="bg-chrome text-chrome-text">
        <div className="mx-auto flex h-14 max-w-[1280px] items-center justify-between px-6">
          <span className="font-display text-lg font-bold">
            KUBER <span className="text-amber-500">/</span> Ledger
          </span>
          <ThemeSwitcher />
        </div>
      </header>

      <div className="mx-auto max-w-[1280px] px-6 pb-24">
        <div className="py-12">
          <div className="rule-tape mb-6 w-72" />
          <h1 className="font-display text-5xl font-bold tracking-tight">Ledger design system</h1>
          <p className="mt-4 max-w-2xl text-text-2">
            Light paper, black frame, amber signal. Blue means action, amber means attention.
          </p>
        </div>

        <Section title="Brand colours">
          <div className="grid grid-cols-2 gap-4 md:grid-cols-6">
            {BRAND.map(([token, use]) => (
              <div key={token}>
                <div
                  className="h-20 rounded-md border border-line"
                  style={{ background: `var(--${token})` }}
                />
                <p className="mt-2 font-mono text-xs">--{token}</p>
                <p className="text-xs text-text-3">{use}</p>
              </div>
            ))}
          </div>
        </Section>

        <Section title="Neutrals (theme-aware)">
          <div className="grid grid-cols-4 gap-4 md:grid-cols-8">
            {NEUTRALS.map((token) => (
              <div key={token}>
                <div
                  className="h-14 rounded-md border border-line"
                  style={{ background: `var(--${token})` }}
                />
                <p className="mt-2 font-mono text-xs">--{token}</p>
              </div>
            ))}
          </div>
        </Section>

        <Section title="Typography">
          <p className="font-display text-6xl font-bold tracking-tight">Don&apos;t just search.</p>
          <p className="mt-4 text-[28px] font-bold leading-9">H2 · Integrated workflows</p>
          <p className="mt-2 text-xl font-semibold">H3 · Accurate answers</p>
          <p className="mt-2 max-w-2xl text-base leading-[26px] text-text-2">
            Body copy is Inter at 16/26 on marketing pages and 13/18 inside the terminal.
          </p>
          <p className="mt-4 text-[11px] font-semibold uppercase tracking-[0.04em] text-blue-600">
            Article · Report · Case study
          </p>
          <p className="tabular mt-4 font-mono text-sm">
            AAPL US Equity FA &lt;GO&gt; · 1,234,567.89 · +1.23%
          </p>
        </Section>

        <Section title="Data grid (dense)">
          <div className="overflow-hidden border border-line-strong bg-surface">
            <div className="flex h-7 items-center gap-3 bg-chrome px-3 text-chrome-text">
              <span className="h-2 w-2 rounded-full bg-amber-500" />
              <span className="font-mono text-xs font-semibold">W</span>
              <span className="font-mono text-xs text-chrome-muted">Watchlist · Core</span>
            </div>
            <table className="w-full text-[13px]">
              <thead>
                <tr className="border-b border-line text-[11px] uppercase tracking-[0.04em] text-text-2">
                  <th scope="col" className="px-3 py-1.5 text-left font-semibold">
                    Security
                  </th>
                  <th scope="col" className="px-3 py-1.5 text-left font-semibold">
                    Name
                  </th>
                  <th scope="col" className="px-3 py-1.5 text-right font-semibold">
                    Last
                  </th>
                  <th scope="col" className="px-3 py-1.5 text-right font-semibold">
                    Chg
                  </th>
                  <th scope="col" className="px-3 py-1.5 text-right font-semibold">
                    %Chg
                  </th>
                  <th scope="col" className="px-3 py-1.5 text-right font-semibold">
                    Mkt cap
                  </th>
                </tr>
              </thead>
              <tbody className="tabular font-mono">
                {SAMPLE_ROWS.map((r, i) => {
                  const dir = direction(r.chg);
                  const india = r.ticker.endsWith(' IN');
                  return (
                    <tr
                      key={r.ticker}
                      className={`h-6 ${i === 1 ? 'bg-amber-50' : i % 2 ? 'bg-surface-2' : ''}`}
                    >
                      <td className="px-3 font-semibold">{r.ticker}</td>
                      <td className="px-3 font-sans text-text-2">{r.name}</td>
                      <td className="px-3 text-right">{formatNumber(r.last)}</td>
                      <td className={`px-3 text-right ${DIR_CLASS[dir]}`}>
                        {dir === 'up' ? '▲ ' : dir === 'down' ? '▼ ' : ''}
                        {formatChange(r.chg)}
                      </td>
                      <td className={`px-3 text-right ${DIR_CLASS[dir]}`}>
                        {formatPercent(r.pct)}
                      </td>
                      <td className="px-3 text-right">
                        {india ? '₹' : '$'}
                        {formatCompact(r.cap, { system: india ? 'indian' : 'intl' })}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <div className="flex h-5 items-center border-t border-line px-3 font-mono text-[10px] text-text-3">
              Source: sample data · Delayed 15m
            </div>
          </div>
        </Section>

        <Section title="Actions & chips">
          <div className="flex flex-wrap items-center gap-4">
            <button className="rounded bg-blue-600 px-6 py-3 font-semibold text-white hover:bg-blue-700">
              Get Started
            </button>
            <button className="rounded border border-line-strong px-6 py-3 font-semibold hover:bg-surface-2">
              Watch the tour
            </button>
            <span className="rounded-full border border-amber-500 px-2 py-0.5 font-mono text-[11px] text-amber-text">
              [1] SEC 10-K
            </span>
            <span className="rounded bg-warn/10 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-warn">
              DELAYED 15M
            </span>
            <span className="flex items-center gap-1 font-mono text-[10px] font-semibold text-up">
              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-up" /> LIVE
            </span>
          </div>
          <div className="bg-amber-band mt-8 flex flex-wrap gap-4 rounded-md p-8">
            {[
              'Artificial Intelligence',
              'Commodities',
              'Financial Services',
              'Markets',
              'Risk',
            ].map((t) => (
              <span key={t} className="rounded bg-ink-900 px-6 py-4 font-semibold text-white">
                {t}
              </span>
            ))}
          </div>
        </Section>

        <Section title="Feature card">
          <div className="grid gap-6 md:grid-cols-4">
            {['Unrivalled free data', 'Cited answers', 'Linked workflows', 'Open & extensible'].map(
              (t) => (
                <article key={t} className="bg-ink-800 p-7 text-white">
                  <div className="rule-tape -mx-7 -mt-7 mb-8" />
                  <div
                    className="mb-6 h-10 w-10 rounded border-[1.5px] border-amber-500"
                    aria-hidden
                  />
                  <h3 className="text-[26px] font-bold leading-8">{t}</h3>
                  <p className="mt-4 leading-7 text-white/80">
                    Every card carries the ticker-tape rule, an amber line icon and short copy.
                  </p>
                </article>
              ),
            )}
          </div>
        </Section>
      </div>
    </main>
  );
}
