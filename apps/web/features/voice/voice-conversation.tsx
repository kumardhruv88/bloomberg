'use client';

import { Button, cx } from '@/features/site/ui';
import { useLayoutEffect, useRef, useState, type FormEvent } from 'react';
import type { CardModel } from './cards';
import type { Caption, VoiceStatus } from './live-session';
import { nearBottom, type TimelineKey } from './timeline';
import { VoiceCard } from './voice-cards';

const SUGGESTIONS = [
  'How is the Nifty doing today?',
  'Compare inflation in India and the US',
  'EMI on a ₹50 lakh home loan for 20 years',
  'भारत की GDP ग्रोथ कितनी है?',
];

const CHIP: Record<VoiceStatus, { text: string; dot: string } | null> = {
  idle: null,
  connecting: { text: 'Connecting', dot: 'bg-site-ink-faint animate-pulse' },
  listening: { text: 'Listening', dot: 'bg-site-tide animate-pulse' },
  thinking: { text: 'Reading the data', dot: 'bg-site-gold animate-pulse' },
  speaking: { text: 'Speaking', dot: 'bg-site-leaf animate-pulse' },
  ended: { text: 'Call ended', dot: 'bg-site-ink-faint' },
  error: { text: 'Call stopped', dot: 'bg-site-coral' },
};

/**
 * The right half of a call: everything said and everything KUBER read, in one scrolling
 * column, with a box to type into the call. It keeps itself scrolled to the newest line unless
 * the reader has scrolled up to look back.
 */
