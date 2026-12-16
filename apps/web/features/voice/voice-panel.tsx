'use client';

import { Button, Select, cx } from '@/features/site/ui';
import { VOICE_LANGUAGES, VOICE_NAMES } from '@/lib/api/voice';
import { useEffect, useRef, useState } from 'react';
import { LiveVoice, voiceSupported, type Caption, type VoiceStatus } from './live-session';

const STATUS_TEXT: Record<VoiceStatus, string> = {
  idle: 'Start a call and ask out loud',
  connecting: 'Connecting…',
  listening: 'Listening',
  thinking: 'Looking at the data…',
  speaking: 'KUBER is speaking',
  ended: 'Call ended',
  error: 'The call stopped',
};

const TOOL_TEXT: Record<string, string> = {
  get_quotes: 'Checking prices',
  get_price_history: 'Reading price history',
  search_securities: 'Finding the security',
  get_company: 'Reading the company profile',
  get_financials: 'Reading the financials',
  get_country: 'Reading country data',
  get_country_outlook: 'Reading the IMF outlook',
  get_world_markets: 'Checking world markets',
  get_policy_rates: 'Checking central bank rates',
  get_fx: 'Checking currencies',
  get_commodities: 'Checking commodities',
  get_crypto: 'Checking crypto',
  search_news: 'Searching the news',
  calculate: 'Working it out',
};

const LANGUAGE_KEY = 'kuber.voice.language';
const VOICE_KEY = 'kuber.voice.name';

export function VoicePanel() {
  const [status, setStatus] = useState<VoiceStatus>('idle');
  const [detail, setDetail] = useState<string | null>(null);
  const [tool, setTool] = useState<string | null>(null);
  const [captions, setCaptions] = useState<Caption[]>([]);
  const [language, setLanguage] = useState('en-IN');
  const [voice, setVoice] = useState('Kore');
  const [supported, setSupported] = useState(true);
  const [typed, setTyped] = useState('');
  const live = useRef<LiveVoice | null>(null);
  const orb = useRef<HTMLDivElement>(null);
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

  // Drive the orb from audio levels each frame, without re-rendering React.
  useEffect(() => {
    if (!inCall) return;
    let frame = 0;
    let inSmooth = 0;
    let outSmooth = 0;
    const tick = () => {
      const lv = live.current?.levels() ?? { input: 0, output: 0 };
      inSmooth += (Math.min(1, lv.input * 6) - inSmooth) * 0.25;
      outSmooth += (Math.min(1, lv.output * 5) - outSmooth) * 0.3;
      orb.current?.style.setProperty('--in', inSmooth.toFixed(3));
      orb.current?.style.setProperty('--out', outSmooth.toFixed(3));
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(frame);
      orb.current?.style.setProperty('--in', '0');
      orb.current?.style.setProperty('--out', '0');
    };
  }, [inCall]);

  useEffect(() => {
    logEnd.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [captions]);

  const start = () => {
    setDetail(null);
    setTool(null);
    setCaptions([]);
    const session = new LiveVoice(language, voice, {
      status: (s, d) => {
        setStatus(s);
        if (d) setDetail(d);
        if (s !== 'thinking') setTool(null);
      },
      caption: (c) =>
        setCaptions((list) => {
          const i = list.findIndex((x) => x.id === c.id);
          if (i === -1) return [...list, c].slice(-60);
          const next = list.slice();
          next[i] = c;
          return next;
        }),
      tool: (name) => setTool(TOOL_TEXT[name] ?? 'Reading KUBER data'),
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
      <p className="rounded-[16px] bg-site-gold-soft px-4 py-3 text-[15px] text-site-ink">
        Voice calls need a browser with microphone and audio worklet support, such as current
        Chrome, Edge, Safari or Firefox.
      </p>
    );
  }

  return (
    <section aria-label="Talk to KUBER" className="pt-8">
      <div className="flex flex-col items-center text-center">
        <div
          ref={orb}
          aria-hidden
          data-state={status}
          className="voice-orb relative grid size-[184px] place-items-center"
        >
          <span className="voice-orb__halo" />
          <span className="voice-orb__disc" />
        </div>
        <p
          role="status"
          aria-live="polite"
          className="mt-5 font-display text-[26px] leading-tight text-site-ink"
        >
          {tool && status === 'thinking' ? `${tool}…` : STATUS_TEXT[status]}
        </p>
        {detail && (status === 'error' || status === 'ended') && (
          <p role="alert" className="mt-2 max-w-[460px] text-[15px] text-site-coral">
            {detail}
          </p>
        )}

        <div className="mt-6 flex flex-wrap items-end justify-center gap-3">
          <Select
            label="Language"
            value={language}
            disabled={inCall}
            onChange={(e) => {
              setLanguage(e.target.value);
              localStorage.setItem(LANGUAGE_KEY, e.target.value);
            }}
            options={VOICE_LANGUAGES}
            className="w-[200px] text-left"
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
            className="w-[140px] text-left"
          />
          {inCall ? (
            <Button variant="white" size="md" onClick={end} className="min-w-[132px]">
              End call
            </Button>
          ) : (
            <Button variant="ink" size="md" onClick={start} className="min-w-[132px]">
              {status === 'ended' || status === 'error' ? 'Call again' : 'Start a call'}
            </Button>
          )}
        </div>
        <p className="mt-3 max-w-[520px] text-[13px] leading-relaxed text-site-ink-faint">
          Speak in any language; KUBER answers in yours. Talk over it to interrupt. Calls cover
          finance only, end after 10 minutes, and are not recorded by KUBER.
        </p>
      </div>

      {captions.length > 0 && (
        <ol className="mt-8 space-y-3" aria-label="Call transcript">
          {captions.map((c) => (
            <li
              key={c.id}
              className={cx(
                'text-[16px] leading-[1.6]',
                c.role === 'user' && 'text-site-ink-muted',
                c.role === 'agent' && 'text-site-ink',
                c.role === 'note' &&
                  'rounded-[12px] bg-site-gold-soft px-3 py-2 text-[14px] text-site-ink',
                !c.final && 'opacity-70',
              )}
            >
              {c.role !== 'note' && (
                <span className="mr-2 text-[12.5px] font-semibold text-site-ink-faint">
                  {c.role === 'user' ? 'You' : 'KUBER'}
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
          className="mt-6 flex gap-2"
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
            placeholder="Or type here during the call"
            className="min-h-[44px] flex-1 rounded-[12px] bg-site-surface px-3.5 text-[15px] text-site-ink ring-1 ring-site-hairline outline-none focus-visible:ring-2 focus-visible:ring-site-tide"
          />
          <Button type="submit" variant="white" size="md" disabled={!typed.trim()}>
            Send
          </Button>
        </form>
      )}
    </section>
  );
}
