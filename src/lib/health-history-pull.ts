// Earlier visits, their diagnoses and drug allergies of the women a hospital is
// following, so a consulting doctor sees more than this admission. Runs in the
// hospital's browser.
//
// What never leaves the hospital: visits HOSxP marks as protected, sensitive
// diagnoses (see src/config/health-history.ts), free text, and which clinic a
// visit was to. Nothing says that something was left out of a visit.
import {
  HISTORY_DAYS,
  isPrivateAllergyText,
  isPrivateText,
  isShareableDiagnosis,
  POSTPARTUM_DAYS,
} from '@/config/health-history';
import { plausibleBp, plausibleVital, type VitalName } from '@/config/vital-plausibility';
import { isValidCid13 } from '@/lib/cid-format';
import { normalizeHosxpDate } from '@/lib/hosxp-date';
import {
  inList,
  isAbort,
  isPlainId,
  orNull,
  thaiTime,
  type HosxpRow,
  type HosxpRunner,
} from '@/lib/hosxp-query';
import { numOrNull, strOrNull } from '@/lib/hosxp-row';

export type HistoryVisitKind = 'opd' | 'er' | 'ipd';

export interface HistoryDiagnosis {
  code: string;
  name: string;
}

export interface HistoryVisit {
  visitNo: string;
  /** Admission number, when the visit led to one. */
  an: string | null;
  kind: HistoryVisitKind;
  visitedAt: string;
  /** Set on an admission that has ended. */
  dischargedOn: string | null;
  sbp: number | null;
  dbp: number | null;
  pulse: number | null;
  respiratoryRate: number | null;
  temperature: number | null;
  spo2: number | null;
  weightKg: number | null;
  /** Main diagnosis first. */
  diagnoses: HistoryDiagnosis[];
}

export interface HistoryAllergy {
  /** Null when the reaction was recorded without a drug name. */
  agent: string | null;
  symptom: string | null;
}

export interface HistoryWoman {
  cid: string;
  visits: HistoryVisit[];
  /** Null = could not be read, which is not the same as none recorded. */
  allergies: HistoryAllergy[] | null;
  /** Free text on the patient card, word for word. */
  allergyNote: string | null;
  /** An entry was left out because its words would reveal a sensitive diagnosis.
   *  Said without its name: a doctor about to prescribe must know to ask. */
  allergyWithheld: boolean;
  /** Whom the record is of, to compare with whom the server follows. Null when
   *  two records here share her citizen ID but not her first name and birthday:
   *  it cannot be told which is hers, so nothing about her is sent. */
  person: HistoryPerson | null;
}

export interface HistoryPerson {
  firstName: string | null;
  /** YYYY-MM-DD */
  bornOn: string | null;
}

export interface HealthHistorySection {
  women: HistoryWoman[];
  /** Every visit of these women was read, so one missing here is gone there. */
  complete: boolean;
  /** What this HOSxP could answer; `allergies` covers the note on the card too. */
  read: { diagnoses: boolean; allergies: boolean; spo2: boolean };
}

/** Slower than the labs: past visits hardly change. */
export const HISTORY_PULL_INTERVAL_MS = 60 * 60_000;
export const HISTORY_RETRY_MS = 10 * 60_000;
export const HISTORY_VISIT_ROW_LIMIT = 10_000;
const HISTORY_DIAGNOSIS_ROW_LIMIT = 20_000;
/** Women asked about in one query and sent in one request, one after another. */
export const HISTORY_WOMEN_PER_REQUEST = 200;

const notProtected = (vn: string) =>
  `NOT EXISTS (SELECT 1 FROM visit_protect vp WHERE vp.vn = ${vn})`;

/** Some women are registered twice at one hospital: two HNs, one citizen ID. */
const hnsSql = (cids: string[]): string => `
  SELECT pt.cid, pt.hn, pt.fname, pt.birthday
    FROM patient pt
   WHERE pt.cid IN (${inList(cids)})`;

/** Mothers who went home in the last weeks: they are on no current list, but
 *  high pressure after a birth is as dangerous as before it. */
const recentMothersSql = (since: string): string => `
  SELECT DISTINCT pt.cid
    FROM ipt i
    INNER JOIN ward w ON w.ward = i.ward AND w.is_maternity_ward = 'Y'
    INNER JOIN patient pt ON pt.hn = i.hn
   WHERE i.ipt_admit_type_id = 3
     AND i.dchdate >= '${since}'`;

