import Link from 'next/link';
import type { CSSProperties, ElementType, ReactNode } from 'react';
import { cx } from './cx';

/**
 * Cards (§4.4). Pick by what sits behind the card and what it holds:
 *   light   white glass on the page ground, radius 18: feature and link cards.
 *   surface plain white, radius 22: dashboard cards on a cloud tray.
 *   glass   frosted, for cards over a painted scene (hero, sky frame).
 *   forest  the sage-dark "live" card: today's headline number.
 *   ink     dark contrast card in a bento grid.
 *   sage    soft sage card in a bento grid.
 *   tinted  quiet grey-green, for secondary groupings.
 * Pass `href` to make the whole card a link (it renders a Next <Link>).
 * `interactive` adds the hover lift, the pointer light and the growing foot line; `tilt` adds the
 * fine-pointer tilt (capped at 6°).
 */

export type CardVariant = 'light' | 'surface' | 'glass' | 'forest' | 'ink' | 'sage' | 'tinted';

const VARIANT: Record<CardVariant, string> = {
  light: 'rounded-[18px] border border-white/90 bg-white/[0.84] shadow-card',
  surface: 'rounded-tile bg-site-surface shadow-[0_1px_2px_rgba(14,17,16,0.04)]',
  glass: 'glass rounded-[24px]',
  forest: 'bg-forest relative overflow-hidden rounded-[24px] shadow-panel',
  ink: 'rounded-tile bg-site-ink text-white',
  sage: 'rounded-tile bg-site-sage text-site-sage-ink',
  tinted: 'rounded-tile bg-site-tint',
};

const PAD = { none: '', sm: 'p-4', md: 'p-5 sm:p-6', lg: 'p-6 sm:p-8' } as const;

export function cardClass({
  variant = 'light',
  padding = 'md',
  interactive = false,
  className,
}: {
  variant?: CardVariant;
  padding?: keyof typeof PAD;
  interactive?: boolean;
  className?: string;
} = {}): string {
  return cx(
    VARIANT[variant],
    PAD[padding],
    interactive &&
      'hover-light foot-line transition-[translate,box-shadow] duration-300 ease-settle hover:-translate-y-1 hover:shadow-card-hover',
    className,
  );
}

export function Card({
  children,
  variant = 'light',
  padding = 'md',
  interactive = false,
  tilt = false,
  as = 'div',
  href,
  className,
  style,
  ...rest
}: {
  children: ReactNode;
  variant?: CardVariant;
  padding?: keyof typeof PAD;
  interactive?: boolean;
  tilt?: boolean;
  as?: ElementType;
  href?: string;
  className?: string;
  style?: CSSProperties;
  id?: string;
  'aria-labelledby'?: string;
  'data-reveal'?: boolean;
}) {
  const Tag: ElementType = href ? Link : as;
  return (
    <Tag
      href={href}
      className={cardClass({ variant, padding, interactive, className })}
      data-tilt={tilt ? '' : undefined}
      style={style}
      {...rest}
    >
      {children}
    </Tag>
  );
}
