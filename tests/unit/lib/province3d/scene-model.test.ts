import { describe, expect, it } from 'vitest';
import {
  AREA_BASE_HEIGHT,
  AREA_MAX_HEIGHT,
  areaHeights,
  areaShade,
  columnHeight,
  mixColor,
  placeLabels,
  routeArcs,
} from '@/lib/province3d/scene-model';

describe('areaHeights', () => {
  it('raises each sub-district in proportion to its women, the busiest the highest', () => {
    const heights = areaHeights(new Map([['a', 10], ['b', 5], ['c', 0]]));
    const rise = (code: string) => heights.get(code)! - AREA_BASE_HEIGHT;
    expect(heights.get('a')).toBe(AREA_MAX_HEIGHT);
    expect(rise('b')).toBeCloseTo(rise('a') / 2);
    expect(rise('c')).toBe(0);
  });

  it('leaves the land flat when nobody is counted', () => {
    expect([...areaHeights(new Map([['a', 0]])).values()]).toEqual([AREA_BASE_HEIGHT]);
  });
});

describe('areaShade', () => {
  it('goes from none to full, and shows even one woman', () => {
    expect(areaShade(0, 60)).toBe(0);
    expect(areaShade(60, 60)).toBe(1);
    expect(areaShade(1, 60)).toBeGreaterThan(0.1);
    expect(areaShade(0, 0)).toBe(0);
  });
});

describe('columnHeight', () => {
  it('grows with the women in labour, in even steps', () => {
    const step = columnHeight(2, 8) - columnHeight(1, 8);
    expect(columnHeight(5, 8) - columnHeight(4, 8)).toBeCloseTo(step);
    expect(columnHeight(0, 8)).toBe(0);
  });

  it('does not make one woman look like a crowd on a quiet day', () => {
    expect(columnHeight(1, 1)).toBeLessThan(columnHeight(5, 5) / 2);
  });
});

describe('routeArcs', () => {
  const at = new Map([
    ['A', { x: 0, z: 0 }],
    ['B', { x: 30, z: 40 }],
  ]);

  it('joins two hospitals, higher when they are further apart, thicker when used more', () => {
    const [busy, quiet] = routeArcs(
      [
        { from: 'A', to: 'B', count: 6 },
        { from: 'B', to: 'A', count: 1 },
      ],
      at,
    );
    expect(busy.from).toEqual({ x: 0, z: 0 });
    expect(busy.to).toEqual({ x: 30, z: 40 });
    expect(busy.height).toBeGreaterThan(5);
    expect(busy.width).toBeGreaterThan(quiet.width);
  });

  it('bends the way there and the way back apart, so both can be seen', () => {
    const [there, back] = routeArcs(
      [
        { from: 'A', to: 'B', count: 1 },
        { from: 'B', to: 'A', count: 1 },
      ],
      at,
    );
    expect(Math.hypot(there.mid.x - back.mid.x, there.mid.z - back.mid.z)).toBeGreaterThan(1);
  });

  it('leaves out a hospital that is not on the map', () => {
    expect(routeArcs([{ from: 'A', to: 'X', count: 3 }], at)).toEqual([]);
  });
});

describe('placeLabels', () => {
  const label = (id: string, x: number, y: number, priority: number) => ({
    id, x, y, width: 80, height: 24, priority,
  });

  it('keeps the more important of two that would overlap', () => {
    expect(placeLabels([label('low', 100, 100, 1), label('high', 120, 105, 9)], { width: 500, height: 400 })).toEqual(
      new Set(['high']),
    );
  });

  it('hides one that would be cut off by the edge', () => {
    expect(placeLabels([label('edge', 5, 100, 1)], { width: 500, height: 400 })).toEqual(new Set());
  });
});

describe('mixColor', () => {
  it('goes from one colour to the other the way the legend draws it', () => {
    expect(mixColor('#000000', '#ffffff', 0)).toBe('#000000');
    expect(mixColor('#000000', '#ffffff', 1)).toBe('#ffffff');
    expect(mixColor('#204080', '#608040', 0.5)).toBe('#406060');
  });
});
