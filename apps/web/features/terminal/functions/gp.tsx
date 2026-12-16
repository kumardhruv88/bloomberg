'use client';

import { formatCompact, formatNumber, periodReturn, sma, type PanelState } from '@kuber/core';
import {
  AreaSeries,
  CandlestickSeries,
  ColorType,
  CrosshairMode,
  HistogramSeries,
  LineSeries,
  createChart,
  type IChartApi,
  type Time,
} from 'lightweight-charts';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useSecurityData } from '../data/hooks';
import { priceDecimalsFor, type Bar } from '../data/source';
import { useTerminal } from '../store';
import { ChangeText, ViewFooter, ViewLoading, ViewMessage } from './ui';

const RANGES = ['1M', '3M', '6M', 'YTD', '1Y', '2Y', 'MAX'] as const;
type Range = (typeof RANGES)[number];
type ChartType = 'candle' | 'line';

function sliceRange(bars: Bar[], range: Range): Bar[] {
  const last = bars.at(-1);
  if (!last) return bars;
  if (range === 'MAX') return bars;
  const end = new Date(`${last.time}T00:00:00Z`);
  const start = new Date(end);
  if (range === 'YTD') start.setUTCMonth(0, 1);
  else {
    const months = { '1M': 1, '3M': 3, '6M': 6, '1Y': 12, '2Y': 24 }[range];
    start.setUTCMonth(start.getUTCMonth() - months);
  }
  const iso = start.toISOString().slice(0, 10);
  return bars.filter((b) => b.time >= iso);
}

function cssVar(name: string): string {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
}

function normaliseRange(v: string | undefined): Range {
  const up = v?.toUpperCase();
  return (RANGES as readonly string[]).includes(up ?? '') ? (up as Range) : '1Y';
}

