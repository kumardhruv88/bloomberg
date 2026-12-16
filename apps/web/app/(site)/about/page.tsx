import { ComingSoon, comingSoonMetadata } from '@/features/site/coming-soon';

export const metadata = comingSoonMetadata('about');

export default function Page() {
  return <ComingSoon route="about" />;
}
