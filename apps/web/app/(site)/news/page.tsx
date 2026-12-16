import type { Metadata } from 'next';
import { Suspense } from 'react';
import { NewsPage, NewsPageFallback } from '@/features/news/news-page';

export const metadata: Metadata = {
  title: 'News',
  description:
    'Economic, business, technology and AI headlines from every country, filtered by topic, plus a live markets wire.',
};

export default function Page() {
  return (
    <Suspense fallback={<NewsPageFallback />}>
      <NewsPage />
    </Suspense>
  );
}
