import type { Metadata, Viewport } from 'next';
import { Familjen_Grotesk, Fraunces, Inter, JetBrains_Mono, Space_Grotesk } from 'next/font/google';
import './globals.css';

const inter = Inter({ subsets: ['latin'], variable: '--font-inter', display: 'swap' });
const jetbrains = JetBrains_Mono({
  subsets: ['latin'],
  variable: '--font-jetbrains',
  display: 'swap',
});
const grotesk = Space_Grotesk({ subsets: ['latin'], variable: '--font-grotesk', display: 'swap' });
const fraunces = Fraunces({
  subsets: ['latin'],
  variable: '--font-fraunces',
  display: 'swap',
  axes: ['opsz', 'SOFT', 'WONK'],
});
const familjen = Familjen_Grotesk({
  subsets: ['latin'],
  variable: '--font-familjen',
  display: 'swap',
});

export const metadata: Metadata = {
  title: {
    default: 'KUBER — The open financial terminal',
    template: '%s · KUBER',
  },
  description:
    'Markets, filings, macro, millions of companies and an AI analyst that cites every number. Free and open source.',
};

export const viewport: Viewport = {
  themeColor: '#0a0a0b',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="en"
      // The public site's boot script sets data-motion before hydration (features/site/motion-boot.ts).
      suppressHydrationWarning
      data-theme="ledger"
      className={`${inter.variable} ${jetbrains.variable} ${grotesk.variable} ${fraunces.variable} ${familjen.variable}`}
    >
      <body>{children}</body>
    </html>
  );
}
