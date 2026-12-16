import type { CSSProperties, ReactNode } from 'react';
import { Button } from './button';
import { cx } from './cx';

/**
 * Loading, empty and error states (§4.11).
 *   Skeleton      one shimmering block. Build skeletons in the final layout's shape.
 *   SkeletonText  a few lines of text.
 *   SkeletonRows  table rows, with one sr-only "Loading" status.
 *   LoadingStatus the sr-only status line to put once beside hand-built skeletons.
 *   EmptyState    nothing matched: say why and offer the next step.
 *   ErrorState    a request failed: say what and offer a retry.
 *   Unavailable   a quiet inline note for one block whose feed is down.
 */

export function Skeleton({ className, style }: { className?: string; style?: CSSProperties }) {
  return (
    <span aria-hidden className={cx('skeleton block rounded-[6px]', className)} style={style} />
  );
}

export function LoadingStatus({ label = 'Loading' }: { label?: string }) {
  return (
    <span role="status" className="sr-only">
      {label}
    </span>
  );
}

export function SkeletonText({ lines = 3, className }: { lines?: number; className?: string }) {
  return (
    <span aria-hidden className={cx('block space-y-2', className)}>
      {Array.from({ length: lines }, (_, i) => (
        <Skeleton
          key={i}
          className="h-[0.8em]"
          style={{ width: i === lines - 1 ? '62%' : `${92 - ((i * 7) % 14)}%` }}
        />
      ))}
    </span>
  );
}

export function SkeletonRows({ rows = 5, className }: { rows?: number; className?: string }) {
  return (
    <div className={cx('space-y-2.5', className)}>
      <LoadingStatus />
      {Array.from({ length: rows }, (_, i) => (
        <Skeleton key={i} className="h-10" />
      ))}
    </div>
  );
}

function StateIcon({ tone, children }: { tone: 'sage' | 'coral'; children: ReactNode }) {
  return (
    <span
      aria-hidden
      className={cx(
        'mb-5 flex h-12 w-12 items-center justify-center rounded-full ring-8',
        tone === 'sage'
          ? 'bg-site-sage-soft text-site-sage-ink ring-site-sage-soft/50'
          : 'bg-site-coral-soft text-site-coral ring-site-coral-soft/50',
      )}
    >
      <svg
        viewBox="0 0 24 24"
        className="h-5 w-5"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        {children}
      </svg>
    </span>
  );
}

export function EmptyState({
  title,
  children,
  action,
  compact = false,
  className,
}: {
  title: ReactNode;
  /** What happened and what to try next. */
  children?: ReactNode;
  action?: ReactNode;
  compact?: boolean;
  className?: string;
}) {
  return (
    <div
      className={cx(
        'flex flex-col items-center rounded-tile border border-dashed border-site-hairline-strong bg-site-surface/60 text-center',
        compact ? 'px-5 py-8' : 'px-6 py-14',
        className,
      )}
    >
      <StateIcon tone="sage">
        <circle cx="11" cy="11" r="6.5" />
        <path d="m20 20-4.2-4.2M8.5 11h5" />
      </StateIcon>
      <p className="font-serif text-[21px] leading-tight text-site-ink">{title}</p>
      {children && (
        <div className="mt-2 max-w-[46ch] text-[14.5px] leading-[1.6] text-site-ink-muted">
          {children}
        </div>
      )}
      {action && <div className="mt-6">{action}</div>}
    </div>
  );
}

export function ErrorState({
  title = 'This data didn’t load',
  children,
  error,
  onRetry,
  retrying = false,
  compact = false,
  className,
}: {
  title?: ReactNode;
  /** Plain explanation; defaults to a message about the data service. */
  children?: ReactNode;
  /** The caught error; its message is shown small, for bug reports. */
  error?: unknown;
  onRetry?: () => void;
  retrying?: boolean;
  compact?: boolean;
  className?: string;
}) {
  const detail = error instanceof Error ? error.message : typeof error === 'string' ? error : null;
  return (
    <div
      role="alert"
      className={cx(
        'flex flex-col items-center rounded-tile border border-site-coral/15 bg-[linear-gradient(180deg,#fff,var(--site-coral-soft))] text-center',
        compact ? 'px-5 py-8' : 'px-6 py-14',
        className,
      )}
    >
      <StateIcon tone="coral">
        <path d="M12 8v5M12 16.5v.01" />
        <circle cx="12" cy="12" r="8.5" />
      </StateIcon>
      <p className="font-serif text-[21px] leading-tight text-site-ink">{title}</p>
      <div className="mt-2 max-w-[48ch] text-[14.5px] leading-[1.6] text-site-ink-muted">
        {children ??
          'KUBER couldn’t reach its data service. Check your connection, then try again.'}
      </div>
      {detail && (
        <p
          className="mt-3 max-w-[60ch] truncate font-mono text-[11px] text-site-ink-faint"
          title={detail}
        >
          {detail}
        </p>
      )}
      {onRetry && (
        <Button variant="white" size="sm" className="mt-6" onClick={onRetry} loading={retrying}>
          Try again
        </Button>
      )}
    </div>
  );
}

/** Quiet "data unavailable" note for one block, never an alarming error box. */
/** "Country data" → "country data" mid-sentence; acronyms ("IMF data") are left alone. */
export function inSentence(phrase: string): string {
  return /^[A-Z][a-z]/.test(phrase) ? phrase.charAt(0).toLowerCase() + phrase.slice(1) : phrase;
}

export function Unavailable({
  what,
  children,
  onRetry,
  className,
}: {
  what: string;
  children?: ReactNode;
  onRetry?: () => void;
  className?: string;
}) {
  return (
    <div
      className={cx(
        'flex items-start gap-3 rounded-panel border border-dashed border-site-hairline-strong bg-site-tint/60 px-5 py-4 text-[14px] leading-relaxed text-site-ink-muted',
        className,
      )}
    >
      <span aria-hidden className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-site-gold" />
      <span className="flex-1">
        {children ?? (
          <>
            We couldn’t load {inSentence(what)} just now. The data service may be starting up; try
            again in a minute.
          </>
        )}
      </span>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="link-slide shrink-0 text-[13px] font-medium text-site-ink"
        >
          Retry
        </button>
      )}
    </div>
  );
}
