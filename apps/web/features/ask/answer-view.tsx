'use client';

import type { AskCitation } from '@/lib/api/ask';
import { Fragment, type ReactNode } from 'react';
import { parseAnswer, type Inline } from './answer';

/** Renders an answer's paragraphs, lists and tables; how a citation looks is up to the caller. */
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
      if (p.kind === 'italic') return <em key={i}>{p.text}</em>;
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
        ) : b.kind === 'table' ? (
          // Wide tables scroll inside the answer, so the page never does.
          <div key={i} tabIndex={0} role="region" aria-label="Table" className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-[0.94em] leading-snug">
              <thead>
                <tr className="border-b border-current/25">
                  {b.head.map((c, j) => (
                    <th
                      key={j}
                      scope="col"
                      className="py-2 pr-5 align-bottom font-semibold last:pr-0"
                    >
                      {inline(c)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {b.rows.map((r, j) => (
                  <tr key={j} className="border-b border-current/10 last:border-0">
                    {r.map((c, k) => (
                      <td
                        key={k}
                        className="min-w-[6.5rem] py-2 pr-5 align-top tabular-nums last:pr-0"
                      >
                        {inline(c)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : b.ordered ? (
          <ol key={i} start={b.start} className="list-decimal pl-5">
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
