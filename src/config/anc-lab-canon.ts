/**
 * ANC laboratory canon: what each test is and how HOSxP names and writes it.
 *
 * Hospitals edit `anc_lab` themselves, so ids and codes differ per site and
 * `anc_lab_code` is unreliable (HB means Hepatitis B at some). Only names and
 * value shape are used. To support a newly seen spelling or result form, add
 * a row here; the logic in src/services/anc-lab-classifier.ts stays unchanged.
 */
import {
  HB_G_DL_PLAUSIBLE_MAX,
  HCT_PCT_PLAUSIBLE_MAX,
  HCT_PCT_PLAUSIBLE_MIN,
} from './lab-plausibility';

export type AncLabTest =
  | 'HCT'
  | 'HB'
  | 'HBSAG'
  | 'VDRL_RPR'
  | 'TREPONEMAL'
  | 'SYPHILIS_UNSPECIFIED'
  | 'HIV'
  | 'DCIP'
  | 'OF'
  | 'HB_TYPING'
  | 'MCV'
  | 'MCH'
  | 'BLOOD_GROUP'
  | 'RH'
  | 'GST'
  | 'OGTT_FASTING'
  | 'OGTT_1H'
  | 'OGTT_2H'
  | 'OGTT_3H'
  | 'OGTT_UNSPECIFIED'
  | 'DOWN_NIPT'
  | 'DOWN_SERUM'
  | 'DOWN_SCREEN'
  | 'TRISOMY_18'
  | 'TRISOMY_13'
  | 'KARYOTYPE'
  | 'CD4'
  | 'URINE_ALBUMIN'
  | 'URINE_SUGAR'
  | 'ALPHA1'
  | 'THAL_RESULT'
  | 'PARTNER_OF'
  | 'PARTNER_DCIP'
  | 'PARTNER_HB_TYPING'
  | 'PARTNER_ALPHA1'
  | 'PARTNER_THAL_RESULT';

export type AncLabSource = 'anc_lab' | 'lab_order' | 'person_anc';

export type AncLabInterpretation =
  'negative' | 'positive' | 'abnormal' | 'unknown' | 'missing' | 'concealed';

export interface QualitativeResultForm {
  pattern: RegExp;
  interpretation: Extract<AncLabInterpretation, 'negative' | 'positive' | 'abnormal' | 'unknown'>;
  /** Shown instead of the raw text, which would mean nothing to a reader. */
  display?: string;
  /** Recorded on the row so a later step can recognise this exact form. */
  note?: typeof ANC_LAB_RH_FORM_WORD_NOTE;
}

/** A bare "negative" in the ANC form's Rh field, which is not a reliable sign. */
export const ANC_LAB_RH_FORM_WORD_NOTE = 'rh_word_on_form';

export type AncLabResultShape =
  | { kind: 'numeric'; min: number; max: number }
  /** `forms` replaces the shared table for a test that reads results its own way. */
  | { kind: 'qualitative'; forms?: readonly QualitativeResultForm[] }
  /** HOSxP lookup codes, which may be digits; anything unlisted stays unknown. */
  | { kind: 'coded'; forms: readonly QualitativeResultForm[] }
  | { kind: 'blood_group' }
  | { kind: 'text' };

export interface AncLabTestDefinition {
  shape: AncLabResultShape;
  /** Overrides `shape` for rows from a source that writes this test differently. */
  sourceShapes?: Partial<Record<AncLabSource, AncLabResultShape>>;
  /**
   * Outcome never stored in a plaintext column; see cached_anc_lab_results.
   * Cannot combine with sourceShapes: a stored result is re-read by test alone.
   */
  sensitive?: boolean;
}

const QUALITATIVE: AncLabResultShape = { kind: 'qualitative' };

const RH_POSITIVE: QualitativeResultForm = {
  pattern: /^(?:(?:rh(?:\s*\.?\s*\(d\))?|d)\s*)?(?:pos|positive|post|\+|\(\+\)|บวก)$/i,
  interpretation: 'positive',
};

