'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useId, useRef, useState, type CSSProperties } from 'react';
import { onWaking } from '@/lib/api/wake';
import { scriptFonts } from './fonts';
import { useReveal, useSiteFx, useTiltAll } from './motion';
import {
  DATA_SOURCES,
  GITHUB_URL,
  NAV,
  ROUTES,
  isActive,
  type RouteKey,
  type SiteRoute,
} from './routes';
import { SearchIcon, SearchPaletteProvider, useSearchPalette } from './search-palette';
import { ButtonLink, cx } from './ui';

export { DATA_SOURCES, GITHUB_URL } from './routes';

/**
 * Site chrome (docs/20 §4.1): the floating glass nav pill, the mobile sheet, the footer, and the
 * page shell that mounts the motion hooks and the search palette.
 *
 * Header geometry, exposed as CSS variables on `.site`:
 *   --site-header-space  fixed space the page reserves under the nav (top inset + pill): 80px.
 *   --site-header-h      where the nav currently ends: 80px at rest, 70px once lifted. Sticky
 *                        bars (e.g. the news filters) use it as their `top`.
 */
const PILL_H = 60;
const INSET_REST = 20;
const INSET_LIFTED = 10;
export const SITE_HEADER_SPACE = PILL_H + INSET_REST;

/** Pull a full-bleed hero up under the floating header. */
export const HEADER_PULL = '-mt-[var(--site-header-space)]';

const route = (k: RouteKey): SiteRoute => ROUTES[k];

// ── wordmark ──────────────────────────────────────────────────────────────────

export function Wordmark({ dark = false, size = 22 }: { dark?: boolean; size?: number }) {
  return (
    <span className="inline-flex items-center gap-2">
      <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden className="shrink-0">
        <circle cx="12" cy="12" r="11" fill={dark ? '#ffffff' : 'var(--site-ink)'} />
        <ellipse
          cx="12"
          cy="12"
          rx="10.5"
          ry="4.2"
          fill="none"
          stroke="var(--site-go-light)"
          strokeWidth="1.6"
          transform="rotate(-24 12 12)"
        />
        <circle cx="12" cy="12" r="3.1" fill="var(--site-go-light)" />
      </svg>
      <span
        className={cx(
          'font-serif font-medium tracking-[-0.04em]',
          dark ? 'text-white' : 'text-site-ink',
        )}
        style={{ fontSize: size + 2, fontVariationSettings: "'SOFT' 30, 'WONK' 1, 'opsz' 48" }}
      >
        KUBER
      </span>
    </span>
  );
}

// ── dropdown menu (desktop) ───────────────────────────────────────────────────

