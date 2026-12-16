'use client';

import { ChangePill, Sparkline, cx } from '@/features/site/ui';
import type { CardModel } from './cards';

/** One thing KUBER read during the call (a tool call), filled in as its data arrives. */
export function VoiceCard({ card, className }: { card: CardModel; className?: string }) {
  return (
    <article
      className={cx(
        'voice-card-new rounded-[18px] bg-white p-4 shadow-soft-md ring-1 ring-site-hairline',
        className,
      )}
    >
      <h3 className="flex items-center gap-2 text-[14px] font-semibold text-site-ink">
        <span
          aria-hidden
          className={cx(
            'size-1.5 rounded-full',
            card.body.kind === 'pending'
              ? 'animate-pulse bg-site-tide'
              : card.body.kind === 'error'
                ? 'bg-site-coral'
                : 'bg-site-leaf',
          )}
        />
        {card.title}
      </h3>
      <CardBody card={card} />
      {(card.source || card.asOf) && card.body.kind !== 'pending' && (
        <p className="mt-3 text-[12px] text-site-ink-faint">
          {[card.source, card.asOf && `as of ${card.asOf}`].filter(Boolean).join(', ')}
        </p>
      )}
    </article>
  );
}

function CardBody({ card }: { card: CardModel }) {
  const b = card.body;
  switch (b.kind) {
    case 'pending':
      return (
        <div className="mt-3 space-y-2" aria-label="Reading">
          <span className="block h-3 w-3/4 animate-pulse rounded-full bg-site-tide-soft" />
          <span className="block h-3 w-1/2 animate-pulse rounded-full bg-site-tide-soft" />
        </div>
      );
    case 'error':
      return <p className="mt-2 text-[14px] text-site-coral">{b.message}</p>;
    case 'calc':
      return (
        <p className="mt-2 flex items-baseline justify-between gap-3">
          <span className="text-[14px] text-site-ink-muted">{b.expression}</span>
          <span className="tabular font-display text-[24px] text-site-ink">{b.value}</span>
        </p>
      );
    case 'quotes':
      return (
        <ul className="mt-2 divide-y divide-site-hairline">
          {b.rows.map((r) => (
            <li key={r.symbol} className="flex items-center justify-between gap-3 py-2">
              <span className="min-w-0">
                <span className="block text-[14px] font-semibold text-site-ink">{r.symbol}</span>
                <span className="block truncate text-[12.5px] text-site-ink-muted">{r.name}</span>
              </span>
              <span className="flex shrink-0 items-center gap-2">
                <span className="tabular text-[15px] text-site-ink">{r.price}</span>
                <ChangePill fraction={r.change === null ? null : r.change / 100} />
              </span>
            </li>
          ))}
        </ul>
      );
    case 'history':
      return (
        <div className="mt-2">
          <div className="flex items-baseline justify-between gap-3">
            <span className="text-[12.5px] text-site-ink-muted">{b.range}</span>
            <ChangePill fraction={b.change === null ? null : b.change / 100} />
          </div>
          {b.points.length > 1 && (
            <Sparkline
              values={b.points}
              height={56}
              fluid
              label={`${card.title} price path`}
              className="mt-2"
            />
          )}
          <Facts facts={b.facts} />
        </div>
      );
    case 'facts':
      return b.facts.length ? (
        <Facts facts={b.facts} />
      ) : (
        <p className="mt-2 text-[14px] text-site-ink-muted">Read, no headline figures to show.</p>
      );
  }
}

function Facts({ facts }: { facts: { label: string; value: string; note?: string }[] }) {
  if (!facts.length) return null;
  return (
    <dl className="mt-2 grid grid-cols-2 gap-x-4 gap-y-2">
      {facts.map((f) => (
        <div key={f.label} className="min-w-0">
          <dt className="truncate text-[12.5px] text-site-ink-muted">{f.label}</dt>
          <dd className="tabular text-[15px] text-site-ink">
            {f.value}
            {f.note && <span className="ml-1 text-[12px] text-site-ink-faint">{f.note}</span>}
          </dd>
        </div>
      ))}
    </dl>
  );
}
