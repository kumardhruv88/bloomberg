'use client';

import { AdvisorPanel } from '@/features/advisor/advisor-panel';
import { useWorldMarkets } from '@/features/site/hooks';
import { Button, ChangePill, Container, PillLive, Segmented, cx } from '@/features/site/ui';
import { useDictation } from '@/features/voice/dictation';
import { VoicePanel } from '@/features/voice/voice-panel';
import Link from 'next/link';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { SiteTurn } from './site-turn';
import { restoreAskHistory, stopAsk, useAsk, type Turn } from './thread';

const THREAD = 'site';
const EMPTY: Turn[] = [];

type Mode = 'type' | 'talk' | 'advisor';
const MODES = [
  { key: 'type' as const, label: 'Type' },
  { key: 'talk' as const, label: 'Talk' },
  { key: 'advisor' as const, label: 'Advisor' },
];

const HERO: Record<Mode, { title: string; lede: string }> = {
  type: {
    title: 'Ask anything about economies and markets',
    lede: 'Answers are built from KUBER’s own data, and every figure links to where it came from.',
  },
  talk: {
    title: 'Talk it through with KUBER',
    lede: 'A spoken conversation in your language. The figures KUBER reads appear beside it as it talks.',
  },
  advisor: {
    title: 'A research desk for your money',
    lede: 'Specialists read markets, companies, economies, news and your portfolio, then a lead advisor writes one report with every figure sourced.',
  },
};

interface Topic {
  title: string;
  blurb: string;
  tint: string;
  glyph: ReactNode;
  questions: string[];
}

const TOPICS: Topic[] = [
  {
    title: 'Economies',
    blurb: 'Growth, inflation, debt and outlooks for 217 countries',
    tint: 'bg-site-sky/60',
    glyph: <GlobeGlyph />,
    questions: [
      'Is Vietnam’s economy getting riskier?',
      'Compare growth, inflation and debt in India and Indonesia',
      'Which countries have the highest inflation right now?',
    ],
  },
  {
    title: 'Markets',
    blurb: 'Indices, currencies, commodities and crypto',
    tint: 'bg-site-leaf-soft',
    glyph: <CandleGlyph />,
    questions: [
      'How have world stock markets done this year?',
      'What is happening to gold prices?',
      'How has the rupee moved against the dollar?',
    ],
  },
  {
    title: 'Companies',
    blurb: 'Prices, financials, earnings and peers',
    tint: 'bg-site-tide-soft',
    glyph: <BuildingGlyph />,
    questions: [
      'How has TCS done over the last year?',
      'Compare Apple and Microsoft on growth and margins',
      'What did Reliance report in its latest results?',
    ],
  },
  {
    title: 'Your money',
    blurb: 'Rates, inflation and what they mean for savings',
    tint: 'bg-site-gold-soft',
    glyph: <CoinGlyph />,
    questions: [
      'Are Indian interest rates rising or falling?',
      'How does US inflation compare with wage growth?',
      'Which central banks cut rates this year?',
    ],
  },
];

const STEPS = [
  { title: 'You ask', text: 'In plain words, typed or spoken, in your language.' },
  {
    title: 'KUBER reads its data',
    text: 'Prices, filings and national statistics from named public sources.',
  },
  {
    title: 'Every figure is checked',
    text: 'Numbers link to their source. Anything unmatched is flagged, never hidden.',
  },
];

