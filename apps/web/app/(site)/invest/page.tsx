import { ComingSoon, comingSoonMetadata } from '@/features/site/coming-soon';

export const metadata = comingSoonMetadata('invest');

export default function Page() {
  return <ComingSoon route="invest" />;
}
