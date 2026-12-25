import { describe, expect, it } from 'vitest';
import { isForeign, readNationality } from '@/config/nationality';

const THAI = { code: '099', name: 'ไทย' };

describe('readNationality', () => {
  it.each([
    ['the national code', { nhsoCode: '099', localCode: '99', name: 'ไทย' }, THAI],
    [
      'a short national code',
      { nhsoCode: '56', localCode: '7', name: 'ลาว' },
      { code: '056', name: 'ลาว' },
    ],
    ['the local code when unmapped', { nhsoCode: null, localCode: '99', name: 'ไทย' }, THAI],
    ['Thai with no name', { nhsoCode: '099', localCode: '99', name: '' }, THAI],
  ])('reads %s', (_, row, expected) => {
    expect(readNationality(row)).toEqual(expected);
  });

  it.each([
    ['nothing', { nhsoCode: null, localCode: null, name: null }],
    ['blank', { nhsoCode: '', localCode: ' ', name: '' }],
    ['"not stated"', { nhsoCode: '999', localCode: '999', name: 'ไม่ระบุ' }],
    ['"unknown" under any code', { nhsoCode: '12', localCode: '12', name: 'ไม่ทราบ' }],
    ['zero', { nhsoCode: '000', localCode: '0', name: null }],
    ['an unnamed code that is not Thai', { nhsoCode: null, localCode: '12', name: null }],
    ['text in the code', { nhsoCode: 'TH', localCode: 'TH', name: 'ไทย' }],
  ])('is unknown for %s, never Thai', (_, row) => {
    expect(readNationality(row)).toBeNull();
  });

  it('calls only a known other nationality foreign', () => {
    expect(isForeign('056')).toBe(true);
    expect(isForeign('099')).toBe(false);
    expect(isForeign(null)).toBe(false);
  });
});
