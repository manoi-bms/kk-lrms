// The sentence at the top of each list page: how things stand, then who needs
// attention. Every number is a server aggregate passed in by the page; null
// means "not known yet" and is never spoken as a zero.
import { SYNC_HEALTH } from '@/config/hospital-network';
import { REFERRAL_SLA } from '@/config/referral-sla';

export type AttentionTone = 'urgent' | 'warn' | 'calm';

export interface PageHeadline {
  title: string;
  attention?: string;
  /** urgent = someone needs care now; warn = work that is late. */
  attentionTone?: AttentionTone;
}

const n = (v: number) => v.toLocaleString('en-US');

export function pregnanciesHeadline(
  registered: number | null,
  overdue: number | null,
  /** Dangerous pressure at the last visit; null when not known. */
  pihDanger: number | null = null,
): PageHeadline {
  if (registered === null) return { title: 'ทะเบียนฝากครรภ์' };
  if (registered === 0) return { title: 'ยังไม่มีหญิงตั้งครรภ์ในทะเบียน' };
  const title = `หญิงตั้งครรภ์ในทะเบียน ${n(registered)} ราย`;
  if (pihDanger !== null && pihDanger > 0) {
    return { title, attention: `ความดันสูงอันตราย ${n(pihDanger)} ราย`, attentionTone: 'urgent' };
  }
  if (overdue === null) return { title };
  return overdue > 0
    ? { title, attention: `${n(overdue)} รายเลยกำหนดคลอด ยังไม่มีบันทึกคลอด`, attentionTone: 'warn' }
    : { title, attention: 'ไม่มีรายที่เลยกำหนดคลอด', attentionTone: 'calm' };
}

/** Women on the register by where they live; null = not known yet. */
export function mapHeadline(
  women: { total: number; areas: number; outside: number; unknown: number } | null,
): PageHeadline {
  if (women === null) return { title: 'แผนที่จังหวัด' };
  const { total, areas, outside, unknown } = women;
  if (total === 0) return { title: 'ยังไม่มีหญิงตั้งครรภ์ในทะเบียน' };
  const title = `หญิงตั้งครรภ์ ${n(total - outside - unknown)} ราย อยู่ใน ${n(areas)} ตำบลของจังหวัด`;
  const elsewhere = [
    outside > 0 ? `${n(outside)} รายอยู่นอกจังหวัด` : null,
    unknown > 0 ? `${n(unknown)} รายไม่มีที่อยู่` : null,
  ].filter((f): f is string => f !== null);
  return elsewhere.length > 0
    ? { title, attention: `อีก ${elsewhere.join(' และ ')}`, attentionTone: 'calm' }
    : { title };
}

export function referralsHeadline(waiting: number | null, overdue: number | null): PageHeadline {
  if (waiting === null) return { title: 'การส่งต่อ' };
  if (waiting === 0) return { title: 'ไม่มีการส่งต่อที่รอตอบรับ' };
  const title = `รอปลายทางตอบรับ ${n(waiting)} ราย`;
  if (overdue === null) return { title };
  const limit = `เกิน ${REFERRAL_SLA.overdueAfterHours} ชม.`;
  return overdue > 0
    ? { title, attention: `${n(overdue)} รายค้าง${limit}`, attentionTone: 'warn' }
    : { title, attention: `ไม่มีรายค้าง${limit}`, attentionTone: 'calm' };
}

/** `watch` counts women with an abnormal reading, `danger` the worst of them;
 *  null when that is not known. Red only for danger or a high CPD score. */
export function laborAttention({
  active,
  cpdHigh,
  watch,
}: {
  active: number;
  cpdHigh: number;
  watch: { danger: number; alerting: number } | null;
}): Pick<PageHeadline, 'attention' | 'attentionTone'> {
  if (active === 0) return {};
  const alerting = watch?.alerting ?? 0;
  const found = [
    alerting > 0 ? `สัญญาณชีพหรือเลือดออกผิดปกติ ${n(alerting)} ราย` : null,
    cpdHigh > 0 ? `CPD เสี่ยงสูง ${n(cpdHigh)} ราย` : null,
  ].filter((f): f is string => f !== null);
  if (found.length === 0) {
    return { attention: 'ไม่มีรายที่คะแนน CPD เสี่ยงสูง', attentionTone: 'calm' };
  }
  const urgent = cpdHigh > 0 || (watch?.danger ?? 0) > 0;
  return { attention: found.join(' และ '), attentionTone: urgent ? 'urgent' : 'warn' };
}

