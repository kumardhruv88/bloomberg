'use client';

import { formatPercent, type PanelState } from '@kuber/core';
import { SERIES_VARS } from '@kuber/ui';
import { useMemo, useState } from 'react';
import { useBars, useCloses, useSecurity } from '../data/hooks';
import { useDataMode } from '../data/mode';
import {
  drawdowns,
  monthlyReturns,
  monthStats,
  periodReturns,
  regressWeekly,
} from '../data/performance';
import { benchmarkFor } from './analytics';
import { LineChart, type LineSpec } from './line-chart';
import { FIELD, Kpis, Note, Table, Td, Th, Toolbar } from './table';
import {
  ChangeText,
  errorText,
  KpiTile,
  LiveOnly,
  Pills,
  SectionLabel,
  ViewFooter,
  ViewLoading,
  ViewMessage,
  ViewShell,
} from './ui';
import { XyChart } from './xy-chart';

const MONTHS = 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ');
const p1 = (v: number | null) => formatPercent(v, { decimals: 1 });

/** The security with its whole daily history (up to 20 years). */
function useHistory(panel: PanelState) {
  const security = useSecurity(panel.security);
  const series = useBars(security.data, 5000);
  const error = security.error ?? series.error;
  let fallback: React.ReactNode = null;
  if (!panel.security) fallback = <ViewMessage>Load a security first, e.g. AAPL US.</ViewMessage>;
  else if (error) fallback = <ViewMessage tone="error">{errorText(error)}</ViewMessage>;
  else if (security.data === null)
    fallback = <ViewMessage tone="error">No matching security.</ViewMessage>;
  else if (!series.data) fallback = <ViewLoading />;
  else if (series.data.bars.length < 2)
    fallback = <ViewMessage>No price history is loaded for this security.</ViewMessage>;
  return { info: security.data ?? null, series: series.data ?? null, fallback };
}

/** Red to green wash; strength follows the size of the move, full at 10%. */
function heat(v: number | null): React.CSSProperties | undefined {
  if (v === null) return undefined;
  const share = Math.round(Math.min(Math.abs(v) / 0.1, 1) * 45);
  return {
    background: `color-mix(in srgb, var(--${v < 0 ? 'down' : 'up'}) ${share}%, transparent)`,
  };
}

// ── SEAG ─────────────────────────────────────────────────────────────────────

export function SeagView({ panel }: { panel: PanelState }) {
  const { series, fallback } = useHistory(panel);
  const rows = useMemo(() => monthlyReturns(series?.bars ?? []), [series]);
  const current = series?.asOf?.slice(0, 7);
  const stats = useMemo(() => monthStats(rows, current), [rows, current]);
  if (fallback || !series) return fallback;
  const cell = 'tabular px-1.5 py-1 text-right font-mono whitespace-nowrap';
  return (
    <ViewShell
      footer={
        <ViewFooter
          source={series.source}
          asOf={series.asOf}
          note="Price returns, without dividends · averages leave out the month in progress"
        />
      }
    >
      <Table
        head={
          <>
            <Th left>Year</Th>
            {MONTHS.map((m) => (
              <Th key={m}>{m}</Th>
            ))}
            <Th>Year</Th>
          </>
        }
      >
        <tr>
          <th scope="row" className="px-2 py-1 text-left font-semibold">
            Average
          </th>
          {stats.map((s, i) => (
            <td key={i} style={heat(s.average)} className={`${cell} font-semibold`}>
              {p1(s.average)}
            </td>
          ))}
          <td />
        </tr>
        <tr>
          <th scope="row" className="whitespace-nowrap px-2 py-1 text-left font-semibold">
            Years up
          </th>
          {stats.map((s, i) => (
            <td key={i} className={`${cell} text-text-2`} title={`${s.count} years`}>
              {s.up === null ? '—' : `${Math.round(s.up * 100)}%`}
            </td>
          ))}
          <td />
        </tr>
        {rows.map((r) => (
          <tr key={r.year}>
            <th scope="row" className="px-2 py-1 text-left font-mono font-semibold">
              {r.year}
            </th>
            {r.months.map((m, i) => (
              <td key={i} style={heat(m)} className={cell}>
                {m === null ? '' : p1(m)}
              </td>
            ))}
            <td className={`${cell} font-semibold`}>
              {p1(r.total)}
              {r.partial && <span title="Part of the year">*</span>}
            </td>
          </tr>
        ))}
      </Table>
      <Note>
        * Part of the year. With {rows.length} years of history a strong month can be chance, so
        treat a pattern as a question to check, not a reason to trade.
      </Note>
    </ViewShell>
  );
}

// ── PERF ─────────────────────────────────────────────────────────────────────

