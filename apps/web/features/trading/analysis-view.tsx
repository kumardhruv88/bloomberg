'use client';

import { SourceLink } from '@/features/ask/site-turn';
import { Button, cx, Spinner } from '@/features/site/ui';
import { streamAnalysis, type Analysis, type Effect, type Target } from '@/lib/api/trading';
import { useEffect, useMemo, useRef, useState } from 'react';
import { DESKS, newRun, reduceRun, type AnalysisRun, type StepStatus } from './analysis';
import { errorText, Panel, RuleList, VIEW, ViewPill } from './parts';

const STATUS: Record<StepStatus, string> = {
  waiting: 'Waiting for evidence',
  working: 'Thinking it through',
  done: 'Reported',
  failed: 'Could not finish',
};

/** The analyst team at work, then its report. Nothing runs until the reader asks for it. */
export function AnalysisView({
  target,
  title,
  currency,
  scrollTo = false,
}: {
  target: Target;
  title: string;
  currency: string;
  scrollTo?: boolean;
}) {
  const [run, setRun] = useState<AnalysisRun | null>(null);
  const abort = useRef<AbortController | null>(null);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (scrollTo) box.current?.scrollIntoView({ block: 'start', behavior: 'smooth' });
    return () => abort.current?.abort();
  }, [scrollTo]);

  const start = () => {
    abort.current?.abort();
    const ctl = new AbortController();
    abort.current = ctl;
    setRun(newRun());
    streamAnalysis(
      target,
      (e) => !ctl.signal.aborted && setRun((r) => reduceRun(r ?? newRun(), e)),
      ctl.signal,
    )
      .then(() => {
        if (!ctl.signal.aborted) setRun((r) => (r ? reduceRun(r, { event: 'done', data: {} }) : r));
      })
      .catch((err: unknown) => {
        if (!ctl.signal.aborted)
          setRun((r) => ({
            ...(r ?? newRun()),
            error: errorText(err, 'The analysts are unavailable right now.'),
          }));
      });
  };

  const busy = !!run && !run.result && !run.error;
  return (
    <div ref={box} className="scroll-mt-28">
      <Panel
        title={`Analysts on ${title}`}
        lede={
          run
            ? undefined
            : 'Four analysts study the business, its rivals, its finances and the politics and economy around it. A lead weighs both sides. It takes up to a minute.'
        }
        action={
          !busy && (
            <Button variant={run ? 'white' : 'ink'} size="sm" onClick={start}>
              {run?.error ? 'Try again' : run ? 'Refresh' : 'Run the analysis'}
            </Button>
          )
        }
      >
        {busy && <Progress run={run} />}
        {run?.error && (
          <p role="alert" className="text-[15px] text-site-coral">
            {run.error}
          </p>
        )}
        {run?.result && <Report a={run.result} currency={currency} />}
      </Panel>
    </div>
  );
}

function Progress({ run }: { run: AnalysisRun }) {
  const reading = run.sources.filter((s) => s.status === 'reading');
  return (
    <div>
      <ul className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4" aria-label="The analysts">
        {DESKS.map((d) => {
          const s = run.desks[d.key] ?? 'waiting';
          return (
            <li
              key={d.key}
              className={cx(
                'rounded-[16px] p-3.5 ring-1 transition-colors',
                s === 'working' ? 'bg-site-tint ring-site-leaf-line' : 'ring-site-hairline',
              )}
            >
              <p className="flex items-center justify-between text-[14px] font-semibold text-site-ink">
                {d.name}
                {s === 'working' && <Spinner className="text-site-leaf" />}
              </p>
              <p className="mt-0.5 text-[12.5px] text-site-ink-muted">{d.area}</p>
              <p
                className={cx(
                  'mt-2 text-[12.5px]',
                  s === 'failed' ? 'text-site-coral' : 'text-site-ink-muted',
                )}
              >
                {STATUS[s]}
              </p>
            </li>
          );
        })}
      </ul>
      <p role="status" className="mt-4 text-[14px] text-site-ink-muted">
        {run.lead === 'working'
          ? 'The lead is weighing both sides and checking every figure.'
          : reading.length
            ? `Reading ${run.sources.length - reading.length + 1} of ${run.sources.length}: ${reading[0]!.label}`
            : 'Evidence is in. The analysts are working.'}
      </p>
    </div>
  );
}

const EFFECT: Record<Effect, { glyph: string; label: string; cls: string }> = {
  helps: { glyph: '+', label: 'Helps', cls: 'bg-site-leaf-soft text-site-leaf' },
  hurts: { glyph: '−', label: 'Hurts', cls: 'bg-site-coral-soft text-site-coral' },
  unclear: { glyph: '?', label: 'Unclear', cls: 'bg-site-cloud text-site-ink-muted' },
};

