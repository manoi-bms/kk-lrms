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
  /** Some records in her own hospital were taken for hers by age alone: they
   *  have another first name, and no birthday that settles it. */
  nameDiffers: boolean;
}

/** `some` and every record of the same person, from one record to the next. */
function withLinked<T extends IdentityRecord>(some: Iterable<T>, records: readonly T[]): Set<T> {
  const found = new Set(some);
  // A set is walked in the order it grows, so what is added here is visited too.
  for (const one of found) {
    for (const r of records) if (isSamePerson(one, r)) found.add(r);
  }
  return found;
}

/**
 * Hers are the records with her first name and age, and whatever these lead to.
 * In the hospital the page's record is from ("home"), her age is enough, unless
 * the birthdays say otherwise.
 *
 * Any hospital that sends a pregnancy replaces its name, so that name vouches
 * for no other record; and when home knows someone else than the hospital that
 * has the page's name does, neither is taken for hers.
 */
export function recordsOfHer<T extends IdentityRecord>(
  her: IdentityRecord,
  records: readonly T[],
): HerRecords<T> {
  const fitting = records.filter(
    (r) =>
      her.bornYear === null || r.bornYear === null || Math.abs(r.bornYear - her.bornYear) <= 1,
  );
  const isSameAge = (r: T) => her.bornYear !== null && r.bornYear !== null;
  const patients = fitting.filter((r) => !r.fromRegister);
  const home = patients.filter((r) => r.hospitalId === her.hospitalId);
  const named = patients.filter((r) => sharesName(her, r));
  const birthdays = new Set(named.flatMap((r) => r.bornOn ?? []));
  const isOtherBirthday = (r: T) =>
    r.bornOn !== null && birthdays.size > 0 && !birthdays.has(r.bornOn);
  const aged = (her.name === null && home.length === 0 ? patients : home).filter(
    (r) => isSameAge(r) && !isOtherBirthday(r),
  );

  const isRenamed =
    her.fromRegister === true && home.length > 0 && !home.some((r) => sharesName(her, r));
  const areTwoWomen = isRenamed
    ? named.some((r) => !withLinked(home, patients).has(r))
    : her.name === null &&
      aged.some((a) => {
        const same = withLinked([a], patients);
        return aged.some((b) => a.hospitalId !== b.hospitalId && !same.has(b));
      });
  if (areTwoWomen) return { hers: new Set(), nameDiffers: false };

  const byName = withLinked(named, patients);
  const hers = withLinked([...named, ...aged], patients);
  const nameDiffers = her.name !== null && aged.some((r) => !byName.has(r));

  // Pregnancies follow what their hospital knows of its patients.
  const knownAt = new Set([her.hospitalId, ...[...hers].map((r) => r.hospitalId)]);
  const hasPatient = new Set(patients.map((r) => r.hospitalId));
  for (const r of fitting) {
    if (!r.fromRegister) continue;
    const isKnown = knownAt.has(r.hospitalId) && (isSameAge(r) || sharesName(her, r));
    if (isKnown || (!hasPatient.has(r.hospitalId) && sharesName(her, r))) hers.add(r);
  }
  return { hers, nameDiffers };
}