const visitsSql = (hns: string[], since: string, spo2: boolean): string => `
  SELECT o.hn, o.vn, o.vstdate, o.vsttime,
         s.bps, s.bpd, s.pulse, s.rr, s.temperature, s.bw${spo2 ? ', s.spo2, s.o2sat' : ''},
         er.vn AS er_vn, i.an, i.dchdate
    FROM ovst o
    LEFT JOIN opdscreen s ON s.vn = o.vn
    LEFT JOIN er_regist er ON er.vn = o.vn
    LEFT JOIN ipt i ON i.vn = o.vn
   WHERE o.hn IN (${inList(hns)})
     AND o.vstdate >= '${since}'
     AND ${notProtected('o.vn')}
   ORDER BY o.vstdate DESC, o.vsttime DESC
   LIMIT ${HISTORY_VISIT_ROW_LIMIT}`;

const visitDiagnosesSql = (hns: string[], since: string): string => `
  SELECT g.vn, g.icd10, g.diagtype, COALESCE(NULLIF(c.name, ''), c.tname) AS name
    FROM ovstdiag g
    INNER JOIN ovst o ON o.vn = g.vn
    LEFT JOIN icd101 c ON c.code = g.icd10
   WHERE o.hn IN (${inList(hns)})
     AND o.vstdate >= '${since}'
     AND ${notProtected('o.vn')}
   ORDER BY o.vstdate DESC
   LIMIT ${HISTORY_DIAGNOSIS_ROW_LIMIT}`;

const admissionDiagnosesSql = (hns: string[], since: string): string => `
  SELECT i.vn, g.icd10, g.diagtype, COALESCE(NULLIF(c.name, ''), c.tname) AS name
    FROM iptdiag g
    INNER JOIN ipt i ON i.an = g.an
    LEFT JOIN icd101 c ON c.code = g.icd10
   WHERE i.hn IN (${inList(hns)})
     AND i.regdate >= '${since}'
     AND i.vn IS NOT NULL
     AND ${notProtected('i.vn')}
   ORDER BY i.regdate DESC
   LIMIT ${HISTORY_DIAGNOSIS_ROW_LIMIT}`;

/** The rows HOSxP's own allergy alert uses. */
const allergiesSql = (hns: string[], cancelFlag: boolean): string => `
  SELECT a.hn, a.agent, a.symptom
    FROM opd_allergy a
   WHERE a.hn IN (${inList(hns)})
     AND COALESCE(a.no_alert, 'N') <> 'Y'${
       cancelFlag ? "\n     AND COALESCE(a.allergy_cancel_status, 'N') <> 'Y'" : ''
     }`;

const allergyNotesSql = (hns: string[]): string => `
  SELECT pt.hn, pt.drugallergy
    FROM patient pt
   WHERE pt.hn IN (${inList(hns)})
     AND pt.drugallergy IS NOT NULL
     AND pt.drugallergy <> ''`;

const real = (name: VitalName, value: unknown) => plausibleVital(name, numOrNull(value));

const READINGS = [
  'sbp',
  'dbp',
  'pulse',
  'respiratoryRate',
  'temperature',
  'spo2',
  'weightKg',
] as const;

/** A visit that says nothing is left out, but only when all of it was read. */
function toVisit(
  row: HosxpRow,
  diagnoses: HistoryDiagnosis[],
  allRead: boolean,
): HistoryVisit | null {
  const visitNo = strOrNull(row.vn);
  const visitedAt = thaiTime(row.vstdate, strOrNull(row.vsttime) ?? '00:00:00');
  if (!visitNo || !visitedAt) return null;
  const an = strOrNull(row.an);
  const kind = an ? 'ipd' : strOrNull(row.er_vn) ? 'er' : 'opd';
  const visit: HistoryVisit = {
    visitNo,
    an,
    kind,
    visitedAt,
    dischargedOn: normalizeHosxpDate(strOrNull(row.dchdate))?.slice(0, 10) ?? null,
    ...plausibleBp(real('sbp', row.bps), real('dbp', row.bpd)),
    pulse: real('pulse', row.pulse),
    respiratoryRate: real('respiratoryRate', row.rr),
    temperature: real('temperature', row.temperature),
    spo2: real('spo2', row.spo2) ?? real('spo2', row.o2sat),
    weightKg: real('weightKg', row.bw),
    diagnoses,
  };
  const saysSomething =
    kind === 'ipd' || diagnoses.length > 0 || READINGS.some((name) => visit[name] !== null);
  return saysSomething || !allRead ? visit : null;
}

/** Shareable diagnoses by visit, main ones first, each code once. */
function byVisit(rows: HosxpRow[]): Map<string, HistoryDiagnosis[]> {
  const found = new Map<string, HistoryDiagnosis[]>();
  const mainFirst = (row: HosxpRow) => (strOrNull(row.diagtype) === '1' ? 0 : 1);
  for (const row of [...rows].sort((a, b) => mainFirst(a) - mainFirst(b))) {
    const vn = strOrNull(row.vn);
    const code = strOrNull(row.icd10)?.toUpperCase();
    if (!vn || !code || !isShareableDiagnosis(code)) continue;
    const list = found.get(vn) ?? [];
    const name = strOrNull(row.name) ?? code;
    if (isPrivateText(name) || list.some((d) => d.code === code)) continue;
    found.set(vn, [...list, { code, name }]);
  }
  return found;
}

