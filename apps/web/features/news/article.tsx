'use client';

import { useState } from 'react';
import type { ApiArticle } from '@/lib/api/site';
import { flagUrl } from './data';
import { fullTime, relativeTime } from './time';

/* ------------------------------------------------------------------ helpers */

const CATEGORY_LABELS: Record<string, string> = {
  top: 'Top story',
  business: 'Business',
  technology: 'Technology',
  politics: 'Politics',
  science: 'Science',
  world: 'World',
  environment: 'Environment',
  health: 'Health',
  general: 'Markets',
  forex: 'Forex',
  crypto: 'Crypto',
  merger: 'M&A',
  domestic: 'National',
  entertainment: 'Culture',
  sports: 'Sport',
  lifestyle: 'Life',
  education: 'Education',
  tourism: 'Travel',
  food: 'Food',
  crime: 'Crime',
  other: 'News',
};

export function categoryLabel(a: ApiArticle): string {
  const cat = a.categories.find((c) => c !== 'top') ?? a.categories[0];
  if (!cat) return a.provider === 'finnhub' ? 'Markets' : 'News';
  return CATEGORY_LABELS[cat] ?? cat.charAt(0).toUpperCase() + cat.slice(1);
}

/** strip stray HTML and boilerplate from feed descriptions */
export function cleanDek(text: string | null, max = 280): string {
  if (!text) return '';
  const t = text
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .trim();
  return t.length > max ? `${t.slice(0, max).replace(/\s+\S*$/, '')}…` : t;
}

export const linkProps = { target: '_blank', rel: 'noopener noreferrer' } as const;

/** Stretched title link: the whole card opens the story; underline slides in on hover. */
const TITLE_LINK =
  'link-slide outline-none after:absolute after:inset-0 after:z-[1] after:rounded-[inherit] focus-visible:after:ring-2 focus-visible:after:ring-site-leaf';

/* ------------------------------------------------------------ feature card (§4.4) */

/** pointer-following light, written as CSS vars (fine pointers only) */
function trackLight(e: React.PointerEvent<HTMLElement>) {
  if (e.pointerType !== 'mouse') return;
  const r = e.currentTarget.getBoundingClientRect();
  e.currentTarget.style.setProperty('--gx', `${e.clientX - r.left}px`);
  e.currentTarget.style.setProperty('--gy', `${e.clientY - r.top}px`);
}

/**
 * Light feature card: translucent white, card shadow, 4px lift, a green light that follows
 * the pointer and a go-line that grows along the foot on hover.
 */
function FeatureCard({
  children,
  className = '',
  radius = 'rounded-panel',
}: {
  children: React.ReactNode;
  className?: string;
  radius?: string;
}) {
  return (
    <article
      onPointerMove={trackLight}
      className={`group relative isolate overflow-hidden border border-white/90 bg-white/[0.84] shadow-card transition-[translate,box-shadow] duration-200 ease-settle hover:-translate-y-1 hover:shadow-card-hover focus-within:-translate-y-1 focus-within:shadow-card-hover before:pointer-events-none before:absolute before:inset-0 before:z-[2] before:bg-[radial-gradient(260px_circle_at_var(--gx,50%)_var(--gy,0%),rgba(79,214,114,0.16),transparent_65%)] before:opacity-0 before:transition-opacity before:duration-300 hover:before:opacity-100 ${radius} ${className}`}
    >
      {children}
      <span
        aria-hidden
        className="bg-go-line pointer-events-none absolute inset-x-0 bottom-0 z-[2] h-0.5 origin-left scale-x-0 transition-transform duration-600 ease-out-expo group-hover:scale-x-100 group-focus-within:scale-x-100"
      />
    </article>
  );
}

/* ------------------------------------------------------------ atoms */

/** <img> that reports load failure so the card can fall back to its no-image layout */
function useImage(src: string | null) {
  const [failed, setFailed] = useState(false);
  return { show: Boolean(src) && !failed, onError: () => setFailed(true) };
}

