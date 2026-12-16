'use client';

import { ask, type AskAnswer } from '@/lib/api/ask';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { errorMessage } from '@/features/ask/thread';

/**
 * Agents (AGNT) and their notes (NOTE). An agent is a standing question that Ask KUBER answers
 * on a schedule while the terminal is open; each answer lands in the notes inbox with its
 * sources. Everything is kept in this browser: there is no server-side scheduler.
 */

export type AgentKind = 'morning' | 'watchlist' | 'portfolio' | 'macro' | 'custom';
export type Schedule = 'manual' | 'daily' | 'every4h';

export interface Agent {
  id: string;
  kind: AgentKind;
  name: string;
  /** Only for custom agents; presets build their question from live context. */
  prompt: string;
  schedule: Schedule;
  /** Local time for daily runs, "HH:MM". */
  time: string;
  enabled: boolean;
  lastRunAt: string | null;
}

export interface Note {
  id: string;
  agentId: string;
  agentName: string;
  createdAt: string;
  question: string;
  status: 'done' | 'error';
  result?: AskAnswer;
  error?: string;
  read: boolean;
}

export interface AgentContext {
  watchlist: string[];
  holdings: string[];
}

export const MAX_NOTES = 60;
export const MAX_AGENTS = 12;
/** Symbols named in one question; Ask takes 1,000 characters. */
const MAX_SYMBOLS = 15;

export const SCHEDULE_TEXT: Record<Schedule, string> = {
  manual: 'Only when I run it',
  daily: 'Every day at',
  every4h: 'Every 4 hours',
};

export const PRESET_AGENTS: Agent[] = [
  {
    id: 'morning',
    kind: 'morning',
    name: 'Morning note',
    prompt: '',
    schedule: 'daily',
    time: '08:30',
    enabled: true,
    lastRunAt: null,
  },
  {
    id: 'watchlist',
    kind: 'watchlist',
    name: 'Watchlist digest',
    prompt: '',
    schedule: 'daily',
    time: '16:00',
    enabled: false,
    lastRunAt: null,
  },
  {
    id: 'portfolio',
    kind: 'portfolio',
    name: 'Portfolio check',
    prompt: '',
    schedule: 'manual',
    time: '17:00',
    enabled: false,
    lastRunAt: null,
  },
  {
    id: 'macro',
    kind: 'macro',
    name: 'Macro wrap',
    prompt: '',
    schedule: 'manual',
    time: '18:00',
    enabled: false,
    lastRunAt: null,
  },
];

export const KIND_TEXT: Record<AgentKind, string> = {
  morning: 'World markets, the biggest movers in India and the US, and what to watch today.',
  watchlist:
    'How the symbols on your first watchlist moved, and the news behind the biggest moves.',
  portfolio: 'Your holdings: the day’s biggest contributors and anything that needs attention.',
  macro: 'Policy rates, the dollar, oil and gold, and what changed.',
  custom: 'Your own standing question.',
};

function list(symbols: string[]): string {
  const shown = symbols.slice(0, MAX_SYMBOLS);
  const more = symbols.length - shown.length;
  return shown.join(', ') + (more > 0 ? ` and ${more} more` : '');
}

/** The question an agent asks now, or null when it has nothing to ask about. */
export function buildQuestion(agent: Agent, ctx: AgentContext): string | null {
  switch (agent.kind) {
    case 'morning':
      return (
        'Write a short morning note: how world markets closed, the biggest movers in India and ' +
        'the US, and two or three things to watch today. Use headings and bullet points.'
      );
    case 'watchlist':
      if (ctx.watchlist.length === 0) return null;
      return (
        `Digest for my watchlist: ${list(ctx.watchlist)}. Give each symbol's latest move in a ` +
        'line, then explain the two biggest moves with recent news.'
      );
    case 'portfolio':
      if (ctx.holdings.length === 0) return null;
      return (
        `I hold ${list(ctx.holdings)}. Which of these moved most in the latest session, is ` +
        'there news or an upcoming earnings date I should know about, and what stands out?'
      );
    case 'macro':
      return (
        'Macro wrap: where are the main central bank policy rates, how have the US dollar, ' +
        'Brent crude and gold moved recently, and what is the most important change?'
      );
    case 'custom': {
      const q = agent.prompt.trim();
      return q.length >= 2 ? q.slice(0, 1000) : null;
    }
  }
}

