import type { Metadata } from 'next';
import { AskPage } from '@/features/ask/ask-page';
import { ROUTES } from '@/features/site/routes';

const route = ROUTES.ask;

export const metadata: Metadata = {
  title: route.title,
  description: route.summary,
};

export default function Page() {
  return <AskPage />;
}
