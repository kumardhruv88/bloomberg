'use client';

import type { PanelState } from '@kuber/core';
import type { ApiMeta } from '@/lib/api/client';
import type { ApiNewsArticle, MarketNewsTopic, NewsTopic } from '@/lib/api/terminal';
import { useEffect, useMemo, useRef, useState } from 'react';
import { formatAsOf, matchesQuery, moveCursor, timeAgo } from '../data/company';
import {
  useCompanyAvailability,
  useCompanyNews,
  useMarketNews,
  useNews,
} from '../data/company-hooks';
import { useDataMode } from '../data/mode';
import { useTerminal } from '../store';
import { TopView as SampleHeadlines } from './info';
import { useSecurityView } from './security-view';
import { SectionLabel, ViewFooter, ViewLoading, ViewMessage, ViewShell } from './ui';

const errorText = (err: unknown) => (err instanceof Error ? err.message : String(err));

// ── Shared pieces ─────────────────────────────────────────────────────────────

const COUNTRIES = [
  { key: '', label: 'All countries' },
  { key: 'US', label: 'United States' },
  { key: 'IN', label: 'India' },
  { key: 'GB', label: 'United Kingdom' },
  { key: 'CN', label: 'China' },
  { key: 'JP', label: 'Japan' },
  { key: 'DE', label: 'Germany' },
  { key: 'FR', label: 'France' },
  { key: 'CA', label: 'Canada' },
  { key: 'AU', label: 'Australia' },
  { key: 'BR', label: 'Brazil' },
  { key: 'KR', label: 'South Korea' },
  { key: 'SG', label: 'Singapore' },
  { key: 'HK', label: 'Hong Kong' },
  { key: 'AE', label: 'UAE' },
  { key: 'SA', label: 'Saudi Arabia' },
  { key: 'ZA', label: 'South Africa' },
  { key: 'MX', label: 'Mexico' },
] as const;

const NEWS_TOPICS: { key: NewsTopic; label: string }[] = [
  { key: 'business', label: 'Business' },
  { key: 'top', label: 'Top stories' },
  { key: 'world', label: 'World' },
  { key: 'politics', label: 'Politics' },
  { key: 'technology', label: 'Technology' },
  { key: 'science', label: 'Science' },
  { key: 'health', label: 'Health' },
  { key: 'environment', label: 'Environment' },
];

function Chip({
  active,
  onClick,
  children,
  title,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
  title?: string;
}) {
  return (
    <button
      role="tab"
      aria-selected={active}
      title={title}
      onClick={onClick}
      className={`rounded-sm px-2 py-0.5 text-[0.6875rem] font-semibold ${
        active ? 'bg-ink-900 text-white' : 'text-text-2 hover:bg-surface-2'
      }`}
    >
      {children}
    </button>
  );
}

function CountrySelect({
  value,
  onChange,
  disabled,
}: {
  value: string;
  onChange: (v: string) => void;
  disabled?: boolean;
}) {
  return (
    <select
      value={value}
      disabled={disabled}
      onChange={(e) => onChange(e.target.value)}
      aria-label="Country"
      title={disabled ? 'Country filter applies to NewsData feeds' : 'Country'}
      className="rounded-sm border border-line bg-surface px-1 py-0.5 text-[0.6875rem] disabled:opacity-40"
    >
      {COUNTRIES.map((c) => (
        <option key={c.key} value={c.key}>
          {c.label}
        </option>
      ))}
    </select>
  );
}

function Toolbar({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-1.5 border-b border-line px-3 py-1.5">
      {children}
    </div>
  );
}

function FilterInput({
  value,
  onChange,
  placeholder = 'Filter headlines',
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
}) {
  return (
    <input
      value={value}
      onChange={(e) => onChange(e.target.value)}
      placeholder={placeholder}
      aria-label={placeholder}
      className="w-40 rounded-sm border border-line bg-surface px-1.5 py-0.5 font-mono text-[0.6875rem] outline-none focus:border-amber-500"
    />
  );
}

const openArticle = (a: ApiNewsArticle) => window.open(a.url, '_blank', 'noopener,noreferrer');

/**
 * Keyboard-driven headline list: ↑/↓ (or j/k) move, Enter or o opens the story,
 * the selected story shows its summary. Click opens in a new tab.
 */