/**
 * Rh takes explicit signs only. For an infection screen ปกติ or N means
 * negative, the good result; for Rh that reading would report a normal woman
 * as Rh-negative. A bare dash is not a sign either: it often means not done.
 */
const RH_RESULT_FORMS: readonly QualitativeResultForm[] = [
  {
    pattern:
      /^(?:(?:rh(?:\s*\.?\s*\(d\))?|d)\s*(?:neg|negative|-|\(-\)|ลบ)|neg|negative|\(-\)|ลบ)$/i,
    interpretation: 'negative',
  },
  RH_POSITIVE,
];

/**
 * The ANC form needs the factor named before it counts as Rh-negative. At 11011
 * it says NEGATIVE or neg on about 99% of rows while that hospital's own lab
 * reports Rh neg on 0.4%, so there the bare word means nothing was abnormal.
 */
const RH_ANC_FORM_RESULT_FORMS: readonly QualitativeResultForm[] = [
  {
    pattern: /^(?:rh(?:\s*\.?\s*\(d\))?|d)\s*(?:neg|negative|-|\(-\)|ลบ)$/i,
    interpretation: 'negative',
  },
  { pattern: /^(neg|negative)$/i, interpretation: 'unknown', note: ANC_LAB_RH_FORM_WORD_NOTE },
  RH_POSITIVE,
];

const RH_SHAPE_BY_SOURCE = {
  anc_lab: { kind: 'qualitative', forms: RH_ANC_FORM_RESULT_FORMS },
} as const satisfies AncLabTestDefinition['sourceShapes'];

const THAL_NORMAL = { interpretation: 'negative', display: 'ปกติ' } as const;
const THAL_ABNORMAL = { interpretation: 'abnormal', display: 'ผิดปกติ' } as const;

/** person_anc flags, from lookup_normal: Y is ปกติ, N is ผิดปกติ. Not yes and no. */
const THAL_FLAG: AncLabResultShape = {
  kind: 'coded',
  forms: [
    { pattern: /^Y$/, ...THAL_NORMAL },
    { pattern: /^N$/, ...THAL_ABNORMAL },
  ],
};

/** thalassaemia_result ids. HOSxP treats 3 (not tested) and 4 (awaiting) as no result. */
const THAL_RESULT_ID: AncLabResultShape = {
  kind: 'coded',
  forms: [
    { pattern: /^1$/, ...THAL_NORMAL },
    { pattern: /^2$/, ...THAL_ABNORMAL },
  ],
};

/**
 * Fetal chromosome screening. Only whole phrases are read: a bare number or a
 * ratio such as 1:250 needs that laboratory's own cut-off, so it stays unknown.
 */
const FETAL_CHROMOSOME: AncLabResultShape = {
  kind: 'qualitative',
  forms: [
    // Both answers in one text, often the laboratory's reference note.
    {
      pattern:
        /^(?=[\s\S]*(?:low[\s-]*risk|เสี่ยงต่ำ))(?=[\s\S]*(?:high[\s-]*risk|เสี่ยงสูง))|detected[\s\S]*detected/i,
      interpretation: 'unknown',
    },
    {
      pattern:
        /^(?:(?:screen(?:ing)?\s*)?neg(?:ative)?|(?:no|not)\b.*detected|normal|ปกติ|ไม่พบ(?:ความผิดปกติ)?|(?:low[\s-]*risk|(?:ความ)?เสี่ยงต่ำ)\b.*|(?:ความ)?เสี่ยงต่ำ.*)$/i,
      interpretation: 'negative',
    },
    {
      pattern:
        /^(?:(?:screen(?:ing)?\s*)?pos(?:itive)?|detected|(?:high[\s-]*risk)\b.*|(?:ความ)?เสี่ยงสูง.*)$/i,
      interpretation: 'positive',
    },
    { pattern: /^(?:abnormal|ผิดปกติ|พบความผิดปกติ)$/i, interpretation: 'abnormal' },
  ],
};

// Data-quality bounds for plasma glucose, mg/dL; not diagnostic thresholds.
const GLUCOSE: AncLabResultShape = { kind: 'numeric', min: 10, max: 900 };

