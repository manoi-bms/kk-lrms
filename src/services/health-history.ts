// One woman's health history for the doctor who is asked about her: every visit
// any hospital here holds, newest first, and what matters most from them.
//
// Three records can describe one visit (the antenatal form, the outpatient
// record and the admission), so they are joined: the more specific one names it
// and the others fill in what it lacks. Display only: nothing here feeds the
// ANC risk level, CPD or LINE alerts.
import type { DatabaseAdapter } from '@/db/adapter';
import {
  conditionsOf,
  HISTORY_DAYS,
  POSTPARTUM_DAYS,
  type LongTermCondition,
} from '@/config/health-history';
import { PIH_BP } from '@/config/maternal-watch';
import { bangkokDayKey } from '@/lib/bangkok-time';
import { toIsoString } from '@/lib/dates';
import { decrypt, decryptSafe, getEncryptionKey } from '@/lib/encryption';
import type {
  HistoryAllergy,
  HistoryDiagnosis,
  HistoryPerson,
} from '@/lib/health-history-pull';
import { loadAncVisitsOfWoman, type WomansAncVisit } from '@/services/anc-visits';
import {
  otherFindings,
  preeclampsiaFinding,
  readVisits,
  type Finding,
} from '@/services/journey-findings';
import { knownName, recordsOfHer, type IdentityRecord } from '@/services/history-identity';
import {
  isHighBp,
  vitalFindings,
  type VitalFindingKey,
  type VitalSet,
} from '@/services/vital-findings';
import { loadVitalReadings } from '@/services/vital-readings';
import {
  believableWeightChange,
  plausibleBp,
  plausibleVital,
} from '@/config/vital-plausibility';
import { CareStage } from '@/types/domain';

export type HistoryEntryKind = 'anc' | 'opd' | 'er' | 'ipd' | 'labor';
/** Where a visit falls in relation to this pregnancy. */
export type HistoryPhase = 'before' | 'during' | 'after';

export interface HistoryEntry extends VitalSet {
  id: string;
  at: string;
  /** False when only the day was recorded. */
  hasTime: boolean;
  kind: HistoryEntryKind;
  hospitalName: string;
  /** Null when it cannot be told. */
  phase: HistoryPhase | null;
  gaWeeks: number | null;
  weightKg: number | null;
  dischargedOn: string | null;
  diagnoses: string[];
  findings: Finding[];
}

/** One half may be missing; both never are. */
export interface HistoryBp {
  sbp: number | null;
  dbp: number | null;
  at: string;
  hospitalName: string;
  gaWeeks: number | null;
  phase: HistoryPhase | null;
}

export interface HistoryWeight {
  kg: number;
  at: string;
  gaWeeks: number | null;
}

export interface HistoryHighlights {
  /** Her first pressure of this pregnancy taken before 20 weeks, or else the
   *  last one while she was not pregnant. */
  earlyBp: HistoryBp | null;
  /** The latest high reading before those 20 weeks. While not pregnant it points
   *  to hypertension she already had; in an earlier pregnancy it may not. */
  raisedBefore: (HistoryBp & { earlierPregnancy: boolean }) | null;
  /** From 20 weeks to 6 weeks after the birth, in the labour ward too. */
  highestBp: (HistoryBp & { raised: number; measured: number }) | null;
  /** This pregnancy only, up to the birth. Not believable: one was mistyped. */
  weight: { first: HistoryWeight; last: HistoryWeight; believable: boolean } | null;
  conditions: Array<LongTermCondition & { lastAt: string; hospitalName: string }>;
  /** Hospitals that could not read her diagnoses when last asked. */
  diagnosesUnread: string[];
}

export interface HealthHistory {
  entries: HistoryEntry[];
  highlights: HistoryHighlights;
  allergies: {
    items: Array<HistoryAllergy & { hospitalName: string }>;
    notes: Array<{ text: string; hospitalName: string }>;
    /** Hospitals that could not read their allergy record. */
    unread: string[];
    /** Hospitals that hold an entry they do not share; the doctor must ask. */
    withheld: string[];
  };
  /** Hospitals that have sent their full visit record, and when. */
  sources: Array<{ hospitalName: string; syncedAt: string }>;
  /** Hospitals whose record under her citizen ID was left out, because it is of
   *  someone else or may be. */
  otherPersonAt: string[];
  /** Her own hospital has records under another first name than this page. */
  nameDiffers: boolean;
}

