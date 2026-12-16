'use client';

import { usePortfolio } from '@/features/terminal/data/portfolio';
import { Button, Segmented, Select, cx } from '@/features/site/ui';
import type { AdvisorHolding, Risk } from '@/lib/api/advisor';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { Desk, ToolFeed } from './desk';
import { TraceView } from '../ask/trace-view';
import { AdvisorReportView } from './report';
import { restoreAdvisor, useAdvisor, type SavedReport } from './store';

const RISKS: { key: Risk; label: string }[] = [
  { key: 'conservative', label: 'Careful' },
  { key: 'moderate', label: 'Balanced' },
  { key: 'growth', label: 'Growth' },
  { key: 'aggressive', label: 'Bold' },
];

const HORIZONS = [1, 3, 5, 10, 15, 20, 30].map((y) => ({
  value: String(y),
  label: y === 1 ? '1 year' : `${y} years`,
}));

const STARTERS: { title: string; questions: string[] }[] = [
  {
    title: 'Plan',
    questions: [
      'I can invest ₹25,000 a month. How should I split it for a house in 8 years?',
      'How much do I need to save each month to retire at 55?',
      'How big should my emergency fund be?',
    ],
  },
  {
    title: 'Check',
    questions: [
      'Is my portfolio too concentrated?',
      'How risky is my portfolio if markets fall?',
      'Should I worry about the rupee for my US holdings?',
    ],
  },
  {
    title: 'Understand',
    questions: [
      'Is TCS a reasonable long-term holding at today’s price?',
      'Is gold a good hedge right now?',
      'What do falling interest rates mean for my debt funds?',
    ],
  },
];

const MAX_HOLDINGS_SENT = 30;

/**
 * Advisor mode of the Ask page: the agentic research desk. The question goes to a team of
 * specialists (POST /v1/advisor); their progress streams into the desk and the result is a report.
 */
export function AdvisorPanel({ initialQuestion }: { initialQuestion?: string }) {
  const run = useAdvisor((s) => s.run);
  const start = useAdvisor((s) => s.start);
  const stop = useAdvisor((s) => s.stop);
  const reset = useAdvisor((s) => s.reset);
  const usePf = useAdvisor((s) => s.usePortfolio);
  const holdings = usePortfolio((s) => s.holdings);
  const base = usePortfolio((s) => s.base);
  const [mounted, setMounted] = useState(false);
  const [draft, setDraft] = useState(initialQuestion ?? '');
  const resultsRef = useRef<HTMLDivElement>(null);
  const running = run?.status === 'running';

  useEffect(() => {
    restoreAdvisor();
    setMounted(true);
  }, []);

  // Bring the live run into view when it starts.
  const startedAt = run?.startedAt;
  useEffect(() => {
    if (startedAt && Date.now() - startedAt < 2000)
      resultsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, [startedAt]);

  const ask = (q: string) => {
    if (q.trim().length < 2 || running) return;
    const sent: AdvisorHolding[] =
      usePf && mounted
        ? holdings.slice(0, MAX_HOLDINGS_SENT).map((h) => ({
            symbol: h.symbol,
            quantity: h.quantity,
            cost: h.cost,
          }))
        : [];
    setDraft(q);
    void start(q, sent, base);
  };

  return (
    <div className="pb-24">
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,0.92fr)] lg:gap-10">
        <div>
          <Composer
            draft={draft}
            onDraft={setDraft}
            onSubmit={() => ask(draft)}
            running={running}
            onStop={stop}
          />
          <ProfileStrip mounted={mounted} holdings={holdings.length} />
        </div>
        <Desk run={run} />
      </div>

      <div ref={resultsRef} id="advisor-results" className="scroll-mt-28">
        {run?.status === 'running' && (
          <section
            aria-label="Research in progress"
            className="mt-10 grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]"
          >
            <div>
              <h2 className="font-display text-[24px] text-site-ink">What the team is reading</h2>
              {run.note && (
                <p className="mt-2 rounded-[12px] bg-site-gold-soft px-3 py-2 text-[13.5px] text-site-ink">
                  {run.note}
                </p>
              )}
              <div className="mt-4">
                <ToolFeed run={run} />
              </div>
            </div>
            <ReportSkeleton question={run.question} />
          </section>
        )}

        {run?.status === 'error' && (
          <div
            role="alert"
            className="mt-10 rounded-[22px] bg-white/85 p-6 ring-1 ring-site-hairline"
          >
            <p className="text-[15px] text-site-ink">{run.error}</p>
            <div className="mt-4 flex gap-2">
              <Button variant="ink" size="sm" onClick={() => ask(run.question)}>
                Ask again
              </Button>
              <Button variant="ghost" size="sm" onClick={reset}>
                Clear
              </Button>
            </div>
          </div>
        )}

        {run?.status === 'done' && run.result && (
          <div className="mt-10">
            <AdvisorReportView question={run.question} result={run.result} onFollowUp={ask} />
            {run.trace && (
              <TraceView
                trace={run.trace}
                className="mt-6 rounded-[22px] bg-white/80 p-4 ring-1 ring-site-hairline backdrop-blur sm:px-6"
              />
            )}
            <div className="mt-8 flex justify-center">
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  reset();
                  setDraft('');
                }}
              >
                Ask something new
              </Button>
            </div>
          </div>
        )}
      </div>

      {!run && <Starters onAsk={ask} />}
      {mounted && <Saved />}

      <p className="mt-12 max-w-[72ch] text-[13.5px] leading-relaxed text-site-ink-muted">
        The advisor explains data and trade-offs; it is not a registered adviser and does not tell
        you what to buy or sell. Models can be wrong, so check the linked sources. Your profile and
        portfolio stay in this browser and are sent only with the question you ask. See{' '}
        <Link href="/methodology" className="link-slide text-site-tide">
          how KUBER works
        </Link>
        .
      </p>
    </div>
  );
}

