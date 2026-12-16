'use client';

import { Segmented, Skeleton, cx } from '@/features/site/ui';
import dynamic from 'next/dynamic';
import { useEffect, useState, type ReactNode } from 'react';
import type { RibbonSeries } from './ribbons-3d';
import { webglAvailable } from './webgl';

/**
 * The playground's arena: the visual in the middle, the things being compared as cards on
 * either side. On small screens the visual comes first and the cards follow two by two.
 */
export function Arena({
  left,
  right,
  children,
}: {
  left: ReactNode;
  right: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="mt-8 grid gap-4 lg:grid-cols-[minmax(0,230px)_minmax(0,1fr)_minmax(0,230px)] xl:grid-cols-[minmax(0,250px)_minmax(0,1fr)_minmax(0,250px)]">
      <div className="order-2 grid content-start gap-3 sm:grid-cols-2 lg:order-1 lg:grid-cols-1">
        {left}
      </div>
      <div className="order-1 min-w-0 lg:order-2">{children}</div>
      <div className="order-3 grid content-start gap-3 sm:grid-cols-2 lg:grid-cols-1">{right}</div>
    </div>
  );
}

/** Splits picks between the two sides: first half left, the rest right. */
export function sides<T>(items: readonly T[]): [T[], T[]] {
  const half = Math.ceil(items.length / 2);
  return [items.slice(0, half), items.slice(half)];
}

export function Stage<V extends string>({
  title,
  views,
  view,
  onView,
  controls,
  note,
  children,
}: {
  title: string;
  views: readonly { key: V; label: string }[];
  view: V;
  onView: (v: V) => void;
  controls?: ReactNode;
  note?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section
      aria-label={title}
      className="rounded-[28px] bg-white/90 p-4 shadow-soft-lg ring-1 ring-site-hairline backdrop-blur sm:p-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-display text-[clamp(20px,2vw,24px)] leading-tight text-site-ink">
          {title}
        </h2>
        <div className="-mx-1 max-w-full overflow-x-auto px-1 pb-1">
          <Segmented label="View" size="sm" options={views} value={view} onChange={onView} />
        </div>
      </div>
      {controls && <div className="mt-4 flex flex-wrap items-end gap-3">{controls}</div>}
      <div className="mt-4">{children}</div>
      {note && <div className="mt-3 text-[12.5px] leading-relaxed text-site-ink-faint">{note}</div>}
    </section>
  );
}

/** A side card: colour bar, title, then whatever the tab puts in it. */
export function SideCard({
  color,
  title,
  subtitle,
  children,
  footer,
}: {
  color: string;
  title: ReactNode;
  subtitle?: ReactNode;
  children?: ReactNode;
  footer?: ReactNode;
}) {
  return (
    <article className="relative overflow-hidden rounded-[22px] bg-white/90 p-4 shadow-soft-md ring-1 ring-site-hairline">
      <span aria-hidden className="absolute inset-x-0 top-0 h-1" style={{ background: color }} />
      <div className="min-w-0">
        <h3 className="truncate text-[15.5px] font-semibold text-site-ink">{title}</h3>
        {subtitle && <p className="truncate text-[12px] text-site-ink-faint">{subtitle}</p>}
      </div>
      {children && <div className="mt-3">{children}</div>}
      {footer && <div className="mt-3 border-t border-site-hairline pt-2.5">{footer}</div>}
    </article>
  );
}

/** A label/value pair inside a side card. */
export function Fact({
  label,
  value,
  tone,
}: {
  label: string;
  value: ReactNode;
  tone?: 'good' | 'bad';
}) {
  return (
    <div className="flex items-baseline justify-between gap-2 py-0.5">
      <dt className="truncate text-[12px] text-site-ink-muted">{label}</dt>
      <dd
        className={cx(
          'text-[13.5px] font-semibold tabular-nums',
          tone === 'good' ? 'text-site-leaf' : tone === 'bad' ? 'text-site-coral' : 'text-site-ink',
        )}
      >
        {value}
      </dd>
    </div>
  );
}

const Ribbons = dynamic(() => import('./ribbons-3d'), {
  ssr: false,
  loading: () => <Skeleton className="h-[420px] w-full" style={{ borderRadius: 20 }} />,
});

/** The 3D ribbons view, with a plain message where WebGL is missing. */
export function Scene3D({
  series,
  format,
}: {
  series: RibbonSeries[];
  format: (v: number) => string;
}) {
  const [gl, setGl] = useState<boolean | null>(null);
  useEffect(() => setGl(webglAvailable()), []);
  if (gl === false) {
    return (
      <p className="grid h-[300px] place-items-center px-6 text-center text-[14px] text-site-ink-muted">
        This browser cannot draw 3D graphics. The other views show the same data.
      </p>
    );
  }
  if (series.every((s) => s.points.length < 2)) {
    return (
      <p className="grid h-[300px] place-items-center text-[14px] text-site-ink-faint">
        Not enough history to draw.
      </p>
    );
  }
  return (
    <div>
      {gl && <Ribbons series={series} format={format} />}
      <p className="mt-2 text-center text-[12.5px] text-site-ink-faint">
        Drag to turn, scroll to zoom, hover a ribbon for its reading.
      </p>
    </div>
  );
}
