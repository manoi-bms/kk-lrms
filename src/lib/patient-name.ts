// Two hospitals write one woman's name in two ways: with or without a title,
// and with or without a space after it.
const squeeze = (text: string) => text.normalize('NFC').replace(/[\s.]+/g, '').toLowerCase();
const TITLE = /^(นางสาว|นาง|นส|เด็กหญิง|ดญ|mrs|miss|ms)/;
/** Shorter than this, a name is the end of too many others. */
const TELLING_LENGTH = 4;

/** False for what is saved when nobody gave a name. */
export const isNameKnown = (name: string): boolean =>
  !/^(-|ไม่ทราบชื่อ|ไม่ระบุ.*)?$/.test(name.trim());

/** Whether `fullName` (title, first name, last name) begins with `firstName`. */
export function hasFirstName(fullName: string, firstName: string): boolean {
  const first = squeeze(firstName);
  if (!first) return false;
  const words = fullName.trim().split(/\s+/).map(squeeze);
  let sofar = '';
  for (const word of words) {
    sofar += word;
    if (sofar === first || sofar.replace(TITLE, '') === first) return true;
  }
  // A title not listed above, written against the name.
  return first.length >= TELLING_LENGTH && words[0] !== undefined && words[0].endsWith(first);
}
