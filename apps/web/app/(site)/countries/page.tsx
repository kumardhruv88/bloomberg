import type { Metadata } from 'next';
import { ScreenerView } from '@/features/screener/screener-view';

export const metadata: Metadata = {
  title: 'Country screener',
  description:
    'Filter 217 economies on 50+ measures: growth, inflation, debt, house prices, rates, cost of living and governance, from World Bank, IMF and BIS data. Share the link or download CSV.',
};

export default function CountriesPage() {
  return <ScreenerView />;
}
