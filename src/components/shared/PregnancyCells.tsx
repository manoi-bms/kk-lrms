// How one pregnancy reads in a table or list: who she is, her week, her last
// visit and her due date. Shared by the pregnancy board and the hospital page.
import type { ReactNode } from 'react';
import Link from 'next/link';
import { FlagChip } from '@/components/shared/FlagChip';
import { ScaleTrack } from '@/components/shared/ScaleTrack';
import { ANC_OPS, type AncFollowupClass, type EdcDueClass } from '@/config/anc-ops';
import { foreignLabel } from '@/config/nationality';
import { bangkokDaysUntil } from '@/lib/bangkok-time';
import { maskName } from '@/lib/pii-mask';
import { formatThaiDate } from '@/lib/utils';
import type { JourneyListItem } from '@/types/api';

// Day-count helpers outside components (react-hooks/purity).
const daysSince = (iso: string) => -bangkokDaysUntil(iso);

/** Ordinary dates get their distance in words; the date itself is right above. */
const agoTh = (days: number) => (days <= 0 ? 'วันนี้' : `${days} วันก่อน`);
/** Outside the usual childbearing ages: teen or advanced maternal age. */
export function ageFlag(age: number): 'teen' | 'ama' | undefined {
  if (age < ANC_OPS.teenAgeUnder) return 'teen';
  if (age >= ANC_OPS.advancedMaternalAgeMin) return 'ama';
  return undefined;
}

export function DueCell({ edc, due }: { edc: string | null; due: EdcDueClass }) {
  if (!edc) return <span className="text-ink-muted">—</span>;
  const delta = bangkokDaysUntil(edc);
  return (
    <div className="flex flex-col items-start gap-0.5">
      <span className="text-label tabular-nums text-ink">{formatThaiDate(edc)}</span>
      {due === 'overdue' ? (
        <FlagChip tone="danger">เกินกำหนด {Math.abs(delta)} วัน</FlagChip>
      ) : due === 'dueSoon' ? (
        <FlagChip tone="warn">{delta === 0 ? 'ครบกำหนดวันนี้' : `ครบกำหนดใน ${delta} วัน`}</FlagChip>
      ) : (
        <span className="text-caption text-ink-muted">อีก {delta} วัน</span>
      )}
    </div>
  );
}

export function LastAncCell({
  lastAncDate,
  followup,
}: {
  lastAncDate: string | null;
  followup: AncFollowupClass;
}) {
  if (!lastAncDate) return <span className="text-ink-muted">—</span>;
  const since = daysSince(lastAncDate);
  return (
    <div className="flex flex-col items-start gap-0.5">
      <span className="text-label tabular-nums text-ink">{formatThaiDate(lastAncDate)}</span>
      {followup === 'critical' ? (
        <FlagChip tone="danger">ใกล้หลุดติดตาม {since} วัน</FlagChip>
      ) : followup === 'warn' ? (
        <FlagChip tone="warn">ห่างนัด {since} วัน</FlagChip>
      ) : (
        <span className="text-caption text-ink-muted">{agoTh(since)}</span>
      )}
    </div>
  );
}

export type PregnantWoman = Pick<JourneyListItem, 'name' | 'hn' | 'age' | 'gravida' | 'para'> & {
  nationality?: JourneyListItem['nationality'];
};

/** Name, HN, age and G/P. With `href` the name is a link, out of the tab order
 *  because the row it sits in is already one. */
export function PregnancyIdentity({
  woman: j,
  href,
  chip,
}: {
  woman: PregnantWoman;
  href?: string;
  /** Sits beside the name, e.g. the risk level. */
  chip?: ReactNode;
}) {
  const flag = ageFlag(j.age);
  const name = maskName(j.name);
  const foreign = foreignLabel(j.nationality);
  return (
    <div className="flex min-w-0 flex-col gap-0.5">
      <span className="flex flex-wrap items-center gap-2">
        {href ? (
          <Link
            href={href}
            tabIndex={-1}
            className="text-body font-semibold text-ink hover:underline"
          >
            {name}
          </Link>
        ) : (
          <span className="text-body font-semibold text-ink">{name}</span>
        )}
        {chip}
      </span>
      <span className="flex flex-wrap items-center gap-x-3 gap-y-1 text-caption text-ink-muted">
        <span className="tabular-nums">HN {j.hn}</span>
        <span>อายุ {j.age} ปี</span>
        {flag === 'teen' && <FlagChip tone="warn">อายุ &lt; {ANC_OPS.teenAgeUnder}</FlagChip>}
        {flag === 'ama' && (
          <FlagChip tone="neutral">อายุ {ANC_OPS.advancedMaternalAgeMin}+</FlagChip>
        )}
        {foreign && <span className="text-ink">{foreign}</span>}
        <span className="tabular-nums">
          G{j.gravida}
          {j.para > 0 && <>P{j.para}</>}
        </span>
      </span>
    </div>
  );
}

/** Her week, and where it falls on a 40-week pregnancy (gap = near term). */
export function GaCell({ weeks }: { weeks: number | null }) {
  if (weeks == null) return <span className="text-ink-muted">—</span>;
  return (
    <div className="w-24">
      <span className="tabular-nums">{weeks} สัปดาห์</span>
      <ScaleTrack
        value={weeks}
        max={40}
        marks={[ANC_OPS.nearTermGaWeeks]}
        fillClass="bg-brand"
        className="mt-1 h-1.5"
      />
    </div>
  );
}
