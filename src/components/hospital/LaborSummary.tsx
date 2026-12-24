// The woman under the pointer in the labour list: latest readings and progress.
'use client';
import { LaborFacts, LaborSignals } from '@/components/hospital/LaborList';
import { SummaryPane, SummaryPart } from '@/components/hospital/SummaryPane';
import { FactGrid, type Fact } from '@/components/shared/FactGrid';
import { ANC_OPS } from '@/config/anc-ops';
import { CPD_MAX_SCORE, RISK_LEVELS } from '@/config/risk-levels';
import { maskName } from '@/lib/pii-mask';
import { formatDurationTh, formatRelativeAge } from '@/lib/relative-time';
import { buildPatientId } from '@/lib/utils';
import {
  bpTone,
  cpdTone,
  laborRiskLevel,
  laborSignals,
  readFetalHeart,
  stayTone,
} from '@/services/hospital-console';
import type { ConsoleLaborPatient } from '@/types/hospital-console';

/** What is wrong with it, then how old it is. */
function timed(r: { at: string | null } | null | undefined, verdict = ''): string | undefined {
  if (!r?.at) return undefined;
  return `${verdict} ${formatRelativeAge(r.at)}ก่อน`.trim();
}

function latestReadings(p: ConsoleLaborPatient): Fact[] {
  const pressure = p.latest?.bp;
  const pulse = p.latest?.maternalHr;
  const heart = p.latest?.fetalHr;
  const shock = p.watch?.shock;
  const bp = bpTone(pressure?.value.sbp, pressure?.value.dbp);
  const fhr = readFetalHeart(heart?.value);
  const level = laborRiskLevel(p);
  return [
    {
      label: 'ความดัน',
      value: pressure ? `${pressure.value.sbp}/${pressure.value.dbp}` : null,
      tone: bp ?? undefined,
      note: timed(pressure, bp === 'danger' ? 'สูงมาก' : bp === 'warn' ? 'สูง' : ''),
    },
    { label: 'ชีพจรมารดา', value: pulse?.value ?? null, note: timed(pulse) },
    {
      label: 'Shock index',
      value: shock?.value?.toFixed(2) ?? null,
      tone: shock?.level === 'danger' || shock?.level === 'warn' ? shock.level : undefined,
      note: timed(shock),
    },
    {
      label: 'หัวใจทารก',
      value: fhr?.bpm ?? heart?.value ?? null,
      tone: fhr?.off ? 'danger' : undefined,
      note: timed(heart, fhr?.off === 'fast' ? 'เร็ว' : fhr?.off === 'slow' ? 'ช้า' : ''),
    },
    {
      label: 'คะแนน CPD',
      value: p.cpd_score,
      unit: `/ ${CPD_MAX_SCORE}`,
      tone: cpdTone(level) ?? undefined,
      note: level ? RISK_LEVELS[level].labelTh : undefined,
    },
  ];
}

function progress(p: ConsoleLaborPatient): Fact[] {
  return [
    {
      label: 'ปากมดลูก',
      value: p.latest?.cervixCm?.value ?? null,
      unit: 'ซม.',
      note: timed(p.latest?.cervixCm),
    },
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
      tone: stayTone(p.admit_date) ?? undefined,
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