const DAY_MS = 86_400_000;
const PREGNANCY_DAYS = 280;
const MAX_WEEKS = 44;
const EARLY_WEEKS = 20;
/** Pressure may stay high this long after a birth without being chronic. */
const SETTLING_DAYS = 84;
const MOTHER_AGE = { min: 10, max: 60 };
/** Two hospitals can date one pregnancy weeks apart; the next one starts later. */
const SAME_PREGNANCY_DAYS = 70;
/** This long before a birth, a woman is past 20 weeks unless the baby came early. */
const SURELY_LATE_DAYS = 17 * 7;
/** Pregnancy check-ups with nothing found: they would repeat on every row. */
const ROUTINE_ICD10 = /^Z3[24]/i;

type Row = Record<string, unknown>;
const num = (v: unknown): number | null => (v == null ? null : Number(v));

/** Before it is known where the visit falls or what was off at it. */
interface Draft extends Omit<HistoryEntry, 'phase' | 'gaWeeks' | 'findings' | 'diagnoses'> {
  hospitalId: string;
  an: string | null;
  codes: HistoryDiagnosis[];
  /** Weeks noted at the visit, when it belongs to this pregnancy. */
  notedWeeks: number | null;
  /** An admission to the labour ward in this pregnancy. */
  inLabour: boolean;
  anc: WomansAncVisit['visit'] | null;
}

type Bp = Pick<VitalSet, 'sbp' | 'dbp'>;
/** How far a pressure is towards the limit, by its worse half. */
const bpLoad = (bp: Bp) =>
  Math.max((bp.sbp ?? 0) / PIH_BP.high.sbp, (bp.dbp ?? 0) / PIH_BP.high.dbp);
const isOff = (v: VitalSet, key: VitalFindingKey) => vitalFindings(v).some((f) => f.key === key);

/** Halves of a pressure belong together, so they never come from two records.
 *  High counts before low, then the higher of the two. */
function worseBp(main: Draft, other: Draft): Bp {
  if (main.sbp === null && main.dbp === null) return other;
  const [mainHigh, otherHigh] = [isHighBp(main), isHighBp(other)];
  if (mainHigh || otherHigh) {
    return otherHigh && (!mainHigh || bpLoad(other) > bpLoad(main)) ? other : main;
  }
  return isOff(other, 'bp') && !isOff(main, 'bp') ? other : main;
}

/** `main` names the visit; `other` fills in what it lacks. Where both measured
 *  something, the abnormal reading is kept: she may have been measured again. */
function join(main: Draft, other: Draft): Draft {
  const { sbp, dbp } = worseBp(main, other);
  const worse = (key: Exclude<VitalFindingKey, 'bp'>) =>
    main[key] === null || (isOff(other, key) && !isOff(main, key)) ? other[key] : main[key];
  return {
    ...main,
    at: main.hasTime ? main.at : other.at,
    hasTime: main.hasTime || other.hasTime,
    sbp,
    dbp,
    pulse: worse('pulse'),
    respiratoryRate: worse('respiratoryRate'),
    temperature: worse('temperature'),
    spo2: worse('spo2'),
    weightKg: main.weightKg ?? other.weightKg,
    dischargedOn: main.dischargedOn ?? other.dischargedOn,
    codes: main.codes.length > 0 ? main.codes : other.codes,
    notedWeeks: main.notedWeeks ?? other.notedWeeks,
    inLabour: main.inLabour || other.inLabour,
  };
}

