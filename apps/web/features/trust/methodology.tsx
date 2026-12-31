import Link from 'next/link';
import { LIMITED_COVERAGE, MIN_COVERAGE, type PillarInput } from '@/features/countries/score';
import { HEALTHY_INFLATION, MAX_COUNTRIES } from '@/features/compare/compare';
import { RANKINGS } from '@/features/rankings/configs';
import { ROUTES } from '@/features/site/routes';
import { ProsePage, ProseSection, ProseTable } from './prose';

const TOC = [
  { id: 'principles', label: 'Principles' },
  { id: 'scores', label: 'How a score is built' },
  { id: 'rankings', label: 'The five rankings' },
  { id: 'compare', label: 'Comparing countries' },
  { id: 'markets', label: 'Markets and returns' },
  { id: 'trading', label: 'Trading views' },
  { id: 'housing', label: 'House prices' },
  { id: 'rates', label: 'Rates and freshness' },
  { id: 'trade', label: 'Trade' },
  { id: 'calculators', label: 'Calculators' },
] as const;

function directionText(d: PillarInput['direction']): string {
  if (d === 'higher') return 'higher is better';
  if (d === 'lower') return 'lower is better';
  return `closest to ${d.target}% is best`;
}

const pct = (x: number) => `${Math.round(x * 100)}%`;

