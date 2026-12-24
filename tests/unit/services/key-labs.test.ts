import { describe, expect, it } from 'vitest';
import { keyLabs } from '@/services/anc-lab-presentation';
import type { DownStatus } from '@/config/down-screening';
import type { JourneyDetailResponse } from '@/types/api';

type Journey = JourneyDetailResponse['journey'];
type Screening = NonNullable<JourneyDetailResponse['screening']>;

const NO_TESTS: Screening = {
  glucose: { status: 'needs_test', reasons: [], gct: null, ogtt: null, riskFactors: [] },
  down: { status: 'no_result', tests: [] },
};
const labsOf = (
  over: Partial<Journey>,
  serologyWithheld = false,
  screening: JourneyDetailResponse['screening'] = NO_TESTS,
) => keyLabs({ journey: over as Journey, serologyWithheld, screening });
const read = (...args: Parameters<typeof labsOf>) =>
  Object.fromEntries(labsOf(...args).map((l) => [l.label, l]));

describe('keyLabs', () => {
  it('is a list of blanks when nothing was sent, never of good results', () => {
    const all = Object.values(read({}));
    expect(all).toHaveLength(13);
    expect(all.every((l) => l.value === null && l.status === 'missing')).toBe(true);
  });

  it('writes blood group and Rh as one result', () => {
    expect(read({ bloodGroup: 'O', rhFactor: 'POS' })['หมู่เลือด']).toMatchObject({
      value: 'O Rh+',
      status: 'normal',
    });
    expect(read({ bloodGroup: 'O' })['หมู่เลือด']).toMatchObject({ value: 'O', status: 'neutral' });
    expect(read({ rhFactor: 'NEG' })['หมู่เลือด']).toMatchObject({
      value: 'Rh-',
      status: 'abnormal',
    });
  });

  it.each([
    ['hbsagResult', 'HBsAg'],
    ['dcipResult', 'DCIP'],
    ['hbEResult', 'Hb E'],
    ['gbsResult', 'GBS'],
  ])('reads %s by its exact code only', (field, label) => {
    expect(read({ [field]: 'NEG' })[label]).toMatchObject({ value: 'Negative', status: 'normal' });
    expect(read({ [field]: 'POS' })[label]).toMatchObject({
      value: 'Positive',
      status: 'abnormal',
    });
    expect(read({ [field]: 'Non-reactive' })[label].status).toBe('neutral');
    expect(read({ [field]: 'PENDING' })[label]).toMatchObject({ value: 'รอผล', status: 'neutral' });
  });

  // person_anc free text: interpreted, because these two columns are not coded.
  it.each([
    ['vdrlResult', 'VDRL', 'Positive', 'abnormal'],
    ['vdrlResult', 'VDRL', 'Reactive', 'abnormal'],
    ['vdrlResult', 'VDRL', 'neg', 'normal'],
    ['vdrlResult', 'VDRL', 'Non-reactive', 'normal'],
    ['vdrlResult', 'VDRL', '-', 'neutral'],
    ['vdrlResult', 'VDRL', '1:8', 'neutral'],
    ['hivResult', 'HIV', 'Positive', 'abnormal'],
    ['hivResult', 'HIV', 'Reactive', 'abnormal'],
    ['hivResult', 'HIV', 'neg', 'normal'],
    ['hivResult', 'HIV', 'Non-reactive', 'normal'],
    ['hivResult', 'HIV', '-', 'neutral'],
  ])('reads %s for %s holding %j as %s', (field, label, value, status) => {
    expect(read({ [field]: value })[label].status).toBe(status);
  });

  it('says a withheld result is restricted, not missing', () => {
    const labs = read({ hbsagResult: 'NEG' }, true);
    for (const test of ['VDRL', 'HIV']) {
      expect(labs[test].status).toBe('concealed');
      expect(labs[test].value).toBeTruthy();
    }
    expect(labs.HBsAg.status).toBe('normal');
  });

  it('judges the red cells and the thalassemia type', () => {
    expect(read({ mcvFl: 71 }).MCV).toMatchObject({ value: '71 fL', status: 'abnormal' });
    expect(read({ mcvFl: 80 }).MCV.status).toBe('normal');
    const type = (thalassemiaType: Journey['thalassemiaType']) =>
      read({ thalassemiaType })['ธาลัสซีเมีย'];
    expect(type('HB_H')).toMatchObject({ value: 'Hb H disease', status: 'abnormal' });
    expect(type('TRAIT')).toMatchObject({ value: 'พาหะ', status: 'normal' });
  });

  it('names the method beside the screens that have several', () => {
    expect(
      read({ cervicalScreenType: 'HPV', cervicalScreenResult: 'ABNORMAL' })['คัดกรองมะเร็งปากมดลูก'],
    ).toMatchObject({ value: 'HPV ผิดปกติ', status: 'abnormal' });
  });

  const glucose = (over: Partial<Screening['glucose']>) =>
    read({}, false, { ...NO_TESTS, glucose: { ...NO_TESTS.glucose, ...over } });
  const day = { date: '2026-10-01', week: 26 };

  it('shows the GCT with its number', () => {
    expect(glucose({ gct: { ...day, value: 152, grade: 'raised' } }).GCT).toMatchObject({
      value: '152 mg/dL',
      status: 'abnormal',
    });
    expect(glucose({ gct: { ...day, value: 118, grade: 'clear' } }).GCT.status).toBe('normal');
  });

  it('shows every OGTT sample, and a gap where one is missing', () => {
    const ogtt = { ...day, raised: [], unlabelled: [] };
    expect(
      glucose({ ogtt: { ...ogtt, values: { fasting: 96, h1: 190, h2: 150 }, verdict: 'diabetes' } })
        .OGTT,
    ).toMatchObject({ value: '96/190/150/–', status: 'abnormal' });
    expect(
      glucose({ ogtt: { ...ogtt, values: {}, unlabelled: [170, 98], verdict: 'incomplete' } }).OGTT,
    ).toMatchObject({ value: '170, 98 ไม่ระบุเวลา', status: 'neutral' });
  });

  it('still reads an OGTT that came as a word', () => {
    expect(read({ ogttResult: 'ABNORMAL' }).OGTT).toMatchObject({
      value: 'ผิดปกติ',
      status: 'abnormal',
    });
  });

  const DOWN = 'คัดกรองดาวน์ซินโดรม';
  const down = (status: DownStatus, name = 'NIPT') =>
    read({}, false, {
      ...NO_TESTS,
      down: { status, tests: [{ name, outcome: 'negative', ...day }] },
    })[DOWN];

  it('shows the Down syndrome result with its test', () => {
    expect(down('low_risk')).toMatchObject({ value: 'NIPT เสี่ยงต่ำ', status: 'normal' });
    expect(down('high_risk')).toMatchObject({ value: 'NIPT เสี่ยงสูง', status: 'abnormal' });
    expect(down('abnormal', 'ตรวจโครโมโซม').status).toBe('abnormal');
    expect(down('pending')).toMatchObject({ status: 'neutral' });
  });

  it('never calls a withheld or unread result missing', () => {
    expect(read({}, true, { ...NO_TESTS, down: null })[DOWN].status).toBe('concealed');
    const unread = read({}, false, null);
    for (const label of ['GCT', 'OGTT', DOWN]) {
      expect(unread[label]).toMatchObject({ value: 'โหลดผลไม่สำเร็จ', status: 'neutral' });
    }
  });
});