function fromVisit(row: Row, encryptionKey: string): Draft {
  const at = toIsoString(row.visited_at as string | Date)!;
  return {
    id: row.id as string,
    at,
    // Midnight in Thailand is what a visit without a clock time was stored as.
    hasTime: !at.endsWith('T17:00:00.000Z'),
    kind: row.kind as HistoryEntryKind,
    hospitalId: row.hospital_id as string,
    hospitalName: row.hospital_name as string,
    an: (row.an as string | null) ?? null,
    sbp: num(row.sbp),
    dbp: num(row.dbp),
    pulse: num(row.pulse),
    respiratoryRate: num(row.respiratory_rate),
    temperature: num(row.temperature),
    spo2: num(row.spo2),
    weightKg: num(row.weight_kg),
    dischargedOn: (row.discharged_on as string | null) ?? null,
    codes: row.diagnoses
      ? (JSON.parse(decrypt(row.diagnoses as string, encryptionKey)) as HistoryDiagnosis[])
      : [],
    notedWeeks: null,
    inLabour: false,
    anc: null,
  };
}

function fromAdmission(row: Row, currentId: string): Draft {
  const inLabour = row.journey_id === currentId;
  const weeks = num(row.ga_weeks);
  return {
    id: row.id as string,
    at: toIsoString(row.admit_date as string | Date)!,
    hasTime: true,
    kind: 'labor',
    hospitalId: row.hospital_id as string,
    hospitalName: row.hospital_name as string,
    an: row.an as string,
    ...plausibleBp(num(row.bp_systolic_admit), num(row.bp_diastolic_admit)),
    pulse: plausibleVital('pulse', num(row.pulse_admit)),
    respiratoryRate: plausibleVital('respiratoryRate', num(row.rr_admit)),
    temperature: plausibleVital('temperature', num(row.temperature_admit)),
    spo2: null,
    weightKg: plausibleVital('weightKg', num(row.weight_kg)),
    dischargedOn: null,
    codes: [],
    notedWeeks: inLabour && weeks !== null && weeks > 0 && weeks <= MAX_WEEKS ? weeks : null,
    inLabour,
    anc: null,
  };
}

function fromAnc({ journeyId, hospitalId, visit }: WomansAncVisit, currentId: string): Draft {
  const [v] = readVisits([visit]);
  return {
    id: `${journeyId}-${v.visitDate}`,
    at: v.visitDate,
    hasTime: false,
    kind: 'anc',
    hospitalId,
    hospitalName: v.hospitalName ?? 'ไม่ระบุโรงพยาบาล',
    an: null,
    sbp: v.bpSystolic,
    dbp: v.bpDiastolic,
    pulse: null,
    respiratoryRate: null,
    temperature: null,
    spo2: null,
    weightKg: v.weightKg,
    dischargedOn: null,
    codes: [],
    notedWeeks: journeyId === currentId ? v.gaWeeks : null,
    inLabour: false,
    anc: v,
  };
}

/** One draft per visit, whichever records describe it. */
function joinRecords(visits: Draft[], admissions: Draft[], anc: Draft[]): Draft[] {
  const drafts = [...visits];
  const add = (draft: Draft, isSame: (d: Draft) => boolean) => {
    const at = drafts.findIndex((d) => d.hospitalId === draft.hospitalId && isSame(d));
    if (at < 0) drafts.push(draft);
    // Two pregnancies on file can hold the same antenatal visit; the first wins.
    else drafts[at] = drafts[at].kind === 'anc' ? join(drafts[at], draft) : join(draft, drafts[at]);
  };
  for (const a of admissions) add(a, (d) => d.an === a.an);
  for (const v of anc) {
    const day = bangkokDayKey(v.at);
    add(v, (d) => (d.kind === 'opd' || d.kind === 'anc') && bangkokDayKey(d.at) === day);
  }
  return drafts;
}

interface PregnancyDates {
  /** First day, as a Thai calendar day. */
  start: string | null;
  birth: string | null;
  /** First day of her next pregnancy. */
  next: string | null;
  /** The pregnancy seems over but no birth is on record: it was lost, she left
   *  the labour ward (some go home still pregnant), or the hospital closed it.
   *  Where later visits fall cannot be told. */
  unsureAfter: string | null;
  /** The last day whose pressure still belongs to this pregnancy. */
  lastBpDay: string | null;
}

