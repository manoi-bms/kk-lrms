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
import { decrypt, getEncryptionKey } from '@/lib/encryption';
import type { HistoryAllergy, HistoryDiagnosis } from '@/lib/health-history-pull';
import { loadAncVisitsOfWoman, type WomansAncVisit } from '@/services/anc-visits';
import {
  otherFindings,
  preeclampsiaFinding,
  readVisits,
  type Finding,
} from '@/services/journey-findings';
import { isHighBp, vitalFindings, type VitalSet } from '@/services/vital-findings';
import { loadVitalReadings } from '@/services/vital-readings';
import { plausibleBp, plausibleVital } from '@/config/vital-plausibility';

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
  /** This pregnancy only, up to the birth. */
  weight: { first: HistoryWeight; last: HistoryWeight } | null;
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
  /** Hospitals with a record under her citizen ID that is of someone of another
   *  age, so left out here. */
  otherPersonAt: string[];
}

const DAY_MS = 86_400_000;
const PREGNANCY_DAYS = 280;
const MAX_WEEKS = 44;
const EARLY_WEEKS = 20;
/** Pressure may stay high this long after a birth without being chronic. */
const SETTLING_DAYS = 84;
const MOTHER_AGE = { min: 10, max: 60 };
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

/** `main` names the visit; `other` fills in what it lacks. A pressure is one
 *  measurement, so its halves never come from two records. */
