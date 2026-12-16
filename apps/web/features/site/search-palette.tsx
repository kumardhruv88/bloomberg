'use client';

/* eslint-disable @next/next/no-img-element */
import { useQuery } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { api, type ApiSecurity } from '@/lib/api/client';
import { useCountriesAll, useCrypto } from './hooks';
import { ROUTES, type SiteRoute } from './routes';
import { matchScore } from './search';
import { cx, Flag } from './ui';

/**
 * Search palette (Ctrl/Cmd+K, or the nav's Search button, or `useSearchPalette().open(q)`).
 * Groups: Pages (local, always works), Countries, Securities (opens the terminal), Crypto.
 * When the data service is unreachable the page group still answers, and the palette says
 * plainly which groups are offline instead of spinning.
 */

interface PaletteCtx {
  open: (initial?: string) => void;
}
const Ctx = createContext<PaletteCtx>({ open: () => {} });
export const useSearchPalette = () => useContext(Ctx);

export function SearchPaletteProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<{ open: boolean; initial: string }>({
    open: false,
    initial: '',
  });
  const returnFocus = useRef<HTMLElement | null>(null);
  const open = useCallback((initial = '') => {
    returnFocus.current = document.activeElement as HTMLElement | null;
    setState({ open: true, initial });
  }, []);
  const close = useCallback(() => {
    setState({ open: false, initial: '' });
    requestAnimationFrame(() => returnFocus.current?.focus?.());
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && !e.altKey && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setState((s) => {
          if (!s.open) returnFocus.current = document.activeElement as HTMLElement | null;
          return { open: !s.open, initial: '' };
        });
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const value = useMemo(() => ({ open }), [open]);
  return (
    <Ctx.Provider value={value}>
      {children}
      {state.open && <Palette initial={state.initial} onClose={close} />}
    </Ctx.Provider>
  );
}

// ── matching (pure) ───────────────────────────────────────────────────────────

type Group = 'Pages' | 'Countries' | 'Securities' | 'Crypto';

interface Result {
  id: string;
  group: Group;
  title: string;
  subtitle: string;
  href: string;
  icon: ReactNode;
  badge?: string;
}

const PAGES: SiteRoute[] = Object.values(ROUTES).filter((r) => r.href !== '/');
const POPULAR = ['IND', 'USA', 'CHN', 'DEU', 'JPN', 'GBR'];
/** Shown before typing: needs no network, so the palette is useful offline. */
const GO_TO: SiteRoute[] = [
  ROUTES.countries,
  ROUTES.news,
  ROUTES.housing,
  ROUTES.rates,
  ROUTES.markets,
];

function useDebounced<T>(value: T, ms: number): T {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

const terminalHref = (s: ApiSecurity) => {
  const fn = s.asset_class === 'equity' ? 'DES' : 'GP';
  return `/terminal?cmd=${encodeURIComponent(`${s.display} ${fn}`)}`;
};

function PageIcon() {
  return (
    <span className="flex h-[22px] w-[22px] items-center justify-center rounded-[6px] bg-site-sage-soft text-site-sage-ink">
      <svg viewBox="0 0 16 16" className="h-3 w-3" aria-hidden>
        <path
          d="M4 2.5h5l3 3v8H4z M9 2.5v3h3"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.3"
          strokeLinejoin="round"
        />
      </svg>
    </span>
  );
}

// ── the palette ───────────────────────────────────────────────────────────────

function Palette({ initial, onClose }: { initial: string; onClose: () => void }) {
  const router = useRouter();
  const [q, setQ] = useState(initial);
  const [active, setActive] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const needle = q.trim().toLowerCase();
  const debounced = useDebounced(needle, 180);

  const countries = useCountriesAll();
  const crypto = useCrypto();
  const securities = useQuery({
    queryKey: ['site', 'search', debounced],
    queryFn: ({ signal }) => api.search(debounced, 6, signal),
    enabled: debounced.length >= 1,
    staleTime: 60_000,
    retry: 0,
  });

  useEffect(() => {
    inputRef.current?.focus();
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
  }, []);

  const results: Result[] = useMemo(() => {
    const out: Result[] = [];

    // Pages: local, so search works with the API down.
    const pages = needle
      ? PAGES.map((r) => ({ r, s: matchScore(needle, r.label, r.title, ...(r.keywords ?? [])) }))
          .filter((x) => x.s > 0)
          .sort((a, b) => b.s - a.s)
          .slice(0, 4)
          .map((x) => x.r)
      : GO_TO;
    for (const r of pages)
      out.push({
        id: `p-${r.href}`,
        group: 'Pages',
        title: r.title === r.label ? r.label : `${r.label}: ${r.title}`,
        subtitle: r.summary,
        href: r.href,
        icon: <PageIcon />,
        badge: r.live ? undefined : 'Soon',
      });

    const all = countries.data?.data ?? [];
    const cs = needle
      ? all
          .map((c) => ({ c, s: matchScore(needle, c.name, c.iso3, c.iso2, c.capital) }))
          .filter((x) => x.s > 0)
          .sort((a, b) => b.s - a.s || a.c.name.localeCompare(b.c.name))
          .slice(0, 6)
          .map((x) => x.c)
      : POPULAR.map((code) => all.find((c) => c.iso3 === code)).filter(
          (c): c is NonNullable<typeof c> => !!c,
        );
    for (const c of cs)
      out.push({
        id: `c-${c.iso3}`,
        group: 'Countries',
        title: c.name,
        subtitle: [c.capital, c.region].filter(Boolean).join(' · '),
        href: `/countries/${c.iso3}`,
        icon: <Flag iso2={c.iso2} name={c.name} size={22} />,
      });

    if (needle && debounced === needle)
      for (const s of securities.data?.data ?? [])
        out.push({
          id: `s-${s.security_id}`,
          group: 'Securities',
          title: s.name,
          subtitle: `${s.display} · ${s.asset_class}${s.exchange ? ` · ${s.exchange}` : ''}`,
          href: terminalHref(s),
          icon: (
            <span className="flex h-[22px] w-[22px] items-center justify-center rounded-[6px] bg-site-ink font-mono text-[8.5px] font-semibold text-white">
              {s.ticker.slice(0, 3)}
            </span>
          ),
        });

    const coins = crypto.data?.data.coins ?? [];
    const cc = needle ? coins.filter((c) => matchScore(needle, c.symbol, c.name) > 0) : coins;
    for (const c of cc.slice(0, needle ? 4 : 3))
      out.push({
        id: `k-${c.id}`,
        group: 'Crypto',
        title: c.name ?? c.symbol,
        subtitle: `${c.symbol}${c.rank ? ` · rank ${c.rank}` : ''}`,
        href: '/markets#crypto',
        icon: c.image ? (
          <img
            src={c.image}
            alt=""
            width={22}
            height={22}
            className="h-[22px] w-[22px] rounded-full"
          />
        ) : (
          <span className="h-[22px] w-[22px] rounded-full bg-site-gold-soft" />
        ),
      });
    return out;
  }, [countries.data, crypto.data, securities.data, needle, debounced]);

  useEffect(() => setActive(0), [needle]);
  useEffect(() => {
    listRef.current
      ?.querySelector<HTMLElement>(`[data-idx="${active}"]`)
      ?.scrollIntoView({ block: 'nearest' });
  }, [active]);

  const go = (r: Result | undefined) => {
    if (!r) return;
    onClose();
    router.push(r.href);
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      onClose();
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActive((a) => (results.length ? (a + 1) % results.length : 0));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActive((a) => (results.length ? (a - 1 + results.length) % results.length : 0));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      go(results[active]);
    } else if (e.key === 'Tab') {
      // Keep focus in the dialog: the input is the only tab stop.
      e.preventDefault();
      inputRef.current?.focus();
    }
  };

  // Which data groups are offline (shown once, quietly, under the results).
  const offline: string[] = [];
  if (countries.isError) offline.push('countries');
  if (needle && securities.isError) offline.push('companies');
  if (crypto.isError) offline.push('coins');
  const loadingCountries = countries.isPending && !countries.isError;
  const searching = needle.length > 0 && (securities.isFetching || debounced !== needle);

  let lastGroup: Group | null = null;

  return (
    <div
      className="fixed inset-0 z-[100] flex items-start justify-center bg-site-sage-ink/30 px-3 pt-[min(12vh,96px)] backdrop-blur-[2px] animate-[site-fade_200ms_ease-out] sm:px-4"
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label="Search KUBER"
        className="flex max-h-[min(640px,calc(100dvh-24px))] w-full max-w-[640px] flex-col overflow-hidden rounded-[22px] bg-site-surface shadow-[0_40px_80px_-30px_rgba(14,40,26,0.45)] ring-1 ring-site-hairline animate-[site-rise_420ms_var(--ease-out-expo)]"
        onKeyDown={onKeyDown}
      >
        <div className="flex items-center gap-3 border-b border-site-hairline px-5">
          <SearchIcon className="h-[18px] w-[18px] shrink-0 text-site-ink-faint" />
          <input
            ref={inputRef}
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search a country, page, company or coin"
            aria-label="Search"
            role="combobox"
            aria-expanded={results.length > 0}
            aria-controls="site-search-results"
            aria-autocomplete="list"
            aria-activedescendant={results[active] ? `opt-${results[active].id}` : undefined}
            autoComplete="off"
            spellCheck={false}
            className="h-16 min-w-0 flex-1 bg-transparent text-[17px] text-site-ink outline-none placeholder:text-site-ink-faint"
          />
          {searching && (
            <span
              aria-hidden
              className="h-3.5 w-3.5 shrink-0 animate-spin rounded-full border-2 border-site-hairline border-t-site-leaf"
            />
          )}
          <button
            type="button"
            onClick={onClose}
            className="shrink-0 rounded-[6px] border border-site-hairline bg-site-tint px-1.5 py-0.5 font-mono text-[10.5px] text-site-ink-faint hover:text-site-ink"
          >
            Esc
          </button>
        </div>

        <ul
          id="site-search-results"
          ref={listRef}
          role="listbox"
          aria-label="Results"
          className="min-h-0 flex-1 overflow-y-auto px-2 py-2"
        >
          {results.length === 0 && (
            <li
              role="presentation"
              className="px-4 py-10 text-center text-[14px] leading-relaxed text-site-ink-faint"
            >
              {loadingCountries && !needle
                ? 'Loading countries…'
                : needle
                  ? `Nothing matches “${q.trim()}”. Try a country name, an ISO code such as IND, or a ticker.`
                  : 'Type to search countries, pages, companies and coins.'}
            </li>
          )}
          {results.map((r, i) => {
            const header = r.group !== lastGroup ? r.group : null;
            lastGroup = r.group;
            return (
              <li key={r.id} role="presentation">
                {header && (
                  <p
                    role="presentation"
                    className="px-3 pt-3 pb-1.5 text-[12px] font-medium text-site-ink-faint"
                  >
                    {!needle && header === 'Countries'
                      ? 'Popular countries'
                      : !needle && header === 'Pages'
                        ? 'Go to'
                        : header}
                  </p>
                )}
                <div
                  id={`opt-${r.id}`}
                  data-idx={i}
                  role="option"
                  aria-selected={i === active}
                  onMouseMove={() => i !== active && setActive(i)}
                  onClick={() => go(r)}
                  className={cx(
                    'flex cursor-pointer items-center gap-3 rounded-[14px] px-3 py-2.5 transition-colors duration-100',
                    i === active ? 'bg-site-leaf-soft' : 'hover:bg-site-tint',
                  )}
                >
                  {r.icon}
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-2 text-[14px] font-medium text-site-ink">
                      <span className="truncate">{r.title}</span>
                      {r.badge && (
                        <span className="shrink-0 rounded-full bg-site-cloud px-1.5 text-[10.5px] font-normal text-site-ink-faint">
                          {r.badge}
                        </span>
                      )}
                    </span>
                    <span className="block truncate text-[12px] text-site-ink-faint">
                      {r.subtitle}
                    </span>
                  </span>
                  {i === active && (
                    <span aria-hidden className="shrink-0 text-[12px] text-site-leaf-deep">
                      Open ↵
                    </span>
                  )}
                </div>
              </li>
            );
          })}
        </ul>

        {offline.length > 0 && (
          <p
            role="status"
            className="flex items-center gap-2 border-t border-site-hairline px-5 py-2.5 text-[12.5px] text-site-ink-muted"
          >
            <span aria-hidden className="h-1.5 w-1.5 shrink-0 rounded-full bg-site-gold" />
            The data service isn’t reachable, so {offline.join(' and ')} can’t be searched right
            now. Pages still work.
          </p>
        )}
        <div className="flex items-center justify-between gap-4 border-t border-site-hairline bg-site-tint px-5 py-2.5 text-[11.5px] text-site-ink-faint">
          <span className="truncate">
            Countries open their profile; companies open in the terminal
          </span>
          <span className="hidden shrink-0 sm:inline">↑ ↓ to move · ↵ to open</span>
        </div>
      </div>
    </div>
  );
}

export function SearchIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 20 20" fill="none" aria-hidden className={className}>
      <circle cx="9" cy="9" r="6" stroke="currentColor" strokeWidth="1.7" />
      <path d="m13.5 13.5 3.5 3.5" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
    </svg>
  );
}
