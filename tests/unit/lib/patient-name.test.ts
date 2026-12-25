import { describe, expect, it } from 'vitest';
import { hasFirstName, isNameKnown } from '@/lib/patient-name';

describe('does this full name belong to this first name', () => {
  it.each([
    ['นางสาวมาลี ทดสอบ', 'มาลี'],
    ['นาง มาลี ทดสอบ', 'มาลี'],
    ['น.ส.มาลี ทดสอบ', 'มาลี '],
    ['มาลี ทดสอบ', 'มาลี'],
    ['Mrs.May Thida Win', 'MAY THIDA'],
    ['ว่าที่ร้อยตรีหญิงมาลี ทดสอบ', 'มาลี'],
    ['นางนางน้อย ทดสอบ', 'นางน้อย'],
    ['ว่าที่ ร.ต.หญิง มาลี ทดสอบ', 'มาลี'],
    ['ส.อ.หญิงมาลี ทดสอบ', 'มาลี'],
    ['พญ.มาลี ทดสอบ', 'มาลี'],
    ['เด็กหญิงมาลี ทดสอบ', 'มาลี'],
    ['นาง คำ', 'คำ'],
    ['คำ', 'คำ'],
  ])('%s: %s', (full, first) => expect(hasFirstName(full, first)).toBe(true));

  it.each([
    ['นางสาวมาลี ทดสอบ', 'สุดา'],
    ['นางสาวมาลีวรรณ ทดสอบ', 'มาลี'],
    ['นางสาวมาลี ทดสอบ', 'ทดสอบ'],
    ['นางสาวสุมาลี ทดสอบ', 'มาลี'],
    ['สุมาลี ทดสอบ', 'มาลี'],
    ['นางสมหญิง ทดสอบ', 'หญิง'],
    ['นางวรรณมาลี ทดสอบ', 'มาลี'],
    ['นางสาวมาลี ทดสอบ', 'นา'],
    ['นางสาวมาลี ทดสอบ', ''],
    ['', 'มาลี'],
  ])('not %s: "%s"', (full, first) => expect(hasFirstName(full, first)).toBe(false));
});

describe('is there a name at all', () => {
  it.each(['', '  ', '-', 'ไม่ทราบชื่อ', 'ไม่ระบุ', 'ไม่ระบุชื่อ (บันทึกย้อนหลัง)'])('no: "%s"', (name) =>
    expect(isNameKnown(name)).toBe(false),
  );

  it.each(['นางสาวมาลี ทดสอบ', 'Mali'])('yes: "%s"', (name) => expect(isNameKnown(name)).toBe(true));
});