export function AskPage() {
  const turns = useAsk((s) => s.threads[THREAD] ?? EMPTY);
  const send = useAsk((s) => s.send);
  const clear = useAsk((s) => s.clear);
  const [draft, setDraft] = useState('');
  const [mode, setMode] = useState<Mode>('type');
  const [advisorQ, setAdvisorQ] = useState<string>();
  const endRef = useRef<HTMLDivElement>(null);
  const pending = turns.some((t) => t.status === 'pending');
  const chatting = mode === 'type' && turns.length > 0;
  const landing = mode === 'type' && !chatting;

  // Saved conversations load after mount; /ask?q=... asks at once; /ask?mode=talk opens voice.
  useEffect(() => {
    restoreAskHistory();
    const params = new URLSearchParams(window.location.search);
    const m = params.get('mode');
    const q = params.get('q');
    if (m === 'talk') setMode('talk');
    if (m === 'advisor') {
      setMode('advisor');
      if (q) setAdvisorQ(q);
      window.history.replaceState(null, '', '/ask');
    } else if (q) {
      void send(THREAD, q, { page: '/ask' });
      window.history.replaceState(null, '', '/ask');
    }
  }, [send]);

  useEffect(() => {
    if (turns.length) endRef.current?.scrollIntoView({ block: 'end', behavior: 'smooth' });
  }, [turns.length, pending]);

  const submit = (q: string) => {
    if (q.trim().length < 2 || pending) return;
    void send(THREAD, q, { page: '/ask' });
    setDraft('');
  };

  const composer = (
    <Composer
      mode={mode}
      onMode={setMode}
      draft={draft}
      onDraft={setDraft}
      onSubmit={() => submit(draft)}
      pending={pending}
      onStop={() => stopAsk(THREAD)}
      compact={chatting}
    />
  );

  return (
    <>
      <header className="relative isolate mx-[clamp(8px,1.4vw,20px)] -mt-[var(--site-header-space)] overflow-hidden rounded-t-[clamp(20px,2.6vw,34px)] bg-sky-wash pt-[calc(var(--site-header-space)+clamp(28px,4vw,56px))] pb-[clamp(36px,5vw,64px)]">
        <div aria-hidden className="site-cloud top-[24%] -left-[8%] h-[260px] w-[520px]" />
        <div
          aria-hidden
          className="site-cloud top-[6%] -right-[10%] h-[220px] w-[460px]"
          style={{ animationDelay: '-14s' }}
        />
        <div
          aria-hidden
          className="absolute inset-x-0 bottom-0 h-[30%] bg-[linear-gradient(180deg,transparent,var(--site-bg)_85%)]"
        />
        <Container className="relative">
          <div
            className={cx(
              'grid items-center gap-10',
              landing && 'lg:grid-cols-[minmax(0,1.05fr)_minmax(0,0.95fr)]',
            )}
          >
            <div className={cx(!landing && 'mx-auto w-full max-w-[760px] text-center')}>
              <PillLive className="mb-5">Ask KUBER</PillLive>
              <h1
                className={cx(
                  'max-w-[18ch] font-display text-[clamp(34px,4.6vw,60px)] leading-[1.05] text-site-ink [text-wrap:balance]',
                  !landing && 'mx-auto',
                )}
              >
                {HERO[mode].title}
              </h1>
              <p
                className={cx(
                  'mt-4 max-w-[52ch] text-[clamp(15px,1.3vw,17px)] leading-[1.6] text-site-ink-muted',
                  !landing && 'mx-auto',
                )}
              >
                {HERO[mode].lede}
              </p>
              {!chatting && <div className="mt-7">{composer}</div>}
              {landing && <Coverage />}
            </div>
            {landing && <AnswerAnatomy />}
          </div>
        </Container>
      </header>

      {mode === 'talk' ? (
        <Container className="pb-24">
          <VoicePanel />
        </Container>
      ) : mode === 'advisor' ? (
        <Container>
          <AdvisorPanel initialQuestion={advisorQ} />
        </Container>
      ) : chatting ? (
        <Container size="content" className="pb-8">
          <div className="mx-auto max-w-[760px]" aria-live="polite">
            {turns.map((t) => (
              <SiteTurn key={t.id} turn={t} onRetry={() => submit(t.question)} />
            ))}
            <div ref={endRef} />
            {!pending && (
              <div className="mt-2 mb-4 flex justify-center">
                <Button variant="ghost" size="sm" onClick={() => clear(THREAD)}>
                  Start a new conversation
                </Button>
              </div>
            )}
          </div>
          {/* The composer docks to the bottom while a conversation is open. */}
          <div className="sticky bottom-4 z-10 mx-auto mt-4 max-w-[760px]">{composer}</div>
        </Container>
      ) : (
        <Container className="pb-24">
          <HowItWorks />
          <section aria-labelledby="topics" className="mt-16">
            <h2 id="topics" className="font-display text-[clamp(24px,2.6vw,32px)] text-site-ink">
              Start with a question
            </h2>
            <div className="mt-6 grid gap-4 sm:grid-cols-2">
              {TOPICS.map((t) => (
                <TopicCard key={t.title} topic={t} onAsk={submit} />
              ))}
            </div>
            <p className="mt-8 max-w-[70ch] text-[14px] leading-relaxed text-site-ink-muted">
              Ask KUBER explains data; it does not give investment advice. It can be wrong, so check
              the linked sources before relying on a figure. See{' '}
              <Link href="/methodology" className="link-slide text-site-tide">
                how KUBER works
              </Link>
              .
            </p>
          </section>
        </Container>
      )}
    </>
  );
}

