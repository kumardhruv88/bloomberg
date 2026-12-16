'use client';

import {
  direction,
  formatCompact,
  formatNumber,
  formatPercent,
  formatSecurity,
  type PanelState,
} from '@kuber/core';
import type { ApiMeta } from '@/lib/api/client';
import type {
  ApiCalendarRow,
  ApiInsiderTxn,
  ApiIpo,
  ApiMetricItem,
  ApiPeerRow,
  ApiRecommendation,
  CalendarUniverse,
} from '@/lib/api/terminal';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  addDays,
  consensusTone,
  fiscalLabel,
  formatAsOf,
  groupBy,
  hourLabel,
  isoDate,
  median,
  moveCursor,
  sortRows,
  weekStart,
} from '../data/company';
import {
  useAnalysts,
  useCompanyAvailability,
  useEarnings,
  useEarningsCalendar,
  useInsiders,
  useIpoCalendar,
  useMetrics,
  usePeers,
} from '../data/company-hooks';
import { useDataMode } from '../data/mode';
import type { SecurityInfo } from '../data/source';
import { useTerminal } from '../store';
import { useSecurityView } from './security-view';
import {
  ChangeText,
  DIR_TEXT,
  KpiTile,
  SectionLabel,
  useOpenElsewhere,
  ViewFooter,
  ViewLoading,
  ViewMessage,
  ViewShell,
} from './ui';

// ── Formatting ────────────────────────────────────────────────────────────────

const DASH = '—';
const errorText = (err: unknown) => (err instanceof Error ? err.message : String(err));

function money(v: number | null | undefined, decimals = 2): string {
  if (v == null || !Number.isFinite(v)) return DASH;
  return `${v < 0 ? '-' : ''}$${formatCompact(Math.abs(v), { decimals })}`;
}
const num = (v: number | null | undefined, decimals = 2) =>
  v == null ? DASH : formatNumber(v, { decimals });
const pct = (v: number | null | undefined, decimals = 1) =>
  v == null ? DASH : formatPercent(v, { decimals, signed: false });
const mult = (v: number | null | undefined) =>
  v == null ? DASH : `${formatNumber(v, { decimals: 1 })}x`;
const shares = (v: number | null | undefined) =>
  v == null ? DASH : formatCompact(v, { decimals: 1 });

function Signed({ value, render }: { value: number | null; render: (v: number) => string }) {
  if (value == null) return <span className="text-text-3">{DASH}</span>;
  const dir = direction(value);
  return (
    <span className={`tabular font-mono ${DIR_TEXT[dir]}`}>
      {value > 0 ? '+' : value < 0 ? '−' : ''}
      {render(Math.abs(value))}
    </span>
  );
}

/** Calendar quarter of a period-end date, e.g. 2023-12-31 → 4Q23. */
export function quarterLabel(iso: string): string {
  const month = Number(iso.slice(5, 7));
  return `${Math.ceil(month / 3)}Q${iso.slice(2, 4)}`;
}

