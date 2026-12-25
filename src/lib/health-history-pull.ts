// Earlier visits, their diagnoses and drug allergies of the women a hospital is
// following, so a consulting doctor sees more than this admission. Runs in the
// hospital's browser.
//
// What never leaves the hospital: visits HOSxP marks as protected, sensitive
// diagnoses (see src/config/health-history.ts), free text, and which clinic a
// visit was to. Nothing says that something was left out of a visit.
import { HISTORY_DAYS, isPrivateText, isShareableDiagnosis } from '@/config/health-history';
import { plausibleBp, plausibleVital, type VitalName } from '@/config/vital-plausibility';
import { normalizeHosxpDate } from '@/lib/hosxp-date';
import {
  inList,
  isPlainId,
  orNull,
  thaiTime,
  type HosxpRow,
  type HosxpRunner,
} from '@/lib/hosxp-query';
import { numOrNull, strOrNull } from '@/lib/hosxp-row';

export interface HistoryPatient {
  /** Null for a woman the hospital has no patient record for. */
  hn: string | null;
  cid: string;
}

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
}

export interface HealthHistorySection {
  women: HistoryWoman[];
  /** Every visit of these women was read, so one missing here is gone there. */
  complete: boolean;
  /** What this HOSxP could answer. */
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

/** `diagnoses` is null when they could not be read this time. */
function toVisit(row: HosxpRow, diagnoses: HistoryDiagnosis[] | null): HistoryVisit | null {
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
    diagnoses: diagnoses ?? [],
  };
  const saysSomething =
    kind === 'ipd' || diagnoses?.length !== 0 || READINGS.some((name) => visit[name] !== null);
  return saysSomething ? visit : null;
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

function groupByHn<T>(rows: HosxpRow[], read: (row: HosxpRow) => T | null): Map<string, T[]> {
  const groups = new Map<string, T[]>();
  for (const row of rows) {
    const hn = strOrNull(row.hn);
    const value = read(row);
    if (hn && value !== null) groups.set(hn, [...(groups.get(hn) ?? []), value]);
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

/** Some women are registered twice at one hospital: two HNs, one citizen ID. */
function groupHns(patients: readonly HistoryPatient[]): Map<string, string[]> {
  const byCid = new Map<string, string[]>();
  for (const { hn, cid } of patients) {
    const own = byCid.get(cid) ?? [];
    if (hn !== null && isPlainId(hn) && !own.includes(hn)) byCid.set(cid, [...own, hn]);
  }
  return byCid;
}

type AllergyRecord = Pick<HistoryWoman, 'allergies' | 'allergyNote' | 'allergyWithheld'>;

/** Leaves out the entries whose words would reveal a sensitive diagnosis. */
export function shareableAllergies({
  allergies,
  allergyNote,
}: Omit<AllergyRecord, 'allergyWithheld'>): AllergyRecord {
  const shared = allergies?.filter((a) => !isPrivateText(`${a.agent ?? ''} ${a.symptom ?? ''}`));
  const noteHeld = allergyNote !== null && isPrivateText(allergyNote);
  return {
    allergies: shared ?? null,
    allergyNote: noteHeld ? null : allergyNote,
    allergyWithheld: noteHeld || (shared?.length ?? 0) < (allergies?.length ?? 0),
  };
}

/** One batch, at most HISTORY_WOMEN_PER_REQUEST women. Null when there is nobody
 *  to ask about or visits could not be read. */
export async function pullHealthHistory(
  run: HosxpRunner,
  patients: readonly HistoryPatient[],
): Promise<HealthHistorySection | null> {
  const hnsByCid = groupHns(patients);
  const hns = [...hnsByCid.values()].flat();
  if (hns.length === 0) return null;
  const since = new Date(Date.now() - HISTORY_DAYS * 86_400_000).toISOString().slice(0, 10);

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
  const visitsByHn = groupByHn([...once.values()], (row) =>
    toVisit(row, diagnoses.get(strOrNull(row.vn) ?? '') ?? (diagnosesRead ? [] : null)),
  );
  const allergiesByHn = groupByHn(allergies?.rows ?? [], (row): HistoryAllergy | null => {
    const [agent, symptom] = [strOrNull(row.agent), strOrNull(row.symptom)];
    return agent || symptom ? { agent, symptom } : null;
  });
  const notesByHn = groupByHn(notes ?? [], (row) => strOrNull(row.drugallergy));
  return {
    women: [...hnsByCid].map(([cid, own]) => ({
      cid,
      visits: own.flatMap((hn) => visitsByHn.get(hn) ?? []),
      ...shareableAllergies({
        allergies: allergies ? own.flatMap((hn) => allergiesByHn.get(hn) ?? []) : null,
        allergyNote: own.flatMap((hn) => notesByHn.get(hn) ?? []).join(', ') || null,
      }),
    })),
    complete: visits.rows.length < HISTORY_VISIT_ROW_LIMIT,
    read: { diagnoses: diagnosesRead, allergies: allergies !== null, spo2: visits.index === 0 },
  };
}

export interface HistorySent {
  women: number;
  visits: number;
  complete: boolean;
}

/**
 * Pulls and sends the history in small requests of their own. It is large and
 * changes slowly, so it must never delay or break the main push. Throws when a
 * request is refused; what was sent before that is kept.
 */
export async function sendHealthHistory(
  run: HosxpRunner,
  patients: readonly HistoryPatient[],
  post: (section: HealthHistorySection) => Promise<void>,
): Promise<HistorySent | null> {
  const sent: HistorySent = { women: 0, visits: 0, complete: true };
  // By woman, not by HN: the server takes one request as all of her visits here.
  const women = [...groupHns(patients)].map(([cid, hns]) => hns.map((hn) => ({ hn, cid })));
  for (let from = 0; from < women.length; from += HISTORY_WOMEN_PER_REQUEST) {
    const batch = women.slice(from, from + HISTORY_WOMEN_PER_REQUEST).flat();
    const section = await pullHealthHistory(run, batch);
    if (!section) return null;
    await post(section);
    sent.women += section.women.length;
    sent.visits += section.women.reduce((n, w) => n + w.visits.length, 0);
    sent.complete &&= section.complete;
  }
  return sent;
}
