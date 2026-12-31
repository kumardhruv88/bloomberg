'use client';

import { AnswerBody, citationTitle } from '@/features/ask/answer-view';
import { SourceLink, terminalHref } from '@/features/ask/site-turn';
import { cx } from '@/features/site/ui';
import type { AdvisorResult, Stance } from '@/lib/api/advisor';
import type { AskCitation } from '@/lib/api/ask';
import Link from 'next/link';
import { useState } from 'react';
import { SEAT_NAME } from './desk';

/** The advisor's report, laid out as a catalogue: verdict, figures, reasoning, plan, risks. */

const STANCE: Record<Exclude<Stance, 'not_applicable'>, { label: string; className: string }> = {
  positive: { label: 'Leaning positive', className: 'bg-site-leaf-soft text-site-leaf' },
  neutral: { label: 'Balanced', className: 'bg-site-tide-soft text-site-tide' },
  cautious: { label: 'Cautious', className: 'bg-site-gold-soft text-site-gold' },
  negative: { label: 'Leaning negative', className: 'bg-site-coral-soft text-site-coral' },
};

/** Donut colours, in the site palette, distinct enough side by side. */
export const SLICE_COLOURS = [
  '#16884a',
  '#2c6a8c',
  '#c97a1f',
  '#a9dcf2',
  '#0e1110',
  '#a6dcb8',
  '#e0362b',
  '#939c97',
];

