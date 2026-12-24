// The woman under the pointer in the labour list: latest readings and progress.
'use client';
import { LaborFacts, LaborSignals } from '@/components/hospital/LaborList';
import { SummaryPane, SummaryPart } from '@/components/hospital/SummaryPane';
import { FactGrid, type Fact, type FactTone } from '@/components/shared/FactGrid';
import { ANC_OPS } from '@/config/anc-ops';
import { HOSPITAL_CONSOLE } from '@/config/hospital-network';
import { CPD_MAX_SCORE, RISK_LEVELS } from '@/config/risk-levels';
import { maskName } from '@/lib/pii-mask';
import { formatDurationTh } from '@/lib/relative-time';
import { buildPatientId } from '@/lib/utils';
import {
  bpTone,
  hoursAdmitted,
  laborRiskLevel,
  laborSignals,
  readFetalHeart,
} from '@/services/hospital-console';
import { RiskLevel } from '@/types/domain';
import type { ConsoleLaborPatient } from '@/types/hospital-console';

const LEVEL_TONE: Record<RiskLevel, FactTone | undefined> = {
  [RiskLevel.HIGH]: 'danger',
  [RiskLevel.MEDIUM]: 'warn',
  [RiskLevel.LOW]: undefined,
};

function latestReadings(p: ConsoleLaborPatient): Fact[] {
  const v = p.latest_vitals;
  const bp = bpTone(v?.sbp, v?.dbp);
  const fhr = readFetalHeart(v?.fetal_hr);
  const level = laborRiskLevel(p);
  return [
    {
      label: 'ความดัน',
      value: v?.sbp != null && v?.dbp != null ? `${v.sbp}/${v.dbp}` : null,
      tone: bp ?? undefined,
      note: bp === 'danger' ? 'สูงมาก' : bp === 'warn' ? 'สูง' : undefined,
    },
    { label: 'ชีพจรมารดา', value: v?.maternal_hr ?? null },
    {
      label: 'หัวใจทารก',
      value: fhr?.bpm ?? v?.fetal_hr ?? null,
      tone: fhr?.off ? 'danger' : undefined,
      note: fhr?.off === 'fast' ? 'เร็ว' : fhr?.off === 'slow' ? 'ช้า' : undefined,
    },
    {
      label: 'คะแนน CPD',
      value: p.cpd_score,
      unit: `/ ${CPD_MAX_SCORE}`,
      tone: level ? LEVEL_TONE[level] : undefined,
      note: level ? RISK_LEVELS[level].labelTh : undefined,
    },
  ];
}

function progress(p: ConsoleLaborPatient): Fact[] {
  const hours = hoursAdmitted(p.admit_date);
  const { longStayHours, veryLongStayHours } = HOSPITAL_CONSOLE;
  return [
    { label: 'ปากมดลูก', value: p.latest_cervix_cm ?? null, unit: 'ซม.' },
    { label: 'อายุครรภ์', value: p.ga_weeks, unit: 'สัปดาห์' },
    {
      label: 'ฝากครรภ์',
      value: p.anc_count,
      unit: 'ครั้ง',
      ...(p.anc_count != null && p.anc_count < ANC_OPS.minVisits
        ? { tone: 'warn' as const, note: `น้อยกว่า ${ANC_OPS.minVisits} ครั้ง` }
        : {}),
    },
    {
      label: 'รับไว้',
      value: formatDurationTh(p.admit_date),
      tone:
        hours === null || hours < longStayHours
          ? undefined
          : hours >= veryLongStayHours
            ? 'danger'
            : 'warn',
    },
  ];
}

export function LaborSummary({
  patient: p,
  hcode,
}: {
  patient: ConsoleLaborPatient;
  hcode: string;
}) {
  return (
    <SummaryPane
      name={maskName(p.name)}
      facts={
        <>
          <LaborFacts patient={p} />
          {/* The score is one of the readings below. */}
          <LaborSignals signals={laborSignals(p).filter((s) => s.key !== 'cpd')} />
        </>
      }
      href={`/patients/${buildPatientId(hcode, p.an)}`}
      openLabel="เปิดข้อมูลผู้คลอด"
    >
      <SummaryPart title="ค่าล่าสุด">
        <FactGrid columns={2} facts={latestReadings(p)} />
      </SummaryPart>
      <SummaryPart title="ความก้าวหน้าการคลอด">
        <FactGrid columns={2} facts={progress(p)} />
      </SummaryPart>
    </SummaryPane>
  );
}
