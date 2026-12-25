// Earlier visits and drug allergies sent by hospital browsers →
// cached_health_visits and cached_health_profiles.
import { randomUUID } from 'crypto';
import type { DatabaseAdapter } from '@/db/adapter';
import { HISTORY_DAYS, isPrivateText, isShareableDiagnosis } from '@/config/health-history';
import { plausibleBp, plausibleVital, type VitalName } from '@/config/vital-plausibility';
import { hashCid, isValidCid13 } from '@/lib/cid';
import { decrypt, encrypt, getEncryptionKey, keyedContentHash } from '@/lib/encryption';
import {
  HISTORY_WOMEN_PER_REQUEST,
  shareableAllergies,
  type HealthHistorySection,
  type HistoryAllergy,
  type HistoryDiagnosis,
  type HistoryPerson,
  type HistoryVisit,
  type HistoryWoman,
} from '@/lib/health-history-pull';
import { isPlausibleEventDate } from '@/lib/hosxp-date';
import { isPlainId } from '@/lib/hosxp-query';
import { isSamePerson } from '@/services/history-identity';
import { isDataBlocked, lockForPush } from '@/services/sync/data-block';

const MAX_VISITS_PER_WOMAN = 1000;
const MAX_PER_VISIT = 50;
const MAX_TEXT = 300;
/** A drug cut off the end of the note would go unnoticed. */
const MAX_NOTE = 4000;

type Raw = Record<string, unknown>;
const isRecord = (v: unknown): v is Raw => typeof v === 'object' && v !== null;
const text = (v: unknown, max = MAX_TEXT): string | null =>
  typeof v === 'string' && v.trim() !== '' ? v.trim().slice(0, max) : null;
const plainId = (v: unknown): string | null => (typeof v === 'string' && isPlainId(v) ? v : null);
const list = (v: unknown, max: number): unknown[] => (Array.isArray(v) ? v.slice(0, max) : []);

function parseDiagnosis(raw: unknown): HistoryDiagnosis[] {
  if (!isRecord(raw)) return [];
  const code = text(raw.code, 10);
  // Checked again here: an old or altered browser may not have held it back.
  const name = text(raw.name) ?? code;
  if (!code || !name || !isShareableDiagnosis(code) || isPrivateText(name)) return [];
  return [{ code, name }];
}

function parseVisit(raw: unknown): HistoryVisit[] {
  if (!isRecord(raw)) return [];
  const visitNo = plainId(raw.visitNo);
  const { visitedAt, kind, dischargedOn } = raw;
  if (!visitNo || typeof visitedAt !== 'string' || !isPlausibleEventDate(visitedAt)) return [];
  const real = (name: VitalName) =>
    typeof raw[name] === 'number' ? plausibleVital(name, raw[name]) : null;
  const whole = (name: VitalName) => {
    const value = real(name);
    return value === null ? null : Math.round(value);
  };
  return [
    {
      visitNo,
      an: plainId(raw.an),
      kind: kind === 'er' || kind === 'ipd' ? kind : 'opd',
      visitedAt: new Date(visitedAt).toISOString(),
      dischargedOn:
        typeof dischargedOn === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(dischargedOn)
          ? dischargedOn
          : null,
      ...plausibleBp(whole('sbp'), whole('dbp')),
      pulse: whole('pulse'),
      respiratoryRate: whole('respiratoryRate'),
      temperature: real('temperature'),
      spo2: whole('spo2'),
      weightKg: real('weightKg'),
      diagnoses: list(raw.diagnoses, MAX_PER_VISIT).flatMap(parseDiagnosis),
    },
  ];
}

function parseAllergy(raw: unknown): HistoryAllergy[] {
  if (!isRecord(raw)) return [];
  const [agent, symptom] = [text(raw.agent), text(raw.symptom)];
  return agent || symptom ? [{ agent, symptom }] : [];
}

function parsePerson(raw: unknown): HistoryPerson | null {
  if (!isRecord(raw)) return null;
  const { bornOn } = raw;
  return {
    firstName: text(raw.firstName),
    bornOn: typeof bornOn === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(bornOn) ? bornOn : null,
  };
}