function Chevron({ open }: { open: boolean }) {
  return (
    <svg
      viewBox="0 0 12 12"
      aria-hidden
      className={cx(
        'h-2.5 w-2.5 transition-transform duration-300 ease-out-quint',
        open && 'rotate-180',
      )}
    >
      <path
        d="M3 4.5l3 3 3-3"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function NavMenu({
  label,
  keys,
  pathname,
}: {
  label: string;
  keys: readonly RouteKey[];
  pathname: string;
}) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const wrap = useRef<HTMLDivElement>(null);
  const btn = useRef<HTMLButtonElement>(null);
  const closeTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const on = keys.some((k) => isActive(pathname, route(k).href));

  useEffect(() => setOpen(false), [pathname]);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!wrap.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        btn.current?.focus();
      }
    };
    document.addEventListener('pointerdown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);
  useEffect(() => () => clearTimeout(closeTimer.current), []);

  // Hover opens for mouse users only; touch and keyboard use the button.
  const enter = (e: React.PointerEvent) => {
    if (e.pointerType !== 'mouse') return;
    clearTimeout(closeTimer.current);
    setOpen(true);
  };
  const leave = (e: React.PointerEvent) => {
    if (e.pointerType !== 'mouse') return;
    clearTimeout(closeTimer.current);
    closeTimer.current = setTimeout(() => setOpen(false), 160);
  };

  return (
    <div ref={wrap} className="relative" onPointerEnter={enter} onPointerLeave={leave}>
      <button
        ref={btn}
        type="button"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen((o) => !o)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') {
            e.preventDefault();
            setOpen(true);
            requestAnimationFrame(() => wrap.current?.querySelector<HTMLElement>('a')?.focus());
          }
        }}
        className={cx(
          'link-slide inline-flex items-center gap-1.5 py-1 text-[14.5px] whitespace-nowrap text-site-ink transition-opacity duration-150',
          on || open ? 'opacity-100' : 'opacity-[0.78] hover:opacity-100',
          on && 'bg-[length:100%_1px] font-medium',
        )}
      >
        {label}
        <Chevron open={open} />
      </button>
      <div
        id={id}
        hidden={!open}
        className="absolute top-[calc(100%+18px)] left-1/2 w-[340px] -translate-x-1/2 animate-[site-rise_240ms_var(--ease-out-quint)_both]"
      >
        {/* hover bridge across the gap */}
        <span aria-hidden className="absolute -top-[18px] inset-x-0 h-[18px]" />
        <ul className="rounded-[18px] bg-white p-2 shadow-soft-lg ring-1 ring-site-hairline/70">
          {keys.map((k) => {
            const r = route(k);
            const here = isActive(pathname, r.href);
            return (
              <li key={k}>
                <Link
                  href={r.href}
                  aria-current={here ? 'page' : undefined}
                  className="group flex flex-col rounded-[12px] px-3.5 py-2.5 transition-colors duration-150 hover:bg-site-cloud focus-visible:bg-site-cloud aria-[current=page]:bg-site-sage-soft"
                >
                  <span className="flex items-center gap-2 text-[14.5px] font-medium text-site-ink">
                    {r.label}
                    {!r.live && (
                      <span className="rounded-full bg-site-cloud px-1.5 py-px text-[10.5px] font-normal text-site-ink-faint group-hover:bg-white">
                        Soon
                      </span>
                    )}
                  </span>
                  <span className="mt-0.5 line-clamp-2 text-[12.5px] leading-snug text-site-ink-muted">
                    {r.summary}
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}

// ── header ────────────────────────────────────────────────────────────────────

function SiteHeader() {
  const pathname = usePathname() ?? '/';
  const { open: openSearch } = useSearchPalette();
  const [menu, setMenu] = useState(false);
  const bar = useRef<HTMLDivElement>(null);
  const burger = useRef<HTMLButtonElement>(null);
  const { lifted } = useSiteFx(bar);

  useEffect(() => setMenu(false), [pathname]);

  // Keep --site-header-h on the site root in step with the nav's current bottom edge.
  useEffect(() => {
    const root = bar.current?.closest<HTMLElement>('.site');
    root?.style.setProperty(
      '--site-header-h',
      `${PILL_H + (lifted ? INSET_LIFTED : INSET_REST)}px`,
    );
  }, [lifted]);

  useEffect(() => {
    if (!menu) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMenu(false);
        burger.current?.focus();
      }
    };
    const onDown = (e: PointerEvent) => {
      if (!bar.current?.contains(e.target as Node)) setMenu(false);
    };
    window.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onDown);
    return () => {
      window.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onDown);
    };
  }, [menu]);

  return (
    <header
      className={cx(
        'pointer-events-none fixed inset-x-0 top-0 z-50 px-[clamp(10px,4.4vw,48px)] transition-[padding] duration-300 ease-out',
        lifted ? 'pt-2.5' : 'pt-5',
      )}
    >
      <div
        ref={bar}
        className={cx(
          'pointer-events-auto relative mx-auto max-w-[1240px] rounded-[18px] border transition-[background-color,border-color,box-shadow,backdrop-filter] duration-300 ease-out',
          lifted || menu ? 'glass' : 'border-transparent',
        )}
      >
        <div className="grid h-[60px] grid-cols-[minmax(0,1fr)_auto] items-center gap-5 py-2 pr-2 pl-4 sm:pl-[22px] xl:grid-cols-[auto_minmax(0,1fr)_auto]">
          <Link href="/" aria-label="KUBER home" className="justify-self-start rounded-md">
            <Wordmark />
          </Link>

          <nav aria-label="Main" className="hidden items-center justify-center gap-[22px] xl:flex">
            {NAV.map((item) => {
              if (item.kind === 'menu')
                return (
                  <NavMenu
                    key={item.label}
                    label={item.label}
                    keys={item.keys}
                    pathname={pathname}
                  />
                );
              const r = route(item.key);
              const on = isActive(pathname, r.href);
              return (
                <Link
                  key={item.key}
                  href={r.href}
                  aria-current={on ? 'page' : undefined}
                  className={cx(
                    'link-slide py-1 text-[14.5px] whitespace-nowrap text-site-ink transition-opacity duration-150',
                    on ? 'font-medium opacity-100' : 'opacity-[0.78] hover:opacity-100',
                  )}
                >
                  {r.label}
                </Link>
              );
            })}
          </nav>

          <div className="flex items-center justify-self-end gap-2">
            <button
              type="button"
              onClick={() => openSearch()}
              className="flex min-h-[44px] items-center gap-2 rounded-[10px] border border-[rgba(14,17,16,0.08)] bg-white/80 px-3 text-[14px] text-site-ink-muted shadow-btn transition-colors duration-150 hover:text-site-ink sm:min-h-[40px]"
              aria-label="Search countries, companies and coins"
              aria-keyshortcuts="Control+K Meta+K"
            >
              <SearchIcon className="h-4 w-4" />
              <span className="hidden sm:inline">Search</span>
              <kbd className="hidden rounded border border-site-hairline bg-site-tint px-1 font-mono text-[10.5px] whitespace-nowrap text-site-ink-faint 2xl:inline">
                Ctrl K
              </kbd>
            </button>
            <ButtonLink href="/terminal" size="sm" arrow className="max-sm:hidden">
              Open terminal
            </ButtonLink>
            <button
              ref={burger}
              type="button"
              className="flex h-11 w-11 items-center justify-center rounded-[10px] border border-[rgba(14,17,16,0.08)] bg-white/80 shadow-btn xl:hidden"
              aria-label={menu ? 'Close menu' : 'Open menu'}
              aria-expanded={menu}
              aria-controls="site-mobile-menu"
              onClick={() => setMenu((m) => !m)}
            >
              <span className="relative block h-3 w-[18px]" aria-hidden>
                <span
                  className={cx(
                    'absolute left-0 h-[1.6px] w-full rounded bg-site-ink transition-[top,rotate] duration-300 ease-out-quint',
                    menu ? 'top-[5px] rotate-45' : 'top-0.5',
                  )}
                />
                <span
                  className={cx(
                    'absolute left-0 h-[1.6px] w-full rounded bg-site-ink transition-[top,rotate] duration-300 ease-out-quint',
                    menu ? 'top-[5px] -rotate-45' : 'top-[9px]',
                  )}
                />
              </span>
            </button>
          </div>
        </div>

        {/* read progress, visible once lifted */}
        <span
          aria-hidden
          className={cx(
            'bg-go-line pointer-events-none absolute inset-x-4 -bottom-px h-[2px] origin-left rounded-full transition-opacity duration-300',
            lifted && !menu ? 'opacity-100' : 'opacity-0',
          )}
          style={{ transform: 'scaleX(var(--progress, 0))' }}
        />

        <div
          id="site-mobile-menu"
          hidden={!menu}
          className="absolute inset-x-0 top-[calc(100%+8px)] max-h-[calc(100dvh-96px)] overflow-y-auto rounded-[18px] bg-white p-2 shadow-soft-lg ring-1 ring-site-hairline/60 animate-[site-rise_220ms_var(--ease-out-quint)_both] xl:hidden"
        >
          <nav aria-label="Mobile">
            <ul>
              {NAV.map((item) =>
                item.kind === 'menu' ? (
                  <li key={item.label} className="my-1 rounded-[14px] bg-site-tint/70 p-1">
                    <p className="px-3 pt-2 pb-1 text-[12px] font-medium text-site-ink-faint">
                      {item.label}
                    </p>
                    <ul className="grid grid-cols-2 gap-0.5">
                      {item.keys.map((k) => {
                        const r = route(k);
                        return (
                          <li key={k}>
                            <Link
                              href={r.href}
                              aria-current={isActive(pathname, r.href) ? 'page' : undefined}
                              className="flex min-h-12 items-center rounded-[12px] px-3 text-[16px] text-site-ink transition-colors hover:bg-white aria-[current=page]:bg-site-sage-soft"
                            >
                              {r.label}
                            </Link>
                          </li>
                        );
                      })}
                    </ul>
                  </li>
                ) : (
                  <li key={item.key}>
                    <Link
                      href={route(item.key).href}
                      aria-current={isActive(pathname, route(item.key).href) ? 'page' : undefined}
                      className="flex min-h-12 items-center justify-between rounded-[12px] px-4 font-serif text-[20px] text-site-ink transition-colors hover:bg-site-cloud aria-[current=page]:bg-site-sage-soft"
                    >
                      {route(item.key).label}
                      {!route(item.key).live && (
                        <span className="font-ui text-[11px] text-site-ink-faint">Soon</span>
                      )}
                    </Link>
                  </li>
                ),
              )}
            </ul>
            <ButtonLink href="/terminal" block arrow className="mt-2 sm:hidden">
              Open terminal
            </ButtonLink>
          </nav>
        </div>
      </div>
    </header>
  );
}

