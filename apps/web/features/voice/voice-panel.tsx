'use client';

import { Button, Select } from '@/features/site/ui';
import { VOICE_LANGUAGES, VOICE_NAMES } from '@/lib/api/voice';
import { useCallback, useEffect, useRef, useState } from 'react';
import { cardFor, type CardModel, type ToolEvent } from './cards';
import { LiveVoice, voiceSupported, type Caption, type VoiceStatus } from './live-session';
import { addToTimeline, captionKey, cardKey, type TimelineKey } from './timeline';
import { VoiceConversation } from './voice-conversation';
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

const IDLE_SPECTRUM = { input: null, output: null };

export function VoicePanel() {
  const [status, setStatus] = useState<VoiceStatus>('idle');
  const [detail, setDetail] = useState<string | null>(null);
  const [captions, setCaptions] = useState<Map<number, Caption>>(() => new Map());
  const [cards, setCards] = useState<Map<string, CardModel>>(() => new Map());
  const [order, setOrder] = useState<TimelineKey[]>([]);
  const [language, setLanguage] = useState('en-IN');
  const [voice, setVoice] = useState('Kore');
  const [supported, setSupported] = useState(true);
  const live = useRef<LiveVoice | null>(null);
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

  const spectrum = useCallback(() => live.current?.spectrum() ?? IDLE_SPECTRUM, []);

  const onTool = (e: ToolEvent) => {
    const card = cardFor(e);
    setCards((m) => new Map(m).set(card.id, card));
    setOrder((o) => addToTimeline(o, cardKey(card.id)));
  };

  const onCaption = (c: Caption) => {
    setCaptions((m) => new Map(m).set(c.id, c));
    setOrder((o) => addToTimeline(o, captionKey(c.id)));
  };

  const start = () => {
    setDetail(null);
    setCaptions(new Map());
    setCards(new Map());
    setOrder([]);
    const session = new LiveVoice(language, voice, {
      status: (s, d) => {
        setStatus(s);
        if (d) setDetail(d);
      },
      caption: onCaption,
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
      className="grid gap-6 pt-8 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:items-start lg:gap-8"
    >
      <div className="rounded-[28px] bg-white/70 px-5 pt-6 pb-6 shadow-soft-md ring-1 ring-site-hairline backdrop-blur sm:px-8 lg:sticky lg:top-28">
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
            className="w-[180px]"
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
            className="w-[120px]"
          />
        </div>
        <div className="mt-4 flex justify-center">
          {inCall ? (
            <Button variant="white" size="md" onClick={end} className="min-w-[180px]">
              End call
            </Button>
          ) : (
            <Button variant="ink" size="md" onClick={start} className="min-w-[180px]">
              {status === 'ended' || status === 'error' ? 'Call again' : 'Start a call'}
            </Button>
          )}
        </div>
        <p className="mx-auto mt-4 max-w-[420px] text-center text-[13px] leading-relaxed text-site-ink-faint">
          Speak any language and KUBER answers in it. Talk over it to interrupt. Finance only, 10
          minutes a call, and KUBER keeps no recording.
        </p>
      </div>

      <VoiceConversation
        status={status}
        order={order}
        captions={captions}
        cards={cards}
        onSend={(text) => live.current?.sendText(text)}
      />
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
