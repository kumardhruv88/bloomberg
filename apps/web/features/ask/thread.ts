'use client';

import { ApiError } from '@/lib/api/client';
import { ask, type AskAnswer, type AskContext, type AskTurn } from '@/lib/api/ask';
import { create } from 'zustand';
import { plainAnswer } from './answer';

/** Turns kept per thread, and how many go back to the model as history. */
const MAX_TURNS = 40;
const HISTORY_TURNS = 6;

export interface Turn {
  id: number;
  question: string;
  status: 'pending' | 'done' | 'error';
  result?: AskAnswer;
  error?: string;
}

interface AskState {
  threads: Record<string, Turn[]>;
  send: (thread: string, question: string, context?: AskContext) => Promise<void>;
  clear: (thread: string) => void;
}

let nextId = 1;
const controllers = new Map<string, AbortController>();

export function errorMessage(err: unknown): string {
  if (err instanceof ApiError) {
    if (err.status === 503)
      return 'Ask KUBER is not set up on this server. Add a GROQ_API_KEY or GEMINI_API_KEY to .env and restart the API.';
    if (err.status === 429) return err.message;
    return err.message || `The request failed (${err.status}).`;
  }
  if (err instanceof DOMException && err.name === 'AbortError') return 'Stopped.';
  return 'Could not reach the KUBER API. Check that it is running, then try again.';
}

function historyOf(turns: Turn[]): AskTurn[] {
  const out: AskTurn[] = [];
  for (const t of turns.filter((x) => x.status === 'done').slice(-HISTORY_TURNS)) {
    out.push({ role: 'user', content: t.question });
    out.push({ role: 'assistant', content: plainAnswer(t.result!.answer) });
  }
  return out;
}

/** Conversations live in memory, keyed by thread ("terminal-1", "site"), so a panel can leave and return. */
export const useAsk = create<AskState>()((set, get) => ({
  threads: {},
  send: async (thread, question, context) => {
    const q = question.trim();
    if (q.length < 2) return;
    const prior = get().threads[thread] ?? [];
    if (prior.some((t) => t.status === 'pending')) return;
    const id = nextId++;
    const history = historyOf(prior);
    set((s) => ({
      threads: {
        ...s.threads,
        [thread]: [...prior, { id, question: q, status: 'pending' as const }].slice(-MAX_TURNS),
      },
    }));
    const controller = new AbortController();
    controllers.set(thread, controller);
    const update = (patch: Partial<Turn>) =>
      set((s) => ({
        threads: {
          ...s.threads,
          [thread]: (s.threads[thread] ?? []).map((t) => (t.id === id ? { ...t, ...patch } : t)),
        },
      }));
    try {
      const res = await ask(q, history, context, controller.signal);
      update({ status: 'done', result: res.data });
    } catch (err) {
      update({ status: 'error', error: errorMessage(err) });
    } finally {
      if (controllers.get(thread) === controller) controllers.delete(thread);
    }
  },
  clear: (thread) => {
    controllers.get(thread)?.abort();
    set((s) => ({ threads: { ...s.threads, [thread]: [] } }));
  },
}));

export function stopAsk(thread: string) {
  controllers.get(thread)?.abort();
}
