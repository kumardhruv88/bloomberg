'use client';

import {
  ColorType,
  CrosshairMode,
  LineSeries,
  createChart,
  type IChartApi,
  type Time,
} from 'lightweight-charts';
import { useEffect, useRef } from 'react';
import { useTerminal } from '../store';

export interface LineSpec {
  name: string;
  color: string;
  points: { time: string; value: number }[];
}

export function cssVar(name: string): string {
  const v = getComputedStyle(document.documentElement).getPropertyValue(
    name.replace(/^var\((.*)\)$/, '$1'),
  );
  return v.trim() || name;
}

/** Multi-series line chart (lightweight-charts), themed and sized to its container. */
export function LineChart({
  lines,
  format,
  height = 260,
  zeroLine = false,
}: {
  lines: LineSpec[];
  format?: (v: number) => string;
  height?: number;
  zeroLine?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const theme = useTerminal((s) => s.theme);
  const uiScale = useTerminal((s) => s.uiScale);

  useEffect(() => {
    const el = ref.current;
    if (!el || lines.every((l) => l.points.length === 0)) return;
    const rootPx = parseFloat(getComputedStyle(document.documentElement).fontSize);
    const chart = createChart(el, {
      autoSize: true,
      layout: {
        background: { type: ColorType.Solid, color: cssVar('--surface') },
        textColor: cssVar('--text-2'),
        fontFamily: 'var(--font-jetbrains), ui-monospace, monospace',
        fontSize: Math.round((11 * rootPx) / 16),
      },
      grid: { vertLines: { color: cssVar('--line') }, horzLines: { color: cssVar('--line') } },
      rightPriceScale: { borderColor: cssVar('--line-strong') },
      timeScale: { borderColor: cssVar('--line-strong') },
      crosshair: { mode: CrosshairMode.Normal },
      ...(format ? { localization: { priceFormatter: format } } : {}),
    });
    chartRef.current = chart;
    lines.forEach((l, i) => {
      const s = chart.addSeries(LineSeries, {
        color: cssVar(l.color),
        lineWidth: 2,
        title: l.name,
        priceLineVisible: false,
        lastValueVisible: true,
      });
      s.setData(l.points.map((p) => ({ time: p.time as Time, value: p.value })));
      if (zeroLine && i === 0)
        s.createPriceLine({
          price: 0,
          color: cssVar('--line-strong'),
          lineWidth: 1,
          lineStyle: 2,
          axisLabelVisible: false,
        });
    });
    chart.timeScale().fitContent();
    return () => {
      chart.remove();
      chartRef.current = null;
    };
  }, [lines, format, theme, uiScale, zeroLine]);

  return <div ref={ref} style={{ height }} className="w-full" />;
}
