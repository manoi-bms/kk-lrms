// Turns the province's boundary shapes into flat scene coordinates. The scene's
// ground is the x/z plane: x runs east, z runs south, toward the viewer.
import type { Feature, FeatureCollection, MultiPolygon, Polygon } from 'geojson';

export interface AreaProps {
  /** MOPH code: four digits for a district, six for a sub-district. */
  code: string;
  name: string;
}

type AreaFeature<P extends AreaProps = AreaProps> = Feature<Polygon | MultiPolygon, P>;

/** public/geo/khon-kaen-tambons.json */
export interface AreaShapes {
  source: string;
  tambons: FeatureCollection<Polygon | MultiPolygon, AreaProps & { district: string }>;
  amphoe: FeatureCollection<Polygon | MultiPolygon, AreaProps>;
}

export type LonLat = [number, number];

export interface GroundPoint {
  x: number;
  z: number;
}

export type Projection = (point: LonLat) => GroundPoint;

/** The outline of each separate piece of an area; none of them has holes. */
export function outerRings(feature: AreaFeature): LonLat[][] {
  const { geometry } = feature;
  const polygons = geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates;
  return polygons.map(([outer]) => outer as LonLat[]);
}

/** Centres the shapes on the origin and scales their longer side to `size`. */
export function createProjection(features: readonly AreaFeature[], size: number): Projection {
  let [west, south, east, north] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const [lon, lat] of features.flatMap((f) => outerRings(f).flat())) {
    west = Math.min(west, lon);
    east = Math.max(east, lon);
    south = Math.min(south, lat);
    north = Math.max(north, lat);
  }
  const midLon = (west + east) / 2;
  const midLat = (south + north) / 2;
  // A province is small enough for this to be true to well under a pixel.
  const lonScale = Math.cos((midLat * Math.PI) / 180);
  const scale = size / Math.max((east - west) * lonScale, north - south);
  return ([lon, lat]) => ({
    x: (lon - midLon) * lonScale * scale,
    z: (midLat - lat) * scale,
  });
}

function signedArea(ring: readonly LonLat[]): number {
  let twice = 0;
  for (let i = 0; i < ring.length - 1; i++)
    twice += ring[i][0] * ring[i + 1][1] - ring[i + 1][0] * ring[i][1];
  return twice / 2;
}

/** Of a closed ring, in square units of its coordinates. */
export const areaOf = (ring: readonly LonLat[]): number => Math.abs(signedArea(ring));

/** Balance point of a closed ring, where its label goes. */
export function centroidOf(ring: readonly LonLat[]): LonLat {
  let x = 0;
  let y = 0;
  for (let i = 0; i < ring.length - 1; i++) {
    const cross = ring[i][0] * ring[i + 1][1] - ring[i + 1][0] * ring[i][1];
    x += (ring[i][0] + ring[i + 1][0]) * cross;
    y += (ring[i][1] + ring[i + 1][1]) * cross;
  }
  const six = signedArea(ring) * 6;
  return [x / six, y / six];
}

/** An area's label goes on its largest piece. */
export function labelPoint(feature: AreaFeature): LonLat {
  const [largest] = outerRings(feature).sort((a, b) => areaOf(b) - areaOf(a));
  return centroidOf(largest);
}
