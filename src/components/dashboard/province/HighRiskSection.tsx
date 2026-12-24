// ผู้คลอดในห้องคลอด: the province roster. Every count is a server aggregate
// (summary); the patients array can be capped and is never counted.
'use client';

import type { DashboardSummary, HighRiskPatient } from '@/types/api';
import { SectionCard } from '@/components/shared/SectionCard';
import { HintButton } from '@/components/shared/HintButton';
import { LaborRoster } from '@/components/dashboard/LaborRoster';
import { LABOR_ROSTER_HINT } from './metric-hints';

const TITLE = 'ผู้คลอดในห้องคลอด';

export interface HighRiskSectionProps {
  patients: HighRiskPatient[];
  isLoading: boolean;
  summary: DashboardSummary;
}

export function HighRiskSection({ patients, isLoading, summary }: HighRiskSectionProps) {
  return (
    <SectionCard
      title={TITLE}
      description="รายที่มีค่าอันตรายขึ้นก่อน จากนั้นเรียงตามคะแนน CPD"
      actions={
        <HintButton
          label={TITLE}
          title={LABOR_ROSTER_HINT.title}
          body={LABOR_ROSTER_HINT.body}
          className="text-ink-muted"
        />
      }
    >
      <LaborRoster
        patients={patients}
        isLoading={isLoading}
        counts={{
          total: summary.totalActive,
          high: summary.totalHigh,
          medium: summary.totalMedium,
          low: summary.totalLow,
        }}
      />
    </SectionCard>
  );
}