export function GpView({ panel }: { panel: PanelState }) {
  const { info: sec, series, isLoading, notFound, error } = useSecurityData(panel.security);
  const [range, setRange] = useState<Range>(() => normaliseRange(panel.args.period));
  const [type, setType] = useState<ChartType>('candle');
  const [showMa, setShowMa] = useState(true);
  const [hover, setHover] = useState<Bar | null>(null);
  const theme = useTerminal((s) => s.theme);
  const containerRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<IChartApi | null>(null);

  useEffect(() => setRange(normaliseRange(panel.args.period)), [panel.args.period]);

  const bars = useMemo(() => (series ? sliceRange(series.bars, range) : []), [series, range]);
  const ret = periodReturn(bars.map((b) => b.close));

  useEffect(() => {
    const el = containerRef.current;
    if (!el || bars.length === 0 || !sec) return;

    const up = cssVar('--up');
    const down = cssVar('--down');
    const chart = createChart(el, {
      autoSize: true,
      layout: {
        background: { type: ColorType.Solid, color: cssVar('--surface') },
        textColor: cssVar('--text-2'),
        fontFamily: 'var(--font-jetbrains), ui-monospace, monospace',
        // Follow the terminal text size (root font size set by the UI scale).
        fontSize: Math.round(
          (11 * parseFloat(getComputedStyle(document.documentElement).fontSize)) / 16,
        ),
      },
      grid: {
        vertLines: { color: cssVar('--line') },
        horzLines: { color: cssVar('--line') },
      },
      rightPriceScale: { borderColor: cssVar('--line-strong') },
      timeScale: { borderColor: cssVar('--line-strong') },
      crosshair: { mode: CrosshairMode.Normal },
      localization: {
        priceFormatter: (p: number) => formatNumber(p, { decimals: priceDecimalsFor(sec, p) }),
      },
    });
    chartRef.current = chart;

    if (type === 'candle') {
      const candles = chart.addSeries(CandlestickSeries, {
        upColor: up,
        downColor: down,
        wickUpColor: up,
        wickDownColor: down,
        borderVisible: false,
      });
      candles.setData(bars.map((b) => ({ ...b, time: b.time as Time })));
    } else {
      const area = chart.addSeries(AreaSeries, {
        lineColor: cssVar('--series-2'),
        topColor: 'rgba(11, 95, 255, 0.18)',
        bottomColor: 'rgba(11, 95, 255, 0)',
        lineWidth: 2,
      });
      area.setData(bars.map((b) => ({ time: b.time as Time, value: b.close })));
    }

    if (showMa) {
      const closes = bars.map((b) => b.close);
      for (const [period, color] of [
        [20, cssVar('--series-1')],
        [50, cssVar('--series-4')],
      ] as const) {
        const line = chart.addSeries(LineSeries, {
          color,
          lineWidth: 1,
          priceLineVisible: false,
          lastValueVisible: false,
          crosshairMarkerVisible: false,
        });
        const values = sma(closes, period);
        line.setData(
          bars.flatMap((b, i) =>
            values[i] == null ? [] : [{ time: b.time as Time, value: values[i]! }],
          ),
        );
      }
    }

    if (bars.some((b) => b.volume !== null && b.volume > 0)) {
      const volume = chart.addSeries(HistogramSeries, {
        priceFormat: { type: 'volume' },
        priceScaleId: '',
        lastValueVisible: false,
        priceLineVisible: false,
      });
      volume.priceScale().applyOptions({ scaleMargins: { top: 0.82, bottom: 0 } });
      volume.setData(
        bars.map((b) => ({
          time: b.time as Time,
          value: b.volume ?? 0,
          color: b.close >= b.open ? `${up}55` : `${down}55`,
        })),
      );
    }

    chart.timeScale().fitContent();
    const byTime = new Map(bars.map((b) => [b.time, b]));
    chart.subscribeCrosshairMove((param) => {
      setHover(param.time ? (byTime.get(String(param.time)) ?? null) : null);
    });

    return () => {
      chart.remove();
      chartRef.current = null;
    };
  }, [bars, sec, type, showMa, theme]);

  if (!panel.security) return <ViewMessage>Load a security first, e.g. TCS IN GP.</ViewMessage>;
  if (isLoading) return <ViewLoading />;
  if (error) return <ViewMessage tone="error">Could not load data: {String(error)}</ViewMessage>;
  if (notFound || !sec) return <ViewMessage tone="error">No matching security.</ViewMessage>;
  if (series && series.bars.length === 0) {
    return (
      <ViewMessage>{series.note ?? 'No price history loaded for this security yet.'}</ViewMessage>
    );
  }

  const shown = hover ?? bars.at(-1);
  const dec = priceDecimalsFor(sec, shown?.close);

  return (
    <div className="flex h-full min-h-[16.25rem] flex-col">
      <div className="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-1 border-b border-line px-3 py-1.5">
        <div className="flex gap-0.5" role="radiogroup" aria-label="Range">
          {RANGES.map((r) => (
            <button
              key={r}
              role="radio"
              aria-checked={range === r}
              onClick={() => setRange(r)}
              className={`rounded-sm px-1.5 py-0.5 font-mono text-[0.6875rem] font-semibold ${
                range === r ? 'bg-ink-900 text-white' : 'text-text-2 hover:bg-surface-2'
              }`}
            >
              {r}
            </button>
          ))}
        </div>
        <div className="flex gap-0.5">
          {(['candle', 'line'] as const).map((t) => (
            <button
              key={t}
              onClick={() => setType(t)}
              aria-pressed={type === t}
              className={`rounded-sm px-1.5 py-0.5 text-[0.6875rem] font-semibold capitalize ${
                type === t ? 'bg-amber-50 text-amber-text' : 'text-text-2 hover:bg-surface-2'
              }`}
            >
              {t}
            </button>
          ))}
        </div>
        <label className="flex items-center gap-1 text-[0.6875rem] text-text-2">
          <input type="checkbox" checked={showMa} onChange={(e) => setShowMa(e.target.checked)} />
          <span className="font-mono text-[var(--series-1)]">SMA20</span>
          <span className="font-mono text-[var(--series-4)]">SMA50</span>
        </label>
        <span className="ml-auto text-[0.6875rem] text-text-2">
          {range} return {ret !== null && <ChangeText pct={ret} />}
        </span>
      </div>

      {shown && (
        <div className="tabular flex shrink-0 gap-3 px-3 py-1 font-mono text-[0.6875rem] text-text-2">
          <span className="font-semibold text-text">{shown.time}</span>
          <span>O {formatNumber(shown.open, { decimals: dec })}</span>
          <span>H {formatNumber(shown.high, { decimals: dec })}</span>
          <span>L {formatNumber(shown.low, { decimals: dec })}</span>
          <span className="text-text">C {formatNumber(shown.close, { decimals: dec })}</span>
          {shown.volume !== null && <span>Vol {formatCompact(shown.volume)}</span>}
        </div>
      )}

      <div ref={containerRef} className="min-h-0 flex-1" />
      <ViewFooter
        {...(series ? { source: series.source, asOf: series.asOf } : {})}
        note="Charts by TradingView Lightweight Charts"
      />
    </div>
  );
}
