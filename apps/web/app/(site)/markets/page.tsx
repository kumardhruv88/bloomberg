import { ComingSoon, comingSoonMetadata } from '@/features/site/coming-soon';

export const metadata = comingSoonMetadata('markets');

export default function Page() {
  return <ComingSoon route="markets" />;
}
