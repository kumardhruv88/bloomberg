/**
 * News filter model: what the reader picks (country, topic, search) and how that
 * maps onto a NewsData.io request (country, category, q). Pure and tested.
 */
import type { NewsCategory } from '@/lib/api/site';

export type NewsTopic =
  | 'top'
  | 'business'
  | 'economy'
  | 'technology'
  | 'ai'
  | 'politics'
  | 'science'
  | 'world'
  | 'environment'
  | 'health';

export interface TopicDef {
  id: NewsTopic;
  label: string;
  category: NewsCategory;
  /** query that narrows the category to the topic, e.g. "economy" */
  q?: string;
}

export const TOPICS: readonly TopicDef[] = [
  { id: 'top', label: 'Top', category: 'top' },
  { id: 'business', label: 'Business', category: 'business' },
  { id: 'economy', label: 'Economy', category: 'business', q: 'economy' },
  { id: 'technology', label: 'Technology', category: 'technology' },
  { id: 'ai', label: 'AI', category: 'technology', q: '"artificial intelligence"' },
  { id: 'politics', label: 'Politics', category: 'politics' },
  { id: 'science', label: 'Science', category: 'science' },
  { id: 'world', label: 'World', category: 'world' },
  { id: 'environment', label: 'Environment', category: 'environment' },
  { id: 'health', label: 'Health', category: 'health' },
];

export const DEFAULT_TOPIC: NewsTopic = 'top';
/** searches shorter than this are ignored (saves the 200/day NewsData quota) */
export const MIN_QUERY_LENGTH = 3;
/** NewsData.io rejects q longer than 100 characters */
export const MAX_QUERY_LENGTH = 100;

export interface NewsFilters {
  /** lower-case ISO2, or undefined for all countries */
  country?: string;
  topic: NewsTopic;
  /** free-text search as typed */
  q: string;
}

export interface NewsRequest {
  country?: string;
  category?: NewsCategory;
  q?: string;
}

const TOPIC_BY_ID = new Map(TOPICS.map((t) => [t.id, t]));

export function isTopic(value: unknown): value is NewsTopic {
  return typeof value === 'string' && TOPIC_BY_ID.has(value as NewsTopic);
}

export function topicLabel(topic: NewsTopic): string {
  return TOPIC_BY_ID.get(topic)?.label ?? 'Top';
}

/** lower-case ISO2 or undefined */
export function normalizeCountry(value: string | null | undefined): string | undefined {
  const v = (value ?? '').trim().toLowerCase();
  return /^[a-z]{2}$/.test(v) ? v : undefined;
}

/** collapses whitespace; returns '' when too short to search */
export function normalizeQuery(value: string | null | undefined): string {
  const v = (value ?? '').replace(/\s+/g, ' ').trim();
  return v.length >= MIN_QUERY_LENGTH ? v : '';
}

/** Map the reader's filters onto a NewsData request. */
export function toNewsRequest(filters: NewsFilters): NewsRequest {
  const topic = TOPIC_BY_ID.get(filters.topic) ?? TOPIC_BY_ID.get(DEFAULT_TOPIC)!;
  const userQ = normalizeQuery(filters.q);
  const req: NewsRequest = {};
  const country = normalizeCountry(filters.country);
  if (country) req.country = country;

  // A plain search on "Top" should look across every section, not only top stories.
  if (!(topic.id === 'top' && userQ)) req.category = topic.category;

  let q: string | undefined;
  if (topic.q && userQ) q = `${topic.q} AND ${userQ}`;
  else q = topic.q ?? (userQ || undefined);
  if (q) req.q = q.length > MAX_QUERY_LENGTH ? q.slice(0, MAX_QUERY_LENGTH).trim() : q;
  return req;
}

/** Read filters from URL params (?country=in&category=business&q=...). */
export function parseFilters(params: { get(name: string): string | null }): NewsFilters {
  const category = params.get('category');
  return {
    country: normalizeCountry(params.get('country')),
    topic: isTopic(category) ? category : DEFAULT_TOPIC,
    q: (params.get('q') ?? '').slice(0, MAX_QUERY_LENGTH),
  };
}

/** Serialise filters to a query string (without '?'); defaults are omitted. */
export function serializeFilters(filters: NewsFilters): string {
  const out = new URLSearchParams();
  const country = normalizeCountry(filters.country);
  if (country) out.set('country', country);
  if (filters.topic !== DEFAULT_TOPIC && isTopic(filters.topic)) out.set('category', filters.topic);
  const q = filters.q.replace(/\s+/g, ' ').trim();
  if (q) out.set('q', q);
  return out.toString();
}

/** href for /news with the given filters */
export function newsHref(filters: Partial<NewsFilters>): string {
  const qs = serializeFilters({ topic: DEFAULT_TOPIC, q: '', ...filters });
  return qs ? `/news?${qs}` : '/news';
}
