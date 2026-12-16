import Link from 'next/link';
import { DATA_SOURCES } from '@/features/site/routes';
import { INDICATOR_SOURCES, INDICATORS, type IndicatorSource } from '@/lib/indicators';
import { ProsePage, ProseSection, ProseTable } from './prose';

/** How often each provider updates and where its data appears. Keyed by DATA_SOURCES name. */
const DETAIL: Record<string, { updates: string; usedOn: string; terms: string }> = {
  'World Bank': {
    updates: 'Yearly, as countries report; a few months to two years behind',
    usedOn: 'Country pages, screener, rankings, compare, globe',
    terms: 'Open data, CC BY 4.0',
  },
  IMF: {
    updates: 'Twice a year (April and October World Economic Outlook)',
    usedOn: 'Outlook on country pages, screener, rankings',
    terms: 'See the provider’s terms',
  },
  'BIS via FRED': {
    updates: 'Quarterly, about a quarter behind',
    usedOn: 'Housing, property ranking, country pages',
    terms: 'See the provider’s terms',
  },
  FRED: {
    updates: 'Daily to monthly, by series',
    usedOn: 'Rates and loans, country pages, terminal',
    terms: 'See the provider’s terms',
  },
  'UN Comtrade': {
    updates: 'Yearly, as countries report',
    usedOn: 'Trade partners and products',
    terms: 'See the provider’s terms',
  },
  'SEC EDGAR': {
    updates: 'As companies file',
    usedOn: 'Terminal: US company filings and financials',
    terms: 'US government public data',
  },
  NSE: {
    updates: 'Each trading day',
    usedOn: 'Terminal: Indian equities',
    terms: 'See the provider’s terms',
  },
  CoinGecko: {
    updates: 'Every few minutes',
    usedOn: 'Markets, homepage',
    terms: 'See the provider’s terms; attribution required',
  },
  'Twelve Data': {
    updates: 'Each trading day (end-of-day closes)',
    usedOn: 'Markets, country pages, tools',
    terms: 'See the provider’s terms',
  },
  NewsData: {
    updates: 'About every 20 minutes',
    usedOn: 'News, country pages',
    terms: 'Headlines link to the original publisher',
  },
  Finnhub: {
    updates: 'Continuously',
    usedOn: 'News: markets wire',
    terms: 'Headlines link to the original publisher',
  },
  Wikipedia: {
    updates: 'As editors change articles',
    usedOn: 'Country introductions',
    terms: 'CC BY-SA 4.0',
  },
};

const TOC = [
  { id: 'providers', label: 'Providers' },
  { id: 'indicators', label: 'Indicators by source' },
  { id: 'rules', label: 'How data is handled' },
] as const;

export function Sources() {
  const bySource = (Object.keys(INDICATOR_SOURCES) as IndicatorSource[]).map((s) => ({
    source: s,
    list: INDICATORS.filter((i) => i.source === s),
  }));
  return (
    <ProsePage
      eyebrow="Data sources"
      title="Where the numbers come from"
      lede="Every provider KUBER draws on, how often it updates, and which indicators come from where. All of it is free to access."
      toc={TOC}
    >
      <ProseSection id="providers" title="Providers">
        <ProseTable
          caption="Data providers"
          head={['Provider', 'What', 'Updates', 'Used on', 'Terms']}
          rows={DATA_SOURCES.map((d) => {
            const x = DETAIL[d.name];
            return [
              <a
                key="n"
                href={d.url}
                target="_blank"
                rel="noopener noreferrer"
                className="link-slide font-medium"
              >
                {d.name}
              </a>,
              d.what,
              x?.updates ?? '—',
              x?.usedOn ?? '—',
              x?.terms ?? 'See the provider’s terms',
            ];
          })}
        />
      </ProseSection>

      <ProseSection id="indicators" title="Indicators by source">
        <p>
          The {INDICATORS.length} country indicators KUBER holds, by the organisation that publishes
          them. The same list drives the screener, the maps, the rankings and Compare.
        </p>
        {bySource
          .filter((g) => g.list.length)
          .map((g) => (
            <div key={g.source} className="pt-3">
              <h3 className="text-[17px] font-semibold text-site-ink">
                <a
                  href={INDICATOR_SOURCES[g.source].url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="link-slide"
                >
                  {INDICATOR_SOURCES[g.source].name}
                </a>{' '}
                <span className="font-normal text-site-ink-faint">({g.list.length})</span>
              </h3>
              <ul className="mt-2 grid gap-x-6 gap-y-1 text-[14.5px] sm:grid-cols-2">
                {g.list.map((i) => (
                  <li key={i.key}>
                    <span className="text-site-ink">{i.label}</span>
                    <span className="text-site-ink-faint">, {i.category}</span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
      </ProseSection>

      <ProseSection id="rules" title="How data is handled">
        <p>
          <strong>Stored as published.</strong> Values are kept in the units the source uses and
          only converted for display. Each figure keeps its year or date, and the site shows it.
        </p>
        <p>
          <strong>Cached, not altered.</strong> KUBER’s server keeps a copy of each response so
          pages load fast and providers are not overloaded. Refresh times are on the{' '}
          <Link href="/status" className="link-slide font-medium text-site-tide">
            data status
          </Link>{' '}
          page.
        </p>
        <p>
          <strong>Gaps stay gaps.</strong> A missing value is shown as missing, never filled in or
          estimated. Scores say when they rest on limited data; see the{' '}
          <Link href="/methodology" className="link-slide font-medium text-site-tide">
            methodology
          </Link>
          .
        </p>
        <p>
          <strong>News links out.</strong> Headlines are shown with their source and open on the
          publisher’s own site.
        </p>
      </ProseSection>
    </ProsePage>
  );
}
