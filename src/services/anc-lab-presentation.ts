/**
 * What the journey lab panel may say about a result. Pure, so it runs in the
 * browser and every display rule stays in one place.
 *
 * A result is only abnormal when HOSxP or the normaliser says so; no numeric
 * threshold is applied here. Anything that cannot be read stays visibly
 * unreadable, so it cannot pass for no result or for a normal one.
 */
import {
  ANC_LAB_ABNORMAL_FLAG_VALUE,
  ANC_LAB_EARLIER_POSITIVE_STATE,
  ANC_LAB_CORE_ITEMS,
  ANC_LAB_NEGATIVE_IS_NOTABLE,
  ANC_LAB_PANEL_GROUPS,
  ANC_LAB_RH_FORM_NOTE,
  ANC_LAB_SEROLOGY_WITHHELD_LABEL,
  ANC_LAB_TEST_LABEL,
  ANC_LAB_TREND_TESTS,
  labCodeWord,
} from '@/config/anc-lab-display';
import {
  ANC_LAB_RH_FORM_WORD_NOTE,
  ANC_LAB_STICKY_POSITIVE_TESTS,
  ANC_LAB_TESTS,
  type AncLabTest,
} from '@/config/anc-lab-canon';
import { DOWN_STATUS_TH, type DownStatus } from '@/config/down-screening';
import { OGTT_SAMPLES } from '@/config/glucose-screening';
import { interpretStoredResult, testNamedBy } from '@/services/anc-lab-classifier';
import type { JourneyLabResult } from '@/services/anc-lab-results';
import type { JourneyDetailResponse } from '@/types/api';

export type LabTone = 'abnormal' | 'normal' | 'neutral' | 'concealed' | 'unreadable' | 'none';

export interface LabPresentation {
  tone: LabTone;
  value: string | null;
  stateLabel: string | null;
  contextUnreadable: boolean;
  /** HOSxP flagged it abnormal; for unclassified rows this is words, not colour. */
  hosxpFlagged: boolean;
  /** A caution to print with the result, or null. */
  note: string | null;
}

export interface LabTestSummary {
  test: AncLabTest;
  labelTh: string;
  latest: JourneyLabResult;
  older: JourneyLabResult[];
  /** Most recent positive before a non-positive latest. Awaiting obstetric sign-off. */
  earlierPositive: JourneyLabResult | null;
}

export interface LabTrend {
  test: AncLabTest;
  labelTh: string;
  unit: string | null;
  points: { date: string; value: number }[];
}

export interface JourneyLabPanelModel {
  groups: { id: string; titleTh: string; tests: LabTestSummary[] }[];
  trends: LabTrend[];
  other: JourneyLabResult[];
  missing: { id: string; labelTh: string }[];
  sources: { hospitalName: string; lastSyncedAt: string }[];
}

const UNREADABLE_LABEL = 'อ่านข้อมูลไม่ได้';
const ABNORMAL_LABEL = 'ผิดปกติ';

/**
 * Status for a journey tile holding a code. Only the exact normal code may be
 * green: these columns can hold PENDING or free text from person_anc.
 */
export function codedTileStatus(
  value: string | null | undefined,
  normalCode: string,
  abnormalCode: string,
): 'missing' | 'normal' | 'abnormal' | 'neutral' {
  if (!value) return 'missing';
  if (value === abnormalCode) return 'abnormal';
  return value === normalCode ? 'normal' : 'neutral';
}

/**
 * For columns that hold person_anc free text rather than a code (hiv_result,
 * vdrl_result). Uses the same reading as the lab results, so exact codes work
 * too. Anything it cannot read stays neutral: a VDRL titer such as 1:8 needs a
 * clinician, and no threshold is applied here.
 */
export function serologyTextTileStatus(
  value: string | null | undefined,
  test: AncLabTest,
): 'missing' | 'normal' | 'abnormal' | 'neutral' {
  if (!value) return 'missing';
  const { interpretation } = interpretStoredResult(test, value);
  if (interpretation === 'positive' || interpretation === 'abnormal') return 'abnormal';
  return interpretation === 'negative' ? 'normal' : 'neutral';
}

/** Everything a journey tile needs for HIV or VDRL, whether or not it is withheld. */
export function serologyTile(
  value: string | null | undefined,
  test: AncLabTest,
  withheld: boolean | undefined,
): {
  value: string | null;
  status: 'missing' | 'normal' | 'abnormal' | 'neutral' | 'concealed';
  statusLabel: string | null;
} {
  if (withheld) {
    return { value: null, status: 'concealed', statusLabel: ANC_LAB_SEROLOGY_WITHHELD_LABEL };
  }
  return {
    value: value ?? null,
    status: serologyTextTileStatus(value, test),
    statusLabel: null,
  };
}

