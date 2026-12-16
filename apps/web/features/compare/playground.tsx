'use client';

import { Container, PillLive, Segmented } from '@/features/site/ui';
import { useEffect, useState } from 'react';
import { CountriesTab } from './countries-tab';
import { PriceTab } from './price-tab';

/**
 * The compare playground: economies, markets and companies side by side, each with a visual
 * stage (charts, a field of every country, 3D history) and cards for what is being compared.
 * The tab and every pick live in the link, so any comparison can be shared.
 */

const TABS = [
  { key: 'countries', label: 'Countries' },
  { key: 'markets', label: 'Markets & assets' },
  { key: 'companies', label: 'Companies' },
] as const;
type Tab = (typeof TABS)[number]['key'];

const LEDE: Record<Tab, string> = {
  countries:
    'Up to four economies on every number KUBER holds: their shape, where they sit among all 217 countries, and how they got here.',
  markets:
    'Stock markets, country funds, coins and currencies on one scale: growth of 100, the falls, the risk and how closely they move.',
  companies:
    'Prices and fundamentals of up to four companies: who grew, who is cheap, who is profitable, and how their shares moved.',
};

export function Playground() {
  const [tab, setTab] = useState<Tab>('countries');

  useEffect(() => {
    const v = new URLSearchParams(window.location.search).get('view');
    if (v === 'markets' || v === 'companies') setTab(v);
  }, []);

  const choose = (t: Tab) => {
    setTab(t);
    const url = new URL(window.location.href);
    if (t === 'countries') url.searchParams.delete('view');
    else url.searchParams.set('view', t);
    window.history.replaceState(window.history.state, '', url);
  };

  return (
    <>
      <header className="relative isolate mx-[clamp(8px,1.4vw,20px)] -mt-[var(--site-header-space)] overflow-hidden rounded-t-[clamp(20px,2.6vw,34px)] bg-sky-wash pt-[calc(var(--site-header-space)+clamp(28px,4vw,52px))] pb-[clamp(28px,4vw,48px)]">
        <div aria-hidden className="site-cloud top-[18%] -left-[8%] h-[240px] w-[500px]" />
        <div
          aria-hidden
          className="site-cloud top-[2%] -right-[10%] h-[220px] w-[460px]"
          style={{ animationDelay: '-12s' }}
        />
        <div
          aria-hidden
          className="absolute inset-x-0 bottom-0 h-[34%] bg-[linear-gradient(180deg,transparent,var(--site-bg)_85%)]"
        />
        <Container className="relative">
          <PillLive className="mb-5">Compare</PillLive>
          <h1 className="max-w-[20ch] font-display text-[clamp(34px,4.6vw,58px)] leading-[1.04] text-site-ink [text-wrap:balance]">
            Put anything side by side
          </h1>
          <p className="mt-4 max-w-[60ch] text-[clamp(15px,1.3vw,17px)] leading-[1.6] text-site-ink-muted">
            {LEDE[tab]}
          </p>
          <div className="mt-7 -mx-1 max-w-full overflow-x-auto px-1 pb-1">
            <Segmented label="What to compare" options={TABS} value={tab} onChange={choose} />
          </div>
        </Container>
      </header>
      <Container size="nav" className="pb-24">
        {tab === 'countries' ? <CountriesTab /> : <PriceTab key={tab} mode={tab} />}
      </Container>
    </>
  );
}