function NewsList({
  articles,
  showSource = true,
  emptyText = 'No headlines.',
}: {
  articles: ApiNewsArticle[];
  showSource?: boolean;
  emptyText?: string;
}) {
  const [cursor, setCursor] = useState(-1);
  const listRef = useRef<HTMLUListElement>(null);
  const now = new Date();

  useEffect(() => setCursor(-1), [articles]);
  useEffect(() => {
    if (cursor < 0) return;
    listRef.current
      ?.querySelector<HTMLElement>(`[data-row="${cursor}"]`)
      ?.scrollIntoView({ block: 'nearest' });
  }, [cursor]);

  if (articles.length === 0) return <ViewMessage>{emptyText}</ViewMessage>;

  function onKeyDown(e: React.KeyboardEvent) {
    const step = { ArrowDown: 1, j: 1, ArrowUp: -1, k: -1, PageDown: 10, PageUp: -10 }[e.key];
    if (step !== undefined) {
      e.preventDefault();
      setCursor((c) => moveCursor(c, step, articles.length));
    } else if (e.key === 'Home' || e.key === 'End') {
      e.preventDefault();
      setCursor(e.key === 'Home' ? 0 : articles.length - 1);
    } else if ((e.key === 'Enter' || e.key === 'o') && cursor >= 0) {
      e.preventDefault();
      openArticle(articles[cursor]!);
    }
  }

  return (
    <ul
      ref={listRef}
      tabIndex={0}
      onKeyDown={onKeyDown}
      aria-label="Headlines (arrow keys to move, Enter to open)"
      className="divide-y divide-line outline-none focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-amber-500"
    >
      {articles.map((a, i) => {
        const selected = i === cursor;
        const tag = a.categories[0] ?? a.keywords[0];
        return (
          <li key={a.id + a.url} data-row={i}>
            <a
              href={a.url}
              target="_blank"
              rel="noopener noreferrer"
              onMouseEnter={() => setCursor(i)}
              onFocus={() => setCursor(i)}
              className={`block px-3 py-1 ${selected ? 'bg-amber-50' : 'hover:bg-amber-50'}`}
            >
              <div className="flex items-baseline gap-3">
                <time
                  dateTime={a.published_at}
                  title={a.published_at}
                  className="tabular w-11 shrink-0 font-mono text-[0.6875rem] text-text-3"
                >
                  {timeAgo(a.published_at, now)}
                </time>
                {showSource && (
                  <span className="w-24 shrink-0 truncate text-[0.625rem] font-semibold uppercase tracking-[0.06em] text-blue-600">
                    {a.source}
                  </span>
                )}
                <span
                  className={`min-w-0 flex-1 text-[0.8125rem] leading-5 text-text ${selected ? 'font-semibold' : 'truncate'}`}
                >
                  {a.title}
                </span>
                {tag && (
                  <span className="hidden shrink-0 rounded-sm bg-surface-2 px-1 font-mono text-[0.5625rem] uppercase text-text-3 lg:inline">
                    {tag}
                  </span>
                )}
              </div>
              {selected && a.description && (
                <p className="ml-14 mt-0.5 line-clamp-3 max-w-3xl text-[0.75rem] leading-5 text-text-2">
                  {a.description}
                </p>
              )}
            </a>
          </li>
        );
      })}
    </ul>
  );
}

function NewsFooter({ meta, count, note }: { meta?: ApiMeta; count: number; note?: string }) {
  return (
    <ViewFooter
      source={meta?.source}
      asOf={formatAsOf(meta?.as_of)}
      note={[`${count} stories`, note, meta?.note].filter(Boolean).join(' · ')}
    />
  );
}

/** Loading / error states for a news query; null when data is ready. */
function queryFallback(q: { isLoading: boolean; error: unknown; data?: unknown }) {
  if (q.isLoading && !q.data) return <ViewLoading />;
  if (q.error && !q.data)
    return <ViewMessage tone="error">Could not load news: {errorText(q.error)}</ViewMessage>;
  return null;
}

function useSampleMode() {
  return useDataMode((s) => s.mode) === 'sample';
}

// ── TOP: top headlines ────────────────────────────────────────────────────────

type Feed =
  | { key: string; label: string; kind: 'market'; value: MarketNewsTopic }
  | { key: string; label: string; kind: 'news'; value: NewsTopic };

const TOP_FEEDS: Feed[] = [
  { key: 'markets', label: 'Markets', kind: 'market', value: 'general' },
  { key: 'business', label: 'Business', kind: 'news', value: 'business' },
  { key: 'world', label: 'World', kind: 'news', value: 'world' },
  { key: 'politics', label: 'Politics', kind: 'news', value: 'politics' },
  { key: 'tech', label: 'Tech', kind: 'news', value: 'technology' },
  { key: 'mna', label: 'M&A', kind: 'market', value: 'merger' },
  { key: 'fx', label: 'FX', kind: 'market', value: 'forex' },
  { key: 'crypto', label: 'Crypto', kind: 'market', value: 'crypto' },
];

