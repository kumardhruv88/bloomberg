'use client';

import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { flagUrl, POPULAR_COUNTRIES, type CountryOption } from './data';

interface Props {
  value?: string;
  options: CountryOption[];
  onChange: (iso2: string | undefined) => void;
}

type Row =
  { kind: 'all' } | { kind: 'country'; c: CountryOption } | { kind: 'heading'; label: string };

function Flag({ iso2 }: { iso2: string }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={flagUrl(iso2, 40)}
      alt=""
      width={20}
      height={15}
      loading="lazy"
      className="h-[15px] w-5 shrink-0 rounded-[3px] object-cover ring-1 ring-black/5"
    />
  );
}

function GlobeIcon() {
  return (
    <svg viewBox="0 0 20 20" className="h-4 w-5 shrink-0 text-site-ink-faint" aria-hidden>
      <circle cx="10" cy="10" r="7.25" fill="none" stroke="currentColor" strokeWidth="1.3" />
      <path
        d="M2.75 10h14.5M10 2.75c2.2 2.3 2.2 12.2 0 14.5M10 2.75c-2.2 2.3-2.2 12.2 0 14.5"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.3"
      />
    </svg>
  );
}

/** Searchable country combobox with flags; popular countries pinned first. */
export function CountryPicker({ value, options, onChange }: Props) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const root = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const id = useId();

  const selected = options.find((c) => c.iso2 === value);

  const rows: Row[] = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (q) {
      const hits = options.filter(
        (c) =>
          c.name.toLowerCase().includes(q) ||
          c.iso2 === q ||
          (c.region ?? '').toLowerCase().includes(q),
      );
      hits.sort((a, b) => {
        const as = a.name.toLowerCase().startsWith(q) ? 0 : 1;
        const bs = b.name.toLowerCase().startsWith(q) ? 0 : 1;
        return as - bs;
      });
      return hits.map((c) => ({ kind: 'country', c }));
    }
    const pinned = new Set(POPULAR_COUNTRIES.map((c) => c.iso2));
    return [
      { kind: 'all' },
      { kind: 'heading', label: 'Popular' },
      ...options.filter((c) => pinned.has(c.iso2)).map((c) => ({ kind: 'country' as const, c })),
      { kind: 'heading', label: 'All countries' },
      ...options.filter((c) => !pinned.has(c.iso2)).map((c) => ({ kind: 'country' as const, c })),
    ];
  }, [options, query]);

  const selectable = useMemo(
    () => rows.map((r, i) => (r.kind === 'heading' ? -1 : i)).filter((i) => i >= 0),
    [rows],
  );

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', onDown);
    return () => document.removeEventListener('pointerdown', onDown);
  }, [open]);

  useEffect(() => {
    if (open) {
      setQuery('');
      requestAnimationFrame(() => input.current?.focus());
    }
  }, [open]);

  useEffect(() => setActive(0), [query]);

  useEffect(() => {
    const idx = selectable[active];
    if (idx === undefined) return;
    list.current
      ?.querySelector<HTMLElement>(`[data-row="${idx}"]`)
      ?.scrollIntoView({ block: 'nearest' });
  }, [active, selectable]);

  const choose = (row: Row | undefined) => {
    if (!row || row.kind === 'heading') return;
    onChange(row.kind === 'all' ? undefined : row.c.iso2);
    setOpen(false);
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActive((a) => Math.min(a + 1, selectable.length - 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActive((a) => Math.max(a - 1, 0));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      choose(rows[selectable[active] ?? -1]);
    } else if (e.key === 'Escape') {
      setOpen(false);
    }
  };

  const listId = `${id}-list`;
  const activeIdx = selectable[active];

  return (
    <div ref={root} className="relative">
      <button
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className="flex h-10 w-full items-center gap-2.5 rounded-full bg-site-surface pr-3.5 pl-3.5 text-left text-[0.9rem] text-site-ink shadow-soft-sm ring-1 ring-site-hairline transition-shadow duration-300 hover:ring-site-hairline-strong aria-expanded:ring-2 aria-expanded:ring-site-leaf-line lg:w-56"
      >
        {selected ? <Flag iso2={selected.iso2} /> : <GlobeIcon />}
        <span className="flex-1 truncate">
          <span className="sr-only">Country: </span>
          {selected?.name ?? (value ? value.toUpperCase() : 'All countries')}
        </span>
        <svg viewBox="0 0 12 12" className="h-3 w-3 text-site-ink-faint" aria-hidden>
          <path d="M2.5 4.5 6 8l3.5-3.5" fill="none" stroke="currentColor" strokeWidth="1.5" />
        </svg>
      </button>

      {open && (
        <div className="animate-rise absolute top-full left-0 z-40 mt-2 w-full min-w-[17rem] overflow-hidden rounded-panel bg-site-surface shadow-soft-lg ring-1 ring-site-hairline [animation-duration:0.35s] sm:w-80">
          <div className="border-b border-site-hairline p-2">
            <input
              ref={input}
              role="combobox"
              aria-expanded
              aria-controls={listId}
              aria-autocomplete="list"
              aria-activedescendant={activeIdx !== undefined ? `${id}-opt-${activeIdx}` : undefined}
              aria-label="Search countries"
              placeholder="Search countries…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={onKeyDown}
              className="h-10 w-full rounded-xl bg-site-tint px-3 text-[0.9rem] text-site-ink outline-none placeholder:text-site-ink-faint focus:ring-2 focus:ring-site-leaf-line"
            />
          </div>
          <ul
            ref={list}
            id={listId}
            role="listbox"
            aria-label="Countries"
            className="max-h-[min(22rem,60vh)] overflow-y-auto overscroll-contain py-1.5"
          >
            {rows.length === 0 && (
              <li className="px-3 py-6 text-center text-sm text-site-ink-faint">
                No country matches “{query}”
              </li>
            )}
            {rows.map((row, i) => {
              if (row.kind === 'heading') {
                return (
                  <li
                    key={`h-${row.label}`}
                    role="presentation"
                    className="px-4 pt-3 pb-1.5 text-[0.75rem] font-medium text-site-ink-faint"
                  >
                    {row.label}
                  </li>
                );
              }
              const isActive = i === activeIdx;
              const iso2 = row.kind === 'country' ? row.c.iso2 : undefined;
              const isSelected = iso2 === value;
              return (
                <li
                  key={iso2 ?? 'all'}
                  id={`${id}-opt-${i}`}
                  data-row={i}
                  role="option"
                  aria-selected={isSelected}
                  onPointerEnter={() => setActive(selectable.indexOf(i))}
                  onClick={() => choose(row)}
                  className={`mx-1.5 flex cursor-pointer items-center gap-3 rounded-xl px-2.5 py-2 text-[0.9rem] transition-colors duration-150 ${
                    isActive ? 'bg-site-leaf-soft text-site-ink' : 'text-site-ink-muted'
                  }`}
                >
                  {row.kind === 'all' ? <GlobeIcon /> : <Flag iso2={row.c.iso2} />}
                  <span className="flex-1 truncate">
                    {row.kind === 'all' ? 'All countries' : row.c.name}
                  </span>
                  {isSelected && (
                    <svg viewBox="0 0 12 12" className="h-3 w-3 text-site-leaf" aria-hidden>
                      <path
                        d="M2 6.5 5 9l5-6"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="1.6"
                      />
                    </svg>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
}