// ------------------------------------------------- the booking tests in one list

type Journey = JourneyDetailResponse['journey'];

export interface KeyLab {
  label: string;
  /** null = no result in the system. */
  value: string | null;
  status: 'missing' | 'normal' | 'abnormal' | 'neutral' | 'concealed';
}

/** Below this, small red cells: screen for thalassemia (RTCOG OB 66-029). */
const MCV_LOW_FL = 80;

const RH_SIGN: Record<string, string> = { POS: 'Rh+', NEG: 'Rh-' };
const THALASSEMIA_TYPE_TH: Record<string, string> = {
  HB_H: 'Hb H disease',
  BETA_THAL_MAJOR: 'β-thalassemia major',
  BETA_THAL_HB_E: 'β-thalassemia / Hb E',
  TRAIT: 'พาหะ',
  NORMAL: 'ปกติ',
};
const CERVICAL_METHOD: Record<string, string> = { PAP: 'Pap smear', HPV: 'HPV' };

type Screening = JourneyDetailResponse['screening'];

/** The screening was not read, which is not the same as having no result. */
const unread = (label: string): KeyLab => ({ label, value: 'โหลดผลไม่สำเร็จ', status: 'neutral' });

function gctLab(screening: Screening): KeyLab {
  if (!screening) return unread('GCT');
  const { gct } = screening.glucose;
  if (!gct) return { label: 'GCT', value: null, status: 'missing' };
  return {
    label: 'GCT',
    value: `${gct.value} mg/dL`,
    status: gct.grade === 'clear' ? 'normal' : 'abnormal',
  };
}

const OGTT_TILE = { diabetes: 'abnormal', clear: 'normal', incomplete: 'neutral' } as const;

/** Fasting, 1, 2 and 3 hours, e.g. "96/190/150/–". */
function ogttLab(screening: Screening): KeyLab {
  const ogtt = screening?.glucose.ogtt;
  if (!ogtt) return unread('OGTT');
  const timed = OGTT_SAMPLES.some((s) => ogtt.values[s] !== undefined);
  return {
    label: 'OGTT',
    value: timed
      ? OGTT_SAMPLES.map((s) => ogtt.values[s] ?? '–').join('/')
      : `${ogtt.unlabelled.join(', ')} ไม่ระบุเวลา`,
    status: OGTT_TILE[ogtt.verdict],
  };
}

const DOWN_TILE: Record<DownStatus, KeyLab['status']> = {
  abnormal: 'abnormal',
  high_risk: 'abnormal',
  unclear: 'neutral',
  pending: 'neutral',
  no_result: 'missing',
  not_due: 'missing',
  low_risk: 'normal',
  normal: 'normal',
};

function downLab(screening: Screening, withheld: boolean | undefined): KeyLab {
  const label = 'คัดกรองดาวน์ซินโดรม';
  if (withheld) return { label, value: ANC_LAB_SEROLOGY_WITHHELD_LABEL, status: 'concealed' };
  const down = screening?.down;
  if (!down) return unread(label);
  const status = DOWN_TILE[down.status];
  const value = [down.tests[0]?.name, DOWN_STATUS_TH[down.status]].filter(Boolean).join(' ');
  return { label, value: status === 'missing' ? null : value, status };
}