// ── composer ──────────────────────────────────────────────────────────────────

function Composer({
  mode,
  onMode,
  draft,
  onDraft,
  onSubmit,
  pending,
  onStop,
  compact,
}: {
  mode: Mode;
  onMode: (m: Mode) => void;
  draft: string;
  onDraft: (v: string) => void;
  onSubmit: () => void;
  pending: boolean;
  onStop: () => void;
  compact: boolean;
}) {
  const dictation = useDictation(onDraft);
  if (mode !== 'type') {
    return (
      <div className="flex justify-center">
        <Segmented label="How to ask" options={MODES} value={mode} onChange={onMode} />
      </div>
    );
  }
  return (
    <div>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          onSubmit();
        }}
        className="rounded-[26px] bg-white/85 p-2 text-left shadow-soft-lg ring-1 ring-site-hairline backdrop-blur-md transition-shadow focus-within:ring-2 focus-within:ring-site-tide"
      >
        <label htmlFor="ask-question" className="sr-only">
          Your question
        </label>
        <textarea
          id="ask-question"
          value={draft}
          onChange={(e) => onDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              onSubmit();
            }
          }}
          rows={compact ? 1 : 2}
          maxLength={1000}
          placeholder={
            compact ? 'Ask a follow-up' : 'How does Mexico’s inflation compare with Brazil’s?'
          }
          className="ask-input block w-full resize-none bg-transparent px-4 pt-3 pb-2 text-[17px] leading-snug text-site-ink placeholder:text-site-ink-faint"
        />
        <div className="flex items-center gap-2 px-1.5 pb-0.5">
          {!compact && (
            <Segmented
              label="How to ask"
              options={MODES}
              value={mode}
              onChange={onMode}
              size="sm"
            />
          )}
          <span className="flex-1" />
          {dictation.supported && (
            <button
              type="button"
              onClick={dictation.listening ? dictation.stop : dictation.start}
              aria-pressed={dictation.listening}
              aria-label={dictation.listening ? 'Stop dictation' : 'Dictate your question'}
              title={dictation.listening ? 'Stop dictation' : 'Dictate your question'}
              className={cx(
                'grid size-[42px] place-items-center rounded-full transition-colors',
                dictation.listening
                  ? 'bg-site-coral text-white'
                  : 'text-site-ink-muted hover:bg-site-tide-soft hover:text-site-tide',
              )}
            >
              <MicGlyph />
            </button>
          )}
          {pending ? (
            <Button variant="white" size="md" onClick={onStop}>
              Stop
            </Button>
          ) : (
            <Button type="submit" variant="ink" size="md" disabled={draft.trim().length < 2}>
              Ask
            </Button>
          )}
        </div>
      </form>
      {dictation.error && (
        <p role="alert" className="mt-2 text-[14px] text-site-coral">
          {dictation.error}
        </p>
      )}
    </div>
  );
}

