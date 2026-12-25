// The 3D province at the top of the dashboard: the labour wards and the
// referrals between them, or where pregnant women live.
'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { SegmentedToggle } from '@/components/shared/SegmentedToggle';
import { HOME_ADDRESS_NOTE_TH, MAP_LAYER_TH, type MapLayer } from '@/config/province-map';
import { usePregnancyMap } from '@/hooks/usePregnancyMap';
import type { DashboardHospital, ReferralRoute } from '@/types/api';
import { MapLayerLegend } from './MapLayerLegend';
import { ProvinceScene } from './ProvinceScene';

export const LAYER_OPTIONS = (['labor', 'homes'] as const).map((value) => ({
  value,
  label: MAP_LAYER_TH[value],
}));
const NO_AREAS: never[] = [];

export function ProvinceHero({
  provinceCode,
  hospitals,
  routes,
  selected,
  onSelectHospital,
}: {
  provinceCode: string;
  hospitals: DashboardHospital[];
  routes: ReferralRoute[];
  selected: string | null;
  onSelectHospital: (hcode: string) => void;
}) {
  const router = useRouter();
  const [layer, setLayer] = useState<MapLayer>('labor');
  const homes = layer === 'homes';
  const women = usePregnancyMap(homes);
  const areas = women.data?.areas ?? NO_AREAS;
  return (
    <section aria-label="แผนที่จังหวัด" className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <SegmentedToggle
          label="ข้อมูลบนแผนที่"
          options={LAYER_OPTIONS}
          value={layer}
          onChange={setLayer}
        />
        <Link href={`/map?layer=${layer}`} className="text-label text-brand hover:underline">
          เปิดแผนที่เต็ม
        </Link>
      </div>
      <div className="h-[27rem]">
        <ProvinceScene
          provinceCode={provinceCode}
          layer={layer}
          hospitals={hospitals}
          routes={routes}
          areas={areas}
          selected={selected}
          onSelect={({ kind, id }) =>
            kind === 'hospital' ? onSelectHospital(id) : router.push(`/pregnancies?area=${id}`)
          }
        />
      </div>
      {homes && (
        <p className="text-caption text-ink-muted">
          {women.error && !women.data
            ? 'โหลดที่อยู่หญิงตั้งครรภ์ไม่สำเร็จ ระบบจะลองใหม่อัตโนมัติ'
            : HOME_ADDRESS_NOTE_TH}
        </p>
      )}
      <MapLayerLegend layer={layer} most={areas[0]?.total ?? 0} hasRoutes={routes.length > 0} />
    </section>
  );
}