function Report({ a, currency }: { a: Analysis; currency: string }) {
  const number = useMemo(() => new Map(a.citations.map((c, i) => [c.id, i + 1])), [a.citations]);
  const cite = (id: string) => {
    const n = number.get(id);
    const c = a.citations[(n ?? 0) - 1];
    if (!n || !c) return null;
    return (
      <a
        href={`#an-${id}`}
        title={c.label}
        className="ml-1 rounded-[5px] bg-site-tint px-1.5 text-[11.5px] text-site-tide"
      >
        {n}
      </a>
    );
  };
  const lowered = a.view && a.price_view && a.view !== a.price_view;
  return (
    <article>
      <div className="flex flex-wrap items-center gap-3">
        {a.view && <ViewPill view={a.view} />}
        <p className="font-serif text-[clamp(20px,2.4vw,26px)] leading-snug text-site-ink">
          {a.headline}
        </p>
      </div>
      <p className="mt-3 max-w-[72ch] text-[16px] leading-[1.65] text-site-ink">{a.thesis}</p>
      {a.view && a.view_reason && (
        <p className="mt-3 max-w-[72ch] text-[14px] text-site-ink-muted">
          {lowered && a.price_view ? `Prices alone said ${VIEW[a.price_view].label}. ` : ''}
          {a.view_reason}
        </p>
      )}
      <div className="mt-6 grid gap-5 md:grid-cols-2">
        {(
          [
            ['The case for', a.for, 'helps'],
            ['The case against', a.against, 'hurts'],
          ] as const
        ).map(([title, items, effect]) => (
          <div key={title} className="rounded-[18px] p-4 ring-1 ring-site-hairline sm:p-5">
            <h3 className="text-[15px] font-semibold text-site-ink">{title}</h3>
            <ul className="mt-3 space-y-2.5">
              {items.map((i) => (
                <li
                  key={i.text}
                  className="flex gap-2.5 text-[14.5px] leading-relaxed text-site-ink"
                >
                  <Mark effect={effect} />
                  <span>
                    {i.text}
                    {cite(i.cite)}
                  </span>
                </li>
              ))}
              {!items.length && (
                <li className="text-[14px] text-site-ink-muted">Nothing the sources support.</li>
              )}
            </ul>
          </div>
        ))}
      </div>
      {a.timing && (
        <div className="mt-6 grid gap-6 rounded-[18px] bg-site-tint p-4 sm:grid-cols-2 sm:p-5">
          <RuleList
            title="When the rules would buy: all of these"
            rules={a.timing.enter}
            currency={currency}
            met="true now"
            unmet="not true now"
          />
          <RuleList
            title="When the rules would sell: any of these"
            rules={a.timing.leave}
            currency={currency}
            met="true now"
            unmet="not true now"
          />
        </div>
      )}
      {(a.decides || a.watch.length > 0) && (
        <div className="mt-6">
          <h3 className="text-[15px] font-semibold text-site-ink">What decides it from here</h3>
          {a.decides && <p className="mt-1.5 text-[15px] text-site-ink">{a.decides}</p>}
          <ul className="mt-2 list-disc space-y-1.5 pl-5 text-[14.5px] text-site-ink-muted">
            {a.watch.map((w) => (
              <li key={w}>{w}</li>
            ))}
          </ul>
        </div>
      )}
      <h3 className="mt-7 text-[15px] font-semibold text-site-ink">What each analyst found</h3>
      <div className="mt-2 divide-y divide-site-hairline border-y border-site-hairline">
        {a.desks.map((d) => (
          <details key={d.desk} className="group">
            <summary className="flex min-h-[52px] cursor-pointer list-none items-center justify-between gap-3 py-2 text-[15px] text-site-ink">
              <span className="font-medium">{d.title}</span>
              <span className="flex items-center gap-3 text-[13px] text-site-ink-muted">
                {d.stance != null && stanceText(d.stance)}
                <span aria-hidden className="transition-transform group-open:rotate-45">
                  +
                </span>
              </span>
            </summary>
            <div className="pb-5">
              {d.summary && (
                <p className="max-w-[72ch] text-[14.5px] leading-relaxed text-site-ink">
                  {d.summary}
                </p>
              )}
              <ul className="mt-3 space-y-2.5">
                {d.points.map((p) => (
                  <li
                    key={p.text}
                    className="flex gap-2.5 text-[14px] leading-relaxed text-site-ink-muted"
                  >
                    <Mark effect={p.effect} />
                    <span>
                      {p.text}
                      {cite(p.cite)}
                    </span>
                  </li>
                ))}
              </ul>
              {d.unknown.length > 0 && (
                <p className="mt-3 text-[13.5px] text-site-ink-muted">
                  Could not establish: {d.unknown.join('; ')}
                </p>
              )}
            </div>
          </details>
        ))}
      </div>
      {a.missing_desks.length > 0 && (
        <p className="mt-3 text-[14px] text-site-gold">
          No report from: {a.missing_desks.join(', ')}. Read the rest with that gap in mind.
        </p>
      )}
      <h3 className="mt-6 text-[15px] font-semibold text-site-ink">Sources</h3>
      <ol className="mt-2 space-y-1.5 text-[13px] text-site-ink-muted">
        {a.citations.map((c, i) => (
          <li key={c.id} id={`an-${c.id}`} className="flex scroll-mt-28 gap-2">
            <span className="w-5 shrink-0 text-right tabular-nums">{i + 1}.</span>
            <span className="min-w-0 break-words">
              {c.label}
              {c.source && `, ${c.source}`}
              {c.as_of && `, ${c.as_of.slice(0, 10)}`}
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
      <p className="mt-4 text-[12.5px] leading-relaxed text-site-ink-muted">
        Studied {new Date(a.studied_at).toLocaleString()}. Written by AI from the sources above.
        Figures not found in a source are removed, but a source can still be wrong or misread. Not
        investment advice.
      </p>
    </article>
  );
}

function Mark({ effect }: { effect: Effect }) {
  const e = EFFECT[effect];
  return (
    <span
      title={e.label}
      className={cx(
        'mt-0.5 grid size-[20px] shrink-0 place-items-center rounded-full text-[13px] font-semibold',
        e.cls,
      )}
    >
      <span aria-hidden>{e.glyph}</span>
      <span className="sr-only">{e.label}: </span>
    </span>
  );
}

function stanceText(s: number): string {
  if (s >= 1.5) return 'Clearly good';
  if (s >= 0.5) return 'Leans good';
  if (s > -0.5) return 'Mixed';
  if (s > -1.5) return 'Leans bad';
  return 'Clearly bad';
}
