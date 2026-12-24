// ANC summary for a labour admission linked to a maternal journey. Visit and
// last-visit bands come from ANC_SUMMARY_DISPLAY.
import Link from 'next/link';
import { ChevronRight } from 'lucide-react';
import { AncRiskChip } from '@/components/shared/AncRiskChip';
import { FactGrid, type Fact, type FactTone } from '@/components/shared/FactGrid';
import { SectionCard } from '@/components/shared/SectionCard';
import { ANC_SUMMARY_DISPLAY, classifyAncVisitCount, type AncVisitBand } from '@/config/anc-ops';
import { ANC_RISK_LABEL_TH } from '@/config/anc-risk-display';
import { GLUCOSE_STATUS_TH, GLUCOSE_STATUS_TONE } from '@/config/glucose-screening';
import { CARE_STAGE_LABEL_TH } from '@/config/obstetric-display';
import type { PatientDetailResponse } from '@/types/api';
import { fmtDateTh } from './format';

type Journey = NonNullable<PatientDetailResponse['journeyContext']>;

const VISIT_BAND: Record<AncVisitBand, { tone?: FactTone; note: string }> = {
  belowMinimum: { tone: 'danger', note: 'ต่ำกว่ามาตรฐาน' },
  belowTarget: { tone: 'warn', note: 'ยังไม่ครบ' },
  met: { note: 'ครบตามเกณฑ์' },
};

/** null, not a dash: FactGrid mutes a date nobody recorded. */
const date = (iso: string | null) => (iso ? fmtDateTh(iso) : null);

function glucoseFact(glucose: Journey['glucose']): Fact[] {
  if (!glucose) return [];
  const tone = GLUCOSE_STATUS_TONE[glucose.status];
  return [
    {
      label: 'คัดกรองเบาหวาน',
      value: GLUCOSE_STATUS_TH[glucose.status],
      note: glucose.reasons.join(', ') || undefined,
      tone: tone === 'danger' || tone === 'warn' ? tone : undefined,
    },
  ];
}

export function AncSummaryCard({ journey, now }: { journey: Journey; now: number }) {
  const level = journey.ancRiskLevel || 'LOW';
  const daysSince = journey.lastAncDate
    ? Math.floor((now - Date.parse(journey.lastAncDate)) / 86_400_000)
    : null;
  const facts: Fact[] = [
    {
      label: 'จำนวนครั้ง',
      value: journey.ancVisitCount,
      unit: `/ ${ANC_SUMMARY_DISPLAY.visitsTarget}`,
      ...VISIT_BAND[classifyAncVisitCount(journey.ancVisitCount)],
    },
    {
      label: 'ครั้งสุดท้าย',
      value: date(journey.lastAncDate),
      note: daysSince === null ? undefined : `${daysSince} วันที่แล้ว`,
      tone:
        daysSince !== null && daysSince > ANC_SUMMARY_DISPLAY.lastVisitAlertDays
          ? 'danger'
          : undefined,
    },
    { label: 'ประจำเดือนครั้งสุดท้าย (LMP)', value: date(journey.lmp) },
    { label: 'กำหนดคลอด (EDC)', value: date(journey.edc) },
    ...glucoseFact(journey.glucose),
    { label: 'ระยะการดูแล', value: CARE_STAGE_LABEL_TH[journey.careStage] ?? journey.careStage },
  ];
  return (
    <SectionCard
      title="การฝากครรภ์ครั้งนี้"
      actions={
        <Link
          href={`/pregnancies/${journey.journeyId}`}
          className="inline-flex h-10 items-center gap-1 rounded-lg border border-border px-3 text-label text-brand outline-none hover:bg-brand-soft focus-visible:ring-2 focus-visible:ring-brand"
        >
          ดูประวัติฝากครรภ์
          <ChevronRight aria-hidden="true" className="h-4 w-4" />
        </Link>
      }
    >
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <AncRiskChip level={level} />
        <span className="text-body text-ink">{ANC_RISK_LABEL_TH[level] ?? level}</span>
      </div>
      <FactGrid facts={facts} className="grid-cols-[repeat(auto-fit,minmax(9rem,1fr))]" />
    </SectionCard>
  );
}
