'use client';

import {
  alignOnDates,
  annualizedVol,
  atr,
  bollinger,
  correlation,
  formatNumber,
  formatPercent,
  formatSecurity,
  macd,
  maxDrawdown,
  periodReturn,
  returns,
  rsi,
  sma,
  type PanelState,
} from '@kuber/core';
import { SERIES_VARS } from '@kuber/ui';
import type { ApiCloseSeries } from '@/lib/api/client';
import { useMemo, useState } from 'react';
import { useCloses, useMonitor, useStatus } from '../data/hooks';
import { useDataMode } from '../data/mode';
import { CONE_WINDOWS, logReturns, rollingVol, volCone } from '../data/volatility';
import { numberSystemFor, priceDecimalsFor, type Bar } from '../data/source';
import { LineChart, type LineSpec } from './line-chart';
import { useSecurityView } from './security-view';
import {
  ChangeText,
  KpiTile,
  SectionLabel,
  Sparkline,
  ViewFooter,
  ViewLoading,
  ViewMessage,
  ViewShell,
} from './ui';

const errorText = (err: unknown) => (err instanceof Error ? err.message : String(err));

function LiveOnly() {
  return (
    <ViewMessage>
      This analytic runs on the KUBER price store and needs the API. Start it (see README) or set
      SET → Market data to Auto.
    </ViewMessage>
  );
}

