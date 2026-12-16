import type { Metadata } from 'next';
import { ROUTES } from '@/features/site/routes';
import { Methodology } from '@/features/trust/methodology';

const route = ROUTES.methodology;

export const metadata: Metadata = {
  title: route.title,
  description: route.summary,
};

export default function Page() {
  return <Methodology />;
}
