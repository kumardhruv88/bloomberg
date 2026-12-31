/**
 * Workspace engine — pure state transitions for the multi-panel terminal.
 * The UI dispatches parsed commands here; no React, no I/O.
 */
import { getFunction } from './functions';
import type { ParsedCommand, SecurityRef } from './parser';

export const LINK_COLORS = ['amber', 'blue', 'green', 'violet'] as const;
export type LinkColor = (typeof LINK_COLORS)[number];

export type PanelId = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8;
export const PANEL_IDS: readonly PanelId[] = [1, 2, 3, 4, 5, 6, 7, 8];

/** How many panels are on screen. Hidden panels keep their view. */
export const LAYOUTS = ['1', '2', '4', '6', '8'] as const;
export type Layout = (typeof LAYOUTS)[number];

export interface PanelView {
  security?: SecurityRef;
  fn: string;
  args: Record<string, string>;
}

export interface PanelState extends PanelView {
  id: PanelId;
  link: LinkColor | null;
  history: PanelView[];
  error?: string;
}

export interface Workspace {
  layout: Layout;
  focused: PanelId;
  panels: Record<PanelId, PanelState>;
}

const MAX_HISTORY = 50;

/** Default function when a security is loaded without one (docs/03). */
export function defaultFunctionFor(sec: SecurityRef): string {
  const cls = sec.assetClass ?? 'EQUITY';
  return cls === 'EQUITY' || cls === 'ETF' ? 'DES' : 'GP';
}

export function createWorkspace(init?: Partial<Record<PanelId, Partial<PanelView>>>): Workspace {
  const defaults: Record<PanelId, PanelView> = {
    1: { fn: 'DES', security: { ticker: 'AAPL', market: 'US' }, args: {} },
    2: { fn: 'GP', security: { ticker: 'AAPL', market: 'US' }, args: {} },
    3: { fn: 'TOP', args: {} },
    4: { fn: 'W', args: {} },
    5: { fn: 'CMKT', args: {} },
    6: { fn: 'YC', args: {} },
    7: { fn: 'MOST', args: {} },
    8: { fn: 'GLCO', args: {} },
  };
  const panels = {} as Record<PanelId, PanelState>;
  for (const id of PANEL_IDS) {
    const view = { ...defaults[id], ...init?.[id] };
    panels[id] = {
      id,
      fn: view.fn ?? 'HELP',
      args: view.args ?? {},
      ...(view.security ? { security: view.security } : {}),
      link: id === 1 || id === 2 ? 'amber' : null,
      history: [],
    };
  }
  return { layout: '6', focused: 1, panels };
}

/** History entry for a panel. Menu selections are transient and never restored. */
function snapshot(p: PanelState): PanelView {
  const { menu: _menu, ...args } = p.args;
  return { fn: p.fn, args, ...(p.security ? { security: p.security } : {}) };
}

function sameSecurity(a?: SecurityRef, b?: SecurityRef): boolean {
  return a?.ticker === b?.ticker && a?.market === b?.market && a?.assetClass === b?.assetClass;
}

function navigate(panel: PanelState, next: PanelView): PanelState {
  const history = [...panel.history, snapshot(panel)].slice(-MAX_HISTORY);
  const { error: _drop, ...rest } = panel;
  const updated: PanelState = { ...rest, fn: next.fn, args: next.args, history };
  if (next.security) updated.security = next.security;
  else delete updated.security;
  return updated;
}

function withPanel(ws: Workspace, panel: PanelState): Workspace {
  return { ...ws, panels: { ...ws.panels, [panel.id]: panel } };
}

/** Propagate a security change to panels sharing the same link colour. */
function propagateLink(ws: Workspace, source: PanelState): Workspace {
  if (!source.link || !source.security) return ws;
  let out = ws;
  for (const id of PANEL_IDS) {
    const p = out.panels[id];
    if (id === source.id || p.link !== source.link) continue;
    if (sameSecurity(p.security, source.security)) continue;
    const meta = getFunction(p.fn);
    // Global functions (e.g. TOP, WEI) keep their view; security-bound ones follow.
    if (meta && !meta.requiresSecurity) continue;
    out = withPanel(out, navigate(p, { fn: p.fn, args: {}, security: source.security }));
  }
  return out;
}

