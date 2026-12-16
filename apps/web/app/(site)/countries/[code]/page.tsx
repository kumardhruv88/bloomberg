import type { Metadata } from 'next';
import { CountryProfile } from '@/features/countries/profile';

type Params = Promise<{ code: string }>;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { code } = await params;
  return {
    title: `${decodeURIComponent(code).toUpperCase()} · Country profile`,
    description:
      'Live market, latest economic data, an investment verdict that shows its working, and the full history for this country.',
  };
}

export default async function CountryPage({ params }: { params: Params }) {
  const { code } = await params;
  const clean = decodeURIComponent(code).trim();
  // key by code so navigating between countries resets section state
  return <CountryProfile key={clean.toUpperCase()} code={clean} />;
}
