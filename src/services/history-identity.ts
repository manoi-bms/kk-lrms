// Two women can share a citizen ID by a typing error, and one woman's name is
// written in more than one way. Decides which records under one citizen ID are
// of the woman a page is about. Where that cannot be told, none are.
import { isNameKnown, sameFirstName } from '@/lib/patient-name';

export interface IdentityRecord {
  hospitalId: string;
  /** Full or first name; null when none was saved. */
  name: string | null;
  /** YYYY-MM-DD */
  bornOn: string | null;
  bornYear: number | null;
  /** From the village register, which spells names its own way. */
  fromRegister?: boolean;
}

type Person = Pick<IdentityRecord, 'name' | 'bornOn'>;

const sharesName = (a: Person, b: Person) =>
  a.name !== null && b.name !== null && sameFirstName(a.name, b.name);

export const isSamePerson = (a: Person, b: Person): boolean =>
  sharesName(a, b) || (a.bornOn !== null && a.bornOn === b.bornOn);

export const knownName = (name: string): string | null => (isNameKnown(name) ? name : null);

export interface HerRecords<T> {
  hers: ReadonlySet<T>;
  /** Her own hospital writes another first name than the page does. */
  nameDiffers: boolean;
}

/**
 * Hers are the records with her first name and age, and those of the same
 * person as one of these. In the hospital the page's record is from ("home"),
 * her age is enough. The name on a pregnancy can come from any hospital that
 * sent one, so when home knows someone else than the hospital that has the
 * page's name does, neither is taken for hers.
 */
export function recordsOfHer<T extends IdentityRecord>(
  her: IdentityRecord,
  records: readonly T[],
): HerRecords<T> {
  const fitting = records.filter(
    (r) =>
      her.bornYear === null || r.bornYear === null || Math.abs(r.bornYear - her.bornYear) <= 1,
  );
  const sameAge = (r: T) => her.bornYear !== null && r.bornYear !== null;
  const home = fitting.filter((r) => r.hospitalId === her.hospitalId);
  const named = fitting.filter((r) => sharesName(her, r));
  const aged = (her.name === null && home.length === 0 ? fitting : home).filter(sameAge);
  const sure = [...new Set([...named, ...aged])];

  const isNameDoubtful =
    her.name !== null && home.length > 0 && !home.some((r) => sharesName(her, r));
  const isOfTwo = isNameDoubtful
    ? named.some((r) => !home.some((h) => isSamePerson(h, r)))
    : her.name === null &&
      aged.some((a) => aged.some((b) => a.hospitalId !== b.hospitalId && !isSamePerson(a, b)));
  if (isOfTwo) return { hers: new Set(), nameDiffers: false };

  const hers = new Set(fitting.filter((r) => sure.some((s) => s === r || isSamePerson(s, r))));
  const knownAt = new Set([...hers].filter((r) => !r.fromRegister).map((r) => r.hospitalId));
  for (const r of fitting) {
    if (r.fromRegister && sameAge(r) && knownAt.has(r.hospitalId)) hers.add(r);
  }
  return { hers, nameDiffers: isNameDoubtful && home.some((r) => hers.has(r)) };
}
