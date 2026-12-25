// The wall display's map: the dark 3D province, or the flat one where the
// display cannot draw it. The colour key stays in KioskDashboard.
'use client';

import { ProvinceMap } from '@/components/dashboard/ProvinceMap';
import { ProvinceScene } from '@/components/dashboard/province3d/ProvinceScene';
import { useScene3d } from '@/hooks/useScene3d';
import type { DashboardHospital, ReferralRoute } from '@/types/api';

const NO_AREAS: never[] = [];

export function KioskMap({
  hospitals,
  routes,
  provinceCode,
  selected,
  onSelect,
}: {
  hospitals: DashboardHospital[];
  routes: ReferralRoute[];
  provinceCode: string | null;
  selected: string | null;
  onSelect: (hcode: string | null) => void;
}) {
  const show3d = useScene3d(provinceCode);
  if (!show3d || !provinceCode) {
    return (
      <ProvinceMap
        hospitals={hospitals}
        selected={selected}
        onSelect={onSelect}
        mode="kiosk"
        size="full"
      />
    );
  }
  return (
    <ProvinceScene
      provinceCode={provinceCode}
      layer="labor"
      hospitals={hospitals}
      routes={routes}
      areas={NO_AREAS}
      mode="kiosk"
      selected={selected}
      onSelect={({ id }) => onSelect(id)}
      drifting
    />
  );
}
