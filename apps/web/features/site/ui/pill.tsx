import type { ReactNode } from 'react';
import { cx } from './cx';

/**
 * Pills and badges (§4.2, §4.5).
 *   PillLive  the section eyebrow: white pill, green text.
 *   Eyebrow   the second-tier mono label for cards ("GDP · 2024").
 *   Badge     a small status pill in one of the semantic tones.
 */

export function PillLive({
  children,
  live = true,
  className,
}: {
  children: ReactNode;
  /** Whether the data behind the pill is fresh; kept as a data attribute, never drawn. */
  live?: boolean;
  className?: string;
}) {
  return (
    <p className={cx('pill-live', className)} data-fresh={live || undefined}>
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
