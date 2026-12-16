import type { ReactNode } from 'react';
import { cx } from './cx';

/**
 * Pills and badges (§4.2, §4.5).
 *   PillLive  the section eyebrow: white pill, green text, a dot that pulses only when `live`.
 *   Eyebrow   the second-tier mono label for cards ("GDP · 2024").
 *   Badge     a small status pill in one of the semantic tones.
 */

export function PillLive({
  children,
  live = true,
  className,
}: {
  children: ReactNode;
  /** Pulse the dot. Set false when the data behind it is stale or the pill is not about live data. */
  live?: boolean;
  className?: string;
}) {
  return (
    <p className={cx('pill-live', className)}>
      <i
        aria-hidden
        className={cx(live ? 'dot-live' : 'h-[7px] w-[7px] rounded-full bg-site-sage-deep/60')}
      />
      {children}
    </p>
  );
}

export function Eyebrow({ children, className }: { children: ReactNode; className?: string }) {
  return <p className={cx('eyebrow text-site-ink-faint', className)}>{children}</p>;
}

export type BadgeTone = 'neutral' | 'good' | 'bad' | 'warn' | 'info' | 'sage' | 'ink' | 'go';

const BADGE: Record<BadgeTone, string> = {
  neutral: 'bg-site-cloud text-site-ink-muted',
  good: 'bg-site-leaf-soft text-site-leaf',
  bad: 'bg-site-coral-soft text-site-coral',
  warn: 'bg-site-gold-soft text-site-gold',
  info: 'bg-site-tide-soft text-site-tide',
  sage: 'bg-site-sage-soft text-site-sage-ink',
  ink: 'bg-site-ink text-white',
  go: 'bg-site-leaf-deep text-white',
};

export function Badge({
  children,
  tone = 'neutral',
  dot = false,
  className,
}: {
  children: ReactNode;
  tone?: BadgeTone;
  /** Leading dot in the current colour. */
  dot?: boolean;
  className?: string;
}) {
  return (
    <span
      className={cx(
        'inline-flex min-h-[24px] items-center gap-1.5 rounded-full px-2.5 text-[12px] font-medium whitespace-nowrap transition-colors duration-400',
        BADGE[tone],
        className,
      )}
    >
      {dot && <i aria-hidden className="h-1.5 w-1.5 rounded-full bg-current" />}
      {children}
    </span>
  );
}
