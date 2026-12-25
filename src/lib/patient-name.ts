// Two hospitals write one woman's name in two ways: with or without a title,
// and with or without a space after it.
const squeeze = (text: string) => text.normalize('NFC').replace(/[\s.]+/g, '').toLowerCase();

/** Squeezed titles. Ranks held by women end in "หญิง": ว่าที่ร้อยตรีหญิง, สอหญิง. */
const TITLE = new RegExp(
  '^(นางสาว|นาง|นส|ดญ|พญ|ทพญ|สพญ|ภญ|ดร|mrs|miss|ms|dr|' +
    '(เด็ก|[ก-ฮ]{1,4}|(ว่าที่|สิบ|จ่า|ดาบ|ร้อย|พัน|พล|เรือ|นาวา)[ก-๙]{0,16})หญิง)$',
);

/** False for what is saved when nobody gave a name. */
export const isNameKnown = (name: string): boolean =>
  !/^(-|ไม่ทราบชื่อ|ไม่ระบุ.*)?$/.test(name.trim());

/** Whether `fullName` (title, first name, last name) has this first name. What
 *  stands before it must be a title: "สุมาลี" is not "มาลี". */
export function hasFirstName(fullName: string, firstName: string): boolean {
  const first = squeeze(firstName);
  if (!first) return false;
  let sofar = '';
  for (const word of fullName.trim().split(/\s+/)) {
    sofar += squeeze(word);
    if (!sofar.endsWith(first)) continue;
    const before = sofar.slice(0, -first.length);
    if (before === '' || TITLE.test(before)) return true;
  }
  return false;
}
