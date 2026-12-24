// T098: Global error boundary for uncaught errors
// Replaces the root layout, so it brings its own styles and fonts.
'use client';

import { fontVariables } from '@/config/fonts';
import './globals.css';

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <html lang="th" className={fontVariables}>
      <body className="flex min-h-screen items-center justify-center bg-surface-page">
        <div className="text-center space-y-4 p-8">
          <h2 className="text-title font-bold text-danger-text">เกิดข้อผิดพลาดร้ายแรง</h2>
          <p className="text-ink-muted">{error.message || 'ระบบเกิดข้อผิดพลาด กรุณาลองใหม่'}</p>
          <button
            onClick={reset}
            className="rounded-md bg-brand px-4 py-2 text-body text-white hover:bg-brand-strong"
          >
            ลองใหม่
          </button>
        </div>
      </body>
    </html>
  );
}
