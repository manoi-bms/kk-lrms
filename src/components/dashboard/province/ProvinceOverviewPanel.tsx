// ภาพรวมโรงพยาบาล: the province map with the busiest hospitals under it.
// Rendered once, so only one Leaflet map is ever mounted.
'use client';

import { Expand } from 'lucide-react';
import type { DashboardHospital } from '@/types/api';
import { ProvinceMap } from '@/components/dashboard/ProvinceMap';
import { HospitalList } from './HospitalList';
import { OverviewModeToggle, type OverviewMode } from './OverviewModeToggle';

export interface ProvinceOverviewPanelProps {
  hospitals: DashboardHospital[];
  onlineCount: number;
  selected: string | null;
  onSelect: (hcode: string | null) => void;
  mode: OverviewMode;
  onModeChange: (mode: OverviewMode) => void;
  onExpand: () => void;
  /** Only the busiest hospitals, also in the list view. */
  short?: boolean;
}

/** Hospitals listed under the map before the link to all of them. */
const LISTED_UNDER_MAP = 6;

export function ProvinceOverviewPanel({
  hospitals,
  onlineCount,
  selected,
  onSelect,
  mode,
  onModeChange,
  onExpand,
  short = false,
}: ProvinceOverviewPanelProps) {
  return (
    <section
      aria-label="ภาพรวมโรงพยาบาล"
      data-testid="province-overview"
      className="flex min-w-0 flex-col overflow-hidden rounded-2xl bg-surface-card shadow-soft"
    >
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-5 py-4">
        <div className="min-w-0">
          <h2 className="text-title text-ink">ภาพรวมโรงพยาบาล</h2>
          <p className="text-label font-normal text-ink-muted">
            เชื่อมต่ออยู่{' '}
            <span className="tabular-nums">
              {onlineCount}/{hospitals.length}
            </span>{' '}
            แห่ง
          </p>
        </div>
        <div className="flex items-center gap-1.5">
          <OverviewModeToggle mode={mode} onChange={onModeChange} />
          <button
            type="button"
            onClick={onExpand}
            aria-label="ขยายแผนที่เต็มจอ"
            title="ขยายเต็มจอ"
            className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-label text-brand hover:bg-brand-soft"
          >
            <Expand aria-hidden="true" className="h-4 w-4" />
            ขยาย
          </button>
        </div>
      </header>
      {mode === 'map' && (
        <div className="h-[400px] border-b border-border">
          <ProvinceMap hospitals={hospitals} selected={selected} onSelect={onSelect} size="full" />
        </div>
      )}
      <HospitalList
        hospitals={hospitals}
        selected={selected}
        limit={mode === 'map' || short ? LISTED_UNDER_MAP : undefined}
      />
    </section>
  );
}