function argCountry(panel: PanelState): string {
  const c = (panel.args.country ?? '').toUpperCase();
  return COUNTRIES.some((x) => x.key === c) ? c : '';
}

/** One feed: Finnhub market news, or a NewsData topic (+ country, + query). Only one is fetched. */
function useFeed(feed: Feed, country: string, q?: string) {
  const isMarket = feed.kind === 'market';
  const market = useMarketNews(isMarket ? feed.value : 'general', isMarket);
  const news = useNews(
    isMarket ? {} : { category: feed.value, ...(country ? { country } : {}), ...(q ? { q } : {}) },
    !isMarket,
  );
  if (feed.kind === 'market')
    return { query: market, articles: market.data?.data ?? [], meta: market.data?.meta };
  return { query: news, articles: news.data?.data.articles ?? [], meta: news.data?.meta };
}

export function TopView({ panel }: { panel: PanelState }) {
  const sample = useSampleMode();
  const initial = TOP_FEEDS.find((f) => f.key === panel.args.topic?.toLowerCase()) ?? TOP_FEEDS[0]!;
  const [feed, setFeed] = useState<Feed>(initial);
  const [country, setCountry] = useState(argCountry(panel));
  const [filter, setFilter] = useState('');
  // Country only applies to NewsData feeds; picking one switches a market feed to Business.
  const active = country && feed.kind === 'market' ? TOP_FEEDS[1]! : feed;
  const { query, articles, meta } = useFeed(active, country);
  const shown = useMemo(() => articles.filter((a) => matchesQuery(a, filter)), [articles, filter]);

  if (sample) return <SampleHeadlines />;
  return (
    <ViewShell
      footer={<NewsFooter meta={meta} count={shown.length} note="↑/↓ move · Enter opens" />}
    >
      <Toolbar>
        <div className="flex flex-wrap gap-0.5" role="tablist" aria-label="Feed">
          {TOP_FEEDS.map((f) => (
            <Chip key={f.key} active={active.key === f.key} onClick={() => setFeed(f)}>
              {f.label}
            </Chip>
          ))}
        </div>
        <div className="ml-auto flex items-center gap-1.5">
          <CountrySelect value={country} onChange={setCountry} />
          <FilterInput value={filter} onChange={setFilter} />
        </div>
      </Toolbar>
      {queryFallback(query) ?? (
        <NewsList
          articles={shown}
          emptyText={filter ? 'No headlines match the filter.' : 'No headlines right now.'}
        />
      )}
    </ViewShell>
  );
}

// ── N: news search ────────────────────────────────────────────────────────────

export function NView({ panel }: { panel: PanelState }) {
  const sample = useSampleMode();
  const initialQ = panel.args.q?.replace(/[_+]/g, ' ') ?? '';
  const [draft, setDraft] = useState(initialQ);
  const [q, setQ] = useState(initialQ);
  const [topic, setTopic] = useState<NewsTopic | ''>(
    (NEWS_TOPICS.find((t) => t.key === panel.args.topic)?.key ?? '') as NewsTopic | '',
  );
  const [country, setCountry] = useState(argCountry(panel));
  const inputRef = useRef<HTMLInputElement>(null);
  const res = useNews({
    ...(q ? { q } : {}),
    ...(topic ? { category: topic } : {}),
    ...(country ? { country } : {}),
  });
  const isFocused = useTerminal((s) => s.workspace.focused === panel.id);

  useEffect(() => {
    if (isFocused && !initialQ) inputRef.current?.focus();
  }, []);

  if (sample) return <SampleHeadlines />;
  const articles = res.data?.data.articles ?? [];
  const total = res.data?.data.total;
  return (
    <ViewShell
      footer={
        <NewsFooter
          meta={res.data?.meta}
          count={articles.length}
          note={total != null ? `${total.toLocaleString()} matches` : undefined}
        />
      }
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          setQ(draft.trim());
        }}
        className="flex flex-wrap items-center gap-1.5 border-b border-line px-3 py-1.5"
        role="search"
      >
        <input
          ref={inputRef}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              setDraft('');
              setQ('');
            }
          }}
          placeholder="Search news — e.g. inflation, Nvidia, rate cut"
          aria-label="Search news"
          className="min-w-[14rem] flex-1 rounded-sm border border-line bg-surface px-2 py-1 font-mono text-[0.75rem] outline-none focus:border-amber-500"
        />
        <select
          value={topic}
          onChange={(e) => setTopic(e.target.value as NewsTopic | '')}
          aria-label="Topic"
          className="rounded-sm border border-line bg-surface px-1 py-0.5 text-[0.6875rem]"
        >
          <option value="">All topics</option>
          {NEWS_TOPICS.map((t) => (
            <option key={t.key} value={t.key}>
              {t.label}
            </option>
          ))}
        </select>
        <CountrySelect value={country} onChange={setCountry} />
        <button
          type="submit"
          className="rounded-sm bg-ink-900 px-2.5 py-1 text-[0.6875rem] font-semibold text-white hover:opacity-90"
        >
          Search
        </button>
      </form>
      {q && (
        <div className="border-b border-line bg-surface-2 px-3 py-1 font-mono text-[0.6875rem] text-text-2">
          Results for <span className="font-semibold text-text">&ldquo;{q}&rdquo;</span>
          {topic && <> · {NEWS_TOPICS.find((t) => t.key === topic)?.label}</>}
          {country && <> · {COUNTRIES.find((c) => c.key === country)?.label}</>}
          <button
            onClick={() => (setQ(''), setDraft(''))}
            className="ml-2 text-blue-600 hover:underline"
          >
            clear
          </button>
        </div>
      )}
      {queryFallback(res) ?? (
        <NewsList
          articles={articles}
          emptyText={q ? `No recent stories match "${q}".` : 'No headlines right now.'}
        />
      )}
    </ViewShell>
  );
}