// ── composer and profile ──────────────────────────────────────────────────────

function Composer({
  draft,
  onDraft,
  onSubmit,
  running,
  onStop,
}: {
  draft: string;
  onDraft: (v: string) => void;
  onSubmit: () => void;
  running: boolean;
  onStop: () => void;
}) {
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit();
      }}
      className="rounded-[26px] bg-white/85 p-2 shadow-soft-lg ring-1 ring-site-hairline backdrop-blur-md transition-shadow focus-within:ring-2 focus-within:ring-site-tide"
    >
      <label htmlFor="advisor-question" className="sr-only">
        Your question
      </label>
      <textarea
        id="advisor-question"
        value={draft}
        onChange={(e) => onDraft(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault();
            onSubmit();
          }
        }}
        rows={2}
        maxLength={1000}
        placeholder="I’m 30 and can invest ₹20,000 a month. Where should it go?"
        className="ask-input block w-full resize-none bg-transparent px-4 pt-3 pb-2 text-[17px] leading-snug text-site-ink placeholder:text-site-ink-faint"
      />
      <div className="flex items-center justify-end gap-2 px-1.5 pb-0.5">
        {running ? (
          <Button variant="white" size="md" onClick={onStop}>
            Stop
          </Button>
        ) : (
          <Button type="submit" variant="ink" size="md" disabled={draft.trim().length < 2}>
            Get my report
          </Button>
        )}
      </div>
    </form>
  );
}

const FIELD =
  'min-h-[44px] w-full rounded-[12px] bg-site-surface px-3.5 text-[14px] text-site-ink ring-1 ring-site-hairline outline-none placeholder:text-site-ink-faint hover:ring-site-hairline-strong focus-visible:ring-2 focus-visible:ring-site-tide';

function num(v: string, max: number): number | null {
  if (!v.trim()) return null;
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 ? Math.min(n, max) : null;
}

