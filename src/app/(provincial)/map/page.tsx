// The province map: where pregnant women live, and the labour wards with the
// referrals between them, in 3D or over a street map. Counts only; the names
// open in the register.
'use client';

import { Suspense, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { HospitalList } from '@/components/dashboard/province/HospitalList';
import { ProvinceMap } from '@/components/dashboard/ProvinceMap';
import { MapLayerLegend } from '@/components/dashboard/province3d/MapLayerLegend';
import { LAYER_OPTIONS } from '@/components/dashboard/province3d/ProvinceHero';
import { ProvinceScene } from '@/components/dashboard/province3d/ProvinceScene';
import { useSetBreadcrumbs } from '@/components/layout/BreadcrumbContext';
import { AreaStreetMap } from '@/components/map/AreaStreetMap';
import { HomesPanel } from '@/components/map/HomesPanel';
import { ErrorState } from '@/components/shared/ErrorState';
import { ListPageLayout } from '@/components/shared/ListPageLayout';
import { LoadingState } from '@/components/shared/LoadingState';
import { SegmentedToggle } from '@/components/shared/SegmentedToggle';
import { LIST_PAGE } from '@/config/list-page';
import { mapHeadline } from '@/config/page-headlines';
import { AREA_SHAPES_SRC, HOME_ADDRESS_NOTE_TH, type MapLayer } from '@/config/province-map';
import { useAreaShapes } from '@/hooks/useAreaShapes';
import { useDashboard } from '@/hooks/useDashboard';
import { usePregnancyMap } from '@/hooks/usePregnancyMap';
import { useScene3d } from '@/hooks/useScene3d';
import { NETWORK_RETRY_REMEDY } from '@/lib/actionable-errors';
import { placeHospitals } from '@/lib/hospital-places';

type View = '3d' | 'street';
const VIEW_OPTIONS = [
  { value: '3d', label: '3 มิติ' },
  { value: 'street', label: 'แผนที่ถนน' },
] as const;

function MapBoard() {
  useSetBreadcrumbs([{ label: 'แดชบอร์ด', href: '/' }, { label: 'แผนที่' }]);
  const router = useRouter();
  const params = useSearchParams();
  const [layer, setLayer] = useState<MapLayer>(params.get('layer') === 'labor' ? 'labor' : 'homes');
  const [view, setView] = useState<View>('3d');
  const [area, setArea] = useState<string | null>(null);
  const women = usePregnancyMap(true);
  const dash = useDashboard();
  const map = women.data;
  const provinceCode = map?.provinceCode ?? null;
  const { shapes } = useAreaShapes(provinceCode);
  const can3d = useScene3d(provinceCode);

  if (!map || !provinceCode) {
    return women.error ? (
      <ErrorState
        message="ไม่สามารถโหลดแผนที่หญิงตั้งครรภ์ได้"
        detail={women.error instanceof Error ? women.error.message : String(women.error)}
        remedy={NETWORK_RETRY_REMEDY}
        onRetry={() => void women.mutate()}
      />
    ) : (
      <LoadingState message="กำลังโหลดแผนที่จังหวัด..." />
    );
  }

  const homes = layer === 'homes';
  const in3d = can3d && view === '3d';
  const openHospital = (hcode: string | null) => {
    if (hcode) router.push(`/hospitals/${hcode}`);
  };
  const place = shapes?.tambons.features.find((f) => f.properties.code === area)?.properties;
  const counted = map.areas.find((a) => a.code === area);
  const name = place?.name ?? counted?.name;
  const chosen =
    area && name
      ? { code: area, name: `ต.${name} อ.${place?.district ?? counted?.districtName}` }
      : null;
  const { missing } = placeHospitals(dash.hospitals, {});

  return (
    <ListPageLayout
      {...mapHeadline({
        total: map.total,
        areas: map.areas.length,
        outside: map.outside.reduce((sum, p) => sum + p.total, 0),
        unknown: map.unknown,
      })}
      subtitle={HOME_ADDRESS_NOTE_TH}
      updatedAt={women.lastUpdatedAt}
      stale={
        women.error
          ? {
              message: 'การเชื่อมต่อล้มเหลว — แสดงแผนที่เดิมจากแคช',
              onRetry: () => void women.mutate(),
              refreshSeconds: LIST_PAGE.refreshMs / 1000,
            }
          : null
      }
    >
      <div className="grid grid-cols-1 items-start gap-5 @min-[1000px]:grid-cols-[minmax(0,1fr)_360px]">
        <section
          aria-label="แผนที่จังหวัด"
          className="overflow-hidden rounded-2xl bg-surface-card shadow-soft"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-4">
            <SegmentedToggle
              label="ข้อมูลบนแผนที่"
              options={LAYER_OPTIONS}
              value={layer}
              onChange={setLayer}
            />
            {can3d && (
              <SegmentedToggle
                label="แบบแผนที่"
                options={VIEW_OPTIONS}
                value={view}
                onChange={setView}
              />
            )}
          </div>
          <div className="h-[clamp(24rem,68vh,46rem)]">
            {in3d ? (
              <ProvinceScene
                provinceCode={provinceCode}
                layer={layer}
                hospitals={dash.hospitals}
                routes={dash.referralRoutes}
                areas={map.areas}
                selected={homes ? area : null}
                onSelect={({ kind, id }) => (kind === 'area' ? setArea(id) : openHospital(id))}
                zoomable
              />
            ) : homes && provinceCode in AREA_SHAPES_SRC ? (
              <AreaStreetMap
                provinceCode={provinceCode}
                areas={map.areas}
                selected={area}
                onSelect={setArea}
              />
            ) : (
              <ProvinceMap hospitals={dash.hospitals} onSelect={openHospital} size="full" />
            )}
          </div>
          {(in3d || homes) && (
            <div className="border-t border-border px-5 py-3">
              <MapLayerLegend
                layer={layer}
                most={map.areas[0]?.total ?? 0}
                hasRoutes={in3d && dash.referralRoutes.length > 0}
              />
            </div>
          )}
        </section>
        <div className="flex min-w-0 flex-col gap-5">
          {homes ? (
            <HomesPanel map={map} selected={chosen} onSelect={setArea} />
          ) : (
            <section
              aria-label="โรงพยาบาล"
              className="overflow-hidden rounded-2xl bg-surface-card shadow-soft"
            >
              <h2 className="border-b border-border px-5 py-4 text-title text-ink">โรงพยาบาล</h2>
              <HospitalList hospitals={dash.hospitals} />
              {missing.length > 0 && (
                <p className="border-t border-border px-5 py-3 text-caption text-ink-muted">
                  ไม่มีพิกัดบนแผนที่: {missing.map((h) => h.name).join(', ')}
                </p>
              )}
            </section>
          )}
        </div>
      </div>
    </ListPageLayout>
  );
}

// useSearchParams needs a Suspense boundary in prerendered pages.
export default function MapPage() {
  return (
    <Suspense fallback={<LoadingState message="กำลังโหลด..." />}>
      <MapBoard />
    </Suspense>
  );
}
