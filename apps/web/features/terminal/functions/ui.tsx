'use client';

import { direction, formatChange, formatPercent, type PanelId } from '@kuber/core';
import { SAMPLE_SOURCE } from '../data/sample';
import { useDataMode } from '../data/mode';
import { targetPanel, useTerminal } from '../store';

export const DIR_TEXT = { up: 'text-up', down: 'text-down', flat: 'text-flat' } as const;
export const ARROW = { up: '▲', down: '▼', flat: '' } as const;

export function ViewFooter({
  source,
  note,
  asOf,
  sample: forceSample = false,
}: {
  source?: string;
  note?: string | undefined;
  asOf?: string | null | undefined;
  /** Force the SAMPLE label (views not yet connected to live data). */
  sample?: boolean;
}) {
  const mode = useDataMode((s) => s.mode);
  const sample = forceSample || mode !== 'live';
  return (
    <div className="sticky bottom-0 mt-auto flex h-5 shrink-0 items-center gap-3 border-t border-line bg-surface px-3 font-mono text-[0.625rem] text-text-3">
      <span className="max-w-[40%] shrink-0 truncate">
        Source: {source ?? (sample ? SAMPLE_SOURCE : '—')}
      </span>
      {asOf && <span className="shrink-0 whitespace-nowrap">· As of {asOf}</span>}
      {note && <span className="truncate">· {note}</span>}
      <span className={`ml-auto shrink-0 font-semibold ${sample ? 'text-warn' : 'text-text-2'}`}>
        {sample ? 'SAMPLE' : 'EOD'}
      </span>
    </div>
  );
}

export function ViewMessage({
  tone = 'muted',
  children,
}: {
  tone?: 'muted' | 'error';
  children: React.ReactNode;
}) {
  return (
    <div
      className={`p-6 font-mono text-[0.75rem] ${tone === 'error' ? 'text-down' : 'text-text-2'}`}
    >
      {children}
    </div>
  );
}

export function ViewLoading() {
  return (
    <div className="space-y-2 p-4" aria-busy="true" aria-label="Loading">
      {[60, 85, 40, 70].map((w) => (
        <div key={w} className="h-3 animate-pulse rounded-sm bg-line" style={{ width: `${w}%` }} />
      ))}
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
    <div className="@container flex min-h-full flex-col">
      <div className="flex-1">{children}</div>
      {footer ?? <ViewFooter sample />}
    </div>
  );
}

export function SectionLabel({ children }: { children: React.ReactNode }) {
  return (
    <h3 className="px-3 pb-1 pt-3 text-[0.625rem] font-semibold uppercase tracking-[0.06em] text-text-2">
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
    <span className={`tabular whitespace-nowrap font-mono ${DIR_TEXT[dir]}`}>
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
  value: React.ReactNode;
  sub?: React.ReactNode;
}) {
  return (
    <div className="border-b border-r border-line px-3 py-2">
      <div className="text-[0.625rem] font-semibold uppercase tracking-[0.06em] text-text-3">
        {label}
      </div>
      <div className="tabular mt-0.5 font-mono text-[0.9375rem] font-semibold text-text">
        {value}
      </div>
      {sub && <div className="mt-0.5 text-[0.6875rem]">{sub}</div>}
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
  return (command: string) => run(targetPanel(from), command);
}

export function ComingSoon({ fn, detail }: { fn: string; detail: string }) {
  return (
    <ViewShell footer={<ViewFooter source="—" />}>
      <div className="p-6 font-mono text-[0.75rem]">
        <p className="font-semibold text-text">{fn}</p>
        <p className="mt-1 max-w-md text-text-2">{detail}</p>
      </div>
    </ViewShell>
  );
}

export const errorText = (err: unknown) => (err instanceof Error ? err.message : String(err));

export function LiveOnly() {
  return (
    <ViewMessage>
      This analytic runs on the KUBER price store and needs the API. Start it (see README) or set
      SET → Market data to Auto.
    </ViewMessage>
  );
}

export function Pills<T extends string>({
  items,
  value,
  onChange,
  label,
}: {
  items: readonly (T | { key: T; label: string })[];
  value: T;
  onChange: (v: T) => void;
  label?: string;
}) {
  const norm = items.map((i) => (typeof i === 'string' ? { key: i, label: i } : i));
  return (
    <div className="flex items-center gap-0.5" role="group" aria-label={label}>
      {norm.map((i) => (
        <button
          key={i.key}
          aria-pressed={value === i.key}
          onClick={() => onChange(i.key)}
          className={`rounded-sm px-2 py-0.5 font-mono text-[0.6875rem] font-semibold ${
            value === i.key ? 'bg-ink-900 text-white' : 'text-text-2 hover:bg-surface-2'
          }`}
        >
          {i.label}
        </button>
      ))}
    </div>
  );
}
