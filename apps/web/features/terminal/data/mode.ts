'use client';

import { api } from '@/lib/api/client';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import type { DataMode } from './source';

export type DataPreference = 'auto' | DataMode;

interface ModeState {
  /** Effective mode; null while the API health check is in flight. */
  mode: DataMode | null;
  preference: DataPreference;
  apiVersion: string | null;
  /** Whether the last health check reached the API; null when not checked (sample preference). */
  reachable: boolean | null;
  setPreference: (p: DataPreference) => void;
  detect: () => Promise<void>;
}

export const useDataMode = create<ModeState>()(
  persist(
    (set, get) => ({
      mode: null,
      preference: 'auto',
      apiVersion: null,
      reachable: null,
      setPreference: (preference) => {
        set({ preference });
        void get().detect();
      },
      detect: async () => {
        const { preference } = get();
        if (preference === 'sample') {
          set({ mode: 'sample', reachable: null });
          return;
        }
        try {
          const health = await api.health(AbortSignal.timeout(2500));
          set({ mode: 'live', apiVersion: health.version, reachable: true });
        } catch {
          // API unreachable: 'auto' falls back to the offline sample universe (clearly
          // labelled in the UI); an explicit 'live' preference stays live and surfaces errors.
          set({
            mode: preference === 'live' ? 'live' : 'sample',
            apiVersion: null,
            reachable: false,
          });
        }
      },
    }),
    {
      name: 'kuber.datamode.v1',
      storage: createJSONStorage(() => localStorage),
      partialize: (s) => ({ preference: s.preference }),
    },
  ),
);
