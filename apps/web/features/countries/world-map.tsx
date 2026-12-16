'use client';

import { geoEqualEarth, geoPath } from 'd3-geo';
import type { Feature, FeatureCollection, Geometry } from 'geojson';
import { useEffect, useMemo, useRef, useState } from 'react';
import { feature } from 'topojson-client';
import type { GeometryCollection, Topology } from 'topojson-specification';
import { shapeIso3 } from './iso';

export interface WorldMapProps {
  /** value per ISO3 code */
  values: Record<string, number>;
  format: (v: number) => string;
  better?: 'higher' | 'lower' | 'neutral';
  onSelect?: (iso3: string) => void;
  height?: number;
  className?: string;
}

type Shape = { iso3: string | null; name: string; d: string };

const W = 960;
const H = 470;

// Diverging (bad → good) and sequential palettes, tuned for the light Ledger paper.
// Soft, harmonious ramps on the sage canvas: coral → cream → leaf, and a sage sequential.
const DIVERGING = ['#d65a4f', '#eb9a8c', '#f5cfc4', '#f3f0e6', '#c8e3cf', '#80c096', '#2c8a54'];
const SEQUENTIAL = ['#eef4ef', '#d5e6da', '#b0cfba', '#84b296', '#5a9072', '#33664d'];
const MUTED = '#e6ebe7';

let shapesCache: Promise<Shape[]> | null = null;

function loadShapes(): Promise<Shape[]> {
  shapesCache ??= import('world-atlas/countries-110m.json').then((mod) => {
    const topo = ((mod as { default?: unknown }).default ?? mod) as unknown as Topology<{
      countries: GeometryCollection<{ name: string }>;
    }>;
    const fc = feature(topo, topo.objects.countries) as FeatureCollection<
      Geometry,
      { name: string }
    >;
    const features = fc.features.filter((f) => String(f.id) !== '010');
    const projection = geoEqualEarth().fitExtent(
      [
        [4, 4],
        [W - 4, H - 4],
      ],
      { type: 'FeatureCollection', features } as FeatureCollection,
    );
    const path = geoPath(projection);
    return features.map((f: Feature<Geometry, { name: string }>) => ({
      iso3: shapeIso3(f.id as string | undefined, f.properties?.name),
      name: f.properties?.name ?? '',
      d: path(f) ?? '',
    }));
  });
  return shapesCache;
}

function lerpColor(a: string, b: string, t: number): string {
  const pa = [1, 3, 5].map((i) => parseInt(a.slice(i, i + 2), 16));
  const pb = [1, 3, 5].map((i) => parseInt(b.slice(i, i + 2), 16));
  return `rgb(${pa.map((x, i) => Math.round(x + (pb[i]! - x) * t)).join(',')})`;
}

function ramp(colors: string[], t: number): string {
  const x = Math.max(0, Math.min(1, t)) * (colors.length - 1);
  const i = Math.min(colors.length - 2, Math.floor(x));
  return lerpColor(colors[i]!, colors[i + 1]!, x - i);
}

