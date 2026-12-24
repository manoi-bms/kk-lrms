// PatientPhoto — reusable patient face-photo thumbnail. Fetches the JPEG from
// HOSxP's REST BLOB endpoint (keyed by HN) via getPatientPhoto and renders it
// in an <img>, degrading to a drawn portrait while loading, when no photo is on
// file (404), when the file cannot be displayed, or on any error. A patient
// photo is decorative, so failures never surface as an error.
'use client';

import Image from 'next/image';
import { useEffect, useMemo, useState } from 'react';
import useSWR from 'swr';
import { getPatientPhoto, type PatientPhotoResponse } from '@/lib/bms-browser-client';
import { PATIENT_PLACEHOLDER_SRC } from '@/config/illustrations';
import { cn } from '@/lib/utils';
import type { ConnectionConfig } from '@/types/bms-browser';

interface PatientPhotoProps {
  /** Patient hospital number (HN) — the key the photo endpoint uses. */
  hn: string;
  /** Active BMS connection. When absent the placeholder shows and no fetch runs
   *  (keeps presentational parents render-pure in tests without a session). */
  config?: ConnectionConfig | null;
  /** Marketplace token paired with the session, if any. */
  marketplaceToken?: string | null;
  /** Rendered square size in px. Default 44. The photo is requested at 2× for
   *  retina sharpness. */
  size?: number;
  /** Patient name (already PII-masked upstream) for alt text + tooltip. */
  name?: string | null;
  className?: string;
}

export function PatientPhoto({
  hn,
  config,
  marketplaceToken,
  size = 44,
  name,
  className,
}: PatientPhotoProps) {
  const canFetch = Boolean(config && hn);

  const { data } = useSWR<PatientPhotoResponse>(
    canFetch ? ['patient-photo', config!.apiUrl, hn, size] : null,
    () => getPatientPhoto(config!, hn, { width: size * 2, height: size * 2, marketplaceToken }),
    { revalidateOnFocus: false, shouldRetryOnError: false },
  );

  // Derive the object URL in render (deriving it in an effect would need a
  // synchronous setState); the effect below revokes it on change/unmount.
  const objectUrl = useMemo(() => (data?.ok ? URL.createObjectURL(data.blob) : null), [data]);
  useEffect(() => {
    if (!objectUrl) return;
    return () => URL.revokeObjectURL(objectUrl);
  }, [objectUrl]);

  // The URL that failed, not a flag: a new photo gets its own chance.
  const [failedUrl, setFailedUrl] = useState<string | null>(null);

  const box = cn('shrink-0 rounded-xl bg-surface-muted object-cover', className);

  if (objectUrl && objectUrl !== failedUrl) {
    return (
      // next/image can't optimize a client-side blob: object URL — plain <img>.
      // eslint-disable-next-line @next/next/no-img-element
      <img
        data-testid="patient-photo"
        src={objectUrl}
        alt={name ? `รูปผู้ป่วย ${name}` : 'รูปผู้ป่วย'}
        width={size}
        height={size}
        className={box}
        style={{ width: size, height: size }}
        onError={() => setFailedUrl(objectUrl)}
      />
    );
  }

  return (
    <span
      data-testid="patient-photo-placeholder"
      className={cn(box, 'block overflow-hidden')}
      style={{ width: size, height: size }}
      role="img"
      aria-label={name ? `ไม่มีรูปผู้ป่วย ${name}` : 'ไม่มีรูปผู้ป่วย'}
      title={name ?? undefined}
    >
      <Image src={PATIENT_PLACEHOLDER_SRC} alt="" width={size} height={size} className="h-full w-full object-cover" />
    </span>
  );
}
