// Diabetes and Down syndrome screening read from the database: her own page,
// the board's lists and the dashboard counts all come from here.
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { randomUUID } from 'crypto';
import type { DatabaseAdapter } from '@/db/adapter';
import { ancClassifyingLabel } from '@/config/anc-classifying-canon';
import { encrypt, generateKey, getEncryptionKey } from '@/lib/encryption';
import { readJourneyListForHospital } from '@/services/journey-access';
import { listJourneys } from '@/services/journey-list';
import {
  getScreeningOverview,
  loadRegistryScreening,
  tryJourneyScreening,
} from '@/services/pregnancy-screening';
import { createTestDb } from '../../helpers/testDb';

const NOW = new Date('2026-12-24T09:00:00Z');
const HOME = '11111111-1111-4111-8111-111111111111';
const OTHER = '22222222-2222-4222-8222-222222222222';
const day = (ahead: number) => new Date(NOW.getTime() + ahead * 86_400_000).toISOString();
/** Due date of a woman who is `weeks` along today. */
const edcAt = (weeks: number) => day((40 - weeks) * 7);

let db: DatabaseAdapter;
let seq = 0;

async function insert(table: string, row: Record<string, unknown>): Promise<string> {
  const full: Record<string, unknown> = { id: randomUUID(), created_at: day(-100), ...row };
  const keys = Object.keys(full);
  await db.execute(
    `INSERT INTO ${table} (${keys.join(', ')}) VALUES (${keys.map(() => '?').join(', ')})`,
    Object.values(full),
  );
  return full.id as string;
}

const journey = (weeks = 30, over: Record<string, unknown> = {}) =>
  insert('maternal_journeys', {
    hospital_id: HOME,
    current_hospital_id: HOME,
    hn: `HN${++seq}`,
    name: 'enc',
    cid: 'enc',
    cid_hash: `hash-${seq}`,
    age: 28,
    gravida: 2,
    para: 0,
    care_stage: 'PREGNANCY',
    edc: edcAt(weeks),
    last_anc_date: day(-10),
    ga_weeks: weeks,
    registered_at: day(-100),
    stage_changed_at: day(-100),
    synced_at: NOW.toISOString(),
    updated_at: NOW.toISOString(),
    ...over,
  });

const lab = (journeyId: string, test: string, daysAgo: number, over: Record<string, unknown>) =>
  insert('cached_anc_lab_results', {
    journey_id: journeyId,
    hospital_id: HOME,
    source: 'lab_order',
    source_key: randomUUID(),
    canonical_test: test,
    result_date: day(-daysAgo),
    content_hash: 'hash',
    synced_at: NOW.toISOString(),
    ...over,
  });
const sugar = (id: string, test: string, value: number | null, daysAgo = 14) =>
  lab(id, test, daysAgo, { numeric_value: value });
const down = (id: string, test: string, text: string) =>
  lab(id, test, 60, { raw_result: encrypt(text, getEncryptionKey()) });

const risk = (journeyId: string, rules: string[]) =>
  insert('cached_anc_risks', {
    journey_id: journeyId,
    risk_level: 'HR2',
    triggered_rules: JSON.stringify(rules),
    risk_factors: '[]',
    screened_at: day(-1),
  });

const screen = async (id: string) => (await loadRegistryScreening(db, NOW)).get(id);

beforeAll(() => {
  process.env.ENCRYPTION_KEY = generateKey();
});

beforeEach(async () => {
  db = await createTestDb();
  for (const [id, hcode] of [
    [HOME, '99901'],
    [OTHER, '99902'],
  ]) {
    await insert('hospitals', {
      id,
      hcode,
      name: `รพ.${hcode}`,
      level: 'M2',
      is_active: true,
      connection_status: 'UNKNOWN',
      updated_at: NOW.toISOString(),
    });
  }
});