export function Methodology() {
  return (
    <ProsePage
      eyebrow="Methodology"
      title="How KUBER scores and ranks"
      lede="Every score on KUBER is built from public data by rules written down here. The tables below are generated from the same settings the site runs on, so they cannot drift from what you see."
      toc={TOC}
    >
      <ProseSection id="principles" title="Principles">
        <p>
          <strong>Public data only.</strong> Every number comes from an official or widely used
          source: the World Bank, the IMF, the BIS, FRED, UN Comtrade and market data providers.
          Each block on the site names its source and the date of its latest reading.
        </p>
        <p>
          <strong>Describe, never advise.</strong> Scores say how a country’s numbers compare with
          other countries’. They are not forecasts and not recommendations to invest, move or buy.
        </p>
        <p>
          <strong>Show the working.</strong> Every ranking can be opened to see how each pillar adds
          up to the score, and every weight can be changed.
        </p>
      </ProseSection>

      <ProseSection id="scores" title="How a score is built">
        <p>
          <strong>1. Percentiles, not raw numbers.</strong> Each indicator is turned into a
          percentile from 0 to 100 across every country that reports it. A country at 80 does better
          than about 80% of countries on that measure. This puts dollars, percentages and governance
          scores on one scale, and stops a single extreme value from dominating. Countries with the
          same value share the middle of their tied ranks.
        </p>
        <p>
          <strong>2. Direction.</strong> Where lower is better (unemployment, debt) the percentile
          is flipped. Inflation is scored by its distance from a healthy {HEALTHY_INFLATION}%, so
          neither high inflation nor falling prices scores well.
        </p>
        <p>
          <strong>3. Pillars.</strong> A pillar, such as stability or governance, is the weighted
          average of the percentiles of its inputs that the country reports. Some pillars need at
          least two inputs before they count.
        </p>
        <p>
          <strong>4. The score.</strong> The final score is the weighted average of the pillars the
          country has data for, with the weights rescaled to add up to 100%. If the pillars a
          country has data for carry less than {pct(MIN_COVERAGE)} of the total weight, it gets no
          score. Below {pct(LIMITED_COVERAGE)} it is scored but marked <em>limited data</em>, and
          the rankings hide such countries unless you ask to see them.
        </p>
        <p>
          <strong>5. Bands.</strong> Scores are described in words, from very strong to very weak,
          only to make them easier to read. A score of 50 is the middle of the world.
        </p>
        <p>
          <strong>6. Strengths and risks.</strong> The sentences on country pages come from fixed
          thresholds on percentiles and raw values, such as a country holding some of the largest
          foreign-exchange reserves in the world. They describe the data.
        </p>
      </ProseSection>

      <ProseSection id="rankings" title="The five rankings">
        <p>
          Each ranking scores every country it covers on its own set of pillars. The tables show
          each pillar’s inputs, which way is better, and its share at the balanced weights the page
          opens with. Inputs marked with a weight count more or less than the others in their
          pillar.
        </p>
        {Object.values(RANKINGS).map((cfg) => {
          const route = ROUTES[cfg.route];
          const balanced = cfg.presets[0]!.weights;
          const total = cfg.pillars.reduce((s, p) => s + (balanced[p.key] ?? 0), 0);
          return (
            <div key={cfg.route} className="pt-4">
              <h3 className="font-serif text-[22px] text-site-ink">
                <Link href={route.href} className="link-slide">
                  {route.label}
                </Link>
              </h3>
              <p className="mt-1 mb-3 text-[15px]">
                {cfg.lede}
                {'requireKeys' in cfg && ' Only countries with a BIS house-price index are ranked.'}
              </p>
              <ProseTable
                caption={`${route.label}: pillars and inputs`}
                head={['Pillar', 'Inputs', 'Balanced share']}
                rows={cfg.pillars.map((p) => [
                  <span key="p">
                    <span className="block font-medium">{p.label}</span>
                    <span className="block text-[12.5px] text-site-ink-faint">{p.description}</span>
                  </span>,
                  <ul key="i" className="space-y-0.5">
                    {p.inputs.map((i) => (
                      <li key={i.key}>
                        {i.label}, {directionText(i.direction)}
                        {i.weight != null && i.weight !== 1 ? ` (weight ${i.weight})` : ''}
                      </li>
                    ))}
                  </ul>,
                  total > 0 ? pct((balanced[p.key] ?? 0) / total) : '—',
                ])}
              />
            </div>
          );
        })}
        <p className="pt-2">
          Presets such as Career first or Peace of mind only change the weights; the inputs and the
          method stay the same. A country keeps its world rank when you filter by region.
        </p>
      </ProseSection>

      <ProseSection id="compare" title="Comparing countries">
        <p>
          Compare shows the latest reading of each indicator for up to {MAX_COUNTRIES} countries.
          The best of the group is marked using the indicator’s direction, with inflation again
          judged against {HEALTHY_INFLATION}%. Indicators with no better direction, such as
          population, are never marked. When the readings come from different years, each year is
          shown.
        </p>
        <p>
          “Where each one is ahead” lists the indicators on which a country leads the next best of
          the group by at least 10 percentile points, measured against every country in the world.
        </p>
      </ProseSection>

      <ProseSection id="markets" title="Markets and returns">
        <p>
          A country’s stock market is followed through a fund listed in the United States that
          tracks it, such as an MSCI country fund. Returns are therefore in US dollars and include
          the move in the country’s currency. They are price returns: dividends are not included.
        </p>
        <p>
          The heatmap’s colours are scaled to the 90th percentile of the moves in the chosen period,
          with a minimum, so a single extreme market does not wash out the rest and a quiet day is
          not painted as a crash.
        </p>
      </ProseSection>

      <ProseSection id="trading" title="Trading views">
        <p>
          On the <Link href={ROUTES.trading}>trading desk</Link>, each share is ranked against its
          group on past returns, how calm it is, its one-year trend and how close it is to its
          yearly high. The weights are fixed in advance and the arithmetic is done in code. An AI
          analyst team then studies the business, its rivals, its finances and the world around it
          from cited sources. Its reading can lower a view but never raise it.
        </p>
        <p>
          The rules have been tested on past prices after costs. They did not do better than simply
          owning every US share in the group, and the desk shows that result. New views are recorded
          on the day they are made and graded later. Option prices are model estimates, not market
          quotes.
        </p>
        <p>
          For Indian shares, prices are at least 30 days old and no view is given, in line with our
          reading of SEBI’s rules. Nothing here is investment advice.
        </p>
      </ProseSection>

      <ProseSection id="housing" title="House prices">
        <p>
          House prices are the BIS residential property price indices, for about 60 economies,
          quarterly. Real prices are the nominal index divided by consumer prices, so a real rise
          means homes got dearer faster than everything else. Growth rates compare the same quarter
          in earlier years; the five-year figure is the compound yearly rate. Where BIS covers only
          a city or a type of dwelling, the page says so.
        </p>
      </ProseSection>

      <ProseSection id="rates" title="Rates and freshness">
        <p>
          Policy, lending and bond rates come from FRED and the World Bank. A reading more than
          about six months old is shown in grey with its month and left out of summary counts,
          because a stale rate can be badly wrong after a run of rate changes. The real policy rate
          is the policy rate minus the latest year-on-year consumer price inflation.
        </p>
      </ProseSection>

      <ProseSection id="trade" title="Trade">
        <p>
          Exports, imports and the balance come from the World Bank; partners and product groups
          from UN Comtrade. The balance is only shown when exports and imports refer to the same
          year. Concentration uses the Herfindahl–Hirschman index of partner shares: the closer to
          1, the more a country depends on a few partners.
        </p>
      </ProseSection>

      <ProseSection id="calculators" title="Calculators">
        <p>
          <strong>Loans</strong> use the standard fixed-rate formula with monthly payments. The rate
          starts at the country’s average bank lending rate, which is an average across borrowers,
          not the rate any one bank will offer you.
        </p>
        <p>
          <strong>Affordability</strong> compares the monthly payment with gross monthly income,
          against the common lender guides of 30% and 40%, and shows the price in years of income.
        </p>
        <p>
          <strong>Salary abroad</strong> and the cost-of-living figures in the rankings use the
          World Bank’s price level ratio: the purchasing-power conversion factor divided by the
          market exchange rate, with the United States at 100. It is a whole-economy average.
        </p>
        <p>
          <strong>What if I had invested</strong> turns a rupee amount into dollars at the exchange
          rate on the start date, follows the fund’s daily price, and turns the result back into
          rupees at each later day’s rate. The value after inflation divides by the rise in consumer
          prices over the full calendar years after the start.
        </p>
      </ProseSection>
    </ProsePage>
  );
}