const daysBetween = (from: string, to: string) => (Date.parse(to) - Date.parse(from)) / DAY_MS;
const addDays = (day: string, days: number) =>
  new Date(Date.parse(day) + days * DAY_MS).toISOString().slice(0, 10);
const dayOf = (v: unknown) => {
  const iso = toIsoString(v as string | Date | null);
  return iso ? bangkokDayKey(iso) : null;
};
const startOf = ({ lmp, edc }: Row): string | null => {
  const due = dayOf(edc);
  return dayOf(lmp) ?? (due && addDays(due, -PREGNANCY_DAYS));
};

/** A pregnancy lost before 20 weeks, or outside the womb. */
const LOSS_ICD10 = /^O0[0-3]/i;
const CLOSED_STAGES: ReadonlySet<unknown> = new Set([CareStage.DELIVERED, CareStage.POSTPARTUM]);

function pregnancyDates(journey: Row, others: Row[], drafts: Draft[]): PregnancyDates {
  const inThisPregnancy = drafts.filter((d) => d.notedWeeks !== null || d.inLabour);
  const latest = inThisPregnancy.find((d) => d.notedWeeks !== null);
  const start =
    startOf(journey) ??
    (latest ? addDays(bangkokDayKey(latest.at), -7 * latest.notedWeeks!) : null);
  const birth = dayOf(journey.born_at);

  const from = start ?? dayOf(journey.registered_at)!;
  const [next = null] = others
    .flatMap((other) => startOf(other) ?? [])
    .filter((day) => daysBetween(from, day) >= SAME_PREGNANCY_DAYS)
    // Still followed in this one by then: it is the other that is dated wrong.
    .filter((day) => !inThisPregnancy.some((d) => bangkokDayKey(d.at) >= day))
    .sort();

  const lost = drafts
    .filter((d) => d.codes.some(({ code }) => LOSS_ICD10.test(code)))
    .map((d) => bangkokDayKey(d.at))
    .filter((day) => start !== null && day >= start && (next === null || day < next))
    .sort()[0];
  const left = dayOf(journey.left_ward_at);
  const closed = CLOSED_STAGES.has(journey.care_stage) ? dayOf(journey.stage_changed_at) : null;
  // An antenatal visit or an admission since then shows she was still pregnant.
  const seemsOver = [lost ?? null, left, closed]
    .filter((day): day is string => day !== null)
    .sort()
    .find((day) => !inThisPregnancy.some((d) => bangkokDayKey(d.at) > day));
  const unsureAfter = birth === null ? (seemsOver ?? null) : null;

  const lastBpDay = birth
    ? addDays(birth, POSTPARTUM_DAYS)
    : start && addDays(start, MAX_WEEKS * 7 + POSTPARTUM_DAYS);
  return {
    start,
    birth,
    next,
    unsureAfter,
    lastBpDay: next && lastBpDay && next <= lastBpDay ? addDays(next, -1) : lastBpDay,
  };
}

type Place = Pick<HistoryEntry, 'phase' | 'gaWeeks'>;

function place(
  { at, notedWeeks, inLabour }: Pick<Draft, 'at' | 'notedWeeks' | 'inLabour'>,
  { start, birth, next, unsureAfter }: PregnancyDates,
): Place {
  const day = bangkokDayKey(at);
  if ((birth && day > birth) || (next && day >= next)) return { phase: 'after', gaWeeks: null };
  if (!start) {
    const isLate = birth !== null && daysBetween(day, birth) <= SURELY_LATE_DAYS;
    return { phase: inLabour || isLate ? 'during' : null, gaWeeks: null };
  }
  if (day < start) return { phase: 'before', gaWeeks: null };
  const weeks = Math.floor(daysBetween(start, day) / 7);
  if (weeks > MAX_WEEKS) return { phase: 'after', gaWeeks: null };
  if (unsureAfter && day > unsureAfter) return { phase: null, gaWeeks: null };
  return { phase: 'during', gaWeeks: notedWeeks ?? weeks };
}

