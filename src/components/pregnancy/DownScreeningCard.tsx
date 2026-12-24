// Down syndrome screening. Every pregnant woman should have it, so a missing
// result is shown, not left out; and a high-risk screen is not a diagnosis.
import { TakenOn } from '@/components/pregnancy/GlucoseScreeningCard';
import { SectionCard } from '@/components/shared/SectionCard';
import { ANC_LAB_SEROLOGY_WITHHELD_LABEL } from '@/config/anc-lab-display';
import {
  DOWN_OUTCOME_TH,
  DOWN_STATUS_NOTE_TH,
  DOWN_STATUS_TH,
  DOWN_STATUS_TONE,
} from '@/config/down-screening';
import { SCREENING_UNREAD_TH } from '@/config/glucose-screening';
import { STATUS_TONE } from '@/config/status-tone';
import { cn } from '@/lib/utils';
import type { DownScreening } from '@/services/down-screening';

function Result({ down }: { down: DownScreening }) {
  const note = DOWN_STATUS_NOTE_TH[down.status];
  return (
    <div className="flex flex-col gap-2">
      <p
        className={cn(
          'text-body-lg font-semibold',
          STATUS_TONE[DOWN_STATUS_TONE[down.status]].text,
        )}
      >
        {DOWN_STATUS_TH[down.status]}
      </p>
      {down.tests.length > 0 && (
        <ul className="flex flex-col gap-1">
          {down.tests.map((t, i) => (
            <li key={i} className="flex flex-wrap items-baseline justify-between gap-x-4">
              <span className="text-body text-ink">
                {t.name} {DOWN_OUTCOME_TH[t.outcome]}
              </span>
              <TakenOn date={t.date} week={t.week} />
            </li>
          ))}
        </ul>
      )}
      {note && <p className="text-label font-normal text-ink-muted">{note}</p>}
    </div>
  );
}

export function DownScreeningCard({
  down,
  withheld,
}: {
  down: DownScreening | null;
  /** This viewer's hospital may not see the result. */
  withheld?: boolean;
}) {
  return (
    <SectionCard title="คัดกรองดาวน์ซินโดรม">
      {withheld ? (
        <p className="text-body text-ink-muted">{ANC_LAB_SEROLOGY_WITHHELD_LABEL}</p>
      ) : down === null ? (
        <p className="text-body text-ink-muted">{SCREENING_UNREAD_TH}</p>
      ) : (
        <Result down={down} />
      )}
    </SectionCard>
  );
}
