'use client';

import { Button, Select, cx } from '@/features/site/ui';
import { VOICE_LANGUAGES, VOICE_NAMES } from '@/lib/api/voice';
import { useCallback, useEffect, useRef, useState } from 'react';
import { cardFor, type CardModel, type ToolEvent } from './cards';
import { LiveVoice, voiceSupported, type Caption, type VoiceStatus } from './live-session';
import { VoiceCards } from './voice-cards';
import { VoiceDial } from './voice-dial';

const STATUS_TEXT: Record<VoiceStatus, string> = {
  idle: 'Ready when you are',
  connecting: 'Connecting',
  listening: 'Listening',
  thinking: 'Reading the data',
  speaking: 'Speaking',
  ended: 'Call ended',
  error: 'Call stopped',
};

const LANGUAGE_KEY = 'kuber.voice.language';
const VOICE_KEY = 'kuber.voice.name';
const MAX_CARDS = 12;

const IDLE_SPECTRUM = { input: null, output: null };

export function VoicePanel() {
  const [status, setStatus] = useState<VoiceStatus>('idle');
  const [detail, setDetail] = useState<string | null>(null);
  const [captions, setCaptions] = useState<Caption[]>([]);
  const [cards, setCards] = useState<CardModel[]>([]);
  const [language, setLanguage] = useState('en-IN');
  const [voice, setVoice] = useState('Kore');
  const [supported, setSupported] = useState(true);
  const [typed, setTyped] = useState('');
  const live = useRef<LiveVoice | null>(null);
  const logEnd = useRef<HTMLDivElement>(null);
  const inCall =
    status === 'connecting' ||
    status === 'listening' ||
    status === 'thinking' ||
    status === 'speaking';

  useEffect(() => {
    setSupported(voiceSupported());
    setLanguage(localStorage.getItem(LANGUAGE_KEY) ?? 'en-IN');
    setVoice(localStorage.getItem(VOICE_KEY) ?? 'Kore');
    return () => live.current?.stop();
  }, []);

  useEffect(() => {
    if (captions.length) logEnd.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [captions]);

  const spectrum = useCallback(() => live.current?.spectrum() ?? IDLE_SPECTRUM, []);

  const onTool = (e: ToolEvent) =>
    setCards((list) => {
      const card = cardFor(e);
      const rest = list.filter((c) => c.id !== card.id);
      return [card, ...rest].slice(0, MAX_CARDS);
    });

  const start = () => {
    setDetail(null);
    setCaptions([]);
    setCards([]);
    const session = new LiveVoice(language, voice, {
      status: (s, d) => {
        setStatus(s);
        if (d) setDetail(d);
      },
      caption: (c) =>
        setCaptions((list) => {
          const i = list.findIndex((x) => x.id === c.id);
          if (i === -1) return [...list, c].slice(-60);
          const next = list.slice();
          next[i] = c;
          return next;
        }),
      tool: onTool,
    });
    live.current = session;
    void session.start();
  };

  const end = () => {
    live.current?.stop();
    live.current = null;
  };

  if (!supported) {
    return (
      <p className="mt-8 rounded-[16px] bg-site-gold-soft px-4 py-3 text-[15px] text-site-ink">
        Voice calls need a browser with microphone and audio worklet support: current Chrome, Edge,
        Safari or Firefox.
      </p>
    );
  }

  return (
    <section
      aria-label="Talk to KUBER"
      className="grid gap-6 pt-8 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] lg:gap-8"
    >
      <div>
        <div className="rounded-[28px] bg-white/70 px-5 pt-6 pb-6 shadow-soft-md ring-1 ring-site-hairline backdrop-blur sm:px-8">
          <VoiceDial spectrum={spectrum} status={status} label={STATUS_TEXT[status]} />
          <Legend />
          {detail && (status === 'error' || status === 'ended') && (
            <p
              role="alert"
              className="mx-auto mt-3 max-w-[440px] text-center text-[15px] text-site-coral"
            >
              {detail}
            </p>
          )}
          <div className="mt-5 flex flex-wrap items-end justify-center gap-3">
            <Select
              label="Language"
              value={language}
              disabled={inCall}
              onChange={(e) => {
                setLanguage(e.target.value);
                localStorage.setItem(LANGUAGE_KEY, e.target.value);
              }}
              options={VOICE_LANGUAGES}
              className="w-[190px]"
            />
            <Select
              label="Voice"
              value={voice}
              disabled={inCall}
              onChange={(e) => {
                setVoice(e.target.value);
                localStorage.setItem(VOICE_KEY, e.target.value);
              }}
              options={VOICE_NAMES.map((v) => ({ value: v, label: v }))}
              className="w-[130px]"
            />
            {inCall ? (
              <Button variant="white" size="md" onClick={end} className="min-w-[128px]">
                End call
              </Button>
            ) : (
              <Button variant="ink" size="md" onClick={start} className="min-w-[128px]">
                {status === 'ended' || status === 'error' ? 'Call again' : 'Start a call'}
              </Button>
            )}
          </div>
          <p className="mx-auto mt-4 max-w-[480px] text-center text-[13px] leading-relaxed text-site-ink-faint">
            Speak any language and KUBER answers in it. Talk over it to interrupt. Finance only, 10
            minutes a call, and KUBER keeps no recording.
          </p>
        </div>

        {captions.length > 0 && (
          <ol className="mt-6 space-y-3 px-1" aria-label="Call transcript">
            {captions.map((c) => (
              <li
                key={c.id}
                className={cx(
                  'text-[16px] leading-[1.6]',
                  c.role === 'user' && 'text-site-ink-muted',
                  c.role === 'agent' && 'font-display text-[18px] text-site-ink',
                  c.role === 'note' &&
                    'rounded-[12px] bg-site-gold-soft px-3 py-2 text-[14px] text-site-ink',
                  !c.final && 'opacity-70',
                )}
              >
                {c.role === 'user' && (
                  <span className="mr-2 text-[12.5px] font-semibold text-site-tide">You</span>
                )}
                {c.role === 'agent' && (
                  <span className="mr-2 font-sans text-[12.5px] font-semibold text-site-leaf-deep">
                    KUBER
                  </span>
                )}
                {c.text}
              </li>
            ))}
            <div ref={logEnd} />
          </ol>
        )}

        {inCall && status !== 'connecting' && (
          <form
            className="mt-5 flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              live.current?.sendText(typed);
              setTyped('');
            }}
          >
            <label htmlFor="voice-typed" className="sr-only">
              Type instead of speaking
            </label>
            <input
              id="voice-typed"
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
              maxLength={500}
              placeholder="Or type during the call"
              className="min-h-[44px] flex-1 rounded-[12px] bg-site-surface px-3.5 text-[15px] text-site-ink ring-1 ring-site-hairline outline-none focus-visible:ring-2 focus-visible:ring-site-tide"
            />
            <Button type="submit" variant="white" size="md" disabled={!typed.trim()}>
              Send
            </Button>
          </form>
        )}
      </div>

      <aside aria-label="What KUBER is reading" className="lg:sticky lg:top-24 lg:self-start">
        <h2 className="mb-3 font-display text-[22px] text-site-ink">What KUBER is reading</h2>
        <VoiceCards cards={cards} />
      </aside>
    </section>
  );
}

function Legend() {
  return (
    <p className="mt-1 flex justify-center gap-5 text-[13px] text-site-ink-muted">
      <span className="inline-flex items-center gap-1.5">
        <span aria-hidden className="h-[3px] w-4 rounded-full bg-site-tide" />
        Your voice
      </span>
      <span className="inline-flex items-center gap-1.5">
        <span aria-hidden className="h-[3px] w-4 rounded-full bg-site-leaf" />
        KUBER
      </span>
    </p>
  );
}
