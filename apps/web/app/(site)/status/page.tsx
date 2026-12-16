import { ComingSoon, comingSoonMetadata } from '@/features/site/coming-soon';

export const metadata = comingSoonMetadata('status');

export default function Page() {
  return <ComingSoon route="status" />;
}
