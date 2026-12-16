'use client';

import { AreaSeries, ColorType, CrosshairMode, createChart, type Time } from 'lightweight-charts';
import { useEffect, useRef } from 'react';

function cssVar(name: string): string {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim() || '#888';
}

function hexToRgba(hex: string, a: number): string {
  const m = hex.replace('#', '');
  if (m.length !== 6) return hex;
  const n = parseInt(m, 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${a})`;
}

/**
 * Light, editorial area chart for the public site (lightweight-charts), in site colours and the
 * site UI face. `color` is a CSS variable name holding a hex colour.
 */
export function AreaChart({
  dates,
  values,
  color = '--site-leaf',
  height = 220,
  format,
  label,
}: {
  dates: string[];
  values: number[];
  /** CSS variable name */
  color?: string;
  height?: number;
  format?: (v: number) => string;
  label: string;
}) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el || values.length < 2) return;
    const line = cssVar(color);
    const chart = createChart(el, {
      autoSize: true,
      layout: {
        background: { type: ColorType.Solid, color: 'transparent' },
        textColor: cssVar('--site-ink-faint'),
        fontFamily: getComputedStyle(el).fontFamily || 'system-ui',
        fontSize: 11,
        attributionLogo: false,
      },
      grid: { vertLines: { visible: false }, horzLines: { color: cssVar('--site-hairline') } },
      rightPriceScale: { borderVisible: false },
      timeScale: { borderVisible: false, fixLeftEdge: true, fixRightEdge: true },
      crosshair: { mode: CrosshairMode.Magnet },
      handleScroll: false,
      handleScale: false,
      ...(format ? { localization: { priceFormatter: format } } : {}),
    });
    const s = chart.addSeries(AreaSeries, {
      lineColor: line,
      lineWidth: 2,
      topColor: hexToRgba(line, 0.22),
      bottomColor: hexToRgba(line, 0.01),
      priceLineVisible: false,
    });
    const seen = new Set<string>();
    const data = dates
      .map((d, i) => ({ time: d.slice(0, 10) as Time, value: values[i]! }))
      .filter(
        (p) =>
          Number.isFinite(p.value) && !seen.has(p.time as string) && seen.add(p.time as string),
      );
    s.setData(data);
    chart.timeScale().fitContent();
    return () => chart.remove();
  }, [dates, values, color, format]);

  return <div ref={ref} style={{ height }} className="w-full" role="img" aria-label={label} />;
}