// ── shell ─────────────────────────────────────────────────────────────────────

/** Says why the page is waiting while the free API host boots. */
function WakingNotice() {
  const [waking, setWaking] = useState(false);
  useEffect(() => onWaking(setWaking), []);
  return (
    <div role="status" className="pointer-events-none fixed inset-x-0 bottom-5 z-50 px-4">
      {waking && (
        <p className="glass mx-auto flex w-fit items-center gap-2.5 rounded-full border px-4 py-2.5 text-[14px] text-site-ink animate-[site-rise_240ms_var(--ease-out-quint)_both]">
          <span aria-hidden className="h-2 w-2 animate-pulse rounded-full bg-site-go" />
          Waking the data server. This usually takes under a minute.
        </p>
      )}
    </div>
  );
}

function SiteMotion() {
  useReveal();
  useTiltAll();
  return null;
}

export function SiteChrome({ children }: { children: React.ReactNode }) {
  return (
    <SearchPaletteProvider>
      <div
        className={cx('site flex min-h-screen flex-col', scriptFonts)}
        style={
          {
            '--site-header-space': `${SITE_HEADER_SPACE}px`,
            '--site-header-h': `${SITE_HEADER_SPACE}px`,
          } as CSSProperties
        }
      >
        <SiteMotion />
        <a
          href="#main"
          className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[200] focus:rounded-[10px] focus:bg-white focus:px-4 focus:py-2 focus:shadow-soft-lg"
        >
          Skip to content
        </a>
        <SiteHeader />
        <main id="main" tabIndex={-1} className="flex-1 pt-[var(--site-header-space)] outline-none">
          {children}
        </main>
        <SiteFooter />
        <WakingNotice />
      </div>
    </SearchPaletteProvider>
  );
}