/** Choropleth world map (Equal Earth). Colours by percentile so outliers do not wash it out. */
export function WorldMap({
  values,
  format,
  better = 'neutral',
  onSelect,
  height = 420,
  className = '',
}: WorldMapProps) {
  const [shapes, setShapes] = useState<Shape[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [hover, setHover] = useState<{
    iso3: string | null;
    name: string;
    x: number;
    y: number;
  } | null>(null);
  const wrap = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let live = true;
    loadShapes()
      .then((s) => live && setShapes(s))
      .catch(() => live && setFailed(true));
    return () => {
      live = false;
    };
  }, []);

  const { colorOf, min, max } = useMemo(() => {
    const vals = Object.values(values)
      .filter((v) => Number.isFinite(v))
      .sort((a, b) => a - b);
    const n = vals.length;
    const pct = (v: number) => {
      if (n < 2) return 0.5;
      let lo = 0;
      let hi = n;
      while (lo < hi) {
        const m = (lo + hi) >> 1;
        if (vals[m]! < v) lo = m + 1;
        else hi = m;
      }
      return lo / (n - 1);
    };
    const palette = better === 'neutral' ? SEQUENTIAL : DIVERGING;
    return {
      colorOf: (v: number | undefined) => {
        if (v == null || !Number.isFinite(v)) return MUTED;
        const p = pct(v);
        return ramp(palette, better === 'lower' ? 1 - p : p);
      },
      min: vals[0],
      max: vals[n - 1],
    };
  }, [values, better]);

  const palette = better === 'neutral' ? SEQUENTIAL : DIVERGING;
  const legendStops = (better === 'lower' ? [...palette].reverse() : palette).join(',');
  const hv = hover?.iso3 ? values[hover.iso3] : undefined;

  return (
    <div ref={wrap} className={`relative w-full select-none ${className}`} style={{ height }}>
      {!shapes && !failed && (
        <div className="absolute inset-0 animate-pulse rounded-panel bg-site-tint" aria-hidden />
      )}
      {failed && (
        <p className="absolute inset-0 grid place-items-center text-sm text-site-ink-faint">
          The map could not be loaded.
        </p>
      )}
      {shapes && (
        <svg
          viewBox={`0 0 ${W} ${H}`}
          preserveAspectRatio="xMidYMid meet"
          className="h-full w-full"
          role="img"
          aria-label="World map"
          onMouseLeave={() => setHover(null)}
        >
          {shapes.map((s, i) => {
            const v = s.iso3 ? values[s.iso3] : undefined;
            const active = hover && hover.iso3 === s.iso3 && s.iso3 != null;
            return (
              <path
                key={`${s.iso3 ?? s.name}-${i}`}
                d={s.d}
                fill={colorOf(v)}
                stroke="#ffffff"
                strokeWidth={0.6}
                className={onSelect && s.iso3 ? 'cursor-pointer' : ''}
                style={{
                  transition: 'fill 500ms cubic-bezier(0.16, 1, 0.3, 1), opacity 300ms',
                  opacity: hover?.iso3 && !active ? 0.82 : 1,
                }}
                onMouseMove={(e) => {
                  const r = wrap.current?.getBoundingClientRect();
                  if (!r) return;
                  setHover({
                    iso3: s.iso3,
                    name: s.name,
                    x: e.clientX - r.left,
                    y: e.clientY - r.top,
                  });
                }}
                onClick={() => s.iso3 && onSelect?.(s.iso3)}
              >
                <title>{`${s.name}: ${v != null ? format(v) : 'no data'}`}</title>
              </path>
            );
          })}
          {/* draw the hovered shape on top so its outline is not clipped */}
          {hover?.iso3 &&
            shapes
              .filter((s) => s.iso3 === hover.iso3)
              .map((s, i) => (
                <path
                  key={`hl-${i}`}
                  d={s.d}
                  fill={colorOf(values[s.iso3!])}
                  stroke="#0e1110"
                  strokeWidth={0.9}
                  pointerEvents="none"
                  style={{
                    transform: 'translateY(-1.5px)',
                    filter: 'drop-shadow(0 4px 6px rgba(14,40,26,0.28))',
                  }}
                />
              ))}
        </svg>
      )}
      {hover && (
        <div
          className="glass pointer-events-none absolute z-10 rounded-panel px-3.5 py-2.5"
          style={{
            left: Math.min(hover.x + 14, (wrap.current?.clientWidth ?? 0) - 180),
            top: Math.max(hover.y - 52, 4),
          }}
        >
          <div className="text-[0.8125rem] font-medium text-site-ink-muted">{hover.name}</div>
          <div className="tabular font-serif text-xl leading-tight text-site-ink">
            {hv != null ? format(hv) : <span className="text-sm text-site-ink-faint">No data</span>}
          </div>
        </div>
      )}
      {shapes && min != null && max != null && (
        <div className="glass pointer-events-none absolute bottom-3 left-3 flex items-center gap-2 rounded-full px-3 py-1.5 text-[0.6875rem] text-site-ink-muted">
          <span className="tabular">{format(better === 'lower' ? max : min)}</span>
          <span
            className="h-2 w-28 rounded-full"
            style={{ background: `linear-gradient(90deg, ${legendStops})` }}
          />
          <span className="tabular">{format(better === 'lower' ? min : max)}</span>
          <span className="ml-1 inline-block h-2 w-3 rounded-sm" style={{ background: MUTED }} />
          <span>no data</span>
        </div>
      )}
    </div>
  );
}

export default WorldMap;
