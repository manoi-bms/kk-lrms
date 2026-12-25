/**
 * Turns one HOSxP lab row into a canonical test and a normalised result.
 *
 * Pure and dependency-light because it runs in the browser (to pre-filter lab
 * orders) as well as on the server. Rules live in src/config/anc-lab-canon.ts.
 *
 * A name alone can lie (11011 maps "Anti HIV" to hematocrit-shaped numbers),
 * so a value that contradicts its test leaves the row unclassified. Unknown
 * forms stay unknown: nothing here guesses a result.
 */
import {
  AMBIGUOUS_RESULT_FORMS,
  ANC_LAB_NAME_RULES,
  ANC_LAB_RH_FORM_WORD_NOTE,
  ANC_LAB_TESTS,
  ANC_THALASSEMIA_FIELDS,
  CONCEALED_RESULT_FORMS,
  MISSING_RESULT_FORMS,
  QUALITATIVE_RESULT_FORMS,
  ROUTINE_LAB_PHRASES,
  ROUTINE_LAB_WORDS,
  ROUTINE_NUMBER_FORMS,
  type AncLabInterpretation,
  type AncLabNameRule,
  type AncLabResultShape,
  type AncLabSource,
  type AncLabTest,
  type QualitativeResultForm,
} from '@/config/anc-lab-canon';

export interface AncLabClassifierInput {
  source: AncLabSource;
  ancLabName: string | null;
  labItemsName: string | null;
  result: string | null;
}

/** One HOSxP lab row as the browser pushes it; raw and unclassified. */
export interface AncLabPayloadRow {
  source: AncLabSource;
  /** HOSxP row identity, stable across pulls. */
  sourceId: string;
  resultDate?: string | null;
  gaWeeks?: number | null;
  ancLabName?: string | null;
  labItemsName?: string | null;
  labItemsCode?: string | null;
  result?: string | null;
  unit?: string | null;
  normalReference?: string | null;
  abnormalFlag?: string | null;
  ancResultNormalRaw?: string | null;
}

export type AncLabClassificationNote =
  'no_rule' | 'excluded_by_rule' | 'value_shape_mismatch' | typeof ANC_LAB_RH_FORM_WORD_NOTE;

export interface AncLabClassification {
  canonicalTest: AncLabTest | null;
  classificationNote: AncLabClassificationNote | null;
  /** Original text, or null when missing or concealed. */
  rawResult: string | null;
  numericValue: number | null;
  normalizedValue: string | null;
  interpretation: AncLabInterpretation | null;
  concealed: boolean;
}

export type AncLabResultReading = Pick<
  AncLabClassification,
  'numericValue' | 'normalizedValue' | 'interpretation'
> & { classificationNote?: AncLabClassificationNote };

const BARE_NUMBER = /^\d+(?:[.,]\d+)?\s*%?$/;
// 1,200 is one thousand two hundred, while a decimal comma (36,5) is one digit.
const THOUSANDS_SEPARATED = /^\d{1,3},\d{3}$/;
const BLOOD_GROUP =
  /^(?:group\s+)?(ab|a|b|o)(?:\s*(?:rh(?:\s*\.?\s*\(d\))?)?\s*(positive|pos|\(\+\)|\+|บวก|negative|neg|\(-\)|-|ลบ))?$/i;

function normaliseName(name: string | null): string {
  if (!name) return '';
  return name
    .trim()
    .toLowerCase()
    .replace(/^\[[^\]]*\]\s*/, '')
    .replace(/^\d+\.\s*/, '')
    .replace(/\s+/g, ' ');
}

function matchesAny(forms: readonly RegExp[], value: string): boolean {
  return forms.some((form) => form.test(value));
}

function matchNameRule(
  input: Pick<AncLabClassifierInput, 'source' | 'ancLabName' | 'labItemsName'>,
): Pick<AncLabNameRule, 'test'> | null {
  // person_anc rows are named by the app, so the label is an exact key.
  if (input.source === 'person_anc') {
    return ANC_THALASSEMIA_FIELDS.find((field) => field.label === input.ancLabName) ?? null;
  }
  const name = normaliseName(input.labItemsName) || normaliseName(input.ancLabName);
  if (!name) return null;
  const ancLabName = normaliseName(input.ancLabName);
  return (
    ANC_LAB_NAME_RULES.find(
      (rule) =>
        rule.pattern.test(name) &&
        (!rule.sources || rule.sources.includes(input.source)) &&
        (!rule.requireAncLabName || rule.requireAncLabName.test(ancLabName)),
    ) ?? null
  );
}

function parseNumber(value: string): number | null {
  if (!BARE_NUMBER.test(value) || THOUSANDS_SEPARATED.test(value)) return null;
  const n = Number(value.replace('%', '').replace(',', '.').trim());
  return Number.isFinite(n) ? n : null;
}

function readForms(value: string, forms: readonly QualitativeResultForm[]): AncLabResultReading {
  const form = forms.find((f) => f.pattern.test(value));
  return {
    numericValue: null,
    normalizedValue: form?.display ?? null,
    interpretation: form?.interpretation ?? 'unknown',
    ...(form?.note ? { classificationNote: form.note } : {}),
  };
}

