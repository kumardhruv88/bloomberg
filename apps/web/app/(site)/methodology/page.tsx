import { ComingSoon, comingSoonMetadata } from '@/features/site/coming-soon';

export const metadata = comingSoonMetadata('methodology');

export default function Page() {
  return <ComingSoon route="methodology" />;
}