export function SourceMark({ article, size = 16 }: { article: ApiArticle; size?: number }) {
  const [failed, setFailed] = useState(false);
  if (article.source_icon && !failed) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={article.source_icon}
        alt=""
        width={size}
        height={size}
        loading="lazy"
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className="shrink-0 rounded-full bg-site-surface object-contain ring-1 ring-site-hairline"
        style={{ width: size, height: size }}
      />
    );
  }
  return (
    <span
      aria-hidden
      className="grid shrink-0 place-items-center rounded-full bg-site-sage-soft font-serif text-[9px] leading-none font-semibold text-site-sage-ink"
      style={{ width: size, height: size }}
    >
      {article.source.charAt(0).toUpperCase() || '·'}
    </span>
  );
}

export function Flags({
  codes,
  names,
  max = 3,
}: {
  codes: string[];
  names?: Map<string, string>;
  max?: number;
}) {
  const valid = codes.filter((c) => /^[a-z]{2}$/i.test(c));
  if (!valid.length) return null;
  return (
    <span className="inline-flex items-center gap-1">
      {valid.slice(0, max).map((c) => {
        const name = names?.get(c.toLowerCase()) ?? c.toUpperCase();
        return (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            key={c}
            src={flagUrl(c, 20)}
            alt={name}
            title={name}
            width={16}
            height={12}
            loading="lazy"
            className="h-3 w-4 rounded-[3px] object-cover ring-1 ring-black/5"
          />
        );
      })}
      {valid.length > max && <span>+{valid.length - max}</span>}
    </span>
  );
}

/** the source, as the card's mono eyebrow (§7.4) */
function SourceEyebrow({ article }: { article: ApiArticle }) {
  return (
    <span className="flex min-w-0 items-center gap-2">
      <SourceMark article={article} />
      <span className="eyebrow truncate text-[0.66rem] text-site-leaf-deep">{article.source}</span>
    </span>
  );
}

/** time, topic and countries under the headline */
export function Byline({
  article,
  names,
  className = '',
}: {
  article: ApiArticle;
  names?: Map<string, string>;
  className?: string;
}) {
  return (
    <div
      className={`flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-1 text-[0.8rem] text-site-ink-faint ${className}`}
    >
      <time
        dateTime={article.published_at}
        title={fullTime(article.published_at)}
        className="tabular"
      >
        {relativeTime(article.published_at)}
      </time>
      <span className="rounded-full bg-site-sage-soft px-2 py-0.5 text-[0.72rem] text-site-sage-ink">
        {categoryLabel(article)}
      </span>
      <Flags codes={article.countries} names={names} />
    </div>
  );
}

function Media({ article, className }: { article: ApiArticle; className: string }) {
  const img = useImage(article.image);
  if (!img.show) return null;
  return (
    <div className={`overflow-hidden bg-site-tint ${className}`}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={article.image!}
        alt=""
        loading="lazy"
        referrerPolicy="no-referrer"
        onError={img.onError}
        className="h-full w-full object-cover transition-transform duration-700 ease-out-expo group-hover:scale-[1.04]"
      />
    </div>
  );
}

/* ------------------------------------------------------------ story layouts */

type StoryProps = { article: ApiArticle; names?: Map<string, string> };

/** The one big story: a large rounded card, image beside the headline on wide screens. */
export function LeadStory({ article, names }: StoryProps) {
  const img = useImage(article.image);
  const dek = cleanDek(article.description, 300);
  return (
    <FeatureCard
      radius="rounded-card"
      className={img.show ? 'md:grid md:grid-cols-[1.15fr_1fr]' : ''}
    >
      {img.show ? (
        <div className="relative aspect-[16/10] overflow-hidden bg-site-tint md:aspect-auto md:min-h-[380px]">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={article.image!}
            alt=""
            referrerPolicy="no-referrer"
            onError={img.onError}
            className="absolute inset-0 h-full w-full object-cover transition-transform duration-[1200ms] ease-out-expo group-hover:scale-[1.03]"
          />
        </div>
      ) : (
        <div className="bg-go-line h-1.5" aria-hidden />
      )}
      <div className="flex flex-col p-6 sm:p-8">
        <SourceEyebrow article={article} />
        <h2
          className={`mt-4 font-serif leading-[1.08] text-site-ink text-balance ${
            img.show ? 'text-[1.85rem] sm:text-[2.35rem]' : 'text-[2.1rem] sm:text-[3rem]'
          }`}
        >
          <a href={article.url} {...linkProps} className={TITLE_LINK}>
            {article.title}
          </a>
        </h2>
        {dek && (
          <p className="mt-4 max-w-[60ch] text-[1.02rem] leading-[1.7] text-site-ink-muted">
            {dek}
          </p>
        )}
        <Byline article={article} names={names} className="relative z-[3] mt-auto pt-6" />
      </div>
    </FeatureCard>
  );
}