function ProfileStrip({ mounted, holdings }: { mounted: boolean; holdings: number }) {
  const profile = useAdvisor((s) => s.profile);
  const setProfile = useAdvisor((s) => s.setProfile);
  const usePf = useAdvisor((s) => s.usePortfolio);
  const setUsePf = useAdvisor((s) => s.setUsePortfolio);
  const [open, setOpen] = useState(false);

  return (
    <div className="mt-4">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
        <Segmented
          label="How much risk you can take"
          options={RISKS}
          value={profile.risk ?? 'moderate'}
          onChange={(risk) => setProfile({ risk })}
          size="sm"
        />
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          aria-expanded={open}
          aria-controls="advisor-profile"
          className="text-[14px] text-site-tide underline-offset-4 hover:underline"
        >
          {open ? 'Hide your details' : 'Add your details'}
        </button>
      </div>

      {open && (
        <div
          id="advisor-profile"
          className="mt-3 grid gap-3 rounded-[20px] bg-white/70 p-4 ring-1 ring-site-hairline backdrop-blur sm:grid-cols-2"
        >
          <Select
            label="Time horizon"
            options={HORIZONS}
            value={String(profile.horizon_years ?? 10)}
            onChange={(e) => setProfile({ horizon_years: Number(e.target.value) })}
          />
          <label className="flex flex-col gap-1.5">
            <span className="text-[12.5px] font-medium text-site-ink-muted">
              Monthly investment ({profile.currency ?? 'INR'})
            </span>
            <input
              type="number"
              inputMode="numeric"
              min={0}
              step={1000}
              value={profile.monthly_investment ?? ''}
              onChange={(e) => setProfile({ monthly_investment: num(e.target.value, 1e9) })}
              placeholder="20000"
              className={FIELD}
            />
          </label>
          <label className="flex flex-col gap-1.5">
            <span className="text-[12.5px] font-medium text-site-ink-muted">Age</span>
            <input
              type="number"
              inputMode="numeric"
              min={16}
              max={100}
              value={profile.age ?? ''}
              onChange={(e) => {
                const age = num(e.target.value, 100);
                setProfile({ age: age !== null && age >= 16 ? Math.round(age) : null });
              }}
              placeholder="30"
              className={FIELD}
            />
          </label>
          <label className="flex flex-col gap-1.5">
            <span className="text-[12.5px] font-medium text-site-ink-muted">Main goal</span>
            <input
              type="text"
              maxLength={120}
              value={profile.goal ?? ''}
              onChange={(e) => setProfile({ goal: e.target.value || null })}
              placeholder="A house in 8 years"
              className={FIELD}
            />
          </label>
          <Select
            label="Currency"
            options={[
              { value: 'INR', label: 'Indian rupee' },
              { value: 'USD', label: 'US dollar' },
            ]}
            value={profile.currency ?? 'INR'}
            onChange={(e) =>
              setProfile({
                currency: e.target.value,
                country: e.target.value === 'USD' ? 'USA' : 'IND',
              })
            }
          />
          <div className="flex flex-col justify-end">
            {mounted && holdings > 0 ? (
              <label className="flex min-h-[44px] cursor-pointer items-center gap-2.5 text-[14px] text-site-ink">
                <input
                  type="checkbox"
                  checked={usePf}
                  onChange={(e) => setUsePf(e.target.checked)}
                  className="size-4 accent-site-leaf"
                />
                Include my {holdings} {holdings === 1 ? 'holding' : 'holdings'}
              </label>
            ) : (
              <p className="text-[13.5px] leading-snug text-site-ink-muted">
                No portfolio yet.{' '}
                <Link href="/terminal?cmd=PRTU" className="link-slide text-site-tide">
                  Add holdings in the terminal
                </Link>{' '}
                to have them reviewed.
              </p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

// ── below the hero ────────────────────────────────────────────────────────────

function ReportSkeleton({ question }: { question: string }) {
  return (
    <div aria-hidden className="rounded-[28px] bg-white/80 p-6 ring-1 ring-site-hairline sm:p-8">
      <p className="text-[14px] text-site-ink-muted">{question}</p>
      <span className="mt-4 block h-8 w-3/4 animate-pulse rounded-full bg-site-tide-soft" />
      <div className="mt-6 space-y-2.5">
        <span className="block h-3 w-full animate-pulse rounded-full bg-site-tide-soft" />
        <span className="block h-3 w-11/12 animate-pulse rounded-full bg-site-tide-soft" />
        <span className="block h-3 w-4/6 animate-pulse rounded-full bg-site-tide-soft" />
      </div>
      <div className="mt-8 grid grid-cols-2 gap-3">
        {[0, 1, 2, 3].map((i) => (
          <span key={i} className="h-20 animate-pulse rounded-[18px] bg-site-leaf-soft" />
        ))}
      </div>
    </div>
  );
}

function Starters({ onAsk }: { onAsk: (q: string) => void }) {
  return (
    <section aria-labelledby="advisor-starters" className="mt-10">
      <h2
        id="advisor-starters"
        className="font-display text-[clamp(24px,2.6vw,32px)] text-site-ink"
      >
        Questions the desk handles well
      </h2>
      <div className="mt-6 grid gap-4 md:grid-cols-3">
        {STARTERS.map((g) => (
          <div key={g.title} className="rounded-[24px] bg-white/60 p-5 ring-1 ring-site-hairline">
            <h3 className="font-display text-[22px] text-site-ink">{g.title}</h3>
            <ul className="mt-3 space-y-1.5">
              {g.questions.map((q) => (
                <li key={q}>
                  <button
                    onClick={() => onAsk(q)}
                    className="w-full rounded-[14px] bg-white/80 px-4 py-3 text-left text-[15px] leading-snug text-site-ink transition-colors hover:bg-white hover:text-site-tide"
                  >
                    {q}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </section>
  );
}

const DATE = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short' });

function Saved() {
  const saved = useAdvisor((s) => s.saved);
  const open = useAdvisor((s) => s.open);
  const forget = useAdvisor((s) => s.forget);
  const current = useAdvisor((s) => s.run?.question);
  const list = saved.filter((r) => r.question !== current);
  if (!list.length) return null;
  return (
    <section aria-labelledby="advisor-saved" className="mt-12">
      <h2 id="advisor-saved" className="font-display text-[24px] text-site-ink">
        Your recent reports
      </h2>
      <ul className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {list.map((r) => (
          <SavedCard
            key={r.id}
            report={r}
            onOpen={() => {
              open(r.id);
              requestAnimationFrame(() =>
                document
                  .getElementById('advisor-results')
                  ?.scrollIntoView({ behavior: 'smooth', block: 'start' }),
              );
            }}
            onForget={() => forget(r.id)}
          />
        ))}
      </ul>
    </section>
  );
}

function SavedCard({
  report,
  onOpen,
  onForget,
}: {
  report: SavedReport;
  onOpen: () => void;
  onForget: () => void;
}) {
  return (
    <li className="group relative rounded-[20px] bg-white/80 ring-1 ring-site-hairline transition-shadow hover:shadow-soft-md">
      <button onClick={onOpen} className="block w-full p-5 pr-12 text-left">
        <span className="block text-[12.5px] text-site-ink-faint">
          {DATE.format(new Date(report.at))}
        </span>
        <span className="mt-1 line-clamp-2 block font-display text-[18px] leading-snug text-site-ink">
          {report.result.report.headline || report.question}
        </span>
        <span className="mt-1.5 line-clamp-1 block text-[13.5px] text-site-ink-muted">
          {report.question}
        </span>
      </button>
      <button
        onClick={onForget}
        aria-label={`Delete the report for “${report.question}”`}
        className={cx(
          'absolute top-3 right-3 grid size-8 place-items-center rounded-full text-site-ink-faint transition-colors hover:bg-site-coral-soft hover:text-site-coral',
          'focus-visible:opacity-100 sm:opacity-0 sm:group-hover:opacity-100',
        )}
      >
        <svg
          viewBox="0 0 12 12"
          className="size-3"
          stroke="currentColor"
          strokeWidth="1.6"
          aria-hidden
        >
          <path d="M2.5 2.5l7 7M9.5 2.5l-7 7" />
        </svg>
      </button>
    </li>
  );
}