function groupBy<T>(
  key: 'hn' | 'cid',
  rows: HosxpRow[],
  read: (row: HosxpRow) => T | null,
): Map<string, T[]> {
  const groups = new Map<string, T[]>();
  for (const row of rows) {
    const id = strOrNull(row[key]);
    const value = read(row);
    if (id && value !== null) groups.set(id, [...(groups.get(id) ?? []), value]);
  }
  return groups;
}

/** The first query that works; older HOSxP builds lack some columns. */
async function firstThatWorks(run: HosxpRunner, queries: string[]) {
  for (const [index, sql] of queries.entries()) {
    const rows = await run(sql).catch(orNull);
    if (rows) return { rows, index };
  }
  return null;
}

type AllergyRecord = Pick<HistoryWoman, 'allergies' | 'allergyNote' | 'allergyWithheld'>;

/** Leaves out the entries whose words would reveal a sensitive diagnosis. */
export function shareableAllergies({
  allergies,
  allergyNote,
}: Omit<AllergyRecord, 'allergyWithheld'>): AllergyRecord {
  const shared = allergies?.filter(
    ({ agent, symptom }) => !isPrivateAllergyText(`${agent ?? ''} ${symptom ?? ''}`),
  );
  const noteHeld = allergyNote !== null && isPrivateAllergyText(allergyNote);
  return {
    allergies: shared ?? null,
    allergyNote: noteHeld ? null : allergyNote,
    allergyWithheld: noteHeld || (shared?.length ?? 0) < (allergies?.length ?? 0),
  };
}

const daysAgo = (days: number) =>
  new Date(Date.now() - days * 86_400_000).toISOString().slice(0, 10);

export async function recentMothers(run: HosxpRunner): Promise<string[]> {
  const rows = await run(recentMothersSql(daysAgo(POSTPARTUM_DAYS))).catch(orNull);
  return (rows ?? []).flatMap((row) => strOrNull(row.cid) ?? []);
}

/** One batch, at most HISTORY_WOMEN_PER_REQUEST women by citizen ID. Null when
 *  there is nobody to ask about, or when their HNs or visits could not be read. */
export async function pullHealthHistory(
  run: HosxpRunner,
  cids: readonly string[],
): Promise<HealthHistorySection | null> {
  const asked = [...new Set(cids)].filter(isValidCid13);
  if (asked.length === 0) return null;
  // The server takes one request as all she has here, so every HN counts, also
  // one that is on no current list.
  const registered = await run(hnsSql(asked)).catch(orNull);
  if (registered?.length === 0) {
    const read = { diagnoses: true, allergies: true, spo2: true };
    return { women: [], complete: true, read };
  }
  const recordsByCid = groupBy('cid', registered ?? [], (row) => {
    const hn = strOrNull(row.hn);
    const firstName = strOrNull(row.fname);
    const bornOn = normalizeHosxpDate(strOrNull(row.birthday))?.slice(0, 10) ?? null;
    return hn && isPlainId(hn) ? { hn, firstName, bornOn } : null;
  });
  if (recordsByCid.size === 0) return null;
  const known = new Map<string, { hns: string[]; person: HistoryPerson }>();
  for (const [cid, records] of recordsByCid) {
    const [{ firstName, bornOn }] = records;
    const isOnePerson =
      records.length === 1 ||
      (firstName !== null &&
        bornOn !== null &&
        records.every((r) => r.firstName === firstName && r.bornOn === bornOn));
    if (isOnePerson) known.set(cid, { hns: records.map((r) => r.hn), person: { firstName, bornOn } });
  }
  const unclear: HistoryWoman[] = [...recordsByCid.keys()]
    .filter((cid) => !known.has(cid))
    .map((cid) => ({
      cid,
      visits: [],
      allergies: null,
      allergyNote: null,
      allergyWithheld: false,
      person: null,
    }));
  const hns = [...known.values()].flatMap((woman) => woman.hns);
  if (hns.length === 0) {
    const read = { diagnoses: true, allergies: true, spo2: true };
    return { women: unclear, complete: true, read };
  }
  const since = daysAgo(HISTORY_DAYS);

  const visits = await firstThatWorks(run, [
    visitsSql(hns, since, true),
    visitsSql(hns, since, false),
  ]);
  if (!visits) return null;
  const seen = await run(visitDiagnosesSql(hns, since)).catch(orNull);
  const admitted = await run(admissionDiagnosesSql(hns, since)).catch(orNull);
  const allergies = await firstThatWorks(run, [allergiesSql(hns, true), allergiesSql(hns, false)]);
  const notes = await run(allergyNotesSql(hns)).catch(orNull);

  const diagnosesRead =
    seen !== null &&
    admitted !== null &&
    Math.max(seen.length, admitted.length) < HISTORY_DIAGNOSIS_ROW_LIMIT;
  const diagnoses = byVisit([...(seen ?? []), ...(admitted ?? [])]);
  // A visit can come back twice if a joined table holds it twice.
  const once = new Map(visits.rows.map((row) => [strOrNull(row.vn), row]));
  const spo2Read = visits.index === 0;
  const visitsByHn = groupBy('hn', [...once.values()], (row) =>
    toVisit(row, diagnoses.get(strOrNull(row.vn) ?? '') ?? [], diagnosesRead && spo2Read),
  );
  const allergiesByHn = groupBy('hn', allergies?.rows ?? [], (row): HistoryAllergy | null => {
    const [agent, symptom] = [strOrNull(row.agent), strOrNull(row.symptom)];
    return agent || symptom ? { agent, symptom } : null;
  });
  const notesByHn = groupBy('hn', notes ?? [], (row) => strOrNull(row.drugallergy));
  /** An empty list says "none recorded", which takes both answers to know. */
  const allergiesOf = (own: string[]) => {
    const listed = own.flatMap((hn) => allergiesByHn.get(hn) ?? []);
    return allergies && (notes || listed.length > 0) ? listed : null;
  };
  return {
    women: [
      ...unclear,
      ...[...known].map(([cid, { hns: own, person }]) => ({
        cid,
        visits: own.flatMap((hn) => visitsByHn.get(hn) ?? []),
        ...shareableAllergies({
          allergies: allergiesOf(own),
          allergyNote: own.flatMap((hn) => notesByHn.get(hn) ?? []).join(', ') || null,
        }),
        person,
      })),
    ],
    complete: visits.rows.length < HISTORY_VISIT_ROW_LIMIT,
    read: {
      diagnoses: diagnosesRead,
      allergies: allergies !== null && notes !== null,
      spo2: spo2Read,
    },
  };
}

