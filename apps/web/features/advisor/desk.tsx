'use client';

import { cx } from '@/features/site/ui';
import type { Role } from '@/lib/api/advisor';
import { useEffect, useState, type ReactNode } from 'react';
import type { AgentStatus, Run } from './store';

/**
 * The desk: KUBER's seven specialists and the lead advisor. At rest it explains the team; during a
 * run each seat lights up as its specialist works, and the tool feed shows what they are reading.
 */

interface Seat {
  role: Role;
  name: string;
  area: string;
  glyph: ReactNode;
  tint: string;
}

export const SEATS: Seat[] = [
  {
    role: 'market',
    name: 'Markets',
    area: 'Prices, returns, currencies, gold and crypto',
    glyph: <path d="M3 17l5-6 4 3 6-8 3 3" />,
    tint: 'text-site-tide bg-site-tide-soft',
  },
  {
    role: 'fundamentals',
    name: 'Companies',
    area: 'Financials, earnings, valuation and peers',
    glyph: <path d="M4 20h16M6 20V9l6-4 6 4v11M10 13h4M10 16h4" />,
    tint: 'text-site-ink bg-site-ink/[0.06]',
  },
  {
    role: 'trading',
    name: 'Trading',
    area: 'Which stocks and industries look strong, and when',
    glyph: <path d="M7 4v3M7 15v5M5 7h4v8H5zM17 4v5M17 17v3M15 9h4v8h-4z" />,
    tint: 'text-site-tide bg-site-tide-soft',
  },
  {
    role: 'macro',
    name: 'Economies',
    area: 'Growth, inflation, policy rates and stress',
    glyph: (
      <>
        <circle cx="12" cy="12" r="8" />
        <path d="M4 12h16M12 4c2.4 2.5 2.4 13.5 0 16M12 4c-2.4 2.5-2.4 13.5 0 16" />
      </>
    ),
    tint: 'text-site-leaf bg-site-leaf-soft',
  },
  {
    role: 'news',
    name: 'News',
    area: 'What happened, and whether it matters',
    glyph: <path d="M5 5h11v14H7a2 2 0 0 1-2-2V5zM16 9h3v8a2 2 0 0 1-2 2M8 9h5M8 12h5M8 15h3" />,
    tint: 'text-site-gold bg-site-gold-soft',
  },
  {
    role: 'portfolio',
    name: 'Your portfolio',
    area: 'Value, weights, concentration and drawdown',
    glyph: (
      <>
        <circle cx="12" cy="12" r="8" />
        <path d="M12 4v8l6 5" />
      </>
    ),
    tint: 'text-site-tide bg-site-sky/50',
  },
  {
    role: 'planner',
    name: 'Planning',
    area: 'Goals, SIPs, retirement and asset mix',
    glyph: <path d="M5 19V9M10 19V5M15 19v-7M20 19v-4M3 19h18" />,
    tint: 'text-site-leaf-deep bg-site-leaf-soft',
  },
];

export const SEAT_NAME: Record<Role, string> = Object.fromEntries(
  SEATS.map((s) => [s.role, s.name]),
) as Record<Role, string>;

const STATUS_TEXT: Record<AgentStatus, string> = {
  waiting: 'Queued',
  running: 'Researching',
  done: 'Findings in',
  failed: 'Could not finish',
};

export function leadStatus(run: Run | null): 'idle' | 'waiting' | 'writing' | 'done' | 'error' {
  if (!run) return 'idle';
  if (run.status === 'done') return 'done';
  if (run.status === 'error') return 'error';
  const states = Object.values(run.agents);
  if (states.length && states.every((s) => s === 'done' || s === 'failed')) return 'writing';
  return 'waiting';
}