function Coverage() {
  const items = [
    '217 economies',
    '10,000+ securities',
    'Daily market prices',
    'A source on every figure',
  ];
  return (
    <ul className="mt-5 flex flex-wrap gap-2" aria-label="What Ask KUBER covers">
      {items.map((i) => (
        <li
          key={i}
          className="rounded-full bg-white/60 px-3 py-1 text-[13px] text-site-ink-muted ring-1 ring-site-hairline"
        >
          {i}
        </li>
      ))}
    </ul>
  );
}

// ── the anatomy of an answer: an illustration built from live data ────────────

const ANATOMY_MARKETS = ['USA', 'IND', 'JPN'];

function pct(v: number): string {
  return `${Math.abs(v * 100).toFixed(1)}%`;
}

function AnswerAnatomy() {
  const { data } = useWorldMarkets();
  const rows = ANATOMY_MARKETS.map((c) => data?.data.find((m) => m.iso3 === c)).filter(
    (m): m is NonNullable<typeof m> => !!m && typeof m.return_ytd === 'number',
  );
  return (
    <figure
      aria-label="How an Ask KUBER answer is built"
      className="relative hidden min-h-[440px] lg:block"
    >
      <div className="absolute top-2 left-0 w-[88%] -rotate-[1.2deg] rounded-[24px] bg-white/90 p-6 shadow-soft-lg ring-1 ring-site-hairline backdrop-blur">
        <p className="text-[12.5px] font-semibold text-site-ink-faint">You asked</p>
        <p className="mt-1 font-display text-[22px] leading-snug text-site-ink">
          How have world stock markets done this year?
        </p>
        <div className="mt-4 text-[15px] leading-[1.65] text-site-ink">
          {rows.length ? (
            <p>
              {rows.map((m, i) => (
                <span key={m.iso3}>
                  {i > 0 && (i === rows.length - 1 ? ' and ' : ', ')}
                  {m.tracks} is {m.return_ytd! >= 0 ? 'up' : 'down'} {pct(m.return_ytd!)}
                  <Mark n={i + 1} />
                </span>
              ))}{' '}
              so far this year.
            </p>
          ) : (
            <div className="space-y-2" aria-hidden>
              <span className="block h-3 w-full animate-pulse rounded-full bg-site-tide-soft" />
              <span className="block h-3 w-4/5 animate-pulse rounded-full bg-site-tide-soft" />
              <span className="block h-3 w-3/5 animate-pulse rounded-full bg-site-tide-soft" />
            </div>
          )}
        </div>
      </div>

      <div className="absolute right-0 bottom-0 w-[66%] space-y-2.5">
        {rows.map((m, i) => (
          <div
            key={m.iso3}
            className={cx(
              'flex items-center gap-3 rounded-[18px] bg-white/80 px-4 py-3 shadow-soft-md ring-1 ring-site-hairline backdrop-blur',
              i === 1 && '-translate-x-5',
            )}
          >
            <span className="grid size-6 shrink-0 place-items-center rounded-full bg-site-tide text-[12px] font-semibold text-white">
              {i + 1}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[14px] font-semibold text-site-ink">
                {m.name}
              </span>
              <span className="block text-[12px] text-site-ink-faint">
                {m.ticker}, as of {m.as_of?.slice(0, 10)}
              </span>
            </span>
            <ChangePill fraction={m.return_ytd} decimals={1} />
          </div>
        ))}
        {rows.length > 0 && (
          <p className="pr-2 text-right text-[12.5px] text-site-ink-muted">
            Live figures from KUBER’s market data
          </p>
        )}
      </div>
    </figure>
  );
}

function Mark({ n }: { n: number }) {
  return (
    <sup className="mx-0.5 rounded-[4px] bg-site-tide-soft px-1 text-[11px] font-semibold text-site-tide">
      {n}
    </sup>
  );
}

// ── below the hero ────────────────────────────────────────────────────────────

