'use client';

import useSWRImmutable from 'swr/immutable';
import { AREA_SHAPES_SRC } from '@/config/province-map';
import type { AreaShapes } from '@/lib/province3d/geometry';

async function loadShapes(src: string): Promise<AreaShapes> {
  const response = await fetch(src);
  if (!response.ok) throw new Error(`${src}: ${response.status}`);
  return (await response.json()) as AreaShapes;
}

/** Sub-district and district shapes, fetched once per visit. */
export function useAreaShapes(provinceCode: string | null) {
  const src = provinceCode ? AREA_SHAPES_SRC[provinceCode] : undefined;
  const { data, error } = useSWRImmutable(src ?? null, loadShapes);
  return { shapes: data ?? null, failed: Boolean(error) };
}