/** The woman's own tests that count towards thalassemia screening. */
export const THALASSEMIA_SCREEN_TESTS = [
  'OF',
  'DCIP',
  'HB_TYPING',
] as const satisfies readonly AncLabTest[];
export type ThalassemiaScreenTest = (typeof THALASSEMIA_SCREEN_TESTS)[number];

/** Her own tests that count towards screening for diabetes in pregnancy. */
export const GLUCOSE_SCREEN_TESTS = [
  'GST',
  'OGTT_FASTING',
  'OGTT_1H',
  'OGTT_2H',
  'OGTT_3H',
  'OGTT_UNSPECIFIED',
] as const satisfies readonly AncLabTest[];
export type GlucoseScreenTest = (typeof GLUCOSE_SCREEN_TESTS)[number];

/** Tests that answer whether the baby was screened for Down syndrome, most
 *  exact first. Trisomy 18 and 13 alone do not answer it. */
export const DOWN_SCREEN_TESTS = [
  'KARYOTYPE',
  'DOWN_NIPT',
  'DOWN_SERUM',
  'DOWN_SCREEN',
] as const satisfies readonly AncLabTest[];
export type DownScreenTest = (typeof DOWN_SCREEN_TESTS)[number];

export const FETAL_CHROMOSOME_TESTS = [
  ...DOWN_SCREEN_TESTS,
  'TRISOMY_18',
  'TRISOMY_13',
] as const satisfies readonly AncLabTest[];

export const ANC_LAB_TESTS: Record<AncLabTest, AncLabTestDefinition> = {
  HCT: {
    shape: { kind: 'numeric', min: HCT_PCT_PLAUSIBLE_MIN, max: HCT_PCT_PLAUSIBLE_MAX },
  },
  HB: { shape: { kind: 'numeric', min: 0.1, max: HB_G_DL_PLAUSIBLE_MAX } },
  HBSAG: { shape: QUALITATIVE },
  VDRL_RPR: { shape: QUALITATIVE, sensitive: true },
  TREPONEMAL: { shape: QUALITATIVE, sensitive: true },
  SYPHILIS_UNSPECIFIED: { shape: QUALITATIVE, sensitive: true },
  HIV: { shape: QUALITATIVE, sensitive: true },
  DCIP: { shape: QUALITATIVE, sourceShapes: { person_anc: THAL_FLAG } },
  OF: { shape: QUALITATIVE, sourceShapes: { person_anc: THAL_FLAG } },
  HB_TYPING: { shape: { kind: 'text' }, sourceShapes: { person_anc: THAL_FLAG } },
  // Genetic results, and the partner is a third party who is not the patient.
  ALPHA1: { shape: THAL_FLAG, sensitive: true },
  THAL_RESULT: { shape: THAL_RESULT_ID, sensitive: true },
  PARTNER_OF: { shape: THAL_FLAG, sensitive: true },
  PARTNER_DCIP: { shape: THAL_FLAG, sensitive: true },
  PARTNER_HB_TYPING: { shape: THAL_FLAG, sensitive: true },
  PARTNER_ALPHA1: { shape: THAL_FLAG, sensitive: true },
  PARTNER_THAL_RESULT: { shape: THAL_RESULT_ID, sensitive: true },
  MCV: { shape: { kind: 'numeric', min: 40, max: 140 } },
  MCH: { shape: { kind: 'numeric', min: 10, max: 50 } },
  BLOOD_GROUP: { shape: { kind: 'blood_group' } },
  RH: {
    shape: { kind: 'qualitative', forms: RH_RESULT_FORMS },
    sourceShapes: RH_SHAPE_BY_SOURCE,
  },
  GST: { shape: GLUCOSE },
  OGTT_FASTING: { shape: GLUCOSE },
  OGTT_1H: { shape: GLUCOSE },
  OGTT_2H: { shape: GLUCOSE },
  OGTT_3H: { shape: GLUCOSE },
  OGTT_UNSPECIFIED: { shape: GLUCOSE },
  DOWN_NIPT: { shape: FETAL_CHROMOSOME, sensitive: true },
  DOWN_SERUM: { shape: FETAL_CHROMOSOME, sensitive: true },
  DOWN_SCREEN: { shape: FETAL_CHROMOSOME, sensitive: true },
  TRISOMY_18: { shape: FETAL_CHROMOSOME, sensitive: true },
  TRISOMY_13: { shape: FETAL_CHROMOSOME, sensitive: true },
  KARYOTYPE: { shape: FETAL_CHROMOSOME, sensitive: true },
  CD4: { shape: { kind: 'numeric', min: 0, max: 5000 }, sensitive: true },
  URINE_ALBUMIN: { shape: QUALITATIVE },
  URINE_SUGAR: { shape: QUALITATIVE },
};

