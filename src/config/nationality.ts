// Nationality as HOSxP records it: the national 3-digit code and the Thai name
// from the hospital's own lookup table. Not recorded is never read as Thai.

export interface Nationality {
  /** National (NHSO/MOPH) code, three digits. */
  code: string;
  name: string;
}

export const THAI_NATIONALITY: Nationality = { code: '099', name: 'ไทย' };
export const UNKNOWN_NATIONALITY_TH = 'ไม่มีข้อมูลสัญชาติ';

/** Codes and names that mean nobody stated one. */
const NOT_STATED_CODES: ReadonlySet<string> = new Set(['000', '999']);
const NOT_STATED_NAME = /^(ไม่|อื่น)/;
const NAME_MAX_LENGTH = 100;

const toNationalCode = (code: string | null | undefined): string | null => {
  const digits = code?.trim() ?? '';
  return /^\d{1,3}$/.test(digits) ? digits.padStart(3, '0') : null;
};

/** One row of HOSxP: its own code, the national one it maps to, and the name. */
export function readNationality(row: {
  nhsoCode: string | null;
  localCode: string | null;
  name: string | null;
}): Nationality | null {
  const code = toNationalCode(row.nhsoCode) ?? toNationalCode(row.localCode);
  if (!code || NOT_STATED_CODES.has(code)) return null;
  if (code === THAI_NATIONALITY.code) return THAI_NATIONALITY;
  const name = row.name?.trim();
  return name && !NOT_STATED_NAME.test(name) ? { code, name } : null;
}

/** The same thing from outside this app; undefined when it is not usable. */
export function parseNationality(value: unknown): Nationality | null | undefined {
  if (value === null) return null;
  const { code, name } = (value ?? {}) as Partial<Record<'code' | 'name', unknown>>;
  if (typeof code !== 'string' || typeof name !== 'string') return undefined;
  const trimmed = name.trim().slice(0, NAME_MAX_LENGTH);
  return /^\d{3}$/.test(code) && trimmed ? { code, name: trimmed } : undefined;
}

export function isForeign(code: string | null): boolean {
  return code !== null && code !== THAI_NATIONALITY.code;
}

/** "สัญชาติลาว" for a woman from abroad; null for Thai or not recorded. */
export const foreignLabel = (nationality: Nationality | null | undefined): string | null =>
  nationality && isForeign(nationality.code) ? `สัญชาติ${nationality.name}` : null;

/** Choices of the register's nationality filter; a 3-digit code works too. */
export const NATIONALITY_FILTERS = [
  { value: 'foreign', label: 'ต่างชาติ' },
  { value: 'thai', label: 'ไทย' },
  { value: 'unknown', label: UNKNOWN_NATIONALITY_TH },
] as const;
