import type { Metadata } from 'next';
import { RatesView } from '@/features/rates/rates-view';

export const metadata: Metadata = {
  title: 'Interest rates and the cost of a loan',
  description:
    'Central-bank policy rates, 10-year bond yields, real rates and bank lending rates by country, the US Treasury curve, and a loan calculator in local currency.',
};

export default function RatesPage() {
  return <RatesView />;
}