export interface AncLabNameRule {
  /** Matched against the normalised name (lower case, no [ปิด]/numbering prefix). */
  pattern: RegExp;
  /** null = a known look-alike that must stay unclassified. */
  test: AncLabTest | null;
  /** Only rows from these sources may match. */
  sources?: readonly AncLabSource[];
  /** The normalised ANC catalogue name must also match. */
  requireAncLabName?: RegExp;
}

/** A finger-stick or plasma sugar whose own name does not say which test it is. */
const PLAIN_SUGAR = /^(dtx|bs|fbs|blood sugar|glucose)\s*\d*$/;

/** First match wins, so look-alikes come before the tests they resemble. */
export const ANC_LAB_NAME_RULES: readonly AncLabNameRule[] = [
  // Look-alikes.
  { pattern: /^hct\s*\(grade\)/, test: null }, // 11001: a grade, not a percent
  { pattern: /^hb\s*a1c|^hba1c/, test: null },
  { pattern: /^hbe\b|^hbeag/, test: null },
  { pattern: /^cbc\s*\(automation\)|^cbc$/, test: null }, // panel header, no value
  { pattern: /hiv.*(viral|\bvl\b|rna)/, test: null },

  { pattern: /\bhb\s*typing\b|^hemoglobin\s*typing/, test: 'HB_TYPING' },
  { pattern: /^hbs\s*ag\b|^hbsag\b/, test: 'HBSAG' },
  {
    pattern: /^(cbc\s*:\s*)?(hb|hgb|hemoglobin|haemoglobin)(\s*\(hgb\))?$/,
    test: 'HB',
    // No ANC catalogue has hemoglobin, and "HB" there can mean Hepatitis B.
    sources: ['lab_order'],
  },
  {
    pattern: /^(cbc\s*:\s*)?(hct|hematocrit|haematocrit)(\s*\(hct\))?(\s*anc)?(\s*\d+)?$/,
    test: 'HCT',
  },
  { pattern: /\bvdrl\b|\brpr\b/, test: 'VDRL_RPR' },
  { pattern: /treponema|\btpha\b/, test: 'TREPONEMAL' },
  { pattern: /^syphilis/, test: 'SYPHILIS_UNSPECIFIED' },
  { pattern: /hiv/, test: 'HIV' },
  { pattern: /^dcip\b/, test: 'DCIP' },
  { pattern: /^of(\s+test)?$/, test: 'OF' },
  { pattern: /^(cbc\s*:\s*)?mcv$/, test: 'MCV' },
  { pattern: /^(cbc\s*:\s*)?mch$/, test: 'MCH' },
  { pattern: /^blood\s*group|^abo\b/, test: 'BLOOD_GROUP' },
  { pattern: /^rh\b/, test: 'RH' },
  { pattern: /\b(gst|gct)\b|glucose challenge/, test: 'GST' },
  { pattern: /ogtt.*(ก่อน|fasting|\bfbs\b)|^fbs.*ก่อน/, test: 'OGTT_FASTING' },
  { pattern: /ogtt.*(\b1\s*(hr|hour|ชม)|blood sugar 1$)/, test: 'OGTT_1H' },
  { pattern: /ogtt.*(\b2\s*(hr|hour|ชม)|blood sugar 2$)/, test: 'OGTT_2H' },
  { pattern: /ogtt.*(\b3\s*(hr|hour|ชม)|blood sugar 3$)/, test: 'OGTT_3H' },
  { pattern: /\bogtt\b/, test: 'OGTT_UNSPECIFIED' },
  // Any sugar taken under one of these ANC entries is that test. The number in
  // DTX 1 counts samples, so only the ANC entry can give the hour.
  { pattern: PLAIN_SUGAR, test: 'GST', requireAncLabName: /\b(gst|gct)\b/ },
  { pattern: PLAIN_SUGAR, test: 'OGTT_FASTING', requireAncLabName: /ogtt.*(fbs|fasting|ก่อน)/ },
  { pattern: PLAIN_SUGAR, test: 'OGTT_1H', requireAncLabName: /ogtt.*\b1\s*(hr|hour|ชม)/ },
  { pattern: PLAIN_SUGAR, test: 'OGTT_2H', requireAncLabName: /ogtt.*\b2\s*(hr|hour|ชม)/ },
  { pattern: PLAIN_SUGAR, test: 'OGTT_3H', requireAncLabName: /ogtt.*\b3\s*(hr|hour|ชม)/ },
  { pattern: PLAIN_SUGAR, test: 'OGTT_UNSPECIFIED', requireAncLabName: /ogtt/ },
  // Seen so far: "Trisomy 21". The other names are the terms in use.
  { pattern: /\bnip[ts]?\b|cf\s*-?\s*dna|non.?invasive prenatal/, test: 'DOWN_NIPT' },
  {
    pattern: /\bquad(ruple)?\b|triple (test|marker)|first trimester screen/,
    test: 'DOWN_SERUM',
  },
  { pattern: /\bdown\b|ดาวน์|trisomy\s*21|\bt21\b/, test: 'DOWN_SCREEN' },
  { pattern: /trisomy\s*18|\bt18\b/, test: 'TRISOMY_18' },
  { pattern: /trisomy\s*13|\bt13\b/, test: 'TRISOMY_13' },
  { pattern: /chromosome|karyotyp|โครโมโซม/, test: 'KARYOTYPE' },
  { pattern: /^cd4\b/, test: 'CD4' },
  { pattern: /^urine\s*albumin/, test: 'URINE_ALBUMIN' },
  { pattern: /^urine\s*sugar/, test: 'URINE_SUGAR' },
];