export function Desk({ run, compact = false }: { run: Run | null; compact?: boolean }) {
  const lead = leadStatus(run);
  const live = run?.status === 'running';
  const planned = run?.plan ? new Set(Object.keys(run.agents)) : null;
  return (
    <div
      className={cx(
        'rounded-[28px] bg-white/70 p-3 shadow-soft-lg ring-1 ring-site-hairline backdrop-blur-md',
        compact ? 'sm:p-3' : 'sm:p-4',
      )}
    >
      <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3" aria-label="The research team">
        {SEATS.map((s) => {
          const status = run?.agents[s.role];
          const benched = !!planned && !planned.has(s.role);
          return (
            <li
              key={s.role}
              className={cx(
                'relative rounded-[20px] bg-white p-3.5 ring-1 transition-[opacity,box-shadow] duration-500',
                status === 'running'
                  ? 'shadow-soft-md ring-site-leaf-line'
                  : status === 'failed'
                    ? 'ring-site-coral/40'
                    : 'ring-site-hairline',
                benched && 'opacity-40',
              )}
            >
              <div className="flex items-center gap-2.5">
                <span
                  className={cx(
                    'relative grid size-9 shrink-0 place-items-center rounded-[12px]',
                    s.tint,
                  )}
                >
                  <svg
                    viewBox="0 0 24 24"
                    className="size-[18px]"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.7"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden
                  >
                    {s.glyph}
                  </svg>
                  {status === 'running' && (
                    <span
                      aria-hidden
                      className="advisor-seat-ring absolute -inset-1 rounded-[15px] ring-2 ring-site-leaf-bright"
                    />
                  )}
                </span>
                <span className="min-w-0">
                  <span className="block truncate text-[14px] font-semibold text-site-ink">
                    {s.name}
                  </span>
                  <span
                    className={cx(
                      'block text-[12px]',
                      status === 'failed'
                        ? 'text-site-coral'
                        : status === 'done'
                          ? 'text-site-leaf'
                          : 'text-site-ink-faint',
                    )}
                  >
                    {status ? STATUS_TEXT[status] : benched ? 'Not needed' : 'Specialist'}
                  </span>
                </span>
              </div>
              {!compact && (
                <p className="mt-2.5 line-clamp-2 text-[12.5px] leading-snug text-site-ink-muted">
                  {(status && run?.briefs[s.role]) || s.area}
                </p>
              )}
            </li>
          );
        })}
      </ul>
      <div
        className={cx(
          'mt-2 flex items-center gap-3 rounded-[20px] px-4 py-3 transition-colors duration-500',
          lead === 'writing' || lead === 'done' ? 'bg-site-ink text-white' : 'bg-site-ink/[0.05]',
        )}
      >
        <span
          className={cx(
            'grid size-9 shrink-0 place-items-center rounded-full font-display text-[17px]',
            lead === 'writing' || lead === 'done'
              ? 'bg-white text-site-ink'
              : 'bg-white text-site-ink-muted',
          )}
          aria-hidden
        >
          K
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-[14px] font-semibold">Lead advisor</span>
          <span
            className={cx(
              'block text-[12.5px]',
              lead === 'writing' || lead === 'done' ? 'text-white/70' : 'text-site-ink-muted',
            )}
            aria-live="polite"
          >
            {
              {
                idle: 'Reads every finding, checks the figures and writes your report',
                waiting: run?.plan ? 'Waiting for the specialists' : 'Deciding who to ask',
                writing: 'Writing your report and checking every figure',
                done: 'Report ready',
                error: 'Stopped',
              }[lead]
            }
          </span>
        </span>
        {live && <Elapsed since={run.startedAt} />}
      </div>
    </div>
  );
}

function Elapsed({ since }: { since: number }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, []);
  const s = Math.max(0, Math.round((now - since) / 1000));
  return (
    <span className="text-[13px] text-site-ink-muted tabular-nums" aria-hidden>
      {Math.floor(s / 60)}:{String(s % 60).padStart(2, '0')}
    </span>
  );
}

/** What the team is reading, newest first. */
export function ToolFeed({ run }: { run: Run }) {
  if (!run.tools.length) {
    return (
      <p className="text-[14px] text-site-ink-muted">
        {run.plan ? 'The specialists are starting their research…' : 'Planning the research…'}
      </p>
    );
  }
  return (
    <ol className="space-y-1.5" aria-label="Data the team has read">
      {run.tools.slice(0, 10).map((t, i) => (
        <li
          key={t.id}
          className={cx(
            'flex items-center gap-2.5 rounded-[14px] bg-white/80 px-3.5 py-2 text-[14px] ring-1 ring-site-hairline',
            i === 0 && 'voice-card-new',
          )}
        >
          <span aria-hidden className="size-1.5 shrink-0 rounded-full bg-site-leaf" />
          <span className="min-w-0 flex-1 truncate text-site-ink">{t.label}</span>
        </li>
      ))}
    </ol>
  );
}