/** The tests every pregnancy should have, in the order they are asked about. */
export function keyLabs({
  journey: j,
  serologyWithheld: withheld,
  screening,
}: Pick<JourneyDetailResponse, 'journey' | 'serologyWithheld' | 'screening'>): KeyLab[] {
  const coded = (
    label: string,
    value: string | null | undefined,
    normal = 'NEG',
    abnormal = 'POS',
  ): KeyLab => ({
    label,
    value: labCodeWord(value),
    status: codedTileStatus(value, normal, abnormal),
  });
  const serology = (label: string, value: string | null, test: AncLabTest): KeyLab => {
    const tile = serologyTile(value, test, withheld);
    return { label, value: labCodeWord(tile.value) ?? tile.statusLabel, status: tile.status };
  };
  /** A result with the method it came from, e.g. "HPV ผิดปกติ". */
  const byMethod = (lab: KeyLab, method: string | undefined): KeyLab =>
    lab.value === null ? lab : { ...lab, value: [method, lab.value].filter(Boolean).join(' ') };

  const blood = [j.bloodGroup, j.rhFactor && (RH_SIGN[j.rhFactor] ?? j.rhFactor)].filter(Boolean);
  const type = j.thalassemiaType;
  return [
    {
      label: 'หมู่เลือด',
      value: blood.length > 0 ? blood.join(' ') : null,
      status:
        blood.length === 0
          ? 'missing'
          : j.rhFactor
            ? codedTileStatus(j.rhFactor, 'POS', 'NEG')
            : 'neutral',
    },
    coded('HBsAg', j.hbsagResult),
    serology('VDRL', j.vdrlResult, 'VDRL_RPR'),
    serology('HIV', j.hivResult, 'HIV'),
    gctLab(screening),
    screening && !screening.glucose.ogtt
      ? coded('OGTT', j.ogttResult, 'NORMAL', 'ABNORMAL')
      : ogttLab(screening),
    {
      label: 'MCV',
      value: j.mcvFl == null ? null : `${j.mcvFl} fL`,
      status: j.mcvFl == null ? 'missing' : j.mcvFl < MCV_LOW_FL ? 'abnormal' : 'normal',
    },
    coded('DCIP', j.dcipResult),
    coded('Hb E', j.hbEResult),
    {
      label: 'ธาลัสซีเมีย',
      value: type ? (THALASSEMIA_TYPE_TH[type] ?? type) : null,
      status: !type ? 'missing' : type === 'NORMAL' || type === 'TRAIT' ? 'normal' : 'abnormal',
    },
    coded('GBS', j.gbsResult),
    byMethod(
      coded('คัดกรองมะเร็งปากมดลูก', j.cervicalScreenResult, 'NORMAL', 'ABNORMAL'),
      CERVICAL_METHOD[j.cervicalScreenType ?? ''],
    ),
    downLab(screening, withheld),
  ];
}

function isMissing(r: JourneyLabResult): boolean {
  return r.interpretation === 'missing' && !r.concealed && !r.rawResultUnreadable;
}

function statesAbnormal(r: JourneyLabResult, flagged: boolean): boolean {
  if (flagged) return true;
  // Rh-negative combined ABO/Rh blood group (e.g. "O-", "A-") requires anti-D
  // prophylaxis awareness, mirroring standalone RH negative.
  if (r.canonicalTest === 'BLOOD_GROUP') {
    const val = (r.normalizedValue ?? r.rawResult ?? '').trim();
    return val.endsWith('-');
  }
  if (r.canonicalTest && ANC_LAB_NEGATIVE_IS_NOTABLE.includes(r.canonicalTest)) {
    return r.interpretation === 'negative';
  }
  return r.interpretation === 'positive' || r.interpretation === 'abnormal';
}

function statesNormal(r: JourneyLabResult): boolean {
  if (r.canonicalTest && ANC_LAB_NEGATIVE_IS_NOTABLE.includes(r.canonicalTest)) {
    return r.interpretation === 'positive';
  }
  return r.interpretation === 'negative';
}

function valueOf(r: JourneyLabResult): string | null {
  if (r.numericValue !== null) return String(r.numericValue);
  return r.normalizedValue ?? r.rawResult;
}

export function presentLabResult(
  r: JourneyLabResult,
  options: { earlierPositive?: boolean } = {},
): LabPresentation {
  const hosxpFlagged = r.abnormalFlag?.trim().toUpperCase() === ANC_LAB_ABNORMAL_FLAG_VALUE;
  const base = {
    contextUnreadable: r.contextUnreadable,
    hosxpFlagged,
    note: r.classificationNote === ANC_LAB_RH_FORM_WORD_NOTE ? ANC_LAB_RH_FORM_NOTE : null,
  };
  if (r.concealed) return { ...base, tone: 'concealed', value: null, stateLabel: 'ปกปิดผล' };
  if (r.rawResultUnreadable) {
    return { ...base, tone: 'unreadable', value: null, stateLabel: UNREADABLE_LABEL };
  }
  if (isMissing(r)) return { ...base, tone: 'none', value: null, stateLabel: 'ไม่มีผล' };

  const value = valueOf(r);
  if (r.canonicalTest === null) {
    return r.contextUnreadable
      ? { ...base, tone: 'unreadable', value, stateLabel: UNREADABLE_LABEL }
      : { ...base, tone: 'neutral', value, stateLabel: null };
  }
  if (statesAbnormal(r, hosxpFlagged)) {
    return {
      ...base,
      tone: 'abnormal',
      value,
      stateLabel: value === ABNORMAL_LABEL ? null : ABNORMAL_LABEL,
    };
  }
  if (r.contextUnreadable) {
    return { ...base, tone: 'unreadable', value, stateLabel: UNREADABLE_LABEL };
  }
  // Awaiting obstetric sign-off: see ANC_LAB_STICKY_POSITIVE_TESTS.
  if (options.earlierPositive) {
    return { ...base, tone: 'neutral', value, stateLabel: ANC_LAB_EARLIER_POSITIVE_STATE };
  }
  return { ...base, tone: statesNormal(r) ? 'normal' : 'neutral', value, stateLabel: null };
}

