import type { Metadata } from 'next';
import { Playground } from '@/features/compare/playground';
import { ROUTES } from '@/features/site/routes';

const route = ROUTES.compare;

export const metadata: Metadata = {
  title: route.title,
  description: route.summary,
};

export default function Page() {
  return <Playground />;
}
