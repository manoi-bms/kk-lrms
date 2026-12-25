// What a hospital shares about a woman's earlier visits, and how the
// conditions behind them are named. Display only: nothing here may feed the
// ANC risk level, CPD or LINE alerts.
import { HIV_SYPHILIS_WORDS } from '@/config/anc-lab-canon';
import { isRestrictedDiagnosisCode } from '@/config/anc-risk-rules';

/** Long enough to hold her blood pressure from before this pregnancy, which
 *  tells chronic hypertension from the kind that pregnancy brings. */
export const HISTORY_DAYS = 730;
/** How long after a birth her pressure still belongs to that pregnancy. */
export const POSTPARTUM_DAYS = 42;

/**
 * The diagnoses a hospital may share, by ICD-10 without the dot. A list of what
 * is allowed, so a code nobody thought of stays in the hospital.
 */
const SHARED_ICD10 = new RegExp(
  `^(${[
    'A[0-4]|A7[5-9]|A[89]|B0|B1[5-9]|B2[5-9]|B3[0-7]|B5[0-8]|B6[5-9]|B[78]|U07', // infections
    'C|D[0-4]', // tumours
    'D5[0-359]|D[67]|E', // blood, hormones, metabolism
    'G[3-9]|H53|I[0-8]|I9[5-7]|J|K[0-59]|K6[0-6]|K[78]|L|M|N|O|R', // body systems, pregnancy
    'Q2[0-8]|Q51|Q6[0-4]|Q874', // born with: heart, womb, kidneys, Marfan syndrome
    'S|T[0-2]|T3[0-5]|T78|T8', // injuries, allergic reactions
    'Z225|Z3[2-9]|Z86[037]|Z87|Z88|Z9[0458]|Z921', // carrier, pregnancy care, past illness
  ].join('|')})`,
);

/**
 * Not shared although the list above would allow them, on top of the HIV,
 * syphilis and chromosome codes. Losing a baby is shared: it is obstetric
 * history. An abortion is not, nor what followed when the code does not say which.
 */
const PRIVATE_ICD10 = new RegExp(
  `^(${[
    // An organ affected by another disease: often how syphilis, chlamydia,
    // herpes or HIV is coded. The diabetic ones are let through below.
    'D77|E35|E90|G(46|53|55|59|63|73|94|99)|I(32|39|41|43|52|68|79)|J(17|91|99)',
    'K(23|67|77|87|93)|L(14|45|54|62|86|99)|M(01|03|07|09|14|36|49|63|68|73|82|90)',
    'N(08|16|22|29|33|37|51|74|77)',
    'O98[23]|M023|R762', // sexually transmitted infections
    'A072|A073|A31|A812|B371|B375|B377|B378|B582|C46', // point to HIV
    'O352|Z360|Z361', // the baby's inherited disease or chromosomes
    'O993|R4[4-6]|R78', // mental disorder, suicidal thoughts, drugs
    'E244|G312|G621|G721|I426|K292|K70|K852|K860|O354|O355', // alcohol and drugs
    'O0[4-8]', // abortion
    'S302|S314|Z357', // possible assault, social problems
  ].join('|')})`,
);
const DIABETIC_ORGAN = /^(G590|G632|G730|G990|I792|M142|M146|N083)/;

/** Medicines for HIV, by name, brand or usual abbreviation, in either language. */
const HIV_MEDICINES = [
  'antiretrovir|gpo-?\\s*vir|ต้านไวรัส',
  '\\w+(vudine|tegravir|navir|virenz|virine|fovir)',
  'nevirapine|didanosine|abacavir|emtricitabine|maraviroc|enfuvirtide',
  'kaletra|aluvia|truvada|stocrin|sustiva|atripla|reyataz|prezista|isentress|tivicay|triumeq',
  'ziagen|epzicom|kivexa|edurant|intelence|biktarvy|descovy|genvoya|stribild|complera|odefsey',
  'juluca|dovato|zerit|videx|hivid|celsentri|fuzeon|teno-?em|kocitaf|emtriva',
  '(?<![a-z])(arv|haart|azt|zdv|3tc|d4t|ddi|tdf|taf|ftc|efv|nvp|dtg|lpv|atv|drv)(?![a-z])',
  '(?<![a-z])(rpv|tld|tle)(?![a-z])',
  'วูดีน|วูดิน|ไวเรน|วิราปี',
].join('|');

