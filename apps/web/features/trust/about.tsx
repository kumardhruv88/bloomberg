import Link from 'next/link';
import { GITHUB_URL, ROUTES } from '@/features/site/routes';
import { ProsePage, ProseSection } from './prose';

const INSIDE = [
  ROUTES.countries,
  ROUTES.compare,
  ROUTES.globe,
  ROUTES.housing,
  ROUTES.rates,
  ROUTES.trade,
  ROUTES.invest,
  ROUTES.markets,
  ROUTES.news,
  ROUTES.tools,
] as const;

export function About() {
  return (
    <ProsePage
      eyebrow="About"
      title="About KUBER"
      lede="A free, open-source encyclopedia of the world’s economies and markets, and a terminal for looking at them closely."
    >
      <ProseSection id="why" title="Why it exists">
        <p>
          The numbers that decide where to invest, work, study or retire are public: growth, prices,
          debt, rates, house prices, trade and the rule of law. But they are spread across dozens of
          sites, in different units and formats, and rarely put side by side. Professional terminals
          join them up for a price few people can pay.
        </p>
        <p>
          KUBER joins them up for free. Every country gets one page with all of it, every number
          says where it came from, and every score shows how it was worked out.
        </p>
      </ProseSection>

      <ProseSection id="who" title="Who it is for">
        <p>
          People deciding something across a border: an investor looking beyond one market, a family
          thinking about a move, a student choosing a country, someone buying a home abroad or
          planning a retirement. Amounts can be shown in rupees as well as dollars, because many of
          our readers earn in rupees.
        </p>
      </ProseSection>

      <ProseSection id="inside" title="What is inside">
        <ul className="grid gap-3 sm:grid-cols-2">
          {INSIDE.map((r) => (
            <li key={r.href} className="rounded-[16px] border border-site-hairline bg-white p-4">
              <Link href={r.href} className="link-slide font-medium text-site-ink">
                {r.title}
              </Link>
              <span className="mt-1 block text-[14px] leading-relaxed">{r.summary}</span>
            </li>
          ))}
        </ul>
        <p>
          The{' '}
          <Link href="/terminal" className="link-slide font-medium text-site-tide">
            KUBER terminal
          </Link>{' '}
          is the same data in a fast, keyboard-driven workspace with charts, screens and company
          filings.
        </p>
      </ProseSection>

      <ProseSection id="principles" title="How we work">
        <p>
          <strong>Free sources, cited.</strong> Every figure comes from a public source and is
          labelled with it. See{' '}
          <Link href="/sources" className="link-slide font-medium text-site-tide">
            data sources
          </Link>
          .
        </p>
        <p>
          <strong>Transparent scores.</strong> The method behind every score and ranking is written
          down in the{' '}
          <Link href="/methodology" className="link-slide font-medium text-site-tide">
            methodology
          </Link>
          , and you can change the weights yourself.
        </p>
        <p>
          <strong>Not advice.</strong> KUBER describes the data. It does not tell anyone what to
          buy, sell or decide, and it is not a licensed adviser.
        </p>
      </ProseSection>

      <ProseSection id="contribute" title="Open source">
        <p>
          The code is public. Bug reports, data corrections and ideas are welcome on{' '}
          <a
            href={GITHUB_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="link-slide font-medium text-site-tide"
          >
            GitHub
          </a>
          .
        </p>
      </ProseSection>
    </ProsePage>
  );
}