/**
 * person_anc thalassemia columns: char(1) flags and lookup ids, so "N" here is
 * abnormal, the opposite of N on an infection screen. The coding comes from
 * HOSxP and was confirmed in lookup_normal and thalassaemia_result at 3 sites.
 * These rows have no date, so they never set a journey column.
 * Labels are stored on each row and are how a row finds its test.
 */
export const ANC_THALASSEMIA_FIELDS: readonly {
  column: string;
  label: string;
  test: AncLabTest;
}[] = [
  { column: 'thalasseima_wife_of_result', label: 'Thalassemia: OF (ภรรยา)', test: 'OF' },
  { column: 'thalasseima_wife_dcip_result', label: 'Thalassemia: DCIP (ภรรยา)', test: 'DCIP' },
  {
    column: 'thalasseima_wife_hbtyping_result',
    label: 'Thalassemia: Hb typing (ภรรยา)',
    test: 'HB_TYPING',
  },
  {
    column: 'thalasseima_wife_alpha1_result',
    label: 'Thalassemia: Alpha-1 (ภรรยา)',
    test: 'ALPHA1',
  },
  { column: 'thalasseima_husband_of_result', label: 'Thalassemia: OF (สามี)', test: 'PARTNER_OF' },
  {
    column: 'thalasseima_husband_dcip_result',
    label: 'Thalassemia: DCIP (สามี)',
    test: 'PARTNER_DCIP',
  },
  {
    column: 'thalasseima_husband_hbtyping_result',
    label: 'Thalassemia: Hb typing (สามี)',
    test: 'PARTNER_HB_TYPING',
  },
  {
    column: 'thalasseima_husband_alpha1_result',
    label: 'Thalassemia: Alpha-1 (สามี)',
    test: 'PARTNER_ALPHA1',
  },
  {
    column: 'thalassaemia_result_id',
    label: 'Thalassemia: รหัสผลตรวจ (ภรรยา)',
    test: 'THAL_RESULT',
  },
  {
    column: 'husban_thalassaemia_result_id',
    label: 'Thalassemia: รหัสผลตรวจ (สามี)',
    test: 'PARTNER_THAL_RESULT',
  },
];

