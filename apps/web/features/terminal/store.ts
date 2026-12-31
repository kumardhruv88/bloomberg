'use client';

import {
  createWorkspace,
  cycleLink,
  executeCommand,
  focusPanel,
  goBack,
  parseCommand,
  setLayout,
  upgradeWorkspace,
  visiblePanels,
  PANEL_IDS,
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
  /** The focused panel fills the screen; the others stay as they are behind it. */
  zoomed: boolean;
  toggleZoom: (id?: PanelId) => void;
  setUiScale: (scale: UiScale) => void;
  run: (id: PanelId, text: string) => void;
  back: (id: PanelId) => void;
  focus: (id: PanelId) => void;
  cycleLink: (id: PanelId) => void;
  setLayout: (layout: Layout) => void;
  setTheme: (theme: Theme) => void;
  reset: () => void;
  /** Replace every panel with a saved workspace (LP). */
  loadWorkspace: (ws: Workspace) => void;
}

export const useTerminal = create<TerminalState>()(
  persist(
    (set) => ({
      workspace: createWorkspace(),
      theme: 'ledger',
      uiScale: 'comfortable',
      zoomed: false,
      toggleZoom: (id) =>
        set((s) => ({
          zoomed: !s.zoomed,
          workspace: id ? focusPanel(s.workspace, id) : s.workspace,
        })),
      setUiScale: (uiScale) => set({ uiScale }),
      run: (id, text) =>
        set((s) => ({ workspace: executeCommand(s.workspace, id, parseCommand(text)) })),
      back: (id) => set((s) => ({ workspace: goBack(s.workspace, id) })),
      focus: (id) => set((s) => ({ workspace: focusPanel(s.workspace, id) })),
      cycleLink: (id) => set((s) => ({ workspace: cycleLink(s.workspace, id) })),
      setLayout: (layout) =>
        set((s) => ({ zoomed: false, workspace: setLayout(s.workspace, layout) })),
      setTheme: (theme) => set({ theme }),
      reset: () => set({ zoomed: false, workspace: createWorkspace() }),
      loadWorkspace: (workspace) => set({ zoomed: false, workspace }),
    }),
    {
      name: 'kuber.workspace.v1',
      // v0 had four panels at most. Its four-panel screens open as six, with their panels kept.
      version: 1,
      migrate: (stored, version) => {
        const s = (stored ?? {}) as Partial<TerminalState>;
        const ws = upgradeWorkspace(s.workspace) ?? createWorkspace();
        const layout = version === 0 && ws.layout === '4' ? '6' : ws.layout;
        return { ...s, workspace: { ...ws, layout } } as TerminalState;
      },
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

/**
 * Where "open elsewhere" sends a command from panel `from`: the first other visible panel with the
 * same link colour, else the first other visible panel, else `from` itself (single layout).
 */
export function targetPanel(from: PanelId): PanelId {
  const { workspace } = useTerminal.getState();
  const visible = visiblePanels(workspace.layout);
  const link = workspace.panels[from].link;
  const linked = link
    ? PANEL_IDS.find(
        (id) => id !== from && visible.includes(id) && workspace.panels[id].link === link,
      )
    : undefined;
  return linked ?? visible.find((id) => id !== from) ?? from;
}
