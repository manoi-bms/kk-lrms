// Where the women on the ANC register live, counted by sub-district.
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { DatabaseAdapter } from '@/db/adapter';
import { encrypt, generateKey } from '@/lib/encryption';
import { getAncBoardCounts, listJourneys } from '@/services/journey-list';
import { getPregnancyMap } from '@/services/pregnancy-map';
import { createTestDb } from '../../helpers/testDb';

const HOSP = 'hosp-map';
const daysFromNow = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString();

interface Seed {
  address?: [string | null, string | null, string | null];
  risk?: string;
  nationality?: [string, string] | null;
  edc?: string;
  stage?: string;
}

describe('where pregnant women live', () => {
  let db: DatabaseAdapter;
  let seq = 0;

  beforeAll(() => {
    process.env.ENCRYPTION_KEY = process.env.ENCRYPTION_KEY ?? generateKey();
  });

  beforeEach(async () => {
    db = await createTestDb();
    const now = new Date().toISOString();
    await db.execute(
      `INSERT INTO hospitals (id, hcode, name, level, is_active, connection_status, created_at, updated_at)
       VALUES (?, '99901', 'รพ.ทดสอบ', 'F1', true, 'ONLINE', ?, ?)`,
      [HOSP, now, now],
    );
    // Area names are reference data: the shared test database keeps them.
    for (const [code, name] of [
      ['40', 'ขอนแก่น'],
      ['36', 'ชัยภูมิ'],
    ])
      await db.execute(`INSERT INTO provinces (province_code, province_name) VALUES (?, ?)
         ON CONFLICT DO NOTHING`, [code, name]);
    for (const [code, name] of [
      ['4001', 'เมืองขอนแก่น'],
      ['4004', 'หนองเรือ'],
    ])
      await db.execute(
        `INSERT INTO districts (district_code, district_name, province_code) VALUES (?, ?, '40')
         ON CONFLICT DO NOTHING`,
        [code, name],
      );
    for (const [code, name] of [
      ['400101', 'ในเมือง'],
      ['400402', 'บ้านเม็ง'],
    ])
      await db.execute(
        `INSERT INTO tambons (tambon_code, tambon_name, district_code) VALUES (?, ?, ?)
         ON CONFLICT DO NOTHING`,
        [code, name, code.slice(0, 4)],
      );
  });

  afterEach(async () => {
    await db.close();
  });

  async function add({ address = ['40', '01', '01'], ...seed }: Seed = {}): Promise<void> {
    seq += 1;
    const now = new Date().toISOString();
    await db.execute(
      `INSERT INTO maternal_journeys
         (id, hospital_id, current_hospital_id, hn, name, cid, cid_hash, age, gravida, para, edc,
          care_stage, anc_risk_level, anc_visit_count, changwat_code, amphur_code, tambon_code,
          nationality_code, nationality_name, registered_at, stage_changed_at, synced_at,
          created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, 'x', ?, 28, 1, 0, ?, ?, ?, 0, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        `map-${seq}`,
        HOSP,
        HOSP,
        `HN${seq}`,
        encrypt(`Test ${seq}`, process.env.ENCRYPTION_KEY!),
        `hash-${seq}`,
        seed.edc ?? daysFromNow(60),
        seed.stage ?? 'PREGNANCY',
        seed.risk ?? 'LOW',
        ...address,
        seed.nationality?.[0] ?? null,
        seed.nationality?.[1] ?? null,
        now,
        now,
        now,
        now,
        now,
      ],
    );
  }

  it('counts women by sub-district, busiest first, with names and high-risk counts', async () => {
    await add();
    await add({ address: ['40', '04', '02'], risk: 'HR3' });
    await add({ address: ['40', '04', '02'] });
    const map = await getPregnancyMap(db, '40');
    expect(map.areas).toEqual([
      { code: '400402', name: 'บ้านเม็ง', districtName: 'หนองเรือ', total: 2, hr3: 1, foreign: 0 },
      {
        code: '400101',
        name: 'ในเมือง',
        districtName: 'เมืองขอนแก่น',
        total: 1,
        hr3: 0,
        foreign: 0,
      },
    ]);
  });

  it('accounts for every woman on the register: in the province, outside it, or unknown', async () => {
    await add();
    await add({ address: ['36', '01', '01'] });
    await add({ address: [null, null, null] });
    await add({ address: ['40', '01', null] });
    await add({ address: ['40', '99', '99'] }); // no such sub-district
    await add({ stage: 'DELIVERED' });
    await add({ edc: daysFromNow(-90) }); // dropped from the register
    const map = await getPregnancyMap(db, '40');
    expect(map.outside).toEqual([{ code: '36', name: 'ชัยภูมิ', total: 1 }]);
    expect(map.unknown).toBe(3);
    expect(map.total).toBe(5);
    expect(map.total).toBe((await getAncBoardCounts(db)).risk.total);
  });

  it('never counts a woman with no nationality recorded as Thai', async () => {
    await add({ nationality: ['099', 'ไทย'] });
    await add({ nationality: ['099', 'ไทย'] });
    await add({ nationality: ['056', 'ลาว'] });
    await add({ nationality: null });
    const map = await getPregnancyMap(db, '40');
    expect(map.nationalities).toEqual([
      { code: '099', name: 'ไทย', total: 2 },
      { code: '056', name: 'ลาว', total: 1 },
      { code: null, name: 'ไม่มีข้อมูลสัญชาติ', total: 1 },
    ]);
    expect(map.areas[0].foreign).toBe(1);
  });

  describe('the register opened from the map', () => {
    const found = async (filters: object) =>
      (await listJourneys(db, { stage: 'PREGNANCY', ...filters })).pagination.total;

    it('lists the women of a province, a district or a sub-district', async () => {
      await add();
      await add({ address: ['40', '04', '02'] });
      await add({ address: ['36', '01', '01'] });
      expect(await found({ area: '40' })).toBe(2);
      expect(await found({ area: '4004' })).toBe(1);
      expect(await found({ area: '400101' })).toBe(1);
      expect(await found({ area: '36' })).toBe(1);
    });

    it('names the place it was narrowed to', async () => {
      expect((await listJourneys(db, { area: '400101' })).areaName).toMatch(/^ต\..+ อ\..+ จ\.ขอนแก่น$/);
      expect((await listJourneys(db, { area: '40' })).areaName).toBe('จ.ขอนแก่น');
      expect((await listJourneys(db, {})).areaName).toBeNull();
    });

    it('counts the same women above the list as in it', async () => {
      await add({ risk: 'HR3', edc: daysFromNow(3) });
      await add({ nationality: ['056', 'ลาว'] });
      await add({ address: ['40', '04', '02'], risk: 'HR3', edc: daysFromNow(3) });
      const here = await listJourneys(db, { stage: 'PREGNANCY', area: '400101' });
      expect(here.pagination.total).toBe(2);
      expect(here.counts).toMatchObject({ total: 2, hr3: 1 });
      expect(here.opsCounts?.dueSoon).toBe(1);
      expect(here.hospitalCounts).toEqual([expect.objectContaining({ count: 2 })]);
      const lao = await listJourneys(db, { stage: 'PREGNANCY', nationality: '056' });
      expect(lao.counts?.total).toBe(1);
      expect(lao.opsCounts?.dueSoon).toBe(0);
    });

    it('keeps the watch and screening figures to the same women', async () => {
      for (let i = 0; i < 3; i++) await add();
      await add({ address: ['40', '04', '02'] });
      const all = await listJourneys(db, { stage: 'PREGNANCY' });
      const here = await listJourneys(db, { stage: 'PREGNANCY', area: '400402' });
      expect(all.screeningCounts?.glucoseUntested).toBe(4);
      expect(here.screeningCounts?.glucoseUntested).toBe(1);
    });

    it('shows nobody, not everybody, for an area it cannot read', async () => {
      await add();
      expect(await found({ area: "40' OR 1=1" })).toBe(0);
    });

    it('lists by nationality, keeping "not recorded" apart from both', async () => {
      await add({ nationality: ['099', 'ไทย'] });
      await add({ nationality: ['056', 'ลาว'] });
      await add({ nationality: ['048', 'พม่า'] });
      await add({ nationality: null });
      expect(await found({ nationality: 'thai' })).toBe(1);
      expect(await found({ nationality: 'foreign' })).toBe(2);
      expect(await found({ nationality: 'unknown' })).toBe(1);
      expect(await found({ nationality: '056' })).toBe(1);
      expect(await found({ nationality: 'x' })).toBe(0);
    });

    it('gives each row her nationality', async () => {
      await add({ nationality: ['056', 'ลาว'] });
      const { journeys } = await listJourneys(db, { stage: 'PREGNANCY' });
      expect(journeys[0].nationality).toEqual({ code: '056', name: 'ลาว' });
    });
  });
});