// ── NI: news by topic or industry ─────────────────────────────────────────────

interface Topic {
  key: string;
  label: string;
  group: 'Markets' | 'Topics' | 'Industries';
  feed: Feed;
  q?: string;
}

const mk = (key: string, label: string, value: MarketNewsTopic): Topic => ({
  key,
  label,
  group: 'Markets',
  feed: { key, label, kind: 'market', value },
});
const cat = (key: string, label: string, value: NewsTopic): Topic => ({
  key,
  label,
  group: 'Topics',
  feed: { key, label, kind: 'news', value },
});
const ind = (key: string, label: string, q: string): Topic => ({
  key,
  label,
  group: 'Industries',
  feed: { key, label, kind: 'news', value: 'business' },
  q,
});

const NI_TOPICS: Topic[] = [
  mk('markets', 'Markets', 'general'),
  mk('mna', 'Mergers & acquisitions', 'merger'),
  mk('fx', 'Currencies', 'forex'),
  mk('crypto', 'Crypto', 'crypto'),
  cat('economy', 'Business & economy', 'business'),
  cat('politics', 'Politics & policy', 'politics'),
  cat('tech', 'Technology', 'technology'),
  cat('science', 'Science', 'science'),
  cat('health', 'Health', 'health'),
  cat('climate', 'Environment & climate', 'environment'),
  ind('banks', 'Banks & lenders', 'banks'),
  ind('semis', 'Semiconductors', 'semiconductor'),
  ind('ai', 'Artificial intelligence', 'artificial intelligence'),
  ind('energy', 'Oil & gas', 'oil'),
  ind('autos', 'Autos & EVs', 'automaker'),
  ind('pharma', 'Pharma & biotech', 'pharmaceutical'),
  ind('realestate', 'Real estate', 'real estate'),
  ind('retail', 'Retail & consumer', 'retail'),
  ind('telecom', 'Telecom', 'telecom'),
  ind('airlines', 'Airlines & travel', 'airline'),
  ind('mining', 'Metals & mining', 'mining'),
  ind('insurance', 'Insurance', 'insurance'),
];