function parseWoman(raw: unknown): HistoryWoman[] {
  if (!isRecord(raw) || !isValidCid13(raw.cid)) return [];
  const person = parsePerson(raw.person);
  // It may be of someone else: nothing in it is kept, whatever was sent.
  const { allergies: sent, allergyNote, visits } = person ? raw : {};
  const allergies = shareableAllergies({
    allergies: Array.isArray(sent) ? sent.slice(0, MAX_PER_VISIT).flatMap(parseAllergy) : null,
    allergyNote: text(allergyNote, MAX_NOTE),
  });
  return [
    {
      cid: raw.cid,
      visits: list(visits, MAX_VISITS_PER_WOMAN).flatMap(parseVisit),
      ...allergies,
      allergyWithheld: allergies.allergyWithheld || raw.allergyWithheld === true,
      person,
    },
  ];
}

/** The section crosses a trust boundary: keep only what is usable. */
export function parseHealthHistory(raw: unknown): HealthHistorySection | null {
  if (!isRecord(raw) || !Array.isArray(raw.women)) return null;
  if (raw.women.length > HISTORY_WOMEN_PER_REQUEST) return null;
  const read = isRecord(raw.read) ? raw.read : {};
  return {
    women: raw.women.flatMap(parseWoman),
    complete: raw.complete === true,
    read: {
      diagnoses: read.diagnoses === true,
      allergies: read.allergies === true,
      spo2: read.spo2 === true,
    },
  };
}

const VISIT_COLUMNS = [
  'hospital_id',
  'visit_no',
  'cid_hash',
  'an',
  'kind',
  'visited_at',
  'discharged_on',
  'sbp',
  'dbp',
  'pulse',
  'respiratory_rate',
  'temperature',
  'spo2',
  'weight_kg',
  'diagnoses',
  'content_hash',
  'synced_at',
] as const;
const ROWS_PER_INSERT = 200;

interface StoredVisit {
  id: string;
  visit_no: string;
  content_hash: string;
  spo2: number | null;
  diagnoses: string | null;
}

export interface PersistHistoryResult {
  /** Visits added or changed. */
  written: number;
  removed: number;
  /** Women in the push whom no hospital here follows; nothing of theirs is kept. */
  unknown: number;
}

const marks = (values: readonly unknown[]) => values.map(() => '?').join(', ');

async function followedHashes(db: DatabaseAdapter, hashes: string[]): Promise<Set<string>> {
  const rows = await db.query<{ cid_hash: string }>(
    `SELECT cid_hash FROM maternal_journeys WHERE cid_hash IN (${marks(hashes)})
     UNION
     SELECT cid_hash FROM cached_patients WHERE cid_hash IN (${marks(hashes)})`,
    [...hashes, ...hashes],
  );
  return new Set(rows.map((r) => r.cid_hash));
}

/** What could not be read this time keeps the value it had. */
function withKept(
  visit: HistoryVisit,
  old: StoredVisit | undefined,
  read: HealthHistorySection['read'],
  encryptionKey: string,
): HistoryVisit {
  if (!old) return visit;
  return {
    ...visit,
    spo2: visit.spo2 ?? (read.spo2 ? null : old.spo2),
    diagnoses:
      read.diagnoses || !old.diagnoses
        ? visit.diagnoses
        : (JSON.parse(decrypt(old.diagnoses, encryptionKey)) as HistoryDiagnosis[]),
  };
}

