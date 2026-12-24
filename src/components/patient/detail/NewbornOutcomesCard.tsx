// Birth outcomes from the newborn sync. LBW / low-Apgar flags use
// NEWBORN_THRESHOLDS (same definition as the outcomes page).
import { FactGrid, type Fact } from '@/components/shared/FactGrid';
import { FlagChip } from '@/components/shared/FlagChip';
import { HintButton } from '@/components/shared/HintButton';
import { SectionCard } from '@/components/shared/SectionCard';
import { NEWBORN_THRESHOLDS, infantSexTh } from '@/config/newborn';
import type { PatientDetailResponse } from '@/types/api';
import { fmtDateTimeTh } from './format';

type Newborn = NonNullable<PatientDetailResponse['journeyContext']>['newborns'][number];

export function NewbornOutcomesCard({ newborns }: { newborns: Newborn[] }) {
  return (
    <SectionCard
      testId="patient-newborns"
      title="ทารกแรกเกิด"
      description={newborns.length > 1 ? `${newborns.length} ราย` : undefined}
      actions={
        <HintButton
          label="ทารกแรกเกิด"
          title="ทารกแรกเกิด"
          body={`LBW คือน้ำหนักแรกเกิดต่ำกว่า ${NEWBORN_THRESHOLDS.lbwGrams.toLocaleString('th-TH')} กรัม และ Apgar นาทีที่ 5 ต่ำกว่า ${NEWBORN_THRESHOLDS.apgarLowAt5min} ควรติดตามภาวะแทรกซ้อน (นิยามเดียวกับหน้าผลลัพธ์ทารก)`}
        />
      }
    >
      <ul className="divide-y divide-border">
        {newborns.map((nb) => {
          const lbw = nb.birthWeightG != null && nb.birthWeightG < NEWBORN_THRESHOLDS.lbwGrams;
          const lowApgar = nb.apgar5min != null && nb.apgar5min < NEWBORN_THRESHOLDS.apgarLowAt5min;
          const facts: Fact[] = [
            {
              label: 'น้ำหนักแรกเกิด',
              value: nb.birthWeightG?.toLocaleString('th-TH') ?? null,
              unit: 'กรัม',
              tone: lbw ? 'danger' : undefined,
              note: lbw && <FlagChip tone="danger">LBW</FlagChip>,
            },
            {
              label: 'Apgar นาทีที่ 1 / 5',
              value: (
                <span
                  data-testid={`newborn-apgar-${nb.infantNumber}`}
                  data-low={lowApgar ? 'true' : 'false'}
                >
                  {nb.apgar1min ?? '—'} / {nb.apgar5min ?? '—'}
                </span>
              ),
              tone: lowApgar ? 'danger' : undefined,
              note: lowApgar && (
                <FlagChip tone="danger">Apgar &lt;{NEWBORN_THRESHOLDS.apgarLowAt5min}</FlagChip>
              ),
            },
            { label: 'เกิดเมื่อ', value: fmtDateTimeTh(nb.bornAt) },
          ];
          const sex = infantSexTh(nb.sex);
          return (
            <li key={nb.infantNumber} className="py-3 first:pt-0 last:pb-0">
              <p className="mb-2 flex gap-3 text-body text-ink">
                {newborns.length > 1 && (
                  <span className="font-medium">ทารกคนที่ {nb.infantNumber}</span>
                )}
                <span className="text-ink-muted">{sex ? `เพศ${sex}` : 'ไม่ระบุเพศ'}</span>
              </p>
              <FactGrid facts={facts} className="grid-cols-[repeat(auto-fit,minmax(9rem,1fr))]" />
            </li>
          );
        })}
      </ul>
    </SectionCard>
  );
}
