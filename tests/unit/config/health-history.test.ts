// Which diagnoses of a past visit may leave the hospital, and which of them
// are long-standing conditions a consulting doctor should see first.
import { describe, expect, it } from 'vitest';
import { conditionsOf, isShareableDiagnosis } from '@/config/health-history';

describe('diagnoses that stay in the hospital', () => {
  it.each([
    ['HIV', 'B24'],
    ['HIV status', 'Z21'],
    ['syphilis', 'A53.9'],
    ['other sexually transmitted infection', 'A56.0'],
    ['chromosome disorder', 'Q90.9'],
    ['thalassemia', 'D56.1'],
    ['thalassemia carrier', 'D563'],
    ['depression', 'F32.9'],
    ['substance use', 'F15.2'],
    ['self-harm', 'X64'],
    ['history of self-harm', 'Z91.5'],
    ['maltreatment', 'T74.1'],
    ['assault', 'Y04'],
    ['induced abortion', 'O04.9'],
    ['examination after alleged rape', 'Z04.4'],
    ['HIV in pregnancy', 'O98.7'],
    ['mental disorder in pregnancy', 'O99.3'],
  ])('%s (%s)', (_, code) => {
    expect(isShareableDiagnosis(code)).toBe(false);
  });

  it('holds back anything that is not one clean ICD-10 code', () => {
    for (const code of ['', 'B24 J00', '9904', 'HIV', null, undefined]) {
      expect(isShareableDiagnosis(code)).toBe(false);
    }
  });

  it.each(['J00', 'O14.1', 'O149', 'I10', 'E11.9', 'N390', 'Z34.9', 'O03.9', 'J45.9'])(
    'shares %s',
    (code) => {
      expect(isShareableDiagnosis(code)).toBe(true);
    },
  );
});

describe('long-standing conditions', () => {
  it('names them in Thai, once each, however the code is written', () => {
    expect(conditionsOf(['I10', 'I10', 'E11.9', 'E119', 'J45.9']).map((c) => c.label)).toEqual([
      'ความดันโลหิตสูงเรื้อรัง',
      'เบาหวาน',
      'หอบหืด',
    ]);
  });

  it('keeps high blood pressure of pregnancy apart from chronic', () => {
    expect(conditionsOf(['O14.1']).map((c) => c.label)).toEqual(['ความดันสูงขณะตั้งครรภ์']);
    expect(conditionsOf(['O10.0']).map((c) => c.label)).toEqual(['ความดันโลหิตสูงเรื้อรัง']);
    expect(conditionsOf(['O24.4']).map((c) => c.label)).toEqual(['เบาหวานขณะตั้งครรภ์']);
  });

  it('says nothing about a cold', () => {
    expect(conditionsOf(['J00', 'Z34.9'])).toEqual([]);
  });

  it('never names a condition whose code may not be shared', () => {
    expect(conditionsOf(['D56.1', 'F32.9', 'B24'])).toEqual([]);
  });
});
