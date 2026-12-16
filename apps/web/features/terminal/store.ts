'use client';

import {
  createWorkspace,
  cycleLink,
  executeCommand,
  focusPanel,
  goBack,
  parseCommand,
  setLayout,
  type Layout,
  type PanelId,
  type Workspace,
} from '@kuber/core';
import type { Theme } from '@kuber/ui';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

/** Terminal text size. Every size in the terminal is rem-based and follows the root size. */
export const UI_SCALES = {
  compact: { label: 'Compact', px: 16 },
  comfortable: { label: 'Comfortable', px: 18 },
  large: { label: 'Large', px: 20 },
} as const;
export type UiScale = keyof typeof UI_SCALES;

interface TerminalState {
  workspace: Workspace;
  theme: Theme;
  uiScale: UiScale;
  setUiScale: (scale: UiScale) => void;
  run: (id: PanelId, text: string) => void;
  back: (id: PanelId) => void;
  focus: (id: PanelId) => void;
  cycleLink: (id: PanelId) => void;
  setLayout: (layout: Layout) => void;
  setTheme: (theme: Theme) => void;
  reset: () => void;
}

export const useTerminal = create<TerminalState>()(
  persist(
    (set) => ({
      workspace: createWorkspace(),
      theme: 'ledger',
      uiScale: 'comfortable',
      setUiScale: (uiScale) => set({ uiScale }),
      run: (id, text) =>
        set((s) => ({ workspace: executeCommand(s.workspace, id, parseCommand(text)) })),
      back: (id) => set((s) => ({ workspace: goBack(s.workspace, id) })),
      focus: (id) => set((s) => ({ workspace: focusPanel(s.workspace, id) })),
      cycleLink: (id) => set((s) => ({ workspace: cycleLink(s.workspace, id) })),
      setLayout: (layout) => set((s) => ({ workspace: setLayout(s.workspace, layout) })),
      setTheme: (theme) => set({ theme }),
      reset: () => set({ workspace: createWorkspace() }),
    }),
    {
      name: 'kuber.workspace.v1',
      storage: createJSONStorage(() => localStorage),
      partialize: (s) => ({ workspace: s.workspace, theme: s.theme, uiScale: s.uiScale }),
    },
  ),
);

/** Registry of panel command inputs so global hotkeys can focus them. */
export const commandInputs = new Map<PanelId, HTMLInputElement>();

export function focusCommandInput(id: PanelId) {
  const el = commandInputs.get(id);
  el?.focus();
  el?.select();
}
