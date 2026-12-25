// Thai words for a woman's earlier visits.
import type { HistoryEntryKind, HistoryPhase } from '@/services/health-history';

export const HISTORY_KIND_TH: Record<HistoryEntryKind, string> = {
  anc: 'ฝากครรภ์',
  opd: 'ผู้ป่วยนอก',
  er: 'ฉุกเฉิน',
  ipd: 'นอนโรงพยาบาล',
  labor: 'รับไว้คลอด',
};

export const HISTORY_PHASE_TH: Record<HistoryPhase | 'unknown', string> = {
  after: 'หลังคลอดครั้งนี้',
  during: 'ระหว่างครรภ์นี้',
  before: 'ก่อนครรภ์นี้',
  unknown: 'ไม่ทราบช่วงเวลาของครรภ์',
};

/** Said on every record alike, so it hints at nothing about this one. */
export const HISTORY_SENSITIVE_NOTE =
  'ไม่แสดงการวินิจฉัยที่เป็นข้อมูลอ่อนไหว หากจำเป็นต่อการรักษาให้สอบถามโรงพยาบาลที่ดูแล';
