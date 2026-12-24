// HOSxP keeps antenatal visits made at another facility in their own table,
// person_anc_other_precare. They were never read, so those women looked as if
// they had missed care.
import { describe, it, expect, vi } from 'vitest';
import {
  ANC_OUTSIDE_VISIT_ROW_LIMIT,
  ancOutsideVisitsSql,
  mapAncBundle,
  pullAncOutsideVisits,
} from '@/lib/browser-poll';

type Row = Record<string, unknown>;

const master = (id: number, cid: string): Row => ({
  person_anc_id: id,
  cid,
  patient_name: 'นาง ทดสอบ',
  birthday: '1994-02-01',
  preg_no: 1,
});

const outside = (over: Row = {}): Row => ({
  person_anc_id: 1,
  precare_date: '2026-03-01',
  precare_no: 1,
  precare_hospcode: '04001',
  precare_hospname: 'รพ.สต.ทดสอบ',
  ...over,
});

describe('ancOutsideVisitsSql', () => {
  it('reads only this hospital’s active pregnancies, bounded, and names the facility', () => {
    const sql = ancOutsideVisitsSql();
    expect(sql).toContain('FROM person_anc_other_precare');
    expect(sql).toContain('LEFT JOIN hospcode');
    expect(sql).toMatch(/person_anc_id IN \(SELECT pa\.person_anc_id FROM person_anc pa WHERE/);
    expect(sql).toContain(`LIMIT ${ANC_OUTSIDE_VISIT_ROW_LIMIT}`);
  });
});

describe('pullAncOutsideVisits', () => {
  it('groups the rows by pregnancy', async () => {
    const byAncId = await pullAncOutsideVisits(
      vi.fn(async () => [outside(), outside({ person_anc_id: 2, precare_no: '2' })]),
    );
    expect(byAncId?.get('1')).toEqual([
      { date: '2026-03-01', visitNumber: 1, hcode: '04001', hospitalName: 'รพ.สต.ทดสอบ' },
    ]);
    expect(byAncId?.get('2')?.[0].visitNumber).toBe(2);
  });

  it('turns a Buddhist year into a Gregorian one and drops a row with no date', async () => {
    const byAncId = await pullAncOutsideVisits(
      vi.fn(async () => [
        outside({ precare_date: '2569-03-01' }),
        outside({ precare_date: null }),
        outside({ precare_date: '0000-00-00' }),
      ]),
    );
    expect(byAncId?.get('1')?.map((v) => v.date)).toEqual(['2026-03-01']);
  });

  it('is null, not empty, when the table cannot be read or the answer is cut short', async () => {
    expect(await pullAncOutsideVisits(vi.fn().mockRejectedValue(new Error('no table')))).toBeNull();
    const full = Array.from({ length: ANC_OUTSIDE_VISIT_ROW_LIMIT }, () => outside());
    expect(await pullAncOutsideVisits(vi.fn(async () => full))).toBeNull();
  });

  it('lets a cancelled pull stop the cycle', async () => {
    const aborted = new DOMException('aborted', 'AbortError');
    await expect(pullAncOutsideVisits(vi.fn().mockRejectedValue(aborted))).rejects.toBe(aborted);
  });
});

describe('mapAncBundle — visits at other facilities', () => {
  const cid = '1100500090006';
  const map = (outsideByAncId?: Map<string, never[]> | null) =>
    mapAncBundle([master(1, cid)], [], [], undefined, outsideByAncId ?? undefined)[0];

  it('sends an empty list when HOSxP has none, so a deleted visit is removed here too', () => {
    expect(map(new Map()).outsideVisits).toEqual([]);
  });

  it('sends nothing when they were not read, so the stored ones stay', () => {
    expect(map(null)).not.toHaveProperty('outsideVisits');
  });

  it('attaches them to the right pregnancy', async () => {
    const byAncId = await pullAncOutsideVisits(vi.fn(async () => [outside()]));
    const [p] = mapAncBundle([master(1, cid)], [], [], undefined, byAncId ?? undefined);
    expect(p.outsideVisits).toHaveLength(1);
  });
});