function findingsOf(draft: Draft): Finding[] {
  const vitals = vitalFindings(draft).map(({ label, tone }) => ({ label, tone }));
  if (!draft.anc) return vitals;
  const suspected = preeclampsiaFinding(draft.anc);
  return [...(suspected ? [suspected] : []), ...vitals, ...otherFindings(draft.anc)];
}

const READINGS = [
  'sbp',
  'dbp',
  'pulse',
  'respiratoryRate',
  'temperature',
  'spo2',
  'weightKg',
] as const;

const saysSomething = (e: HistoryEntry) =>
  e.kind === 'labor' ||
  e.kind === 'ipd' ||
  e.diagnoses.length > 0 ||
  e.findings.length > 0 ||
  READINGS.some((name) => e[name] !== null);

function toEntry(draft: Draft, dates: PregnancyDates): HistoryEntry {
  const { id, at, hasTime, kind, hospitalName, weightKg, dischargedOn } = draft;
  const { sbp, dbp, pulse, respiratoryRate, temperature, spo2 } = draft;
  const names = draft.codes.filter((d) => !ROUTINE_ICD10.test(d.code)).map((d) => d.name);
  return {
    id,
    at,
    hasTime,
    kind,
    hospitalName,
    ...place(draft, dates),
    sbp,
    dbp,
    pulse,
    respiratoryRate,
    temperature,
    spo2,
    weightKg,
    dischargedOn,
    diagnoses: [...new Set(names)],
    findings: findingsOf(draft),
  };
}

type BpAt = Pick<HistoryEntry, 'sbp' | 'dbp' | 'at' | 'hospitalName' | 'gaWeeks' | 'phase'>;
const bpOf = ({ sbp, dbp, at, hospitalName, gaWeeks, phase }: BpAt): HistoryBp[] =>
  sbp === null && dbp === null ? [] : [{ sbp, dbp, at, hospitalName, gaWeeks, phase }];

/** Days on which an earlier pregnancy could have raised her pressure. */
function earlierPregnancies(others: Row[], drafts: Draft[], start: string | null) {
  const spans = others.flatMap((journey) => {
    const from = startOf(journey);
    return from && start && daysBetween(from, start) >= SAME_PREGNANCY_DAYS
      ? [{ from, to: addDays(from, PREGNANCY_DAYS + SETTLING_DAYS) }]
      : [];
  });
  // Before this system followed her, only an obstetric diagnosis tells.
  const coded = drafts
    .filter((d) => d.codes.some(({ code }) => /^O/i.test(code)))
    .map((d) => bangkokDayKey(d.at))
    .filter((day) => start !== null && day < start);
  return (day: string) =>
    spans.some(({ from, to }) => day >= from && day <= to) ||
    coded.some((other) => Math.abs(daysBetween(other, day)) <= SETTLING_DAYS);
}

function bpHighlights(
  oldestFirst: HistoryBp[],
  { start, lastBpDay }: PregnancyDates,
  inEarlierPregnancy: (day: string) => boolean,
): Pick<HistoryHighlights, 'earlyBp' | 'raisedBefore' | 'highestBp'> {
  const lateFrom = start && addDays(start, EARLY_WEEKS * 7);
  const isEarly = (bp: HistoryBp) =>
    bp.phase === 'before' || (lateFrom !== null && bangkokDayKey(bp.at) < lateFrom);
  const early = oldestFirst.filter(isEarly).map((bp) => ({
    ...bp,
    earlierPregnancy: bp.phase === 'before' && inEarlierPregnancy(bangkokDayKey(bp.at)),
  }));
  const own = early.filter((bp) => !bp.earlierPregnancy);
  const first = own.find((bp) => bp.phase === 'during') ?? own.at(-1) ?? null;
  const raised = early.filter(isHighBp);
  const late = oldestFirst.filter(
    (bp) =>
      !isEarly(bp) &&
      // Without a first day, only the labour ward and visits after the birth are sure.
      (start !== null || bp.phase !== null) &&
      (lastBpDay === null || bangkokDayKey(bp.at) <= lastBpDay),
  );
  const highest = late.reduce<HistoryBp | null>(
    (top, bp) => (top === null || bpLoad(bp) > bpLoad(top) ? bp : top),
    null,
  );
  return {
    earlyBp: first,
    raisedBefore: raised.filter((bp) => !bp.earlierPregnancy).at(-1) ?? raised.at(-1) ?? null,
    highestBp: highest && {
      ...highest,
      raised: late.filter(isHighBp).length,
      measured: late.length,
    },
  };
}

