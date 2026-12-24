import { describe, expect, it } from 'vitest';
import { keyLabs } from '@/services/anc-lab-presentation';
import type { JourneyDetailResponse } from '@/types/api';

type Journey = JourneyDetailResponse['journey'];
const read = (over: Partial<Journey>, withheld = false) =>
  Object.fromEntries(keyLabs(over as Journey, withheld).map((l) => [l.label, l]));

describe('keyLabs', () => {
  it('is a list of blanks when nothing was sent, never of good results', () => {
    const all = Object.values(read({}));
    expect(all).toHaveLength(12);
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
    expect(
      read({ aneuploidyMethod: 'CFDNA', aneuploidyResult: 'LOW_RISK' })['คัดกรองโครโมโซมทารก'],
    ).toMatchObject({ value: 'cfDNA ความเสี่ยงต่ำ', status: 'normal' });
    expect(read({ ogttResult: 'ABNORMAL' }).OGTT).toMatchObject({
      value: 'ผิดปกติ',
      status: 'abnormal',
    });
  });
});
