'use client';

import { traceHeadline, traceRows, type AiTrace, type SpanKind } from '@/lib/api/trace';
import { cx } from '@/features/site/ui';
import { useMemo, useState } from 'react';

const KIND: Record<SpanKind, { name: string; bar: string }> = {
  guardrail: { name: 'Safety', bar: 'bg-site-sage-deep' },
  generation: { name: 'Model', bar: 'bg-site-tide' },
  tool: { name: 'Data lookup', bar: 'bg-site-leaf' },
  verify: { name: 'Figure check', bar: 'bg-site-gold' },
  agent: { name: 'Agent', bar: 'bg-site-sky' },
  step: { name: 'Stage', bar: 'bg-site-ink-muted' },
  cache: { name: 'Cache', bar: 'bg-site-leaf-line' },
};

const FIRST_ROWS = 24;

/**
 * "How this answer was made": the request's trace as a waterfall, closed by default.
 * Each bar is one step (safety check, model call, data lookup, figure check), placed on the
 * request's own timeline so parallel lookups and fallbacks are visible at a glance.
 */
export function TraceView({ trace, className }: { trace: AiTrace; className?: string }) {
  const rows = useMemo(() => traceRows(trace), [trace]);
  const [all, setAll] = useState(false);
  const kinds = useMemo(() => [...new Set(rows.map((r) => r.kind))], [rows]);
  if (!rows.length) return null;
  const shown = all ? rows : rows.slice(0, FIRST_ROWS);

  return (
    <details className={cx('group', className)}>
      <summary className="flex cursor-pointer list-none items-center gap-2 text-[13px] text-site-ink-muted select-none hover:text-site-ink [&::-webkit-details-marker]:hidden">
        <svg
          aria-hidden
          viewBox="0 0 12 12"
          className="size-3 transition-transform group-open:rotate-90 motion-reduce:transition-none"
        >
          <path d="M4 2.5 7.5 6 4 9.5" fill="none" stroke="currentColor" strokeWidth="1.6" />
        </svg>
        <span className="font-medium">How this answer was made</span>
        <span className="text-site-ink-faint tabular-nums">{traceHeadline(trace)}</span>
      </summary>

      <div className="mt-3 rounded-[16px] bg-site-tint/60 p-3 ring-1 ring-site-hairline sm:p-4">
        <ul className="flex flex-wrap gap-x-4 gap-y-1 text-[12px] text-site-ink-muted">
          {kinds.map((k) => (
            <li key={k} className="flex items-center gap-1.5">
              <span aria-hidden className={cx('size-2 rounded-full', KIND[k].bar)} />
              {KIND[k].name}
            </li>
          ))}
          {rows.some((r) => r.failed) && (
            <li className="flex items-center gap-1.5">
              <span aria-hidden className="size-2 rounded-full bg-site-coral" />
              Failed, then fell back
            </li>
          )}
        </ul>

        <ol className="mt-3 space-y-2" aria-label="Steps in time order">
          {shown.map((r) => (
            <li
              key={r.id}
              className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 sm:grid-cols-[minmax(0,15rem)_minmax(0,1fr)_3.5rem]"
            >
              <div className="col-start-1 row-start-1 min-w-0">
                <p className="truncate text-[13px] text-site-ink" title={r.label}>
                  <span className="sr-only">{KIND[r.kind].name}: </span>
                  {r.label}
                </p>
                {r.detail && (
                  <p
                    className={cx(
                      'truncate text-[12px]',
                      r.failed ? 'text-site-coral' : 'text-site-ink-faint',
                    )}
                    title={r.detail}
                  >
                    {r.detail}
                  </p>
                )}
              </div>
              <div
                aria-hidden
                className="relative col-span-2 col-start-1 row-start-2 h-2 rounded-full bg-white ring-1 ring-site-hairline sm:col-span-1 sm:col-start-2 sm:row-start-1"
              >
                <span
                  className={cx(
                    'absolute inset-y-0 rounded-full',
                    r.failed ? 'bg-site-coral' : KIND[r.kind].bar,
                  )}
                  style={{ left: `${r.left}%`, width: `${r.width}%` }}
                />
              </div>
              <span className="col-start-2 row-start-1 text-right text-[12px] text-site-ink-muted tabular-nums sm:col-start-3">
                {r.duration}
              </span>
            </li>
          ))}
        </ol>

        {rows.length > FIRST_ROWS && (
          <button
            type="button"
            onClick={() => setAll((v) => !v)}
            className="mt-3 text-[13px] text-site-tide underline-offset-2 hover:underline"
          >
            {all ? 'Show fewer steps' : `Show all ${rows.length} steps`}
          </button>
        )}

        <p className="mt-3 text-[12px] text-site-ink-faint">
          {trace.totals.models.length > 0 && `Models: ${trace.totals.models.join(', ')}. `}
          {trace.totals.cached_tokens > 0 &&
            `${trace.totals.cached_tokens.toLocaleString('en-US')} prompt tokens served from the provider's cache. `}
          {trace.dropped_spans > 0 && `${trace.dropped_spans} more steps not shown. `}
          Trace {trace.id.slice(0, 8)}.
        </p>
      </div>
    </details>
  );
}