// ── footer ────────────────────────────────────────────────────────────────────

const FOOTER_COLS: {
  title: string;
  links: { href: string; label: string; external?: boolean }[];
}[] = [
  {
    title: 'Explore',
    links: (['countries', 'compare', 'housing', 'rates', 'trade'] as const).map((k) => ({
      href: route(k).href,
      label: k === 'countries' ? 'All 217 economies' : route(k).label,
    })),
  },
  {
    title: 'Rankings',
    links: (['invest', 'move', 'buyProperty', 'retire', 'study'] as const).map((k) => ({
      href: route(k).href,
      label: route(k).title,
    })),
  },
  {
    title: 'Markets and tools',
    links: [
      { href: route('markets').href, label: 'World markets' },
      { href: route('news').href, label: 'News' },
      { href: route('tools').href, label: 'Calculators' },
      { href: '/terminal', label: 'The terminal' },
    ],
  },
  {
    title: 'Trust',
    links: [
      { href: route('methodology').href, label: 'Methodology' },
      { href: route('sources').href, label: 'Data sources' },
      { href: route('status').href, label: 'Data status' },
      { href: route('about').href, label: 'About' },
      { href: GITHUB_URL, label: 'GitHub', external: true },
    ],
  },
];

function GitHubMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 16 16" className={className} fill="currentColor" aria-hidden>
      <path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0016 8c0-4.42-3.58-8-8-8z" />
    </svg>
  );
}