/** Writes only what changed; see persistHealthHistory for removals. */
async function persistVisits(
  tx: DatabaseAdapter,
  hospitalId: string,
  section: HealthHistorySection,
  women: ReadonlyMap<string, HistoryWoman>,
  now: string,
): Promise<{ written: number; removed: number }> {
  const encryptionKey = getEncryptionKey();
  const stored = await tx.query<StoredVisit>(
    `SELECT id, visit_no, content_hash, spo2, diagnoses
       FROM cached_health_visits WHERE hospital_id = ? AND cid_hash IN (${marks([...women])})`,
    [hospitalId, ...women.keys()],
  );
  const storedByNo = new Map(stored.map((s) => [s.visit_no, s]));
  const incoming = new Set<string>();
  const changed: unknown[][] = [];
  for (const [cidHash, woman] of women) {
    for (const sent of woman.visits) {
      if (incoming.has(sent.visitNo)) continue;
      incoming.add(sent.visitNo);
      const old = storedByNo.get(sent.visitNo);
      const v = withKept(sent, old, section.read, encryptionKey);
      const contentHash = keyedContentHash(encryptionKey, 'health-visit-content-hash-v1', [
        cidHash,
        v,
      ]);
      if (old?.content_hash === contentHash) continue;
      const row: Record<(typeof VISIT_COLUMNS)[number], unknown> = {
        hospital_id: hospitalId,
        visit_no: v.visitNo,
        cid_hash: cidHash,
        an: v.an,
        kind: v.kind,
        visited_at: v.visitedAt,
        discharged_on: v.dischargedOn,
        sbp: v.sbp,
        dbp: v.dbp,
        pulse: v.pulse,
        respiratory_rate: v.respiratoryRate,
        temperature: v.temperature,
        spo2: v.spo2,
        weight_kg: v.weightKg,
        diagnoses:
          v.diagnoses.length > 0 ? encrypt(JSON.stringify(v.diagnoses), encryptionKey) : null,
        content_hash: contentHash,
        synced_at: now,
      };
      changed.push(VISIT_COLUMNS.map((c) => row[c]));
    }
  }
  for (let from = 0; from < changed.length; from += ROWS_PER_INSERT) {
    const rows = changed.slice(from, from + ROWS_PER_INSERT);
    await tx.execute(
      `INSERT INTO cached_health_visits (id, created_at, ${VISIT_COLUMNS.join(', ')})
       VALUES ${rows.map((row) => `(?, ?, ${marks(row)})`).join(', ')}
       ON CONFLICT (hospital_id, visit_no) DO UPDATE SET
         ${VISIT_COLUMNS.slice(2)
           .map((c) => `${c} = EXCLUDED.${c}`)
           .join(', ')}`,
      rows.flatMap((row) => [randomUUID(), now, ...row]),
    );
  }
  const gone = section.complete ? stored.filter((s) => !incoming.has(s.visit_no)) : [];
  if (gone.length > 0) {
    await tx.execute(
      `DELETE FROM cached_health_visits WHERE id IN (${marks(gone)})`,
      gone.map((s) => s.id),
    );
  }
  return { written: changed.length, removed: gone.length };
}

/** Drops what is kept of a woman who turned out to be, or may be, someone else:
 *  a hospital corrected whose citizen ID it is, or has two people under it. */
async function forgetOthers(
  tx: DatabaseAdapter,
  hospitalId: string,
  women: ReadonlyMap<string, HistoryWoman>,
): Promise<number> {
  const encryptionKey = getEncryptionKey();
  const identity = ({ firstName, bornOn }: HistoryPerson) => ({ name: firstName, bornOn });
  const kept = await tx.query<{ cid_hash: string; person: string | null }>(
    `SELECT cid_hash, person FROM cached_health_profiles
      WHERE hospital_id = ? AND cid_hash IN (${marks([...women])})`,
    [hospitalId, ...women.keys()],
  );
  const others = kept
    .filter(({ cid_hash, person: before }) => {
      const now = women.get(cid_hash)!.person;
      if (!before || !now) return true;
      const old = JSON.parse(decrypt(before, encryptionKey)) as HistoryPerson;
      return !isSamePerson(identity(old), identity(now));
    })
    .map((row) => row.cid_hash);
  if (others.length === 0) return 0;
  const those = `WHERE hospital_id = ? AND cid_hash IN (${marks(others)})`;
  await tx.execute(`DELETE FROM cached_health_profiles ${those}`, [hospitalId, ...others]);
  const visits = await tx.query(`DELETE FROM cached_health_visits ${those} RETURNING id`, [
    hospitalId,
    ...others,
  ]);
  return visits.length;
}