export function NiView({ panel }: { panel: PanelState }) {
  const sample = useSampleMode();
  const [topic, setTopic] = useState<Topic>(
    NI_TOPICS.find((t) => t.key === panel.args.topic?.toLowerCase()) ?? NI_TOPICS[0]!,
  );
  const [country, setCountry] = useState(argCountry(panel));
  const { query, articles, meta } = useFeed(topic.feed, country, topic.q);
  const groups = ['Markets', 'Topics', 'Industries'] as const;

  if (sample) return <SampleHeadlines />;
  return (
    <ViewShell
      footer={
        <NewsFooter
          meta={meta}
          count={articles.length}
          note={`${topic.label}${topic.feed.kind === 'market' && country ? ' (country filter n/a)' : ''}`}
        />
      }
    >
      <div className="grid min-h-full grid-cols-[11rem_1fr]">
        <nav aria-label="Topics" className="border-r border-line">
          <div className="border-b border-line px-2 py-1.5">
            <CountrySelect value={country} onChange={setCountry} />
          </div>
          {groups.map((g) => (
            <div key={g}>
              <SectionLabel>{g}</SectionLabel>
              <ul className="px-1 text-[0.75rem]">
                {NI_TOPICS.filter((t) => t.group === g).map((t) => (
                  <li key={t.key}>
                    <button
                      onClick={() => setTopic(t)}
                      aria-pressed={topic.key === t.key}
                      className={`w-full truncate rounded-sm px-2 py-0.5 text-left ${
                        topic.key === t.key
                          ? 'bg-ink-900 font-semibold text-white'
                          : 'hover:bg-amber-50'
                      }`}
                    >
                      {t.label}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </nav>
        <div className="min-w-0">
          {queryFallback(query) ?? (
            <NewsList articles={articles} emptyText={`No recent ${topic.label} headlines.`} />
          )}
        </div>
      </div>
    </ViewShell>
  );
}

// ── CN: company news ──────────────────────────────────────────────────────────

const WINDOWS = [
  { days: 7, label: '1W' },
  { days: 30, label: '1M' },
  { days: 90, label: '3M' },
  { days: 365, label: '1Y' },
] as const;

/** Stories per day across the window: a quick read of news flow and spikes. */
function NewsVolume({ articles, days }: { articles: ApiNewsArticle[]; days: number }) {
  const buckets = useMemo(() => {
    const n = Math.min(days, 90);
    const end = new Date();
    const counts = new Map<string, number>();
    for (const a of articles) {
      const d = a.published_at.slice(0, 10);
      counts.set(d, (counts.get(d) ?? 0) + 1);
    }
    return Array.from({ length: n }, (_, i) => {
      const d = new Date(end);
      d.setUTCDate(d.getUTCDate() - (n - 1 - i));
      const key = d.toISOString().slice(0, 10);
      return { day: key, count: counts.get(key) ?? 0 };
    });
  }, [articles, days]);
  const max = Math.max(1, ...buckets.map((b) => b.count));
  return (
    <div className="border-b border-line px-3 py-1.5">
      <div className="mb-0.5 flex justify-between font-mono text-[0.5625rem] uppercase tracking-[0.06em] text-text-3">
        <span>Stories per day</span>
        <span>peak {max}</span>
      </div>
      <div className="flex h-8 items-end gap-px" aria-hidden>
        {buckets.map((b) => (
          <div
            key={b.day}
            title={`${b.day}: ${b.count}`}
            className={`flex-1 rounded-t-[1px] ${b.count ? 'bg-blue-600/70' : 'bg-line'}`}
            style={{ height: `${Math.max(b.count ? 8 : 4, (b.count / max) * 100)}%` }}
          />
        ))}
      </div>
    </div>
  );
}

export function CnView({ panel }: { panel: PanelState }) {
  const { info, fallback } = useSecurityView(panel);
  const avail = useCompanyAvailability(info);
  const [days, setDays] = useState(30);
  const [filter, setFilter] = useState('');
  const res = useCompanyNews(info, days);
  const articles = useMemo(() => res.data?.data ?? [], [res.data]);
  const shown = useMemo(() => articles.filter((a) => matchesQuery(a, filter)), [articles, filter]);
  const sources = useMemo(() => {
    const c = new Map<string, number>();
    for (const a of articles) c.set(a.source, (c.get(a.source) ?? 0) + 1);
    return [...c.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4);
  }, [articles]);

  if (fallback || !info) return fallback;
  if (avail.reason) return <ViewMessage>{avail.reason}</ViewMessage>;
  return (
    <ViewShell
      footer={
        <NewsFooter meta={res.data?.meta} count={shown.length} note="↑/↓ move · Enter opens" />
      }
    >
      <Toolbar>
        <span className="font-mono text-[0.75rem] font-semibold text-text">{info.display}</span>
        <span className="truncate text-[0.6875rem] text-text-3">{info.name}</span>
        <div className="flex gap-0.5" role="tablist" aria-label="Window">
          {WINDOWS.map((w) => (
            <Chip key={w.days} active={days === w.days} onClick={() => setDays(w.days)}>
              {w.label}
            </Chip>
          ))}
        </div>
        <div className="ml-auto flex items-center gap-2">
          {sources.length > 0 && (
            <span className="hidden font-mono text-[0.625rem] text-text-3 xl:inline">
              {sources.map(([s, n]) => `${s} ${n}`).join(' · ')}
            </span>
          )}
          <FilterInput value={filter} onChange={setFilter} />
        </div>
      </Toolbar>
      {queryFallback(res) ?? (
        <>
          <NewsVolume articles={articles} days={days} />
          <NewsList
            articles={shown}
            emptyText={
              filter
                ? 'No headlines match the filter.'
                : `No ${info.display} headlines in the last ${days} days.`
            }
          />
        </>
      )}
    </ViewShell>
  );
}
