'use client';

import { formatNumber, type PanelState } from '@kuber/core';
import { useEffect, useMemo, useState } from 'react';
import {
  alertFromArgs,
  describeAlert,
  KIND_TEXT,
  MAX_ALERTS,
  useAlerts,
  type AlertKind,
  type PriceAlert,
} from '../data/alerts';
import { useMonitor } from '../data/hooks';
import { normaliseSymbol } from '../data/watchlists';
import { quoteFor } from '../shell/alert-watcher';
import { SectionLabel, useOpenElsewhere, ViewFooter, ViewShell } from './ui';

function fmtDate(iso?: string): string {
  return iso ? iso.slice(0, 16).replace('T', ' ') : '—';
}

function secSymbol(panel: PanelState): string {
  const s = panel.security;
  return s ? [s.ticker, s.market].filter(Boolean).join(' ') : '';
}

/**
 * ALRT: price alerts. "TCS IN ALRT above=4000", "BTCUSD ALRT move=5", or plain ALRT to manage them.
 * Alerts are checked whenever prices refresh while the terminal is open.
 */
export function AlrtView({ panel }: { panel: PanelState }) {
  const { alerts, add, remove, rearm, clearTriggered, markSeen } = useAlerts();
  const open = useOpenElsewhere(panel.id);
  const [symbol, setSymbol] = useState(secSymbol(panel));
  const [kind, setKind] = useState<AlertKind>('above');
  const [value, setValue] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const [perm, setPerm] = useState<NotificationPermission | 'unsupported'>('default');

  useEffect(() => {
    markSeen();
    setPerm(typeof Notification === 'undefined' ? 'unsupported' : Notification.permission);
    const fromArgs = alertFromArgs(panel.args);
    const sym = normaliseSymbol(panel.args.symbol ?? secSymbol(panel));
    if (fromArgs && sym) useAlerts.getState().add(sym, fromArgs.kind, fromArgs.value);
    // Arguments act once, when the view opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const symbols = useMemo(() => [...new Set(alerts.map((a) => a.symbol))].sort(), [alerts]);
  const monitor = useMonitor(symbols);
  const rows = monitor.data?.rows ?? [];

  const submit = () => {
    const sym = normaliseSymbol(symbol);
    const v = Number(value.replace(/[,%]/g, ''));
    if (!sym) return setProblem('Enter a symbol such as TCS IN, AAPL US or BTCUSD.');
    if (!(v > 0)) return setProblem('Enter a positive number.');
    if (!add(sym, kind, v)) return setProblem(`You can keep up to ${MAX_ALERTS} alerts.`);
    setProblem(null);
    setValue('');
  };

  const active = alerts.filter((a) => a.status === 'active');
  const triggered = alerts.filter((a) => a.status === 'triggered');

  const row = (a: PriceAlert) => {
    const q = quoteFor(a.symbol, rows);
    const now =
      a.kind === 'move'
        ? q?.changePct != null
          ? `${(q.changePct * 100).toFixed(2)}% today`
          : '—'
        : q?.last != null
          ? formatNumber(q.last, { decimals: 2 })
          : '—';
    const gap =
      a.kind !== 'move' && q?.last != null && a.status === 'active'
        ? `${(((a.value - q.last) / q.last) * 100).toFixed(1)}% away`
        : '';
    return (
      <tr key={a.id} className="h-6 border-b border-line">
        <td className="px-3">
          <button
            onClick={() => open(`${a.symbol} GP`)}
            className="font-semibold hover:text-blue-600"
          >
            {a.symbol}
          </button>
        </td>
        <td className="px-3 font-sans">
          {KIND_TEXT[a.kind]}{' '}
          {a.kind === 'move' ? `${a.value}%` : formatNumber(a.value, { decimals: 2 })}
        </td>
        <td className="px-3 text-right">{now}</td>
        <td className="px-3 text-right text-text-3">
          {a.status === 'triggered'
            ? `fired ${fmtDate(a.triggeredAt)} at ${a.kind === 'move' ? `${a.triggerValue?.toFixed(2)}%` : formatNumber(a.triggerValue ?? 0, { decimals: 2 })}`
            : gap}
        </td>
        <td className="px-2 text-right font-sans whitespace-nowrap">
          {a.status === 'triggered' && (
            <button onClick={() => rearm(a.id)} className="mr-2 text-blue-600 hover:underline">
              Re-arm
            </button>
          )}
          <button
            onClick={() => remove(a.id)}
            aria-label={`Delete alert: ${describeAlert(a)}`}
            className="text-text-3 hover:text-down"
          >
            ×
          </button>
        </td>
      </tr>
    );
  };

  return (
    <ViewShell
      footer={
        <ViewFooter
          source="Your alerts (this browser)"
          note="Checked on each price refresh while the terminal is open · end-of-day prices"
        />
      }
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
        className="flex flex-wrap items-center gap-2 border-b border-line px-3 py-2 text-[0.75rem]"
      >
        <input
          value={symbol}
          onChange={(e) => setSymbol(e.target.value)}
          aria-label="Symbol"
          placeholder="Symbol, e.g. TCS IN"
          className="h-6 w-32 rounded-sm border border-line bg-surface-2 px-1.5 font-mono uppercase placeholder:normal-case focus:border-amber-500 focus:outline-none"
        />
        <select
          value={kind}
          onChange={(e) => setKind(e.target.value as AlertKind)}
          aria-label="Condition"
          className="h-6 rounded-sm border border-line bg-surface-2 px-1"
        >
          {(Object.keys(KIND_TEXT) as AlertKind[]).map((k) => (
            <option key={k} value={k}>
              {KIND_TEXT[k]}
            </option>
          ))}
        </select>
        <input
          value={value}
          onChange={(e) => setValue(e.target.value)}
          inputMode="decimal"
          aria-label={kind === 'move' ? 'Percent move' : 'Price'}
          placeholder={kind === 'move' ? 'Percent, e.g. 3' : 'Price'}
          className="h-6 w-28 rounded-sm border border-line bg-surface-2 px-1.5 font-mono focus:border-amber-500 focus:outline-none"
        />
        <button
          type="submit"
          className="h-6 rounded-sm bg-blue-600 px-2.5 font-semibold text-white hover:bg-blue-700"
        >
          Add alert
        </button>
        {perm === 'default' && (
          <button
            type="button"
            onClick={() => void Notification.requestPermission().then(setPerm)}
            className="ml-auto text-[0.6875rem] text-blue-600 hover:underline"
          >
            Also notify me outside this tab
          </button>
        )}
        {perm === 'denied' && (
          <span className="ml-auto text-[0.6875rem] text-text-3">
            Browser notifications are blocked; alerts show in the terminal.
          </span>
        )}
      </form>
      {problem && <p className="px-3 py-1 text-[0.6875rem] text-down">{problem}</p>}

      {alerts.length === 0 ? (
        <p className="p-4 text-[0.75rem] text-text-2">
          No alerts yet. Add one above, or from the command line, e.g.{' '}
          <span className="font-mono">TCS IN ALRT above=4000</span> or{' '}
          <span className="font-mono">BTCUSD ALRT move=5</span>.
        </p>
      ) : (
        <table className="w-full font-mono text-[0.75rem] tabular">
          <thead className="sr-only">
            <tr>
              <th scope="col">Symbol</th>
              <th scope="col">Condition</th>
              <th scope="col">Now</th>
              <th scope="col">Status</th>
              <th scope="col">Actions</th>
            </tr>
          </thead>
          {active.length > 0 && (
            <tbody>
              <tr>
                <td colSpan={5}>
                  <SectionLabel>Active ({active.length})</SectionLabel>
                </td>
              </tr>
              {active.map(row)}
            </tbody>
          )}
          {triggered.length > 0 && (
            <tbody>
              <tr>
                <td colSpan={4}>
                  <SectionLabel>Triggered ({triggered.length})</SectionLabel>
                </td>
                <td className="px-2 text-right font-sans">
                  <button
                    onClick={clearTriggered}
                    className="text-[0.6875rem] text-text-3 hover:text-text"
                  >
                    Clear
                  </button>
                </td>
              </tr>
              {triggered.map(row)}
            </tbody>
          )}
        </table>
      )}
    </ViewShell>
  );
}
