// The five figures a pregnancy is followed by, in one row under her name. Once
// she has delivered they are history, so nothing here is coloured or counted.
import { FactGrid, type Fact } from '@/components/shared/FactGrid';
import { dueFact, gestationFact, lastVisitFact } from '@/components/shared/pregnancy-facts';
import { WHO_CONTACT_WEEKS, isLateFirstContact } from '@/services/anc-clinical';
import type { AncVisitEntry, JourneyDetailResponse } from '@/types/api';

const asHistory = ({ label, value, unit }: Fact): Fact => ({ label, value, unit });

function firstVisitFact(visits: readonly AncVisitEntry[]): Fact {
  const week = visits.find((v) => v.gaWeeks !== null)?.gaWeeks ?? null;
  const late = isLateFirstContact(week);
  return {
    label: 'ฝากครรภ์ครั้งแรก',
    value: week,
    unit: 'สัปดาห์',
    tone: late ? 'warn' : undefined,
    note: late ? 'ช้ากว่าเกณฑ์ 10 สัปดาห์' : undefined,
  };
}

export function PregnancyFactsStrip({
  journey: j,
  visits,
}: {
  journey: JourneyDetailResponse['journey'];
  /** From readVisits. */
  visits: readonly AncVisitEntry[];
}) {
  const pregnant = j.careStage === 'PREGNANCY';
  const gestation = gestationFact(j.gaWeeks, { ongoing: true });
  const facts: Fact[] = [
    j.gaWeeks === null ? { ...gestation, note: 'ไม่ทราบอายุครรภ์' } : gestation,
    dueFact(j.edc),
    lastVisitFact(j.lastAncDate),
    {
      label: 'ฝากครรภ์แล้ว',
      value: j.ancVisitCount,
      unit: 'ครั้ง',
      note: `เกณฑ์ ${WHO_CONTACT_WEEKS.length} ครั้ง`,
    },
    firstVisitFact(visits),
  ];
  return (
    <section
      aria-label="ค่าสำคัญของครรภ์นี้"
      className="@container rounded-2xl bg-surface-card p-5 shadow-soft"
    >
      <FactGrid
        size="lg"
        facts={pregnant ? facts : facts.map(asHistory)}
        className="grid-cols-2 @min-[38rem]:grid-cols-5"
      />
    </section>
  );
}
