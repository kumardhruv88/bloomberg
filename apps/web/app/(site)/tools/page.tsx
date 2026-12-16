import { ComingSoon, comingSoonMetadata } from '@/features/site/coming-soon';

export const metadata = comingSoonMetadata('tools');

export default function Page() {
  return <ComingSoon route="tools" />;
}
