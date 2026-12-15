'use client';

import { direction, formatChange, formatPercent, type PanelId } from '@kuber/core';
import { PANEL_IDS, visiblePanels } from '@kuber/core';
import { SAMPLE_SOURCE } from '../data/sample';
import { useTerminal } from '../store';

export const DIR_TEXT = { up: 'text-up', down: 'text-down', flat: 'text-flat' } as const;
export const ARROW = { up: '▲', down: '▼', flat: '' } as const;

export function ViewFooter({ source = SAMPLE_SOURCE, note }: { source?: string; note?: string }) {
  return (
    <div className="sticky bottom-0 mt-auto flex h-5 shrink-0 items-center gap-3 border-t border-line bg-surface px-3 font-mono text-[10px] text-text-3">
      <span>Source: {source}</span>
      {note && <span>· {note}</span>}
      <span className="ml-auto font-semibold text-warn">SAMPLE</span>
    </div>
  );
}

export function ViewShell({
  children,
  footer,
}: {
  children: React.ReactNode;
  footer?: React.ReactNode;
}) {
  return (
    <div className="flex min-h-full flex-col">
      <div className="flex-1">{children}</div>
      {footer ?? <ViewFooter />}
    </div>
  );
}

export function SectionLabel({ children }: { children: React.ReactNode }) {
  return (
    <h3 className="px-3 pb-1 pt-3 text-[10px] font-semibold uppercase tracking-[0.06em] text-text-2">
      {children}
    </h3>
  );
}

export function ChangeText({
  value,
  pct,
  decimals = 2,
}: {
  value?: number;
  pct?: number;
  decimals?: number;
}) {
  const dir = direction(pct ?? value);
  return (
    <span className={`tabular font-mono ${DIR_TEXT[dir]}`}>
      {ARROW[dir]}
      {ARROW[dir] && ' '}
      {value !== undefined && formatChange(value, decimals)}
      {value !== undefined && pct !== undefined && ' '}
      {pct !== undefined && (value !== undefined ? `(${formatPercent(pct)})` : formatPercent(pct))}
    </span>
  );
}

export function KpiTile({
  label,
  value,
  sub,
}: {
  label: string;
  value: string;
  sub?: React.ReactNode;
}) {
  return (
    <div className="border-b border-r border-line px-3 py-2">
      <div className="text-[10px] font-semibold uppercase tracking-[0.06em] text-text-3">
        {label}
      </div>
      <div className="tabular mt-0.5 font-mono text-[15px] font-semibold text-text">{value}</div>
      {sub && <div className="mt-0.5 text-[11px]">{sub}</div>}
    </div>
  );
}

/** Tiny SVG line; colour follows overall direction. */
export function Sparkline({
  values,
  width = 80,
  height = 20,
}: {
  values: number[];
  width?: number;
  height?: number;
}) {
  if (values.length < 2) return null;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const pts = values
    .map(
      (v, i) =>
        `${(i / (values.length - 1)) * width},${height - ((v - min) / span) * (height - 2) - 1}`,
    )
    .join(' ');
  const dir = direction(values.at(-1)! - values[0]!);
  return (
    <svg width={width} height={height} className="inline-block align-middle" aria-hidden>
      <polyline
        points={pts}
        fill="none"
        strokeWidth={1.25}
        stroke={dir === 'down' ? 'var(--down)' : dir === 'up' ? 'var(--up)' : 'var(--flat)'}
      />
    </svg>
  );
}

/** Position of value within [low, high] as a small bar (52-week range). */
export function RangeBar({ low, high, value }: { low: number; high: number; value: number }) {
  const pos = Math.min(Math.max((value - low) / (high - low || 1), 0), 1);
  return (
    <span className="relative inline-block h-1 w-20 rounded bg-line align-middle" aria-hidden>
      <span className="absolute -top-0.5 h-2 w-0.5 bg-ink-900" style={{ left: `${pos * 100}%` }} />
    </span>
  );
}

/**
 * Open a command "elsewhere": in a panel linked to this one, otherwise in the next visible panel.
 * Monitors (W, WEI, MOST) use this so clicking a row doesn't replace the monitor itself.
 */
export function useOpenElsewhere(from: PanelId) {
  const run = useTerminal((s) => s.run);
  return (command: string) => {
    const { workspace } = useTerminal.getState();
    const visible = visiblePanels(workspace.layout);
    const link = workspace.panels[from].link;
    const linked = link
      ? PANEL_IDS.find(
          (id) => id !== from && visible.includes(id) && workspace.panels[id].link === link,
        )
      : undefined;
    const others = visible.filter((id) => id !== from);
    const target = linked ?? others[0] ?? from;
    run(target, command);
  };
}

export function ComingSoon({ fn, detail }: { fn: string; detail: string }) {
  return (
    <ViewShell footer={<ViewFooter source="—" />}>
      <div className="p-6 font-mono text-[12px]">
        <p className="font-semibold text-text">{fn}</p>
        <p className="mt-1 max-w-md text-text-2">{detail}</p>
      </div>
    </ViewShell>
  );
}
