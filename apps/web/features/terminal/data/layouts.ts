'use client';

import {
  createWorkspace,
  PANEL_IDS,
  type Layout,
  type LinkColor,
  type PanelId,
  type PanelView,
  type Workspace,
} from '@kuber/core';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

/** Saved workspaces (LP): which panels show what, their links and the layout. No history. */

export interface SavedPanel extends PanelView {
  link: LinkColor | null;
}

export interface SavedLayout {
  id: string;
  name: string;
  description?: string;
  layout: Layout;
  panels: Record<PanelId, SavedPanel>;
  savedAt?: string;
}

export const MAX_SAVED = 30;

const sec = (ticker: string, market?: string) => ({
  ticker,
  ...(market ? { market: market as 'US' | 'IN' } : {}),
});

function preset(
  id: string,
  name: string,
  description: string,
  views: [SavedPanel, SavedPanel, SavedPanel, SavedPanel],
): SavedLayout {
  return {
    id,
    name,
    description,
    layout: '4',
    panels: { 1: views[0], 2: views[1], 3: views[2], 4: views[3] },
  };
}

const p = (fn: string, extra: Partial<SavedPanel> = {}): SavedPanel => ({
  fn,
  args: {},
  link: null,
  ...extra,
});

/** Ready-made layouts for common jobs. */
export const PRESETS: readonly SavedLayout[] = [
  preset(
    'research',
    'Company research',
    'Profile, chart, financials and news, linked: load a ticker in panel 1 and all four follow.',
    [
      p('DES', { security: sec('AAPL', 'US'), link: 'amber' }),
      p('GP', { security: sec('AAPL', 'US'), link: 'amber' }),
      p('FA', { security: sec('AAPL', 'US'), link: 'amber' }),
      p('CN', { security: sec('AAPL', 'US'), link: 'amber' }),
    ],
  ),
  preset(
    'morning',
    'Morning scan',
    'World markets, today’s movers, top stories and the US yield curve.',
    [p('WEI'), p('MOST'), p('TOP', { args: { topic: 'markets' } }), p('YC')],
  ),
  preset('india', 'India markets', 'Sector board, heatmap, screener and NIFTY chart.', [
    p('SECT'),
    p('IMAP'),
    p('EQS'),
    p('GP', { security: { ticker: 'NIFTY', assetClass: 'INDEX' } }),
  ]),
  preset('macro', 'Macro desk', 'Country statistics, yield curve, currencies and commodities.', [
    p('ECST'),
    p('YC'),
    p('WCRS'),
    p('GLCO'),
  ]),
  preset('crypto', 'Crypto', 'Crypto monitor, Bitcoin and Ether charts, and crypto news.', [
    p('CRYP'),
    p('GP', { security: { ticker: 'BTCUSD', assetClass: 'CRYPTO' } }),
    p('GP', { security: { ticker: 'ETHUSD', assetClass: 'CRYPTO' } }),
    p('NI', { args: { topic: 'crypto' } }),
  ]),
];

/** The parts of a workspace worth saving: views (without menu picks), links and layout. */
export function snapshot(ws: Workspace, name: string, id: string, now = new Date()): SavedLayout {
  const panels = {} as Record<PanelId, SavedPanel>;
  for (const pid of PANEL_IDS) {
    const panel = ws.panels[pid];
    const { menu: _menu, ...args } = panel.args;
    panels[pid] = {
      fn: panel.fn,
      args,
      link: panel.link,
      ...(panel.security ? { security: panel.security } : {}),
    };
  }
  return { id, name, layout: ws.layout, panels, savedAt: now.toISOString() };
}

/** A fresh workspace from a saved layout. */
export function restore(saved: SavedLayout): Workspace {
  const init: Partial<Record<PanelId, Partial<PanelView>>> = {};
  for (const pid of PANEL_IDS) {
    const v = saved.panels[pid];
    if (v)
      init[pid] = {
        fn: v.fn,
        args: { ...v.args },
        ...(v.security ? { security: v.security } : {}),
      };
  }
  const ws = createWorkspace(init);
  for (const pid of PANEL_IDS) {
    const v = saved.panels[pid];
    ws.panels[pid] = { ...ws.panels[pid], link: v ? v.link : null };
    if (v && !v.security) delete ws.panels[pid].security;
  }
  return { ...ws, layout: saved.layout, focused: 1 };
}

export function findLayout(all: readonly SavedLayout[], key: string): SavedLayout | undefined {
  const k = key.replace(/[_+]/g, ' ').trim().toLowerCase();
  return all.find((l) => l.id === k || l.name.toLowerCase() === k);
}

interface LayoutState {
  saved: SavedLayout[];
  save: (ws: Workspace, name: string) => SavedLayout | null;
  remove: (id: string) => void;
}

export const useLayouts = create<LayoutState>()(
  persist(
    (set, get) => ({
      saved: [],
      save: (ws, name) => {
        const clean = name.trim().slice(0, 40);
        if (!clean) return null;
        const { saved } = get();
        const existing = saved.find((l) => l.name.toLowerCase() === clean.toLowerCase());
        if (!existing && saved.length >= MAX_SAVED) return null;
        const id = existing?.id ?? `my-${Date.now().toString(36)}`;
        const layout = snapshot(ws, clean, id);
        set({
          saved: existing ? saved.map((l) => (l.id === id ? layout : l)) : [layout, ...saved],
        });
        return layout;
      },
      remove: (id) => set((s) => ({ saved: s.saved.filter((l) => l.id !== id) })),
    }),
    { name: 'kuber.layouts.v1', storage: createJSONStorage(() => localStorage), version: 1 },
  ),
);