function weightHighlight(oldestFirst: HistoryEntry[]): HistoryHighlights['weight'] {
  const weights = oldestFirst.flatMap((e) =>
    e.phase === 'during' && e.weightKg !== null
      ? [{ kg: e.weightKg, at: e.at, gaWeeks: e.gaWeeks }]
      : [],
  );
  if (weights.length === 0) return null;
  const [first, last] = [weights[0], weights[weights.length - 1]];
  return { first, last, believable: believableWeightChange(first.kg, last.kg) };
}

function conditionHighlights(newestFirst: Draft[]): HistoryHighlights['conditions'] {
  const seen = new Map<string, HistoryHighlights['conditions'][number]>();
  for (const { codes, at, hospitalName } of newestFirst) {
    for (const condition of conditionsOf(codes.map((d) => d.code))) {
      if (!seen.has(condition.key)) {
        seen.set(condition.key, { ...condition, lastAt: at, hospitalName });
      }
    }
  }
  return [...seen.values()];
}

function readAllergies(rows: Row[], encryptionKey: string): HealthHistory['allergies'] {
  const open = <T>(value: unknown) =>
    value ? (JSON.parse(decrypt(value as string, encryptionKey)) as T) : null;
  const items: HealthHistory['allergies']['items'] = [];
  const notes: HealthHistory['allergies']['notes'] = [];
  const unread: string[] = [];
  const withheld: string[] = [];
  for (const row of rows) {
    const hospitalName = row.hospital_name as string;
    const listed = open<HistoryAllergy[]>(row.allergies);
    if (listed) items.push(...listed.map((a) => ({ ...a, hospitalName })));
    else unread.push(hospitalName);
    const note = open<string>(row.allergy_note);
    if (note) notes.push({ text: note, hospitalName });
    if (row.allergy_withheld === true) withheld.push(hospitalName);
  }
  return { items, notes, unread, withheld };
}

/** Pressures taken on the labour ward itself; the admission reading is an entry
 *  of its own already. */
async function wardPressures(
  db: DatabaseAdapter,
  admissions: Row[],
  dates: PregnancyDates,
  currentId: string,
): Promise<HistoryBp[]> {
  const readings = await loadVitalReadings(
    db,
    admissions.map((a) => a.id as string),
  );
  return admissions.flatMap((a) =>
    (readings.get(a.id as string) ?? [])
      .filter((v) => v.source !== 'admission')
      .flatMap((v) =>
        bpOf({
          ...plausibleBp(v.sbp, v.dbp),
          at: v.at,
          hospitalName: a.hospital_name as string,
          ...place({ at: v.at, notedWeeks: null, inLabour: a.journey_id === currentId }, dates),
        }),
      ),
  );
}

/** Null when no believable age is on file; 0 is what an unknown one is stored as. */
function bornIn({ age }: Row, seenAt: unknown): number | null {
  const years = Number(age);
  if (!(years >= MOTHER_AGE.min && years <= MOTHER_AGE.max)) return null;
  return new Date(toIsoString(seenAt as string | Date)!).getUTCFullYear() - years;
}

type Source = 'profiles' | 'admissions' | 'journeys';
type Found = Record<Source, Row[]>;

function identityOf(row: Row, source: Source): IdentityRecord {
  const hospitalId = row.hospital_id as string;
  if (source === 'profiles') {
    const { firstName, bornOn } = JSON.parse(decryptSafe(row.person as string)) as HistoryPerson;
    const bornYear = bornOn ? Number(bornOn.slice(0, 4)) : null;
    return { hospitalId, name: firstName, bornOn, bornYear };
  }
  return {
    hospitalId,
    name: knownName(decryptSafe(row.name as string | null)),
    bornOn: null,
    bornYear: bornIn(row, source === 'admissions' ? row.admit_date : row.registered_at),
    fromRegister: source === 'journeys',
  };
}

