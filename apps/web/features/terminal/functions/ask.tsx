'use client';

import { AnswerBody, citationTitle } from '@/features/ask/answer-view';
import { restoreAskHistory, stopAsk, useAsk, type Turn } from '@/features/ask/thread';
import { traceHeadline } from '@/lib/api/trace';
import type { AskAnswer, AskContext } from '@/lib/api/ask';
import { getFunction, type PanelState, type PanelView } from '@kuber/core';
import { useEffect, useRef, useState } from 'react';
import { useDataMode } from '../data/mode';
import { targetPanel, useTerminal } from '../store';
import { ViewFooter, ViewMessage } from './ui';

const EMPTY: Turn[] = [];

function secRef(view: { security?: PanelView['security'] }): string | undefined {
  const s = view.security;
  return s ? [s.ticker, s.market].filter(Boolean).join(' ') : undefined;
}

function suggestions(sec?: string): string[] {
  const general = [
    'Is Vietnam’s economy getting riskier?',
    'Which countries have the highest inflation?',
    'How are world stock markets doing this month?',
    'Compare growth in India and China',
  ];
  return sec
    ? [
        `How has ${sec} done over the last year?`,
        `What do ${sec}'s latest financials show?`,
        ...general.slice(0, 2),
      ]
    : general;
}

/** The ASK conversation for one panel. `autoQuestion` is sent once when the view opens. */
function AskThread({ panel, autoQuestion }: { panel: PanelState; autoQuestion?: string }) {
  const thread = `terminal-${panel.id}`;
  const turns = useAsk((s) => s.threads[thread] ?? EMPTY);
  const send = useAsk((s) => s.send);
  const clear = useAsk((s) => s.clear);
  const run = useTerminal((s) => s.run);
  const [draft, setDraft] = useState('');
  const endRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const pending = turns.some((t) => t.status === 'pending');
  const sec = secRef(panel);
  const previous = panel.history.at(-1);
  const context: AskContext = {
    ...(sec ? { security: sec } : {}),
    ...(previous && previous.fn !== 'ASK' ? { function: previous.fn } : {}),
  };

  useEffect(() => {
    restoreAskHistory();
    if (autoQuestion) void send(thread, autoQuestion, context);
    // Only when the view opens with a question: re-sending on every render would loop.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: 'end' });
  }, [turns.length, pending]);

  const submit = (q: string) => {
    if (!q.trim() || pending) return;
    void send(thread, q, context);
    setDraft('');
  };
  const open = (command: string) => {
    // Trading tools point at a website page rather than a terminal function.
    if (command.startsWith('/')) window.open(command, '_blank', 'noopener');
    else run(targetPanel(panel.id), command);
  };

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="min-h-0 flex-1 overflow-auto px-3 py-2 text-[0.8125rem]" aria-live="polite">
        {turns.length === 0 && (
          <div className="max-w-xl py-2">
            <p className="font-semibold text-text">Ask KUBER</p>
            <p className="mt-1 text-text-2">
              Ask about any company, market or economy in KUBER. Answers use KUBER’s own data, and
              each figure links to its source. Not investment advice.
            </p>
            <div className="mt-3 flex flex-wrap gap-1.5">
              {suggestions(sec).map((s) => (
                <button
                  key={s}
                  onClick={() => submit(s)}
                  className="rounded-sm border border-line px-2 py-1 text-left text-[0.75rem] hover:border-amber-500 hover:bg-amber-50"
                >
                  {s}
                </button>
              ))}
            </div>
          </div>
        )}
        {turns.map((t) => (
          <TurnView key={t.id} turn={t} onOpen={open} onRetry={() => submit(t.question)} />
        ))}
        <div ref={endRef} />
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          submit(draft);
        }}
        className="flex shrink-0 items-end gap-2 border-t border-line bg-surface px-3 py-2"
      >
        <label htmlFor={`ask-${panel.id}`} className="sr-only">
          Ask KUBER a question
        </label>
        <textarea
          id={`ask-${panel.id}`}
          ref={inputRef}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              submit(draft);
            }
          }}
          rows={1}
          maxLength={1000}
          placeholder={
            sec ? `Ask about ${sec} or anything else…` : 'Ask about a company, market or country…'
          }
          className="max-h-24 min-h-[1.75rem] flex-1 resize-none rounded-sm border border-line bg-surface-2 px-2 py-1 text-[0.8125rem] focus:border-amber-500 focus:outline-none"
        />
        {pending ? (
          <button
            type="button"
            onClick={() => stopAsk(thread)}
            className="h-7 rounded-sm border border-line px-2.5 text-[0.75rem] font-semibold hover:bg-surface-2"
          >
            Stop
          </button>
        ) : (
          <button
            type="submit"
            disabled={draft.trim().length < 2}
            className="h-7 rounded-sm bg-blue-600 px-2.5 text-[0.75rem] font-semibold text-white disabled:opacity-40"
          >
            Ask
          </button>
        )}
        {turns.length > 0 && !pending && (
          <button
            type="button"
            onClick={() => clear(thread)}
            title="Start a new conversation"
            className="h-7 px-1.5 text-[0.75rem] text-text-3 hover:text-text"
          >
            New
          </button>
        )}
      </form>
      <ViewFooter
        source="KUBER API via Ask KUBER"
        note="AI-generated from KUBER data · check cited sources · not investment advice"
      />
    </div>
  );
}