export function AdvisorReportView({
  question,
  result,
  onFollowUp,
}: {
  question: string;
  result: AdvisorResult;
  onFollowUp: (q: string) => void;
}) {
  const r = result.report;
  const cites = result.citations;
  const numbers = new Map(cites.map((c, i) => [c.id, i + 1]));
  const byId = new Map(cites.map((c) => [c.id, c]));
  const body = (text: string, className: string) => (
    <AnswerBody
      answer={text}
      citations={cites}
      className={className}
      renderCite={(c, n) => <Cite citation={c} n={n} />}
    />
  );
  const stance = r.stance !== 'not_applicable' ? STANCE[r.stance] : null;
  const hasPlan = r.allocation.length > 0 || r.actions.length > 0;

  return (
    <article aria-labelledby="advisor-headline" className="voice-card-new">
      {/* Verdict */}
      <div className="rounded-[28px] bg-white/90 p-6 shadow-soft-lg ring-1 ring-site-hairline backdrop-blur sm:p-8">
        <p className="text-[14px] text-site-ink-muted">{question}</p>
        <div className="mt-3 flex flex-wrap items-start gap-3">
          <h2
            id="advisor-headline"
            className="max-w-[24ch] flex-1 font-display text-[clamp(28px,3.4vw,42px)] leading-[1.08] text-site-ink [text-wrap:balance]"
          >
            {r.headline || 'KUBER’s view'}
          </h2>
          {stance && (
            <span
              className={cx(
                'mt-2 rounded-full px-3 py-1 text-[13px] font-semibold',
                stance.className,
              )}
            >
              {stance.label}
            </span>
          )}
        </div>
        {r.summary &&
          body(r.summary, 'mt-4 max-w-[68ch] space-y-3 text-[17px] leading-[1.65] text-site-ink')}
        {!result.refused && (
          <p className="mt-5 text-[13px] text-site-ink-faint">
            {result.team.length > 0 &&
              `Researched by ${result.team.map((t) => SEAT_NAME[t] ?? t).join(', ')}. `}
            {result.tool_calls > 0 && `${result.tool_calls} data lookups. `}
            {result.cached && 'Saved from a run in the last 15 minutes. '}
            Not investment advice.
          </p>
        )}
      </div>

      {/* Figures */}
      {r.cards.length > 0 && (
        <ul
          className={cx('mt-4 grid gap-3 sm:grid-cols-2', r.cards.length >= 3 && 'lg:grid-cols-4')}
          aria-label="Key figures"
        >
          {r.cards.map((c, i) => {
            const cite = byId.get(c.cite.replace(/[[\]\s]/g, ''));
            return (
              <li
                key={`${c.label}-${i}`}
                className="flex flex-col rounded-[22px] bg-white/85 p-5 ring-1 ring-site-hairline"
              >
                <span className="text-[13px] font-medium text-site-ink-muted">{c.label}</span>
                <span className="mt-1.5 font-display text-[clamp(26px,2.4vw,32px)] leading-none text-site-ink tabular-nums">
                  {c.value}
                  {cite && <Cite citation={cite} n={numbers.get(cite.id)!} />}
                </span>
                {c.note && (
                  <span className="mt-2 text-[13.5px] leading-snug text-site-ink-muted">
                    {c.note}
                  </span>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {/* Reasoning and plan */}
      {(r.sections.length > 0 || hasPlan) && (
        <div
          className={cx(
            'mt-4 grid gap-4',
            hasPlan && 'lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]',
          )}
        >
          {r.sections.length > 0 && (
            <div className="space-y-3">
              {r.sections.map((s, i) => (
                <section
                  key={`${s.title}-${i}`}
                  className="rounded-[22px] bg-white/85 p-5 ring-1 ring-site-hairline sm:p-6"
                >
                  <h3 className="font-display text-[21px] leading-tight text-site-ink">
                    {s.title}
                  </h3>
                  {body(s.body, 'mt-2 space-y-2 text-[15.5px] leading-[1.65] text-site-ink')}
                </section>
              ))}
            </div>
          )}
          {hasPlan && (
            <div className="space-y-3">
              {r.allocation.length > 0 && <Allocation slices={r.allocation} />}
              {r.actions.length > 0 && <Actions items={r.actions} />}
            </div>
          )}
        </div>
      )}

      {/* Risks */}
      {r.risks.length > 0 && (
        <section className="mt-4 rounded-[22px] bg-site-gold-soft p-5 ring-1 ring-site-gold/20 sm:p-6">
          <h3 className="font-display text-[21px] text-site-ink">What could go wrong</h3>
          <ul className="mt-3 grid gap-2 sm:grid-cols-3">
            {r.risks.map((risk, i) => (
              <li
                key={i}
                className="rounded-[16px] bg-white/70 px-4 py-3 text-[14.5px] leading-snug text-site-ink"
              >
                {body(risk, '')}
              </li>
            ))}
          </ul>
        </section>
      )}

      {result.unsupported.length > 0 && (
        <p className="mt-4 rounded-[14px] bg-site-coral-soft px-4 py-3 text-[14px] text-site-ink">
          These figures could not be matched to KUBER data, so treat them with care:{' '}
          {result.unsupported.join(', ')}.
        </p>
      )}

      {/* Follow-ups */}
      {r.follow_ups.length > 0 && (
        <div className="mt-6">
          <h3 className="text-[14px] font-semibold text-site-ink-muted">Ask next</h3>
          <div className="mt-2 flex flex-wrap gap-2">
            {r.follow_ups.map((q) => (
              <button
                key={q}
                onClick={() => onFollowUp(q)}
                className="rounded-full bg-white px-4 py-2 text-left text-[14.5px] text-site-ink ring-1 ring-site-hairline-strong transition-colors hover:text-site-tide hover:ring-site-tide"
              >
                {q}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Sources */}
      {cites.length > 0 && (
        <section className="mt-8" aria-labelledby="advisor-sources">
          <h3 id="advisor-sources" className="text-[14px] font-semibold text-site-ink-muted">
            Sources
          </h3>
          <ol className="mt-2 grid gap-x-6 gap-y-1 text-[13px] text-site-ink-muted sm:grid-cols-2">
            {cites.map((c, i) => (
              <li key={c.id} id={`adv-src-${c.id}`} className="flex gap-2">
                <span className="w-4 shrink-0 text-right tabular-nums">{i + 1}.</span>
                <span>
                  {citationTitle(c)}
                  {c.command && (
                    <>
                      {', '}
                      <Link href={terminalHref(c.command)} className="link-slide text-site-tide">
                        {c.command.startsWith('/') ? 'open the page' : 'open in terminal'}
                      </Link>
                    </>
                  )}
                  {c.url && (
                    <>
                      {', '}
                      <SourceLink url={c.url} />
                    </>
                  )}
                </span>
              </li>
            ))}
          </ol>
        </section>
      )}
    </article>
  );
}

function Cite({ citation, n }: { citation: AskCitation; n: number }) {
  return (
    <sup className="mx-0.5 align-super font-sans">
      <a
        href={`#adv-src-${citation.id}`}
        title={citationTitle(citation)}
        aria-label={`Source ${n}: ${citationTitle(citation)}`}
        className="rounded-[4px] bg-site-tide-soft px-1 text-[11px] font-semibold text-site-tide no-underline hover:bg-site-tide hover:text-white"
      >
        {n}
      </a>
    </sup>
  );
}

/** SVG arc path for a donut slice from angle a0 to a1 (radians, 0 at 12 o'clock). */
export function arcPath(a0: number, a1: number, r: number, inner: number, c = 60): string {
  const p = (a: number, rad: number) =>
    `${(c + rad * Math.sin(a)).toFixed(2)} ${(c - rad * Math.cos(a)).toFixed(2)}`;
  const large = a1 - a0 > Math.PI ? 1 : 0;
  return `M${p(a0, r)}A${r} ${r} 0 ${large} 1 ${p(a1, r)}L${p(a1, inner)}A${inner} ${inner} 0 ${large} 0 ${p(a0, inner)}Z`;
}

function Allocation({ slices }: { slices: { asset: string; weight: number }[] }) {
  const [hover, setHover] = useState<number | null>(null);
  const total = slices.reduce((s, x) => s + x.weight, 0) || 1;
  let angle = 0;
  const arcs = slices.map((s, i) => {
    const a0 = angle;
    // A whole circle cannot be one arc; leave a hair's gap so a single 100% slice still draws.
    angle += Math.min((s.weight / total) * Math.PI * 2, Math.PI * 2 - 0.0001);
    return { ...s, i, d: arcPath(a0 + 0.012, angle - 0.012, 56, 36) };
  });
  const shown = hover !== null ? slices[hover] : null;
  return (
    <section className="rounded-[22px] bg-white/85 p-5 ring-1 ring-site-hairline sm:p-6">
      <h3 className="font-display text-[21px] text-site-ink">A mix to consider</h3>
      <div className="mt-4 flex items-center gap-5">
        <svg
          viewBox="0 0 120 120"
          className="size-[136px] shrink-0"
          role="img"
          aria-label={slices
            .map((s) => `${s.asset} ${Math.round((s.weight / total) * 100)}%`)
            .join(', ')}
        >
          {arcs.map((a) => (
            <path
              key={a.i}
              d={a.d}
              fill={SLICE_COLOURS[a.i % SLICE_COLOURS.length]}
              opacity={hover === null || hover === a.i ? 1 : 0.35}
              onMouseEnter={() => setHover(a.i)}
              onMouseLeave={() => setHover(null)}
              className="transition-opacity"
            />
          ))}
          <text
            x="60"
            y="58"
            textAnchor="middle"
            className="fill-site-ink font-display text-[17px]"
          >
            {shown ? `${Math.round((shown.weight / total) * 100)}%` : '100%'}
          </text>
          <text x="60" y="73" textAnchor="middle" className="fill-site-ink-faint text-[8.5px]">
            {shown ? shown.asset.slice(0, 16) : 'of your money'}
          </text>
        </svg>
        <ul className="min-w-0 flex-1 space-y-1.5">
          {slices.map((s, i) => (
            <li
              key={s.asset}
              onMouseEnter={() => setHover(i)}
              onMouseLeave={() => setHover(null)}
              className="flex items-center gap-2 text-[14px]"
            >
              <span
                aria-hidden
                className="size-2.5 shrink-0 rounded-full"
                style={{ background: SLICE_COLOURS[i % SLICE_COLOURS.length] }}
              />
              <span className="min-w-0 flex-1 truncate text-site-ink">{s.asset}</span>
              <span className="text-site-ink-muted tabular-nums">
                {Math.round((s.weight / total) * 100)}%
              </span>
            </li>
          ))}
        </ul>
      </div>
      <p className="mt-3 text-[12.5px] text-site-ink-faint">
        A starting point shaped by your profile, not a recommendation to buy anything.
      </p>
    </section>
  );
}

function Actions({ items }: { items: string[] }) {
  const [done, setDone] = useState<Set<number>>(() => new Set());
  return (
    <section className="rounded-[22px] bg-site-leaf-soft p-5 ring-1 ring-site-leaf-line/60 sm:p-6">
      <h3 className="font-display text-[21px] text-site-ink">Next steps</h3>
      <ul className="mt-3 space-y-2">
        {items.map((a, i) => (
          <li key={i}>
            <label className="flex cursor-pointer gap-3 rounded-[14px] bg-white/80 px-3.5 py-3 text-[14.5px] leading-snug text-site-ink">
              <input
                type="checkbox"
                checked={done.has(i)}
                onChange={() =>
                  setDone((s) => {
                    const n = new Set(s);
                    if (n.has(i)) n.delete(i);
                    else n.add(i);
                    return n;
                  })
                }
                className="mt-0.5 size-4 shrink-0 accent-site-leaf"
              />
              <span className={cx(done.has(i) && 'text-site-ink-faint line-through')}>{a}</span>
            </label>
          </li>
        ))}
      </ul>
    </section>
  );
}
