'use client';

/* eslint-disable @next/next/no-img-element */
import { useState, type ReactNode } from 'react';
import { asOfDate, flagUrl } from '../format';
import { cx } from './cx';

/**
 * Provenance and identity.
 *   SourceNote  "Source: World Bank · as of 15 Dec 2026". Every data block carries one (§3.3).
 *   Flag        a flagcdn flag with alt text, 2x srcset and a lettered fallback if it fails.
 */

export function SourceNote({
  source,
  href,
  asOf,
  note,
  advice = false,
  className,
}: {
  source: ReactNode;
  /** Link to the source's own page. */
  href?: string;
  asOf?: string | null;
  note?: ReactNode;
  /** Append "Not investment advice." */
  advice?: boolean;
  className?: string;
}) {
  const date = asOfDate(asOf);
  return (
    <p className={cx('mt-4 text-[12px] leading-relaxed text-site-ink-faint', className)}>
      <span>Source: </span>
      {href ? (
        <a href={href} target="_blank" rel="noreferrer" className="link-slide text-site-ink-muted">
          {source}
        </a>
      ) : (
        <span className="text-site-ink-muted">{source}</span>
      )}
      {date && (
        <>
          <span aria-hidden> · </span>
          <span>as of {date}</span>
        </>
      )}
      {note && <>. {note}</>}
      {advice && <>. Not investment advice.</>}
    </p>
  );
}

export function Flag({
  iso2,
  name,
  size = 20,
  rounded = 'sm',
  className,
}: {
  iso2: string | null | undefined;
  /** Country name, used for the alt text. */
  name: string;
  /** Width in px; height follows a 10:7 ratio. */
  size?: number;
  rounded?: 'sm' | 'full';
  className?: string;
}) {
  const [failed, setFailed] = useState(false);
  const h = rounded === 'full' ? size : Math.round(size * 0.7);
  const shape = rounded === 'full' ? 'rounded-full' : 'rounded-[4px]';
  const code = (iso2 ?? '').trim();
  if (!/^[a-zA-Z]{2}$/.test(code) || failed)
    return (
      <span
        role="img"
        aria-label={`Flag of ${name}`}
        className={cx(
          'inline-flex shrink-0 items-center justify-center bg-site-sage-soft font-mono font-semibold text-site-sage-ink ring-1 ring-black/[0.06]',
          shape,
          className,
        )}
        style={{ width: size, height: h, fontSize: Math.max(8, Math.round(h * 0.5)) }}
      >
        {(code || name.slice(0, 2)).toUpperCase()}
      </span>
    );
  const w1 = size <= 20 ? 40 : size <= 40 ? 80 : size <= 80 ? 160 : 320;
  const w2 = Math.min(320, w1 * 2) as 80 | 160 | 320;
  return (
    <img
      src={flagUrl(code, w1 as 40 | 80 | 160 | 320)}
      srcSet={`${flagUrl(code, w1 as 40 | 80 | 160 | 320)} 1x, ${flagUrl(code, w2)} 2x`}
      alt={`Flag of ${name}`}
      width={size}
      height={h}
      loading="lazy"
      decoding="async"
      onError={() => setFailed(true)}
      // An image that failed before hydration never fires onError; catch it on mount.
      ref={(img) => {
        if (img && img.complete && img.naturalWidth === 0) setFailed(true);
      }}
      className={cx(
        'inline-block shrink-0 object-cover ring-1 ring-black/[0.08]',
        shape,
        className,
      )}
      style={{ width: size, height: h }}
    />
  );
}