/**
 * AWAITING OBSTETRIC SIGN-OFF. Interim conservative rule: for these infections
 * a positive earlier in the pregnancy is not overridden by a later negative,
 * because a repeat negative may be a false negative and the rule for resolving
 * discordant results has not been agreed. Used for display only; it must not
 * reach risk levels, alerts or LINE notifications.
 */
export const ANC_LAB_STICKY_POSITIVE_TESTS: readonly AncLabTest[] = [
  'HBSAG',
  'HIV',
  'VDRL_RPR',
  'TREPONEMAL',
  'SYPHILIS_UNSPECIFIED',
];

/** Words that name HIV or syphilis, in either language; not hives, shivering or archive. */
export const HIV_SYPHILIS_WORDS =
  String.raw`hiv(?!e([sd]|r\w*)?\b)|\bh\W{0,2}i\W{0,2}v\b|เอชไอวี|\baids\b|เอดส์|\bcd4\b|syphilis|ซิฟิลิส|treponem`;

/**
 * Words that name, or give away, a result only the hospitals caring for her may
 * read. Tested on risk rules and on free text beside a routine result; test
 * names use ROUTINE_LAB_WORDS, which does not depend on listing every synonym.
 */
export const RESTRICTED_RESULT_TEXT_RE = new RegExp(
  HIV_SYPHILIS_WORDS +
    String.raw`|\b(vdrl|rpr|tpha|tppa|tp|nip[ts]?|t(13|18|21))\b|cf\s*-?\s*dna|\bquad|trisomy|\bdown\b|ดาวน์`,
  'i',
);

/**
 * Also restricted in text beside a lab result: the partner, a third party who
 * is not the patient, and chromosomes. On a risk rule that last word means an
 * earlier baby, which is history that everyone should see.
 */
export const RESTRICTED_BESIDE_LAB_RE =
  /สามี|คู่สมรส|พ่อ|บิดา|แฟน|\bhusb|partner|spouse|chromosom|karyotyp|โครโมโซม/i;

/**
 * Every word a routine test's name is made of, as hospitals write them. A name
 * holding any other word is not shown to hospitals without full access: it may
 * be an HIV test under an odd name, or the partner's result. `analytes` name a
 * test by themselves; `others`, the specimen among them, say nothing alone
 * ("Blood test"). Numbers count only as ROUTINE_NUMBER_FORMS: B24 is HIV.
 */
export const ROUTINE_LAB_WORDS: { analytes: ReadonlySet<string>; others: ReadonlySet<string> } = {
  analytes: new Set(
    `hct hematocrit haematocrit hb hgb hemoglobin haemoglobin hba1c a1c cbc rbc mcv mch mchc
     platelet platelets plt dcip abo rh bloodgroup hbs hbsag ตรวจhbsag hbe hepatitis hep
     dtx bs fbs sugar glucose gst gct ogtt pg น้ำตาล albumin alblumin`.split(/\s+/),
  ),
  others: new Set(
    `ตรวจ ครั้งที่ ผล ตึก ปิด ภรรยา หญิงมีครรภ์ ก่อนกินน้ำตาล หลังกินน้ำตาล ก่อนทานน้ำตาล กรัม ชม
     a ag and anc anti automation b blood c cell centifuge centrifuge clia coi count d eclia elisa
     fasting g grade group grouping hr hrs indices medthod meia method of protein rapid serum slide
     strip test thalassemia tube typing urine`.split(/\s+/),
  ),
};

/** Whole names, or parts of one, that are routine only as written. */
export const ROUTINE_LAB_PHRASES: ReadonlyArray<readonly [pattern: RegExp, word: string]> = [
  [/\bblood\s+group(?:ing)?\b/gi, 'bloodgroup'],
  // Osmotic fragility, never the English word: "Thalassemia: OF (ภรรยา)", "OF Test".
  [/^[^\p{L}]*(?:(?:thalassemia|ตรวจ|ปิด)[^\p{L}]*)?of\b(?!\s+(?!test\b)[a-z])/iu, 'dcip'],
];