export function SiteFooter() {
  return (
    <footer className="mt-[clamp(84px,11vw,140px)] px-[clamp(8px,1.4vw,20px)] pb-[clamp(8px,1.4vw,20px)]">
      <div className="relative isolate overflow-hidden rounded-[clamp(20px,2.6vw,34px)] bg-forest text-white/70">
        <div
          aria-hidden
          className="bg-schematic pointer-events-none absolute inset-0 -z-10 opacity-60"
        />
        <div className="mx-auto w-full max-w-[1240px] px-[var(--site-gutter)] pt-[clamp(56px,7vw,88px)]">
          <div className="grid gap-12 lg:grid-cols-[1.1fr_2fr]">
            <div className="max-w-sm">
              <Wordmark dark size={24} />
              <p className="mt-6 font-serif text-[clamp(24px,2.4vw,30px)] leading-[1.15] tracking-[-0.02em] text-white">
                Judge any country on the numbers, with the source beside every one.
              </p>
              <p className="mt-4 text-[14.5px] leading-[1.65]">
                Free and open source. Prices, macro data, property, trade and news from public
                sources, joined up per country.
              </p>
              <a
                href={GITHUB_URL}
                target="_blank"
                rel="noreferrer"
                className="mt-7 inline-flex min-h-[44px] items-center gap-2 rounded-full bg-white/10 px-4 text-[13.5px] text-white ring-1 ring-white/15 transition-colors duration-200 hover:bg-white/15"
              >
                <GitHubMark className="h-4 w-4" />
                Source code on GitHub
              </a>
            </div>
            <nav aria-label="Footer" className="grid grid-cols-2 gap-x-6 gap-y-10 sm:grid-cols-4">
              {FOOTER_COLS.map((col) => (
                <div key={col.title}>
                  <p className="mb-4 text-[13px] font-medium text-white">{col.title}</p>
                  <ul className="space-y-1">
                    {col.links.map((l) => (
                      <li key={l.href}>
                        {l.external ? (
                          <a
                            href={l.href}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex min-h-[32px] items-center text-[14px] transition-colors duration-200 hover:text-white"
                          >
                            {l.label}
                          </a>
                        ) : (
                          <Link
                            href={l.href}
                            className="inline-flex min-h-[32px] items-center text-[14px] transition-colors duration-200 hover:text-white"
                          >
                            {l.label}
                          </Link>
                        )}
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </nav>
          </div>

          <div className="mt-14 border-t border-white/10 pt-8">
            <p className="mb-4 text-[13px] font-medium text-white">Where the numbers come from</p>
            <ul className="flex flex-wrap gap-2">
              {DATA_SOURCES.map((s) => (
                <li key={s.name}>
                  <a
                    href={s.url}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex min-h-[32px] items-center gap-1.5 rounded-full bg-white/[0.06] px-3.5 text-[13px] ring-1 ring-white/10 transition-colors duration-200 hover:bg-white/[0.12]"
                  >
                    <span className="text-white">{s.name}</span>
                    <span className="text-white/45">{s.what.toLowerCase()}</span>
                  </a>
                </li>
              ))}
            </ul>
          </div>

          <div className="mt-10 flex flex-col gap-4 border-t border-white/10 pt-8 text-[12.5px] leading-[1.7] md:flex-row md:items-start md:justify-between">
            <p className="max-w-3xl">
              <span className="font-medium text-white">Not investment advice.</span> KUBER publishes
              public data for education and research. Market prices may be delayed or end of day,
              and macro figures are the latest official release. Check the source before you act.
              KUBER is not affiliated with any data provider named here.
            </p>
            <p className="shrink-0">© {new Date().getFullYear()} KUBER · MIT licence</p>
          </div>
        </div>
        <p
          aria-hidden
          className="pointer-events-none mt-6 -mb-[0.2em] text-center font-serif text-[clamp(110px,24vw,360px)] leading-none font-medium tracking-[-0.045em] text-transparent select-none"
          style={{
            backgroundImage:
              'linear-gradient(180deg, rgba(255,255,255,0.22), rgba(255,255,255,0.02) 78%)',
            WebkitBackgroundClip: 'text',
            backgroundClip: 'text',
            fontVariationSettings: "'SOFT' 30, 'WONK' 1, 'opsz' 48",
          }}
        >
          KUBER
        </p>
      </div>
    </footer>
  );
}
