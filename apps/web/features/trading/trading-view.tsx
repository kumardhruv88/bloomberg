'use client';

import { Container, PageHeader, TabPanel, Tabs } from '@/features/site/ui';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useCallback, useEffect } from 'react';
import { useAccount } from './account';
import { AccountView } from './account-view';
import { Ideas, isGroup } from './ideas';
import { Industries } from './industries';
import { Markets } from './markets';
import { Options } from './options';
import { Record } from './record';
import { Stock } from './stock';

const TABS = [
  { key: 'ideas', label: 'Ideas' },
  { key: 'industries', label: 'Industries' },
  { key: 'stock', label: 'Study a stock' },
  { key: 'options', label: 'Options' },
  { key: 'account', label: 'Practice account' },
  { key: 'record', label: 'Track record' },
  { key: 'markets', label: 'Market rules' },
] as const;
type Tab = (typeof TABS)[number]['key'];

export type Go = (to: {
  tab: Tab;
  symbol?: string;
  group?: string;
  country?: string;
  industry?: string;
}) => void;

/** The tab a link means, so /trading?symbol=AAPL US opens the stock without naming a tab. */
export function tabOf(p: { get: (k: string) => string | null }): Tab {
  const named = TABS.find((t) => t.key === p.get('tab'));
  if (named) return named.key;
  if (p.get('symbol')) return 'stock';
  if (p.get('country')) return 'industries';
  return 'ideas';
}

export function TradingView() {
  const params = useSearchParams();
  const router = useRouter();
  const path = usePathname();
  const tab = tabOf(params);
  const symbol = params.get('symbol')?.toUpperCase() ?? null;
  const group = params.get('group');
  // The account is read after mount, so the server and first client render agree.
  useEffect(() => void useAccount.persist.rehydrate(), []);

  const go = useCallback<Go>(
    (to) => {
      const q = new URLSearchParams();
      for (const [k, v] of Object.entries(to)) if (v) q.set(k, v);
      router.push(`${path}?${q}`, { scroll: false });
    },
    [path, router],
  );

  return (
    <>
      <PageHeader
        eyebrow="Trading desk"
        title="Study it before you buy it"
        lede="Ranked stocks and industries, analysts who weigh both sides, option prices and a practice account. The money is pretend, the research is sourced."
      />
      <Container size="nav" className="relative z-10 -mt-4 pb-24">
        <Tabs
          idBase="trading"
          label="Trading sections"
          value={tab}
          onChange={(t) =>
            go({ tab: t, ...(symbol && (t === 'stock' || t === 'options') ? { symbol } : {}) })
          }
          options={TABS}
        />
        <TabPanel idBase="trading" tab={tab} key={tab} className="pt-6">
          {tab === 'ideas' && <Ideas group={isGroup(group) ? group : 'us_stocks'} go={go} />}
          {tab === 'industries' && (
            <Industries
              country={params.get('country')?.toUpperCase() ?? 'IND'}
              industry={params.get('industry')}
              go={go}
            />
          )}
          {tab === 'stock' && <Stock symbol={symbol} go={go} />}
          {tab === 'options' && (
            <Options key={symbol ?? 'AAPL US'} symbol={symbol ?? 'AAPL US'} go={go} />
          )}
          {tab === 'account' && <AccountView go={go} />}
          {tab === 'record' && <Record />}
          {tab === 'markets' && <Markets go={go} />}
        </TabPanel>
      </Container>
    </>
  );
}
