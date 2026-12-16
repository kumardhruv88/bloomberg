'use client';

import Link from 'next/link';
import { useMemo } from 'react';
import type { NewsCategory } from '@/lib/api/site';
import { CardSkeleton, CardStory, CompactStory, NewsNotice, RowSkeleton } from './article';
import { isUnavailable, useCountryOptions, useNewsFeed } from './data';
import { isTopic, newsHref, normalizeCountry, toNewsRequest } from './filters';

export interface NewsListProps {
  /** lower-case ISO2, e.g. "in" */
  country?: string;
  category?: NewsCategory;
  /** max articles shown (default 6) */
  limit?: number;
  variant?: 'compact' | 'cards';
}

/** country iso2 -> display name, for flag tooltips */
export function useCountryNames(): Map<string, string> {
  const options = useCountryOptions();
  return useMemo(() => new Map(options.map((c) => [c.iso2, c.name])), [options]);
}

/**
 * Embeddable headline list (homepage, country pages). Shares its cache with /news,
 * so the same filter never costs a second NewsData request.
 */
export function NewsList({ country, category, limit = 6, variant = 'compact' }: NewsListProps) {
  const iso2 = normalizeCountry(country);
  const topic = category && isTopic(category) ? category : 'top';
  const req = useMemo(() => toNewsRequest({ country: iso2, topic, q: '' }), [iso2, topic]);
  const feed = useNewsFeed(req);
  const names = useCountryNames();
  const items = feed.articles.slice(0, Math.max(1, limit));
  const more = newsHref({ country: iso2, topic });

  const gridClass =
    variant === 'cards'
      ? 'grid gap-5 sm:grid-cols-2 lg:grid-cols-3'
      : 'divide-y divide-site-hairline';

  if (feed.isPending) {
    return (
      <div className={gridClass} aria-busy="true" aria-label="Loading headlines">
        {Array.from({ length: Math.min(limit, variant === 'cards' ? 6 : 5) }, (_, i) =>
          variant === 'cards' ? <CardSkeleton key={i} /> : <RowSkeleton key={i} thumb={false} />,
        )}
      </div>
    );
  }

  if (feed.isError && !items.length) {
    return (
      <NewsNotice
        compact
        title="News is unavailable right now"
        body={
          isUnavailable(feed.error)
            ? 'Our headline wire is taking a breather. Please check back in a few minutes.'
            : 'We couldn’t load these headlines. Please try again shortly.'
        }
      />
    );
  }

  if (!items.length) {
    return (
      <NewsNotice
        compact
        title="No headlines yet"
        body="Nothing has come through for this selection in the last day or so."
      />
    );
  }

  return (
    <div>
      <div className={gridClass}>
        {items.map((a) =>
          variant === 'cards' ? (
            <CardStory key={a.id} article={a} names={names} />
          ) : (
            <CompactStory key={a.id} article={a} names={names} />
          ),
        )}
      </div>
      <div className="mt-4 flex items-center justify-between gap-4 text-xs text-site-ink-faint">
        <span>Headlines via NewsData.io</span>
        <Link href={more} className="font-medium text-site-leaf hover:underline">
          More headlines
        </Link>
      </div>
    </div>
  );
}

export default NewsList;