export type OutcomeRange = 'mtd' | '30d' | 'all';

const OUTCOME_PERIOD: Record<OutcomeRange, { some: string; none: string }> = {
  mtd: { some: 'เดือนนี้มีทารกเกิด', none: 'เดือนนี้ยังไม่มีบันทึกทารกเกิด' },
  '30d': { some: '30 วันที่ผ่านมามีทารกเกิด', none: '30 วันที่ผ่านมายังไม่มีบันทึกทารกเกิด' },
  all: { some: 'มีบันทึกทารกเกิดทั้งหมด', none: 'ยังไม่มีบันทึกทารกเกิดในระบบ' },
};

/** Births already happened, so the findings are stated, not raised as an alarm. */
export function outcomesHeadline(
  range: OutcomeRange,
  { births, lbw, lowApgar }: { births: number; lbw: number; lowApgar: number },
): PageHeadline {
  const period = OUTCOME_PERIOD[range];
  if (births === 0) return { title: period.none };
  const title = `${period.some} ${n(births)} ราย`;
  const findings = [
    lbw > 0 ? `น้ำหนักน้อย ${n(lbw)} ราย` : null,
    lowApgar > 0 ? `Apgar ต่ำ ${n(lowApgar)} ราย` : null,
  ].filter((f): f is string => f !== null);
  return findings.length > 0
    ? { title, attention: findings.join(' '), attentionTone: 'calm' }
    : { title };
}

/** Hospitals only send data while someone there has KK-LRMS open, so stale
 *  sites are ordinary: stated plainly, never in the alarm colour. */
export function hospitalsHeadline(total: number, fresh: number): PageHeadline {
  if (total === 0) return { title: 'ยังไม่มีโรงพยาบาลในพื้นที่นี้' };
  if (fresh >= total) return { title: `โรงพยาบาล ${n(total)} แห่ง ข้อมูลสดครบทุกแห่ง` };
  return {
    title: `โรงพยาบาล ${n(total)} แห่ง ข้อมูลสด ${n(fresh)} แห่ง`,
    attention: `อีก ${n(total - fresh)} แห่งยังไม่มีข้อมูลสด`,
    attentionTone: 'calm',
  };
}

/** One hospital: its name, then the labour ward right now. */
export function consoleHeadline(
  name: string,
  inLabor: number | null,
  alarms: number,
  /** hasRecentData(): without it an empty list proves nothing. */
  recent: boolean,
): PageHeadline {
  if (inLabor === null) return { title: name };
  if (inLabor === 0 && !recent) {
    return {
      title: name,
      attention: `ไม่ได้รับข้อมูลเกิน ${SYNC_HEALTH.criticalAfterHours} ชม. ยังไม่ทราบว่ามีผู้คลอดหรือไม่`,
      attentionTone: 'warn',
    };
  }
  if (inLabor === 0) {
    return { title: name, attention: 'ไม่มีผู้คลอดในขณะนี้', attentionTone: 'calm' };
  }
  const inWard = `ผู้คลอด ${n(inLabor)} ราย`;
  if (alarms === 0 && !recent) {
    return {
      title: name,
      attention: `${inWard} ตามข้อมูลที่เก่ากว่า ${SYNC_HEALTH.criticalAfterHours} ชม.`,
      attentionTone: 'warn',
    };
  }
  return alarms > 0
    ? { title: name, attention: `${inWard} มีสัญญาณเตือน ${n(alarms)} ราย`, attentionTone: 'urgent' }
    : { title: name, attention: `${inWard} ไม่มีสัญญาณเตือน`, attentionTone: 'calm' };
}
