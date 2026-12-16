import { ComingSoon, comingSoonMetadata } from '@/features/site/coming-soon';

export const metadata = comingSoonMetadata('sources');

export default function Page() {
  return <ComingSoon route="sources" />;
}
