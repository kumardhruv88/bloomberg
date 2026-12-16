import type { Metadata } from 'next';
import { HousingView } from '@/features/housing/housing-view';

export const metadata: Metadata = {
  title: 'House prices around the world',
  description:
    'Residential property prices for 58 economies from the BIS: the last year, 5 and 10 years, in local money and after inflation, plus a home affordability calculator.',
};

export default function HousingPage() {
  return <HousingView />;
}