export function VoiceConversation({
  status,
  order,
  captions,
  cards,
  onSend,
}: {
  status: VoiceStatus;
  order: TimelineKey[];
  captions: Map<number, Caption>;
  cards: Map<string, CardModel>;
  onSend: (text: string) => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const pinned = useRef(true);
  const [typed, setTyped] = useState('');
  const connected = status === 'listening' || status === 'thinking' || status === 'speaking';
  const chip = CHIP[status];
  const lookups = cards.size;

  // Before paint, so a new line never flashes below the fold first.
  useLayoutEffect(() => {
    const el = box.current;
    if (el && pinned.current) el.scrollTop = el.scrollHeight;
  }, [order, captions, cards]);

  const send = (text: string) => {
    const t = text.trim();
    if (!t || !connected) return;
    onSend(t);
    pinned.current = true;
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    send(typed);
    setTyped('');
  };

  return (
    <section
      aria-label="Conversation"
      className="flex h-[72vh] min-h-[460px] flex-col overflow-hidden rounded-[28px] bg-white/70 shadow-soft-md ring-1 ring-site-hairline backdrop-blur lg:h-[calc(100dvh-9rem)] lg:max-h-[860px] lg:min-h-[560px]"
    >
      <header className="flex items-center justify-between gap-3 border-b border-site-hairline px-5 py-4 sm:px-6">
        <div className="min-w-0">
          <h2 className="font-display text-[22px] leading-tight text-site-ink">Conversation</h2>
          <p className="text-[13px] text-site-ink-muted">
            {lookups > 0
              ? `Live transcript, with the ${lookups === 1 ? 'figure' : `${lookups} lookups`} KUBER read`
              : 'Live transcript and the data behind each answer'}
          </p>
        </div>
        {chip && (
          <span className="inline-flex shrink-0 items-center gap-2 rounded-full bg-white px-3 py-1.5 text-[13px] text-site-ink ring-1 ring-site-hairline">
            <span aria-hidden className={cx('size-2 rounded-full', chip.dot)} />
            {chip.text}
          </span>
        )}
      </header>

      <div
        ref={box}
        onScroll={(e) => {
          pinned.current = nearBottom(e.currentTarget);
        }}
        className="flex-1 overflow-y-auto overscroll-contain px-4 py-5 sm:px-6"
      >
        {order.length === 0 ? (
          <Empty connected={connected} onPick={send} />
        ) : (
          <ol className="space-y-3" aria-label="Call transcript">
            {order.map((key) => {
              const [kind, id] = splitKey(key);
              if (kind === 'card') {
                const card = cards.get(id);
                return card ? (
                  <li key={key} className="pr-6 pl-9 sm:pr-16">
                    <p className="mb-1.5 text-[12px] font-medium text-site-leaf-deep">KUBER read</p>
                    <VoiceCard card={card} />
                  </li>
                ) : null;
              }
              const c = captions.get(Number(id));
              return c ? <Line key={key} caption={c} /> : null;
            })}
          </ol>
        )}
      </div>

      <form onSubmit={submit} className="flex gap-2 border-t border-site-hairline bg-white/60 p-3">
        <label htmlFor="voice-typed" className="sr-only">
          Type into the call
        </label>
        <input
          id="voice-typed"
          value={typed}
          disabled={!connected}
          onChange={(e) => setTyped(e.target.value)}
          maxLength={500}
          autoComplete="off"
          placeholder={connected ? 'Type instead of speaking' : 'Start a call to talk or type'}
          className="min-h-[44px] flex-1 rounded-[14px] bg-white px-3.5 text-[15px] text-site-ink ring-1 ring-site-hairline outline-none placeholder:text-site-ink-faint focus-visible:ring-2 focus-visible:ring-site-tide disabled:bg-site-surface"
        />
        <Button type="submit" variant="ink" size="md" disabled={!connected || !typed.trim()}>
          Send
        </Button>
      </form>
    </section>
  );
}

function splitKey(key: TimelineKey): ['caption' | 'card', string] {
  const i = key.indexOf(':');
  return [key.slice(0, i) as 'caption' | 'card', key.slice(i + 1)];
}

function Line({ caption: c }: { caption: Caption }) {
  if (c.role === 'note') {
    return (
      <li className="mx-auto w-fit max-w-[90%] rounded-full bg-site-gold-soft px-3.5 py-1.5 text-center text-[13px] text-site-ink">
        {c.text}
      </li>
    );
  }
  if (c.role === 'user') {
    return (
      <li className="flex justify-end">
        <p
          className={cx(
            'max-w-[82%] rounded-[20px] rounded-br-[6px] bg-site-ink px-4 py-2.5 text-[15px] leading-[1.55] text-white',
            !c.final && 'opacity-75',
          )}
        >
          <span className="sr-only">You: </span>
          {c.text}
        </p>
      </li>
    );
  }
  return (
    <li className="flex items-end gap-2.5">
      <span
        aria-hidden
        className="mb-1 grid size-7 shrink-0 place-items-center rounded-full bg-site-leaf-soft font-display text-[13px] text-site-leaf-deep ring-1 ring-site-leaf-line"
      >
        K
      </span>
      <p
        className={cx(
          'max-w-[86%] rounded-[20px] rounded-bl-[6px] bg-white px-4 py-3 font-display text-[17px] leading-[1.55] text-site-ink ring-1 ring-site-hairline',
          !c.final && 'text-site-ink/80',
        )}
      >
        <span className="sr-only">KUBER: </span>
        {c.text}
        {!c.final && (
          <span
            aria-hidden
            className="ml-1 inline-block h-[1em] w-[2px] translate-y-[2px] animate-pulse bg-site-leaf"
          />
        )}
      </p>
    </li>
  );
}

function Empty({ connected, onPick }: { connected: boolean; onPick: (q: string) => void }) {
  return (
    <div className="flex h-full flex-col items-center justify-center px-2 text-center">
      <p className="font-display text-[24px] leading-tight text-site-ink">
        {connected ? 'Go ahead, KUBER is listening' : 'Your conversation appears here'}
      </p>
      <p className="mt-2 max-w-[44ch] text-[15px] leading-relaxed text-site-ink-muted">
        {connected
          ? 'Ask out loud in any language, or tap a question to send it.'
          : 'Start a call and speak naturally. Every word is transcribed here, and the figures KUBER reads show up as cards beside its answer.'}
      </p>
      <ul className="mt-6 flex max-w-[520px] flex-wrap justify-center gap-2">
        {SUGGESTIONS.map((q) => (
          <li key={q}>
            {connected ? (
              <button
                type="button"
                onClick={() => onPick(q)}
                className="rounded-full bg-white px-3.5 py-2 text-[14px] text-site-ink ring-1 ring-site-hairline-strong transition-colors hover:text-site-tide hover:ring-site-tide"
              >
                {q}
              </button>
            ) : (
              <span className="inline-block rounded-full bg-white/70 px-3.5 py-2 text-[14px] text-site-ink-muted ring-1 ring-site-hairline">
                “{q}”
              </span>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