function shortDate(iso: string | null | undefined): string {
  if (!iso) return DASH;
  const d = new Date(`${iso.slice(0, 10)}T00:00:00Z`);
  return d.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

function Footer({ meta, note }: { meta?: ApiMeta | undefined; note?: string }) {
  return (
    <ViewFooter
      source={meta?.source}
      asOf={formatAsOf(meta?.as_of)}
      note={[note, meta?.note].filter(Boolean).join(' · ') || undefined}
    />
  );
}

/** Shared guard: security loaded, covered by Finnhub, live API, query state. */
function useCompanyGuard<T>(
  panel: PanelState,
  query: (info: SecurityInfo | null) => { data?: T; isLoading: boolean; error: unknown },
) {
  const view = useSecurityView(panel);
  const avail = useCompanyAvailability(view.info);
  const res = query(view.info);
  let fallback: React.ReactNode = view.fallback;
  if (!fallback && avail.reason) fallback = <ViewMessage>{avail.reason}</ViewMessage>;
  else if (!fallback && res.isLoading) fallback = <ViewLoading />;
  else if (!fallback && res.error && !res.data)
    fallback = <ViewMessage tone="error">{errorText(res.error)}</ViewMessage>;
  return { ...view, res, data: res.data, fallback };
}

function Th({
  children,
  right,
  className = '',
}: {
  children?: React.ReactNode;
  right?: boolean;
  className?: string;
}) {
  return (
    <th
      scope="col"
      className={`whitespace-nowrap px-2 py-1.5 font-semibold first:pl-3 ${right ? 'text-right' : 'text-left'} ${className}`}
    >
      {children}
    </th>
  );
}

const THEAD =
  'sticky top-0 z-[1] bg-surface border-b border-line text-[0.625rem] uppercase tracking-[0.06em] text-text-2';
const TD = 'whitespace-nowrap px-2 first:pl-3';
const TDR = `${TD} text-right`;

function Tabs<T extends string>({
  items,
  value,
  onChange,
  label,
}: {
  items: readonly { key: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
  label: string;
}) {
  return (
    <div className="flex flex-wrap gap-0.5" role="tablist" aria-label={label}>
      {items.map((t) => (
        <button
          key={t.key}
          role="tab"
          aria-selected={value === t.key}
          onClick={() => onChange(t.key)}
          className={`rounded-sm px-2 py-0.5 text-[0.6875rem] font-semibold ${
            value === t.key ? 'bg-ink-900 text-white' : 'text-text-2 hover:bg-surface-2'
          }`}
        >
          {t.label}
        </button>
      ))}
    </div>
  );
}

// ── Charts ────────────────────────────────────────────────────────────────────

type Tone = 'up' | 'down' | 'flat' | 'muted' | 'accent';
const TONE_BG: Record<Tone, string> = {
  up: 'bg-up',
  down: 'bg-down',
  flat: 'bg-flat',
  muted: 'bg-line-strong',
  accent: 'bg-blue-600/75',
};

interface BarItem {
  key: string;
  label: string;
  value: number | null;
  tone?: Tone;
  title?: string;
}

/** Column chart around a zero line; positive bars grow up, negative down, values labelled. */
function DivergingBars({
  items,
  format,
  height = 120,
  label,
}: {
  items: BarItem[];
  format: (v: number) => string;
  height?: number;
  label: string;
}) {
  const vals = items.map((i) => i.value ?? 0);
  const max = Math.max(...vals.map(Math.abs), 1e-12);
  const hasNeg = vals.some((v) => v < 0);
  const hasPos = vals.some((v) => v > 0) || !hasNeg;
  const LABEL = 12;
  const posH = hasPos && hasNeg ? height / 2 : hasPos ? height : 0;
  const negH = height - posH;
  const span = (h: number) => Math.max(h - LABEL, 4);
  const scale = hasPos && hasNeg ? Math.min(span(posH), span(negH)) : span(posH || negH);
  return (
    <figure className="px-3 pb-2" aria-label={label}>
      <div className="flex gap-1" style={{ height }}>
        {items.map((it) => {
          const v = it.value;
          const tone = it.tone ?? (v == null ? 'muted' : v < 0 ? 'down' : 'up');
          const barH = v == null ? 0 : Math.max((Math.abs(v) / max) * scale, v === 0 ? 0 : 2);
          const text = v == null ? 'n/a' : format(v);
          return (
            <div
              key={it.key}
              className="flex min-w-0 flex-1 flex-col"
              title={it.title ?? `${it.label}: ${text}`}
            >
              {posH > 0 && (
                <div className="flex flex-col items-center justify-end" style={{ height: posH }}>
                  {(v == null || v >= 0) && (
                    <>
                      <span className="tabular truncate font-mono text-[0.5625rem] leading-3 text-text-2">
                        {text}
                      </span>
                      <div
                        className={`w-full max-w-7 rounded-t-[2px] ${TONE_BG[tone]}`}
                        style={{ height: barH }}
                      />
                    </>
                  )}
                </div>
              )}
              {negH > 0 && (
                <div
                  className={`flex flex-col items-center justify-start ${posH > 0 ? 'border-t border-line-strong' : ''}`}
                  style={{ height: negH }}
                >
                  {v != null && v < 0 && (
                    <>
                      <div
                        className={`w-full max-w-7 rounded-b-[2px] ${TONE_BG[tone]}`}
                        style={{ height: barH }}
                      />
                      <span className="tabular truncate font-mono text-[0.5625rem] leading-3 text-text-2">
                        {text}
                      </span>
                    </>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
      <div className={`flex gap-1 ${negH === 0 ? 'border-t border-line-strong' : ''}`}>
        {items.map((it) => (
          <div
            key={it.key}
            className="min-w-0 flex-1 truncate pt-0.5 text-center font-mono text-[0.5625rem] text-text-3"
          >
            {it.label}
          </div>
        ))}
      </div>
    </figure>
  );
}

// ── ERN: earnings ─────────────────────────────────────────────────────────────

export function ErnView({ panel }: { panel: PanelState }) {
  if (!panel.security) return <EarningsCalendar panel={panel} />;
  // Re-mount per security so the tab resets when a calendar row loads a new company.
  return <ErnCompany key={formatSecurity(panel.security)} panel={panel} />;
}

const ERN_TABS = [
  { key: 'company', label: 'Company' },
  { key: 'calendar', label: 'Calendar' },
] as const;

function ErnCompany({ panel }: { panel: PanelState }) {
  const [tab, setTab] = useState<'company' | 'calendar'>(
    panel.args.view === 'cal' ? 'calendar' : 'company',
  );
  const header = (
    <div className="flex items-center gap-2 border-b border-line px-3 py-1">
      <Tabs items={ERN_TABS} value={tab} onChange={setTab} label="Earnings view" />
    </div>
  );
  return tab === 'company' ? (
    <ErnSecurity panel={panel} header={header} />
  ) : (
    <EarningsCalendar panel={panel} header={header} />
  );
}

function daysUntil(iso: string): number {
  const today = new Date(`${isoDate(new Date())}T00:00:00Z`).getTime();
  return Math.round((new Date(`${iso}T00:00:00Z`).getTime() - today) / 86_400_000);
}

function ErnSecurity({ panel, header }: { panel: PanelState; header: React.ReactNode }) {
  const { info, data, res, fallback } = useCompanyGuard(panel, useEarnings);
  if (fallback || !info || !data)
    return (
      <>
        {header}
        {fallback}
      </>
    );
  const e = data.data;
  const next = e.next;
  const last = e.history[0];
  const hist = [...e.history].reverse();
  const trend = e.eps_trend;
  const ttm = trend.length >= 4 ? trend.slice(-4).reduce((s, p) => s + p.eps, 0) : null;
  const beats = e.history.filter(
    (q) => q.eps_actual != null && q.eps_estimate != null && q.eps_actual > q.eps_estimate,
  ).length;
  const scored = e.history.filter((q) => q.eps_actual != null && q.eps_estimate != null).length;
  const reported = e.events.filter((ev) => ev.eps_actual != null || ev.revenue_actual != null);
  const upcoming = e.events.filter((ev) => ev.eps_actual == null && ev.revenue_actual == null);
  const dNext = next ? daysUntil(next.date) : null;

  return (
    <ViewShell
      footer={
        <Footer meta={res.data?.meta} note="EPS surprise = (actual − estimate) / |estimate|" />
      }
    >
      {header}
      <div className="grid grid-cols-2 border-l border-line @2xl:grid-cols-3 @7xl:grid-cols-6">
        <KpiTile
          label="Next report"
          value={next ? shortDate(next.date) : DASH}
          sub={
            next ? (
              <span className="font-mono text-text-2">
                {[next.hour && hourLabel(next.hour), fiscalLabel(next.year, next.quarter, '')]
                  .filter(Boolean)
                  .join(' · ')}
                {dNext != null && dNext >= 0 && ` · in ${dNext}d`}
              </span>
            ) : (
              <span className="text-text-3">Not scheduled yet</span>
            )
          }
        />
        <KpiTile label="EPS est. (next)" value={num(next?.eps_estimate)} />
        <KpiTile label="Revenue est. (next)" value={money(next?.revenue_estimate)} />
        <KpiTile
          label="Last surprise"
          value={<Signed value={last?.surprise_pct ?? null} render={(v) => pct(v)} />}
          sub={
            last && (
              <span className="font-mono text-text-3">
                {num(last.eps_actual)} vs {num(last.eps_estimate)} est.
              </span>
            )
          }
        />
        <KpiTile
          label="Beat rate"
          value={scored ? `${beats}/${scored}` : DASH}
          sub={scored ? <span className="text-text-3">quarters beating EPS est.</span> : undefined}
        />
        <KpiTile label="EPS (last 4Q)" value={num(ttm)} />
      </div>

      <div className="grid gap-x-4 @5xl:grid-cols-2">
        <div>
          <SectionLabel>EPS surprise by quarter</SectionLabel>
          {hist.length ? (
            <DivergingBars
              label="EPS surprise percentage by quarter"
              items={hist.map((q) => ({
                key: q.period,
                label: fiscalLabel(q.year, q.quarter, q.period.slice(0, 7)),
                value: q.surprise_pct,
                title: `${q.period}: actual ${num(q.eps_actual)} vs est. ${num(q.eps_estimate)}`,
              }))}
              format={(v) => formatPercent(v, { decimals: 1 })}
            />
          ) : (
            <ViewMessage>No reported quarters.</ViewMessage>
          )}
        </div>
        <div>
          <SectionLabel>Reported EPS · last {trend.length} quarters</SectionLabel>
          {trend.length ? (
            <DivergingBars
              label="Reported EPS by quarter"
              items={trend.map((p) => ({
                key: p.period,
                label: quarterLabel(p.period),
                value: p.eps,
                tone: p.eps < 0 ? 'down' : 'accent',
              }))}
              format={(v) => formatNumber(v, { decimals: 2 })}
            />
          ) : (
            <ViewMessage>No EPS history.</ViewMessage>
          )}
        </div>
      </div>

      <SectionLabel>Earnings history</SectionLabel>
      <table className="w-full text-[0.75rem]">
        <thead className={THEAD}>
          <tr>
            <Th>Period end</Th>
            <Th>Fiscal</Th>
            <Th right>EPS est.</Th>
            <Th right>EPS actual</Th>
            <Th right>Surprise</Th>
            <Th right>Surprise %</Th>
          </tr>
        </thead>
        <tbody className="tabular font-mono">
          {e.history.map((q, i) => (
            <tr key={q.period} className={`h-6 ${i % 2 ? 'bg-surface-2' : ''}`}>
              <td className={TD}>{q.period}</td>
              <td className={`${TD} text-text-2`}>{fiscalLabel(q.year, q.quarter, DASH)}</td>
              <td className={TDR}>{num(q.eps_estimate)}</td>
              <td className={`${TDR} font-semibold`}>{num(q.eps_actual)}</td>
              <td className={TDR}>
                <Signed value={q.surprise} render={(v) => num(v)} />
              </td>
              <td className={TDR}>
                <Signed value={q.surprise_pct} render={(v) => pct(v)} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      {(upcoming.length > 0 || reported.length > 0) && (
        <>
          <SectionLabel>Report dates · EPS and revenue</SectionLabel>
          <table className="w-full text-[0.75rem]">
            <thead className={THEAD}>
              <tr>
                <Th>Date</Th>
                <Th>Time</Th>
                <Th>Fiscal</Th>
                <Th right>EPS est.</Th>
                <Th right>EPS actual</Th>
                <Th right>Revenue est.</Th>
                <Th right>Revenue actual</Th>
                <Th right>Rev. surprise</Th>
              </tr>
            </thead>
            <tbody className="tabular font-mono">
              {e.events.map((ev, i) => {
                const future = ev.eps_actual == null && ev.revenue_actual == null;
                return (
                  <tr
                    key={ev.date}
                    className={`h-6 ${i % 2 ? 'bg-surface-2' : ''} ${future ? 'text-amber-text' : ''}`}
                  >
                    <td className={TD}>
                      {ev.date}
                      {future && <span className="ml-1 text-[0.5625rem] uppercase">upcoming</span>}
                    </td>
                    <td className={`${TD} text-text-2`}>{hourLabel(ev.hour)}</td>
                    <td className={`${TD} text-text-2`}>
                      {fiscalLabel(ev.year, ev.quarter, DASH)}
                    </td>
                    <td className={TDR}>{num(ev.eps_estimate)}</td>
                    <td className={TDR}>{num(ev.eps_actual)}</td>
                    <td className={TDR}>{money(ev.revenue_estimate)}</td>
                    <td className={TDR}>{money(ev.revenue_actual)}</td>
                    <td className={TDR}>
                      <Signed value={ev.revenue_surprise_pct} render={(v) => pct(v)} />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </>
      )}
    </ViewShell>
  );
}

const UNIVERSES: { key: CalendarUniverse; label: string; hint: string }[] = [
  { key: 'large', label: 'Large caps', hint: 'Quarterly revenue estimate ≥ $1B' },
  { key: 'all', label: 'All US', hint: 'Every US company reporting' },
  { key: 'covered', label: 'KUBER covered', hint: 'Names with KUBER price history' },
];

function dayHeading(iso: string): string {
  return new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  });
}

/** Market-wide earnings calendar, one week at a time. ←/→ change week, ↑/↓ + Enter open a name. */
function EarningsCalendar({ panel, header }: { panel: PanelState; header?: React.ReactNode }) {
  const mode = useDataMode((s) => s.mode);
  const run = useTerminal((s) => s.run);
  const today = isoDate(new Date());
  const [start, setStart] = useState(() => weekStart(panel.args.from ?? today));
  const [universe, setUniverse] = useState<CalendarUniverse>(
    UNIVERSES.some((u) => u.key === panel.args.universe)
      ? (panel.args.universe as CalendarUniverse)
      : 'large',
  );
  const [filter, setFilter] = useState('');
  const [cursor, setCursor] = useState(-1);
  const end = addDays(start, 6);
  const res = useEarningsCalendar(start, end, universe);
  const rowsRef = useRef<HTMLDivElement>(null);

  const rows = useMemo(() => {
    const f = filter.trim().toUpperCase();
    const all = res.data?.data.rows ?? [];
    return f
      ? all.filter((r) => r.symbol.includes(f) || (r.name ?? '').toUpperCase().includes(f))
      : all;
  }, [res.data, filter]);
  const days = useMemo(() => groupBy(rows, (r) => r.date), [rows]);

  useEffect(() => setCursor(-1), [rows]);
  useEffect(() => {
    if (cursor < 0) return;
    rowsRef.current
      ?.querySelector<HTMLElement>(`[data-row="${cursor}"]`)
      ?.scrollIntoView({ block: 'nearest' });
  }, [cursor]);

  if (mode !== 'live')
    return (
      <>
        {header}
        <ViewMessage>
          The earnings calendar comes from Finnhub through the KUBER API, which is offline.
        </ViewMessage>
      </>
    );

  const open = (r: ApiCalendarRow) => r.security_id && run(panel.id, `${r.symbol} US ERN`);
  function onKeyDown(e: React.KeyboardEvent) {
    if ((e.target as HTMLElement).tagName === 'INPUT') return;
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault();
      setStart((s) => addDays(s, e.key === 'ArrowLeft' ? -7 : 7));
    } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'j' || e.key === 'k') {
      e.preventDefault();
      setCursor((c) => moveCursor(c, e.key === 'ArrowDown' || e.key === 'j' ? 1 : -1, rows.length));
    } else if (e.key === 'Enter' && cursor >= 0) {
      e.preventDefault();
      open(rows[cursor]!);
    }
  }

  let index = -1;
  return (
    <ViewShell
      footer={
        <Footer
          meta={res.data?.meta}
          note={`${rows.length} of ${res.data?.data.total ?? 0} reports · ←/→ week · Enter opens ERN`}
        />
      }
    >
      {header}
      <div
        tabIndex={0}
        onKeyDown={onKeyDown}
        className="outline-none"
        aria-label="Earnings calendar"
      >
        <div className="flex flex-wrap items-center gap-1.5 border-b border-line px-3 py-1.5">
          <button
            onClick={() => setStart(addDays(start, -7))}
            aria-label="Previous week"
            className="rounded-sm border border-line px-1.5 py-0.5 font-mono text-[0.6875rem] hover:bg-surface-2"
          >
            ◀
          </button>
          <span className="tabular min-w-[9.5rem] text-center font-mono text-[0.75rem] font-semibold">
            {shortDate(start)} – {shortDate(end)}
          </span>
          <button
            onClick={() => setStart(addDays(start, 7))}
            aria-label="Next week"
            className="rounded-sm border border-line px-1.5 py-0.5 font-mono text-[0.6875rem] hover:bg-surface-2"
          >
            ▶
          </button>
          {start !== weekStart(today) && (
            <button
              onClick={() => setStart(weekStart(today))}
              className="rounded-sm px-1.5 py-0.5 text-[0.6875rem] text-blue-600 hover:underline"
            >
              This week
            </button>
          )}
          <div className="ml-2">
            <Tabs items={UNIVERSES} value={universe} onChange={setUniverse} label="Universe" />
          </div>
          <input
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            placeholder="Filter symbol or name"
            aria-label="Filter symbol or name"
            className="ml-auto w-40 rounded-sm border border-line bg-surface px-1.5 py-0.5 font-mono text-[0.6875rem] outline-none focus:border-amber-500"
          />
        </div>
        {res.isLoading && !res.data ? (
          <ViewLoading />
        ) : res.error && !res.data ? (
          <ViewMessage tone="error">{errorText(res.error)}</ViewMessage>
        ) : rows.length === 0 ? (
          <ViewMessage>No earnings reports in this window for this universe.</ViewMessage>
        ) : (
          <div ref={rowsRef}>
            <table className="w-full text-[0.75rem]">
              <thead className={THEAD}>
                <tr>
                  <Th>Time</Th>
                  <Th>Symbol</Th>
                  <Th className="w-full">Company</Th>
                  <Th>Fiscal</Th>
                  <Th right>EPS est.</Th>
                  <Th right>EPS act.</Th>
                  <Th right>Surprise</Th>
                  <Th right className="hidden @3xl:table-cell">
                    Rev. est.
                  </Th>
                  <Th right className="hidden @3xl:table-cell">
                    Rev. act.
                  </Th>
                </tr>
              </thead>
              {days.map(([day, list]) => (
                <tbody key={day} className="tabular font-mono">
                  <tr className="bg-surface-2">
                    <td
                      colSpan={9}
                      className={`px-3 py-1 font-sans text-[0.6875rem] font-semibold ${day === today ? 'text-amber-text' : 'text-text-2'}`}
                    >
                      {dayHeading(day)}
                      {day === today && ' · Today'}
                      <span className="ml-2 font-mono font-normal text-text-3">
                        {list.length} report{list.length === 1 ? '' : 's'}
                      </span>
                    </td>
                  </tr>
                  {list.map((r) => {
                    index += 1;
                    const i = index;
                    const selected = i === cursor;
                    return (
                      <tr
                        key={`${r.symbol}-${r.date}`}
                        data-row={i}
                        onClick={() => open(r)}
                        onMouseEnter={() => setCursor(i)}
                        className={`h-6 border-b border-line/60 ${r.security_id ? 'cursor-pointer' : ''} ${selected ? 'bg-amber-50' : 'hover:bg-amber-50'}`}
                      >
                        <td className={`${TD} text-text-2`}>{hourLabel(r.hour)}</td>
                        <td className={`${TD} font-semibold text-blue-600`}>
                          {r.symbol}
                          {r.covered && (
                            <span
                              className="ml-1 text-amber-text"
                              title="KUBER has price history for this name"
                            >
                              ●
                            </span>
                          )}
                        </td>
                        <td className={`${TD} max-w-0 truncate font-sans`}>{r.name ?? DASH}</td>
                        <td className={`${TD} text-text-2`}>
                          {fiscalLabel(r.year, r.quarter, DASH)}
                        </td>
                        <td className={TDR}>{num(r.eps_estimate)}</td>
                        <td className={`${TDR} font-semibold`}>{num(r.eps_actual)}</td>
                        <td className={TDR}>
                          <Signed value={r.eps_surprise_pct} render={(v) => pct(v)} />
                        </td>
                        <td className={`${TDR} hidden @3xl:table-cell`}>
                          {money(r.revenue_estimate)}
                        </td>
                        <td className={`${TDR} hidden @3xl:table-cell`}>
                          {money(r.revenue_actual)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              ))}
            </table>
          </div>
        )}
      </div>
    </ViewShell>
  );
}

// ── HDS: insiders ─────────────────────────────────────────────────────────────

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const TXN_FILTERS = [
  { key: 'market', label: 'Open market (P/S)' },
  { key: 'all', label: 'All Form 4' },
] as const;

export function HdsView({ panel }: { panel: PanelState }) {
  const { info, data, res, fallback } = useCompanyGuard(panel, useInsiders);
  const [filter, setFilter] = useState<'market' | 'all'>('market');
  if (fallback || !info || !data) return fallback;
  const d = data.data;
  const s = d.summary;
  const txns: ApiInsiderTxn[] =
    filter === 'all' ? d.transactions : d.transactions.filter((t) => t.kind !== 'other');
  const lastFiled = d.transactions
    .map((t) => t.filing_date)
    .filter(Boolean)
    .sort()
    .at(-1);

  return (
    <ViewShell
      footer={
        <Footer meta={res.data?.meta} note="Institutional (13F) holders are on the roadmap" />
      }
    >
      <div className="grid grid-cols-2 border-l border-line @2xl:grid-cols-3 @7xl:grid-cols-6">
        <KpiTile
          label={`Net insider value (${s.window_months}M)`}
          value={<Signed value={s.net_value || 0} render={(v) => money(v)} />}
          sub={
            <span className="font-mono text-text-3">
              {s.net_shares > 0 ? '+' : ''}
              {shares(s.net_shares)} shares
            </span>
          }
        />
        <KpiTile
          label="Open-market buys"
          value={<span className="text-up">{s.buys}</span>}
          sub={<span className="font-mono text-text-3">{money(s.buy_value)}</span>}
        />
        <KpiTile
          label="Open-market sales"
          value={<span className="text-down">{s.sells}</span>}
          sub={<span className="font-mono text-text-3">{money(s.sell_value)}</span>}
        />
        <KpiTile label="Active insiders" value={s.insiders} />
        <KpiTile label="Form 4 rows (12M)" value={d.transactions.length} />
        <KpiTile label="Last filing" value={shortDate(lastFiled)} />
      </div>

      <SectionLabel>Net open-market activity by month (USD)</SectionLabel>
      <DivergingBars
        label="Net insider buying minus selling by month"
        items={d.monthly.map((m) => ({
          key: m.month,
          label: `${MONTHS[Number(m.month.slice(5)) - 1]} ${m.month.slice(2, 4)}`,
          value: m.transactions ? m.net_value : null,
          title: `${m.month}: bought ${money(m.buy_value)}, sold ${money(m.sell_value)} (${m.transactions} txns)`,
        }))}
        format={(v) => money(v, 1)}
      />

      <div className="grid gap-x-4 @7xl:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        <div>
          <SectionLabel>Top insiders · 12 months</SectionLabel>
          <table className="w-full text-[0.75rem]">
            <thead className={THEAD}>
              <tr>
                <Th className="w-full">Insider</Th>
                <Th right>Net value</Th>
                <Th right>Net shares</Th>
                <Th right>B/S</Th>
                <Th right>Holding</Th>
              </tr>
            </thead>
            <tbody className="tabular font-mono">
              {d.holders.map((h, i) => (
                <tr key={h.name} className={`h-6 ${i % 2 ? 'bg-surface-2' : ''}`}>
                  <td className={`${TD} max-w-0 truncate font-sans`} title={h.name}>
                    {h.name}
                  </td>
                  <td className={TDR}>
                    <Signed value={h.net_value || null} render={(v) => money(v, 1)} />
                  </td>
                  <td className={TDR}>
                    <Signed value={h.net_shares || null} render={(v) => shares(v)} />
                  </td>
                  <td className={`${TDR} text-text-2`}>
                    {h.buys}/{h.sells}
                  </td>
                  <td className={TDR}>{shares(h.held_after)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div>
          <div className="flex items-center justify-between pr-3">
            <SectionLabel>Transactions</SectionLabel>
            <Tabs items={TXN_FILTERS} value={filter} onChange={setFilter} label="Transactions" />
          </div>
          {txns.length === 0 ? (
            <ViewMessage>No open-market insider trades in the last 12 months.</ViewMessage>
          ) : (
            <table className="w-full text-[0.75rem]">
              <thead className={THEAD}>
                <tr>
                  <Th>Date</Th>
                  <Th className="w-full">Insider</Th>
                  <Th>Type</Th>
                  <Th right>Shares</Th>
                  <Th right>Price</Th>
                  <Th right>Value</Th>
                  <Th right className="hidden @min-[96rem]:table-cell">
                    Holding after
                  </Th>
                </tr>
              </thead>
              <tbody className="tabular font-mono">
                {txns.map((t, i) => {
                  const tone =
                    t.kind === 'buy' ? 'text-up' : t.kind === 'sell' ? 'text-down' : 'text-text-2';
                  return (
                    <tr
                      key={`${t.name}-${t.transaction_date}-${i}`}
                      className={`h-6 ${i % 2 ? 'bg-surface-2' : ''}`}
                    >
                      <td className={TD}>{t.transaction_date ?? DASH}</td>
                      <td className={`${TD} max-w-0 truncate font-sans`} title={t.name}>
                        {t.name}
                      </td>
                      <td className={`${TD} ${tone}`} title={t.label}>
                        {t.code || '?'}
                        <span className="ml-1 hidden font-sans text-[0.6875rem] @5xl:inline">
                          {t.label}
                          {t.derivative ? ' (deriv.)' : ''}
                        </span>
                      </td>
                      <td className={`${TDR} ${tone}`}>
                        {t.kind === 'sell' ? '-' : t.kind === 'buy' ? '+' : ''}
                        {shares(t.shares)}
                      </td>
                      <td className={TDR}>{num(t.price)}</td>
                      <td className={TDR}>{money(t.value, 1)}</td>
                      <td className={`${TDR} hidden @min-[96rem]:table-cell`}>
                        {shares(t.held_after)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </ViewShell>
  );
}

// ── RV: relative value ────────────────────────────────────────────────────────

type PeerKey = Exclude<keyof ApiPeerRow, 'security_id' | 'is_subject' | 'price_source'>;

interface PeerCol {
  key: PeerKey;
  label: string;
  render: (r: ApiPeerRow) => React.ReactNode;
  fmt?: (v: number | null) => string;
  hide?: string;
  /** Whether a higher value is "better" — sets the default sort direction. */
  higher?: boolean;
}

const PEER_COLS: PeerCol[] = [
  { key: 'price', label: 'Price', render: (r) => num(r.price), fmt: (v) => num(v) },
  {
    key: 'change_pct',
    label: 'Chg %',
    render: (r) => (r.change_pct == null ? DASH : <ChangeText pct={r.change_pct} />),
    fmt: (v) => (v == null ? DASH : formatPercent(v)),
    higher: true,
  },
  {
    key: 'market_cap',
    label: 'Mkt cap',
    render: (r) => money(r.market_cap, 1),
    fmt: (v) => money(v, 1),
    higher: true,
  },
  { key: 'pe', label: 'P/E', render: (r) => mult(r.pe), fmt: mult },
  {
    key: 'forward_pe',
    label: 'Fwd P/E',
    render: (r) => mult(r.forward_pe),
    fmt: mult,
    hide: 'hidden @7xl:table-cell',
  },
  { key: 'ev_ebitda', label: 'EV/EBITDA', render: (r) => mult(r.ev_ebitda), fmt: mult },
  {
    key: 'ps',
    label: 'P/S',
    render: (r) => mult(r.ps),
    fmt: mult,
    hide: 'hidden @min-[96rem]:table-cell',
  },
  {
    key: 'gross_margin',
    label: 'Gross m.',
    render: (r) => pct(r.gross_margin),
    fmt: (v) => pct(v),
    higher: true,
    hide: 'hidden @5xl:table-cell',
  },
  {
    key: 'operating_margin',
    label: 'Op. m.',
    render: (r) => pct(r.operating_margin),
    fmt: (v) => pct(v),
    higher: true,
  },
  {
    key: 'net_margin',
    label: 'Net m.',
    render: (r) => pct(r.net_margin),
    fmt: (v) => pct(v),
    higher: true,
    hide: 'hidden @5xl:table-cell',
  },
  {
    key: 'revenue_growth',
    label: 'Rev. g.',
    render: (r) => (r.revenue_growth == null ? DASH : <ChangeText pct={r.revenue_growth} />),
    fmt: (v) => (v == null ? DASH : formatPercent(v)),
    higher: true,
  },
  {
    key: 'eps_growth',
    label: 'EPS g.',
    render: (r) => (r.eps_growth == null ? DASH : <ChangeText pct={r.eps_growth} />),
    fmt: (v) => (v == null ? DASH : formatPercent(v)),
    higher: true,
    hide: 'hidden @7xl:table-cell',
  },
  {
    key: 'roe',
    label: 'ROE',
    render: (r) => pct(r.roe),
    fmt: (v) => pct(v),
    higher: true,
    hide: 'hidden @7xl:table-cell',
  },
  {
    key: 'dividend_yield',
    label: 'Div yld',
    render: (r) => pct(r.dividend_yield, 2),
    fmt: (v) => pct(v, 2),
    higher: true,
    hide: 'hidden @min-[96rem]:table-cell',
  },
  {
    key: 'beta',
    label: 'Beta',
    render: (r) => num(r.beta),
    fmt: (v) => num(v),
    hide: 'hidden @min-[96rem]:table-cell',
  },
  {
    key: 'return_52w',
    label: '52W',
    render: (r) => (r.return_52w == null ? DASH : <ChangeText pct={r.return_52w} />),
    fmt: (v) => (v == null ? DASH : formatPercent(v)),
    higher: true,
    hide: 'hidden @5xl:table-cell',
  },
];

/** Subject's rank among rows with a value (1 = highest). */
function rankOf(rows: ApiPeerRow[], key: PeerKey, subject: ApiPeerRow): string {
  const vals = rows.map((r) => r[key]).filter((v): v is number => typeof v === 'number');
  const v = subject[key];
  if (typeof v !== 'number' || vals.length < 2) return DASH;
  return `${vals.filter((x) => x > v).length + 1} of ${vals.length}`;
}

function premium(subject: number | null, med: number | null): number | null {
  if (subject == null || med == null || med <= 0 || subject <= 0) return null;
  return subject / med - 1;
}

export function RvView({ panel }: { panel: PanelState }) {
  const { info, data, res, fallback } = useCompanyGuard(panel, usePeers);
  const openElsewhere = useOpenElsewhere(panel.id);
  const [sort, setSort] = useState<PeerKey>('market_cap');
  const [desc, setDesc] = useState(true);
  const [cursor, setCursor] = useState(-1);
  const all = useMemo(() => data?.data.rows ?? [], [data]);
  const rows = useMemo(
    () =>
      sortRows(
        all,
        (r) => (sort === 'symbol' || sort === 'name' ? (r[sort] ?? null) : r[sort]),
        desc,
      ),
    [all, sort, desc],
  );
  const medians = useMemo(() => {
    const peers = all.filter((r) => !r.is_subject);
    return Object.fromEntries(
      PEER_COLS.map((c) => [c.key, median(peers.map((r) => r[c.key] as number | null))]),
    ) as Record<PeerKey, number | null>;
  }, [all]);

  if (fallback || !info || !data) return fallback;
  const subject = all.find((r) => r.is_subject);
  const sortBy = (k: PeerKey, higher?: boolean) => {
    if (sort === k) setDesc(!desc);
    else {
      setSort(k);
      setDesc(k === 'symbol' || k === 'name' ? false : (higher ?? false) || k === 'price');
    }
  };
  const open = (r: ApiPeerRow) => openElsewhere(`${r.symbol} US DES`);
  function onKeyDown(e: React.KeyboardEvent) {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'j' || e.key === 'k') {
      e.preventDefault();
      setCursor((c) => moveCursor(c, e.key === 'ArrowDown' || e.key === 'j' ? 1 : -1, rows.length));
    } else if (e.key === 'Enter' && cursor >= 0) {
      e.preventDefault();
      open(rows[cursor]!);
    }
  }
  const sortMark = (k: PeerKey) => (sort === k ? (desc ? ' ▼' : ' ▲') : '');

  return (
    <ViewShell
      footer={
        <Footer
          meta={res.data?.meta}
          note={`${all.length - 1} peers · click a column to sort · ↑/↓ + Enter opens DES elsewhere`}
        />
      }
    >
      {subject && (
        <div className="grid grid-cols-2 border-l border-line @2xl:grid-cols-3 @7xl:grid-cols-6">
          <KpiTile label="Mkt cap rank" value={rankOf(all, 'market_cap', subject)} />
          <KpiTile
            label="P/E vs peer median"
            value={<Signed value={premium(subject.pe, medians.pe)} render={(v) => pct(v)} />}
            sub={
              <span className="font-mono text-text-3">
                {mult(subject.pe)} vs {mult(medians.pe)}
              </span>
            }
          />
          <KpiTile
            label="EV/EBITDA vs median"
            value={
              <Signed
                value={premium(subject.ev_ebitda, medians.ev_ebitda)}
                render={(v) => pct(v)}
              />
            }
            sub={
              <span className="font-mono text-text-3">
                {mult(subject.ev_ebitda)} vs {mult(medians.ev_ebitda)}
              </span>
            }
          />
          <KpiTile
            label="Op. margin rank"
            value={rankOf(all, 'operating_margin', subject)}
            sub={<span className="font-mono text-text-3">{pct(subject.operating_margin)}</span>}
          />
          <KpiTile
            label="Revenue growth rank"
            value={rankOf(all, 'revenue_growth', subject)}
            sub={
              <span className="font-mono text-text-3">
                {subject.revenue_growth == null ? DASH : formatPercent(subject.revenue_growth)}
              </span>
            }
          />
          <KpiTile
            label="52W return rank"
            value={rankOf(all, 'return_52w', subject)}
            sub={
              <span className="font-mono text-text-3">
                {subject.return_52w == null ? DASH : formatPercent(subject.return_52w)}
              </span>
            }
          />
        </div>
      )}
      <div tabIndex={0} onKeyDown={onKeyDown} className="outline-none" aria-label="Peer table">
        <table className="w-full text-[0.75rem]">
          <thead className={THEAD}>
            <tr>
              <th scope="col" className="px-2 py-1.5 pl-3 text-left font-semibold">
                <button onClick={() => sortBy('symbol')} className="uppercase hover:text-text">
                  Ticker{sortMark('symbol')}
                </button>
              </th>
              <th
                scope="col"
                className="hidden w-full px-2 py-1.5 text-left font-semibold @3xl:table-cell"
              >
                <button onClick={() => sortBy('name')} className="uppercase hover:text-text">
                  Name{sortMark('name')}
                </button>
              </th>
              {PEER_COLS.map((c) => (
                <th
                  key={c.key}
                  scope="col"
                  aria-sort={sort === c.key ? (desc ? 'descending' : 'ascending') : 'none'}
                  className={`whitespace-nowrap px-2 py-1.5 text-right font-semibold ${c.hide ?? ''}`}
                >
                  <button
                    onClick={() => sortBy(c.key, c.higher)}
                    className="uppercase hover:text-text"
                  >
                    {c.label}
                    {sortMark(c.key)}
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="tabular font-mono">
            {rows.map((r, i) => {
              const selected = i === cursor;
              return (
                <tr
                  key={r.symbol}
                  onClick={() => open(r)}
                  onMouseEnter={() => setCursor(i)}
                  title={r.price_source ? `Price: ${r.price_source}` : undefined}
                  className={`h-6 cursor-pointer border-b border-line/60 ${
                    r.is_subject
                      ? 'bg-amber-50 font-semibold shadow-[inset_3px_0_0_var(--amber-500)]'
                      : selected
                        ? 'bg-surface-2'
                        : 'hover:bg-surface-2'
                  } ${selected ? 'outline outline-1 -outline-offset-1 outline-amber-500' : ''}`}
                >
                  <td className={`${TD} font-semibold text-blue-600`}>{r.symbol}</td>
                  <td className={`${TD} hidden max-w-0 truncate font-sans @3xl:table-cell`}>
                    {r.name ?? DASH}
                  </td>
                  {PEER_COLS.map((c) => (
                    <td key={c.key} className={`${TDR} ${c.hide ?? ''}`}>
                      {c.render(r)}
                    </td>
                  ))}
                </tr>
              );
            })}
          </tbody>
          <tfoot className="tabular font-mono text-text-2">
            <tr className="h-6 border-t border-line-strong bg-surface-2">
              <td className={`${TD} font-sans text-[0.6875rem] font-semibold`}>Peer median</td>
              <td className={`${TD} hidden @3xl:table-cell`} />
              {PEER_COLS.map((c) => (
                <td key={c.key} className={`${TDR} ${c.hide ?? ''}`}>
                  {c.fmt ? c.fmt(medians[c.key]) : DASH}
                </td>
              ))}
            </tr>
          </tfoot>
        </table>
      </div>
    </ViewShell>
  );
}

// ── DES: analyst view and key metrics ─────────────────────────────────────────

const RECO_SEGMENTS: { key: keyof ApiRecommendation; label: string; bg: string }[] = [
  { key: 'strong_buy', label: 'Strong buy', bg: 'bg-up' },
  { key: 'buy', label: 'Buy', bg: 'bg-up/55' },
  { key: 'hold', label: 'Hold', bg: 'bg-flat/45' },
  { key: 'sell', label: 'Sell', bg: 'bg-down/55' },
  { key: 'strong_sell', label: 'Strong sell', bg: 'bg-down' },
];

function RecoBar({ r, thin = false }: { r: ApiRecommendation; thin?: boolean }) {
  return (
    <div
      className={`flex w-full overflow-hidden rounded-sm bg-line ${thin ? 'h-1.5' : 'h-3'}`}
      role="img"
      aria-label={RECO_SEGMENTS.map((s) => `${s.label} ${r[s.key]}`).join(', ')}
    >
      {RECO_SEGMENTS.map((s) => {
        const n = r[s.key] as number;
        return n > 0 ? (
          <div
            key={s.key}
            className={s.bg}
            style={{ width: `${(n / (r.total || 1)) * 100}%` }}
            title={`${s.label}: ${n}`}
          />
        ) : null;
      })}
    </div>
  );
}

function formatMetric(item: ApiMetricItem): React.ReactNode {
  const v = item.value;
  if (typeof v === 'string') return item.unit === 'date' ? shortDate(v) : v;
  switch (item.unit) {
    case 'usd':
      return money(v);
    case 'x':
      return mult(v);
    case 'pct':
      return /Return|Growth|Relative/.test(item.key) ? (
        <Signed value={v} render={(x) => pct(x)} />
      ) : (
        pct(v, item.key.includes('Dividend') ? 2 : 1)
      );
    default:
      return item.key.includes('Volume') ? formatCompact(v, { decimals: 1 }) : num(v);
  }
}

/** Analyst recommendation bar and monthly trend, for the DES sidebar (US listings, live API). */
export function DesAnalysts({ info }: { info: SecurityInfo }) {
  const avail = useCompanyAvailability(info);
  const analysts = useAnalysts(info);
  if (!avail.enabled) return null;
  const a = analysts.data?.data;
  const latest = a?.latest;
  const tone = consensusTone(latest?.score ?? null);
  return (
    <div>
      <SectionLabel>Analyst recommendations</SectionLabel>
      {analysts.isLoading ? (
        <ViewLoading />
      ) : !latest ? (
        <p className="px-3 text-[0.75rem] text-text-3">
          {analysts.error ? errorText(analysts.error) : 'No analyst coverage.'}
        </p>
      ) : (
        <div className="px-3">
          <div className="flex items-baseline justify-between gap-2">
            <span className={`text-[0.9375rem] font-bold ${DIR_TEXT[tone]}`}>{a?.consensus}</span>
            <span className="tabular font-mono text-[0.6875rem] text-text-2">
              {latest.score?.toFixed(2)} / 5
            </span>
          </div>
          <div className="mb-1.5 font-mono text-[0.625rem] text-text-3">
            {latest.total} analysts · {latest.period.slice(0, 7)} · 1 = strong buy
          </div>
          <RecoBar r={latest} />
          <div className="mt-1 grid grid-cols-2 gap-x-2 font-mono text-[0.625rem] text-text-2">
            {RECO_SEGMENTS.map((s) => (
              <span key={s.key} className="flex items-center gap-1">
                <span className={`inline-block h-2 w-2 rounded-[1px] ${s.bg}`} />
                {s.label}
                <span className="tabular ml-auto">{latest[s.key] as number}</span>
              </span>
            ))}
          </div>
          {a && a.trends.length > 1 && (
            <div className="mt-2 grid grid-cols-[3.25rem_1fr_2rem] items-center gap-x-2 gap-y-1 font-mono text-[0.625rem] text-text-3">
              {a.trends.slice(0, 4).map((t) => (
                <div key={t.period} className="contents">
                  <span>{t.period.slice(0, 7)}</span>
                  <RecoBar r={t} thin />
                  <span className="tabular text-right">{t.score?.toFixed(2) ?? DASH}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/** Curated key metrics (valuation, profitability, growth…) for DES (US listings, live API). */
export function DesKeyMetrics({ info }: { info: SecurityInfo }) {
  const avail = useCompanyAvailability(info);
  const metrics = useMetrics(info);
  if (!avail.enabled) return null;
  const groups = metrics.data?.data.groups ?? [];
  if (metrics.isLoading)
    return (
      <>
        <SectionLabel>Key metrics</SectionLabel>
        <ViewLoading />
      </>
    );
  if (groups.length === 0) return null;
  return (
    <div>
      <SectionLabel>Key metrics</SectionLabel>
      <div className="grid gap-x-6 gap-y-2 px-3 @2xl:grid-cols-2 @7xl:grid-cols-3">
        {groups.map((g) => (
          <div key={g.key}>
            <div className="mb-0.5 border-b border-line pb-0.5 text-[0.625rem] font-semibold uppercase tracking-[0.06em] text-text-3">
              {g.label}
            </div>
            <dl className="grid grid-cols-[1fr_auto] gap-x-2 gap-y-0.5 text-[0.75rem]">
              {g.items.map((it) => (
                <div key={it.key} className="contents">
                  <dt className="truncate text-text-2">{it.label}</dt>
                  <dd className="tabular text-right font-mono">{formatMetric(it)}</dd>
                </div>
              ))}
            </dl>
          </div>
        ))}
      </div>
      <p className="px-3 pt-1 font-mono text-[0.625rem] text-text-3">
        Finnhub · TTM unless stated · as of {formatAsOf(metrics.data?.meta.as_of) ?? DASH}
      </p>
    </div>
  );
}

// ── ANR: analyst recommendations ──────────────────────────────────────────────

/** Net change in buy-side votes (strong buy + buy) and the score between two months. */
export function recoShift(
  now: ApiRecommendation,
  before: ApiRecommendation | undefined,
): { buys: number; score: number | null } | null {
  if (!before) return null;
  const buys = now.strong_buy + now.buy - (before.strong_buy + before.buy);
  const score = now.score !== null && before.score !== null ? now.score - before.score : null;
  return { buys, score };
}

/**
 * ANR: Wall Street recommendation counts by month, the consensus, and how it has moved.
 * US listings, from Finnhub's recommendation trends.
 */
export function AnrView({ panel }: { panel: PanelState }) {
  const { info, data, res, fallback } = useCompanyGuard(panel, useAnalysts);
  if (fallback || !info || !data) return fallback;
  const a = data.data;
  const latest = a.latest;
  if (!latest)
    return <ViewMessage>No analyst recommendations are published for {info.display}.</ViewMessage>;
  const tone = consensusTone(latest.score);
  const m1 = recoShift(latest, a.trends[1]);
  const m3 = recoShift(latest, a.trends[3]);
  const buyShare = (latest.strong_buy + latest.buy) / (latest.total || 1);
  const sellShare = (latest.sell + latest.strong_sell) / (latest.total || 1);
  const move = (s: { buys: number; score: number | null } | null) =>
    s === null ? (
      DASH
    ) : (
      <span className={s.buys > 0 ? 'text-up' : s.buys < 0 ? 'text-down' : 'text-text-2'}>
        {s.buys > 0 ? '+' : ''}
        {s.buys} buy{Math.abs(s.buys) === 1 ? '' : 's'}
      </span>
    );

  return (
    <ViewShell
      footer={<Footer meta={res.data?.meta} note="Score: 1 = strong buy, 5 = strong sell" />}
    >
      <div className="grid grid-cols-2 border-l border-line @2xl:grid-cols-4">
        <KpiTile
          label="Consensus"
          value={<span className={DIR_TEXT[tone]}>{a.consensus ?? DASH}</span>}
          sub={<span className="text-text-3">{latest.score?.toFixed(2) ?? DASH} / 5</span>}
        />
        <KpiTile
          label="Analysts"
          value={String(latest.total)}
          sub={<span className="text-text-3">{latest.period.slice(0, 7)}</span>}
        />
        <KpiTile
          label="Buy / sell"
          value={`${pct(buyShare, 0)} / ${pct(sellShare, 0)}`}
          sub={<span className="text-text-3">{pct(1 - buyShare - sellShare, 0)} hold</span>}
        />
        <KpiTile
          label="Change"
          value={move(m1)}
          sub={
            <span className="text-text-3">
              1 month · 3 months {m3 ? `${m3.buys > 0 ? '+' : ''}${m3.buys}` : DASH}
            </span>
          }
        />
      </div>

      <SectionLabel>By month</SectionLabel>
      <table className="w-full font-mono text-[0.75rem] tabular">
        <thead>
          <tr className="h-6 border-b border-line text-right font-sans text-[0.625rem] uppercase tracking-[0.06em] text-text-3">
            <th scope="col" className="px-3 text-left font-semibold">
              Month
            </th>
            <th scope="col" className="w-[40%] px-3 text-left font-semibold">
              Mix
            </th>
            {RECO_SEGMENTS.map((s) => (
              <th key={s.key} scope="col" className="px-2 font-semibold">
                {s.label}
              </th>
            ))}
            <th scope="col" className="px-3 font-semibold">
              Score
            </th>
          </tr>
        </thead>
        <tbody>
          {a.trends.map((t) => (
            <tr key={t.period} className="h-6 border-b border-line text-right">
              <td className="px-3 text-left">{t.period.slice(0, 7)}</td>
              <td className="px-3">
                <RecoBar r={t} />
              </td>
              {RECO_SEGMENTS.map((s) => (
                <td key={s.key} className="px-2">
                  {t[s.key] as number}
                </td>
              ))}
              <td className={`px-3 ${DIR_TEXT[consensusTone(t.score)]}`}>
                {t.score?.toFixed(2) ?? DASH}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="px-3 py-1.5 text-[0.6875rem] text-text-3">
        Counts of published ratings each month. Price targets are not available on the free data
        plan.
      </p>
    </ViewShell>
  );
}

// ── IPO: calendar ─────────────────────────────────────────────────────────────

const IPO_STATUS: Record<ApiIpo['status'], { label: string; tone: string }> = {
  expected: { label: 'Expected', tone: 'text-blue-600' },
  priced: { label: 'Priced', tone: 'text-up' },
  filed: { label: 'Filed', tone: 'text-text-2' },
  withdrawn: { label: 'Withdrawn', tone: 'text-down' },
};

function ipoPrice(r: ApiIpo): string {
  if (r.price_low === null) return DASH;
  return r.price_high !== null && r.price_high !== r.price_low
    ? `${num(r.price_low)}–${num(r.price_high)}`
    : num(r.price_low);
}

function isoDay(offset: number): string {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + offset);
  return d.toISOString().slice(0, 10);
}

/** IPO: US IPOs over the last and next 30 days. "IPO spac=0" hides blank-cheque companies. */
export function IpoView({ panel }: { panel: PanelState }) {
  const mode = useDataMode((s) => s.mode);
  const [from] = useState(() => isoDay(-30));
  const [to] = useState(() => isoDay(30));
  const res = useIpoCalendar(from, to);
  const [showSpacs, setShowSpacs] = useState(panel.args.spac !== '0');
  const [status, setStatus] = useState<'all' | ApiIpo['status']>('all');
  const run = useTerminal((s) => s.run);

  if (mode !== 'live')
    return (
      <ViewMessage>
        The IPO calendar comes from Finnhub through the KUBER API, which is offline.
      </ViewMessage>
    );
  if (res.isLoading) return <ViewLoading />;
  if (res.error && !res.data) return <ViewMessage tone="error">{errorText(res.error)}</ViewMessage>;
  const all = res.data?.data.rows ?? [];
  const rows = all.filter(
    (r) => (showSpacs || !r.spac) && (status === 'all' || r.status === status),
  );
  const today = isoDay(0);
  const upcoming = rows.filter((r) => r.date >= today);
  const past = rows.filter((r) => r.date < today);
  const counts = (s: ApiIpo['status']) => all.filter((r) => r.status === s).length;

  const table = (list: ApiIpo[]) => (
    <table className="w-full font-mono text-[0.75rem] tabular">
      <thead>
        <tr className="h-6 border-b border-line text-right font-sans text-[0.625rem] uppercase tracking-[0.06em] text-text-3">
          <th scope="col" className="px-3 text-left font-semibold">
            Date
          </th>
          <th scope="col" className="px-3 text-left font-semibold">
            Company
          </th>
          <th scope="col" className="px-3 text-left font-semibold">
            Status
          </th>
          <th scope="col" className="px-3 font-semibold">
            Price
          </th>
          <th scope="col" className="px-3 font-semibold">
            Shares
          </th>
          <th scope="col" className="px-3 font-semibold">
            Deal size
          </th>
        </tr>
      </thead>
      <tbody>
        {list.map((r) => (
          <tr key={`${r.date}-${r.name}`} className="h-6 border-b border-line text-right">
            <td className="px-3 text-left whitespace-nowrap">{shortDate(r.date)}</td>
            <td className="max-w-[20rem] truncate px-3 text-left font-sans">
              {r.symbol && r.status === 'priced' ? (
                <button
                  onClick={() => run(panel.id, `${r.symbol} US DES`)}
                  className="mr-1.5 font-mono font-semibold hover:text-blue-600"
                >
                  {r.symbol}
                </button>
              ) : (
                r.symbol && <span className="mr-1.5 font-mono font-semibold">{r.symbol}</span>
              )}
              {r.name}
              {r.spac && <span className="ml-1.5 text-[0.625rem] text-text-3">SPAC</span>}
              {r.exchange && (
                <span className="ml-1.5 text-[0.625rem] text-text-3">{r.exchange}</span>
              )}
            </td>
            <td className={`px-3 text-left font-sans ${IPO_STATUS[r.status].tone}`}>
              {IPO_STATUS[r.status].label}
            </td>
            <td className="px-3">{ipoPrice(r)}</td>
            <td className="px-3">{shares(r.shares)}</td>
            <td className="px-3">{r.value !== null ? money(r.value, 1) : DASH}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );

  return (
    <ViewShell footer={<Footer meta={res.data?.meta} note={`${from} to ${to}`} />}>
      <div className="flex flex-wrap items-center gap-3 border-b border-line px-3 py-1.5 text-[0.6875rem]">
        <Tabs
          label="IPO status"
          items={(['all', 'expected', 'priced', 'filed', 'withdrawn'] as const).map((k) => ({
            key: k,
            label: `${k === 'all' ? 'All' : IPO_STATUS[k].label} ${k === 'all' ? all.length : counts(k)}`,
          }))}
          value={status}
          onChange={setStatus}
        />
        <label className="ml-auto flex items-center gap-1.5 text-text-2">
          <input
            type="checkbox"
            checked={showSpacs}
            onChange={(e) => setShowSpacs(e.target.checked)}
          />
          Include SPACs
        </label>
      </div>
      {rows.length === 0 ? (
        <p className="p-4 text-[0.75rem] text-text-2">No IPOs match these filters.</p>
      ) : (
        <>
          {upcoming.length > 0 && (
            <>
              <SectionLabel>Coming up ({upcoming.length})</SectionLabel>
              {table([...upcoming].reverse())}
            </>
          )}
          {past.length > 0 && (
            <>
              <SectionLabel>Last 30 days ({past.length})</SectionLabel>
              {table(past)}
            </>
          )}
        </>
      )}
    </ViewShell>
  );
}
