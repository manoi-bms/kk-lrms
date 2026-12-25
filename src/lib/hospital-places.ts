// Where each hospital stands on a map. Shared by the street map and the 3D map
// so a hospital is never in two places.
import { isNonReportingHcode } from '@/config/hospital-network';
import { HOSPITAL_COORDS } from '@/data/kk-hospital-coords';
import type { DashboardHospital } from '@/types/api';

export interface Coord {
  lat: number;
  lon: number;
}

/** What the operator entered, then the known position of the hospital, then the
 *  middle of its district. Null when none of them is known. */
export function resolveHospitalCoord(
  h: Pick<DashboardHospital, 'hcode' | 'lat' | 'lon' | 'districtCode'>,
  districtCentroids: Readonly<Record<string, Coord>>,
): Coord | null {
  if (typeof h.lat === 'number' && typeof h.lon === 'number') return { lat: h.lat, lon: h.lon };
  const known = HOSPITAL_COORDS[h.hcode];
  if (known) return { lat: known.lat, lon: known.lon };
  return (h.districtCode && districtCentroids[h.districtCode]) || null;
}

export interface PlacedHospital {
  hospital: DashboardHospital;
  coord: Coord;
}

export function placeHospitals(
  hospitals: readonly DashboardHospital[],
  districtCentroids: Readonly<Record<string, Coord>>,
): { placed: PlacedHospital[]; missing: DashboardHospital[] } {
  const placed: PlacedHospital[] = [];
  const missing: DashboardHospital[] = [];
  for (const hospital of hospitals) {
    if (isNonReportingHcode(hospital.hcode)) continue;
    const coord = resolveHospitalCoord(hospital, districtCentroids);
    if (coord) placed.push({ hospital, coord });
    else missing.push(hospital);
  }
  return { placed, missing };
}
