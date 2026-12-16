'use client';

import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ApiArticle } from '@/lib/api/site';
import {
  Bar,
  LoadingNote,
  LeadSkeleton,
  LeadStory,
  ListStory,
  NewsNotice,
  RowSkeleton,
  SecondarySkeleton,
  SecondaryStory,
} from './article';
import { CountryPicker } from './country-picker';
import { flagUrl, isUnavailable, POPULAR_COUNTRIES, useCountryOptions, useNewsFeed } from './data';
import {
  MIN_QUERY_LENGTH,
  normalizeQuery,
  parseFilters,
  serializeFilters,
  toNewsRequest,
  topicLabel,
  TOPICS,
  type NewsFilters,
  type NewsTopic,
} from './filters';
import { MarketsWire } from './markets-wire';
import { useCountryNames } from './news-list';
import { relativeTime } from './time';

const SEARCH_DEBOUNCE_MS = 600;
/**
 * Where the filter bar sticks: just under the floating site nav. The shell sets
 * --site-header-h (set by SiteChrome); 112px is the fallback. Change it here only.
 */
const STICKY_TOP = 'top-[var(--site-header-h,112px)]';
const CONTAINER = 'mx-auto w-full max-w-[1280px] px-5 sm:px-6 lg:px-8';

const BROWSE_EXTRA = [
  { iso2: 'fr', name: 'France' },
  { iso2: 'br', name: 'Brazil' },
  { iso2: 'kr', name: 'South Korea' },
  { iso2: 'sa', name: 'Saudi Arabia' },
  { iso2: 'id', name: 'Indonesia' },
  { iso2: 'za', name: 'South Africa' },
];

/* ------------------------------------------------------------ URL-synced filters */

function useUrlFilters() {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const filters = useMemo(() => parseFilters(params), [params]);
  const update = useCallback(
    (patch: Partial<NewsFilters>) => {
      const qs = serializeFilters({ ...filters, ...patch });
      router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
    },
    [filters, pathname, router],
  );
  return [filters, update] as const;
}

/* ------------------------------------------------------------ page */