/** Numbers in a routine name: which item or sample, how many hours, how much sugar. */
export const ROUTINE_NUMBER_FORMS: readonly RegExp[] = [
  /^0?[1-6]$/,
  /^(?:50|75|100)(?:g|กรัม)?$/,
  /^[1-3](?:h|hr|hrs|ชม)$/,
];

/** Exact (trimmed) text meaning no result was recorded. */
export const MISSING_RESULT_FORMS: readonly RegExp[] = [/^$/, /^null$/i];

/** HOSxP's concealed marker: store no value and never infer one. */
export const CONCEALED_RESULT_FORMS: readonly RegExp[] = [/^ปกปิด$/];

/** Could be negative or a placeholder, so it is never read as either. */
export const AMBIGUOUS_RESULT_FORMS: readonly RegExp[] = [/^-$/];

/** Anything not listed here stays 'unknown'. */
export const QUALITATIVE_RESULT_FORMS: readonly QualitativeResultForm[] = [
  // Negative forms first, so Non-reactive and ไม่พบ can never read as positive.
  { pattern: /^(neg|negative|nr|n|ne|ปกติ|ไม่พบ)$/i, interpretation: 'negative' },
  { pattern: /^neg\b/i, interpretation: 'negative' },
  { pattern: /^negative(?:\s*[:(]|\s+[^?])/i, interpretation: 'negative' },
  { pattern: /^non[- ]?react/i, interpretation: 'negative' },
  // Weak: neither a clear positive nor a negative, but clinically actionable.
  {
    pattern: /^(?:w\+|wr|weak(?:ly)?\s+reactive(?:\s*[:(]|\s+[^?]|$))$/i,
    interpretation: 'abnormal',
  },
  { pattern: /^weak(?:ly)?\s+reactive(?:\s*[:(]|\s+[^?])/i, interpretation: 'abnormal' },
  { pattern: /^(pos|positive|possitive|reactive|r|พบ)$/i, interpretation: 'positive' },
  { pattern: /^pos\b/i, interpretation: 'positive' }, // Pos 1:8
  { pattern: /^(?:positive|possitive|reactive)(?:\s*[:(]|\s+[^?])/i, interpretation: 'positive' }, // Reactive 1:8, Positive (S/CO ...)
  { pattern: /^(?:[1-4]?\+{1,4}|\+[1-4])$/, interpretation: 'positive' }, // +, ++, 2+, 3+, +2, +3
  { pattern: /^ผิดปกติ$/, interpretation: 'abnormal' },
];

/**
 * Hospital-side pre-filter for lab_order, which holds every lab a woman ever
 * had. LOWER(lab_items_name) LIKE terms; deliberately loose because the
 * classifier makes the final call. Interpolated into SQL, so constants only.
 */
export const ANC_LAB_ORDER_SQL_LIKE_TERMS: readonly string[] = [
  'hb%',
  '%hb typing%',
  'hgb%',
  'hemoglobin%',
  'haemoglobin%',
  'cbc:hb%',
  'cbc:hgb%',
  'cbc:hct%',
  'cbc:mcv%',
  'cbc:mch%',
  'hct%',
  'hematocrit%',
  'haematocrit%',
  'mcv%',
  'mch%',
  'vdrl%',
  '%rpr%',
  '%treponema%',
  '%syphilis%',
  '%hiv%',
  'dcip%',
  'of%',
  '%of test%',
  'blood group%',
  'abo%',
  'rh%',
  '%gst%',
  '%gct%',
  '%glucose challenge%',
  '%ogtt%',
  'fbs%',
  'dtx%',
  'cd4%',
  'urine albumin%',
  'urine sugar%',
  '%nip%',
  '%cf%dna%',
  '%invasive prenatal%',
  '%quad%',
  '%triple%',
  '%trimester%',
  '%down%',
  '%ดาวน์%',
  '%trisomy%',
  '%chromosome%',
  '%karyotyp%',
  '%โครโมโซม%',
];
