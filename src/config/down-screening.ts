// Down syndrome screening: weeks and Thai labels. Source: คู่มือการฝากครรภ์
// สำหรับบุคลากรสาธารณสุข, Department of Health 2565, pages 28-31. Display only.
// Awaiting obstetric sign-off (docs/superpowers/specs/2026-10-11-ui-redesign-owner-signoff.md).
import type { DownScreenTest } from '@/config/anc-lab-canon';
import type { StatusTone } from '@/config/status-tone';

/** First-trimester test from week 11, second-trimester blood test up to 18. */
export const DOWN_SCREEN_WEEKS = { from: 11, to: 18 } as const;
export const DOWN_WINDOW_TH = `${DOWN_SCREEN_WEEKS.from}-${DOWN_SCREEN_WEEKS.to} สัปดาห์`;

export const DOWN_STATUSES = [
  'abnormal',
  'high_risk',
  'unclear',
  'pending',
  'no_result',
  'not_due',
  'low_risk',
  'normal',
] as const;
export type DownStatus = (typeof DOWN_STATUSES)[number];

export const DOWN_STATUS_TH: Record<DownStatus, string> = {
  abnormal: 'โครโมโซมผิดปกติ',
  high_risk: 'เสี่ยงสูง',
  unclear: 'มีผลแล้ว แต่ระบบอ่านไม่ได้',
  pending: 'ส่งตรวจแล้ว รอผล',
  no_result: 'ยังไม่มีผลในระบบ',
  not_due: `ยังไม่ถึงช่วงตรวจ ${DOWN_WINDOW_TH}`,
  low_risk: 'เสี่ยงต่ำ',
  normal: 'โครโมโซมปกติ',
};

export const DOWN_STATUS_TONE: Record<DownStatus, StatusTone> = {
  abnormal: 'danger',
  high_risk: 'danger',
  unclear: 'warn',
  pending: 'neutral',
  no_result: 'warn',
  not_due: 'neutral',
  low_risk: 'neutral',
  normal: 'neutral',
};

/** What the status does not say, so nobody reads more into it. */
export const DOWN_STATUS_NOTE_TH: Partial<Record<DownStatus, string>> = {
  high_risk: 'ยังไม่ใช่ผลยืนยันว่าทารกเป็นดาวน์ซินโดรม ต้องตรวจยืนยันด้วยการเจาะรกหรือน้ำคร่ำ',
  unclear: 'เปิดดูข้อความผลตรวจในรายการผลแล็บด้านล่าง',
  no_result: 'อาจตรวจแล้วแต่โรงพยาบาลยังไม่ได้ส่งผล หรือไม่ประสงค์ตรวจ ให้ดูใน HOSxP ก่อน',
  low_risk: 'เป็นการคัดกรอง ไม่ได้ยืนยันว่าทารกปกติ',
};

export const DOWN_TEST_TH: Record<DownScreenTest, string> = {
  KARYOTYPE: 'ตรวจโครโมโซม',
  DOWN_NIPT: 'NIPT',
  DOWN_SERUM: 'ตรวจเลือด (Quad)',
  DOWN_SCREEN: 'คัดกรองดาวน์ซินโดรม',
};

/** aneuploidy_method, from hospitals that use the webhook. */
export const DOWN_METHOD_TH: Readonly<Record<string, string>> = {
  SERUM_T1: 'ตรวจเลือดไตรมาส 1',
  QUAD_T2: DOWN_TEST_TH.DOWN_SERUM,
  CFDNA: DOWN_TEST_TH.DOWN_NIPT,
};

export const DOWN_OUTCOME_TH = {
  positive: 'เสี่ยงสูงหรือผิดปกติ',
  negative: 'เสี่ยงต่ำหรือปกติ',
  pending: 'รอผล',
  unclear: 'ระบบอ่านผลไม่ได้',
} as const;

/** Where the words "Down syndrome" are not already on screen. */
export const DOWN_HIGH_TH = `ดาวน์ซินโดรม ${DOWN_STATUS_TH.high_risk}`;
