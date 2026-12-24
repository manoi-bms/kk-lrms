// The dates and weeks every pregnancy is read by, worded and coloured the same
// on each page that shows one woman. Clock-based, so call these while rendering.
import type { Fact } from '@/components/shared/FactGrid';
import { ANC_OPS, classifyAncFollowup } from '@/config/anc-ops';
import { GA_TERM_LABEL_TH, GA_TERM_TONE, classifyGaTerm } from '@/config/obstetric-display';
import { bangkokDaysUntil } from '@/lib/bangkok-time';
import { formatThaiDate } from '@/lib/utils';
import { formatGa } from '@/services/patient-findings';
import type { AncVisitEntry } from '@/types/api';

/** "Preterm" describes a birth, so an ongoing pregnancy is only marked from term on. */
export function gestationFact(
  weeks: number | null,
  { day, ongoing = false }: { day?: number | null; ongoing?: boolean } = {},
): Fact {
  const base = {
    label: 'อายุครรภ์',
    value: weeks === null ? null : formatGa(weeks, day),
    unit: 'สัปดาห์',
  };
  const term = classifyGaTerm(weeks);
  if (!term || (ongoing && (term === 'veryPreterm' || term === 'preterm'))) return base;
  const tone = GA_TERM_TONE[term];
  return {
    ...base,
    note: GA_TERM_LABEL_TH[term],
    tone: tone === 'danger' || tone === 'warn' ? tone : undefined,
  };
}

/** Counted in Thai calendar days: nobody is overdue on the day itself. */
export function dueFact(edc: string | null, soonDays: number = ANC_OPS.dueSoonDays): Fact {
  if (!edc) return { label: 'กำหนดคลอด', value: null };
  const days = bangkokDaysUntil(edc);
  const base = { label: 'กำหนดคลอด', value: formatThaiDate(edc) };
  if (days < 0) return { ...base, tone: 'danger', note: `เกินกำหนด ${-days} วัน` };
  return {
    ...base,
    tone: days <= soonDays ? 'warn' : undefined,
    note: days === 0 ? 'ครบกำหนดวันนี้' : `อีก ${days} วัน`,
  };
}

export function lastVisitFact(
  lastAncDate: string | null,
  late: boolean = classifyAncFollowup(lastAncDate) !== 'ok',
): Fact {
  const label = 'ANC ล่าสุด';
  if (!lastAncDate) return { label, value: null };
  const days = -bangkokDaysUntil(lastAncDate);
  return {
    label,
    value: formatThaiDate(lastAncDate),
    tone: late ? 'warn' : undefined,
    note: days <= 0 ? 'วันนี้' : `${late ? 'ห่างนัด' : 'ผ่านมา'} ${days} วัน`,
  };
}

/** Every visit HOSxP knows of, saying how many were at another facility. */
export function visitCountFact(
  total: number,
  visits: readonly Pick<AncVisitEntry, 'recordedElsewhere'>[],
  note?: string,
): Fact {
  const elsewhere = visits.filter((v) => v.recordedElsewhere).length;
  return {
    label: 'ฝากครรภ์แล้ว',
    value: total,
    unit: 'ครั้ง',
    note: elsewhere > 0 ? `รวมที่อื่น ${elsewhere} ครั้ง` : note,
  };
}
