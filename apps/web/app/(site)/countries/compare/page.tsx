import type { Metadata } from 'next';
import { CompareView } from '@/features/compare/compare-view';
import { ROUTES } from '@/features/site/routes';

const route = ROUTES.compare;

export const metadata: Metadata = {
  title: route.title,
  description: route.summary,
};

export default function Page() {
  return <CompareView />;
}