export function SecondaryStory({ article, names }: StoryProps) {
  const dek = cleanDek(article.description, 150);
  return (
    <FeatureCard className="flex flex-col">
      <Media article={article} className="aspect-[16/10]" />
      <div className="flex flex-1 flex-col p-5">
        <SourceEyebrow article={article} />
        <h3 className="mt-3 font-serif text-[1.18rem] leading-snug text-site-ink text-pretty">
          <a href={article.url} {...linkProps} className={TITLE_LINK}>
            {article.title}
          </a>
        </h3>
        {dek && (
          <p className="mt-2 line-clamp-3 text-sm leading-[1.65] text-site-ink-muted">{dek}</p>
        )}
        <Byline article={article} names={names} className="relative z-[3] mt-auto pt-4" />
      </div>
    </FeatureCard>
  );
}

/** dense river item: text left, small rounded thumbnail right, hairline between rows */
export function ListStory({ article, names }: StoryProps) {
  const dek = cleanDek(article.description, 200);
  return (
    <article className="group relative -mx-3 rounded-tile px-3 py-5 transition-colors duration-200 hover:bg-site-paper">
      <div className="flex gap-4 sm:gap-6">
        <div className="min-w-0 flex-1">
          <SourceEyebrow article={article} />
          <h3 className="mt-2 font-serif text-[1.08rem] leading-snug text-site-ink text-pretty sm:text-[1.2rem]">
            <a href={article.url} {...linkProps} className={TITLE_LINK}>
              {article.title}
            </a>
          </h3>
          {dek && (
            <p className="mt-1.5 line-clamp-2 hidden text-sm leading-[1.65] text-site-ink-muted sm:block">
              {dek}
            </p>
          )}
          <Byline article={article} names={names} className="relative z-[3] mt-2.5" />
        </div>
        <Media article={article} className="h-20 w-24 shrink-0 rounded-[14px] sm:h-24 sm:w-36" />
      </div>
    </article>
  );
}

/** headline-only row for compact embeds */
export function CompactStory({
  article,
  names,
  showImage = true,
}: StoryProps & { showImage?: boolean }) {
  return (
    <article className="group relative py-3.5">
      <div className="flex gap-3">
        <div className="min-w-0 flex-1">
          <SourceEyebrow article={article} />
          <h3 className="mt-1.5 font-serif text-[1rem] leading-snug text-site-ink">
            <a href={article.url} {...linkProps} className={TITLE_LINK}>
              {article.title}
            </a>
          </h3>
          <Byline article={article} names={names} className="relative z-[3] mt-1.5" />
        </div>
        {showImage && <Media article={article} className="h-16 w-16 shrink-0 rounded-xl" />}
      </div>
    </article>
  );
}

/** card for grid embeds (homepage / country pages) */
export function CardStory({ article, names }: StoryProps) {
  const img = useImage(article.image);
  const dek = cleanDek(article.description, 140);
  return (
    <FeatureCard className="flex h-full flex-col">
      {img.show ? (
        <div className="aspect-[16/9] overflow-hidden bg-site-tint">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={article.image!}
            alt=""
            loading="lazy"
            referrerPolicy="no-referrer"
            onError={img.onError}
            className="h-full w-full object-cover transition-transform duration-700 ease-out-expo group-hover:scale-[1.04]"
          />
        </div>
      ) : (
        <div className="bg-go-line h-1" aria-hidden />
      )}
      <div className="flex flex-1 flex-col p-5">
        <SourceEyebrow article={article} />
        <h3 className="mt-3 font-serif text-[1.1rem] leading-snug text-site-ink text-pretty">
          <a href={article.url} {...linkProps} className={TITLE_LINK}>
            {article.title}
          </a>
        </h3>
        {dek && !img.show && (
          <p className="mt-2 line-clamp-3 text-sm leading-[1.65] text-site-ink-muted">{dek}</p>
        )}
        <Byline article={article} names={names} className="relative z-[3] mt-auto pt-4" />
      </div>
    </FeatureCard>
  );
}