const isBlank = (r: IdentityRecord) => r.name === null && r.bornYear === null;

/** The records under her citizen ID that are of the woman `subject` is about. */
function ownRecords(subject: { row: Row; source: Source }, found: Found) {
  // Two people there share her ID and the hospital cannot tell which is she:
  // there is only its name to show.
  const unclear = found.profiles
    .filter((row) => !row.person)
    .map((row) => ({ ...row, allergies: null, allergy_note: null }) as Row);
  const records = (Object.keys(found) as Source[]).flatMap((source) =>
    found[source]
      .filter((row) => row.id !== subject.row.id && (source !== 'profiles' || row.person))
      .map((row) => ({ ...identityOf(row, source), source, row })),
  );
  const { hers, nameDiffers } = recordsOfHer(identityOf(subject.row, subject.source), records);
  const rowsOf = (source: Source) =>
    found[source].filter(
      (row) => row.id === subject.row.id || [...hers].some((r) => r.row.id === row.id),
    );
  // Labour opens a pregnancy without a name or an age: that is nobody else.
  const strangers = records.filter((r) => !hers.has(r) && !(r.source === 'journeys' && isBlank(r)));
  const isStranger = (hospitalId: string) => {
    const there = strangers.filter((r) => r.hospitalId === hospitalId);
    // What a hospital sent of her visits says more than an old admission.
    const isKnown = [...hers].some((r) => r.hospitalId === hospitalId);
    return there.some((r) => r.source === 'profiles') || (there.length > 0 && !isKnown);
  };
  return {
    profiles: rowsOf('profiles'),
    admissions: rowsOf('admissions'),
    journeys: rowsOf('journeys'),
    unclear,
    isStranger,
    nameDiffers,
    otherPersonAt: [
      ...new Set([...unclear, ...strangers.map((r) => r.row)].map((row) => row.hospital_name)),
    ] as string[],
  };
}

/**
 * About the woman of this pregnancy or, with `admissionId`, the one admitted: on
 * a labour page the two can differ when a citizen ID was typed wrong. Null when
 * there is no such pregnancy or admission.
 */
