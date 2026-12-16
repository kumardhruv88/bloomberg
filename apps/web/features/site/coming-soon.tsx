import type { Metadata } from 'next';
import type { CSSProperties } from 'react';
import { ROUTES, type RouteKey } from './routes';
import { ButtonLink, Card, Container, PageHeader } from './ui';

/**
 * Placeholder for a planned route (docs/21 §5), so every nav and footer link resolves.
 * Honest by design: it says the page isn't built yet, what it will hold, and where to go now.
 * Replace the route's page.tsx and set `live: true` in routes.ts when the real page ships.
 */

export function comingSoonMetadata(key: RouteKey): Metadata {
  const r = ROUTES[key];
  return {
    title: r.label,
    description: r.summary,
    // Thin pages stay out of search results until they have content.
    robots: { index: false, follow: true },
  };
}

const NOW: { key: RouteKey; blurb: string }[] = [
  { key: 'countries', blurb: 'Growth, inflation, debt, jobs and governance for 217 economies.' },
  { key: 'news', blurb: 'Economic and business headlines from every country.' },
];

export function ComingSoon({ route }: { route: RouteKey }) {
  const r = ROUTES[route];
  const planned = 'planned' in r ? r.planned : [];
  return (
    <>
      <PageHeader
        eyebrow="Being built"
        live={false}
        title={r.title}
        lede={r.summary}
        actions={
          <>
            <ButtonLink href="/countries" arrow>
              Explore countries
            </ButtonLink>
            <ButtonLink href="/terminal" variant="white">
              Open terminal
            </ButtonLink>
          </>
        }
      />
      <Container size="content" className="pt-[clamp(32px,5vw,56px)]">
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
          <Card variant="light" padding="lg" data-reveal>
            <h2 className="text-[clamp(25px,2.6vw,32px)] leading-[1.08] text-site-ink">
              What this page will show
            </h2>
            <ul className="mt-6 space-y-4">
              {planned.map((p, i) => (
                <li
                  key={p}
                  data-reveal
                  style={{ '--i': i + 1 } as CSSProperties}
                  className="flex gap-3.5 text-[15px] leading-[1.55] text-site-ink-muted"
                >
                  <span
                    aria-hidden
                    className="mt-[9px] h-1.5 w-1.5 shrink-0 rounded-full bg-site-sage-deep"
                  />
                  {p}
                </li>
              ))}
            </ul>
            <p className="mt-8 border-t border-site-hairline pt-5 text-[13px] leading-relaxed text-site-ink-faint">
              Every number will carry its source and date. Not investment advice.
            </p>
          </Card>
          <div className="flex flex-col gap-3">
            {NOW.map((n, i) => {
              const live = ROUTES[n.key];
              return (
                <Card
                  key={n.key}
                  href={live.href}
                  interactive
                  data-reveal
                  style={{ '--i': i + 1 } as CSSProperties}
                  className="group flex min-h-[150px] flex-col"
                >
                  <p className="text-[13px] text-site-ink-faint">Available now</p>
                  <p className="mt-auto font-serif text-[23px] leading-tight text-site-ink">
                    {live.label}
                  </p>
                  <p className="mt-1 text-[14px] leading-snug text-site-ink-muted">{n.blurb}</p>
                </Card>
              );
            })}
          </div>
        </div>
      </Container>
    </>
  );
}
