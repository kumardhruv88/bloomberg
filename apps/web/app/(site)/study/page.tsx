import { ComingSoon, comingSoonMetadata } from '@/features/site/coming-soon';

export const metadata = comingSoonMetadata('study');

export default function Page() {
  return <ComingSoon route="study" />;
}
