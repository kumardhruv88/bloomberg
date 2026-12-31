'use client';

import {
  useCallback,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
  type SelectHTMLAttributes,
} from 'react';
import { cx } from './cx';

/**
 * Controls (§4.5).
 *   Segmented  a radiogroup for 2–6 exclusive options (ranges, views). The ink thumb slides.
 *   Tabs       a tablist that switches panels; render the panel with <TabPanel>.
 *   Chip       a static label pill.
 *   FilterChip a toggle (aria-pressed) with an optional count, or a removable active filter.
 *   Select     a styled native <select>: accessible and mobile-friendly for long lists.
 * Arrow keys move between options in Segmented and Tabs (roving tabindex).
 */

export interface Option<T extends string> {
  key: T;
  label: ReactNode;
  disabled?: boolean;
  /** Tooltip / reason, e.g. why an option is disabled. */
  title?: string;
}

/** Index of the next enabled option in a direction, wrapping. Exported for tests. */
export function nextEnabled(
  options: readonly { disabled?: boolean }[],
  from: number,
  dir: 1 | -1,
): number {
  const n = options.length;
  for (let k = 1; k <= n; k++) {
    const i = (((from + dir * k) % n) + n) % n;
    if (!options[i]?.disabled) return i;
  }
  return from;
}

function rovingKey<T extends string>(
  e: KeyboardEvent,
  options: readonly Option<T>[],
  current: number,
  select: (i: number) => void,
) {
  let i = -1;
  if (e.key === 'ArrowRight' || e.key === 'ArrowDown') i = nextEnabled(options, current, 1);
  else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') i = nextEnabled(options, current, -1);
  else if (e.key === 'Home') i = nextEnabled(options, -1, 1);
  else if (e.key === 'End') i = nextEnabled(options, options.length, -1);
  if (i < 0) return;
  e.preventDefault();
  select(i);
}

