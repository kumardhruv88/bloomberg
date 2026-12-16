import type { Metadata } from 'next';
import { GlobeView } from '@/features/globe/globe-view';

export const metadata: Metadata = {
  title: 'The world economy on a 3D globe',
  description:
    'Spin a 3D globe shaded by growth, inflation, income, debt, jobs and house prices. Click any country for its key figures, today’s currency and stock market, and a route to its full profile.',
};

export default function GlobePage() {
  return <GlobeView />;
}
