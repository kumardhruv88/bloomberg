'use client';

import type { AskCitation } from '@/lib/api/ask';
import { Fragment, type ReactNode } from 'react';
import { parseAnswer, type Inline } from './answer';

/** Renders an answer's paragraphs and lists; how a citation looks is up to the caller. */
export function AnswerBody({
  answer,
  citations,
  renderCite,
  className,
}: {
  answer: string;
  citations: AskCitation[];
  renderCite: (citation: AskCitation, n: number) => ReactNode;
  className?: string;
}) {
  const numbers = new Map(citations.map((c, i) => [c.id, i + 1]));
  const byId = new Map(citations.map((c) => [c.id, c]));

  const inline = (parts: Inline[]) =>
    parts.map((p, i) => {
      if (p.kind === 'bold') return <strong key={i}>{p.text}</strong>;
      if (p.kind === 'text') return <Fragment key={i}>{p.text}</Fragment>;
      const c = byId.get(p.id);
      // A marker for a result that was never produced is dropped rather than shown as a link.
      return c ? <Fragment key={i}>{renderCite(c, numbers.get(p.id)!)}</Fragment> : null;
    });

  return (
    <div className={className}>
      {parseAnswer(answer).map((b, i) =>
        b.kind === 'p' ? (
          <p key={i}>{inline(b.parts)}</p>
        ) : b.ordered ? (
          <ol key={i} className="list-decimal pl-5">
            {b.items.map((it, j) => (
              <li key={j}>{inline(it)}</li>
            ))}
          </ol>
        ) : (
          <ul key={i} className="list-disc pl-5">
            {b.items.map((it, j) => (
              <li key={j}>{inline(it)}</li>
            ))}
          </ul>
        ),
      )}
    </div>
  );
}

export function citationTitle(c: AskCitation): string {
  return [c.label, c.source, c.as_of ? `as of ${c.as_of.slice(0, 10)}` : null]
    .filter(Boolean)
    .join(' · ');
}
