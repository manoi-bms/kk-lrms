// The top of the pregnancy page: who she is, what needs attention, her risk
// level, and how to find her in HOSxP. Her figures follow in the strip below.
import type { ReactNode } from 'react';
import { AncRiskChip } from '@/components/shared/AncRiskChip';
import { IncompleteAssessmentMarker } from '@/components/shared/IncompleteAssessmentMarker';
import { SceneHeader } from '@/components/shared/SceneHeader';
import { UNKNOWN_NATIONALITY_TH } from '@/config/nationality';
import { CARE_STAGE_LABEL_TH } from '@/config/obstetric-display';
import { maskName } from '@/lib/pii-mask';
import type { JourneyAttention } from '@/services/journey-findings';
import type { JourneyDetailResponse } from '@/types/api';

type Journey = JourneyDetailResponse['journey'];

/** "G2 T1 P0 A0 L1", or "G2 P1" where only the parity was recorded. */
function gravidity(j: Journey): string | null {
  if (j.gravida == null) return null;
  const outcomes = [
    j.termBirths != null && `T${j.termBirths}`,
    j.pretermBirths != null && `P${j.pretermBirths}`,
    j.abortions != null && `A${j.abortions}`,
    j.livingChildren != null && `L${j.livingChildren}`,
  ].filter(Boolean);
  if (outcomes.length === 0 && j.para != null) outcomes.push(`P${j.para}`);
  return [`G${j.gravida}`, ...outcomes].join(' ');
}

export function PregnancyHeader({
  journey: j,
  assessment,
  actions,
  ...attention
}: JourneyAttention & {
  journey: Journey;
  assessment: JourneyDetailResponse['ancAssessment'];
  actions?: ReactNode;
}) {
  const facts = [
    j.age != null && `อายุ ${j.age} ปี`,
    gravidity(j),
    `HN ${j.hn}`,
    j.nationality ? `สัญชาติ${j.nationality.name}` : UNKNOWN_NATIONALITY_TH,
    j.currentHospitalName || j.hospitalName,
  ].filter((f): f is string => Boolean(f));
  return (
    <SceneHeader
      compact
      scene={j.careStage === 'PREGNANCY' ? 'anc' : j.careStage === 'LABOR' ? 'ward' : 'newborn'}
      title={j.name ? maskName(j.name) : 'ไม่ทราบชื่อ'}
      {...attention}
      subtitle={
        <span className="flex flex-col gap-1.5">
          <span className="flex flex-wrap items-center gap-2">
            <span className="rounded-full bg-brand-soft px-3 py-0.5 text-label text-brand-strong">
              {CARE_STAGE_LABEL_TH[j.careStage] ?? j.careStage}
            </span>
            {j.ancRiskLevel && <AncRiskChip level={j.ancRiskLevel} />}
            {assessment?.incomplete && (
              <IncompleteAssessmentMarker missingCount={assessment.missingRequired.length} />
            )}
          </span>
          <span className="flex flex-wrap gap-x-4">
            {facts.map((f) => (
              <span key={f} className="whitespace-nowrap">
                {f}
              </span>
            ))}
          </span>
        </span>
      }
      freshness={{ lastSyncAt: j.syncedAt, label: 'ข้อมูลจาก HOSxP' }}
      actions={actions}
    />
  );
}
