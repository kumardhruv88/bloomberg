import Link from 'next/link';
import type { ButtonHTMLAttributes, ComponentProps, ReactNode } from 'react';
import { cx } from './cx';

/**
 * Buttons (§4.3). Radius 10, 46px tall (40 small, 52 large; never under 44 on touch), a 1px lift
 * and a one-pass sheen on hover.
 *   ink    primary action. Ink, never green, so a button is never read as "up".
 *   leaf   "go": reserved for the one affirmative action in a flow (apply, run screen).
 *   white  secondary.
 *   ghost  tertiary, text only.
 * `Button` renders a <button>; `ButtonLink` renders a Next <Link> (or <a> for external hrefs).
 */

export type ButtonVariant = 'ink' | 'leaf' | 'white' | 'ghost';
export type ButtonSize = 'sm' | 'md' | 'lg';

const BASE =
  'group inline-flex items-center justify-center gap-2 rounded-[10px] font-medium whitespace-nowrap select-none transition-[translate,box-shadow,background-color,color,opacity] duration-[160ms] ease-out disabled:pointer-events-none disabled:opacity-45 aria-disabled:pointer-events-none aria-disabled:opacity-45';

const SOLID =
  'btn-sheen border border-[rgba(14,17,16,0.08)] shadow-btn hover:-translate-y-px hover:shadow-[0_12px_26px_-12px_rgba(14,40,26,0.45)] active:translate-y-0';

const VARIANT: Record<ButtonVariant, string> = {
  ink: `${SOLID} bg-[linear-gradient(180deg,#2b2f2d,#0b0d0c)] text-white`,
  leaf: `${SOLID} bg-[linear-gradient(180deg,#4fd672,#34c759)] text-white [text-shadow:0_1px_0_rgba(14,40,26,0.18)]`,
  white: `${SOLID} bg-site-surface text-site-ink`,
  ghost: 'text-site-ink-muted hover:bg-site-ink/[0.05] hover:text-site-ink',
};

const SIZE: Record<ButtonSize, string> = {
  sm: 'min-h-[44px] px-4 text-[14px] sm:min-h-[40px]',
  md: 'min-h-[46px] px-[22px] text-[15px]',
  lg: 'min-h-[52px] px-7 text-[16px]',
};

export function buttonClass({
  variant = 'ink',
  size = 'md',
  block = false,
  className,
}: {
  variant?: ButtonVariant;
  size?: ButtonSize;
  block?: boolean;
  className?: string;
} = {}): string {
  return cx(BASE, VARIANT[variant], SIZE[size], block && 'w-full', className);
}

/** Class strings for callers that style their own element (kept for existing code). */
export const BTN_PRIMARY = buttonClass({ variant: 'ink' });
export const BTN_SECONDARY = buttonClass({ variant: 'white' });
export const BTN_GREEN = buttonClass({ variant: 'leaf' });
export const BTN_SM = 'min-h-[40px] px-4 text-[14px]';

/** Trailing arrow that nudges with a spring when its `group` parent is hovered. */
export function Arrow({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 16 16"
      aria-hidden
      className={cx(
        'h-[1em] w-[1em] shrink-0 transition-[translate] duration-300 ease-spring group-hover:translate-x-1',
        className,
      )}
    >
      <path
        d="M3 8h9.5M8.5 4l4 4-4 4"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function Spinner({ className }: { className?: string }) {
  return (
    <span
      aria-hidden
      className={cx(
        'inline-block h-[1em] w-[1em] animate-spin rounded-full border-[1.8px] border-current border-t-transparent opacity-80',
        className,
      )}
    />
  );
}

interface CommonProps {
  variant?: ButtonVariant;
  size?: ButtonSize;
  block?: boolean;
  /** Show the nudging arrow after the label. */
  arrow?: boolean;
  /** Leading icon. */
  icon?: ReactNode;
}

export function Button({
  variant,
  size,
  block,
  arrow,
  icon,
  loading = false,
  className,
  children,
  type = 'button',
  disabled,
  ...rest
}: CommonProps & ButtonHTMLAttributes<HTMLButtonElement> & { loading?: boolean }) {
  return (
    <button
      type={type}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={buttonClass({ variant, size, block, className })}
      {...rest}
    >
      {loading ? <Spinner /> : icon}
      {children}
      {arrow && !loading && <Arrow />}
    </button>
  );
}

export function ButtonLink({
  variant,
  size,
  block,
  arrow,
  icon,
  className,
  children,
  href,
  ...rest
}: CommonProps & Omit<ComponentProps<typeof Link>, 'href'> & { href: string }) {
  const cls = buttonClass({ variant, size, block, className });
  const inner = (
    <>
      {icon}
      {children}
      {arrow && <Arrow />}
    </>
  );
  if (/^https?:\/\//.test(href))
    return (
      <a
        href={href}
        target="_blank"
        rel="noreferrer"
        className={cls}
        {...(rest as ComponentProps<'a'>)}
      >
        {inner}
      </a>
    );
  return (
    <Link href={href} className={cls} {...rest}>
      {inner}
    </Link>
  );
}
