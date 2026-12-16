import type { Metadata, Viewport } from 'next';
import { SiteChrome } from '@/features/site/chrome';
import { MOTION_BOOT } from '@/features/site/motion-boot';
import { SiteProviders } from '@/features/site/providers';

export const metadata: Metadata = {
  title: {
    default: 'KUBER · Every country’s economy, markets and property, live and sourced',
    template: '%s · KUBER',
  },
  description:
    'Judge any country on the numbers: growth, inflation, house prices, interest rates, trade, markets and news for 217 economies, each with its source. Free and open source.',
};

export const viewport: Viewport = {
  themeColor: '#f7f8f7',
};

export default function SiteLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      {/* Runs before paint: enables scroll reveals only when JS runs and motion is welcome. */}
      <script dangerouslySetInnerHTML={{ __html: MOTION_BOOT }} />
      <SiteProviders>
        <SiteChrome>{children}</SiteChrome>
      </SiteProviders>
    </>
  );
}