export function PerfView({ panel }: { panel: PanelState }) {
  const { series, fallback } = useHistory(panel);
  const bars = useMemo(() => series?.bars ?? [], [series]);
  const periods = useMemo(() => periodReturns(bars), [bars]);
  const years = useMemo(() => monthlyReturns(bars), [bars]);
  const falls = useMemo(() => drawdowns(bars), [bars]);
  const lines = useMemo<LineSpec[]>(
    () => [
      {
        name: 'Below peak',
        color: 'var(--down)',
        points: falls.map((d) => ({ time: d.time, value: d.value * 100 })),
      },
    ],
    [falls],
  );
  if (fallback || !series) return fallback;
  const worst = falls.reduce((a, b) => (b.value < a.value ? b : a));
  return (
    <ViewShell
      footer={
        <ViewFooter
          source={series.source}
          asOf={series.asOf}
          note="Price returns, without dividends"
        />
      }
    >
      <Kpis>
        <KpiTile label="Below its peak now" value={p1(falls.at(-1)!.value)} />
        <KpiTile label="Worst fall" value={p1(worst.value)} sub={worst.time} />
        <KpiTile
          label="Best year"
          value={p1(Math.max(...years.map((y) => (y.partial ? -1 : (y.total ?? -1)))))}
        />
        <KpiTile label="History from" value={bars[0]!.time} />
      </Kpis>
      <div className="grid @2xl:grid-cols-2">
        <div>
          <SectionLabel>Return by period</SectionLabel>
          <Table
            head={
              <>
                <Th left>Period</Th>
                <Th>From</Th>
                <Th>Return</Th>
                <Th>Per year</Th>
              </>
            }
          >
            {periods.map((p) => (
              <tr key={p.key}>
                <Td left className="font-mono font-semibold">
                  {p.key}
                </Td>
                <Td className="text-text-3">{p.from ?? '—'}</Td>
                <Td>{p.total === null ? '—' : <ChangeText pct={p.total} />}</Td>
                <Td>{p.yearly === null ? '' : p1(p.yearly)}</Td>
              </tr>
            ))}
          </Table>
        </div>
        <div>
          <SectionLabel>Return by year</SectionLabel>
          <Table
            head={
              <>
                <Th left>Year</Th>
                <Th>Return</Th>
              </>
            }
          >
            {years.map((y) => (
              <tr key={y.year}>
                <Td left className="font-mono font-semibold">
                  {y.year}
                  {y.partial && <span className="font-normal text-text-3"> part</span>}
                </Td>
                <Td>{y.total === null ? '—' : <ChangeText pct={y.total} />}</Td>
              </tr>
            ))}
          </Table>
        </div>
      </div>
      <SectionLabel>Fall from the highest close so far, %</SectionLabel>
      <LineChart lines={lines} height={200} />
    </ViewShell>
  );
}

// ── BETA ─────────────────────────────────────────────────────────────────────

const SPANS = { '1Y': 366, '2Y': 731, '5Y': 1827 } as const;
type Span = keyof typeof SPANS;

export function BetaView({ panel }: { panel: PanelState }) {
  const mode = useDataMode((s) => s.mode);
  const security = useSecurity(panel.security);
  const symbol = security.data?.display;
  const [picked, setPicked] = useState(panel.args.vs?.replace(/_/g, ' ').toUpperCase() ?? '');
  const [draft, setDraft] = useState('');
  const [span, setSpan] = useState<Span>('2Y');
  const benchmark = picked || (symbol ? benchmarkFor(symbol) : '');
  const res = useCloses(symbol ? [symbol, benchmark] : [], SPANS[span]);
  const fit = useMemo(() => {
    const [a, b] = res.data?.data ?? [];
    return a && b ? regressWeekly(a, b) : null;
  }, [res.data]);

  if (mode === 'sample') return <LiveOnly />;
  if (security.data === null) return <ViewMessage tone="error">No matching security.</ViewMessage>;
  const xs = fit?.points.map((p) => p.x) ?? [];
  const ends = xs.length ? [Math.min(...xs), Math.max(...xs)] : [];
  return (
    <ViewShell
      footer={
        <ViewFooter
          source={res.data?.meta.source}
          asOf={fit?.points.at(-1)?.time}
          note="Weekly price returns, least squares"
        />
      }
    >
      <Toolbar>
        <span className="font-mono font-semibold">
          {symbol ?? '…'} against {benchmark}
        </span>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (draft.trim()) setPicked(draft.trim().toUpperCase());
            setDraft('');
          }}
        >
          <input
            aria-label="Benchmark"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder="Benchmark, e.g. NDX"
            className={`${FIELD} w-40`}
          />
        </form>
        <div className="ml-auto">
          <Pills
            items={Object.keys(SPANS) as Span[]}
            value={span}
            onChange={setSpan}
            label="Window"
          />
        </div>
      </Toolbar>
      {res.error ? (
        <ViewMessage tone="error">{errorText(res.error)}</ViewMessage>
      ) : res.isFetching && !fit ? (
        <ViewLoading />
      ) : !fit ? (
        <ViewMessage>
          Not enough shared weeks of prices to measure this. Try a longer window or another
          benchmark.
        </ViewMessage>
      ) : (
        <>
          <Kpis>
            <KpiTile label="Beta" value={fit.beta.toFixed(2)} sub={`± ${fit.error.toFixed(2)}`} />
            <KpiTile label="Alpha per week" value={formatPercent(fit.alpha)} />
            <KpiTile label="Explained (R²)" value={`${Math.round(fit.r2 * 100)}%`} />
            <KpiTile label="Weeks" value={fit.points.length} />
          </Kpis>
          <Note>
            When {benchmark} moved 1% in a week, {symbol} moved about {fit.beta.toFixed(2)}% on
            average. {benchmark} explains {Math.round(fit.r2 * 100)}% of its weekly moves.
          </Note>
          <XyChart
            x={ends}
            lines={[
              {
                name: 'Best fit',
                color: SERIES_VARS[0]!,
                y: ends.map((v) => fit.alpha + fit.beta * v),
              },
            ]}
            dots={fit.points.map((p) => ({
              x: p.x,
              y: p.y,
              title: `${p.time}: ${benchmark} ${p1(p.x)}, ${symbol} ${p1(p.y)}`,
            }))}
            label={`Weekly returns of ${symbol} against ${benchmark}; beta ${fit.beta.toFixed(2)}`}
            formatX={(v) => formatPercent(v, { decimals: 0 })}
            formatY={(v) => formatPercent(v, { decimals: 0 })}
            xTitle={`${benchmark}, weekly return`}
            height={280}
          />
        </>
      )}
    </ViewShell>
  );
}
