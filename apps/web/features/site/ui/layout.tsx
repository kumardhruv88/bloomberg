import type { CSSProperties, ReactNode } from 'react';
import { cx } from './cx';
import { PillLive } from './pill';

/**
 * Layout primitives (docs/20 §3).
 *   Container   the page measure with the site gutter. `size`: content 1180 · nav 1240 · wide 1400.
 *   Section     section rhythm + a centred head (pill eyebrow, wiped serif h2, lede).
 *   SectionHead the head alone, for use inside cards or custom sections.
 *   PageHeader  the inner-page h1 block, in the inset sky frame.
 */

const MEASURE = {
  content: 'max-w-[1180px]',
  nav: 'max-w-[1240px]',
  wide: 'max-w-[1400px]',
} as const;

/** Class string for the container, when a component needs it on its own element. */
export const CONTAINER = 'mx-auto w-full max-w-[1240px] px-[var(--site-gutter)]';

export function Container({
  children,
  size = 'nav',
  className,
  as: Tag = 'div',
}: {
  children: ReactNode;
  size?: keyof typeof MEASURE;
  className?: string;
  as?: 'div' | 'section' | 'header' | 'footer' | 'nav';
}) {
  return (
    <Tag className={cx('mx-auto w-full px-[var(--site-gutter)]', MEASURE[size], className)}>
      {children}
    </Tag>
  );
}

export interface SectionHeadProps {
  /** Text for the live pill above the heading (§4.2). */
  eyebrow?: ReactNode;
  /** Pulse the eyebrow dot (only when the section shows fresh live data). */
  live?: boolean;
  title: ReactNode;
  lede?: ReactNode;
  /** A link or control shown beside (split) or under (center) the heading. */
  action?: ReactNode;
  align?: 'center' | 'split' | 'left';
  /** id for the h2, so the section can be `aria-labelledby` it. */
  id?: string;
  className?: string;
}

export function SectionHead({
  eyebrow,
  live = false,
  title,
  lede,
  action,
  align = 'center',
  id,
  className,
}: SectionHeadProps) {
  const center = align === 'center';
  return (
    <div
      className={cx(
        'mb-[clamp(36px,5vw,64px)] flex flex-col gap-6',
        center
          ? 'items-center text-center'
          : align === 'split' && 'md:flex-row md:items-end md:justify-between',
        className,
      )}
    >
      <div className={cx('max-w-[760px]', center && 'mx-auto flex flex-col items-center')}>
        {eyebrow && (
          <PillLive live={live} className="mb-5">
            {eyebrow}
          </PillLive>
        )}
        <h2
          id={id}
          data-reveal
          className="text-[clamp(32px,4.4vw,54px)] leading-[1.04] tracking-[-0.025em] text-site-ink"
        >
          <span className="wipe">{title}</span>
        </h2>
        {lede && (
          <p
            data-reveal
            style={{ '--i': 1 } as CSSProperties}
            className={cx(
              'mt-4 max-w-[54ch] text-[clamp(15px,1.3vw,16.5px)] leading-[1.6] text-site-ink-muted',
              center && 'mx-auto',
            )}
          >
            {lede}
          </p>
        )}
      </div>
      {action && (
        // min-w-0 + max-w-full: a wide control (e.g. a many-option Segmented) scrolls inside
        // the column instead of widening the page on phones.
        <div
          data-reveal
          style={{ '--i': 2 } as CSSProperties}
          className="max-w-full min-w-0 md:shrink-0"
        >
          {action}
        </div>
      )}
    </div>
  );
}

/** Kept for existing callers; same as SectionHead. */
export const SectionHeading = SectionHead;

export function Section({
  children,
  className,
  size = 'nav',
  tight = false,
  ...head
}: Partial<SectionHeadProps> & {
  children: ReactNode;
  className?: string;
  size?: keyof typeof MEASURE;
  /** Half the vertical rhythm, for sections that follow a hero closely. */
  tight?: boolean;
}) {
  const titleId = head.title && head.id ? head.id : undefined;
  return (
    <section
      aria-labelledby={titleId}
      className={cx(tight ? 'pt-[clamp(48px,6vw,72px)]' : 'pt-[clamp(84px,11vw,140px)]', className)}
    >
      <Container size={size}>
        {head.title && <SectionHead {...(head as SectionHeadProps)} />}
        {children}
      </Container>
    </section>
  );
}

/**
 * Inner-page header: inset sky frame (§3 hero frame), pill, serif h1, lede, actions.
 * It sits under the fixed nav, so it pulls itself up by the header height.
 */
export function PageHeader({
  eyebrow,
  live = false,
  title,
  lede,
  actions,
  children,
  className,
}: {
  eyebrow?: ReactNode;
  live?: boolean;
  title: ReactNode;
  lede?: ReactNode;
  actions?: ReactNode;
  /** Extra content under the actions (filters, a snapshot card). */
  children?: ReactNode;
  className?: string;
}) {
  return (
    <header
      className={cx(
        'relative isolate mx-[clamp(8px,1.4vw,20px)] -mt-[var(--site-header-space)] overflow-hidden rounded-t-[clamp(20px,2.6vw,34px)] bg-sky-wash pt-[calc(var(--site-header-space)+clamp(40px,6vw,80px))] pb-[clamp(48px,6vw,84px)]',
        className,
      )}
    >
      <div
        aria-hidden
        className="site-ellipse top-[18%] left-1/2 h-[120%] w-[min(1100px,130%)] -translate-x-1/2"
      />
      <div aria-hidden className="site-cloud top-[30%] -left-[8%] h-[260px] w-[520px]" />
      <div
        aria-hidden
        className="site-cloud top-[8%] -right-[10%] h-[220px] w-[460px]"
        style={{ animationDelay: '-14s' }}
      />
      <div
        aria-hidden
        className="absolute inset-x-0 bottom-0 h-[30%] bg-[linear-gradient(180deg,transparent,var(--site-bg)_85%)]"
      />
      <Container size="content" className="relative flex flex-col items-center text-center">
        {eyebrow && (
          <PillLive live={live} className="mb-6">
            {eyebrow}
          </PillLive>
        )}
        <h1
          data-reveal
          className="max-w-[16ch] text-[clamp(40px,6.2vw,80px)] leading-[1.03] text-site-ink [text-wrap:balance]"
        >
          {title}
        </h1>
        {lede && (
          <p
            data-reveal
            style={{ '--i': 1 } as CSSProperties}
            className="mt-6 max-w-[58ch] text-[clamp(15px,1.4vw,17px)] leading-[1.6] text-site-ink-muted"
          >
            {lede}
          </p>
        )}
        {actions && (
          <div
            data-reveal
            style={{ '--i': 2 } as CSSProperties}
            className="mt-8 flex flex-wrap items-center justify-center gap-3"
          >
            {actions}
          </div>
        )}
        {children}
      </Container>
    </header>
  );
}