const PRIVATE_TEXT = new RegExp(
  [
    HIV_SYPHILIS_WORDS,
    HIV_MEDICINES,
    'syphilit|pmtct|viral load',
    '\\b(vdrl|rpr|tpha|tppa)\\b',
    'gonor|gonoc|หนองใน|chlamyd|venereal|sexually transmitted|กามโรค|ทางเพศสัมพันธ์',
    'thalass|\\b(alpha|beta|[ab])?-?thal[ -]?\\d?\\b|\\bbart(\'?s)?\\b',
    '\\bh(b|a?emoglobin)[ -]*([eh]|cs|constant)\\b',
    '[ธท][าั]ล+[าั]?ส|[ธท][ก-๙]{1,6}ซีเมีย',
    'จิตเวช|โรคจิต|ซึมเศร้า|ไบโพลาร์|psychiatr|schizo|bipolar|depressive',
    'สารเสพติด|ยาบ้า|ยาไอซ์|amphetamine|methadone|heroin',
    'ทำแท้ง|ยุติการตั้งครรภ์|induced abortion|ข่มขืน|\\brape\\b|sexual abuse',
  ].join('|'),
  'i',
);

/** Free text, and drug and diagnosis names, that would give away what the codes
 *  above hold back. */
export const isPrivateText = (text: string): boolean => PRIVATE_TEXT.test(text);

/** Medicines given for mental illness and little else, by name or brand. */
const PSYCHIATRIC_MEDICINES = [
  '(ris|pali|ilo)peridone|haloperidol|(es)?citalopram|\\w+(zapine|tiapine|oxetine|phenazine)',
  'sertraline|venlafaxine|aripiprazole|lithium|chlorpromazine|thioridazine|trazodone|bupropion',
  'prozac|seroquel|risperdal|zyprexa|zoloft|lexapro|haldol|abilify|\\bcpz\\b',
  'ออก[ซส][ิี]ทีน|ริส[ก-๙]{1,6}ริโดน|ฮาโล[ก-๙]{1,6}ริดอล|เซอร์ทรา?ลีน|คลอร์?โ?ปรมา[ซส]ีน',
  'ลิ[ทเธ]+ียม|[ก-๙]{2,6}ซาปีน',
];

/** What a card or an allergy entry may say besides the allergy itself. */
const PRIVATE_ALLERGY_TEXT = new RegExp(
  [
    ...PSYCHIATRIC_MEDICINES,
    'ภูมิคุ้มกัน(บกพร่อง|เสื่อม|ต่ำ)|immuno-?\\s*(defici|compromi|suppress)|เลือดบวก',
    'herpes|เริม|หูดหงอนไก่|condylom|genital warts?|\\bstd\\b|\\bsti\\b',
    "trisom|\\bdown('?s)? synd|ดาวน์|chromosom|โครโมโซม|\\bt(13|18|21)\\b|\\bnipt?\\b",
    '(?<!(resp\\w*|marrow|cns|cardi\\w*|\\bst|หายใจ)[ .]*)depress|\\bmdd\\b|panic|anxiety|psych',
    'จิตเภท|วิตกกังวล|ฆ่าตัวตาย|suicid|self-?harm',
    'ทำร้าย|ใช้ความรุนแรง|ความรุนแรงในครอบครัว|ล่วงละเมิด|violence|assault|abuse',
    'แท้ง|abort|terminat|medabon|mifepristone',
    'alcoholi|ติดสุรา|ติดเหล้า|ติดยา|ยาเสพติด|กัญชา|cannabis|marijuana|เม[ทธ]าโดน',
  ].join('|'),
  'i',
);

/** What is shaped like an ICD-10 code among the words. "B 24" is one too; other
 *  letters before a space are mostly doses: "a 50 mg tablet", "q 12 hr". */
const CODE_IN_TEXT = /(?<![a-z0-9])(b 2[0-4]|z 21|[a-z][.-]?\d{2})([.-]?\d{1,2})?(?![a-z0-9])/gi;
/** Looks like one but is not: vitamin B12, coenzyme Q10, insulin U100, x10, a
 *  temperature of T38.5, penicillin V250. */
const NOT_A_CODE = /^(B12|Q10|U\d+|V\d+|X[0-5]\d+|T3[6-9]\d?)$/;

function hasPrivateCode(text: string): boolean {
  const codes = (text.match(CODE_IN_TEXT) ?? []).map((c) => c.replace(/[ .-]/g, '').toUpperCase());
  return codes.some((code) => !NOT_A_CODE.test(code) && !isShareableDiagnosis(code));
}