/** null = the value contradicts the shape its test requires. */
function readValue(shape: AncLabResultShape, value: string): AncLabResultReading | null {
  const none = { numericValue: null, normalizedValue: null };
  if (matchesAny(AMBIGUOUS_RESULT_FORMS, value)) return { ...none, interpretation: 'unknown' };
  switch (shape.kind) {
    case 'numeric': {
      const n = parseNumber(value);
      if (n == null || n < shape.min || n > shape.max) return null;
      return { numericValue: n, normalizedValue: null, interpretation: null };
    }
    case 'qualitative':
      if (BARE_NUMBER.test(value)) return null;
      return readForms(value, shape.forms ?? QUALITATIVE_RESULT_FORMS);
    case 'coded':
      return readForms(value, shape.forms);
    case 'blood_group': {
      const match = BLOOD_GROUP.exec(value);
      if (!match) return null;
      const abo = match[1].toUpperCase();
      const rawRh = match[2]?.toLowerCase();
      let sign = '';
      if (rawRh) {
        sign =
          rawRh === '+' ||
          rawRh === '(+)' ||
          rawRh === 'pos' ||
          rawRh === 'positive' ||
          rawRh === 'บวก'
            ? '+'
            : '-';
      }
      return {
        numericValue: null,
        normalizedValue: `${abo}${sign}`,
        interpretation: null,
      };
    }
    case 'text':
      return { ...none, interpretation: 'unknown' };
  }
}

export function classifyAncLab(input: AncLabClassifierInput): AncLabClassification {
  const value = (input.result ?? '').trim();
  const concealed = matchesAny(CONCEALED_RESULT_FORMS, value);
  const missing = matchesAny(MISSING_RESULT_FORMS, value);
  const rule = matchNameRule(input);
  const test = rule?.test ?? null;

  const base = {
    numericValue: null,
    normalizedValue: null,
    concealed,
    rawResult: concealed || missing ? null : value,
  };
  const noteWhenUnmatched: AncLabClassificationNote = rule ? 'excluded_by_rule' : 'no_rule';

  if (concealed || missing) {
    return {
      ...base,
      canonicalTest: test,
      classificationNote: test ? null : noteWhenUnmatched,
      interpretation: concealed ? 'concealed' : 'missing',
    };
  }
  if (!test) {
    return {
      ...base,
      canonicalTest: null,
      classificationNote: noteWhenUnmatched,
      interpretation: 'unknown',
    };
  }
  const definition = ANC_LAB_TESTS[test];
  const reading = readValue(definition.sourceShapes?.[input.source] ?? definition.shape, value);
  if (!reading) {
    return {
      ...base,
      canonicalTest: null,
      classificationNote: 'value_shape_mismatch',
      interpretation: 'unknown',
    };
  }
  return {
    ...base,
    ...reading,
    canonicalTest: test,
    classificationNote: reading.classificationNote ?? null,
  };
}

/** The test a row's name points to, whatever its value turned out to be. */
export function testNamedBy(
  input: Pick<AncLabClassifierInput, 'source' | 'ancLabName' | 'labItemsName'>,
): AncLabTest | null {
  return matchNameRule(input)?.test ?? null;
}

/** The words of a name, with its known phrases as one word each. */
function wordsOf(name: string): string[] {
  const text = ROUTINE_LAB_PHRASES.reduce((t, [re, word]) => t.replace(re, ` ${word} `), name);
  return text.toLowerCase().match(/[\p{L}\p{M}\d]+/gu) ?? [];
}

const namesRoutineTest = (word: string): boolean =>
  ROUTINE_LAB_WORDS.analytes.has(word.replace(/(?<=\p{L}|\p{M})[1-6]$/u, ''));

const isRoutineWord = (word: string): boolean =>
  namesRoutineTest(word) ||
  ROUTINE_LAB_WORDS.others.has(word) ||
  /^ครั้งที่[1-6]$/.test(word) ||
  ROUTINE_NUMBER_FORMS.some((form) => form.test(word));

/** The name says which routine test it is, and nothing else. */
function isRoutineName(name: string): boolean {
  const words = wordsOf(name);
  return words.some(namesRoutineTest) && words.every(isRoutineWord);
}

/**
 * Whether only the hospitals caring for her may read this row. Fails closed, on
 * recognised rows too: the rules read the start of a name, so "DCIP (สามี)" is
 * DCIP to them. Each name must be routine by itself, so a clear one cannot
 * vouch for a vague one. Uses the names as written, before any cleaning.
 */
export function isRestrictedLab(row: {
  canonicalTest: AncLabTest | null;
  ancLabName: string | null;
  labItemsName: string | null;
}): boolean {
  if (row.canonicalTest && ANC_LAB_TESTS[row.canonicalTest].sensitive) return true;
  const names = [row.ancLabName, row.labItemsName].filter((name) => name?.trim()) as string[];
  return names.length === 0 || !names.every(isRoutineName);
}

/** Whether a lab_order item is one the app wants; its value is judged later. */
export function isClassifiableLabOrderName(labItemsName: string): boolean {
  return matchNameRule({ source: 'lab_order', ancLabName: null, labItemsName })?.test != null;
}

/** Re-derives what a sensitive test keeps out of its plaintext columns. */
export function interpretStoredResult(test: AncLabTest, rawResult: string): AncLabResultReading {
  return (
    readValue(ANC_LAB_TESTS[test].shape, rawResult.trim()) ?? {
      numericValue: null,
      normalizedValue: null,
      interpretation: 'unknown',
    }
  );
}
