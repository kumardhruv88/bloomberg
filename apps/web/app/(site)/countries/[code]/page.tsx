import type { Metadata } from 'next';
import { CountryProfile } from '@/features/countries/profile';

type Params = Promise<{ code: string }>;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { code } = await params;
  return {
    title: `${decodeURIComponent(code).toUpperCase()} · Country profile`,
    description:
      'Live market and currency, the IMF outlook to 2031, house prices, borrowing costs with a loan calculator, trade partners and products, and 25 years of history for this country.',
  };
}

export default async function CountryPage({ params }: { params: Params }) {
  const { code } = await params;
  const clean = decodeURIComponent(code).trim();
  // key by code so navigating between countries resets section state
  return <CountryProfile key={clean.toUpperCase()} code={clean} />;
}
