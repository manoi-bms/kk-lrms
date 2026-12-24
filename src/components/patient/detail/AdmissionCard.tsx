// Vitals and cervix at the moment of admission. Absent when none were recorded.
import { FactGrid } from '@/components/shared/FactGrid';
import { SectionCard } from '@/components/shared/SectionCard';
import { admissionFindings, type AdmissionValues } from '@/services/patient-findings';

export function AdmissionCard({ values }: { values: AdmissionValues }) {
  const facts = admissionFindings(values);
  if (facts.length === 0) return null;
  return (
    <SectionCard title="ค่าแรกรับ">
      <FactGrid facts={facts} />
    </SectionCard>
  );
}
