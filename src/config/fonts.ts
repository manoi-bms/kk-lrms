// src/config/fonts.ts
// The app's fonts. Sarabun is the default for everything, titles and numbers
// included (its digits share one width, so columns and clocks stay aligned).
// JetBrains Mono (`font-mono`) is only for real code: keys, samples, addresses.
import { JetBrains_Mono, Sarabun } from 'next/font/google';

const sarabun = Sarabun({
  subsets: ['thai', 'latin'],
  weight: ['300', '400', '500', '600', '700'],
  variable: '--font-sarabun',
  display: 'swap',
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-jetbrains-mono',
  display: 'swap',
});

/** Put on <html>: globals.css reads these variables. */
export const fontVariables = `${sarabun.variable} ${jetbrainsMono.variable}`;