/** Measures the active option so a single thumb can slide under it. */
function useThumb(active: number) {
  const track = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState<{ x: number; w: number; ready: boolean }>({
    x: 0,
    w: 0,
    ready: false,
  });
  const measure = useCallback(() => {
    const el = track.current?.querySelectorAll<HTMLElement>('[data-opt]')[active];
    if (!el) return;
    setBox((b) => {
      const x = el.offsetLeft;
      const w = el.offsetWidth;
      return b.x === x && b.w === w && b.ready ? b : { x, w, ready: true };
    });
  }, [active]);
  useLayoutEffect(() => {
    measure();
    const t = track.current;
    if (!t || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(measure);
    ro.observe(t);
    return () => ro.disconnect();
  }, [measure]);
  return { track, box };
}

export function Segmented<T extends string>({
  options,
  value,
  onChange,
  label,
  size = 'md',
  className,
}: {
  options: readonly Option<T>[];
  value: T;
  onChange: (v: T) => void;
  /** Accessible name for the group. */
  label: string;
  size?: 'sm' | 'md';
  className?: string;
}) {
  const idx = Math.max(
    0,
    options.findIndex((o) => o.key === value),
  );
  const { track, box } = useThumb(idx);
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const select = (i: number) => {
    const o = options[i];
    if (!o) return;
    onChange(o.key);
    refs.current[i]?.focus();
  };
  return (
    <div
      ref={track}
      role="radiogroup"
      aria-label={label}
      className={cx(
        'relative inline-flex max-w-full gap-1 overflow-x-auto rounded-[14px] bg-site-surface p-[5px] shadow-pill ring-1 ring-site-hairline [scrollbar-width:none]',
        className,
      )}
    >
      <span
        aria-hidden
        className={cx(
          'absolute top-[5px] bottom-[5px] left-0 rounded-[10px] bg-[linear-gradient(180deg,#2b2f2d,#0b0d0c)] shadow-btn',
          box.ready ? 'transition-[translate,width] duration-[420ms] ease-out-quint' : 'opacity-0',
        )}
        style={{ width: box.w, translate: `${box.x}px 0` }}
      />
      {options.map((o, i) => {
        const on = i === idx;
        return (
          <button
            key={o.key}
            ref={(el) => {
              refs.current[i] = el;
            }}
            data-opt
            type="button"
            role="radio"
            aria-checked={on}
            tabIndex={on ? 0 : -1}
            disabled={o.disabled}
            title={o.title}
            onClick={() => onChange(o.key)}
            onKeyDown={(e) => rovingKey(e, options, idx, select)}
            className={cx(
              'relative z-[1] shrink-0 rounded-[10px] font-medium whitespace-nowrap transition-colors duration-200 disabled:cursor-not-allowed disabled:opacity-40',
              size === 'sm' ? 'min-h-[34px] px-3 text-[13px]' : 'min-h-[38px] px-4 text-[14px]',
              on ? 'text-white' : 'text-site-ink-muted hover:text-site-ink',
              // before the thumb is measured, paint the active option itself
              on && !box.ready && 'bg-site-ink',
            )}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

// ── tabs ──────────────────────────────────────────────────────────────────────

export function Tabs<T extends string>({
  options,
  value,
  onChange,
  label,
  idBase,
  className,
}: {
  options: readonly Option<T>[];
  value: T;
  onChange: (v: T) => void;
  label: string;
  /** Prefix for tab/panel ids; pass the same to <TabPanel>. */
  idBase: string;
  className?: string;
}) {
  const idx = Math.max(
    0,
    options.findIndex((o) => o.key === value),
  );
  const { track, box } = useThumb(idx);
  // On a narrow screen the row scrolls: keep the chosen tab in sight.
  useLayoutEffect(() => {
    const row = track.current;
    const el = row?.querySelectorAll<HTMLElement>('[data-opt]')[idx];
    if (!row || !el) return;
    if (
      el.offsetLeft < row.scrollLeft ||
      el.offsetLeft + el.offsetWidth > row.scrollLeft + row.clientWidth
    )
      row.scrollTo({ left: el.offsetLeft - 24 });
  }, [idx, track]);
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const select = (i: number) => {
    const o = options[i];
    if (!o) return;
    onChange(o.key);
    refs.current[i]?.focus();
  };
  return (
    <div
      ref={track}
      role="tablist"
      aria-label={label}
      className={cx(
        'relative flex max-w-full gap-6 overflow-x-auto border-b border-site-hairline [scrollbar-width:none]',
        className,
      )}
    >
      {options.map((o, i) => {
        const on = i === idx;
        return (
          <button
            key={o.key}
            ref={(el) => {
              refs.current[i] = el;
            }}
            data-opt
            type="button"
            role="tab"
            id={`${idBase}-tab-${o.key}`}
            aria-selected={on}
            aria-controls={`${idBase}-panel-${o.key}`}
            tabIndex={on ? 0 : -1}
            disabled={o.disabled}
            title={o.title}
            onClick={() => onChange(o.key)}
            onKeyDown={(e) => rovingKey(e, options, idx, select)}
            className={cx(
              'min-h-[44px] shrink-0 pb-1 text-[15px] whitespace-nowrap transition-colors duration-200 disabled:cursor-not-allowed disabled:opacity-40',
              on ? 'font-medium text-site-ink' : 'text-site-ink-muted hover:text-site-ink',
            )}
          >
            {o.label}
          </button>
        );
      })}
      <span
        aria-hidden
        className={cx(
          'bg-go-line absolute bottom-[-1px] left-0 h-[2px] rounded-full',
          box.ready ? 'transition-[translate,width] duration-[420ms] ease-out-quint' : 'opacity-0',
        )}
        style={{ width: box.w, translate: `${box.x}px 0` }}
      />
    </div>
  );
}

export function TabPanel({
  idBase,
  tab,
  children,
  className,
}: {
  idBase: string;
  tab: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      role="tabpanel"
      id={`${idBase}-panel-${tab}`}
      aria-labelledby={`${idBase}-tab-${tab}`}
      tabIndex={0}
      className={cx(
        'animate-[site-rise_420ms_var(--ease-out-expo)_both] focus-visible:outline-none',
        className,
      )}
    >
      {children}
    </div>
  );
}

// ── chips ─────────────────────────────────────────────────────────────────────

export function Chip({
  children,
  icon,
  className,
}: {
  children: ReactNode;
  icon?: ReactNode;
  className?: string;
}) {
  return (
    <span
      className={cx(
        'inline-flex min-h-[32px] items-center gap-2 rounded-full bg-white/95 px-3.5 text-[13px] text-site-ink shadow-pill ring-1 ring-site-hairline/60',
        className,
      )}
    >
      {icon}
      {children}
    </span>
  );
}

export function FilterChip({
  children,
  selected = false,
  onClick,
  onRemove,
  count,
  icon,
  disabled,
  className,
}: {
  children: ReactNode;
  selected?: boolean;
  /** Toggle handler. Omit and pass `onRemove` for an "active filter" chip. */
  onClick?: () => void;
  onRemove?: () => void;
  count?: number;
  icon?: ReactNode;
  disabled?: boolean;
  className?: string;
}) {
  const base = cx(
    'inline-flex min-h-[36px] shrink-0 items-center gap-2 rounded-full px-3.5 text-[13.5px] whitespace-nowrap transition-[background-color,color,box-shadow] duration-200 ease-out disabled:cursor-not-allowed disabled:opacity-45',
    selected
      ? 'bg-site-ink text-white shadow-btn'
      : 'bg-site-surface text-site-ink-muted ring-1 ring-site-hairline hover:text-site-ink hover:ring-site-hairline-strong',
    className,
  );
  const badge = count != null && (
    <span className={cx('tabular text-[12px]', selected ? 'text-white/60' : 'text-site-ink-faint')}>
      {count.toLocaleString('en-US')}
    </span>
  );
  if (onRemove && !onClick)
    return (
      <span className={cx(base, 'pr-1')}>
        {icon}
        {children}
        {badge}
        <button
          type="button"
          onClick={onRemove}
          aria-label={`Remove filter: ${typeof children === 'string' ? children : 'filter'}`}
          className={cx(
            'flex h-7 w-7 items-center justify-center rounded-full transition-colors',
            selected ? 'hover:bg-white/15' : 'hover:bg-site-cloud',
          )}
        >
          <svg viewBox="0 0 12 12" className="h-2.5 w-2.5" aria-hidden>
            <path
              d="M2 2l8 8M10 2l-8 8"
              stroke="currentColor"
              strokeWidth="1.6"
              strokeLinecap="round"
            />
          </svg>
        </button>
      </span>
    );
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onClick}
      disabled={disabled}
      className={base}
    >
      {icon}
      {children}
      {badge}
    </button>
  );
}

// ── select ────────────────────────────────────────────────────────────────────

export function Select({
  label,
  hideLabel = false,
  options,
  className,
  id,
  ...rest
}: {
  label: string;
  hideLabel?: boolean;
  options:
    | readonly { value: string; label: string; disabled?: boolean }[]
    | readonly { group: string; options: readonly { value: string; label: string }[] }[];
} & Omit<SelectHTMLAttributes<HTMLSelectElement>, 'children'>) {
  const auto = useId();
  const sid = id ?? auto;
  return (
    <label htmlFor={sid} className={cx('inline-flex flex-col gap-1.5', className)}>
      <span className={cx('text-[12.5px] font-medium text-site-ink-muted', hideLabel && 'sr-only')}>
        {label}
      </span>
      <span className="relative">
        <select
          id={sid}
          className="min-h-[44px] w-full cursor-pointer appearance-none rounded-[12px] bg-site-surface py-2 pr-10 pl-3.5 text-[14px] text-site-ink shadow-[0_1px_2px_rgba(14,17,16,0.04)] ring-1 ring-site-hairline transition-shadow outline-none hover:ring-site-hairline-strong focus-visible:ring-2 focus-visible:ring-site-tide"
          {...rest}
        >
          {options.map((o) =>
            'group' in o ? (
              <optgroup key={o.group} label={o.group}>
                {o.options.map((x) => (
                  <option key={x.value} value={x.value}>
                    {x.label}
                  </option>
                ))}
              </optgroup>
            ) : (
              <option key={o.value} value={o.value} disabled={o.disabled}>
                {o.label}
              </option>
            ),
          )}
        </select>
        <svg
          viewBox="0 0 12 12"
          aria-hidden
          className="pointer-events-none absolute top-1/2 right-3.5 h-3 w-3 -translate-y-1/2 text-site-ink-faint"
        >
          <path
            d="M3 4.5l3 3 3-3"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </span>
    </label>
  );
}
