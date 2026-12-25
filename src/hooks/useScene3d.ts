'use client';

import { useSyncExternalStore } from 'react';
import { AREA_SHAPES_SRC } from '@/config/province-map';
import { onScene3dChange, scene3dSupported } from '@/lib/province3d/support';

/** Whether to show the 3D map of a province on this computer. */
export function useScene3d(provinceCode: string | null): boolean {
  const supported = useSyncExternalStore(onScene3dChange, scene3dSupported, () => false);
  return supported && provinceCode !== null && provinceCode in AREA_SHAPES_SRC;
}