function summariseTest(test: AncLabTest, rows: JourneyLabResult[]): LabTestSummary {
  const onFile = rows.filter((r) => !isMissing(r));
  const [latest, ...older] = onFile.length > 0 ? onFile : rows.slice(0, 1);
  const earlierPositive =
    ANC_LAB_STICKY_POSITIVE_TESTS.includes(test) && latest.interpretation !== 'positive'
      ? (older.find((r) => r.interpretation === 'positive') ?? null)
      : null;
  return { test, labelTh: ANC_LAB_TEST_LABEL[test], latest, older, earlierPositive };
}

function trendOf(test: AncLabTest, rows: JourneyLabResult[]): LabTrend | null {
  const usable = rows.filter(
    (r): r is JourneyLabResult & { resultDate: string; numericValue: number } =>
      r.resultDate !== null && r.numericValue !== null && !r.concealed && !r.rawResultUnreadable,
  );
  if (usable.length < 2) return null;
  return {
    test,
    labelTh: ANC_LAB_TEST_LABEL[test],
    unit: usable.find((r) => r.unit)?.unit ?? null,
    points: usable.map((r) => ({ date: r.resultDate, value: r.numericValue })).reverse(),
  };
}

function latestSyncPerHospital(results: JourneyLabResult[]): JourneyLabPanelModel['sources'] {
  const byHospital = new Map<string, { hospitalName: string; lastSyncedAt: string }>();
  for (const r of results) {
    const seen = byHospital.get(r.hospitalId);
    if (!seen || r.syncedAt > seen.lastSyncedAt) {
      byHospital.set(r.hospitalId, { hospitalName: r.hospitalName, lastSyncedAt: r.syncedAt });
    }
  }
  return [...byHospital.values()];
}

/**
 * `results` must be newest first, as listJourneyLabResults returns them.
 * `restrictedLeftOut`: HIV and the like are absent because the viewer may not
 * read them, so they must not be listed as having no record.
 */
export function buildJourneyLabPanel(
  results: JourneyLabResult[],
  { restrictedLeftOut = false }: { restrictedLeftOut?: boolean } = {},
): JourneyLabPanelModel {
  const byTest = new Map<AncLabTest, JourneyLabResult[]>();
  const other: JourneyLabResult[] = [];
  for (const r of results) {
    if (r.canonicalTest === null) other.push(r);
    else byTest.set(r.canonicalTest, [...(byTest.get(r.canonicalTest) ?? []), r]);
  }

  // A row named for the test but failing its shape check is under "other", with
  // a warning. The result exists, so it must not also be listed as absent.
  const namedOnly = new Set(
    results.filter((r) => r.classificationNote === 'value_shape_mismatch').map(testNamedBy),
  );

  return {
    groups: ANC_LAB_PANEL_GROUPS.map((group) => ({
      id: group.id,
      titleTh: group.titleTh,
      tests: group.tests.flatMap((test) => {
        const rows = byTest.get(test);
        return rows ? [summariseTest(test, rows)] : [];
      }),
    })).filter((group) => group.tests.length > 0),
    trends: ANC_LAB_TREND_TESTS.flatMap((test) => {
      const trend = trendOf(test, byTest.get(test) ?? []);
      return trend ? [trend] : [];
    }),
    other,
    missing: ANC_LAB_CORE_ITEMS.filter(
      (item) =>
        !(restrictedLeftOut && item.tests.some((test) => ANC_LAB_TESTS[test].sensitive)) &&
        !item.tests.some(
          (test) => namedOnly.has(test) || byTest.get(test)?.some((r) => !isMissing(r)),
        ),
    ).map(({ id, labelTh }) => ({ id, labelTh })),
    sources: latestSyncPerHospital(results),
  };
}
