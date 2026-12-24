// Antenatal visits a woman made elsewhere, as her own hospital recorded them in
// HOSxP, count toward her total. One day is one visit, whoever reports it.
import { describe, it, expect, beforeEach, afterEach, beforeAll } from 'vitest';
import { createTestDb } from '../../helpers/testDb';
import type { DatabaseAdapter } from '@/db/adapter';
import { toIsoDate } from '@/lib/dates';
import { generateKey } from '@/lib/encryption';
import { processAncWebhook, type WebhookAncPatient, type WebhookAncPayload } from '@/services/webhook';
import { getJourneyDetail } from '@/services/journey-list';
import type { SseManager } from '@/lib/sse';

const HOME = '00000000-0000-4000-8000-0000000000a1';
const OTHER = '00000000-0000-4000-8000-0000000000a2';
const sse = { broadcast(): void {} } as unknown as SseManager;

function patient(over: Partial<WebhookAncPatient> = {}): WebhookAncPatient {
  return {
    hn: 'HN-O1',
    name: 'นาง ทดสอบ ฝากที่อื่น',
    cid: '1100500090006',
    birthday: '1994-02-01',
    pregNo: 1,
    lmp: '2026-01-01',
    edc: '2026-10-08',
    ...over,
  } as WebhookAncPatient;
}

const visit = (date: string, n: number) => ({ date, visitNumber: n, gaWeeks: 20, bpSystolic: 118, bpDiastolic: 76 });
const elsewhere = (date: string, over: object = {}) => ({
  date,
  visitNumber: 1,
  hcode: '04001',
  hospitalName: 'รพ.สต.ทดสอบ',
  ...over,
});

describe('antenatal visits made at another facility', () => {
  let db: DatabaseAdapter;

  beforeAll(() => {
    process.env.ENCRYPTION_KEY = process.env.ENCRYPTION_KEY ?? generateKey();
  });

  beforeEach(async () => {
    db = await createTestDb();
    const now = new Date().toISOString();
    for (const [id, hcode, name] of [
      [HOME, '99903', 'รพ.ทดสอบ'],
      [OTHER, '99904', 'รพ.อีกแห่ง'],
    ]) {
      await db.execute(
        `INSERT INTO hospitals (id, hcode, name, level, is_active, connection_status, created_at, updated_at)
         VALUES (?, ?, ?, 'F1', true, 'ONLINE', ?, ?)`,
        [id, hcode, name, now, now],
      );
    }
  });

  afterEach(async () => {
    await db.close();
  });

  const push = (over: Partial<WebhookAncPatient>, hospitalId = HOME) =>
    processAncWebhook(
      db,
      hospitalId,
      {
        type: 'anc_data',
        hospitalCode: hospitalId === HOME ? '99903' : '99904',
        patients: [patient(over)],
      } as WebhookAncPayload,
      sse,
    );

  const summary = async () => {
    const [row] = await db.query<{ id: string; n: number; last: string | Date | null }>(
      `SELECT id, anc_visit_count AS n, last_anc_date AS last FROM maternal_journeys`,
    );
    return { id: row.id, count: row.n, last: toIsoDate(row.last) };
  };
  const visits = async () => (await getJourneyDetail(db, (await summary()).id))!.ancVisits;

  it('adds them to her total and to the date she was last seen', async () => {
    const r = await push({
      visits: [visit('2026-05-20', 3)],
      outsideVisits: [elsewhere('2026-03-05'), elsewhere('2026-06-10', { visitNumber: 2 })],
    });
    expect(await summary()).toMatchObject({ count: 3, last: '2026-06-10' });
    expect(r.outsideVisits).toBe(2);
  });

  it('counts them for a woman with no visit at her own hospital', async () => {
    await push({ outsideVisits: [elsewhere('2026-03-05')] });
    expect(await summary()).toMatchObject({ count: 1, last: '2026-03-05' });
  });

  it('says where the visit was and works out her weeks from the last period', async () => {
    await push({ visits: [visit('2026-05-20', 3)], outsideVisits: [elsewhere('2026-03-05')] });
    const [first, second] = await visits();
    expect(first).toMatchObject({
      recordedElsewhere: true,
      hospitalName: 'รพ.สต.ทดสอบ',
      hcode: '04001',
      gaWeeks: 9, // 63 days
      bpSystolic: null,
    });
    expect(second).toMatchObject({ recordedElsewhere: false, hospitalName: 'รพ.ทดสอบ', gaWeeks: 20 });
  });

  it('uses the network’s own name when HOSxP sent only a code', async () => {
    await push({ outsideVisits: [elsewhere('2026-03-05', { hcode: '99904', hospitalName: null })] });
    expect((await visits())[0].hospitalName).toBe('รพ.อีกแห่ง');
  });

  it('counts one day once when it is in both lists', async () => {
    await push({ visits: [visit('2026-03-05', 1)], outsideVisits: [elsewhere('2026-03-05')] });
    expect((await summary()).count).toBe(1);
    expect((await visits())[0].bpSystolic).toBe(118);
  });

  it('gives way to the real visit when the other hospital sends its own record', async () => {
    await push({ outsideVisits: [elsewhere('2026-03-05', { hcode: '99904' })] });
    const r = await push({ visits: [visit('2026-03-05', 1)] }, OTHER);
    expect(r.visitConflicts).toBe(0);
    expect(await visits()).toMatchObject([{ recordedElsewhere: false, bpSystolic: 118, hcode: '99904' }]);

    // ...and the home hospital's next push does not add it back.
    await push({ outsideVisits: [elsewhere('2026-03-05', { hcode: '99904' })] });
    expect((await summary()).count).toBe(1);
  });

  it('keeps them through a push that did not read them', async () => {
    await push({ visits: [visit('2026-05-20', 3)], outsideVisits: [elsewhere('2026-03-05')] });
    await push({ visits: [visit('2026-05-20', 3), visit('2026-06-20', 4)] });
    expect((await summary()).count).toBe(3);
  });

  it('removes one that was deleted in HOSxP, and leaves her own visits alone', async () => {
    await push({ visits: [visit('2026-05-20', 3)], outsideVisits: [elsewhere('2026-03-05')] });
    await push({ outsideVisits: [] });
    expect(await summary()).toMatchObject({ count: 1, last: '2026-05-20' });
  });

  it('does not grow when the same push is repeated', async () => {
    const same = { visits: [visit('2026-05-20', 3)], outsideVisits: [elsewhere('2026-03-05')] };
    await push(same);
    await push(same);
    expect((await summary()).count).toBe(2);
  });

  it('leaves out dates that cannot be a visit in this pregnancy', async () => {
    const nextWeek = new Date(Date.now() + 7 * 86_400_000).toISOString().slice(0, 10);
    const r = await push({
      outsideVisits: [
        elsewhere('2025-11-01'), // before her last period
        elsewhere(nextWeek),
        elsewhere('2026-02-31'),
        elsewhere('not a date'),
        elsewhere('2569-03-05'), // Buddhist year
      ],
    });
    expect(await summary()).toMatchObject({ count: 1, last: '2026-03-05' });
    expect(r.outsideVisits).toBe(1);
  });

  it('ignores a list that is not a list, and entries that are not visits', async () => {
    await push({ outsideVisits: 'x' as never });
    expect((await summary()).count).toBe(0);
    await push({ outsideVisits: [null, 5, {}, elsewhere('2026-03-05')] as never });
    expect((await summary()).count).toBe(1);
  });
});
