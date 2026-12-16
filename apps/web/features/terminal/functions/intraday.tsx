'use client';

import { api, ApiError, type ApiIntraday, type IntradayInterval } from '@/lib/api/client';
import { formatCompact, formatNumber, type PanelState } from '@kuber/core';
import { useQuery } from '@tanstack/react-query';
import {
  CandlestickSeries,
  ColorType,
  CrosshairMode,
  HistogramSeries,
  createChart,
  type Time,
  type UTCTimestamp,
} from 'lightweight-charts';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useDataMode } from '../data/mode';
import { priceDecimalsFor } from '../data/source';
import { useTerminal } from '../store';
import { cssVar } from './line-chart';
import { useSecurityView } from './security-view';
import { ChangeText, ViewFooter, ViewLoading, ViewMessage } from './ui';

type Bar = ApiIntraday['bars'][number];

const INTERVALS: IntradayInterval[] = ['1min', '5min', '15min', '1h'];
const SPANS = { '1D': 1, '5D': 5 } as const;
type Span = keyof typeof SPANS;
const REFRESH_MS: Record<IntradayInterval, number> = {
  '1min': 60_000,
  '5min': 120_000,
  '15min': 300_000,
  '1h': 900_000,
};

/** Seconds to add to a UTC timestamp to show wall-clock time in `tz` at that moment. */
export function zoneOffset(t: number, tz: string): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: tz,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).formatToParts(new Date(t * 1000));
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? 0);
  const asUtc = Date.UTC(
    get('year'),
    get('month') - 1,
    get('day'),
    get('hour'),
    get('minute'),
    get('second'),
  );
  return Math.round(asUtc / 1000 - t);
}

/** Local calendar date (YYYY-MM-DD) of a timestamp in `tz`. */
export function localDate(t: number, tz: string): string {
  return new Date((t + zoneOffset(t, tz)) * 1000).toISOString().slice(0, 10);
}

/** The bars of the latest local trading day; 24-hour markets keep the last 24 hours instead. */
export function latestSession(bars: Bar[], tz: string): Bar[] {
  const last = bars.at(-1);
  if (!last) return [];
  if (tz === 'UTC') return bars.filter((b) => b.t > last.t - 86_400);
  const day = localDate(last.t, tz);
  return bars.filter((b) => localDate(b.t, tz) === day);
}

function normaliseInterval(v: string | undefined): IntradayInterval {
  const x = (v ?? '').toLowerCase().replace(/^(\d+)m$/, '$1min');
  return (INTERVALS as string[]).includes(x) ? (x as IntradayInterval) : '5min';
}

/**
 * GIP: intraday chart. Crypto from Binance; US stocks, ETFs and currency pairs from Twelve
 * Data. "AAPL US GIP interval=1min", "BTCUSD GIP days=5".
 */