/** One row per woman even when nothing is recorded: it says she was asked about. */
async function persistProfiles(
  tx: DatabaseAdapter,
  hospitalId: string,
  women: ReadonlyMap<string, HistoryWoman>,
  read: HealthHistorySection['read'],
  now: string,
): Promise<void> {
  const encryptionKey = getEncryptionKey();
  const secret = (value: unknown) =>
    value === null ? null : encrypt(JSON.stringify(value), encryptionKey);
  const rows = [...women].map(([cidHash, w]) => [
    randomUUID(),
    now,
    hospitalId,
    cidHash,
    secret(w.allergies),
    secret(w.allergyNote),
    w.allergyWithheld,
    read.diagnoses && w.person !== null,
    secret(w.person),
    now,
  ]);
  // What could not be read this time keeps the value it had.
  const update = read.allergies
    ? `allergies = EXCLUDED.allergies,
       allergy_note = EXCLUDED.allergy_note,
       allergy_withheld = EXCLUDED.allergy_withheld`
    : `allergies = COALESCE(EXCLUDED.allergies, cached_health_profiles.allergies),
       allergy_note = COALESCE(EXCLUDED.allergy_note, cached_health_profiles.allergy_note),
       allergy_withheld = EXCLUDED.allergy_withheld OR cached_health_profiles.allergy_withheld`;
  await tx.execute(
    `INSERT INTO cached_health_profiles
       (id, created_at, hospital_id, cid_hash, allergies, allergy_note, allergy_withheld,
        diagnoses_read, person, synced_at)
     VALUES ${rows.map((row) => `(${marks(row)})`).join(', ')}
     ON CONFLICT (hospital_id, cid_hash) DO UPDATE SET
       ${update},
       diagnoses_read = EXCLUDED.diagnoses_read,
       person = EXCLUDED.person,
       synced_at = EXCLUDED.synced_at`,
    rows.flat(),
  );
}

/**
 * After a complete pull, a visit the hospital no longer returns is deleted here
 * too: it was removed, or marked as protected, there. Null when the hospital's
 * data was erased or judged unreliable, also while this was on its way.
 */
export async function persistHealthHistory(
  db: DatabaseAdapter,
  hospitalId: string,
  section: HealthHistorySection,
): Promise<PersistHistoryResult | null> {
  const sent = new Map(section.women.map((w) => [hashCid(w.cid), w]));
  if (sent.size === 0) return { written: 0, removed: 0, unknown: 0 };
  const followed = await followedHashes(db, [...sent.keys()]);
  const women = new Map([...sent].filter(([hash]) => followed.has(hash)));
  const unknown = sent.size - women.size;
  if (women.size === 0) return { written: 0, removed: 0, unknown };
  const now = new Date().toISOString();
  const visits = await db.transaction(async (tx) => {
    await lockForPush(tx, hospitalId);
    if (await isDataBlocked(tx, hospitalId)) return null;
    const forgotten = await forgetOthers(tx, hospitalId, women);
    const done = await persistVisits(tx, hospitalId, section, women, now);
    await persistProfiles(tx, hospitalId, women, section.read, now);
    // A visit falls out of the two years also when nobody asks about her any more.
    await tx.execute(
      'DELETE FROM cached_health_visits WHERE hospital_id = ? AND visited_at < ?',
      [hospitalId, new Date(Date.now() - HISTORY_DAYS * 86_400_000).toISOString()],
    );
    return { ...done, removed: done.removed + forgotten };
  });
  return visits && { ...visits, unknown };
}

const HISTORY_TABLES = ['cached_health_visits', 'cached_health_profiles'] as const;

/** Call after deleting pregnancies or patients: history is kept by woman, so
 *  nothing else would remove it. */
export async function removeUnfollowedHistory(tx: DatabaseAdapter): Promise<void> {
  for (const table of HISTORY_TABLES) {
    await tx.execute(
      `DELETE FROM ${table} t
        WHERE NOT EXISTS (SELECT 1 FROM maternal_journeys mj WHERE mj.cid_hash = t.cid_hash)
          AND NOT EXISTS (SELECT 1 FROM cached_patients cp WHERE cp.cid_hash = t.cid_hash)`,
    );
  }
}

export async function removeHistoryOfHospital(
  tx: DatabaseAdapter,
  hospitalId: string,
): Promise<void> {
  for (const table of HISTORY_TABLES) {
    await tx.execute(`DELETE FROM ${table} WHERE hospital_id = ?`, [hospitalId]);
  }
}
