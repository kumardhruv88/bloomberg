import { ComingSoon, comingSoonMetadata } from '@/features/site/coming-soon';

export const metadata = comingSoonMetadata('rates');

export default function Page() {
  return <ComingSoon route="rates" />;
}
