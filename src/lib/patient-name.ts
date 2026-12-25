// Two hospitals write one woman's name in two ways: with or without a title,
// and with or without a space after it.
const squeeze = (text: string) => text.normalize('NFC').replace(/[\s.]+/g, '').toLowerCase();

/** Squeezed titles; ranks held by women end in "หญิง": ว่าที่ร้อยตรีหญิง, สอหญิง. */
const TITLE = new RegExp(
  '^(นางสาว|นาง|นส|ดญ|พญ|ทพญ|สพญ|ภญ|ดร|mrs|miss|ms|dr|' +
    '(เด็ก|(ว่าที่|พ)?[สจรพด][สจอตท]{0,2}|(ว่าที่|สิบ|จ่า|ดาบ|ร้อย|พัน|พลทหาร|เรือ|นาวา)[ก-๙]{0,16})หญิง)$',
);

/** False for what is saved when nobody gave a name. */
export const isNameKnown = (name: string): boolean =>
  !/^(-|ไม่ทราบชื่อ|ไม่ระบุ.*)?$/.test(name.trim());

/** Every way to read the first name in a full or first name, squeezed: with and
 *  without what may be a title, and with its second word if it has one. */
function firstNames(name: string): Set<string> {
  const found = new Set<string>();
  let sofar = '';
  for (const word of name.trim().split(/\s+/).map(squeeze)) {
    sofar += word;
    if (!TITLE.test(sofar)) found.add(sofar);
    for (let i = 1; i < sofar.length; i++) {
      if (TITLE.test(sofar.slice(0, i))) found.add(sofar.slice(i));
    }
  }
  found.delete('');
  return found;
}

/** Whether two names, each full or first only, have one first name. What stands
 *  before it must be a title: "สุมาลี" is not "มาลี". */
export function sameFirstName(a: string, b: string): boolean {
  const names = firstNames(a);
  return [...firstNames(b)].some((name) => names.has(name));
}