export function NewsPage() {
  const [filters, update] = useUrlFilters();
  const request = useMemo(() => toNewsRequest(filters), [filters]);
  const feed = useNewsFeed(request);
  const countries = useCountryOptions();
  const names = useCountryNames();
  const countryName = filters.country
    ? (names.get(filters.country) ?? filters.country.toUpperCase())
    : undefined;

  return (
    <div className="site font-ui">
      <Masthead country={filters.country} onPick={(country) => update({ country })} />

      <FilterBar filters={filters} update={update} countries={countries} />

      <div
        className={`${CONTAINER} mt-10 grid gap-10 pb-24 lg:grid-cols-[minmax(0,1fr)_360px] lg:gap-12`}
      >
        <div className="min-w-0">
          <FeedHeading
            filters={filters}
            countryName={countryName}
            updatedAt={feed.dataUpdatedAt}
            onClear={() => update({ country: undefined, topic: 'top', q: '' })}
          />
          <Feed feed={feed} names={names} filters={filters} countryName={countryName} />
        </div>

        <aside className="flex min-w-0 flex-col gap-6" aria-label="More news">
          <div data-reveal>
            <MarketsWire />
          </div>
          <BrowseByCountry
            current={filters.country}
            onPick={(iso2) => {
              update({ country: iso2 });
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
          />
        </aside>
      </div>

      <div className={CONTAINER}>
        <p className="border-t border-site-hairline py-8 text-[0.82rem] leading-[1.7] text-site-ink-faint">
          Headlines via NewsData.io and Finnhub. KUBER links to the original publishers. Every story
          opens on the publisher’s own site, and the list refreshes about every 20 minutes.
        </p>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------ masthead */

function Masthead({
  country,
  onPick,
}: {
  country?: string;
  onPick: (iso2: string | undefined) => void;
}) {
  const [today, setToday] = useState('');
  useEffect(() => {
    setToday(
      new Intl.DateTimeFormat('en-GB', {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
        year: 'numeric',
      }).format(new Date()),
    );
  }, []);
  return (
    <header className="bg-sky-wash">
      <div className={`${CONTAINER} pt-14 pb-16 sm:pt-20 sm:pb-20`}>
        <div data-reveal>
          <span className="pill-live">
            <i className="dot-live" aria-hidden />
            <span>
              Live headlines
              <span className="font-normal text-site-ink-muted">
                {' '}
                ·{' '}
                <time className="tabular" suppressHydrationWarning>
                  {today || 'today'}
                </time>
              </span>
            </span>
          </span>
        </div>
        <h1
          data-reveal
          style={{ '--i': 1 } as React.CSSProperties}
          className="mt-6 max-w-[14ch] font-serif text-[2.75rem] text-site-ink sm:text-[4.5rem] lg:text-[5.25rem]"
        >
          <span className="wipe">The world’s economy, as it happens.</span>
        </h1>
        <p
          data-reveal
          style={{ '--i': 2 } as React.CSSProperties}
          className="mt-6 max-w-[52ch] text-[1.05rem] leading-[1.7] text-site-ink-muted sm:text-[1.15rem]"
        >
          Business, economy, technology and AI headlines from every country. Pick a country and a
          topic, and we’ll gather the latest from publishers around the world.
        </p>
        <CountryStrip current={country} onPick={onPick} />
      </div>
    </header>
  );
}

/** Popular countries as a horizontally scrolling chip strip with edge masks (§7.4). */
function CountryStrip({
  current,
  onPick,
}: {
  current?: string;
  onPick: (iso2: string | undefined) => void;
}) {
  return (
    <div
      data-reveal
      style={{ '--i': 3 } as React.CSSProperties}
      role="group"
      aria-label="Popular countries"
      className="mask-fade-x -mx-5 mt-9 flex gap-2 overflow-x-auto px-5 pb-3 [scrollbar-width:none] sm:-mx-6 sm:px-6 lg:-mx-8 lg:px-8 [&::-webkit-scrollbar]:hidden"
    >
      {[{ iso2: '', name: 'Worldwide' }, ...POPULAR_COUNTRIES].map((c) => {
        const active = (c.iso2 || undefined) === current;
        return (
          <button
            key={c.iso2 || 'world'}
            type="button"
            aria-pressed={active}
            onClick={() => onPick(c.iso2 || undefined)}
            className={`flex h-10 shrink-0 items-center gap-2 rounded-full pr-4 pl-2.5 text-[0.88rem] transition-[background-color,color,translate,box-shadow] duration-200 ease-settle hover:-translate-y-0.5 ${
              active
                ? 'bg-site-leaf text-white shadow-btn'
                : 'bg-white/[0.88] text-site-ink shadow-pill ring-1 ring-white hover:bg-white'
            }`}
          >
            {c.iso2 ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={flagUrl(c.iso2, 40)}
                alt=""
                width={22}
                height={16}
                className="h-4 w-[22px] rounded-[4px] object-cover ring-1 ring-black/5"
              />
            ) : (
              <span
                aria-hidden
                className="grid h-[22px] w-[22px] place-items-center rounded-full bg-site-leaf-soft text-[0.7rem] text-site-leaf-deep"
              >
                <svg viewBox="0 0 20 20" className="h-3.5 w-3.5">
                  <circle
                    cx="10"
                    cy="10"
                    r="7"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.5"
                  />
                  <path
                    d="M3 10h14M10 3c2.2 2.3 2.2 11.7 0 14M10 3c-2.2 2.3-2.2 11.7 0 14"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.5"
                  />
                </svg>
              </span>
            )}
            {c.name}
          </button>
        );
      })}
    </div>
  );
}

/* ------------------------------------------------------------ filters */

function FilterBar({
  filters,
  update,
  countries,
}: {
  filters: NewsFilters;
  update: (p: Partial<NewsFilters>) => void;
  countries: ReturnType<typeof useCountryOptions>;
}) {
  return (
    <div className={`sticky ${STICKY_TOP} z-30 -mt-7`}>
      <div className={CONTAINER}>
        <div className="glass rounded-panel p-2.5 sm:p-3">
          <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center">
            <div className="flex gap-2 lg:contents">
              <div className="min-w-0 flex-1 lg:flex-none">
                <CountryPicker
                  value={filters.country}
                  options={countries}
                  onChange={(country) => update({ country })}
                />
              </div>
              <div className="min-w-0 flex-1 lg:order-last lg:ml-auto lg:w-60 lg:flex-none">
                <SearchBox value={filters.q} onCommit={(q) => update({ q })} />
              </div>
            </div>
            <TopicChips value={filters.topic} onChange={(topic) => update({ topic })} />
          </div>
        </div>
      </div>
    </div>
  );
}

function TopicChips({ value, onChange }: { value: NewsTopic; onChange: (t: NewsTopic) => void }) {
  return (
    <div
      role="group"
      aria-label="Topic"
      className="mask-fade-x -mx-2.5 flex min-w-0 gap-1.5 overflow-x-auto px-2.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
    >
      {TOPICS.map((t) => {
        const active = t.id === value;
        return (
          <button
            key={t.id}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(t.id)}
            className={`h-9 shrink-0 rounded-full px-4 text-[0.88rem] transition-[background-color,color,box-shadow,transform] duration-300 ease-out-expo active:scale-[0.97] ${
              active
                ? 'bg-site-leaf text-white shadow-[0_6px_16px_-8px_rgba(22,136,74,0.7)]'
                : 'bg-site-surface text-site-ink-muted shadow-soft-sm ring-1 ring-site-hairline hover:text-site-ink hover:ring-site-hairline-strong'
            }`}
          >
            {t.label}
          </button>
        );
      })}
    </div>
  );
}

function SearchBox({ value, onCommit }: { value: string; onCommit: (q: string) => void }) {
  const [text, setText] = useState(value);
  const lastCommitted = useRef(value);
  const commit = useRef(onCommit);
  commit.current = onCommit;

  // Follow URL changes that didn't come from this box (back button, "Clear filters").
  useEffect(() => {
    if (value !== lastCommitted.current) {
      lastCommitted.current = value;
      setText(value);
    }
  }, [value]);

  useEffect(() => {
    const trimmed = text.replace(/\s+/g, ' ').trim();
    const next = normalizeQuery(trimmed) || (trimmed.length === 0 ? '' : null);
    if (next === null || next === lastCommitted.current) return;
    const t = setTimeout(() => {
      lastCommitted.current = next;
      commit.current(next);
    }, SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(t);
  }, [text]);

  const tooShort = text.trim().length > 0 && text.trim().length < MIN_QUERY_LENGTH;

  return (
    <div className="relative">
      <svg
        viewBox="0 0 20 20"
        className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-site-ink-faint"
        aria-hidden
      >
        <circle cx="8.5" cy="8.5" r="5.5" fill="none" stroke="currentColor" strokeWidth="1.5" />
        <path d="m13 13 4 4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
      </svg>
      <input
        type="search"
        value={text}
        onChange={(e) => setText(e.target.value.slice(0, 100))}
        placeholder="Search headlines"
        aria-label="Search headlines"
        aria-describedby={tooShort ? 'news-search-hint' : undefined}
        className="h-10 w-full rounded-full bg-site-surface pr-4 pl-10 text-[0.9rem] text-site-ink shadow-soft-sm ring-1 ring-site-hairline transition-shadow duration-300 outline-none placeholder:text-site-ink-faint focus:ring-2 focus:ring-site-leaf-line"
      />
      {tooShort && (
        <p
          id="news-search-hint"
          role="status"
          className="absolute top-full right-0 left-0 z-10 mt-2 rounded-xl bg-site-ink px-3 py-2 text-[0.75rem] text-white shadow-soft-md"
        >
          Type at least {MIN_QUERY_LENGTH} letters to search.
        </p>
      )}
    </div>
  );
}

/* ------------------------------------------------------------ feed */

function FeedHeading({
  filters,
  countryName,
  updatedAt,
  onClear,
}: {
  filters: NewsFilters;
  countryName?: string;
  updatedAt: number;
  onClear: () => void;
}) {
  const q = normalizeQuery(filters.q);
  const isDefault = !filters.country && filters.topic === 'top' && !q;
  const topic = filters.topic === 'top' ? 'Top stories' : `${topicLabel(filters.topic)} news`;
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-x-4 gap-y-2">
      <h2
        className="flex items-center gap-3 font-serif text-[1.6rem] leading-tight text-site-ink sm:text-[1.9rem]"
        aria-live="polite"
      >
        {filters.country && (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={flagUrl(filters.country, 40)}
            alt=""
            width={28}
            height={21}
            className="h-[21px] w-7 shrink-0 rounded-[4px] object-cover ring-1 ring-black/5"
          />
        )}
        <span>
          {topic}
          <span className="text-site-ink-faint">
            {countryName ? ` in ${countryName}` : ' worldwide'}
            {q && `, matching “${q}”`}
          </span>
        </span>
      </h2>
      <div className="flex items-center gap-3 pb-1 text-[0.8rem] text-site-ink-faint">
        {updatedAt > 0 && (
          <span className="tabular">Updated {relativeTime(new Date(updatedAt).toISOString())}</span>
        )}
        {!isDefault && (
          <button
            type="button"
            onClick={onClear}
            className="rounded-full bg-site-leaf-soft px-3 py-1 font-medium text-site-leaf transition-colors hover:bg-site-sage-soft"
          >
            Clear filters
          </button>
        )}
      </div>
    </div>
  );
}

function pickLead(articles: ApiArticle[]): number {
  const idx = articles.slice(0, 5).findIndex((a) => a.image);
  return idx < 0 ? 0 : idx;
}

function Feed({
  feed,
  names,
  filters,
  countryName,
}: {
  feed: ReturnType<typeof useNewsFeed>;
  names: Map<string, string>;
  filters: NewsFilters;
  countryName?: string;
}) {
  const { articles } = feed;

  const layout = useMemo(() => {
    if (!articles.length) return null;
    const li = pickLead(articles);
    const lead = articles[li]!;
    const rest = articles.filter((_, i) => i !== li);
    const nSecondary = rest.length >= 9 ? 3 : rest.length >= 4 ? 2 : 0;
    return { lead, secondary: rest.slice(0, nSecondary), river: rest.slice(nSecondary) };
  }, [articles]);

  if (feed.isPending) {
    return (
      <div aria-busy="true">
        <LoadingNote />
        <LeadSkeleton />
        <div className="mt-6 grid gap-5 sm:grid-cols-2">
          <SecondarySkeleton />
          <SecondarySkeleton />
        </div>
        <div className="mt-8 divide-y divide-site-hairline rounded-card border border-white/90 bg-white/[0.84] px-5 shadow-card sm:px-8">
          {Array.from({ length: 4 }, (_, i) => (
            <RowSkeleton key={i} />
          ))}
        </div>
      </div>
    );
  }

  if (feed.isError && !articles.length) {
    return (
      <NewsNotice
        title="News is unavailable right now"
        body={
          isUnavailable(feed.error)
            ? 'Our headline service is taking a short break. The markets wire may still be live, and fresh stories will be back here shortly.'
            : 'Headlines for this selection didn’t load. Try another topic or country, or try again in a few minutes.'
        }
        action={
          <button
            type="button"
            onClick={() => feed.refetch()}
            className="btn-sheen min-h-[46px] rounded-[10px] border border-black/[0.08] bg-[linear-gradient(180deg,#4fd672,#34c759)] px-[22px] text-[15px] font-medium text-white shadow-btn transition-[translate] duration-150 hover:-translate-y-px"
          >
            Try again
          </button>
        }
      />
    );
  }

  if (!layout) {
    const where = countryName ? ` in ${countryName}` : '';
    const q = normalizeQuery(filters.q);
    return (
      <NewsNotice
        title="No stories match yet"
        body={
          q
            ? `Nothing${where} mentions “${q}” in the last couple of days. Try a broader word or another topic.`
            : `There are no ${topicLabel(filters.topic).toLowerCase()} headlines${where} right now. Try Top stories or another country.`
        }
      />
    );
  }

  return (
    <div>
      <div data-reveal>
        <LeadStory article={layout.lead} names={names} />
      </div>

      {layout.secondary.length > 0 && (
        <div
          className={`mt-6 grid gap-5 sm:grid-cols-2 ${
            layout.secondary.length === 3 ? 'xl:grid-cols-3' : ''
          }`}
        >
          {layout.secondary.map((a, i) => (
            <div
              key={a.id}
              data-reveal
              style={{ '--i': i + 1 } as React.CSSProperties}
              className="flex"
            >
              <SecondaryStory article={a} names={names} />
            </div>
          ))}
        </div>
      )}

      {layout.river.length > 0 && (
        <section
          data-reveal
          aria-labelledby="news-latest-h"
          className="mt-8 rounded-card border border-white/90 bg-white/[0.84] px-5 pt-6 pb-2 shadow-card sm:px-8"
        >
          <h3 id="news-latest-h" className="font-serif text-[1.35rem] text-site-ink">
            Latest headlines
          </h3>
          <div className="mt-2 divide-y divide-site-hairline">
            {layout.river.map((a) => (
              <ListStory key={a.id} article={a} names={names} />
            ))}
          </div>
        </section>
      )}

      <div className="mt-8 flex flex-col items-center gap-2">
        {feed.hasNextPage ? (
          <button
            type="button"
            onClick={() => feed.fetchNextPage()}
            disabled={feed.isFetchingNextPage}
            className="btn-sheen group min-h-[46px] min-w-52 rounded-[10px] border border-black/[0.08] bg-[linear-gradient(180deg,#2b2f2d,#0b0d0c)] px-[22px] text-[15px] font-medium text-white shadow-btn transition-[translate] duration-150 hover:-translate-y-px disabled:cursor-wait disabled:opacity-70 disabled:hover:translate-y-0"
          >
            {feed.isFetchingNextPage ? 'Loading more stories…' : 'Load more stories'}
          </button>
        ) : (
          <p className="text-[0.88rem] text-site-ink-faint">You’re all caught up.</p>
        )}
        {feed.isFetchNextPageError && (
          <p role="status" className="text-[0.8rem] text-site-coral">
            More stories didn’t load. Try again in a moment.
          </p>
        )}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------ rail */

function BrowseByCountry({
  current,
  onPick,
}: {
  current?: string;
  onPick: (iso2: string | undefined) => void;
}) {
  const list = [...POPULAR_COUNTRIES.map(({ iso2, name }) => ({ iso2, name })), ...BROWSE_EXTRA];
  return (
    <section
      data-reveal
      style={{ '--i': 1 } as React.CSSProperties}
      aria-labelledby="browse-country-h"
      className="rounded-card border border-white/90 bg-white/[0.84] p-5 shadow-card sm:p-6"
    >
      <div className="flex items-baseline justify-between">
        <h2 id="browse-country-h" className="font-serif text-[1.35rem] text-site-ink">
          Browse by country
        </h2>
        {current && (
          <button
            type="button"
            onClick={() => onPick(undefined)}
            className="text-[0.82rem] font-medium text-site-leaf hover:underline"
          >
            Show worldwide
          </button>
        )}
      </div>
      <ul className="mt-4 grid grid-cols-4 gap-1.5 sm:grid-cols-8 lg:grid-cols-4">
        {list.map((c) => {
          const active = c.iso2 === current;
          return (
            <li key={c.iso2}>
              <button
                type="button"
                aria-pressed={active}
                aria-label={c.name}
                title={c.name}
                onClick={() => onPick(c.iso2)}
                className={`flex w-full flex-col items-center gap-1.5 rounded-2xl px-1 py-2.5 transition-[background-color,transform] duration-300 ease-spring hover:-translate-y-0.5 ${
                  active ? 'bg-site-leaf-soft ring-1 ring-site-leaf-line' : 'hover:bg-site-paper'
                }`}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={flagUrl(c.iso2, 80)}
                  alt=""
                  width={34}
                  height={25}
                  loading="lazy"
                  className="h-[25px] w-[34px] rounded-[5px] object-cover shadow-soft-sm ring-1 ring-black/5"
                />
                <span
                  className={`w-full truncate text-center text-[0.72rem] ${active ? 'font-medium text-site-leaf' : 'text-site-ink-muted'}`}
                >
                  {shortName(c.name)}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function shortName(name: string): string {
  const map: Record<string, string> = {
    'United States': 'US',
    'United Kingdom': 'UK',
    'United Arab Emirates': 'UAE',
    'South Africa': 'S. Africa',
    'Saudi Arabia': 'Saudi',
    'South Korea': 'Korea',
  };
  return map[name] ?? name;
}

/* ------------------------------------------------------------ fallback */

export function NewsPageFallback() {
  return (
    <div className="site font-ui" aria-busy="true">
      <div className="bg-sky-wash">
        <div className={`${CONTAINER} pt-20 pb-20`}>
          <Bar className="h-7 w-48 rounded-full" />
          <Bar className="mt-6 h-16 w-3/4" />
          <Bar className="mt-6 h-5 w-1/2" />
        </div>
      </div>
      <div className={`${CONTAINER} mt-12 grid gap-10 pb-24 lg:grid-cols-[minmax(0,1fr)_360px]`}>
        <LeadSkeleton />
        <div className="hidden h-96 animate-pulse rounded-card bg-site-sage-soft lg:block" />
      </div>
    </div>
  );
}
