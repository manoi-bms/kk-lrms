// The five figures a labour patient is judged by, in one row under her name.
import { FactGrid, type Fact } from '@/components/shared/FactGrid';
import {
  GA_TERM_LABEL_TH,
  GA_TERM_TONE,
  LABOUR_PHASE_LABEL_TH,
  classifyGaTerm,
} from '@/config/obstetric-display';
import { CPD_MAX_SCORE, RISK_LEVELS } from '@/config/risk-levels';
import { formatDurationTh } from '@/lib/relative-time';
import { formatRelativeTime } from '@/lib/utils';
import { cpdTone, hoursAdmitted, stayTone } from '@/services/hospital-console';
import { formatGa } from '@/services/patient-findings';
import type { RiskLevel } from '@/types/domain';
import { fmtDateTimeTh } from './format';

/** Readings older than this read as late while she is in labour. */
const VITALS_LATE_AFTER_HOURS = 1;

function cervix(cm: number | null): Pick<Fact, 'tone' | 'note'> {
  if (cm === null) return { note: 'รอประเมิน' };
  if (cm < 4) return { note: LABOUR_PHASE_LABEL_TH.latent };
  if (cm <= 7) return { note: LABOUR_PHASE_LABEL_TH.active };
  return { note: LABOUR_PHASE_LABEL_TH.transition, tone: 'warn' };
}

function gestation(weeks: number | null): Pick<Fact, 'tone' | 'note'> {
  const term = classifyGaTerm(weeks);
  if (!term) return {};
  const tone = GA_TERM_TONE[term];
  return {
    note: GA_TERM_LABEL_TH[term],
    tone: tone === 'danger' || tone === 'warn' ? tone : undefined,
  };
}

export function PatientFactsStrip({
  laborStatus,
  gaWeeks,
  gaDay,
  admitDate,
  dilationCm,
  latestVitalAt,
  cpd,
}: {
  laborStatus: string;
  gaWeeks: number | null;
  gaDay?: number | null;
  admitDate: string;
  dilationCm: number | null;
  latestVitalAt: string | null;
  cpd: { score: number; riskLevel: RiskLevel } | null;
}) {
  const inLabour = laborStatus === 'ACTIVE';
  const vitalsLate = inLabour && (hoursAdmitted(latestVitalAt) ?? 0) >= VITALS_LATE_AFTER_HOURS;
  const facts: Fact[] = [
    {
      label: 'คะแนน CPD',
      value: cpd ? cpd.score : null,
      unit: `/ ${CPD_MAX_SCORE}`,
      note: cpd ? RISK_LEVELS[cpd.riskLevel].labelTh : 'ยังไม่มีคะแนน',
      tone: cpdTone(cpd?.riskLevel ?? null) ?? undefined,
    },
    {
      label: 'อายุครรภ์',
      value: gaWeeks === null ? null : formatGa(gaWeeks, gaDay),
      unit: 'สัปดาห์',
      ...gestation(gaWeeks),
    },
    { label: 'ปากมดลูก', value: dilationCm, unit: 'ซม.', ...cervix(dilationCm) },
    inLabour
      ? {
          label: 'รับไว้',
          value: formatDurationTh(admitDate),
          note: `ตั้งแต่ ${fmtDateTimeTh(admitDate)}`,
          tone: stayTone(admitDate) ?? undefined,
        }
      : { label: 'รับไว้เมื่อ', value: fmtDateTimeTh(admitDate) },
    {
      label: 'วัดสัญญาณชีพ',
      value: latestVitalAt && formatRelativeTime(latestVitalAt),
      note: latestVitalAt ? undefined : 'ยังไม่มีบันทึก',
      ...(vitalsLate
        ? { tone: 'warn' as const, note: `เกิน ${VITALS_LATE_AFTER_HOURS} ชั่วโมง` }
        : {}),
    },
  ];
  return (
    <section
      aria-label="ค่าสำคัญของผู้คลอด"
      className="@container rounded-2xl bg-surface-card p-5 shadow-soft"
    >
      <FactGrid size="lg" facts={facts} className="grid-cols-2 @min-[34rem]:grid-cols-5" />
    </section>
  );
}
