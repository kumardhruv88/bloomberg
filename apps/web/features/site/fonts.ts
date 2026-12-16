/**
 * Script faces for native country names in the hero (docs/20 §1.1, §7.1). Only the scripts we
 * show are loaded, without preload, and with a single weight to keep them light. Each is exposed
 * as a CSS variable and appended to the display stack via `.font-native`.
 */
import { Noto_Sans_Arabic, Noto_Sans_Devanagari, Noto_Sans_JP } from 'next/font/google';

const devanagari = Noto_Sans_Devanagari({
  subsets: ['devanagari'],
  weight: '500',
  display: 'swap',
  preload: false,
  variable: '--font-noto-deva',
});
const japanese = Noto_Sans_JP({
  weight: '500',
  display: 'swap',
  preload: false,
  variable: '--font-noto-jp',
});
const arabic = Noto_Sans_Arabic({
  subsets: ['arabic'],
  weight: '500',
  display: 'swap',
  preload: false,
  variable: '--font-noto-arab',
});

export const scriptFonts = `${devanagari.variable} ${japanese.variable} ${arabic.variable}`;
