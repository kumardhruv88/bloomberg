import { ComingSoon, comingSoonMetadata } from '@/features/site/coming-soon';

export const metadata = comingSoonMetadata('compare');

export default function Page() {
  return <ComingSoon route="compare" />;
}
