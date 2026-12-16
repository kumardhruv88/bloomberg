import type { Metadata } from 'next';
import { ROUTES } from '@/features/site/routes';
import { Sources } from '@/features/trust/sources';

const route = ROUTES.sources;

export const metadata: Metadata = {
  title: route.title,
  description: route.summary,
};

export default function Page() {
  return <Sources />;
}