export function GipView({ panel }: { panel: PanelState }) {
  const { info, fallback } = useSecurityView(panel);
  const mode = useDataMode((s) => s.mode);
  const theme = useTerminal((s) => s.theme);
  const [interval, setBarInterval] = useState<IntradayInterval>(() =>
    normaliseInterval(panel.args.interval),
  );
  const [span, setSpan] = useState<Span>(() => (panel.args.days === '5' ? '5D' : '1D'));
  const [hover, setHover] = useState<Bar | null>(null);
  const ref = useRef<HTMLDivElement>(null);

  // A day of 1-hour bars is too few to read; 5 days of 1-minute bars is over the cap.
  const days = SPANS[span];
  const res = useQuery({
    queryKey: ['intraday', info?.id, interval, days],
    queryFn: ({ signal }) => api.intraday(info!.id, interval, days === 1 ? 2 : days, signal),
    enabled: mode === 'live' && !!info,
    refetchInterval: REFRESH_MS[interval],
    staleTime: REFRESH_MS[interval] / 2,
    retry: (n, err) => !(err instanceof ApiError && err.status < 500) && n < 2,
    placeholderData: (prev) => prev,
  });
  const data = res.data?.data;
  const tz = data?.timezone ?? 'UTC';

  const bars = useMemo(() => {
    const all = data?.bars ?? [];
    return span === '1D' ? latestSession(all, tz) : all;
  }, [data, span, tz]);

  useEffect(() => {
    const el = ref.current;
    if (!el || bars.length === 0 || !info) return;
    const up = cssVar('--up');
    const down = cssVar('--down');
    const offset = zoneOffset(bars.at(-1)!.t, tz);
    const shift = (t: number) => (t + offset) as UTCTimestamp;
    const chart = createChart(el, {
      autoSize: true,
      layout: {
        background: { type: ColorType.Solid, color: cssVar('--surface') },
        textColor: cssVar('--text-2'),
        fontFamily: 'var(--font-jetbrains), ui-monospace, monospace',
        fontSize: Math.round(
          (11 * parseFloat(getComputedStyle(document.documentElement).fontSize)) / 16,
        ),
      },
      grid: { vertLines: { color: cssVar('--line') }, horzLines: { color: cssVar('--line') } },
      rightPriceScale: { borderColor: cssVar('--line-strong') },
      timeScale: { borderColor: cssVar('--line-strong'), timeVisible: true, secondsVisible: false },
      crosshair: { mode: CrosshairMode.Normal },
      localization: {
        priceFormatter: (p: number) => formatNumber(p, { decimals: priceDecimalsFor(info, p) }),
      },
    });
    const candles = chart.addSeries(CandlestickSeries, {
      upColor: up,
      downColor: down,
      wickUpColor: up,
      wickDownColor: down,
      borderVisible: false,
    });
    candles.setData(
      bars.map((b) => ({ time: shift(b.t), open: b.o, high: b.h, low: b.low, close: b.c })),
    );
    if (bars.some((b) => b.v !== null && b.v > 0)) {
      const volume = chart.addSeries(HistogramSeries, {
        priceFormat: { type: 'volume' },
        priceScaleId: '',
        lastValueVisible: false,
        priceLineVisible: false,
      });
      volume.priceScale().applyOptions({ scaleMargins: { top: 0.82, bottom: 0 } });
      volume.setData(
        bars.map((b) => ({
          time: shift(b.t),
          value: b.v ?? 0,
          color: b.c >= b.o ? `${up}55` : `${down}55`,
        })),
      );
    }
    chart.timeScale().fitContent();
    const byTime = new Map(bars.map((b) => [b.t + offset, b]));
    chart.subscribeCrosshairMove((p) =>
      setHover(p.time !== undefined ? (byTime.get(Number(p.time as Time)) ?? null) : null),
    );
    return () => chart.remove();
  }, [bars, info, tz, theme]);

  if (fallback || !info) return fallback;
  if (mode === 'sample')
    return (
      <ViewMessage>
        Intraday charts need the live KUBER API. Start it (see README), or use GP for the daily
        chart.
      </ViewMessage>
    );
  if (res.isLoading) return <ViewLoading />;
  if (res.error)
    return (
      <ViewMessage
        tone={res.error instanceof ApiError && res.error.status === 404 ? 'muted' : 'error'}
      >
        {res.error instanceof Error ? res.error.message : String(res.error)}
        {res.error instanceof ApiError && res.error.status === 404 && (
          <> Use GP for {info.display}&apos;s daily chart.</>
        )}
      </ViewMessage>
    );
  if (bars.length === 0) return <ViewMessage>No intraday bars yet for {info.display}.</ViewMessage>;

  const first = bars[0]!;
  const last = bars.at(-1)!;
  const shown = hover ?? last;
  const dec = priceDecimalsFor(info, shown.c);
  const high = Math.max(...bars.map((b) => b.h));
  const low = Math.min(...bars.map((b) => b.low));
  const volume = bars.reduce((s, b) => s + (b.v ?? 0), 0);
  const fmtTime = (t: number) =>
    new Intl.DateTimeFormat('en-GB', {
      timeZone: tz,
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(t * 1000));

  return (
    <div className="flex h-full min-h-[16.25rem] flex-col">
      <div className="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-1 border-b border-line px-3 py-1.5">
        <div className="flex gap-0.5" role="radiogroup" aria-label="Span">
          {(Object.keys(SPANS) as Span[]).map((s) => (
            <button
              key={s}
              role="radio"
              aria-checked={span === s}
              onClick={() => {
                setSpan(s);
                if (s === '5D' && interval === '1min') setBarInterval('5min');
              }}
              className={`rounded-sm px-1.5 py-0.5 font-mono text-[0.6875rem] font-semibold ${
                span === s ? 'bg-ink-900 text-white' : 'text-text-2 hover:bg-surface-2'
              }`}
            >
              {s}
            </button>
          ))}
        </div>
        <div className="flex gap-0.5" role="radiogroup" aria-label="Bar interval">
          {INTERVALS.map((i) => {
            const disabled = span === '5D' && i === '1min';
            return (
              <button
                key={i}
                role="radio"
                aria-checked={interval === i}
                disabled={disabled}
                onClick={() => setBarInterval(i)}
                className={`rounded-sm px-1.5 py-0.5 font-mono text-[0.6875rem] font-semibold disabled:opacity-40 ${
                  interval === i ? 'bg-amber-50 text-amber-text' : 'text-text-2 hover:bg-surface-2'
                }`}
              >
                {i}
              </button>
            );
          })}
        </div>
        <span className="ml-auto flex gap-3 font-mono text-[0.6875rem] text-text-2">
          <span>
            {span === '1D' ? 'Session' : '5 days'} <ChangeText pct={last.c / first.o - 1} />
          </span>
          <span>H {formatNumber(high, { decimals: dec })}</span>
          <span>L {formatNumber(low, { decimals: dec })}</span>
          {volume > 0 && <span>Vol {formatCompact(volume)}</span>}
        </span>
      </div>

      <div className="tabular flex shrink-0 gap-3 px-3 py-1 font-mono text-[0.6875rem] text-text-2">
        <span className="font-semibold text-text">{fmtTime(shown.t)}</span>
        <span>O {formatNumber(shown.o, { decimals: dec })}</span>
        <span>H {formatNumber(shown.h, { decimals: dec })}</span>
        <span>L {formatNumber(shown.low, { decimals: dec })}</span>
        <span className="text-text">C {formatNumber(shown.c, { decimals: dec })}</span>
        {shown.v !== null && <span>Vol {formatCompact(shown.v)}</span>}
      </div>

      <div ref={ref} className="min-h-0 flex-1" />
      <ViewFooter
        source={res.data?.meta.source}
        asOf={fmtTime(last.t)}
        note={`${interval} bars · times in ${tz === 'UTC' ? 'UTC' : tz.replace('_', ' ')} · refreshes every ${REFRESH_MS[interval] / 60_000} min`}
      />
    </div>
  );
}
