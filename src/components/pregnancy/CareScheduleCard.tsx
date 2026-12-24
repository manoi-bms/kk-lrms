// What is due next: the eight antenatal contacts, the next one she can still
// attend, and the tests whose window has passed with no result in the system.
import { Check, Minus } from 'lucide-react';
import { SectionCard } from '@/components/shared/SectionCard';
import {
  contactSchedule,
  overdueInvestigations,
  type ContactSchedule,
  type ContactState,
} from '@/services/anc-clinical';
import { vaccineFacts } from '@/services/journey-findings';
import { cn } from '@/lib/utils';
import type { AncVisitEntry, JourneyDetailResponse } from '@/types/api';

const STATE: Record<ContactState, { words: string; cell: string }> = {
  attended: { words: 'มาตรวจแล้ว', cell: 'bg-brand-soft text-brand-strong' },
  missed: { words: 'ไม่มีบันทึกการตรวจ', cell: 'bg-surface-muted text-ink-muted' },
  due: { words: 'ถึงช่วงนัด', cell: 'font-semibold text-ink ring-2 ring-inset ring-brand' },
  ahead: { words: 'ยังไม่ถึงช่วงนัด', cell: 'text-ink-muted ring-1 ring-inset ring-border' },
  unknown: { words: 'ไม่ทราบ', cell: 'text-ink-muted ring-1 ring-inset ring-border' },
};

function Contacts({ contacts }: { contacts: ContactSchedule['contacts'] }) {
  return (
    <ol aria-label="นัดฝากครรภ์ตามสัปดาห์" className="grid grid-cols-8 gap-1">
      {contacts.map(({ week, state }) => (
        <li
          key={week}
          data-state={state}
          className={cn(
            'flex h-12 flex-col items-center justify-center rounded-lg text-label tabular-nums',
            STATE[state].cell,
          )}
        >
          {week}
          {state === 'attended' && <Check aria-hidden="true" className="h-4 w-4" />}
          {state === 'missed' && <Minus aria-hidden="true" className="h-4 w-4" />}
          <span className="sr-only">{STATE[state].words}</span>
        </li>
      ))}
    </ol>
  );
}

function NextContact({ gaWeeks, schedule }: { gaWeeks: number | null; schedule: ContactSchedule }) {
  const { contacts, next } = schedule;
  const words = (text: string) => <p className="text-body text-ink-muted">{text}</p>;
  if (gaWeeks === null) return words('ไม่ทราบอายุครรภ์ จึงบอกช่วงนัดถัดไปไม่ได้');
  if (next) {
    return (
      <p className="text-body-lg font-semibold text-ink">
        นัดถัดไปช่วงสัปดาห์ที่ {next.week}{' '}
        <span className="inline-block text-body font-normal text-ink-muted">
          {next.due ? 'ถึงช่วงนัดแล้ว' : `อีก ${next.weeksAway} สัปดาห์`}
        </span>
      </p>
    );
  }
  return contacts.every((c) => c.state === 'attended')
    ? words(`มาตรวจครบทั้ง ${contacts.length} ช่วงตามเกณฑ์`)
    : words(`พ้นช่วงนัดสุดท้าย (สัปดาห์ที่ ${contacts[contacts.length - 1].week}) แล้ว`);
}

/** Only while the pregnancy goes on: afterwards nothing here can still be done. */
export function CareScheduleCard({
  data,
  visits,
}: {
  data: JourneyDetailResponse;
  /** From readVisits. */
  visits: readonly AncVisitEntry[];
}) {
  const j = data.journey;
  const schedule = contactSchedule(
    j.gaWeeks,
    visits.map((v) => v.gaWeeks).filter((w): w is number => w !== null),
  );
  const missed = schedule.contacts.filter((c) => c.state === 'missed').map((c) => c.week);
  const waiting = overdueInvestigations({
    gaWeeks: j.gaWeeks,
    anatomyScanDate: j.anatomyScanDate,
    ogttResult: j.ogttResult,
    gbsResult: j.gbsResult,
    tdapGiven: !vaccineFacts(visits).missing.includes('Tdap'),
    mcvFl: j.mcvFl,
    dcipResult: j.dcipResult,
    hbEResult: j.hbEResult,
    thalassemiaTestsDone: data.thalassemiaTestsDone,
    lastGlucoseTestWeek: data.lastGlucoseTestWeek,
  });
  return (
    <SectionCard title="นัดและการตรวจ">
      <div className="flex flex-col gap-3">
        {j.careStage === 'PREGNANCY' && <NextContact gaWeeks={j.gaWeeks} schedule={schedule} />}
        <Contacts contacts={schedule.contacts} />
        {missed.length > 0 && (
          <p className="text-label font-normal text-ink-muted">
            ไม่มีบันทึกการตรวจช่วงสัปดาห์ที่ {missed.join(', ')}
          </p>
        )}
        {waiting.length > 0 && (
          <div className="border-t border-border pt-3">
            <h3 className="text-body font-semibold text-warn-text">ถึงกำหนดแล้ว แต่ยังไม่มีผลในระบบ</h3>
            <ul className="mt-1 flex flex-col gap-1 text-body text-ink">
              {waiting.map((w) => (
                <li key={w.key}>
                  {w.labelTh}
                  {w.note && <span className="block text-caption text-ink-muted">{w.note}</span>}
                </li>
              ))}
            </ul>
            <p className="mt-2 text-caption text-ink-muted">
              อาจตรวจแล้วแต่โรงพยาบาลยังไม่ได้ส่งผลเข้าระบบ ให้ดูใน HOSxP ก่อนนัดตรวจซ้ำ
            </p>
          </div>
        )}
      </div>
    </SectionCard>
  );
}
