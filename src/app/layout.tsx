// Root layout: fonts, SWR provider, Thai locale, TooltipProvider
import type { Metadata, Viewport } from 'next';
import { TooltipProvider } from '@/components/ui/tooltip';
import { fontVariables } from '@/config/fonts';
import { SWRProvider } from './swr-provider';
import './globals.css';

export const metadata: Metadata = {
  title: 'KK-LRMS — ระบบติดตามการคลอดจังหวัดขอนแก่น',
  description: 'ระบบติดตามการคลอดแบบรวมศูนย์ จังหวัดขอนแก่น (Khon Kaen Labor Room Monitoring System)',
};

// No maximumScale: people must be able to pinch-zoom (WCAG 1.4.4).
export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="th" className={fontVariables}>
      <body className="font-sans antialiased">
        <SWRProvider>
          <TooltipProvider>{children}</TooltipProvider>
        </SWRProvider>
      </body>
    </html>
  );
}
