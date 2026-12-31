import type { Metadata } from 'next';
import { Suspense } from 'react';
import { ROUTES } from '@/features/site/routes';
import { TradingView } from '@/features/trading/trading-view';

const route = ROUTES.trading;

export const metadata: Metadata = {
  title: route.title,
  description: route.summary,
};

export default function Page() {
  return (
    <Suspense>
      <TradingView />
    </Suspense>
  );
}
