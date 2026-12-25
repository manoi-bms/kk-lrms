// Where pregnant women live, over a street map. Leaflet needs a browser, so it
// is loaded there only.
'use client';

import dynamic from 'next/dynamic';

export const AreaStreetMap = dynamic(() => import('./AreaStreetMapLeaflet'), {
  ssr: false,
  loading: () => (
    <div className="grid h-full w-full place-items-center bg-surface-muted">
      <span className="text-label text-ink-muted">กำลังโหลดแผนที่…</span>
    </div>
  ),
});
