'use client';

import { useEffect, useMemo } from 'react';
import { checkAlerts, describeAlert, useAlerts, type AlertQuote } from '../data/alerts';
import { useMonitor } from '../data/hooks';
import type { MonitorRow } from '../data/source';
import { useTerminal } from '../store';

/** The stored symbol a monitor row answers for: its display ("AAPL US") or bare ticker. */
export function quoteFor(symbol: string, rows: MonitorRow[]): AlertQuote | null {
  const row = rows.find((r) => r.info.display === symbol || r.info.ticker === symbol);
  return row ? { symbol, last: row.last, changePct: row.changePct } : null;
}

/**
 * Checks active alerts each time prices refresh, and shows what fired. Mounted once by the
 * terminal shell, so alerts work whichever views are open.
 */
export function AlertWatcher() {
  const alerts = useAlerts((s) => s.alerts);
  const unseen = useAlerts((s) => s.unseen);
  const fire = useAlerts((s) => s.fire);
  const markSeen = useAlerts((s) => s.markSeen);
  const run = useTerminal((s) => s.run);
  const focused = useTerminal((s) => s.workspace.focused);

  const symbolKey = [...new Set(alerts.filter((a) => a.status === 'active').map((a) => a.symbol))]
    .sort()
    .join('|');
  const symbols = useMemo(() => (symbolKey ? symbolKey.split('|') : []), [symbolKey]);
  const monitor = useMonitor(symbols);

  useEffect(() => {
    const rows = monitor.data?.rows;
    if (!rows) return;
    const state = useAlerts.getState();
    const quotes = symbols.map((s) => quoteFor(s, rows)).filter((q): q is AlertQuote => !!q);
    const fired = checkAlerts(state.alerts, quotes);
    if (fired.length === 0) return;
    fire(fired);
    if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
      for (const f of fired) {
        const a = state.alerts.find((x) => x.id === f.id);
        if (a) new Notification('KUBER alert', { body: describeAlert(a), tag: `kuber-${a.id}` });
      }
    }
  }, [monitor.data, symbols, fire]);

  const shown = alerts.filter((a) => unseen.includes(a.id));
  if (shown.length === 0) return null;
  return (
    <div
      role="status"
      className="fixed right-3 bottom-7 z-50 w-80 border border-amber-500 bg-surface p-3 font-mono text-[0.75rem] shadow-[var(--shadow-pop)]"
    >
      <p className="font-semibold text-amber-text">
        {shown.length === 1 ? 'Alert triggered' : `${shown.length} alerts triggered`}
      </p>
      <ul className="mt-1 space-y-0.5 text-text">
        {shown.slice(0, 4).map((a) => (
          <li key={a.id}>{describeAlert(a)}</li>
        ))}
      </ul>
      <div className="mt-2 flex gap-3">
        <button
          onClick={() => {
            markSeen();
            run(focused, 'ALRT');
          }}
          className="font-semibold text-blue-600 hover:underline"
        >
          Open ALRT
        </button>
        <button onClick={markSeen} className="text-text-3 hover:text-text">
          Dismiss
        </button>
      </div>
    </div>
  );
}
