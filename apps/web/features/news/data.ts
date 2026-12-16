'use client';

import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';
import { ApiError, api } from '@/lib/api/client';
import { siteApi, type ApiArticle, type MarketNewsCategory } from '@/lib/api/site';
import type { NewsRequest } from './filters';

/** NewsData free tier is 200 requests/day: cache hard, never poll or refetch on focus. */
export const NEWS_STALE_MS = 20 * 60_000;

/** Don't retry client errors (bad filter, quota); retry a server error once. */
function retryOnce(count: number, error: unknown): boolean {
  if (error instanceof ApiError && error.status < 500) return false;
  return count < 1;
}

const QUIET = {
  staleTime: NEWS_STALE_MS,
  gcTime: 60 * 60_000,
  refetchOnWindowFocus: false,
  refetchOnReconnect: false,
  refetchInterval: false,
  retry: retryOnce,
} as const;

/** Paged NewsData feed. Shared by the /news page and every NewsList (same cache key). */
export function useNewsFeed(req: NewsRequest) {
  const query = useInfiniteQuery({
    queryKey: ['news', 'feed', req.country ?? '', req.category ?? '', req.q ?? ''],
    queryFn: ({ pageParam, signal }) =>
      siteApi.news({ ...req, page: pageParam ?? undefined }, signal),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.data.next_page ?? undefined,
    ...QUIET,
  });
  const articles = useMemo(
    () => dedupeArticles(query.data?.pages.flatMap((p) => p.data.articles) ?? []),
    [query.data],
  );
  return { ...query, articles };
}

export function useMarketNews(category: MarketNewsCategory) {
  return useQuery({
    queryKey: ['news', 'markets', category],
    queryFn: ({ signal }) => siteApi.marketNews(category, signal),
    select: (env) => dedupeArticles(env.data),
    ...QUIET,
  });
}

export interface CountryOption {
  iso2: string;
  name: string;
  region: string | null;
}

/** Pinned first in pickers and the browse grid. */
export const POPULAR_COUNTRIES: CountryOption[] = [
  { iso2: 'in', name: 'India', region: 'South Asia' },
  { iso2: 'us', name: 'United States', region: 'North America' },
  { iso2: 'gb', name: 'United Kingdom', region: 'Europe & Central Asia' },
  { iso2: 'cn', name: 'China', region: 'East Asia & Pacific' },
  { iso2: 'jp', name: 'Japan', region: 'East Asia & Pacific' },
  { iso2: 'de', name: 'Germany', region: 'Europe & Central Asia' },
  { iso2: 'ae', name: 'United Arab Emirates', region: 'Middle East & North Africa' },
  { iso2: 'sg', name: 'Singapore', region: 'East Asia & Pacific' },
  { iso2: 'ca', name: 'Canada', region: 'North America' },
  { iso2: 'au', name: 'Australia', region: 'East Asia & Pacific' },
];

/** Popular countries first, then every other real country (no World Bank aggregates), A–Z. */
export function useCountryOptions(): CountryOption[] {
  const { data } = useQuery({
    queryKey: ['countries', 'list'],
    queryFn: ({ signal }) => api.countries(signal),
    select: (env) =>
      env.data
        .filter((c) => c.region && /^[a-z]{2}$/i.test(c.iso2))
        .map((c) => ({ iso2: c.iso2.toLowerCase(), name: c.name, region: c.region })),
    staleTime: 24 * 60 * 60_000,
    refetchOnWindowFocus: false,
    retry: retryOnce,
  });
  return useMemo(() => {
    const pinned = new Set(POPULAR_COUNTRIES.map((c) => c.iso2));
    const rest = (data ?? [])
      .filter((c) => !pinned.has(c.iso2))
      .sort((a, b) => a.name.localeCompare(b.name));
    return [...POPULAR_COUNTRIES, ...rest];
  }, [data]);
}

export function flagUrl(iso2: string, width: 20 | 40 | 80 = 40): string {
  return `https://flagcdn.com/w${width}/${iso2.toLowerCase()}.png`;
}

/** NewsData often syndicates the same story; keep the first copy by id and by title. */
export function dedupeArticles(list: ApiArticle[]): ApiArticle[] {
  const seenId = new Set<string>();
  const seenTitle = new Set<string>();
  const out: ApiArticle[] = [];
  for (const a of list) {
    if (!a?.title || !a.url) continue;
    const key = a.title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, ' ')
      .trim();
    if (seenId.has(a.id) || seenTitle.has(key)) continue;
    seenId.add(a.id);
    seenTitle.add(key);
    out.push(a);
  }
  return out;
}

export function isUnavailable(error: unknown): boolean {
  return !(error instanceof ApiError) || error.status === 404 || error.status >= 500;
}
