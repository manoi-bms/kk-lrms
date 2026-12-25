'use client';

import { SegmentedToggle } from '@/components/shared/SegmentedToggle';

export type OverviewMode = 'map' | 'list';

const MODES = [
  { value: 'map', label: 'แผนที่' },
  { value: 'list', label: 'รายชื่อ' },
] as const;

export function OverviewModeToggle({
  mode,
  onChange,
  onBrand = false,
}: {
  mode: OverviewMode;
  onChange: (mode: OverviewMode) => void;
  /** Drawn on the brand-coloured dialog header. */
  onBrand?: boolean;
}) {
  return (
    <SegmentedToggle
      label="มุมมองภาพรวมโรงพยาบาล"
      options={MODES}
      value={mode}
      onChange={onChange}
      onBrand={onBrand}
    />
  );
}
