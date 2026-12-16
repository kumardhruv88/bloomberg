import type { CSSProperties } from 'react';
import { ROUTES, type RouteKey } from '@/features/site/routes';
import { ButtonLink, Card, Container, PageHeader } from '@/features/site/ui';

/**
 * Interim homepage. Step 1 of the build plan (docs/21 §5) replaces it with the full home: globe
 * hero, market tape, world map, movers and headlines. Until then it routes readers to what exists.
 */

const ENTRIES: RouteKey[] = [
  'countries',
  'housing',
  'rates',
  'trade',
  'invest',
  'markets',
  'news',
  'tools',
];

export default function HomePage() {
  return (
    <>
      <PageHeader
        eyebrow="217 economies · official sources"
        live={false}
        title="Judge any country on the numbers."
        lede="Growth, inflation, house prices, interest rates, trade, markets and news for every economy, joined up per country, with the source beside every number."
        actions={
          <>
            <ButtonLink href="/countries" size="lg" arrow>
              Explore countries
            </ButtonLink>
            <ButtonLink href="/terminal" size="lg" variant="white">
              Open terminal
            </ButtonLink>
          </>
        }
      />
      <Container size="content" className="pt-[clamp(32px,5vw,56px)]">
        <ul className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
          {ENTRIES.map((k, i) => {
            const r = ROUTES[k];
            return (
              <li key={k} data-reveal style={{ '--i': i % 4 } as CSSProperties}>
                <Card href={r.href} interactive tilt className="flex h-full min-h-[200px] flex-col">
                  <span className="text-[13px] text-site-ink-faint">
                    {r.live ? 'Open now' : 'Coming soon'}
                  </span>
                  <span className="mt-auto pt-8 font-serif text-[23px] leading-tight text-site-ink">
                    {r.label}
                  </span>
                  <span className="mt-1.5 line-clamp-3 min-h-[4.2em] text-[14px] leading-[1.4] text-site-ink-muted">
                    {r.summary}
                  </span>
                </Card>
              </li>
            );
          })}
        </ul>
      </Container>
    </>
  );
}
