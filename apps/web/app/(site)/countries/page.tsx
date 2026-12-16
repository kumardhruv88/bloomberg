import type { Metadata } from 'next';
import { CountriesIndex } from '@/features/countries/index-view';

export const metadata: Metadata = {
  title: 'Countries',
  description:
    'Every economy in plain numbers: growth, inflation, jobs, trade, markets and governance for 217 countries, from official World Bank data.',
};

export default function CountriesPage() {
  return <CountriesIndex />;
}
