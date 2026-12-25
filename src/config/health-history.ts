// What a hospital shares about a woman's earlier visits, and how the
// conditions behind them are named. Display only: nothing here may feed the
// ANC risk level, CPD or LINE alerts.
import { HIV_SYPHILIS_WORDS } from '@/config/anc-lab-canon';
import { isRestrictedDiagnosisCode } from '@/config/anc-risk-rules';

/** Long enough to hold her blood pressure from before this pregnancy, which
 *  tells chronic hypertension from the kind that pregnancy brings. */
export const HISTORY_DAYS = 730;

/**
 * The diagnoses a hospital may share, by ICD-10 without the dot. A list of what
 * is allowed, so a code nobody thought of stays in the hospital: codes for an
 * organ can also name syphilis or chlamydia (N74, I98, M73, K67), and some
 * infections and tumours point to HIV (B59, C46).
 */
const SHARED_ICD10 = new RegExp(
  `^(${[
    'A[0-4]|A7[5-9]|A[89]|B0|B1[5-9]|B2[5-9]|B3[0-7]|B5[0-8]|B6[5-9]|B[78]|U07', // infections
    'C|D[0-4]', // tumours
    'D5[0-359]|D[67]|E', // blood, hormones, metabolism
    'G[3-9]|H53|I[0-8]|I9[5-7]|J|K[0-59]|K6[0-6]|K[78]|L|M|N|O|R', // body systems, pregnancy
    'S|T[0-2]|T3[0-5]|T78|T8', // injuries, allergic reactions
    'Z225|Z3[2-9]|Z86[0237]|Z87|Z88|Z9[0458]', // carrier, pregnancy care, past illness
  ].join('|')})`,
);

/**
 * Not shared although the list above would allow them, on top of the HIV,
 * syphilis and chromosome codes: sexually transmitted infections, also in
 * pregnancy or by organ; tumours that point to HIV; mental disorder in
 * pregnancy, suicidal thoughts and drug findings; induced abortion.
 */
const PRIVATE_ICD10 = /^(O98[23]|N(16|29|33|51|74)|M(01|03|73)|C46|O993|R4[56]|R78|O0[4-7])/;

/** Medicines for HIV, by name or usual abbreviation. */
const HIV_MEDICINES =
  'antiretrovir|ต้านไวรัส|tenofovir|lamivudine|emtricitabine|efavirenz|nevirapine|zidovudine|' +
  'stavudine|didanosine|abacavir|dolutegravir|raltegravir|bictegravir|lopinavir|ritonavir|' +
  'atazanavir|darunavir|rilpivirine|etravirine|gpo-?\\s*vir|' +
  '\\b(arv|haart|azt|zdv|3tc|d4t|tdf|taf|ftc|efv|nvp|dtg|lpv|rpv|tld)\\b';

const PRIVATE_TEXT = new RegExp(
  `${HIV_SYPHILIS_WORDS}|${HIV_MEDICINES}|` +
    'gonor|gonoc|หนองใน|chlamyd|venereal|sexually transmitted|กามโรค|ทางเพศสัมพันธ์|' +
    'thalass|h(a)?emoglobin [eh]\\b|ธาลัส|ทาลัส',
  'i',
);

/** Free text, and drug and diagnosis names, that would give away what the codes
 *  above hold back. */
export const isPrivateText = (text: string): boolean => PRIVATE_TEXT.test(text);

const undotted = (code: string) => code.trim().toUpperCase().replace('.', '');

export function isShareableDiagnosis(code: string | null | undefined): boolean {
  if (!code || isRestrictedDiagnosisCode(code)) return false;
  return SHARED_ICD10.test(undotted(code)) && !PRIVATE_ICD10.test(undotted(code));
}

export interface LongTermCondition {
  key: string;
  label: string;
}

/** Conditions that change how a pregnancy is cared for, most relevant first. */
const CONDITIONS: ReadonlyArray<LongTermCondition & { icd10: RegExp }> = [
  { key: 'chronic_ht', label: 'ความดันโลหิตสูงเรื้อรัง', icd10: /^(I1[0-5]|O1[01])/ },
  { key: 'pregnancy_ht', label: 'ความดันสูงขณะตั้งครรภ์', icd10: /^O1[3-6]/ },
  { key: 'diabetes', label: 'เบาหวาน', icd10: /^(E1[0-4]|O24[0-3])/ },
  { key: 'gdm', label: 'เบาหวานขณะตั้งครรภ์', icd10: /^O24[49]?$/ },
  { key: 'heart', label: 'โรคหัวใจ', icd10: /^(I0[5-9]|I2\d|I3[0-9]|I4\d|I5[0-2]|O994)/ },
  { key: 'clot', label: 'ลิ่มเลือดหรือการแข็งตัวของเลือดผิดปกติ', icd10: /^(I26|I8[0-2]|D6[5-9]|O22[235]|O88)/ },
  { key: 'kidney', label: 'โรคไต', icd10: /^(N0\d|N1[0-9]|O26[8]3)/ },
  { key: 'thyroid', label: 'โรคไทรอยด์', icd10: /^E0[0-7]/ },
  { key: 'autoimmune', label: 'โรคภูมิคุ้มกันทำลายตนเอง', icd10: /^(M32|M0[5-9]|M3[0-6])/ },
  { key: 'epilepsy', label: 'โรคลมชัก', icd10: /^G4[01]/ },
  { key: 'asthma', label: 'หอบหืด', icd10: /^J4[56]/ },
  { key: 'hepatitis_b', label: 'ไวรัสตับอักเสบบี', icd10: /^(B16|B180|B181|Z225)/ },
  // Decides which medicines are safe for her and the baby.
  { key: 'g6pd', label: 'ภาวะพร่องเอนไซม์ G6PD', icd10: /^D550/ },
  { key: 'anaemia', label: 'โลหิตจาง', icd10: /^(D5[0-3]|D6[0-4]|O990)/ },
  { key: 'uterine_scar', label: 'มีแผลผ่าตัดที่มดลูก', icd10: /^O342/ },
];

/** Each condition once, in the order above. */
export function conditionsOf(codes: readonly string[]): LongTermCondition[] {
  const shared = codes.filter(isShareableDiagnosis).map(undotted);
  return CONDITIONS.filter((c) => shared.some((code) => c.icd10.test(code))).map(
    ({ key, label }) => ({ key, label }),
  );
}
