// What the 3D province shows for given counts: heights, shades, arcs and which
// names fit. No drawing here, so the rules can be tested without WebGL.
import type { ReferralRoute } from '@/types/api';
import type { GroundPoint } from './geometry';

/** Longer side of the province, in scene units; the heights below go with it. */
export const PROVINCE_SIZE = 100;

export const AREA_BASE_HEIGHT = 1.6;
export const AREA_MAX_HEIGHT = 18;

/** Height of every sub-district: its women as a share of the busiest one. */
export function areaHeights(counts: ReadonlyMap<string, number>): Map<string, number> {
  const most = Math.max(0, ...counts.values());
  const rise = most > 0 ? (AREA_MAX_HEIGHT - AREA_BASE_HEIGHT) / most : 0;
  return new Map([...counts].map(([code, women]) => [code, AREA_BASE_HEIGHT + women * rise]));
}

const LEAST_VISIBLE_SHADE = 0.15;

/** 0 to 1 along the colour ramp. Square root, so small counts still differ. */
export function areaShade(count: number, most: number): number {
  if (count <= 0 || most <= 0) return 0;
  return LEAST_VISIBLE_SHADE + (1 - LEAST_VISIBLE_SHADE) * Math.sqrt(count / most);
}

/** Between two #rrggbb colours, as a CSS gradient mixes them. */
export function mixColor(from: string, to: string, share: number): string {
  const channel = (hex: string, i: number) => parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16);
  const mixed = [0, 1, 2].map((i) => {
    const start = channel(from, i);
    return Math.round(start + (channel(to, i) - start) * share);
  });
  return `#${mixed.map((c) => c.toString(16).padStart(2, '0')).join('')}`;
}

const COLUMN_MAX_HEIGHT = 22;
/** Full height is only reached from this many women. */
const COLUMN_FULL_COUNT = 5;

/** Height of a hospital's column for the women in labour there. */
export function columnHeight(count: number, most: number): number {
  return (Math.max(0, count) / Math.max(most, COLUMN_FULL_COUNT)) * COLUMN_MAX_HEIGHT;
}


export interface ArcShape {
  key: string;
  from: GroundPoint;
  to: GroundPoint;
  /** Ground position under the top of the arc. */
  mid: GroundPoint;
  height: number;
  width: number;
}

const ARC_RISE = 0.34;
const ARC_BEND = 0.12;

/** One arc per route, bent to its own left so two directions stay apart. */
export function routeArcs(
  routes: readonly ReferralRoute[],
  places: ReadonlyMap<string, GroundPoint>,
): ArcShape[] {
  return routes.flatMap(({ from: origin, to: destination, count }) => {
    const from = places.get(origin);
    const to = places.get(destination);
    if (!from || !to || origin === destination) return [];
    const [dx, dz] = [to.x - from.x, to.z - from.z];
    return [
      {
        key: `${origin}-${destination}`,
        from,
        to,
        mid: {
          x: (from.x + to.x) / 2 + dz * ARC_BEND,
          z: (from.z + to.z) / 2 - dx * ARC_BEND,
        },
        height: 4 + Math.hypot(dx, dz) * ARC_RISE,
        width: Math.min(0.55, 0.16 + 0.07 * (count - 1)),
      },
    ];
  });
}

export interface LabelBox {
  id: string;
  /** Centre of the label's lower edge, in pixels. */
  x: number;
  y: number;
  width: number;
  height: number;
  priority: number;
}

/** The labels that fit without covering each other, most important first. */
export function placeLabels(
  labels: readonly LabelBox[],
  view: { width: number; height: number },
): Set<string> {
  const placed: LabelBox[] = [];
  for (const label of [...labels].sort((a, b) => b.priority - a.priority)) {
    const inside =
      label.x - label.width / 2 >= 0 &&
      label.x + label.width / 2 <= view.width &&
      label.y - label.height >= 0 &&
      label.y <= view.height;
    const free = placed.every(
      (other) =>
        Math.abs(label.x - other.x) >= (label.width + other.width) / 2 ||
        label.y <= other.y - other.height ||
        other.y <= label.y - label.height,
    );
    if (inside && free) placed.push(label);
  }
  return new Set(placed.map((label) => label.id));
}