describe('what is read', () => {
  it('her sugar tests, with the week each was taken', async () => {
    const id = await journey(30);
    await sugar(id, 'GST', 152, 28);
    expect((await screen(id))?.glucose).toMatchObject({
      status: 'needs_ogtt',
      gct: { value: 152, week: 26, date: '2026-11-26' },
    });
    for (const [test, value] of [
      ['OGTT_FASTING', 96],
      ['OGTT_1H', 190],
      ['OGTT_2H', 150],
      ['OGTT_3H', 120],
    ] as const) {
      await sugar(id, test, value);
    }
    expect((await screen(id))?.glucose).toMatchObject({
      status: 'diabetes',
      ogtt: { raised: ['fasting', 'h1'], week: 28 },
    });
  });

  it('leaves out a test from before this pregnancy, and one with no number', async () => {
    const id = await journey(12);
    await sugar(id, 'GST', 250, 300);
    await sugar(id, 'GST', null, 3);
    expect((await screen(id))?.glucose).toMatchObject({ status: 'not_due', gct: null });
  });

  it('her risk factors, from the form, her visits and her own record', async () => {
    const id = await journey(14, { age: 36, gdm_risk_factors_json: JSON.stringify(['pcos']) });
    await risk(id, [ancClassifyingLabel(4), 'เสี่ยงเบาหวาน ตรวจ GCT ครั้งแรก']);
    for (const [i, urine] of ['+1', '+2'].entries()) {
      await insert('cached_anc_visits', {
        journey_id: id,
        visit_date: day(-30 + i),
        visit_number: i + 1,
        urine_glucose: urine,
        synced_at: NOW.toISOString(),
      });
    }
    expect((await screen(id))?.glucose).toMatchObject({
      status: 'needs_test',
      riskFactors: [
        'อายุ 35 ปีขึ้นไป',
        'เคยคลอดบุตรหนักเกิน 4 กก.',
        'PCOS',
        'พบน้ำตาลในปัสสาวะ',
        'โรงพยาบาลระบุรายการเสี่ยงเรื่องเบาหวาน',
      ],
    });
  });

  it('a Down result, which is stored only encrypted', async () => {
    const id = await journey(20);
    expect((await screen(id))?.down.status).toBe('no_result');
    await down(id, 'DOWN_NIPT', 'High risk');
    expect((await screen(id))?.down.status).toBe('high_risk');
  });

  it('a Down result that cannot be decrypted is unclear, not missing', async () => {
    const id = await journey(20);
    await lab(id, 'DOWN_NIPT', 60, { raw_result: 'not-ciphertext' });
    expect((await screen(id))?.down.status).toBe('unclear');
  });

  it('one woman the same way, also after the birth', async () => {
    const id = await journey(30, { care_stage: 'DELIVERED' });
    await sugar(id, 'GST', 210);
    expect((await tryJourneyScreening(db, id, NOW))?.glucose.status).toBe('diabetes');
    expect(await loadRegistryScreening(db, NOW)).toEqual(new Map());
  });

  it('gives null for one woman when the read fails', async () => {
    const id = await journey();
    const broken: DatabaseAdapter = Object.create(db);
    broken.query = () => Promise.reject(new Error('timeout'));
    expect(await tryJourneyScreening(broken, id, NOW)).toBeNull();
  });
});

