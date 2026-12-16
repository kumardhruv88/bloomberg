import { ComingSoon, comingSoonMetadata } from '@/features/site/coming-soon';

export const metadata = comingSoonMetadata('retire');

export default function Page() {
  return <ComingSoon route="retire" />;
}
