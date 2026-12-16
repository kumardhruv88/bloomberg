'use client';

import {
  streamAdvisor,
  type AdvisorEvent,
  type AdvisorHolding,
  type AdvisorPlan,
  type AdvisorProfile,
  type AdvisorResult,
  type Role,
} from '@/lib/api/advisor';
import { ApiError } from '@/lib/api/client';
import type { AiTrace } from '@/lib/api/trace';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

/**
 * Advisor state: the reader's profile and past reports are kept in this browser; the run in
 * progress (plan, team, tool feed) lives only in memory. `reduce` is pure so it is tested alone.
 */

export type AgentStatus = 'waiting' | 'running' | 'done' | 'failed';

export interface ToolTick {
  id: number;
  tool: string;
  label: string;
}

export interface Run {
  question: string;
  status: 'running' | 'done' | 'error';
  note: string | null;
  plan: AdvisorPlan | null;
  agents: Partial<Record<Role, AgentStatus>>;
  briefs: Partial<Record<Role, string>>;
  tools: ToolTick[];
  result: AdvisorResult | null;
  /** How the run was made; only for the live run, not kept with saved reports. */
  trace: AiTrace | null;
  error: string | null;
  startedAt: number;
}

export interface SavedReport {
  id: string;
  question: string;
  at: number;
  result: AdvisorResult;
}

export const MAX_SAVED = 8;
const MAX_TICKS = 40;

export function newRun(question: string, now = Date.now()): Run {
  return {
    question,
    status: 'running',
    note: null,
    plan: null,
    agents: {},
    briefs: {},
    tools: [],
    result: null,
    trace: null,
    error: null,
    startedAt: now,
  };
}

/** Applies one stream event to a run. */
export function reduce(run: Run, e: AdvisorEvent): Run {
  switch (e.event) {
    case 'note':
      return { ...run, note: e.data.text };
    case 'plan': {
      const agents: Run['agents'] = {};
      const briefs: Run['briefs'] = {};
      for (const s of e.data.specialists) {
        agents[s.role] = 'waiting';
        briefs[s.role] = s.brief;
      }
      return { ...run, plan: e.data, agents, briefs };
    }
    case 'agent':
      return {
        ...run,
        agents: { ...run.agents, [e.data.role]: e.data.status },
        briefs: e.data.brief ? { ...run.briefs, [e.data.role]: e.data.brief } : run.briefs,
      };
    case 'tool': {
      const id = (run.tools[0]?.id ?? 0) + 1;
      return {
        ...run,
        tools: [{ id, tool: e.data.tool, label: e.data.label }, ...run.tools].slice(0, MAX_TICKS),
      };
    }
    case 'report':
      return { ...run, status: 'done', result: e.data };
    case 'error':
      return { ...run, status: 'error', error: e.data.message };
    case 'trace':
      return { ...run, trace: e.data };
    case 'done':
      // A stream that ends with neither a report nor an error was cut off.
      return run.status === 'running'
        ? { ...run, status: 'error', error: 'The connection closed before the report was ready.' }
        : run;
  }
}

interface AdvisorState {
  profile: AdvisorProfile;
  usePortfolio: boolean;
  saved: SavedReport[];
  run: Run | null;
  setProfile: (patch: Partial<AdvisorProfile>) => void;
  setUsePortfolio: (on: boolean) => void;
  start: (question: string, holdings: AdvisorHolding[], base: 'INR' | 'USD') => Promise<void>;
  stop: () => void;
  open: (id: string) => void;
  forget: (id: string) => void;
  reset: () => void;
}

let controller: AbortController | null = null;

export const useAdvisor = create<AdvisorState>()(
  persist(
    (set, get) => ({
      profile: { risk: 'moderate', horizon_years: 10, currency: 'INR', country: 'IND' },
      usePortfolio: true,
      saved: [],
      run: null,
      setProfile: (patch) => set((s) => ({ profile: { ...s.profile, ...patch } })),
      setUsePortfolio: (on) => set({ usePortfolio: on }),
      start: async (question, holdings, base) => {
        const q = question.trim();
        if (q.length < 2 || get().run?.status === 'running') return;
        controller?.abort();
        const ctl = new AbortController();
        controller = ctl;
        set({ run: newRun(q) });
        const apply = (e: AdvisorEvent) => {
          if (controller !== ctl) return;
          set((s) => (s.run ? { run: reduce(s.run, e) } : s));
          if (e.event === 'report' && !e.data.refused) {
            const entry: SavedReport = {
              id: `${Date.now()}`,
              question: q,
              at: Date.now(),
              result: e.data,
            };
            set((s) => ({
              saved: [entry, ...s.saved.filter((r) => r.question !== q)].slice(0, MAX_SAVED),
            }));
          }
        };
        try {
          await streamAdvisor(
            { question: q, profile: get().profile, holdings, base },
            apply,
            ctl.signal,
          );
          apply({ event: 'done', data: {} });
        } catch (err) {
          if (ctl.signal.aborted) return;
          const message =
            err instanceof ApiError
              ? err.message
              : 'Could not reach the KUBER advisor. Check your connection and try again.';
          apply({ event: 'error', data: { message } });
        } finally {
          if (controller === ctl) controller = null;
        }
      },
      stop: () => {
        controller?.abort();
        controller = null;
        set((s) =>
          s.run?.status === 'running'
            ? { run: { ...s.run, status: 'error', error: 'Stopped.' } }
            : s,
        );
      },
      open: (id) => {
        const r = get().saved.find((x) => x.id === id);
        if (!r) return;
        controller?.abort();
        controller = null;
        set({ run: { ...newRun(r.question, r.at), status: 'done', result: r.result } });
      },
      forget: (id) => set((s) => ({ saved: s.saved.filter((r) => r.id !== id) })),
      reset: () => {
        controller?.abort();
        controller = null;
        set({ run: null });
      },
    }),
    {
      name: 'kuber.advisor.v1',
      version: 1,
      storage: createJSONStorage(() => localStorage),
      skipHydration: true,
      partialize: (s) => ({ profile: s.profile, usePortfolio: s.usePortfolio, saved: s.saved }),
    },
  ),
);

let restored = false;
/** Loads the saved profile and reports after mount, so the server render matches the first paint. */
export function restoreAdvisor(): void {
  if (restored) return;
  restored = true;
  void useAdvisor.persist.rehydrate();
}
