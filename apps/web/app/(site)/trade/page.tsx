import { ComingSoon, comingSoonMetadata } from '@/features/site/coming-soon';

export const metadata = comingSoonMetadata('trade');

export default function Page() {
  return <ComingSoon route="trade" />;
}
