'use client';

import { Button, Container, PageHeader } from '@/features/site/ui';
import type { AskCitation } from '@/lib/api/ask';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { AnswerBody, citationTitle } from './answer-view';
import { stopAsk, useAsk, type Turn } from './thread';

const THREAD = 'site';
const EMPTY: Turn[] = [];

const STARTERS = [
  'Is Vietnam’s economy getting riskier?',
  'Which countries have the highest inflation right now?',
  'Compare growth, inflation and debt in India and Indonesia',
  'How have world stock markets done this year?',
  'What is happening to gold prices?',
  'How has TCS done over the last year?',
];

function terminalHref(command: string): string {
  return `/terminal?cmd=${encodeURIComponent(command)}`;
}

export function AskPage() {
  const turns = useAsk((s) => s.threads[THREAD] ?? EMPTY);
  const send = useAsk((s) => s.send);
  const clear = useAsk((s) => s.clear);
  const [draft, setDraft] = useState('');
  const endRef = useRef<HTMLDivElement>(null);
  const pending = turns.some((t) => t.status === 'pending');

  // /ask?q=... (from other pages) asks straight away, once.
  useEffect(() => {
    const q = new URLSearchParams(window.location.search).get('q');
    if (q) {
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

  return (
    <>
      <PageHeader
        eyebrow="Ask KUBER"
        title="Ask about any economy or market"
        lede="Answers come from KUBER’s own data on 217 economies, markets and companies. Every figure links to the source it came from, and any figure that cannot be matched to the data is flagged."
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            submit(draft);
          }}
          className="mx-auto mt-8 flex w-full max-w-[720px] items-end gap-2 rounded-[22px] border border-site-hairline bg-white/90 p-2 shadow-soft-md backdrop-blur"
        >
          <label htmlFor="ask-question" className="sr-only">
            Your question
          </label>
          <textarea
            id="ask-question"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                submit(draft);
              }
            }}
            rows={2}
            maxLength={1000}
            placeholder="For example: how does Mexico’s inflation compare with Brazil’s?"
            className="min-h-[52px] flex-1 resize-none bg-transparent px-3 py-2 text-[16px] leading-snug text-site-ink placeholder:text-site-ink-faint focus:outline-none"
          />
          {pending ? (
            <Button variant="white" size="md" onClick={() => stopAsk(THREAD)}>
              Stop
            </Button>
          ) : (
            <Button type="submit" variant="ink" size="md" disabled={draft.trim().length < 2}>
              Ask
            </Button>
          )}
        </form>
      </PageHeader>

      <Container size="content" className="pb-24">
        <div className="mx-auto max-w-[720px]">
          {turns.length === 0 ? (
            <section aria-labelledby="starters" className="pt-10">
              <h2 id="starters" className="font-display text-[22px] text-site-ink">
                Try one of these
              </h2>
              <ul className="mt-4 grid gap-2 sm:grid-cols-2">
                {STARTERS.map((s) => (
                  <li key={s}>
                    <button
                      onClick={() => submit(s)}
                      className="h-full w-full rounded-[16px] border border-site-hairline bg-white px-4 py-3 text-left text-[15px] text-site-ink transition-colors hover:border-site-leaf-line hover:bg-site-leaf-soft focus-visible:outline-2 focus-visible:outline-site-tide"
                    >
                      {s}
                    </button>
                  </li>
                ))}
              </ul>
              <p className="mt-6 text-[14px] leading-relaxed text-site-ink-muted">
                Ask KUBER explains data; it does not give investment advice. It can be wrong, so
                check the linked sources before relying on a figure. See{' '}
                <Link href="/methodology" className="link-slide text-site-tide">
                  how KUBER works
                </Link>
                .
              </p>
            </section>
          ) : (
            <div className="pt-8" aria-live="polite">
              {turns.map((t) => (
                <SiteTurn key={t.id} turn={t} onRetry={() => submit(t.question)} />
              ))}
              <div ref={endRef} />
              {!pending && (
                <div className="mt-6 flex justify-center">
                  <Button variant="ghost" size="sm" onClick={() => clear(THREAD)}>
                    Start a new conversation
                  </Button>
                </div>
              )}
            </div>
          )}
        </div>
      </Container>
    </>
  );
}

function SiteTurn({ turn, onRetry }: { turn: Turn; onRetry: () => void }) {
  const r = turn.result;
  return (
    <article className="border-b border-site-hairline py-7 last:border-b-0">
      <h2 className="font-display text-[22px] leading-snug text-site-ink">{turn.question}</h2>
      {turn.status === 'pending' && (
        <p className="mt-3 animate-pulse text-[15px] text-site-ink-muted">
          Reading KUBER data and checking the figures…
        </p>
      )}
      {turn.status === 'error' && (
        <p role="alert" className="mt-3 text-[15px] text-site-coral">
          {turn.error}{' '}
          <button onClick={onRetry} className="underline underline-offset-2">
            Ask again
          </button>
        </p>
      )}
      {r && (
        <>
          <AnswerBody
            answer={r.answer}
            citations={r.citations}
            className="mt-3 space-y-3 text-[16px] leading-[1.65] text-site-ink"
            renderCite={(c, n) => <CiteMark citation={c} n={n} />}
          />
          {r.unsupported.length > 0 && (
            <p className="mt-4 rounded-[12px] bg-site-gold-soft px-3 py-2 text-[14px] text-site-ink">
              These figures could not be matched to KUBER data, so treat them with care:{' '}
              {r.unsupported.join(', ')}.
            </p>
          )}
          {r.actions.length > 0 && (
            <div className="mt-4 flex flex-wrap gap-2">
              {r.actions.map((a) => (
                <Link
                  key={a.command}
                  href={terminalHref(a.command)}
                  className="rounded-full border border-site-hairline-strong bg-white px-3.5 py-1.5 text-[14px] text-site-ink transition-colors hover:border-site-tide hover:text-site-tide"
                >
                  {a.label}
                </Link>
              ))}
            </div>
          )}
          {r.citations.length > 0 && (
            <ol className="mt-5 space-y-1 text-[13px] text-site-ink-muted">
              {r.citations.map((c, i) => (
                <li key={c.id} id={`src-${c.id}`} className="flex gap-2">
                  <span className="w-4 shrink-0 text-right tabular-nums">{i + 1}.</span>
                  <span>
                    {c.label}
                    {c.source && ` · ${c.source}`}
                    {c.as_of && ` · as of ${c.as_of.slice(0, 10)}`}
                    {c.command && (
                      <>
                        {' · '}
                        <Link href={terminalHref(c.command)} className="link-slide text-site-tide">
                          open in terminal
                        </Link>
                      </>
                    )}
                  </span>
                </li>
              ))}
            </ol>
          )}
          <p className="mt-3 text-[12px] text-site-ink-faint">
            Answered by {r.provider} ({r.model}) from KUBER data. Not investment advice.
          </p>
        </>
      )}
    </article>
  );
}

function CiteMark({ citation, n }: { citation: AskCitation; n: number }) {
  return (
    <sup className="mx-0.5">
      <a
        href={`#src-${citation.id}`}
        title={citationTitle(citation)}
        aria-label={`Source ${n}: ${citationTitle(citation)}`}
        className="rounded-[4px] bg-site-tide-soft px-1 text-[11px] font-semibold text-site-tide no-underline hover:bg-site-tide hover:text-white"
      >
        {n}
      </a>
    </sup>
  );
}