/** Words with "vir" or "เวียร์" in them that have nothing to do with HIV. */
const OTHER_VIR_WORDS = new RegExp(
  [
    'vir(us|al|a?emi|gin|idans|ul)|environ',
    '\\w*clovir|zovirax|\\w+amivir|favipiravir|molnupiravir|remdesivir|nirmatrelvir',
    'sofosbuvir|\\w+asvir|entecavir|ribavirin|baloxavir',
    'โคลเวียร์|ทามิเวียร์|พิราเวียร์|เดซิเวียร์',
  ].join('|'),
  'gi',
);

/** As above, for allergies. Most HIV medicines end in "-vir" and new brands keep
 *  coming, so any such word counts unless it is known to be something else. */
export const isPrivateAllergyText = (text: string): boolean =>
  isPrivateText(text) ||
  PRIVATE_ALLERGY_TEXT.test(text) ||
  hasPrivateCode(text) ||
  /vir|เวียร์/i.test(text.replace(OTHER_VIR_WORDS, ''));

const undotted = (code: string) => code.trim().toUpperCase().replace('.', '');

export function isShareableDiagnosis(code: string | null | undefined): boolean {
  if (!code || isRestrictedDiagnosisCode(code)) return false;
  const plain = undotted(code);
  return (
    DIABETIC_ORGAN.test(plain) || (SHARED_ICD10.test(plain) && !PRIVATE_ICD10.test(plain))
  );
}

export interface LongTermCondition {
  key: string;
  label: string;
}

/** Conditions that change how a pregnancy is cared for, most relevant first. */
const CONDITIONS: ReadonlyArray<LongTermCondition & { icd10: RegExp }> = [
  { key: 'chronic_ht', label: 'ความดันโลหิตสูงเรื้อรัง', icd10: /^(I1[0-5]|O1[01])/ },
  { key: 'pregnancy_ht', label: 'ความดันสูงขณะตั้งครรภ์', icd10: /^O1[13-6]/ },
  { key: 'diabetes', label: 'เบาหวาน', icd10: /^(E1[0-4]|O24[0-3])/ },
  { key: 'gdm', label: 'เบาหวานขณะตั้งครรภ์', icd10: /^O24[49]?$/ },
  {
    key: 'heart',
    label: 'โรคหัวใจ',
    icd10: /^(I0[5-9]|I2[0-57]|I3[0-9]|I4\d|I5[0-2]|O994|Q2[0-6])/,
  },
  {
    key: 'clot',
    label: 'ลิ่มเลือดหรือการแข็งตัวของเลือดผิดปกติ',
    icd10: /^(I26|I8[0-2]|D6[5-9]|O22[235]|O88)/,
  },
  { key: 'kidney', label: 'โรคไต', icd10: /^(N0\d|N1[13-9])/ },
  { key: 'kidney_infection', label: 'กรวยไตอักเสบ', icd10: /^(N10|N12|O230)/ },
  { key: 'thyroid', label: 'โรคไทรอยด์', icd10: /^E0[0-7]/ },
  { key: 'autoimmune', label: 'โรคภูมิคุ้มกันทำลายตนเอง', icd10: /^(M32|M0[5-9]|M3[0-6])/ },
  { key: 'epilepsy', label: 'โรคลมชัก', icd10: /^G4[01]/ },
  { key: 'asthma', label: 'หอบหืด', icd10: /^J4[56]/ },
  { key: 'hepatitis_b', label: 'ไวรัสตับอักเสบบี', icd10: /^(B16|B180|B181|Z225)/ },
  // Decides which medicines are safe for her and the baby.
  { key: 'g6pd', label: 'ภาวะพร่องเอนไซม์ G6PD', icd10: /^D550/ },
  { key: 'anaemia', label: 'โลหิตจาง', icd10: /^(D5[0-3]|D6[0-4]|O990)/ },
  { key: 'uterine_scar', label: 'มีแผลผ่าตัดที่มดลูก', icd10: /^(O342|O757|O82|O842)/ },
];

/** Each condition once, in the order above. */
export function conditionsOf(codes: readonly string[]): LongTermCondition[] {
  const shared = codes.filter(isShareableDiagnosis).map(undotted);
  return CONDITIONS.filter((c) => shared.some((code) => c.icd10.test(code))).map(
    ({ key, label }) => ({ key, label }),
  );
}
