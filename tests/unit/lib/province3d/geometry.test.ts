import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { areaOf, centroidOf, createProjection, outerRings, type AreaShapes } from '@/lib/province3d/geometry';

const shapes = JSON.parse(
  readFileSync('public/geo/khon-kaen-tambons.json', 'utf8'),
) as AreaShapes;

describe('the sub-district shapes', () => {
  it('cover 199 sub-districts of 26 districts, each with a code, name and district', () => {
    expect(shapes.tambons.features).toHaveLength(199);
    expect(shapes.amphoe.features).toHaveLength(26);
    for (const { properties: p } of shapes.tambons.features) {
      expect(p.code).toMatch(/^40\d{4}$/);
      expect(p.name && p.district).toBeTruthy();
    }
    const districts = new Set(shapes.amphoe.features.map((f) => f.properties.code));
    expect(shapes.tambons.features.every((f) => districts.has(f.properties.code.slice(0, 4)))).toBe(true);
  });

  it('use the MOPH number of the newest district, as HOSxP does', () => {
    const wiangKao = shapes.amphoe.features.find((f) => f.properties.name === 'เวียงเก่า');
    expect(wiangKao?.properties.code).toBe('4029');
  });

  it('say where they come from', () => {
    expect(shapes.source).toMatch(/CC BY 4\.0/);
  });
});

describe('createProjection', () => {
  const project = createProjection(shapes.amphoe.features, 100);

  it('centres the province and fits it to the size asked for', () => {
    const points = shapes.amphoe.features.flatMap((f) => outerRings(f).flat()).map(project);
    const xs = points.map((p) => p.x);
    const zs = points.map((p) => p.z);
    const width = Math.max(...xs) - Math.min(...xs);
    const depth = Math.max(...zs) - Math.min(...zs);
    expect(Math.max(width, depth)).toBeCloseTo(100, 3);
    expect(Math.max(...xs) + Math.min(...xs)).toBeCloseTo(0, 3);
    expect(Math.max(...zs) + Math.min(...zs)).toBeCloseTo(0, 3);
  });

  it('puts north away from the viewer and east on the right', () => {
    const south = project([102.8, 16.0]);
    expect(project([102.8, 16.5]).z).toBeLessThan(south.z);
    expect(project([102.9, 16.0]).x).toBeGreaterThan(south.x);
  });

  it('keeps distances true: a degree of longitude is shorter than one of latitude', () => {
    const o = project([102.8, 16.4]);
    const east = project([102.9, 16.4]).x - o.x;
    const north = o.z - project([102.8, 16.5]).z;
    expect(east / north).toBeCloseTo(Math.cos((16.4 * Math.PI) / 180), 1);
  });
});

describe('centroidOf', () => {
  it('is the balance point of the ring, not the average of its corners', () => {
    const square: [number, number][] = [
      [0, 0], [1, 0], [2, 0], [3, 0], [4, 0], [4, 4], [0, 4], [0, 0],
    ];
    expect(centroidOf(square)).toEqual([2, 2]);
    expect(areaOf(square)).toBe(16);
  });
});