/** Whether a scheduled agent should run at `now` (local time). */
export function isDue(agent: Agent, now: Date): boolean {
  if (!agent.enabled || agent.schedule === 'manual') return false;
  const last = agent.lastRunAt ? new Date(agent.lastRunAt) : null;
  if (agent.schedule === 'every4h') return !last || now.getTime() - last.getTime() >= 4 * 3600_000;
  const [h, m] = agent.time.split(':').map(Number);
  const slot = new Date(now);
  slot.setHours(h ?? 8, m ?? 0, 0, 0);
  return now >= slot && (!last || last < slot);
}

export function noteTitle(note: Note): string {
  const d = new Date(note.createdAt);
  return `${note.agentName}, ${d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })} ${d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}`;
}

// ── Store ────────────────────────────────────────────────────────────────────

interface AgentState {
  agents: Agent[];
  notes: Note[];
  /** Agent ids with a run in flight (not persisted). */
  running: string[];
  update: (id: string, patch: Partial<Omit<Agent, 'id' | 'kind'>>) => void;
  addCustom: (name: string, prompt: string) => string | null;
  remove: (id: string) => void;
  markRead: (id: string, read?: boolean) => void;
  markAllRead: () => void;
  deleteNote: (id: string) => void;
  clearNotes: () => void;
  run: (id: string, ctx: AgentContext) => Promise<void>;
}

let seq = 0;
const uid = (prefix: string) => `${prefix}-${Date.now().toString(36)}-${(seq++).toString(36)}`;

export const useAgents = create<AgentState>()(
  persist(
    (set, get) => ({
      agents: PRESET_AGENTS,
      notes: [],
      running: [],
      update: (id, patch) =>
        set((s) => ({ agents: s.agents.map((a) => (a.id === id ? { ...a, ...patch } : a)) })),
      addCustom: (name, prompt) => {
        if (get().agents.length >= MAX_AGENTS) return null;
        const id = uid('agent');
        const agent: Agent = {
          id,
          kind: 'custom',
          name: name.trim().slice(0, 40) || 'My agent',
          prompt: prompt.trim().slice(0, 1000),
          schedule: 'manual',
          time: '09:00',
          enabled: true,
          lastRunAt: null,
        };
        set((s) => ({ agents: [...s.agents, agent] }));
        return id;
      },
      remove: (id) => set((s) => ({ agents: s.agents.filter((a) => a.id !== id) })),
      markRead: (id, read = true) =>
        set((s) => ({ notes: s.notes.map((n) => (n.id === id ? { ...n, read } : n)) })),
      markAllRead: () => set((s) => ({ notes: s.notes.map((n) => ({ ...n, read: true })) })),
      deleteNote: (id) => set((s) => ({ notes: s.notes.filter((n) => n.id !== id) })),
      clearNotes: () => set({ notes: [] }),
      run: async (id, ctx) => {
        const agent = get().agents.find((a) => a.id === id);
        if (!agent || get().running.includes(id)) return;
        const question = buildQuestion(agent, ctx);
        const now = new Date().toISOString();
        // Record the attempt first, so a failing agent is not retried every minute.
        get().update(id, { lastRunAt: now });
        const base = {
          id: uid('note'),
          agentId: agent.id,
          agentName: agent.name,
          createdAt: now,
          read: false,
        };
        if (!question) {
          const why =
            agent.kind === 'portfolio'
              ? 'Your portfolio is empty. Add holdings in PRTU.'
              : agent.kind === 'watchlist'
                ? 'Your first watchlist is empty. Add symbols in W.'
                : 'This agent has no question. Edit it in AGNT.';
          set((s) => ({
            notes: [
              { ...base, question: '', status: 'error' as const, error: why },
              ...s.notes,
            ].slice(0, MAX_NOTES),
          }));
          return;
        }
        set((s) => ({ running: [...s.running, id] }));
        let note: Note;
        try {
          const res = await ask(question, [], { function: 'AGNT' });
          note = { ...base, question, status: 'done', result: res.data };
        } catch (err) {
          note = { ...base, question, status: 'error', error: errorMessage(err) };
        }
        set((s) => ({
          notes: [note, ...s.notes].slice(0, MAX_NOTES),
          running: s.running.filter((r) => r !== id),
        }));
      },
    }),
    {
      name: 'kuber.agents.v1',
      storage: createJSONStorage(() => localStorage),
      version: 1,
      partialize: (s) => ({ agents: s.agents, notes: s.notes }),
    },
  ),
);