function HowItWorks() {
  return (
    <section aria-labelledby="how" className="pt-10">
      <h2 id="how" className="sr-only">
        How an answer is made
      </h2>
      <ol className="grid gap-6 sm:grid-cols-3">
        {STEPS.map((s, i) => (
          <li key={s.title} className="relative pl-12">
            <span
              aria-hidden
              className="absolute top-0 left-0 font-display text-[34px] leading-none text-site-leaf"
            >
              {i + 1}
            </span>
            <h3 className="text-[16px] font-semibold text-site-ink">{s.title}</h3>
            <p className="mt-1 text-[15px] leading-relaxed text-site-ink-muted">{s.text}</p>
          </li>
        ))}
      </ol>
    </section>
  );
}

function TopicCard({ topic, onAsk }: { topic: Topic; onAsk: (q: string) => void }) {
  return (
    <article className={cx('rounded-[24px] p-6 ring-1 ring-site-hairline', topic.tint)}>
      <div className="flex items-start gap-4">
        <span className="grid size-12 shrink-0 place-items-center rounded-[16px] bg-white/80 text-site-ink shadow-soft-sm">
          {topic.glyph}
        </span>
        <div>
          <h3 className="font-display text-[22px] leading-tight text-site-ink">{topic.title}</h3>
          <p className="mt-1 text-[14px] text-site-ink-muted">{topic.blurb}</p>
        </div>
      </div>
      <ul className="mt-5 space-y-1.5">
        {topic.questions.map((q) => (
          <li key={q}>
            <button
              onClick={() => onAsk(q)}
              className="group flex w-full items-center justify-between gap-3 rounded-[14px] bg-white/70 px-4 py-3 text-left text-[15px] text-site-ink transition-colors hover:bg-white"
            >
              <span>{q}</span>
              <span
                aria-hidden
                className="text-site-ink-faint transition-transform group-hover:translate-x-0.5 group-hover:text-site-tide"
              >
                ›
              </span>
            </button>
          </li>
        ))}
      </ul>
    </article>
  );
}

// ── glyphs ────────────────────────────────────────────────────────────────────

const G = {
  viewBox: '0 0 24 24',
  className: 'size-6',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.6,
  'aria-hidden': true,
} as const;

function GlobeGlyph() {
  return (
    <svg {...G}>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M3.5 12h17M12 3.5c2.5 2.6 2.5 14.4 0 17M12 3.5c-2.5 2.6-2.5 14.4 0 17" />
    </svg>
  );
}
function CandleGlyph() {
  return (
    <svg {...G} strokeLinecap="round">
      <path d="M6 4v16M12 3v18M18 6v12" />
      <rect x="4.5" y="8" width="3" height="7" rx="0.8" fill="currentColor" stroke="none" />
      <rect x="10.5" y="6" width="3" height="9" rx="0.8" />
      <rect x="16.5" y="9" width="3" height="5" rx="0.8" fill="currentColor" stroke="none" />
    </svg>
  );
}
function BuildingGlyph() {
  return (
    <svg {...G} strokeLinejoin="round">
      <path d="M4 20.5h16M6 20.5V8l6-4 6 4v12.5" />
      <path d="M9.5 11h1M13.5 11h1M9.5 14.5h1M13.5 14.5h1M11 20.5v-3h2v3" />
    </svg>
  );
}
function CoinGlyph() {
  return (
    <svg {...G}>
      <ellipse cx="12" cy="7" rx="7" ry="3" />
      <path d="M5 7v5c0 1.7 3.1 3 7 3s7-1.3 7-3V7M5 12v5c0 1.7 3.1 3 7 3s7-1.3 7-3v-5" />
    </svg>
  );
}
function MicGlyph() {
  return (
    <svg
      viewBox="0 0 24 24"
      className="size-5"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      aria-hidden
    >
      <rect x="9" y="3" width="6" height="11" rx="3" />
      <path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21" strokeLinecap="round" />
    </svg>
  );
}
