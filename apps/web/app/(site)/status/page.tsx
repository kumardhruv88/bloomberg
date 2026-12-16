import type { Metadata } from 'next';
import { ROUTES } from '@/features/site/routes';
import { StatusView } from '@/features/trust/status-view';

const route = ROUTES.status;

export const metadata: Metadata = {
  title: route.title,
  description: route.summary,
};

export default function Page() {
  return <StatusView />;
}
