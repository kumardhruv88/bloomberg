import type { Metadata } from 'next';
import { TradeView } from '@/features/trade/trade-view';

export const metadata: Metadata = {
  title: 'World trade: exports, imports and partners',
  description:
    'Exports, imports, trade balances, openness and current accounts for every country, plus any country’s top trading partners and products and its exposure to China, the US and the EU.',
};

export default function TradePage() {
  return <TradeView />;
}