describe('counts and lists', () => {
  /** One woman for each glucose answer the board has a list for. */
  async function register() {
    const high = await journey();
    await sugar(high, 'GST', 205);
    const open = await journey();
    await sugar(open, 'GST', 150);
    const partial = await journey();
    await sugar(partial, 'OGTT_1H', 190);
    const untested = await journey();
    const fine = await journey();
    await sugar(fine, 'GST', 110);
    return { high, open, partial, untested, fine };
  }

  /** As seen by the hospital that looks after them. */
  const listed = async (cohort: string, over = {}, hcode = '99901') => {
    const filters = { stage: 'PREGNANCY', cohort, ...over };
    const r = await readJourneyListForHospital(db, filters, hcode, NOW);
    return { ids: r.journeys.map((j) => j.id), total: r.pagination.total, r };
  };

  it('every number opens exactly the women it counts', async () => {
    const women = await register();
    const { ids, r } = await listed('glucose_high');
    expect(ids).toEqual([women.high]);
    expect((await listed('glucose_ogtt')).ids).toEqual([women.open]);
    expect((await listed('glucose_review')).ids).toEqual([women.partial]);
    expect((await listed('glucose_untested')).ids).toEqual([women.untested]);
    expect((await listed('down_untested')).total).toBe(5);
    expect(r.screeningCounts).toEqual({
      glucoseHigh: 1,
      glucoseOgtt: 1,
      glucoseReview: 1,
      glucoseUntested: 1,
      downHigh: 0,
      downUntested: 5,
    });
    expect(r.journeys[0].screening).toEqual({ glucose: 'diabetes', downHigh: false });
  });

  it('the dashboard counts the same women, and its parts add up to all of them', async () => {
    await register();
    const o = await getScreeningOverview(db, NOW);
    expect(o).toMatchObject({
      total: 5,
      glucose: { diabetes: 1, needs_ogtt: 1, needs_review: 1, needs_test: 1, clear: 1 },
      down: { none: 5, high: 0 },
    });
    const sum = (parts: object) => Object.values(parts).reduce((a: number, b: number) => a + b, 0);
    expect(sum(o.glucose)).toBe(o.total);
    expect(sum(o.down)).toBe(o.total);
  });

  it('counts follow the hospital filter', async () => {
    await register();
    const { r } = await listed('glucose_high', { hospitalId: OTHER });
    expect(r.screeningCounts).toMatchObject({ glucoseHigh: 0, downUntested: 0 });
  });

  it('another hospital sees the diabetes lists, and nothing about Down screening', async () => {
    const women = await register();
    const { ids, r } = await listed('glucose_high', {}, '99902');
    expect(ids).toEqual([women.high]);
    expect(r.screeningCounts).toMatchObject({ glucoseHigh: 1, downHigh: 0, downUntested: 0 });
    expect((await listed('down_untested', {}, '99902')).ids).toEqual([]);
  });

  // The list itself would say what the result was.
  it('lists a high-risk Down result only for the hospital that may read it', async () => {
    const id = await journey(20);
    await down(id, 'DOWN_NIPT', 'High risk');
    const seenBy = async (hcode: string | null) => {
      const filters = { stage: 'PREGNANCY', cohort: 'down_high' };
      const list = await readJourneyListForHospital(db, filters, hcode, NOW);
      const all = await readJourneyListForHospital(db, { stage: 'PREGNANCY' }, hcode, NOW);
      return [
        list.journeys.map((j) => j.id),
        list.screeningCounts?.downHigh,
        all.journeys[0].screening?.downHigh,
      ];
    };
    expect(await seenBy('99901')).toEqual([[id], 1, true]);
    expect(await seenBy('99902')).toEqual([[], 0, false]);
    expect(await seenBy(null)).toEqual([[], 0, false]);
    const unnamed = await listJourneys(db, { stage: 'PREGNANCY', cohort: 'down_high' }, NOW);
    expect(unnamed.journeys).toEqual([]);
  });

  it('opens the register without the screening, but not a list asked for by it', async () => {
    await journey();
    const broken: DatabaseAdapter = Object.create(db);
    broken.query = (sql: string, params?: unknown[]) =>
      sql.includes('cached_anc_lab_results')
        ? Promise.reject(new Error('timeout'))
        : db.query(sql, params);
    const all = await listJourneys(broken, { stage: 'PREGNANCY' }, NOW);
    expect(all.pagination.total).toBe(1);
    expect(all.screeningCounts).toBeUndefined();
    await expect(
      listJourneys(broken, { stage: 'PREGNANCY', cohort: 'glucose_high' }, NOW),
    ).rejects.toThrow('timeout');
  });
});