export async function getHealthHistory(
  db: DatabaseAdapter,
  journeyId: string,
  admissionId?: string,
): Promise<HealthHistory | null> {
  const [found] = await db.query<Row>(
    `SELECT mj.id, mj.hospital_id, mj.cid_hash, mj.name, mj.lmp, mj.edc, mj.age,
            mj.registered_at, mj.care_stage, mj.stage_changed_at,
            (SELECT MAX(cp.delivered_at) FROM cached_patients cp
              WHERE cp.journey_id = mj.id) AS left_ward_at,
            (SELECT MIN(nb.born_at) FROM cached_newborns nb WHERE nb.journey_id = mj.id) AS born_at
       FROM maternal_journeys mj WHERE mj.id = ?`,
    [journeyId],
  );
  if (!found) return null;
  // An admission's own citizen ID counts: it may have been corrected since it was linked.
  const [admitted] = admissionId
    ? await db.query<{ cid_hash: string | null }>(
        'SELECT cid_hash FROM cached_patients WHERE id = ? AND (journey_id = ? OR cid_hash = ?)',
        [admissionId, journeyId, found.cid_hash],
      )
    : [];
  if (admissionId && !admitted) return null;
  // Without one nothing else can be hers, least of all what lacks one too.
  const cidHash = admitted?.cid_hash || (found.cid_hash as string | null) || null;
  const ofWoman = (table: string, order: string, ofJourney?: 't.id' | 't.journey_id') =>
    db.query<Row>(
      `SELECT t.*, h.name AS hospital_name FROM ${table} t JOIN hospitals h ON h.id = t.hospital_id
        WHERE t.cid_hash = ?
              ${ofJourney ? `OR (${ofJourney} = ? AND COALESCE(t.cid_hash, '') = '')` : ''}
        ORDER BY ${order}`,
      ofJourney ? [cidHash, journeyId] : [cidHash],
    );
  const [visits, allAdmissions, allProfiles, ancRows, allJourneys] = await Promise.all([
    ofWoman('cached_health_visits', 't.visited_at'),
    ofWoman('cached_patients', 't.admit_date', 't.journey_id'),
    ofWoman('cached_health_profiles', 't.created_at'),
    loadAncVisitsOfWoman(db, cidHash, journeyId),
    ofWoman('maternal_journeys', 't.registered_at', 't.id'),
  ]);
  const isOpenedByLabour = isBlank(identityOf(found, 'journeys'));
  const admission = admissionId
    ? allAdmissions.find((row) => row.id === admissionId)
    : isOpenedByLabour && allAdmissions.findLast((row) => row.journey_id === journeyId);
  const own = ownRecords(
    admission ? { row: admission, source: 'admissions' } : { row: found, source: 'journeys' },
    { profiles: allProfiles, admissions: allAdmissions, journeys: allJourneys },
  );
  const { journeys, admissions } = own;
  const ownIds = new Set(journeys.map((j) => j.id));
  if (isOpenedByLabour && allJourneys.some((j) => j.id === journeyId)) ownIds.add(journeyId);
  // The dates of someone else's pregnancy say nothing about hers.
  const journey: Row = ownIds.has(journeyId)
    ? found
    : { id: journeyId, registered_at: found.registered_at };
  const oldest = new Date(Date.now() - HISTORY_DAYS * DAY_MS).toISOString();
  const readAt = new Set(own.profiles.map((row) => row.hospital_id));
  const visitRows = visits.filter(
    (row) =>
      readAt.has(row.hospital_id) && toIsoString(row.visited_at as string | Date)! >= oldest,
  );

  const encryptionKey = getEncryptionKey();
  // Hers in this pregnancy first, so it names a visit two pregnancies both hold.
  const anc = ancRows
    .filter(
      (a) =>
        !a.visit.recordedElsewhere &&
        ownIds.has(a.journeyId) &&
        // What this pregnancy's page shows already, whoever its hospital knows.
        ((!admissionId && a.journeyId === journeyId && a.hospitalId === journey.hospital_id) ||
          !own.isStranger(a.hospitalId)),
    )
    .sort((a, b) => Number(b.journeyId === journeyId) - Number(a.journeyId === journeyId))
    .map((a) => fromAnc(a, journeyId));
  const drafts = joinRecords(
    visitRows.map((row) => fromVisit(row, encryptionKey)),
    admissions.map((row) => fromAdmission(row, journeyId)),
    anc,
  ).sort((a, b) => b.at.localeCompare(a.at));

  const others = journeys.filter((j) => j.id !== journeyId);
  const dates = pregnancyDates(journey, others, drafts);
  const entries = drafts.map((d) => toEntry(d, dates)).filter(saysSomething);
  const oldestFirst = [...entries].reverse();
  const pressures = [
    ...oldestFirst.flatMap(bpOf),
    ...(await wardPressures(db, admissions, dates, journeyId)),
  ].sort((a, b) => a.at.localeCompare(b.at));
  return {
    entries,
    highlights: {
      ...bpHighlights(pressures, dates, earlierPregnancies(others, drafts, dates.start)),
      weight: weightHighlight(oldestFirst),
      conditions: conditionHighlights(drafts),
      diagnosesUnread: [...own.profiles, ...own.unclear]
        .filter((row) => row.diagnoses_read !== true)
        .map((row) => row.hospital_name as string),
    },
    allergies: readAllergies([...own.profiles, ...own.unclear], encryptionKey),
    sources: own.profiles.map((row) => ({
      hospitalName: row.hospital_name as string,
      syncedAt: toIsoString(row.synced_at as string | Date)!,
    })),
    otherPersonAt: own.otherPersonAt,
    nameDiffers: own.nameDiffers,
  };
}
