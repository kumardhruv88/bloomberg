import type { CSSProperties } from 'react';
import { Hero } from '@/features/site/home/hero';
import { HowItHelps } from '@/features/site/home/how-it-helps';
import {
  CountryMarquee,
  CryptoMetals,
  EconomiesAtGlance,
  Headlines,
  LeadersLaggards,
  SourcesStrip,
  TerminalBand,
  WorldConditions,
} from '@/features/site/home/sections';
import { ROUTES, type RouteKey } from '@/features/site/routes';
import { Card, Section } from '@/features/site/ui';

/** Home (docs/21 step 1, docs/20 §7.1): hero, live pulse, conditions map, movers, story, news. */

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

function EntryPoints() {
  return (
    <Section
      id="explore"
      eyebrow="Explore"
      title="Start with a question"
      lede="Every section joins official data per country, so you can go from a headline to the numbers behind it."
      align="split"
    >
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
    </Section>
  );
}

export default function HomePage() {
  return (
    <>
      <Hero />
      <CountryMarquee />
      <WorldConditions />
      <LeadersLaggards />
      <HowItHelps />
      <Headlines />
      <CryptoMetals />
      <EconomiesAtGlance />
      <EntryPoints />
      <TerminalBand />
      <SourcesStrip />
    </>
  );
}