function Pills<T extends string>({
  items,
  value,
  onChange,
  label,
}: {
  items: readonly T[] | readonly { key: T; label: string }[];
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

const WINDOWS = { '1M': 31, '3M': 92, '6M': 183, '1Y': 366, '2Y': 731 } as const;
type Window = keyof typeof WINDOWS;
const pct1 = (v: number | null) => formatPercent(v, { decimals: 1 });

// ── COMP: compare returns ─────────────────────────────────────────────────────

/** Benchmark to compare against by default. */
function benchmarkFor(display: string): string {
  if (display.endsWith(' IN')) return 'NIFTY';
  if (display.endsWith(' US')) return 'SPX';
  if (display.endsWith('USD') && display.length === 6) return 'BTCUSD';
  return 'NIFTY';
}

export function CompView({ panel }: { panel: PanelState }) {
  const mode = useDataMode((s) => s.mode);
  const base = panel.security
    ? formatSecurity(panel.security).replace(/ (CRYPTO|FX|GOVT|INDEX)$/, '')
    : 'NIFTY';
  const [extra, setExtra] = useState<string[]>(() =>
    panel.args.with
      ? panel.args.with
          .split(',')
          .map((s) => s.trim().toUpperCase())
          .filter(Boolean)
      : [benchmarkFor(base)].filter((b) => b !== base),
  );
  const [input, setInput] = useState('');
  const [win, setWin] = useState<Window>('1Y');
  const symbols = useMemo(
    () => [base, ...extra.filter((e) => e !== base)].slice(0, 5),
    [base, extra],
  );
  const res = useCloses(symbols, WINDOWS[win]);

  const rows = useMemo(
    () =>
      (res.data?.data ?? []).map((s, i) => {
        const first = s.closes[0];
        return {
          s,
          color: SERIES_VARS[i % SERIES_VARS.length]!,
          ret: periodReturn(s.closes),
          vol: annualizedVol(s.closes),
          dd: maxDrawdown(s.closes),
          points: first
            ? s.dates.map((d, j) => ({ time: d, value: (s.closes[j]! / first - 1) * 100 }))
            : [],
        };
      }),
    [res.data],
  );
  const lines: LineSpec[] = useMemo(
    () =>
      rows
        .filter((r) => r.points.length)
        .map((r) => ({ name: r.s.display, color: r.color, points: r.points })),
    [rows],
  );
  const pctFmt = useMemo(() => (v: number) => `${v >= 0 ? '+' : ''}${v.toFixed(1)}%`, []);

  if (mode === 'sample') return <LiveOnly />;
  const add = () => {
    const sym = input.trim().toUpperCase();
    if (sym && !symbols.includes(sym) && symbols.length < 5) setExtra([...extra, sym]);
    setInput('');
  };
  const missing = symbols.filter(
    (sym) =>
      res.data && !res.data.data.some((s) => s.display === sym || s.ticker === sym.split(' ')[0]),
  );

  return (
    <ViewShell
      footer={
        <ViewFooter
          source={res.data?.meta.source}
          asOf={res.data?.meta.as_of}
          note="Total price return, rebased to 0% · up to 5 securities"
        />
      }
    >
      <div className="flex flex-wrap items-center gap-2 border-b border-line px-3 py-1.5">
        {symbols.map((sym, i) => (
          <span
            key={sym}
            className="flex items-center gap-1 rounded-sm border border-line px-1.5 py-0.5 font-mono text-[0.6875rem] font-semibold"
          >
            <span
              className="h-2 w-2 rounded-full"
              style={{ background: SERIES_VARS[i] }}
              aria-hidden
            />
            {sym}
            {i > 0 && (
              <button
                aria-label={`Remove ${sym}`}
                onClick={() => setExtra(extra.filter((e) => e !== sym))}
                className="text-text-3 hover:text-down"
              >
                ×
              </button>
            )}
          </span>
        ))}
        {symbols.length < 5 && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              add();
            }}
          >
            <input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Add: TCS IN, ETHUSD…"
              aria-label="Add security to compare"
              className="w-40 rounded-sm border border-line bg-surface px-2 py-0.5 font-mono text-[0.6875rem] outline-none focus:border-amber-500"
            />
          </form>
        )}
        <div className="ml-auto">
          <Pills
            items={Object.keys(WINDOWS) as Window[]}
            value={win}
            onChange={setWin}
            label="Window"
          />
        </div>
      </div>
      {res.isLoading ? (
        <ViewLoading />
      ) : res.error ? (
        <ViewMessage tone="error">{errorText(res.error)}</ViewMessage>
      ) : (
        <>
          <LineChart lines={lines} format={pctFmt} zeroLine />
          <table className="w-full text-[0.75rem]">
            <thead>
              <tr className="border-y border-line text-[0.625rem] uppercase tracking-[0.06em] text-text-2">
                {[
                  'Security',
                  'Name',
                  `Return ${win}`,
                  'Ann. volatility',
                  'Max drawdown',
                  'Last',
                ].map((h, i) => (
                  <th
                    key={h}
                    scope="col"
                    className={`px-3 py-1.5 font-semibold ${i > 1 ? 'text-right' : 'text-left'}`}
                  >
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="tabular font-mono">
              {rows.map((r) => (
                <tr key={r.s.security_id} className="h-6">
                  <td className="px-3 font-semibold">
                    <span
                      className="mr-1.5 inline-block h-2 w-2 rounded-full"
                      style={{ background: r.color }}
                      aria-hidden
                    />
                    {r.s.display}
                  </td>
                  <td className="max-w-0 truncate px-3 font-sans text-text-2">{r.s.name}</td>
                  <td className="px-3 text-right">
                    {r.ret === null ? '—' : <ChangeText pct={r.ret} />}
                  </td>
                  <td className="px-3 text-right">
                    {r.vol === null ? '—' : formatPercent(r.vol, { signed: false, decimals: 1 })}
                  </td>
                  <td className="px-3 text-right text-down">{r.dd === null ? '—' : pct1(r.dd)}</td>
                  <td className="px-3 text-right">
                    {r.s.closes.length
                      ? formatNumber(r.s.closes.at(-1)!, {
                          decimals: 2,
                          system: r.s.currency === 'INR' ? 'indian' : 'intl',
                        })
                      : 'no prices'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {missing.length > 0 && (
            <p className="px-3 py-2 text-[0.6875rem] text-text-3">
              Not found: {missing.join(', ')}
            </p>
          )}
        </>
      )}
    </ViewShell>
  );
}

// ── TECH: technical summary ───────────────────────────────────────────────────

type Signal = 'bull' | 'bear' | 'neutral';
const SIGNAL_TEXT: Record<Signal, string> = {
  bull: 'Bullish',
  bear: 'Bearish',
  neutral: 'Neutral',
};
const SIGNAL_CLASS: Record<Signal, string> = {
  bull: 'text-up',
  bear: 'text-down',
  neutral: 'text-text-2',
};

function trailingReturn(bars: Bar[], days: number): number | null {
  const last = bars.at(-1);
  if (!last) return null;
  const cutoff = new Date(`${last.time}T00:00:00Z`);
  cutoff.setUTCDate(cutoff.getUTCDate() - days);
  const iso = cutoff.toISOString().slice(0, 10);
  const start = bars.find((b) => b.time >= iso);
  return start && start !== last ? last.close / start.close - 1 : null;
}

export function TechView({ panel }: { panel: PanelState }) {
  const { info, series, fallback } = useSecurityView(panel);
  const bars = useMemo(() => series?.bars ?? [], [series]);
  const t = useMemo(() => {
    if (bars.length < 30) return null;
    const closes = bars.map((b) => b.close);
    const i = closes.length - 1;
    const last = closes[i]!;
    const at = (arr: (number | null)[]) => arr[i] ?? null;
    const s20 = at(sma(closes, 20));
    const s50 = at(sma(closes, 50));
    const s200 = at(sma(closes, 200));
    const r = rsi(closes, 14);
    const m = macd(closes);
    const bb = bollinger(closes, 20, 2);
    const a = at(atr(bars, 14));
    const upper = at(bb.upper);
    const lower = at(bb.lower);
    const year = bars.slice(-252);
    const hi = Math.max(...year.map((b) => b.high));
    const lo = Math.min(...year.map((b) => b.low));
    const prev = bars[i - 1] ?? bars[i]!;
    const pivot = (prev.high + prev.low + prev.close) / 3;
    const rsiNow = at(r);
    const macdLine = at(m.line);
    const macdSig = at(m.signal);
    const hist = at(m.histogram);

    const signals: { name: string; value: string; signal: Signal; note: string }[] = [];
    const vsMa = (label: string, ma: number | null) => {
      if (ma === null) return;
      signals.push({
        name: `Price vs ${label}`,
        value: formatNumber(ma, { decimals: priceDecimalsFor(info!, ma) }),
        signal: last > ma ? 'bull' : 'bear',
        note: `${pct1(last / ma - 1)} ${last > ma ? 'above' : 'below'}`,
      });
    };
    vsMa('SMA 20', s20);
    vsMa('SMA 50', s50);
    vsMa('SMA 200', s200);
    if (s50 !== null && s200 !== null)
      signals.push({
        name: 'SMA 50 / 200',
        value: s50 > s200 ? 'Golden cross regime' : 'Death cross regime',
        signal: s50 > s200 ? 'bull' : 'bear',
        note: '50-day vs 200-day average',
      });
    if (rsiNow !== null)
      signals.push({
        name: 'RSI (14)',
        value: rsiNow.toFixed(1),
        signal: rsiNow > 70 ? 'bear' : rsiNow < 30 ? 'bull' : 'neutral',
        note: rsiNow > 70 ? 'Overbought (>70)' : rsiNow < 30 ? 'Oversold (<30)' : 'Neutral range',
      });
    if (macdLine !== null && macdSig !== null)
      signals.push({
        name: 'MACD (12,26,9)',
        value: `${macdLine.toFixed(2)} / ${macdSig.toFixed(2)}`,
        signal: macdLine > macdSig ? 'bull' : 'bear',
        note: `Histogram ${hist !== null && hist >= 0 ? 'positive' : 'negative'}`,
      });
    if (upper !== null && lower !== null) {
      const pb = (last - lower) / (upper - lower);
      signals.push({
        name: 'Bollinger %B (20,2)',
        value: pb.toFixed(2),
        signal: pb > 1 ? 'bear' : pb < 0 ? 'bull' : 'neutral',
        note: pb > 1 ? 'Above upper band' : pb < 0 ? 'Below lower band' : 'Inside bands',
      });
    }
    const score = signals.reduce(
      (acc, s) => acc + (s.signal === 'bull' ? 1 : s.signal === 'bear' ? -1 : 0),
      0,
    );
    const overall: Signal = score >= 2 ? 'bull' : score <= -2 ? 'bear' : 'neutral';

    return {
      last,
      signals,
      overall,
      score,
      atr: a,
      hi,
      lo,
      levels: [
        ['R2', pivot + (prev.high - prev.low)],
        ['R1', 2 * pivot - prev.low],
        ['Pivot', pivot],
        ['S1', 2 * pivot - prev.high],
        ['S2', pivot - (prev.high - prev.low)],
      ] as [string, number][],
      perf: [
        ['1W', trailingReturn(bars, 7)],
        ['1M', trailingReturn(bars, 30)],
        ['3M', trailingReturn(bars, 91)],
        ['6M', trailingReturn(bars, 182)],
        ['1Y', trailingReturn(bars, 365)],
      ] as [string, number | null][],
      vol30: annualizedVol(closes.slice(-31)),
      vol1y: annualizedVol(closes.slice(-253)),
      dd1y: maxDrawdown(closes.slice(-252)),
      rsiSeries: r.slice(-90).filter((v): v is number => v !== null),
      histSeries: m.histogram.slice(-90).filter((v): v is number => v !== null),
    };
  }, [bars, info]);

  if (fallback || !info) return fallback;
  if (!t)
    return (
      <ViewMessage>
        Need at least 30 daily bars for a technical summary ({bars.length} loaded).
      </ViewMessage>
    );
  const dec = priceDecimalsFor(info, t.last);
  const sys = numberSystemFor(info);
  const fmt = (v: number) => formatNumber(v, { decimals: dec, system: sys });

  return (
    <ViewShell
      footer={
        <ViewFooter
          source={series?.source}
          asOf={series?.asOf}
          note="Mechanical signals from daily closes. Information only, not investment advice."
        />
      }
    >
      <div className="flex items-center gap-3 border-b border-line px-3 py-2">
        <span className="text-[0.875rem] font-bold">{info.name}</span>
        <span className="font-mono text-[0.75rem] text-text-2">{info.display}</span>
        <span className="ml-auto text-[0.6875rem] uppercase tracking-[0.06em] text-text-2">
          Signal summary
        </span>
        <span
          className={`rounded-sm border px-2 py-0.5 font-mono text-[0.75rem] font-bold ${SIGNAL_CLASS[t.overall]}`}
        >
          {SIGNAL_TEXT[t.overall]} ({t.score > 0 ? '+' : ''}
          {t.score})
        </span>
      </div>
      <div className="grid grid-cols-2 border-l border-line sm:grid-cols-4">
        <KpiTile label="Last close" value={fmt(t.last)} />
        <KpiTile
          label="ATR (14)"
          value={t.atr === null ? '—' : `${fmt(t.atr)} · ${pct1(t.atr / t.last)}`}
        />
        <KpiTile
          label="Volatility 30D / 1Y"
          value={`${t.vol30 === null ? '—' : formatPercent(t.vol30, { signed: false, decimals: 0 })} / ${t.vol1y === null ? '—' : formatPercent(t.vol1y, { signed: false, decimals: 0 })}`}
        />
        <KpiTile label="Max drawdown 1Y" value={t.dd1y === null ? '—' : pct1(t.dd1y)} />
        <KpiTile label="From 52W high" value={pct1(t.last / t.hi - 1)} />
        <KpiTile label="From 52W low" value={pct1(t.last / t.lo - 1)} />
        <KpiTile
          label="RSI 90D"
          value={t.rsiSeries.at(-1)?.toFixed(1) ?? '—'}
          sub={<Sparkline values={t.rsiSeries} width={120} height={18} />}
        />
        <KpiTile
          label="MACD hist 90D"
          value={t.histSeries.at(-1)?.toFixed(2) ?? '—'}
          sub={<Sparkline values={t.histSeries} width={120} height={18} />}
        />
      </div>
      <div className="grid gap-x-6 lg:grid-cols-[1fr_16rem]">
        <div>
          <SectionLabel>Indicators</SectionLabel>
          <table className="w-full text-[0.75rem]">
            <tbody>
              {t.signals.map((s, i) => (
                <tr key={s.name} className={`h-6 ${i % 2 ? 'bg-surface-2' : ''}`}>
                  <th scope="row" className="px-3 text-left font-normal text-text-2">
                    {s.name}
                  </th>
                  <td className="tabular px-3 text-right font-mono">{s.value}</td>
                  <td className="px-3 text-text-2">{s.note}</td>
                  <td className={`px-3 text-right font-semibold ${SIGNAL_CLASS[s.signal]}`}>
                    {SIGNAL_TEXT[s.signal]}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div>
          <SectionLabel>Performance</SectionLabel>
          <dl className="grid grid-cols-2 gap-y-1 px-3 text-[0.75rem]">
            {t.perf.map(([k, v]) => (
              <div key={k} className="contents">
                <dt className="text-text-2">{k}</dt>
                <dd className="text-right">{v === null ? '—' : <ChangeText pct={v} />}</dd>
              </div>
            ))}
          </dl>
          <SectionLabel>Pivot levels (classic)</SectionLabel>
          <dl className="grid grid-cols-2 gap-y-1 px-3 text-[0.75rem]">
            {t.levels.map(([k, v]) => (
              <div key={k} className="contents">
                <dt className="text-text-2">{k}</dt>
                <dd className="tabular text-right font-mono">{fmt(v)}</dd>
              </div>
            ))}
          </dl>
        </div>
      </div>
    </ViewShell>
  );
}

// ── CORR: correlation matrix ──────────────────────────────────────────────────

const CORR_SETS = {
  cross: {
    label: 'Cross-asset',
    symbols: [
      'NIFTY',
      'BANKNIFTY',
      'USDINR',
      'EURUSD',
      'USDJPY',
      'US2Y',
      'US10Y',
      'BTCUSD',
      'ETHUSD',
    ],
  },
  india: {
    label: 'India large caps',
    symbols: [
      'NIFTY',
      'RELIANCE IN',
      'HDFCBANK IN',
      'ICICIBANK IN',
      'TCS IN',
      'INFY IN',
      'ITC IN',
      'LT IN',
      'BHARTIARTL IN',
      'SBIN IN',
    ],
  },
  crypto: { label: 'Crypto', symbols: ['BTCUSD', 'ETHUSD', 'SOLUSD', 'BNBUSD', 'XRPUSD'] },
  fx: {
    label: 'FX',
    symbols: ['EURUSD', 'GBPUSD', 'USDJPY', 'USDINR', 'USDCHF', 'AUDUSD', 'USDCAD', 'USDCNY'],
  },
} as const;
type CorrSet = keyof typeof CORR_SETS;

/** Changes used for correlation: yields move in points, prices in percent. */
function changesFor(s: ApiCloseSeries, values: number[]): number[] {
  if (s.asset_class === 'govt') return values.slice(1).map((v, i) => v - values[i]!);
  return returns(values);
}

function corrColor(c: number | null): string {
  if (c === null) return 'transparent';
  const a = Math.min(Math.abs(c), 1) * 0.75;
  return c >= 0 ? `rgba(11, 95, 255, ${a})` : `rgba(214, 40, 40, ${a})`;
}

export function CorrView() {
  const mode = useDataMode((s) => s.mode);
  const [set, setSet] = useState<CorrSet>('cross');
  const [win, setWin] = useState<Window>('1Y');
  const res = useCloses(CORR_SETS[set].symbols, WINDOWS[win]);

  const matrix = useMemo(() => {
    const series = (res.data?.data ?? []).filter((s) => s.closes.length > 5);
    // Pairwise alignment: crypto trades daily, NSE five days a week.
    const cells = series.map((a) =>
      series.map((b) => {
        if (a === b) return { c: 1, n: a.closes.length - 1 };
        const al = alignOnDates([
          { dates: a.dates, values: a.closes },
          { dates: b.dates, values: b.closes },
        ]);
        return {
          c: correlation(changesFor(a, al.values[0]!), changesFor(b, al.values[1]!)),
          n: Math.max(al.dates.length - 1, 0),
        };
      }),
    );
    return { series, cells };
  }, [res.data]);

  if (mode === 'sample') return <LiveOnly />;
  return (
    <ViewShell
      footer={
        <ViewFooter
          source={res.data?.meta.source}
          asOf={res.data?.meta.as_of}
          note="Pearson correlation of daily changes on common trading days (yields: point changes)"
        />
      }
    >
      <div className="flex flex-wrap items-center gap-3 border-b border-line px-3 py-1.5">
        <Pills<CorrSet>
          items={(Object.keys(CORR_SETS) as CorrSet[]).map((k) => ({
            key: k,
            label: CORR_SETS[k].label,
          }))}
          value={set}
          onChange={setSet}
          label="Universe"
        />
        <div className="ml-auto">
          <Pills
            items={['3M', '6M', '1Y', '2Y'] as Window[]}
            value={win}
            onChange={setWin}
            label="Window"
          />
        </div>
      </div>
      {res.isLoading ? (
        <ViewLoading />
      ) : res.error ? (
        <ViewMessage tone="error">{errorText(res.error)}</ViewMessage>
      ) : matrix.series.length < 2 ? (
        <ViewMessage>Not enough price history for this universe.</ViewMessage>
      ) : (
        <div className="overflow-x-auto p-3">
          <table className="border-collapse text-[0.6875rem]">
            <thead>
              <tr>
                <th />
                {matrix.series.map((s) => (
                  <th
                    key={s.security_id}
                    scope="col"
                    className="px-1 pb-1 font-mono font-semibold text-text-2"
                  >
                    <span className="inline-block max-w-[5.5rem] truncate align-bottom">
                      {s.display.replace(/ IN$/, '')}
                    </span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {matrix.series.map((a, i) => (
                <tr key={a.security_id}>
                  <th scope="row" className="pr-2 text-left font-mono font-semibold text-text-2">
                    {a.display}
                  </th>
                  {matrix.cells[i]!.map((cell, j) => (
                    <td
                      key={j}
                      title={`${a.display} vs ${matrix.series[j]!.display}: ${cell.c?.toFixed(3) ?? 'n/a'} over ${cell.n} days`}
                      className="h-8 w-14 border border-surface text-center font-mono tabular"
                      style={{
                        background: corrColor(cell.c),
                        color: cell.c !== null && Math.abs(cell.c) > 0.6 ? 'white' : undefined,
                      }}
                    >
                      {cell.c === null ? '—' : cell.c.toFixed(2)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-2 text-[0.6875rem] text-text-3">
            Blue = move together, red = move opposite. Hover a cell for the overlap in days.
          </p>
        </div>
      )}
    </ViewShell>
  );
}

// ── YC: US Treasury yield curve ───────────────────────────────────────────────

const TENORS = [
  ['US1M', '1M', 1 / 12],
  ['US3M', '3M', 0.25],
  ['US6M', '6M', 0.5],
  ['US1Y', '1Y', 1],
  ['US2Y', '2Y', 2],
  ['US3Y', '3Y', 3],
  ['US5Y', '5Y', 5],
  ['US7Y', '7Y', 7],
  ['US10Y', '10Y', 10],
  ['US20Y', '20Y', 20],
  ['US30Y', '30Y', 30],
] as const;
const TENOR_SYMBOLS = TENORS.map(([s]) => s);

/** Value on or before a date (yields don't print on holidays). */
function asOf(s: ApiCloseSeries | undefined, date: string): number | null {
  if (!s) return null;
  for (let i = s.dates.length - 1; i >= 0; i--) if (s.dates[i]! <= date) return s.closes[i]!;
  return null;
}

function shiftDate(iso: string, days: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - days);
  return d.toISOString().slice(0, 10);
}

function CurveChart({
  curves,
}: {
  curves: { name: string; color: string; values: (number | null)[] }[];
}) {
  const all = curves.flatMap((c) => c.values).filter((v): v is number => v !== null);
  if (all.length === 0) return null;
  const min = Math.floor(Math.min(...all) * 4) / 4 - 0.25;
  const max = Math.ceil(Math.max(...all) * 4) / 4 + 0.25;
  const W = 640;
  const H = 220;
  const pad = { l: 36, r: 12, t: 10, b: 22 };
  const x = (i: number) => pad.l + (i / (TENORS.length - 1)) * (W - pad.l - pad.r);
  const y = (v: number) => pad.t + ((max - v) / (max - min)) * (H - pad.t - pad.b);
  const ticks = Array.from({ length: 5 }, (_, i) => min + ((max - min) * i) / 4);
  return (
    <figure className="px-3 pt-2">
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="h-auto w-full"
        role="img"
        aria-label="US Treasury yield curve"
      >
        {ticks.map((t) => (
          <g key={t}>
            <line x1={pad.l} x2={W - pad.r} y1={y(t)} y2={y(t)} stroke="var(--line)" />
            <text
              x={pad.l - 4}
              y={y(t) + 3}
              textAnchor="end"
              fontSize="9"
              fill="var(--text-3)"
              fontFamily="var(--font-jetbrains)"
            >
              {t.toFixed(2)}
            </text>
          </g>
        ))}
        {TENORS.map(([, label], i) => (
          <text
            key={label}
            x={x(i)}
            y={H - 6}
            textAnchor="middle"
            fontSize="9"
            fill="var(--text-2)"
            fontFamily="var(--font-jetbrains)"
          >
            {label}
          </text>
        ))}
        {curves.map((c) => {
          const pts = c.values
            .map((v, i) => (v === null ? null : `${x(i)},${y(v)}`))
            .filter(Boolean);
          return (
            <g key={c.name}>
              <polyline
                points={pts.join(' ')}
                fill="none"
                stroke={c.color}
                strokeWidth={c.name === 'Today' ? 2.2 : 1.4}
                strokeDasharray={c.name === 'Today' ? undefined : '4 3'}
              />
              {c.values.map((v, i) =>
                v === null ? null : (
                  <circle
                    key={i}
                    cx={x(i)}
                    cy={y(v)}
                    r={c.name === 'Today' ? 2.6 : 1.8}
                    fill={c.color}
                  />
                ),
              )}
            </g>
          );
        })}
      </svg>
      <figcaption className="flex gap-4 font-mono text-[0.6875rem] text-text-2">
        {curves.map((c) => (
          <span key={c.name} className="flex items-center gap-1">
            <span className="h-0.5 w-4" style={{ background: c.color }} aria-hidden /> {c.name}
          </span>
        ))}
      </figcaption>
    </figure>
  );
}

export function YcView() {
  const mode = useDataMode((s) => s.mode);
  const res = useCloses(TENOR_SYMBOLS, 800);
  const view = useMemo(() => {
    const series = res.data?.data ?? [];
    const by = new Map(series.map((s) => [s.ticker, s]));
    const latest = series.reduce((d, s) => (s.dates.at(-1)! > d ? s.dates.at(-1)! : d), '');
    if (!latest) return null;
    const at = (date: string) => TENORS.map(([sym]) => asOf(by.get(sym), date));
    const today = at(latest);
    const m1 = at(shiftDate(latest, 30));
    const y1 = at(shiftDate(latest, 365));
    const spread = (a: string, b: string) => {
      const sa = by.get(a);
      const sb = by.get(b);
      if (!sa || !sb) return null;
      const al = alignOnDates([
        { dates: sa.dates, values: sa.closes },
        { dates: sb.dates, values: sb.closes },
      ]);
      return al.dates.map((d, i) => ({
        time: d,
        value: (al.values[1]![i]! - al.values[0]![i]!) * 100,
      }));
    };
    return {
      latest,
      today,
      m1,
      y1,
      s2s10: spread('US2Y', 'US10Y'),
      s3m10: spread('US3M', 'US10Y'),
      s5s30: spread('US5Y', 'US30Y'),
    };
  }, [res.data]);
  const spreadLines: LineSpec[] = useMemo(
    () =>
      view
        ? [
            { name: '2s10s', color: SERIES_VARS[1]!, points: view.s2s10 ?? [] },
            { name: '3m10y', color: SERIES_VARS[0]!, points: view.s3m10 ?? [] },
          ]
        : [],
    [view],
  );
  const bpFmt = useMemo(() => (v: number) => `${v.toFixed(0)}bp`, []);

  if (mode === 'sample') return <LiveOnly />;
  if (res.isLoading) return <ViewLoading />;
  if (res.error) return <ViewMessage tone="error">{errorText(res.error)}</ViewMessage>;
  if (!view)
    return (
      <ViewMessage>
        No Treasury yields loaded. Run: python -m kuber_ingest prices --source rates
      </ViewMessage>
    );
  const bp = (a: number | null, b: number | null) =>
    a === null || b === null ? null : (a - b) * 100;
  const spreads: [string, { value: number }[] | null][] = [
    ['2s10s', view.s2s10],
    ['3m10y', view.s3m10],
    ['5s30s', view.s5s30],
  ];

  return (
    <ViewShell
      footer={
        <ViewFooter
          source={res.data?.meta.source}
          asOf={view.latest}
          note="US Treasury daily par yield curve (CMT), percent"
        />
      }
    >
      <div className="grid grid-cols-3 border-l border-line">
        {spreads.map(([name, pts]) => {
          const last = pts?.at(-1)?.value ?? null;
          return (
            <KpiTile
              key={name}
              label={`${name} spread`}
              value={last === null ? '—' : `${last >= 0 ? '+' : ''}${last.toFixed(0)}bp`}
              sub={
                last !== null && last < 0 ? (
                  <span className="text-[0.625rem] font-semibold text-down">INVERTED</span>
                ) : (
                  <span className="text-[0.625rem] text-text-3">positive slope</span>
                )
              }
            />
          );
        })}
      </div>
      <CurveChart
        curves={[
          { name: '1Y ago', color: 'var(--text-3)', values: view.y1 },
          { name: '1M ago', color: 'var(--series-1)', values: view.m1 },
          { name: 'Today', color: 'var(--series-2)', values: view.today },
        ]}
      />
      <table className="w-full text-[0.75rem]">
        <thead>
          <tr className="border-y border-line text-[0.625rem] uppercase tracking-[0.06em] text-text-2">
            {['Tenor', 'Yield', '1M ago', 'Chg 1M', '1Y ago', 'Chg 1Y'].map((h, i) => (
              <th
                key={h}
                scope="col"
                className={`px-3 py-1.5 font-semibold ${i ? 'text-right' : 'text-left'}`}
              >
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="tabular font-mono">
          {TENORS.map(([sym, label], i) => {
            const c1 = bp(view.today[i]!, view.m1[i]!);
            const c12 = bp(view.today[i]!, view.y1[i]!);
            return (
              <tr key={sym} className={`h-6 ${i % 2 ? 'bg-surface-2' : ''}`}>
                <td className="px-3 font-semibold">{label}</td>
                <td className="px-3 text-right">{view.today[i]?.toFixed(3) ?? '—'}</td>
                <td className="px-3 text-right text-text-2">{view.m1[i]?.toFixed(3) ?? '—'}</td>
                <td className="px-3 text-right">
                  {c1 === null ? '—' : <ChangeText value={c1} decimals={0} />}
                </td>
                <td className="px-3 text-right text-text-2">{view.y1[i]?.toFixed(3) ?? '—'}</td>
                <td className="px-3 text-right">
                  {c12 === null ? '—' : <ChangeText value={c12} decimals={0} />}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <SectionLabel>Curve spreads history (bp)</SectionLabel>
      <LineChart lines={spreadLines} format={bpFmt} height={200} zeroLine />
    </ViewShell>
  );
}

// ── WCRS: world currency matrix ───────────────────────────────────────────────

/** USD legs → value of 1 unit of each currency in USD (direct quotes inverted). */
const USD_LEGS: [string, string, boolean][] = [
  ['EUR', 'EURUSD', false],
  ['GBP', 'GBPUSD', false],
  ['JPY', 'USDJPY', true],
  ['INR', 'USDINR', true],
  ['CHF', 'USDCHF', true],
  ['AUD', 'AUDUSD', false],
  ['CAD', 'USDCAD', true],
  ['CNY', 'USDCNY', true],
];
const FX_SYMBOLS = USD_LEGS.map(([, p]) => p);
const CCYS = ['USD', ...USD_LEGS.map(([c]) => c)];

export function WcrsView() {
  const monitor = useMonitor(FX_SYMBOLS);
  const [showChange, setShowChange] = useState(false);
  const rates = useMemo(() => {
    const rows = monitor.data?.rows ?? [];
    const now: Record<string, number> = { USD: 1 };
    const prev: Record<string, number> = { USD: 1 };
    const spark: Record<string, number[]> = {};
    for (const [ccy, pair, invert] of USD_LEGS) {
      const r = rows.find((x) => x.info.ticker === pair);
      if (!r || r.last === null) continue;
      now[ccy] = invert ? 1 / r.last : r.last;
      if (r.prevClose !== null) prev[ccy] = invert ? 1 / r.prevClose : r.prevClose;
      spark[ccy] = r.spark.map((v) => (invert ? 1 / v : v));
    }
    return { now, prev, spark, rows };
  }, [monitor.data]);

  if (monitor.isLoading) return <ViewLoading />;
  if (monitor.error) return <ViewMessage tone="error">{errorText(monitor.error)}</ViewMessage>;
  const ccys = CCYS.filter((c) => rates.now[c] !== undefined);
  const cross = (base: string, quote: string, src: Record<string, number>) =>
    src[base] !== undefined && src[quote] !== undefined ? src[base]! / src[quote]! : null;

  return (
    <ViewShell
      footer={
        <ViewFooter
          source={monitor.data?.source}
          asOf={monitor.data?.asOf}
          note="Cell = units of column currency per 1 unit of row currency · crosses derived via USD"
        />
      }
    >
      <div className="flex items-center gap-3 border-b border-line px-3 py-1.5">
        <span className="text-[0.6875rem] font-semibold uppercase tracking-[0.06em] text-text-2">
          World currency matrix
        </span>
        <div className="ml-auto">
          <Pills
            items={[
              { key: 'rate', label: 'Rates' },
              { key: 'chg', label: '% change' },
            ]}
            value={showChange ? 'chg' : 'rate'}
            onChange={(v) => setShowChange(v === 'chg')}
            label="Display"
          />
        </div>
      </div>
      <div className="overflow-x-auto p-3">
        <table className="text-[0.75rem]">
          <thead>
            <tr>
              <th />
              {ccys.map((c) => (
                <th
                  key={c}
                  scope="col"
                  className="px-2 pb-1 text-right font-mono font-semibold text-text-2"
                >
                  {c}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="tabular font-mono">
            {ccys.map((base) => (
              <tr key={base} className="h-6 even:bg-surface-2">
                <th scope="row" className="pr-3 text-left font-semibold">
                  {base}
                </th>
                {ccys.map((quote) => {
                  if (base === quote)
                    return (
                      <td key={quote} className="px-2 text-right text-text-3">
                        —
                      </td>
                    );
                  const v = cross(base, quote, rates.now);
                  const p = cross(base, quote, rates.prev);
                  const chg = v !== null && p ? v / p - 1 : null;
                  return (
                    <td key={quote} className="px-2 text-right">
                      {showChange ? (
                        chg === null ? (
                          '—'
                        ) : (
                          <ChangeText pct={chg} />
                        )
                      ) : v === null ? (
                        '—'
                      ) : (
                        formatNumber(v, { decimals: v >= 100 ? 2 : 4 })
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <SectionLabel>Versus US dollar · 30 days</SectionLabel>
      <table className="w-full text-[0.75rem]">
        <tbody className="tabular font-mono">
          {USD_LEGS.map(([ccy, pair]) => {
            const r = rates.rows.find((x) => x.info.ticker === pair);
            if (!r || r.last === null) return null;
            return (
              <tr key={pair} className="h-6 even:bg-surface-2">
                <td className="px-3 font-semibold">{pair}</td>
                <td className="px-3 font-sans text-text-2">{r.info.name}</td>
                <td className="px-3 text-right">
                  {formatNumber(r.last, { decimals: r.last >= 10 ? 2 : 4 })}
                </td>
                <td className="px-3 text-right">
                  {r.changePct === null ? '—' : <ChangeText pct={r.changePct} />}
                </td>
                <td className="px-3 text-center">
                  <Sparkline values={rates.spark[ccy] ?? []} width={80} height={16} />
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </ViewShell>
  );
}

// ── STAT: data source status ──────────────────────────────────────────────────

function ago(iso: string | null): string {
  if (!iso) return '—';
  const mins = Math.round((Date.now() - new Date(iso).getTime()) / 60_000);
  if (mins < 60) return `${mins}m ago`;
  if (mins < 48 * 60) return `${Math.round(mins / 60)}h ago`;
  return `${Math.round(mins / 1440)}d ago`;
}

export function StatView() {
  const mode = useDataMode((s) => s.mode);
  const apiVersion = useDataMode((s) => s.apiVersion);
  const res = useStatus();
  if (mode === 'sample')
    return (
      <ViewMessage>
        Data mode: SAMPLE. The KUBER API is not reachable, so the terminal shows a built-in offline
        universe. Start the API to see live source status.
      </ViewMessage>
    );
  if (res.isLoading) return <ViewLoading />;
  if (res.error) return <ViewMessage tone="error">{errorText(res.error)}</ViewMessage>;
  const d = res.data!.data;
  const totalBars = d.coverage.reduce((a, c) => a + c.bars, 0);
  const totalSecs = Object.values(d.securities_by_class).reduce((a, b) => a + b, 0);

  return (
    <ViewShell footer={<ViewFooter source="KUBER ingest" note="Refreshes every minute" />}>
      <div className="grid grid-cols-2 border-l border-line sm:grid-cols-4">
        <KpiTile label="API" value={`LIVE · v${apiVersion ?? '?'}`} />
        <KpiTile
          label="Securities"
          value={formatNumber(totalSecs, { decimals: 0 })}
          sub={
            <span className="text-[0.625rem] text-text-3">
              {Object.entries(d.securities_by_class)
                .map(([k, v]) => `${k} ${v}`)
                .join(' · ')}
            </span>
          }
        />
        <KpiTile label="Daily bars" value={formatNumber(totalBars, { decimals: 0 })} />
        <KpiTile label="Price sources" value={String(d.coverage.length)} />
      </div>
      <SectionLabel>Price coverage by source</SectionLabel>
      <table className="w-full text-[0.75rem]">
        <thead>
          <tr className="border-y border-line text-[0.625rem] uppercase tracking-[0.06em] text-text-2">
            {['Source', 'Securities', 'Bars', 'From', 'Latest'].map((h, i) => (
              <th
                key={h}
                scope="col"
                className={`px-3 py-1.5 font-semibold ${i ? 'text-right' : 'text-left'}`}
              >
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="tabular font-mono">
          {d.coverage.map((c) => (
            <tr key={c.source} className="h-6 even:bg-surface-2">
              <td className="px-3 font-sans font-semibold">{c.source}</td>
              <td className="px-3 text-right">{formatNumber(c.securities, { decimals: 0 })}</td>
              <td className="px-3 text-right">{formatNumber(c.bars, { decimals: 0 })}</td>
              <td className="px-3 text-right text-text-2">{c.first}</td>
              <td className="px-3 text-right">{c.last}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <SectionLabel>Ingest runs (latest per job)</SectionLabel>
      <table className="w-full text-[0.75rem]">
        <thead>
          <tr className="border-y border-line text-[0.625rem] uppercase tracking-[0.06em] text-text-2">
            {['Job', 'Provider', 'Status', 'Rows', 'Finished'].map((h, i) => (
              <th
                key={h}
                scope="col"
                className={`px-3 py-1.5 font-semibold ${i > 2 ? 'text-right' : 'text-left'}`}
              >
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="font-mono">
          {d.runs.map((r) => (
            <tr
              key={`${r.job}/${r.provider}`}
              className="h-6 even:bg-surface-2"
              title={r.error ?? undefined}
            >
              <td className="px-3">{r.job}</td>
              <td className="px-3">{r.provider}</td>
              <td
                className={`px-3 font-semibold ${r.status === 'success' ? 'text-up' : r.status === 'failed' ? 'text-down' : 'text-warn'}`}
              >
                {r.status.toUpperCase()}
              </td>
              <td className="tabular px-3 text-right">{formatNumber(r.rows, { decimals: 0 })}</td>
              <td className="px-3 text-right text-text-2">{ago(r.finished_at)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </ViewShell>
  );
}

// ── VOLA: realised volatility ─────────────────────────────────────────────────

const WINDOW_LABEL: Record<number, string> = {
  10: '2 weeks',
  21: '1 month',
  63: '3 months',
  126: '6 months',
  252: '1 year',
};
const VOLA_DAYS = 3 * 366 + 14;

/** Today's value against its range (min to max), with the middle half shaded. */
function ConeBar({ row }: { row: ReturnType<typeof volCone>[number] }) {
  const span = row.max - row.min || 1;
  const at = (v: number) => `${((v - row.min) / span) * 100}%`;
  return (
    <span className="relative inline-block h-2 w-40 rounded-sm bg-line align-middle" aria-hidden>
      <span
        className="absolute top-0 h-full rounded-sm bg-blue-600/30"
        style={{ left: at(row.p25), width: `${((row.p75 - row.p25) / span) * 100}%` }}
      />
      <span className="absolute -top-0.5 h-3 w-px bg-text-3" style={{ left: at(row.median) }} />
      <span
        className="absolute -top-1 h-4 w-1 rounded-sm bg-amber-500"
        style={{ left: `calc(${at(row.current)} - 2px)` }}
      />
    </span>
  );
}

/**
 * VOLA: realised volatility over 2 weeks to a year, set against its own three-year range
 * (a volatility cone), with the 1- and 3-month history. Implied volatility is not free.
 */
export function VolaView({ panel }: { panel: PanelState }) {
  const mode = useDataMode((s) => s.mode);
  const { info, fallback } = useSecurityView(panel);
  const sym = panel.security
    ? formatSecurity(panel.security).replace(/ (CRYPTO|FX|GOVT|INDEX)$/, '')
    : '';
  const symbols = useMemo(() => (sym ? [sym] : []), [sym]);
  const res = useCloses(symbols, VOLA_DAYS);
  const perYear = info?.assetClass === 'CRYPTO' ? 365 : 252;

  const calc = useMemo(() => {
    const s = res.data?.data[0];
    if (!s || s.closes.length < 40) return null;
    const r = logReturns(s.closes);
    const dates = s.dates.slice(s.dates.length - r.length);
    const line = (w: number, name: string, color: string): LineSpec => {
      const v = rollingVol(r, w, perYear);
      const d = dates.slice(dates.length - v.length);
      return { name, color, points: v.map((x, i) => ({ time: d[i]!, value: x * 100 })) };
    };
    return {
      series: s,
      cone: volCone(r, CONE_WINDOWS, perYear),
      lines: [line(21, '1M', SERIES_VARS[0]!), line(63, '3M', SERIES_VARS[1]!)].filter(
        (l) => l.points.length > 0,
      ),
      years: r.length / perYear,
    };
  }, [res.data, perYear]);
  const fmt = useMemo(() => (v: number) => `${v.toFixed(0)}%`, []);

  if (fallback || !info) return fallback;
  if (mode === 'sample') return <LiveOnly />;
  if (res.isLoading) return <ViewLoading />;
  if (res.error) return <ViewMessage tone="error">{errorText(res.error)}</ViewMessage>;
  if (!calc || calc.cone.length === 0)
    return (
      <ViewMessage>Not enough daily prices for {info.display} to measure volatility.</ViewMessage>
    );

  const byWindow = new Map(calc.cone.map((c) => [c.window, c]));
  const tile = (w: number) => {
    const c = byWindow.get(w);
    return (
      <KpiTile
        key={w}
        label={`${WINDOW_LABEL[w]} volatility`}
        value={c ? formatPercent(c.current, { decimals: 1, signed: false }) : '—'}
        sub={
          c ? (
            <span className="text-text-3">
              higher than {formatPercent(c.percentile, { decimals: 0, signed: false })} of the time
            </span>
          ) : undefined
        }
      />
    );
  };

  return (
    <ViewShell
      footer={
        <ViewFooter
          source={res.data?.meta.source}
          asOf={res.data?.meta.as_of}
          note={`Close-to-close, annualised over ${perYear} days · ${calc.years.toFixed(1)} years of history`}
        />
      }
    >
      <div className="grid grid-cols-2 @lg:grid-cols-4">{[21, 63, 126, 252].map(tile)}</div>

      <SectionLabel>Volatility cone</SectionLabel>
      <table className="w-full font-mono text-[0.75rem] tabular">
        <thead>
          <tr className="h-6 border-b border-line text-right font-sans text-[0.625rem] uppercase tracking-[0.06em] text-text-3">
            <th scope="col" className="px-3 text-left font-semibold">
              Window
            </th>
            <th scope="col" className="px-3 font-semibold">
              Now
            </th>
            <th scope="col" className="px-3 font-semibold">
              Low
            </th>
            <th scope="col" className="px-3 font-semibold">
              25%
            </th>
            <th scope="col" className="px-3 font-semibold">
              Median
            </th>
            <th scope="col" className="px-3 font-semibold">
              75%
            </th>
            <th scope="col" className="px-3 font-semibold">
              High
            </th>
            <th scope="col" className="px-3 text-left font-semibold">
              <span className="sr-only">Range</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {calc.cone.map((c) => {
            const p = (v: number) => formatPercent(v, { decimals: 1, signed: false });
            const tone = c.current > c.p75 ? 'text-down' : c.current < c.p25 ? 'text-up' : '';
            return (
              <tr key={c.window} className="h-6 border-b border-line text-right">
                <td className="px-3 text-left font-sans">{WINDOW_LABEL[c.window]}</td>
                <td className={`px-3 font-semibold ${tone}`}>{p(c.current)}</td>
                <td className="px-3 text-text-2">{p(c.min)}</td>
                <td className="px-3 text-text-2">{p(c.p25)}</td>
                <td className="px-3">{p(c.median)}</td>
                <td className="px-3 text-text-2">{p(c.p75)}</td>
                <td className="px-3 text-text-2">{p(c.max)}</td>
                <td className="px-3 text-left">
                  <ConeBar row={c} />
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <p className="px-3 py-1 text-[0.6875rem] text-text-3">
        The marker is today. Shaded: the middle half of the past three years. Red when volatility is
        in its top quarter, green when in its bottom quarter.
      </p>

      <SectionLabel>Rolling volatility</SectionLabel>
      <LineChart lines={calc.lines} format={fmt} height={220} />
    </ViewShell>
  );
}
