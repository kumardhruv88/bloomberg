import type { Metadata } from 'next';
import { ROUTES } from '@/features/site/routes';
import { ToolsView } from '@/features/tools/tools-view';

const route = ROUTES.tools;

export const metadata: Metadata = {
  title: route.title,
  description: route.summary,
};

export default function Page() {
  return <ToolsView />;
}
