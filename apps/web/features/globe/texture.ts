/**
 * Shapes for the globe and the equirectangular texture painted from them. Browser only:
 * the world atlas is imported lazily, and painting needs a canvas.
 */

import { geoEquirectangular, geoGraticule, geoPath } from 'd3-geo';
import type { Feature, FeatureCollection, Geometry } from 'geojson';
import { feature } from 'topojson-client';
import type { GeometryCollection, Topology } from 'topojson-specification';
import { shapeIso3 } from '@/features/countries/iso';
import { NO_DATA, OCEAN, type Shape, toShape } from './geo';

let cache: Promise<Shape[]> | null = null;

/** Country shapes at 1:50m, detailed enough to show Singapore, Bahrain and the Gulf states. */
export function loadGlobeShapes(): Promise<Shape[]> {
  cache ??= import('world-atlas/countries-50m.json')
    .then((mod) => {
      const topo = ((mod as { default?: unknown }).default ?? mod) as unknown as Topology<{
        countries: GeometryCollection<{ name: string }>;
      }>;
      const fc = feature(topo, topo.objects.countries) as FeatureCollection<
        Geometry,
        { name: string }
      >;
      return fc.features.map((f: Feature<Geometry, { name: string }>) => {
        const name = f.properties?.name ?? '';
        // Antarctica is drawn as land but is not a country to click.
        const iso3 = String(f.id) === '010' ? null : shapeIso3(f.id as string | undefined, name);
        return toShape(iso3, name, f);
      });
    })
    .catch((err: unknown) => {
      cache = null; // let a later visit retry
      throw err;
    });
  return cache;
}

/** Colours for the sea, land without a value, borders and grid lines. */
export interface Palette {
  sea: [string, string, string];
  land: string;
  dim: string;
  border: string;
  grid: string;
}

/** The dark globe page. */
export const NIGHT: Palette = {
  sea: ['#0a2f2a', OCEAN, '#0a2f2a'],
  land: NO_DATA,
  dim: '#1e3d35',
  border: 'rgba(6, 34, 29, 0.9)',
  grid: 'rgba(190, 235, 215, 0.07)',
};

/** The light homepage globe: sage land on a pale sea. */
export const DAY: Palette = {
  sea: ['#f3f9f6', '#e4f1ea', '#f3f9f6'],
  land: '#6fa585',
  dim: '#c9ddd1',
  border: 'rgba(255, 255, 255, 0.9)',
  grid: 'rgba(60, 110, 90, 0.14)',
};

export interface Paint {
  /** Fill per ISO3; countries without one get NO_DATA. */
  fills: Readonly<Record<string, string>>;
  selected: string | null;
  /** When set, countries outside it are dimmed. */
  focus: ((iso3: string) => boolean) | null;
  palette?: Palette;
}

/** Paint every country onto an equirectangular canvas (width = 2 × height). */
export function paintTexture(canvas: HTMLCanvasElement, shapes: readonly Shape[], p: Paint): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const pal = p.palette ?? NIGHT;
  const w = canvas.width;
  const h = canvas.height;
  const scale = w / 4096; // line widths are tuned for a 4096-px texture
  const projection = geoEquirectangular()
    .scale(w / (2 * Math.PI))
    .translate([w / 2, h / 2])
    .precision(0.2);
  const path = geoPath(projection, ctx);

  const sea = ctx.createLinearGradient(0, 0, 0, h);
  sea.addColorStop(0, pal.sea[0]);
  sea.addColorStop(0.5, pal.sea[1]);
  sea.addColorStop(1, pal.sea[2]);
  ctx.fillStyle = sea;
  ctx.fillRect(0, 0, w, h);

  ctx.beginPath();
  path(geoGraticule().step([30, 30])());
  ctx.strokeStyle = pal.grid;
  ctx.lineWidth = 2 * scale;
  ctx.stroke();

  ctx.lineJoin = 'round';
  let picked: Shape | null = null;
  for (const s of shapes) {
    const dimmed = s.iso3 != null && p.focus != null && !p.focus(s.iso3);
    ctx.beginPath();
    path(s.feature);
    ctx.fillStyle = dimmed ? pal.dim : s.iso3 ? (p.fills[s.iso3] ?? pal.land) : pal.land;
    ctx.fill();
    ctx.strokeStyle = pal.border;
    ctx.lineWidth = 1.4 * scale;
    ctx.stroke();
    if (s.iso3 && s.iso3 === p.selected) picked = s;
  }
  if (picked) {
    ctx.beginPath();
    path(picked.feature);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.14)';
    ctx.fill();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 4 * scale;
    ctx.stroke();
  }
}
