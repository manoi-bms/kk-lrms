// The one sentence at the top of each list page. Numbers are server aggregates
// handed in by the page; an unknown number never becomes a zero.
import { describe, expect, it } from 'vitest';
import {
  consoleHeadline,
  hospitalsHeadline,
  outcomesHeadline,
  pregnanciesHeadline,
  referralsHeadline,
} from '@/config/page-headlines';
import { REFERRAL_SLA } from '@/config/referral-sla';

describe('pregnanciesHeadline', () => {
  it('says how many are registered and who is past her due date', () => {
    expect(pregnanciesHeadline(1169, 92)).toEqual({
      title: 'หญิงตั้งครรภ์ในทะเบียน 1,169 ราย',
      attention: '92 รายเลยกำหนดคลอด ยังไม่มีบันทึกคลอด',
      attentionTone: 'warn', // the same amber as its tile below
    });
  });
  it('gives the all-clear calmly', () => {
    expect(pregnanciesHeadline(40, 0)).toMatchObject({
      attention: 'ไม่มีรายที่เลยกำหนดคลอด',
      attentionTone: 'calm',
    });
  });
  it('claims nothing while the counts are unknown', () => {
    expect(pregnanciesHeadline(null, null)).toEqual({ title: 'ทะเบียนฝากครรภ์' });
    expect(pregnanciesHeadline(40, null)).toEqual({ title: 'หญิงตั้งครรภ์ในทะเบียน 40 ราย' });
  });
  it('an empty registry gets no all-clear', () => {
    expect(pregnanciesHeadline(0, 0)).toEqual({ title: 'ยังไม่มีหญิงตั้งครรภ์ในทะเบียน' });
  });
});

describe('referralsHeadline', () => {
  it('leads with who is still waiting for an answer, and quotes the time limit', () => {
    expect(referralsHeadline(125, 7)).toEqual({
      title: 'รอปลายทางตอบรับ 125 ราย',
      attention: `7 รายค้างเกิน ${REFERRAL_SLA.overdueAfterHours} ชม.`,
      attentionTone: 'warn',
    });
  });
  it('is calm when nobody is overdue, and plain when nobody waits', () => {
    expect(referralsHeadline(3, 0)).toMatchObject({ attentionTone: 'calm' });
    expect(referralsHeadline(0, 0)).toEqual({ title: 'ไม่มีการส่งต่อที่รอตอบรับ' });
    expect(referralsHeadline(null, null)).toEqual({ title: 'การส่งต่อ' });
  });
});

describe('outcomesHeadline', () => {
  it('names the period, the births and the two findings', () => {
    expect(outcomesHeadline('mtd', { births: 1048, lbw: 6, lowApgar: 2 })).toEqual({
      title: 'เดือนนี้มีทารกเกิด 1,048 ราย',
      attention: 'น้ำหนักน้อย 6 ราย Apgar ต่ำ 2 ราย',
      attentionTone: 'calm',
    });
    expect(outcomesHeadline('30d', { births: 1, lbw: 0, lowApgar: 0 }).title).toBe(
      '30 วันที่ผ่านมามีทารกเกิด 1 ราย',
    );
  });
  it('leaves out a finding with nobody in it', () => {
    expect(outcomesHeadline('mtd', { births: 9, lbw: 1, lowApgar: 0 }).attention).toBe(
      'น้ำหนักน้อย 1 ราย',
    );
    expect(outcomesHeadline('mtd', { births: 9, lbw: 0, lowApgar: 0 }).attention).toBeUndefined();
  });
  it('says there is no record, not that nobody was born', () => {
    expect(outcomesHeadline('all', { births: 0, lbw: 0, lowApgar: 0 })).toEqual({
      title: 'ยังไม่มีบันทึกทารกเกิดในระบบ',
    });
    expect(outcomesHeadline('mtd', { births: 0, lbw: 0, lowApgar: 0 }).title).toBe(
      'เดือนนี้ยังไม่มีบันทึกทารกเกิด',
    );
  });
});

describe('hospitalsHeadline', () => {
  it('sets fresh hospitals against the whole area, without alarm', () => {
    expect(hospitalsHeadline(26, 5)).toEqual({
      title: 'โรงพยาบาล 26 แห่ง ข้อมูลสด 5 แห่ง',
      attention: 'อีก 21 แห่งยังไม่มีข้อมูลสด',
      attentionTone: 'calm',
    });
    expect(hospitalsHeadline(26, 26)).toEqual({ title: 'โรงพยาบาล 26 แห่ง ข้อมูลสดครบทุกแห่ง' });
    expect(hospitalsHeadline(0, 0)).toEqual({ title: 'ยังไม่มีโรงพยาบาลในพื้นที่นี้' });
  });
});

describe('consoleHeadline', () => {
  it('names the hospital, then how many are in labour and how many have an alarm', () => {
    expect(consoleHeadline('รพ.พล', 6, 2, true)).toEqual({
      title: 'รพ.พล',
      attention: 'ผู้คลอด 6 ราย มีสัญญาณเตือน 2 ราย',
      attentionTone: 'urgent',
    });
    expect(consoleHeadline('รพ.พล', 6, 0, true)).toEqual({
      title: 'รพ.พล',
      attention: 'ผู้คลอด 6 ราย ไม่มีสัญญาณเตือน',
      attentionTone: 'calm',
    });
  });

  it('an empty ward is calm; an unknown one is not described', () => {
    expect(consoleHeadline('รพ.พล', 0, 0, true)).toEqual({
      title: 'รพ.พล',
      attention: 'ไม่มีผู้คลอดในขณะนี้',
      attentionTone: 'calm',
    });
    expect(consoleHeadline('รพ.พล', null, 0, true)).toEqual({ title: 'รพ.พล' });
  });
});

describe('consoleHeadline — an empty ward needs recent data to be called empty', () => {
  it('women on an old list are not said to have no alarm', () => {
    expect(consoleHeadline('รพ.พล', 6, 0, false)).toEqual({
      title: 'รพ.พล',
      attention: 'ผู้คลอด 6 ราย ตามข้อมูลที่เก่ากว่า 24 ชม.',
      attentionTone: 'warn',
    });
    expect(consoleHeadline('รพ.พล', 6, 2, false).attentionTone).toBe('urgent');
  });

  it('recent data: nobody in labour', () => {
    expect(consoleHeadline('รพ.พล', 0, 0, true).attention).toBe('ไม่มีผู้คลอดในขณะนี้');
  });
  it('no data for a day: says so, and does not claim an empty ward', () => {
    const h = consoleHeadline('รพ.พล', 0, 0, false);
    expect(h.attention).toBe('ไม่ได้รับข้อมูลเกิน 24 ชม. ยังไม่ทราบว่ามีผู้คลอดหรือไม่');
    expect(h.attentionTone).toBe('warn');
  });
  it('women already known are still counted', () => {
    expect(consoleHeadline('รพ.พล', 2, 1, false).attention).toContain('ผู้คลอด 2 ราย');
  });
});
