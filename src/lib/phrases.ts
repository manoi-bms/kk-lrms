// Where a Thai sentence may wrap. Thai has no spaces between words, so the
// browser guesses and can split "ข้อมูล" in two; and a number must never end a
// line with its unit on the next. A space is a safe break, except around a
// number, which stays with its noun and unit.
const NBSP = '\u00a0';

export function phrases(sentence: string): string[] {
  return sentence
    .replace(/(^| )(\d[\d,.]*) /g, (_m, before: string, num: string) => `${before ? NBSP : ''}${num}${NBSP}`)
    .split(' ')
    .filter(Boolean);
}
