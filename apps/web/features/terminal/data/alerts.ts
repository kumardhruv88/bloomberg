'use client';

import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

/**
 * Price alerts, kept in this browser and checked whenever prices refresh (every few minutes while
 * the terminal is open). Prices are end-of-day, so an alert fires on the latest close.
 */

export type AlertKind = 'above' | 'below' | 'move';

export interface PriceAlert {
  id: string;
  /** Watchlist-style symbol, e.g. "TCS IN", "BTCUSD". */
  symbol: string;
  kind: AlertKind;
  /** Price level for above/below; percent (e.g. 3 = 3%) for a daily move either way. */
  value: number;
  createdAt: string;
  status: 'active' | 'triggered';
  triggeredAt?: string;
  /** The price (or move, in percent) that set it off. */
  triggerValue?: number;
}

export interface AlertQuote {
  symbol: string;
  last: number | null;
  /** Daily change as a fraction (0.012 = 1.2%). */
  changePct: number | null;
}

export const MAX_ALERTS = 100;

export const KIND_TEXT: Record<AlertKind, string> = {
  above: 'Price at or above',
  below: 'Price at or below',
  move: 'Daily move of at least ±',
};

export function describeAlert(a: Pick<PriceAlert, 'kind' | 'value' | 'symbol'>): string {
  return a.kind === 'move'
    ? `${a.symbol} moves ${a.value}% or more in a day`
    : `${a.symbol} ${a.kind === 'above' ? 'at or above' : 'at or below'} ${a.value}`;
}

/** Which active alerts the quotes set off, with the value that did it. */
export function checkAlerts(
  alerts: PriceAlert[],
  quotes: AlertQuote[],
): { id: string; value: number }[] {
  const bySymbol = new Map(quotes.map((q) => [q.symbol, q]));
  const fired: { id: string; value: number }[] = [];
  for (const a of alerts) {
    if (a.status !== 'active') continue;
    const q = bySymbol.get(a.symbol);
    if (!q) continue;
    if (a.kind === 'move') {
      if (q.changePct !== null && Math.abs(q.changePct * 100) >= a.value)
        fired.push({ id: a.id, value: q.changePct * 100 });
    } else if (q.last !== null) {
      if ((a.kind === 'above' && q.last >= a.value) || (a.kind === 'below' && q.last <= a.value))
        fired.push({ id: a.id, value: q.last });
    }
  }
  return fired;
}

/** Parses command-line arguments: above=4000 · below=3500 · move=3. */
export function alertFromArgs(
  args: Record<string, string>,
): { kind: AlertKind; value: number } | null {
  for (const kind of ['above', 'below', 'move'] as const) {
    const raw = args[kind];
    if (raw === undefined) continue;
    const value = Number(raw.replace(/[,%]/g, ''));
    if (Number.isFinite(value) && value > 0) return { kind, value };
  }
  return null;
}

interface AlertState {
  alerts: PriceAlert[];
  /** Alerts fired since the user last looked, for the banner. */
  unseen: string[];
  add: (symbol: string, kind: AlertKind, value: number) => string | null;
  remove: (id: string) => void;
  rearm: (id: string) => void;
  fire: (fired: { id: string; value: number }[]) => void;
  markSeen: () => void;
  clearTriggered: () => void;
}

let seq = 0;
const newId = () => `${Date.now().toString(36)}${(seq++).toString(36)}`;

export const useAlerts = create<AlertState>()(
  persist(
    (set, get) => ({
      alerts: [],
      unseen: [],
      add: (symbol, kind, value) => {
        const { alerts } = get();
        if (alerts.length >= MAX_ALERTS || !(value > 0)) return null;
        const dup = alerts.find(
          (a) =>
            a.symbol === symbol && a.kind === kind && a.value === value && a.status === 'active',
        );
        if (dup) return dup.id;
        const id = newId();
        set({
          alerts: [
            { id, symbol, kind, value, createdAt: new Date().toISOString(), status: 'active' },
            ...alerts,
          ],
        });
        return id;
      },
      remove: (id) =>
        set((s) => ({
          alerts: s.alerts.filter((a) => a.id !== id),
          unseen: s.unseen.filter((u) => u !== id),
        })),
      rearm: (id) =>
        set((s) => ({
          alerts: s.alerts.map((a) => {
            if (a.id !== id) return a;
            const { triggeredAt: _t, triggerValue: _v, ...rest } = a;
            return { ...rest, status: 'active' as const };
          }),
        })),
      fire: (fired) => {
        if (fired.length === 0) return;
        const now = new Date().toISOString();
        const values = new Map(fired.map((f) => [f.id, f.value]));
        set((s) => ({
          alerts: s.alerts.map((a) =>
            values.has(a.id)
              ? { ...a, status: 'triggered', triggeredAt: now, triggerValue: values.get(a.id)! }
              : a,
          ),
          unseen: [...new Set([...s.unseen, ...fired.map((f) => f.id)])],
        }));
      },
      markSeen: () => set({ unseen: [] }),
      clearTriggered: () =>
        set((s) => ({ alerts: s.alerts.filter((a) => a.status !== 'triggered'), unseen: [] })),
    }),
    { name: 'kuber.alerts.v1', storage: createJSONStorage(() => localStorage), version: 1 },
  ),
);
