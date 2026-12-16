import type { Metadata } from 'next';
import { ROUTES } from '@/features/site/routes';
import { About } from '@/features/trust/about';

const route = ROUTES.about;

export const metadata: Metadata = {
  title: route.title,
  description: route.summary,
};

export default function Page() {
  return <About />;
}