/* ------------------------------------------------------------ skeletons (§4.11: final shape) */

export function Bar({ className }: { className: string }) {
  return <div className={`skeleton rounded-md ${className}`} />;
}

/** one sr-only announcement per loading region; the shapes themselves are aria-hidden */
export function LoadingNote({ label = 'Loading headlines' }: { label?: string }) {
  return (
    <span role="status" className="sr-only">
      {label}
    </span>
  );
}

const SK_CARD = 'overflow-hidden border border-white/90 bg-white/[0.84] shadow-card';

export function LeadSkeleton() {
  return (
    <div aria-hidden className={`${SK_CARD} rounded-card md:grid md:grid-cols-[1.15fr_1fr]`}>
      <Bar className="aspect-[16/10] w-full rounded-none md:aspect-auto md:min-h-[380px]" />
      <div className="p-6 sm:p-8">
        <Bar className="h-3 w-28" />
        <Bar className="mt-5 h-8 w-11/12" />
        <Bar className="mt-2 h-8 w-2/3" />
        <Bar className="mt-6 h-4 w-full" />
        <Bar className="mt-2 h-4 w-4/5" />
        <Bar className="mt-8 h-3 w-40" />
      </div>
    </div>
  );
}

export function SecondarySkeleton() {
  return (
    <div aria-hidden className={`${SK_CARD} rounded-panel`}>
      <Bar className="aspect-[16/10] w-full rounded-none" />
      <div className="p-5">
        <Bar className="h-3 w-24" />
        <Bar className="mt-4 h-5 w-full" />
        <Bar className="mt-1.5 h-5 w-3/4" />
        <Bar className="mt-5 h-3 w-32" />
      </div>
    </div>
  );
}

export function RowSkeleton({ thumb = true }: { thumb?: boolean }) {
  return (
    <div aria-hidden className="flex gap-4 py-5">
      <div className="flex-1">
        <Bar className="h-3 w-24" />
        <Bar className="mt-3 h-5 w-full" />
        <Bar className="mt-1.5 h-5 w-2/3" />
        <Bar className="mt-3 h-3 w-40" />
      </div>
      {thumb && <Bar className="h-20 w-24 shrink-0 rounded-[14px] sm:h-24 sm:w-36" />}
    </div>
  );
}

export function CardSkeleton() {
  return (
    <div aria-hidden className={`${SK_CARD} rounded-panel`}>
      <Bar className="aspect-[16/9] w-full rounded-none" />
      <div className="p-5">
        <Bar className="h-3 w-24" />
        <Bar className="mt-4 h-5 w-full" />
        <Bar className="mt-1.5 h-5 w-3/4" />
        <Bar className="mt-5 h-3 w-32" />
      </div>
    </div>
  );
}

/* ------------------------------------------------------------ notices */

export function NewsNotice({
  title,
  body,
  action,
  compact = false,
}: {
  title: string;
  body?: string;
  action?: React.ReactNode;
  compact?: boolean;
}) {
  return (
    <div
      role="status"
      className={`border border-white/90 bg-white/[0.84] text-center shadow-card ${
        compact ? 'rounded-panel px-5 py-7' : 'rounded-card px-6 py-16'
      }`}
    >
      <span
        aria-hidden
        className="mx-auto mb-4 grid h-10 w-10 place-items-center rounded-full bg-site-sage-soft text-site-sage-deep"
      >
        <svg viewBox="0 0 20 20" className="h-5 w-5">
          <path
            d="M4 5.5h9.5a2 2 0 0 1 2 2V15a1.5 1.5 0 0 1-3 0V5.5M4 5.5V14a2.5 2.5 0 0 0 2.5 2.5H15M7 9h3.5M7 12h3.5"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.4"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </span>
      <p className={`font-serif text-site-ink ${compact ? 'text-lg' : 'text-2xl'}`}>{title}</p>
      {body && (
        <p
          className={`mx-auto mt-2 max-w-md leading-[1.7] text-site-ink-muted ${compact ? 'text-sm' : 'text-[0.95rem]'}`}
        >
          {body}
        </p>
      )}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}
