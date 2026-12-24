// Who looks after her, and the facts of the first visit.
import { FactGrid, type Fact } from '@/components/shared/FactGrid';
import { SectionCard } from '@/components/shared/SectionCard';
import { plausibleVital } from '@/config/vital-plausibility';
import { formatThaiDate } from '@/lib/utils';
import { prePregnancyBmi } from '@/services/anc-clinical';
import type { AncVisitEntry, JourneyDetailResponse } from '@/types/api';

export function CareCard({
  journey: j,
  visits,
}: {
  journey: JourneyDetailResponse['journey'];
  /** From readVisits. */
  visits: readonly AncVisitEntry[];
}) {
  const heightCm = plausibleVital('heightCm', j.heightCm);
  const firstWeight = visits.find((v) => v.weightKg !== null)?.weightKg ?? null;
  const moved = Boolean(j.currentHcode) && j.currentHcode !== j.hcode;
  const date = (iso: string | null) => (iso ? formatThaiDate(iso) : null);
  const facts: Fact[] = [
    // The header names the hospital; both are worth saying only once she has moved.
    ...(moved
      ? [
          { label: 'ฝากครรภ์ที่', value: j.hospitalName },
          { label: 'ดูแลอยู่ที่', value: j.currentHospitalName },
        ]
      : []),
    { label: 'ขึ้นทะเบียนเมื่อ', value: date(j.registeredAt) },
    { label: 'ประจำเดือนครั้งสุดท้าย', value: date(j.lmp) },
    { label: 'ส่วนสูง', value: heightCm, unit: 'ซม.' },
    { label: 'BMI จากน้ำหนักครั้งแรก', value: prePregnancyBmi(heightCm, firstWeight) },
  ];
  return (
    <SectionCard title="การดูแล">
      <FactGrid columns={2} facts={facts} />
    </SectionCard>
  );
}
