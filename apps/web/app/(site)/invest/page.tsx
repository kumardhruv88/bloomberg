import type { Metadata } from 'next';
import { RankingView } from '@/features/rankings/ranking-view';
import { ROUTES } from '@/features/site/routes';

const route = ROUTES.invest;

export const metadata: Metadata = {
  title: route.title,
  description: route.summary,
};

export default function Page() {
  return <RankingView rankKey="invest" />;
}
