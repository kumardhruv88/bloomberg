import type { ReactNode } from 'react';
import { Container, cx, PageHeader } from '@/features/site/ui';

/**
 * Reading layout for the trust pages: a header, an "on this page" list that stays in view on
 * wide screens, and a comfortable measure for the text.
 */
export function ProsePage({
  eyebrow,
  title,
  lede,
  toc,
  children,
}: {
  eyebrow: string;
  title: string;
  lede: string;
  toc?: readonly { id: string; label: string }[];
  children: ReactNode;
}) {
  return (
    <>
      <PageHeader eyebrow={eyebrow} title={title} lede={lede} />
      <Container size="nav" className="pb-24">
        <div
          className={cx(
            'mt-10 grid grid-cols-[minmax(0,1fr)] gap-10',
            toc && 'lg:grid-cols-[minmax(0,14rem)_minmax(0,1fr)]',
          )}
        >
          {toc && (
            <nav
              aria-label="On this page"
              className="lg:sticky lg:top-[calc(var(--site-header-space)+16px)] lg:self-start"
            >
              <p className="text-[12.5px] font-medium text-site-ink-faint">On this page</p>
              <ol className="mt-3 space-y-1 border-l border-site-hairline">
                {toc.map((t) => (
                  <li key={t.id}>
                    <a
                      href={`#${t.id}`}
                      className="-ml-px block border-l border-transparent py-1 pl-4 text-[14px] text-site-ink-muted transition-colors hover:border-site-leaf hover:text-site-ink focus-visible:outline-2 focus-visible:outline-site-tide"
                    >
                      {t.label}
                    </a>
                  </li>
                ))}
              </ol>
            </nav>
          )}
          <article className="min-w-0 max-w-[72ch]">{children}</article>
        </div>
      </Container>
    </>
  );
}

export function ProseSection({
  id,
  title,
  children,
}: {
  id: string;
  title: string;
  children: ReactNode;
}) {
  return (
    <section id={id} aria-labelledby={`${id}-h`} className="scroll-mt-32 pb-12">
      <h2
        id={`${id}-h`}
        className="font-serif text-[clamp(24px,2.6vw,32px)] leading-tight text-site-ink"
      >
        {title}
      </h2>
      <div className="mt-4 space-y-4 text-[16px] leading-[1.75] text-site-ink-muted [&_strong]:font-semibold [&_strong]:text-site-ink">
        {children}
      </div>
    </section>
  );
}

/** A plain table inside prose. */
export function ProseTable({
  caption,
  head,
  rows,
}: {
  caption: string;
  head: readonly string[];
  rows: readonly (readonly ReactNode[])[];
}) {
  return (
    <div className="overflow-x-auto rounded-[18px] border border-site-hairline bg-white">
      <table className="w-full min-w-[520px] border-separate border-spacing-0 text-[14px]">
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr>
            {head.map((h) => (
              <th
                key={h}
                scope="col"
                className="border-b border-site-hairline px-4 py-2.5 text-left text-[12.5px] font-medium text-site-ink-faint"
              >
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i} className="group">
              {r.map((c, j) => (
                <td
                  key={j}
                  className={cx(
                    'border-b border-site-hairline/70 px-4 py-2.5 align-top leading-snug group-last:border-0',
                    j === 0 ? 'text-site-ink' : 'text-site-ink-muted',
                  )}
                >
                  {c}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
