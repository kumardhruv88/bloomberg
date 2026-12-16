import { ComingSoon, comingSoonMetadata } from '@/features/site/coming-soon';

export const metadata = comingSoonMetadata('buyProperty');

export default function Page() {
  return <ComingSoon route="buyProperty" />;
}
