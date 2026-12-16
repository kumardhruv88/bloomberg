'use client';

import { useId, useRef, useState } from 'react';
import type { ApiArticle, MarketNewsCategory } from '@/lib/api/site';
import { linkProps, SourceMark } from './article';
import { isUnavailable, useMarketNews } from './data';
import { fullTime, relativeTime } from './time';

/** shimmer on the dark card: keep the sheen, swap the base colour */
const DARK_SK = { backgroundColor: 'rgba(255,255,255,0.1)' } as const;

const TABS: { id: MarketNewsCategory; label: string }[] = [
  { id: 'general', label: 'General' },
  { id: 'forex', label: 'Forex' },
  { id: 'crypto', label: 'Crypto' },
  { id: 'merger', label: 'M&A' },
];

function WireRow({ article }: { article: ApiArticle }) {
  return (
    <li>
      <a
        href={article.url}
        {...linkProps}
        className="group block rounded-[14px] border border-white/10 bg-white/[0.07] px-4 py-3 transition-[background-color,translate] duration-200 ease-settle hover:-translate-y-0.5 hover:bg-white/[0.13] focus-visible:outline-site-go"
      >
        <span className="block font-serif text-[0.98rem] leading-snug text-white">
          <span className="link-slide">{article.title}</span>
        </span>
        <span className="mt-2 flex items-center gap-2 text-[0.75rem] text-white/55">
          <SourceMark article={article} size={14} />
          <span className="truncate text-white/75">{article.source}</span>
          <time
            dateTime={article.published_at}
            title={fullTime(article.published_at)}
            className="tabular ml-auto shrink-0"
          >
            {relativeTime(article.published_at)}
          </time>
        </span>
      </a>
    </li>
  );
}

/** Finnhub market headlines in four tabs, for the /news right rail. */
export function MarketsWire({ limit = 7 }: { limit?: number }) {
  const [tab, setTab] = useState<MarketNewsCategory>('general');
  const q = useMarketNews(tab);
  const id = useId();
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);

  const onKeyDown = (e: React.KeyboardEvent, i: number) => {
    const dir = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    if (!dir) return;
    e.preventDefault();
    const next = (i + dir + TABS.length) % TABS.length;
    setTab(TABS[next]!.id);
    tabRefs.current[next]?.focus();
  };

  const items = (q.data ?? []).slice(0, limit);

  return (
    <section
      aria-labelledby={`${id}-h`}
      className="bg-forest relative isolate overflow-hidden rounded-card p-5 shadow-card sm:p-6"
    >
      {/* slow drifting light (§4.4 sage-dark live card) */}
      <div
        aria-hidden
        className="pointer-events-none absolute -inset-1/4 -z-10 bg-[radial-gradient(30%_30%_at_50%_50%,rgba(255,255,255,0.12),transparent_70%)] motion-safe:animate-[wire-drift_14s_ease-in-out_infinite_alternate]"
      />
      <style>{`@keyframes wire-drift{from{transform:translate(-18%,-8%)}to{transform:translate(18%,10%)}}`}</style>
      <header className="relative flex items-center justify-between gap-3">
        <h2 id={`${id}-h`} className="text-[1.5rem] leading-none text-white">
          Markets wire
        </h2>
        <span className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/10 px-3 py-1 text-[0.75rem] text-white/85">
          <i className="dot-live" aria-hidden />
          Live via Finnhub
        </span>
      </header>

      <div
        role="tablist"
        aria-label="Market news"
        className="relative mt-5 flex gap-1 rounded-[14px] border border-white/10 bg-white/10 p-[5px]"
      >
        {TABS.map((t, i) => {
          const selected = t.id === tab;
          return (
            <button
              key={t.id}
              ref={(el) => {
                tabRefs.current[i] = el;
              }}
              role="tab"
              id={`${id}-tab-${t.id}`}
              aria-selected={selected}
              aria-controls={`${id}-panel`}
              tabIndex={selected ? 0 : -1}
              onClick={() => setTab(t.id)}
              onKeyDown={(e) => onKeyDown(e, i)}
              className={`h-[38px] flex-1 rounded-[10px] px-2 text-[0.84rem] whitespace-nowrap transition-[background-color,color,box-shadow] duration-200 ease-out-expo ${
                selected
                  ? 'bg-white font-medium text-site-ink shadow-btn'
                  : 'text-white/70 hover:bg-white/10 hover:text-white'
              }`}
            >
              {t.label}
            </button>
          );
        })}
      </div>

      <div
        id={`${id}-panel`}
        role="tabpanel"
        aria-labelledby={`${id}-tab-${tab}`}
        aria-busy={q.isPending}
        className="relative mt-4"
      >
        {q.isPending ? (
          <>
            <span role="status" className="sr-only">
              Loading market headlines
            </span>
            <ul className="flex flex-col gap-2" aria-hidden>
              {Array.from({ length: 5 }, (_, i) => (
                <li
                  key={i}
                  className="rounded-[14px] border border-white/10 bg-white/[0.07] px-4 py-3"
                >
                  <div className="h-4 w-11/12 skeleton rounded" style={DARK_SK} />
                  <div className="mt-1.5 h-4 w-2/3 skeleton rounded" style={DARK_SK} />
                  <div className="mt-3 h-3 w-24 skeleton rounded" style={DARK_SK} />
                </li>
              ))}
            </ul>
          </>
        ) : q.isError ? (
          <div role="status" className="rounded-[14px] bg-white/[0.07] px-4 py-8 text-center">
            <p className="font-serif text-lg text-white">The wire is quiet right now</p>
            <p className="mt-1.5 text-sm leading-[1.6] text-white/65">
              {isUnavailable(q.error)
                ? 'Market headlines are briefly unavailable. They’ll be back shortly.'
                : 'Market headlines didn’t load. Switch tabs or try again in a minute.'}
            </p>
          </div>
        ) : items.length === 0 ? (
          <p className="rounded-[14px] bg-white/[0.07] px-4 py-8 text-center text-sm text-white/65">
            Nothing on the wire in this section yet.
          </p>
        ) : (
          <ul className="flex flex-col gap-2">
            {items.map((a) => (
              <WireRow key={a.id} article={a} />
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
