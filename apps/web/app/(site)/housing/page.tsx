import { ComingSoon, comingSoonMetadata } from '@/features/site/coming-soon';

export const metadata = comingSoonMetadata('housing');

export default function Page() {
  return <ComingSoon route="housing" />;
}
