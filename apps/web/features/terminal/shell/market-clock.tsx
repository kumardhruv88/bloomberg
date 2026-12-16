'use client';

import { useEffect, useState } from 'react';

interface Session {
  code: string;
  tz: string;
  open: [number, number];
  close: [number, number];
}

const SESSIONS: Session[] = [
  { code: 'NY', tz: 'America/New_York', open: [9, 30], close: [16, 0] },
  { code: 'LDN', tz: 'Europe/London', open: [8, 0], close: [16, 30] },
  { code: 'MUM', tz: 'Asia/Kolkata', open: [9, 15], close: [15, 30] },
];

function localParts(now: Date, tz: string) {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: tz,
    hour: '2-digit',
    minute: '2-digit',
    weekday: 'short',
    hourCycle: 'h23',
  }).formatToParts(now);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '';
  return { hour: Number(get('hour')), minute: Number(get('minute')), weekday: get('weekday') };
}

/** Regular-session status only; exchange holidays come with the calendar service. */
export function isOpen(now: Date, s: Session): boolean {
  const { hour, minute, weekday } = localParts(now, s.tz);
  if (weekday === 'Sat' || weekday === 'Sun') return false;
  const mins = hour * 60 + minute;
  return mins >= s.open[0] * 60 + s.open[1] && mins < s.close[0] * 60 + s.close[1];
}

export function MarketClocks() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 15_000);
    return () => clearInterval(t);
  }, []);

  return (
    <div className="flex items-center gap-4 font-mono text-[0.6875rem]">
      {SESSIONS.map((s) => {
        const { hour, minute } = localParts(now, s.tz);
        const open = isOpen(now, s);
        return (
          <span
            key={s.code}
            className="flex items-center gap-1.5"
            title={`${s.code} ${open ? 'open' : 'closed'} (regular session)`}
          >
            <span
              className={`h-1.5 w-1.5 rounded-full ${open ? 'bg-up' : 'border border-chrome-muted'}`}
              aria-hidden
            />
            <span className="text-chrome-muted">{s.code}</span>
            <span className="tabular text-chrome-text">
              {String(hour).padStart(2, '0')}:{String(minute).padStart(2, '0')}
            </span>
          </span>
        );
      })}
    </div>
  );
}
