'use client';

import {
  AreaSeries,
  ColorType,
  CrosshairMode,
  LineSeries,
  createChart,
  type Time,
} from 'lightweight-charts';
import { useEffect, useRef } from 'react';

export interface Line {
  name: string;
  /** hex colour */
  color: string;
  points: { time: string; value: number }[];
}

/** Calm palette for overlaid series (compare, history). */
export const SERIES_COLORS = ['#16884a', '#2c6a8c', '#c97a1f', '#d0544a'];

function rgba(hex: string, a: number) {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}

/** Year → lightweight-charts business day. */
export const yearTime = (y: number) => `${y}-01-01`;

/**
 * Editorial line chart: transparent background, hairline grid, Familjen labels.
 * A single series gets a soft area fill.
 */
export function SiteLineChart({
  lines,
  format,
  height = 280,
  interactive = true,
  dark = false,
}: {
  lines: Line[];
  format?: (v: number) => string;
  height?: number;
  interactive?: boolean;
  /** on a forest/ink card */
  dark?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el || lines.every((l) => l.points.length < 2)) return;
    const chart = createChart(el, {
      autoSize: true,
      layout: {
        background: { type: ColorType.Solid, color: 'transparent' },
        textColor: dark ? 'rgba(255,255,255,0.5)' : '#939c97',
        fontFamily: 'var(--font-familjen), system-ui, sans-serif',
        fontSize: 12,
        attributionLogo: false,
      },
      grid: {
        vertLines: { visible: false },
        horzLines: { color: dark ? 'rgba(255,255,255,0.07)' : '#edf1ee' },
      },
      rightPriceScale: { borderVisible: false, scaleMargins: { top: 0.12, bottom: 0.08 } },
      timeScale: { borderVisible: false, fixLeftEdge: true, fixRightEdge: true },
      crosshair: {
        mode: CrosshairMode.Magnet,
        vertLine: {
          color: dark ? 'rgba(255,255,255,0.3)' : '#d2dad4',
          labelBackgroundColor: '#0e1110',
        },
        horzLine: {
          color: dark ? 'rgba(255,255,255,0.3)' : '#d2dad4',
          labelBackgroundColor: '#0e1110',
        },
      },
      handleScroll: interactive,
      handleScale: interactive,
      ...(format ? { localization: { priceFormatter: format } } : {}),
    });
    const single = lines.length === 1;
    lines.forEach((l) => {
      const data = l.points.map((p) => ({ time: p.time as Time, value: p.value }));
      if (single) {
        const s = chart.addSeries(AreaSeries, {
          lineColor: l.color,
          lineWidth: 2,
          topColor: rgba(l.color, dark ? 0.3 : 0.18),
          bottomColor: rgba(l.color, 0),
          priceLineVisible: false,
          lastValueVisible: true,
          crosshairMarkerRadius: 4,
        });
        s.setData(data);
      } else {
        const s = chart.addSeries(LineSeries, {
          color: l.color,
          lineWidth: 2,
          title: l.name,
          priceLineVisible: false,
          lastValueVisible: true,
          crosshairMarkerRadius: 4,
        });
        s.setData(data);
      }
    });
    chart.timeScale().fitContent();
    return () => chart.remove();
  }, [lines, format, interactive, dark]);

  return <div ref={ref} style={{ height }} className="w-full" />;
}
