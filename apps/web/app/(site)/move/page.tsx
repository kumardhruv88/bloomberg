import { ComingSoon, comingSoonMetadata } from '@/features/site/coming-soon';

export const metadata = comingSoonMetadata('move');

export default function Page() {
  return <ComingSoon route="move" />;
}
