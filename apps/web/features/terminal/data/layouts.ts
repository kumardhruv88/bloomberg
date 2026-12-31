'use client';

import {
  createWorkspace,
  LAYOUTS,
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
  /** Panels the layout does not list open with their default view. */
  panels: Partial<Record<PanelId, SavedPanel>>;
  savedAt?: string;
}

export const MAX_SAVED = 30;

const sec = (ticker: string, market?: string) => ({
  ticker,
  ...(market ? { market: market as 'US' | 'IN' } : {}),
});

function preset(id: string, name: string, description: string, views: SavedPanel[]): SavedLayout {
  const layout = LAYOUTS.find((l) => Number(l) === views.length);
  if (!layout) throw new Error(`No layout has ${views.length} panels`);
  const panels = Object.fromEntries(views.map((v, i) => [i + 1, v]));
  return { id, name, description, layout, panels };
}

const p = (fn: string, extra: Partial<SavedPanel> = {}): SavedPanel => ({
  fn,
  args: {},
  link: null,
  ...extra,
});

const index = (ticker: string) => ({ ticker, assetClass: 'INDEX' as const });
const coin = (ticker: string) => ({ ticker, assetClass: 'CRYPTO' as const });
/** One company followed by every panel through the amber link. */
const follow = (security: SavedPanel['security'], fns: string[]) =>
  fns.map((fn) => p(fn, { security, link: 'amber' }));

/** Ready-made desks for common jobs. */
export const PRESETS: readonly SavedLayout[] = [
  preset(
    'research',
    'Company research',
    'Eight linked panels on one company. Load a ticker in any of them and all follow.',
    follow(sec('AAPL', 'US'), ['DES', 'GP', 'FA', 'CN', 'ERN', 'RV', 'PERF', 'HDS']),
  ),
  preset('morning', 'Morning scan', 'World markets, movers, stories, rates and the calendar.', [
    p('WEI'),
    p('MOST'),
    p('TOP', { args: { topic: 'markets' } }),
    p('CMKT'),
    p('YC'),
    p('ECO'),
  ]),
  preset(
    'trading',
    'Trading desk',
    'Ranked ideas, then the view, chart, options and news of the one you pick.',
    [
      p('RANK', { link: 'amber' }),
      ...follow(sec('AAPL', 'US'), ['TSIG', 'GP', 'OVME', 'OMON', 'CN']),
    ],
  ),
  preset('india', 'India markets', 'Sensex and NIFTY companies, industries, heatmap and movers.', [
    p('MEMB'),
    p('INDS', { args: { country: 'IND' } }),
    p('GP', { security: index('NIFTY') }),
    p('IMAP'),
    p('SECT'),
    p('EQS'),
    p('MOST'),
    p('TRDE', { args: { country: 'IND' } }),
  ]),
  preset('macro', 'Macro desk', 'Rates, forecasts, currencies, commodities and the calendar.', [
    p('WB'),
    p('YC'),
    p('WEO'),
    p('ECST'),
    p('WCRS'),
    p('GLCO'),
    p('ECO'),
    p('CBNK'),
  ]),
  preset('options', 'Options', 'A chain, a position builder, volatility and the chart, linked.', [
    ...follow(sec('SPY', 'US'), ['OMON', 'OVME', 'VOLA', 'GP']),
  ]),
  preset('risk', 'Risk and history', 'How a security behaves: falls, seasons, beta and swings.', [
    ...follow(sec('AAPL', 'US'), ['PERF', 'SEAG', 'BETA', 'VOLA', 'COMP', 'TECH']),
  ]),
  preset('world', 'World economy', 'Markets, house prices, trade and forecasts by country.', [
    p('CMKT'),
    p('HPI'),
    p('TRDE'),
    p('WEO'),
    p('ECST'),
    p('NI', { args: { topic: 'world' } }),
  ]),
  preset('crypto', 'Crypto', 'Crypto monitor, Bitcoin and Ether charts, ranking and news.', [
    p('CRYP'),
    p('GP', { security: coin('BTCUSD') }),
    p('GP', { security: coin('ETHUSD') }),
    p('RANK', { args: { group: 'crypto' } }),
    p('SEAG', { security: coin('BTCUSD') }),
    p('NI', { args: { topic: 'crypto' } }),
  ]),
  preset('focus', 'Chart and news', 'Two linked panels with room to read.', [
    ...follow(sec('AAPL', 'US'), ['GP', 'CN']),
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
    if (!v) continue; // saved with fewer panels: the rest keep their defaults
    ws.panels[pid] = { ...ws.panels[pid], link: v.link };
    if (!v.security) delete ws.panels[pid].security;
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
