'use client';

import {
  cloneElement,
  isValidElement,
  useEffect,
  useId,
  useRef,
  useState,
  type ReactElement,
  type ReactNode,
} from 'react';
import { cx } from './cx';

/**
 * Tooltip: shows on hover (after a short delay) and on keyboard focus, hides on Escape, and links
 * itself to the trigger with aria-describedby. The trigger must be focusable (a button or link).
 * Use for supplementary text only: anything essential belongs on the page.
 *
 * InfoTip is the common case: a small "i" button that explains a metric.
 */
export function Tooltip({
  content,
  children,
  side = 'top',
  className,
}: {
  content: ReactNode;
  children: ReactElement<{ 'aria-describedby'?: string }>;
  side?: 'top' | 'bottom';
  className?: string;
}) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const show = (delay: number) => {
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setOpen(true), delay);
  };
  const hide = () => {
    clearTimeout(timer.current);
    setOpen(false);
  };

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && hide();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);
  useEffect(() => () => clearTimeout(timer.current), []);

  const trigger = isValidElement(children)
    ? cloneElement(children, { 'aria-describedby': open ? id : undefined })
    : children;

  return (
    <span
      className={cx('relative inline-flex', className)}
      onPointerEnter={(e) => e.pointerType === 'mouse' && show(140)}
      onPointerLeave={hide}
      onFocus={() => show(0)}
      onBlur={hide}
    >
      {trigger}
      <span
        role="tooltip"
        id={id}
        hidden={!open}
        className={cx(
          'pointer-events-none absolute left-1/2 z-[60] w-max max-w-[260px] -translate-x-1/2 rounded-[10px] bg-site-ink px-3 py-2 text-left text-[12.5px] leading-snug font-normal text-white shadow-soft-lg',
          'animate-[site-rise_200ms_var(--ease-out-quint)_both]',
          side === 'top' ? 'bottom-[calc(100%+8px)]' : 'top-[calc(100%+8px)]',
        )}
      >
        {content}
      </span>
    </span>
  );
}

export function InfoTip({ label, children }: { label: string; children: ReactNode }) {
  return (
    <Tooltip content={children}>
      <button
        type="button"
        aria-label={`About ${label}`}
        className="inline-flex h-5 w-5 items-center justify-center rounded-full text-site-ink-faint transition-colors hover:bg-site-cloud hover:text-site-ink"
      >
        <svg viewBox="0 0 16 16" className="h-3.5 w-3.5" aria-hidden>
          <circle cx="8" cy="8" r="6.3" fill="none" stroke="currentColor" strokeWidth="1.3" />
          <path
            d="M8 7.2v3.6M8 5.2v.01"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
          />
        </svg>
      </button>
    </Tooltip>
  );
}
