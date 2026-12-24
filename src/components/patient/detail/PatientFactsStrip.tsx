// The five figures a labour patient is judged by, in one row under her name.
import { FactGrid, type Fact } from '@/components/shared/FactGrid';
import { gestationFact } from '@/components/shared/pregnancy-facts';
import { isActivePhase } from '@/config/labour-progress';
import { LABOUR_PHASE_LABEL_TH } from '@/config/obstetric-display';
import { CPD_MAX_SCORE, RISK_LEVELS } from '@/config/risk-levels';
import { formatDurationTh, formatRelativeAge } from '@/lib/relative-time';
import { formatRelativeTime } from '@/lib/utils';
import { cpdTone, hoursAdmitted, stayTone } from '@/services/hospital-console';
import type { Timed } from '@/services/vital-readings';
import type { RiskLevel } from '@/types/domain';
import { fmtDateTimeTh } from './format';

/** Readings older than this read as late while she is in labour. */
const VITALS_LATE_AFTER_HOURS = 1;

function cervixFact(last: Timed<number> | null): Fact {
  const base = { label: 'ปากมดลูก', value: last?.value ?? null, unit: 'ซม.' };
  if (last === null) return { ...base, note: 'รอประเมิน' };
  const phase = !isActivePhase(last.value) ? 'latent' : last.value <= 7 ? 'active' : 'transition';
  return {
    ...base,
    note: `${LABOUR_PHASE_LABEL_TH[phase]} ${formatRelativeAge(last.at)}ก่อน`,
    ...(phase === 'transition' ? { tone: 'warn' as const } : {}),
  };
}

export function PatientFactsStrip({
  laborStatus,
  gaWeeks,
  gaDay,
  admitDate,
  cervix,
  latestVitalAt,
  cpd,
}: {
  laborStatus: string;
  gaWeeks: number | null;
  gaDay?: number | null;
  admitDate: string;
  /** The newest exam: partograph, nurse note or admission. */
  cervix: Timed<number> | null;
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
    gestationFact(gaWeeks, { day: gaDay }),
    cervixFact(cervix),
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
