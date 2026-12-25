// Province-map pins outside the kiosk: the number of women in labour at each
// hospital. Hospitals with nobody in labour shrink to a dot so the busy ones
// stand out. Styles: `.kk-count-pin` in globals.css.

import { mapPalette, type MapMode } from '@/config/map-palette';
import type { DashboardHospital } from '@/types/api';
import { hasRecentData } from '@/lib/sync-age';

export type PinRisk = 'high' | 'medium' | 'low' | 'unknown';

/** What a pin's colour says. A known risk stays, however old it is; "nobody at
 *  risk" is only said when the hospital sent data within the last day. */
export function pinRisk(h: DashboardHospital | undefined, now: Date = new Date()): PinRisk {
  if (!h) return 'unknown';
  if (h.counts.high > 0) return 'high';
  // HR3 pregnancies are amber: red stays for women in labour.
  if (h.counts.medium > 0 || h.ancCounts.hr3 > 0) return 'medium';
  if (!hasRecentData(h.lastSyncAt, now)) return 'unknown';
  return h.counts.low > 0 || h.ancCounts.total > 0 ? 'low' : 'unknown';
}

const PIN_COLOR: Record<PinRisk, 'high' | 'med' | 'low' | 'idle'> = {
  high: 'high',
  medium: 'med',
  low: 'low',
  unknown: 'idle',
};

/** The same colour for a hospital on every map. */
export const hospitalColor = (h: DashboardHospital | undefined, mode: MapMode): string =>
  mapPalette(mode)[PIN_COLOR[pinRisk(h)]];

const COUNT_PX = 28;
const DOT_PX = 13;

export interface CountPinInput {
  /** Risk colour from the map palette. */
  color: string;
  /** Women in labour (server aggregate). */
  count: number;
  isHigh: boolean;
  isSelected: boolean;
  isOffline: boolean;
}

export function countPin({ color, count, isHigh, isSelected, isOffline }: CountPinInput): {
  html: string;
  sizePx: number;
} {
  const sizePx = count > 0 ? COUNT_PX : DOT_PX;
  const classes = [
    'kk-count-pin',
    count > 0 ? '' : 'kk-count-pin--dot',
    isHigh ? 'kk-count-pin--high' : '',
    isSelected ? 'kk-count-pin--selected' : '',
    isOffline ? 'kk-count-pin--offline' : '',
  ]
    .filter(Boolean)
    .join(' ');
  return {
    html: `<div class="${classes}" style="--pin-color:${color};--pin-size:${sizePx}px">${count > 0 ? count : ''}</div>`,
    sizePx,
  };
}
