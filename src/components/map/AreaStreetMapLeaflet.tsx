'use client';

import { useMemo } from 'react';
import { GeoJSON, MapContainer, TileLayer, Tooltip, ZoomControl } from 'react-leaflet';
import type { LatLngBoundsExpression } from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { AreaTooltip } from '@/components/dashboard/province3d/AreaTooltip';
import { ErrorState } from '@/components/shared/ErrorState';
import { COLOR } from '@/config/design-tokens';
import { OSM_TILES } from '@/config/map-palette';
import { useAreaShapes } from '@/hooks/useAreaShapes';
import { outerRings } from '@/lib/province3d/geometry';
import { areaShade } from '@/lib/province3d/scene-model';
import { sceneTheme } from '@/lib/province3d/theme';
import type { PregnancyMapArea } from '@/types/api';

const [, MOST] = sceneTheme('light').ramp;
/** The streets stay readable under the busiest sub-district. */
const FULL_OPACITY = 0.75;

export default function AreaStreetMapLeaflet({
  provinceCode,
  areas,
  selected,
  onSelect,
}: {
  provinceCode: string;
  areas: PregnancyMapArea[];
  selected: string | null;
  onSelect: (code: string) => void;
}) {
  const { shapes, failed } = useAreaShapes(provinceCode);
  const byCode = useMemo(() => new Map(areas.map((area) => [area.code, area])), [areas]);
  const bounds = useMemo<LatLngBoundsExpression | null>(() => {
    const points = shapes?.amphoe.features.flatMap((f) => outerRings(f).flat()) ?? [];
    if (points.length === 0) return null;
    const lons = points.map(([lon]) => lon);
    const lats = points.map(([, lat]) => lat);
    return [
      [Math.min(...lats), Math.min(...lons)],
      [Math.max(...lats), Math.max(...lons)],
    ];
  }, [shapes]);

  if (failed) {
    return (
      <ErrorState message="โหลดขอบเขตตำบลไม่สำเร็จ" remedy="ตรวจสอบอินเทอร์เน็ต แล้วเปิดหน้านี้ใหม่" />
    );
  }
  if (!shapes || !bounds) {
    return (
      <div className="grid h-full w-full place-items-center bg-surface-muted">
        <span className="text-label text-ink-muted">กำลังโหลดแผนที่…</span>
      </div>
    );
  }
  const most = areas[0]?.total ?? 0;
  return (
    <div className="isolate h-full w-full">
      <MapContainer
        bounds={bounds}
        zoomControl={false}
        zoomSnap={0.25}
        minZoom={7}
        maxZoom={15}
        style={{ height: '100%', width: '100%' }}
      >
        <TileLayer url={OSM_TILES.url} attribution={OSM_TILES.attribution} />
        {shapes.tambons.features.map((feature) => {
          const { code, name, district } = feature.properties;
          const area = byCode.get(code);
          const chosen = code === selected;
          return (
            <GeoJSON
              key={code}
              data={feature}
              style={{
                color: chosen ? COLOR.ink : COLOR.brand,
                weight: chosen ? 3 : 0.6,
                fillColor: MOST,
                fillOpacity: areaShade(area?.total ?? 0, most) * FULL_OPACITY,
              }}
              eventHandlers={{ click: () => onSelect(code) }}
            >
              <Tooltip sticky opacity={1}>
                <AreaTooltip name={name} districtName={district} area={area ?? 'nobody'} />
              </Tooltip>
            </GeoJSON>
          );
        })}
        <ZoomControl position="bottomright" />
      </MapContainer>
    </div>
  );
}