function join(main: Draft, other: Draft): Draft {
  const bp = main.sbp !== null || main.dbp !== null ? main : other;
  return {
    ...main,
    at: main.hasTime ? main.at : other.at,
    hasTime: main.hasTime || other.hasTime,
    sbp: bp.sbp,
    dbp: bp.dbp,
    pulse: main.pulse ?? other.pulse,
    respiratoryRate: main.respiratoryRate ?? other.respiratoryRate,
    temperature: main.temperature ?? other.temperature,
    spo2: main.spo2 ?? other.spo2,
    weightKg: main.weightKg ?? other.weightKg,
    dischargedOn: main.dischargedOn ?? other.dischargedOn,
    codes: main.codes.length > 0 ? main.codes : other.codes,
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
  /** She left the labour ward, but no birth is on record: some go home still
   *  pregnant, so where later visits fall cannot be told. */
  unsureAfter: string | null;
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

function pregnancyDates(journey: Row, drafts: Draft[]): PregnancyDates {
  const inThisPregnancy = drafts.filter((d) => d.notedWeeks !== null || d.inLabour);
  const latest = inThisPregnancy.find((d) => d.notedWeeks !== null);
  const [birth, left] = [dayOf(journey.born_at), dayOf(journey.left_ward_at)];
  const stillPregnant = inThisPregnancy.some((d) => left !== null && bangkokDayKey(d.at) > left);
  return {
    start:
      startOf(journey) ??
      (latest ? addDays(bangkokDayKey(latest.at), -7 * latest.notedWeeks!) : null),
    birth,
    unsureAfter: birth === null && !stillPregnant ? left : null,
  };
}

type Place = Pick<HistoryEntry, 'phase' | 'gaWeeks'>;

function place(
  { at, notedWeeks, inLabour }: Pick<Draft, 'at' | 'notedWeeks' | 'inLabour'>,
  { start, birth, unsureAfter }: PregnancyDates,
): Place {
  const day = bangkokDayKey(at);
  if (birth && day > birth) return { phase: 'after', gaWeeks: null };
  if (!start) return { phase: inLabour ? 'during' : null, gaWeeks: null };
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

/** How far a pressure is towards the limit, by its worse half. */
const bpLoad = (bp: HistoryBp) =>
  Math.max((bp.sbp ?? 0) / PIH_BP.high.sbp, (bp.dbp ?? 0) / PIH_BP.high.dbp);

/** Days on which an earlier pregnancy could have raised her pressure. */
function earlierPregnancies(others: Row[], drafts: Draft[], start: string | null) {
  const spans = others.flatMap((journey) => {
    const from = startOf(journey);
    return from && start && from < start
      ? [{ from, to: addDays(from, PREGNANCY_DAYS + SETTLING_DAYS) }]
      : [];
  });
  // Before this system followed her, only an obstetric diagnosis tells.
  const coded = drafts
    .filter((d) => d.codes.some(({ code }) => /^O/i.test(code)))
    .map((d) => bangkokDayKey(d.at));
  return (day: string) =>
    spans.some(({ from, to }) => day >= from && day <= to) ||
    coded.some((other) => Math.abs(daysBetween(other, day)) <= SETTLING_DAYS);
}

function bpHighlights(
  oldestFirst: HistoryBp[],
  { start, birth }: PregnancyDates,
  inEarlierPregnancy: (day: string) => boolean,
): Pick<HistoryHighlights, 'earlyBp' | 'raisedBefore' | 'highestBp'> {
  const lateFrom = start && addDays(start, EARLY_WEEKS * 7);
  const lateTo = birth
    ? addDays(birth, POSTPARTUM_DAYS)
    : start && addDays(start, MAX_WEEKS * 7 + POSTPARTUM_DAYS);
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
      (lateTo === null || bangkokDayKey(bp.at) <= lateTo),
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
  return weights.length > 0 ? { first: weights[0], last: weights[weights.length - 1] } : null;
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

/**
 * Two women can share a citizen ID by a typing error. A record of someone born
 * more than a year apart is not hers, nor is anything else from a hospital that
 * only knows that other person.
 */
function ownRecords(journey: Row, journeys: Row[], admissions: Row[]) {
  const born = bornIn(journey, journey.registered_at);
  const isHers = (row: Row, seenAt: unknown) => {
    const year = bornIn(row, seenAt);
    return born === null || year === null || Math.abs(year - born) <= 1;
  };
  const own = {
    journeys: journeys.filter((j) => isHers(j, j.registered_at)),
    admissions: admissions.filter((a) => isHers(a, a.admit_date)),
  };
  const hers = new Set<Row>([...own.journeys, ...own.admissions]);
  const others = [...journeys, ...admissions].filter((row) => !hers.has(row));
  const known = new Set([...hers].map((row) => row.hospital_id));
  const strangers = new Set(others.map((r) => r.hospital_id).filter((id) => !known.has(id)));
  return {
    ...own,
    isStranger: (row: Row) => strangers.has(row.hospital_id),
    otherPersonAt: [...new Set(others.map((row) => row.hospital_name as string))],
  };
}

/** Null when there is no such pregnancy. */
export async function getHealthHistory(
  db: DatabaseAdapter,
  journeyId: string,
): Promise<HealthHistory | null> {
  const [journey] = await db.query<Row>(
    `SELECT mj.id, mj.cid_hash, mj.lmp, mj.edc, mj.age, mj.registered_at,
            (SELECT MAX(cp.delivered_at) FROM cached_patients cp
              WHERE cp.journey_id = mj.id) AS left_ward_at,
            (SELECT MIN(nb.born_at) FROM cached_newborns nb WHERE nb.journey_id = mj.id) AS born_at
       FROM maternal_journeys mj WHERE mj.id = ?`,
    [journeyId],
  );
  if (!journey) return null;
  const cidHash = journey.cid_hash as string;
  const ofWoman = (table: string, order: string) =>
    db.query<Row>(
      `SELECT t.*, h.name AS hospital_name FROM ${table} t JOIN hospitals h ON h.id = t.hospital_id
        WHERE t.cid_hash = ? ORDER BY ${order}`,
      [cidHash],
    );
  const [visits, allAdmissions, profiles, ancRows, allJourneys] = await Promise.all([
    ofWoman('cached_health_visits', 't.visited_at'),
    ofWoman('cached_patients', 't.admit_date'),
    ofWoman('cached_health_profiles', 't.created_at'),
    loadAncVisitsOfWoman(db, cidHash),
    ofWoman('maternal_journeys', 't.registered_at'),
  ]);
  const { journeys, admissions, isStranger, otherPersonAt } = ownRecords(
    journey,
    allJourneys,
    allAdmissions,
  );
  const profileRows = profiles.filter((row) => !isStranger(row));
  const oldest = new Date(Date.now() - HISTORY_DAYS * DAY_MS).toISOString();
  const visitRows = visits.filter(
    (row) => !isStranger(row) && toIsoString(row.visited_at as string | Date)! >= oldest,
  );

  const encryptionKey = getEncryptionKey();
  const ownIds = new Set(journeys.map((j) => j.id));
  // Hers in this pregnancy first, so it names a visit two pregnancies both hold.
  const anc = ancRows
    .filter((a) => ownIds.has(a.journeyId) && !a.visit.recordedElsewhere)
    .sort((a, b) => Number(b.journeyId === journeyId) - Number(a.journeyId === journeyId))
    .map((a) => fromAnc(a, journeyId));
  const drafts = joinRecords(
    visitRows.map((row) => fromVisit(row, encryptionKey)),
    admissions.map((row) => fromAdmission(row, journeyId)),
    anc,
  ).sort((a, b) => b.at.localeCompare(a.at));

  const dates = pregnancyDates(journey, drafts);
  const entries = drafts.map((d) => toEntry(d, dates)).filter(saysSomething);
  const oldestFirst = [...entries].reverse();
  const pressures = [
    ...oldestFirst.flatMap(bpOf),
    ...(await wardPressures(db, admissions, dates, journeyId)),
  ].sort((a, b) => a.at.localeCompare(b.at));
  const others = journeys.filter((j) => j.id !== journeyId);
  return {
    entries,
    highlights: {
      ...bpHighlights(pressures, dates, earlierPregnancies(others, drafts, dates.start)),
      weight: weightHighlight(oldestFirst),
      conditions: conditionHighlights(drafts),
      diagnosesUnread: profileRows
        .filter((row) => row.diagnoses_read !== true)
        .map((row) => row.hospital_name as string),
    },
    allergies: readAllergies(profileRows, encryptionKey),
    sources: profileRows.map((row) => ({
      hospitalName: row.hospital_name as string,
      syncedAt: toIsoString(row.synced_at as string | Date)!,
    })),
    otherPersonAt,
  };
}
