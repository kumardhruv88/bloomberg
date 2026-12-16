import type { Metadata } from 'next';
import { KitView } from '@/features/site/kit/kit-view';

export const metadata: Metadata = {
  title: 'Site kit',
  robots: { index: false, follow: false },
};

export default function KitPage() {
  return <KitView />;
}
