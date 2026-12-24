// Real-map implementation of the Province overview — uses Leaflet + OSM tiles
// so surrounding provinces are visible while Khon Kaen is highlighted in the
// middle. Hospital pins are placed at real OSM-verified coordinates where
// available, with district-centroid fallback for hospitals OSM didn't have.
//
// This file MUST NOT be imported at the module level from a server component
// because Leaflet accesses `window` on import. `ProvinceMap.tsx` dynamically
// imports this with `ssr: false` to satisfy Next.js SSR boundaries.
'use client';

import { COLOR } from '@/config/design-tokens';
import {
  classifyHospitalLink,
  kioskLinkText,
  type HospitalLinkStatus,
} from '@/config/hospital-status';
import { HospitalMapTooltip } from './HospitalMapTooltip';
import { KioskMapTooltip } from './KioskMapTooltip';
import { MapStatusLegend } from './MapStatusLegend';
import { countPin, pinRisk, type PinRisk } from '@/lib/map-pin';
import { mapBackground, mapPalette, type MapPalette } from '@/config/map-palette';
import { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import useSWR from 'swr';
import {
  MapContainer,
  TileLayer,
  GeoJSON,
  Marker,
  Tooltip,
  ZoomControl,
  useMap,
} from 'react-leaflet';
import L, { type LatLngExpression, type LatLngBoundsExpression, type DivIcon } from 'leaflet';
import 'leaflet/dist/leaflet.css';
import type { FeatureCollection } from 'geojson';
import type { DashboardHospital } from '@/types/api';
import { combinedWorkload } from '@/config/hospital-network';
import { ConnectionStatus as ConnectionStatusEnum, HospitalLevel } from '@/types/domain';
import { HOSPITAL_COORDS } from '@/data/kk-hospital-coords';
import { KK_GEOJSON } from '@/data/kk-province-geojson';
import {
  loadProvinceShapes,
  computeBounds,
  districtCentroids,
  type ProvinceShapes,
} from '@/lib/thai-geo-shapes';

interface ProvinceMapLeafletProps {
  hospitals: DashboardHospital[];
  selected?: string | null;
  onSelect?: (hcode: string | null) => void;
  mode?: 'light' | 'kiosk';
  size?: 'mini' | 'full';
}

interface WeightPreset {
  amphoeWeight: number;
  boundaryWeight: number;
  /** Multiplier applied to the level+activity base radius to derive pin pixels. */
  pinMult: number;
  /** Minimum pin pixel size (floor). */
  pinMinPx: number;
  /** Maximum pin pixel size (cap so A_S with peak load doesn't dwarf the viewport). */
  pinMaxPx: number;
}

const WEIGHTS: Record<'mini' | 'full', WeightPreset> = {
  mini: {
    amphoeWeight: 0.5,
    boundaryWeight: 1.2,
    pinMult: 1.2,
    pinMinPx: 11,
    pinMaxPx: 20,
  },
  full: {
    amphoeWeight: 1,
    boundaryWeight: 2.5,
    pinMult: 2.2,
    pinMinPx: 20,
    pinMaxPx: 42,
  },
};

// ─── Kiosk hospital pin ─────────────────────────────────────────────────
// Renders a real "hospital sign" marker: rounded square, colored by risk
// tier, with a medical cross glyph. Pulse halo + offline cross are driven
// by CSS classes in globals.css (`.kk-pin--*`).

const HOSPITAL_CROSS_SVG =
  '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">' +
  '<path d="M10 4h4v6h6v4h-6v6h-4v-6H4v-4h6z" fill="currentColor"/>' +
  '</svg>';

const PIN_STATUS_CLASS: Record<HospitalLinkStatus, string> = {
  online: 'kk-pin__status--online',
  blocked: 'kk-pin__status--blocked',
  offline: 'kk-pin__status--offline',
  noSync: 'kk-pin__status--unknown',
  unknown: 'kk-pin__status--unknown',
};

/** Pages: a count pin (see lib/map-pin). */
function buildCountIcon(params: Parameters<typeof countPin>[0]): { icon: DivIcon; sizePx: number } {
  const { html, sizePx } = countPin(params);
  return {
    icon: L.divIcon({
      html,
      className: '',
      iconSize: [sizePx, sizePx],
      iconAnchor: [sizePx / 2, sizePx / 2],
    }),
    sizePx,
  };
}

function buildHospitalIcon(params: {
  color: string;
  sizePx: number;
  isHigh: boolean;
  isSelected: boolean;
  connectionStatus: 'ONLINE' | 'OFFLINE' | 'UNKNOWN';
  syncStatus: 'OK' | 'BLOCKED' | 'NEVER_SYNCED';
  syncBlockedReason: string | null;
}): DivIcon {
  const { color, sizePx, isHigh, isSelected, connectionStatus, syncStatus, syncBlockedReason } =
    params;
  const isOffline = connectionStatus === 'OFFLINE';
  const classes = [
    'kk-pin',
    isHigh ? 'kk-pin--high' : '',
    isSelected ? 'kk-pin--selected' : '',
    isOffline ? 'kk-pin--offline' : '',
  ]
    .filter(Boolean)
    .join(' ');
  // Corner status dot priority:
  //   BLOCKED  → amber (sync suspended; tunnel may still be ONLINE)
  //   OFFLINE  → red   (tunnel unreachable)
  //   ONLINE   → green
  //   UNKNOWN / NEVER_SYNCED → gray
  // Amber (not orange) for BLOCKED so it stays distinguishable from the
  // red OFFLINE dot at 6–9 px — orange-vs-red at that size was confusing.
  // BLOCKED takes priority over ONLINE so the operator doesn't read a
  // healthy tunnel as a healthy sync. NEVER_SYNCED falls under UNKNOWN
  // visually since it's a similar "no data flowing" message.
  const link = classifyHospitalLink(connectionStatus, syncStatus);
  const statusClass = PIN_STATUS_CLASS[link];
  const statusTitle = kioskLinkText(connectionStatus, syncStatus, syncBlockedReason).pinTitle;
  const html =
    `<div class="${classes}" style="--kk-pin-color:${color};--kk-pin-size:${sizePx}px">` +
    '<div class="kk-pin__halo"></div>' +
    `<div class="kk-pin__body">${HOSPITAL_CROSS_SVG}</div>` +
    `<div class="kk-pin__status ${statusClass}" title="${statusTitle}" aria-label="${statusTitle}"></div>` +
    '</div>';
  // Oversize the icon bounds so the halo animation isn't clipped.
  const bound = sizePx * 2;
  return L.divIcon({
    html,
    className: '',
    iconSize: [bound, bound],
    iconAnchor: [bound / 2, bound / 2],
  });
}

// Khon Kaen province roughly spans 15.6–17.1 °N × 101.75–103.2 °E.
// Fit-bounds ensures the province fills the viewport regardless of aspect.
const KK_BOUNDS: LatLngBoundsExpression = [
  [15.55, 101.65],
  [17.15, 103.25],
];
const KK_CENTER: LatLngExpression = [16.35, 102.45];

// Pin radius by SAP/legacy tier. Larger pins for higher-tier referral
// receivers so the operator can spot the hub at province-level zoom.
// Falls through to DEFAULT_RADIUS for any tier not in the map.
const LEVEL_BASE_RADIUS: Partial<Record<HospitalLevel, number>> = {
  // SAP framework (อ.ก.พ. 3/2568)
  [HospitalLevel.P_PLUS]: 13,
  [HospitalLevel.P]: 12,
  [HospitalLevel.A_PLUS]: 11,
  [HospitalLevel.A]: 10,
  [HospitalLevel.S_PLUS]: 9,
  [HospitalLevel.S]: 8,
  [HospitalLevel.S_C]: 7,
  [HospitalLevel.M]: 8,
  [HospitalLevel.F]: 7,
  // Legacy
  [HospitalLevel.A_S]: 11,
  [HospitalLevel.M1]: 9,
  [HospitalLevel.M2]: 8,
  [HospitalLevel.F1]: 8,
  [HospitalLevel.F2]: 7,
  [HospitalLevel.F3]: 6,
};
const DEFAULT_RADIUS = 7;

// Boost thresholds are in combined-workload units (labor + weighted ANC —
// see config/hospital-network.ts), so an ANC-only hospital with a large
// registry still grows its pin even when the labor floor is empty.
function activeCountRadiusBoost(workload: number): number {
  if (workload === 0) return 0;
  if (workload < 3) return 1;
  if (workload < 6) return 3;
  return 5;
}

const PIN_COLOR: Record<PinRisk, keyof MapPalette> = {
  high: 'high',
  medium: 'med',
  low: 'low',
  unknown: 'idle',
};

function riskColor(live: DashboardHospital | undefined, palette: MapPalette): string {
  return palette[PIN_COLOR[pinRisk(live)]];
}

interface PinEntry {
  hcode: string;
  name: string;
  coord: { lat: number; lon: number };
  level: HospitalLevel;
  live: DashboardHospital | undefined;
  sizePx: number;
  color: string;
  isSel: boolean;
  isOnline: boolean;
  isHigh: boolean;
  icon: DivIcon;
}

interface ActiveMap {
  bounds: LatLngBoundsExpression;
  center: LatLngExpression;
  districtsFC: FeatureCollection;
  provinceFC: FeatureCollection;
}

const KK_PROVINCE_CODE = '40';

export default function ProvinceMapLeaflet({
  hospitals,
  selected,
  onSelect,
  mode = 'light',
  size = 'mini',
}: ProvinceMapLeafletProps) {
  const router = useRouter();
  const palette = mapPalette(mode);
  const w = WEIGHTS[size];

  // Active province drives which shapes + pin list are rendered. A missing
  // config means default to Khon Kaen so first-run deployments don't blank.
  const { data: configData } = useSWR<{ config: { active_province_code?: string } }>(
    '/api/admin/config',
  );
  const activeProvince = configData?.config?.active_province_code ?? KK_PROVINCE_CODE;

  // For non-KK provinces we fetch the full Thailand GeoJSON + filter to the
  // active province at runtime. KK keeps using the pre-simplified inline
  // KK_GEOJSON to avoid the 6 MB network round-trip (regression-safe path).
  // Null SWR key when KK means no fetch runs — SWR also cache-dedupes the
  // result, so flipping between provinces is instant after first load.
  const { data: loadedShapes } = useSWR<ProvinceShapes>(
    activeProvince === KK_PROVINCE_CODE ? null : ['thai-geo-shapes', activeProvince],
    () => loadProvinceShapes(activeProvince),
  );

  const liveByHcode = useMemo(() => new Map(hospitals.map((h) => [h.hcode, h])), [hospitals]);

  const tileUrl =
    mode === 'kiosk'
      ? 'https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png'
      : 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png';
  const tileAttribution =
    mode === 'kiosk' ? '© OpenStreetMap contributors, © CARTO' : '© OpenStreetMap contributors';

  const handleMarkerClick = (hcode: string) => {
    if (onSelect) onSelect(hcode === selected ? null : hcode);
    else router.push(`/hospitals/${hcode}`);
  };

  // Build the active shapes + a coord resolver. For KK this is effectively a
  // no-op wrapper around the inline assets; for other provinces we compute
  // bounds + district centroids from the fetched GeoJSON.
  const activeMap: ActiveMap | null = useMemo(() => {
    if (activeProvince === KK_PROVINCE_CODE) {
      return {
        bounds: KK_BOUNDS,
        center: KK_CENTER,
        districtsFC: KK_GEOJSON,
        provinceFC: KK_GEOJSON,
      };
    }
    if (!loadedShapes) return null;
    const bbox = computeBounds(loadedShapes.province);
    if (!bbox) return null;
    const center: LatLngExpression = [(bbox[0][0] + bbox[1][0]) / 2, (bbox[0][1] + bbox[1][1]) / 2];
    return {
      bounds: bbox,
      center,
      districtsFC: loadedShapes.districts,
      provinceFC: loadedShapes.province,
    };
  }, [activeProvince, loadedShapes]);

  const centroidByDistrict = useMemo(() => {
    if (activeProvince === KK_PROVINCE_CODE || !loadedShapes) return {};
    return districtCentroids(loadedShapes.districts);
  }, [activeProvince, loadedShapes]);

  const hospitalPins: PinEntry[] = useMemo(() => {
    const buildPin = (
      hcode: string,
      name: string,
      level: HospitalLevel,
      coord: { lat: number; lon: number },
    ): PinEntry => {
      const live = liveByHcode.get(hcode);
      const baseRadius =
        (LEVEL_BASE_RADIUS[level] ?? DEFAULT_RADIUS) +
        activeCountRadiusBoost(
          combinedWorkload(live?.counts ?? { total: 0 }, live?.ancCounts ?? { total: 0 }),
        );
      const kioskPx = Math.round(
        Math.min(w.pinMaxPx, Math.max(w.pinMinPx, baseRadius * w.pinMult)),
      );
      const color = riskColor(live, palette);
      const isSel = selected === hcode;
      // Status is tri-state: ONLINE / OFFLINE / UNKNOWN. Anything not
      // explicitly set falls back to UNKNOWN so a hospital we've never
      // reached doesn't visually pose as ONLINE.
      const rawStatus = live?.connectionStatus;
      const connectionStatus: 'ONLINE' | 'OFFLINE' | 'UNKNOWN' =
        rawStatus === ConnectionStatusEnum.ONLINE
          ? 'ONLINE'
          : rawStatus === ConnectionStatusEnum.OFFLINE
            ? 'OFFLINE'
            : 'UNKNOWN';
      const isOnline = connectionStatus === 'ONLINE';
      const isHigh = !!live && live.counts.high > 0;
      const syncStatus = live?.syncStatus ?? 'NEVER_SYNCED';
      const syncBlockedReason = live?.syncBlockedReason ?? null;
      const { icon, sizePx } =
        mode === 'kiosk'
          ? {
              icon: buildHospitalIcon({
                color,
                sizePx: kioskPx,
                isHigh,
                isSelected: isSel,
                connectionStatus,
                syncStatus,
                syncBlockedReason,
              }),
              sizePx: kioskPx,
            }
          : buildCountIcon({
              color,
              count: live?.counts.total ?? 0,
              isHigh,
              isSelected: isSel,
              isOffline: connectionStatus === 'OFFLINE',
            });
      return {
        hcode,
        name,
        coord,
        level,
        live,
        sizePx,
        color,
        isSel,
        isOnline,
        isHigh,
        icon,
      };
    };

    // Single source of truth: the `hospitals` prop (what the caller fetched
    // from /api/dashboard or /api/admin/hospitals). Previously the KK path
    // iterated the hardcoded KK_HOSPITALS config, so pins showed for all 26
    // MOPH facilities even when the admin list was empty. That was wrong for
    // the admin page — fixed by iterating the prop everywhere.
    if (!activeMap) return [];
    const [sw, ne] = activeMap.bounds as [[number, number], [number, number]];
    const fallback = { lat: (sw[0] + ne[0]) / 2, lon: (sw[1] + ne[1]) / 2 };

    // Resolve coord per-hospital:
    //   1. operator-entered lat/lon on the hospital row
    //   2. the pre-mapped HOSPITAL_COORDS table (KK only — 26 known hcodes)
    //   3. amphoe centroid via districtCode (works for any province whose
    //      shapes are loaded)
    //   4. province center (so an unmapped hospital is still reachable)
    const pins: PinEntry[] = [];
    for (const h of hospitals) {
      let coord: { lat: number; lon: number } | null = null;
      if (typeof h.lat === 'number' && typeof h.lon === 'number') {
        coord = { lat: h.lat, lon: h.lon };
      } else if (HOSPITAL_COORDS[h.hcode]) {
        coord = HOSPITAL_COORDS[h.hcode];
      } else if (h.districtCode && centroidByDistrict[h.districtCode]) {
        coord = centroidByDistrict[h.districtCode];
      } else {
        coord = fallback;
      }
      pins.push(buildPin(h.hcode, h.name, h.level, coord));
    }
    return pins;
  }, [activeMap, hospitals, liveByHcode, centroidByDistrict, selected, palette, w, mode]);

  if (!activeMap) {
    return (
      <div
        className="grid h-full w-full place-items-center"
        style={{
          background: mapBackground(mode),
          isolation: 'isolate',
        }}
      >
        <span className="text-label text-ink-muted">กำลังโหลดแผนที่…</span>
      </div>
    );
  }

  return (
    <div className="flex h-full w-full flex-col">
      <div
        className="relative min-h-0 w-full flex-1 overflow-hidden"
        style={{
          background: mapBackground(mode),
          // Contain Leaflet's internal pane z-indexes (200–700) so they
          // can't render on top of modal dialogs or page chrome.
          isolation: 'isolate',
        }}
      >
        <MapContainer
          key={activeProvince}
          bounds={activeMap.bounds}
          center={activeMap.center}
          style={{ height: '100%', width: '100%', background: 'transparent' }}
          scrollWheelZoom
          zoomControl={false}
          attributionControl
          minZoom={7}
          // Finer steps let the province fill a small panel; the kiosk keeps whole steps.
          zoomSnap={mode === 'kiosk' ? 1 : 0.25}
          maxZoom={13}
        >
          <TileLayer
            attribution={tileAttribution}
            url={tileUrl}
            opacity={mode === 'kiosk' ? 0.85 : 0.95}
          />

          {/* Amphoe outlines (subtle, interior hairlines) */}
          <GeoJSON
            data={activeMap.districtsFC}
            style={{
              color: palette.amphoeStroke,
              weight: w.amphoeWeight,
              fillColor: palette.boundaryFill,
              fillOpacity: 1,
            }}
          />

          {/* Province-wide outline — drawn thicker, no fill, on top of tiles */}
          <GeoJSON
            data={activeMap.provinceFC}
            style={{
              color: palette.boundaryStroke,
              weight: w.boundaryWeight,
              fill: false,
              dashArray: mode === 'kiosk' ? '4 3' : undefined,
            }}
            pane="overlayPane"
            interactive={false}
          />

          {/* Hospital markers — rendered as hospital-sign divIcons (risk-colored
             square with a medical cross). Pulse halo on HIGH risk via CSS.
             Tooltip direction is picked dynamically per pin so the popup
             never gets clipped by the map div edge — see HospitalMarker. */}
          {hospitalPins.map((pin) => (
            <HospitalMarker
              key={pin.hcode}
              pin={pin}
              onClick={handleMarkerClick}
              kiosk={mode === 'kiosk'}
            />
          ))}

          <ZoomControl position="bottomright" />
        </MapContainer>

        {/* Kiosk keeps its top-left overlay (frozen look); it sits above the
          Leaflet pane via z-index. */}
        {mode === 'kiosk' && <MapStatusLegend mode={mode} />}
      </div>
      {/* Light mode: legend below the map pane so it never covers markers. */}
      {mode !== 'kiosk' && <MapStatusLegend mode={mode} />}
    </div>
  );
}

// Wraps Marker + Tooltip with direction-aware placement so the rich
// tooltip never gets clipped by the map container edges. The
// tooltip is ~280 × ~150 px, so we estimate the half-extents below and
// re-pick a direction whenever the pointer enters the marker. Re-picking
// on hover (not on every map move) keeps the cost trivial.
function HospitalMarker({
  pin,
  onClick,
  kiosk,
}: {
  pin: PinEntry;
  onClick: (hcode: string) => void;
  kiosk: boolean;
}) {
  const map = useMap();
  const [direction, setDirection] = useState<'top' | 'bottom' | 'left' | 'right'>('top');

  // Approx tooltip extents — keep generous so we err on the side of safety
  // and pick a different direction even if the pin is moderately close to
  // the edge. Real tooltip min-width is 220, max-width 280, body height
  // varies with content (~110 px when no risks, up to ~170 with HR3 chip
  // + sync footer). Padding + arrow add ~12 px on the anchor side.
  const TT_HALF_W = 150;
  const TT_HEIGHT = 180;

  const recompute = () => {
    if (!map) return;
    const cp = map.latLngToContainerPoint([pin.coord.lat, pin.coord.lon]);
    const size = map.getSize();
    const room = {
      top: cp.y,
      bottom: size.y - cp.y,
      left: cp.x,
      right: size.x - cp.x,
    };
    // Prefer vertical (top/bottom) — feels more natural for map pins.
    // Switch to a horizontal direction only when neither vertical fits.
    if (room.top >= TT_HEIGHT) {
      setDirection('top');
      return;
    }
    if (room.bottom >= TT_HEIGHT) {
      setDirection('bottom');
      return;
    }
    if (room.right >= TT_HALF_W * 2) {
      setDirection('right');
      return;
    }
    setDirection('left');
  };

  // Direction-dependent offset so the tooltip clears the pin body. Leaflet
  // adds its own ~6 px gap from the arrow; we layer pin radius on top.
  const offset: [number, number] =
    direction === 'top'
      ? [0, -pin.sizePx / 2]
      : direction === 'bottom'
        ? [0, pin.sizePx / 2]
        : direction === 'left'
          ? [-pin.sizePx / 2, 0]
          : [pin.sizePx / 2, 0];

  return (
    <Marker
      position={[pin.coord.lat, pin.coord.lon]}
      icon={pin.icon}
      eventHandlers={{
        click: () => onClick(pin.hcode),
        mouseover: recompute,
      }}
    >
      <Tooltip
        direction={direction}
        offset={offset}
        sticky
        // Leaflet's 0.9 lets the pins underneath show through the text.
        opacity={kiosk ? 0.9 : 1}
        className={kiosk ? 'kk-map-tooltip' : undefined}
      >
        {kiosk ? (
          <KioskMapTooltip pin={pin} />
        ) : (
          <HospitalMapTooltip name={pin.name} hospital={pin.live} />
        )}
      </Tooltip>
    </Marker>
  );
}
