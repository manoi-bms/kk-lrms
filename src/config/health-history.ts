// What a hospital shares about a woman's earlier visits, and how the
// conditions behind them are named. Display only: nothing here may feed the
// ANC risk level, CPD or LINE alerts.
import { isRestrictedDiagnosisCode } from '@/config/anc-risk-rules';

/** Long enough to hold her blood pressure from before this pregnancy, which
 *  tells chronic hypertension from the kind that pregnancy brings. */
export const HISTORY_DAYS = 730;

/**
 * Diagnoses that never leave the hospital, on top of the HIV, syphilis and
 * chromosome codes no viewer without full access may see. Dots removed.
 * Sexually transmitted infections; thalassemia (genetic); mental health and
 * substance use, also in pregnancy; self-harm; violence and abuse; induced
 * abortion; rape examination and personal circumstances.
 */
const PRIVATE_ICD10 =
  /^(A5[4-9]|A6[0-4]|O98[23]|D5[6-8]|F|O993|X[67]|X8[0-4]|Y87|Z915|T74|T76|X8[5-9]|X9|Y0|Z61|Z63|O0[4-7]|Z04[45]|Z113|Z114|Z202|Z6[0245]|Z70|Z72|Z864|Z865)/;

const undotted = (code: string) => code.trim().toUpperCase().replace('.', '');

export function isShareableDiagnosis(code: string | null | undefined): boolean {
  return Boolean(code) && !isRestrictedDiagnosisCode(code!) && !PRIVATE_ICD10.test(undotted(code!));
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