export function executeCommand(ws: Workspace, id: PanelId, cmd: ParsedCommand): Workspace {
  const panel = ws.panels[id];
  switch (cmd.kind) {
    case 'empty':
      return ws;
    case 'error':
      return withPanel(ws, { ...panel, error: cmd.message });
    case 'help':
      return withPanel(
        ws,
        navigate(panel, {
          fn: 'HELP',
          args: cmd.fn ? { topic: cmd.fn } : {},
          ...(panel.security ? { security: panel.security } : {}),
        }),
      );
    case 'menu': {
      const { error: _drop, ...rest } = panel;
      return withPanel(ws, { ...rest, args: { ...panel.args, menu: String(cmd.item) } });
    }
    case 'run': {
      const security = cmd.security ?? panel.security;
      const fn = cmd.fn ?? (cmd.security ? defaultFunctionFor(cmd.security) : undefined);
      if (!fn) return withPanel(ws, { ...panel, error: 'Enter a function' });
      const meta = getFunction(fn);
      if (meta?.requiresSecurity && !security) {
        return withPanel(ws, { ...panel, error: `${fn} needs a security, e.g. "AAPL US ${fn}"` });
      }
      const next = navigate(panel, { fn, args: cmd.args, ...(security ? { security } : {}) });
      const out = withPanel({ ...ws, focused: id }, next);
      return sameSecurity(panel.security, next.security) ? out : propagateLink(out, next);
    }
  }
}

export function goBack(ws: Workspace, id: PanelId): Workspace {
  const panel = ws.panels[id];
  const prev = panel.history.at(-1);
  if (!prev) return ws;
  const { error: _drop, security: _sec, ...rest } = panel;
  const restored: PanelState = {
    ...rest,
    fn: prev.fn,
    args: prev.args,
    history: panel.history.slice(0, -1),
    ...(prev.security ? { security: prev.security } : {}),
  };
  return withPanel(ws, restored);
}

export function setLink(ws: Workspace, id: PanelId, link: LinkColor | null): Workspace {
  return withPanel(ws, { ...ws.panels[id], link });
}

export function cycleLink(ws: Workspace, id: PanelId): Workspace {
  const current = ws.panels[id].link;
  const order: (LinkColor | null)[] = [...LINK_COLORS, null];
  const next = order[(order.indexOf(current) + 1) % order.length] ?? null;
  return setLink(ws, id, next);
}

export function setLayout(ws: Workspace, layout: Layout): Workspace {
  const visible = visiblePanels(layout);
  const focused = visible.includes(ws.focused) ? ws.focused : 1;
  return { ...ws, layout, focused };
}

export function focusPanel(ws: Workspace, id: PanelId): Workspace {
  return visiblePanels(ws.layout).includes(id) ? { ...ws, focused: id } : ws;
}

export function visiblePanels(layout: Layout): PanelId[] {
  return PANEL_IDS.slice(0, Number(layout));
}

/**
 * A stored workspace made safe to use: panels it never had are filled from the defaults, and a
 * layout or focus this build does not know falls back. Returns null when nothing can be kept.
 */
export function upgradeWorkspace(stored: unknown): Workspace | null {
  const old = stored as Partial<Workspace> | null | undefined;
  if (!old || typeof old !== 'object' || !old.panels || typeof old.panels !== 'object') return null;
  const fresh = createWorkspace();
  const panels = { ...fresh.panels };
  for (const id of PANEL_IDS) {
    const p = (old.panels as Partial<Record<PanelId, PanelState>>)[id];
    if (p && typeof p.fn === 'string')
      panels[id] = {
        ...p,
        id,
        args: p.args ?? {},
        link: p.link ?? null,
        history: Array.isArray(p.history) ? p.history : [],
      };
  }
  const layout = LAYOUTS.find((l) => l === old.layout) ?? fresh.layout;
  const focused = visiblePanels(layout).find((id) => id === old.focused) ?? 1;
  return { layout, focused, panels };
}