export interface HistorySent {
  women: number;
  visits: number;
  complete: boolean;
}

/** Halves the group while its visits do not all fit in one answer, or the
 *  oldest would be missing without anyone knowing. */
async function pullWhole(run: HosxpRunner, cids: string[]): Promise<HealthHistorySection[] | null> {
  const section = await pullHealthHistory(run, cids);
  if (!section) return null;
  if (section.complete || cids.length < 2) return [section];
  const middle = Math.ceil(cids.length / 2);
  const first = await pullWhole(run, cids.slice(0, middle));
  const second = first && (await pullWhole(run, cids.slice(middle)));
  return second && [...first, ...second];
}

/**
 * Pulls and sends the history in small requests of their own: it is large and
 * changes slowly. Null when the hospital could not answer. A refused request
 * does not keep the other women waiting; it is thrown at the end.
 */
export async function sendHealthHistory(
  run: HosxpRunner,
  cids: readonly string[],
  post: (section: HealthHistorySection) => Promise<void>,
): Promise<HistorySent | null> {
  const sent: HistorySent = { women: 0, visits: 0, complete: true };
  const refused: unknown[] = [];
  const women = [...new Set(cids)];
  for (let from = 0; from < women.length; from += HISTORY_WOMEN_PER_REQUEST) {
    const sections = await pullWhole(run, women.slice(from, from + HISTORY_WOMEN_PER_REQUEST));
    if (!sections) return null;
    for (const section of sections) {
      if (section.women.length === 0) continue;
      try {
        await post(section);
      } catch (err) {
        if (isAbort(err)) throw err;
        refused.push(err);
        continue;
      }
      sent.women += section.women.length;
      sent.visits += section.women.reduce((n, w) => n + w.visits.length, 0);
      sent.complete &&= section.complete;
    }
  }
  if (refused.length > 0) throw refused[0];
  return sent;
}

/**
 * Decides when to send, and runs one at a time. Nobody has to wait for it: the
 * next sync of the labour ward must not. A failure is only said in the console
 * and tried again sooner; its text may quote a query, so it is left out.
 */
export function historySchedule() {
  let nextAt = 0;
  let running = false;
  return async (send: () => Promise<HistorySent | null>): Promise<void> => {
    if (running || Date.now() < nextAt) return;
    running = true;
    let sent: HistorySent | null = null;
    let reason = 'HOSxP did not answer';
    try {
      sent = await send();
    } catch (err) {
      reason = err instanceof Error ? err.name : 'refused';
    }
    running = false;
    nextAt = Date.now() + (sent ? HISTORY_PULL_INTERVAL_MS : HISTORY_RETRY_MS);
    if (!sent) console.warn(`[health-history] not sent (${reason}); trying again later`);
  };
}
