// Full-viewport map beside the same hospital list the dashboard shows.
'use client';

import type { DashboardHospital } from '@/types/api';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { ProvinceMap } from '@/components/dashboard/ProvinceMap';
import { cn } from '@/lib/utils';
import { HospitalList } from './HospitalList';
import { OverviewModeToggle, type OverviewMode } from './OverviewModeToggle';

export interface ProvinceOverviewDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  hospitals: DashboardHospital[];
  onlineCount: number;
  selected: string | null;
  onSelect: (hcode: string | null) => void;
  mode: OverviewMode;
  onModeChange: (mode: OverviewMode) => void;
}

export function ProvinceOverviewDialog({
  open,
  onOpenChange,
  hospitals,
  onlineCount,
  selected,
  onSelect,
  mode,
  onModeChange,
}: ProvinceOverviewDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="h-[92vh] w-[96vw] max-w-[96vw]! grid-rows-[auto_minmax(0,1fr)] gap-0 overflow-hidden bg-surface-page p-0 sm:max-w-[96vw] [&>[data-slot=dialog-close]]:text-white [&>[data-slot=dialog-close]]:hover:bg-white/15">
        <DialogHeader className="flex flex-row flex-wrap items-center justify-between gap-4 border-b border-border bg-brand px-5 py-3">
          <div className="min-w-0">
            <DialogTitle className="text-title text-white">ภาพรวมโรงพยาบาล</DialogTitle>
            <DialogDescription className="text-label text-white/80">
              เชื่อมต่ออยู่ {onlineCount}/{hospitals.length} แห่ง กด ESC เพื่อปิด
            </DialogDescription>
          </div>
          <div className="pr-10">
            <OverviewModeToggle mode={mode} onChange={onModeChange} onBrand />
          </div>
        </DialogHeader>
        <div
          className={cn(
            'grid min-h-0 overflow-hidden',
            mode === 'map'
              ? 'grid-rows-[minmax(0,1fr)_minmax(0,1fr)] md:grid-cols-[minmax(0,2fr)_minmax(320px,1fr)] md:grid-rows-1'
              : 'grid-cols-1',
          )}
        >
          {mode === 'map' && (
            <div className="min-h-0 border-r border-border bg-surface-card">
              <ProvinceMap
                hospitals={hospitals}
                selected={selected}
                onSelect={onSelect}
                size="full"
              />
            </div>
          )}
          <div className="min-h-0 overflow-auto bg-surface-card">
            <HospitalList hospitals={hospitals} selected={selected} />
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
