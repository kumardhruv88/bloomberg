import type { Metadata } from 'next';
import { MarketsView } from '@/features/markets/markets-view';
import { ROUTES } from '@/features/site/routes';

const route = ROUTES.markets;

export const metadata: Metadata = {
  title: route.title,
  description: route.summary,
};

export default function Page() {
  return <MarketsView />;
}