function TurnView({
  turn,
  onOpen,
  onRetry,
}: {
  turn: Turn;
  onOpen: (command: string) => void;
  onRetry: () => void;
}) {
  const r = turn.result;
  return (
    <div className="border-b border-line py-2.5 last:border-b-0">
      <p className="font-semibold text-text">{turn.question}</p>
      {turn.status === 'pending' && (
        <p className="mt-1.5 animate-pulse text-text-3">Reading KUBER data…</p>
      )}
      {turn.status === 'error' && (
        <p role="alert" className="mt-1.5 text-down">
          {turn.error}{' '}
          <button onClick={onRetry} className="underline underline-offset-2">
            Ask again
          </button>
        </p>
      )}
      {r && <AnswerResult result={r} onOpen={onOpen} className="mt-1.5" />}
    </div>
  );
}

/** An answer with numbered sources, unmatched-figure warning and follow-up actions. */
export function AnswerResult({
  result: r,
  onOpen,
  className,
}: {
  result: AskAnswer;
  onOpen: (command: string) => void;
  className?: string;
}) {
  return (
    <div className={className}>
      <AnswerBody
        answer={r.answer}
        citations={r.citations}
        className="space-y-1.5 leading-relaxed text-text"
        renderCite={(c, n) => (
          <button
            onClick={() => c.command && onOpen(c.command)}
            title={citationTitle(c) + (c.command ? ` · opens ${c.command}` : '')}
            aria-label={`Source ${n}: ${citationTitle(c)}`}
            className="mx-0.5 inline-flex h-4 min-w-4 items-center justify-center rounded-sm bg-amber-200 px-1 align-text-top font-mono text-[0.625rem] font-bold text-amber-text hover:bg-amber-500 hover:text-ink-900"
          >
            {n}
          </button>
        )}
      />
      {r.unsupported.length > 0 && (
        <p className="mt-1.5 text-[0.75rem] text-warn">
          Not matched to KUBER data: {r.unsupported.join(', ')}. Treat these figures with care.
        </p>
      )}
      {(r.actions.length > 0 || r.citations.length > 0) && (
        <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[0.6875rem]">
          {r.actions.map((a) => (
            <button
              key={a.command}
              onClick={() => onOpen(a.command)}
              className="rounded-sm border border-blue-600 px-1.5 py-0.5 font-semibold text-blue-600 hover:bg-blue-600 hover:text-white"
            >
              {a.label}
            </button>
          ))}
          {r.citations.length > 0 && (
            <span className="text-text-3">
              Sources:{' '}
              {r.citations.map((c, i) => (
                <span key={c.id}>
                  {i > 0 && ' · '}
                  {i + 1} {c.label}
                </span>
              ))}
            </span>
          )}
        </div>
      )}
      {r.trace && (
        <p
          className="mt-1.5 font-mono text-[0.625rem] text-text-3"
          title={`Models: ${r.trace.totals.models.join(', ') || 'none'}`}
        >
          {r.model} · {traceHeadline(r.trace)}
        </p>
      )}
    </div>
  );
}

function useLive(): boolean | null {
  const mode = useDataMode((s) => s.mode);
  const reachable = useDataMode((s) => s.reachable);
  if (mode === null) return null;
  return mode === 'live' && reachable !== false;
}

function NeedsApi() {
  return (
    <ViewMessage>
      Ask KUBER answers from the KUBER API, which is not reachable. Start the API (see README), and
      the terminal switches over by itself.
    </ViewMessage>
  );
}

export function AskView({ panel }: { panel: PanelState }) {
  const live = useLive();
  if (live === false) return <NeedsApi />;
  const q = panel.args.q?.replace(/[_+]/g, ' ');
  return <AskThread panel={panel} {...(q ? { autoQuestion: q } : {})} />;
}

/** The question SUMM asks about the view this panel showed before it. */
export function summaryQuestion(view: PanelView): string {
  const sec = secRef(view);
  const country = view.args.country?.toUpperCase();
  switch (view.fn) {
    case 'DES':
    case 'Q':
      return `Give a short overview of ${sec}: what it does, its valuation and how the stock has done.`;
    case 'FA':
      return `Summarise ${sec}'s financial statements: revenue, profit and cash-flow trends.`;
    case 'GP':
    case 'HP':
    case 'TECH':
      return `Summarise how ${sec} has traded over the last year: return, range and volatility.`;
    case 'CN':
      return `Summarise the latest news about ${sec}.`;
    case 'ERN':
      return `Summarise ${sec}'s recent earnings and surprises.`;
    case 'RV':
      return `How does ${sec} compare with its peers?`;
    case 'ECST':
      return country
        ? `Summarise the economy of ${country}: growth, inflation, debt and risks.`
        : 'Which economies are growing fastest, and which have the highest inflation?';
    case 'WEI':
      return 'Summarise how world stock markets have done: leaders and laggards.';
    case 'MOST':
      return 'Summarise the biggest market movers today.';
    case 'CRYP':
      return 'Summarise the crypto market: biggest coins and recent moves.';
    case 'GLCO':
      return 'Summarise gold and silver prices and recent moves.';
    case 'WCRS':
      return 'Summarise how major currencies are moving against the US dollar.';
    case 'TOP':
    case 'N':
    case 'NI':
      return 'Summarise the most important market and economic news right now.';
    default: {
      const name = getFunction(view.fn)?.name ?? view.fn;
      return sec ? `Summarise ${name} for ${sec}.` : `Summarise ${name}.`;
    }
  }
}

export function SummView({ panel }: { panel: PanelState }) {
  const live = useLive();
  const previous = [...panel.history].reverse().find((v) => v.fn !== 'SUMM' && v.fn !== 'ASK');
  if (live === false) return <NeedsApi />;
  if (!previous)
    return (
      <ViewMessage>
        SUMM summarises the view this panel showed before it. Open a view first (for example TCS IN
        FA), then type SUMM.
      </ViewMessage>
    );
  return <AskThread panel={panel} autoQuestion={summaryQuestion(previous)} />;
}
