// Nationality is read on its own, so a hospital whose HOSxP lacks the table
// keeps syncing everything else.
import { describe, expect, it, vi } from 'vitest';
import { ancNationalitySql, mapAncBundle, pullAncNationalities } from '@/lib/browser-poll';

const row = (over: object = {}) => ({
  person_anc_id: 1,
  local_code: '99',
  nhso_code: '099',
  nationality_name: 'ไทย',
  ...over,
});
const master = {
  person_anc_id: 1,
  cid: '1100500090006',
  patient_name: 'นาง ทดสอบ',
  birthday: '1994-02-01',
  preg_no: 1,
};

describe('reading nationality from HOSxP', () => {
  it('asks only about active pregnancies and prefers the person register', () => {
    const sql = ancNationalitySql();
    expect(sql).toContain('FROM person_anc pa');
    expect(sql).toMatch(/COALESCE\(NULLIF\(pe\.nationality, ''\), pt\.nationality\)/);
    expect(sql).toContain('nhso_code');
    expect(sql).toMatch(/LIMIT \d+/);
  });

  it('gives each pregnancy a nationality, and null where HOSxP has none', async () => {
    const read = await pullAncNationalities(
      vi.fn(async () => [
        row(),
        row({ person_anc_id: 2, local_code: '56', nhso_code: '056', nationality_name: 'ลาว' }),
        row({ person_anc_id: 3, local_code: null, nhso_code: null, nationality_name: null }),
      ]),
    );
    expect([...read!]).toEqual([
      ['1', { code: '099', name: 'ไทย' }],
      ['2', { code: '056', name: 'ลาว' }],
      ['3', null],
    ]);
  });

  it('gives nothing when the query fails, and stops when the sync is cancelled', async () => {
    const failing = vi.fn(async () => Promise.reject(new Error('no table')));
    expect(await pullAncNationalities(failing)).toBeNull();
    const cancelled = vi.fn(async () => Promise.reject(new DOMException('x', 'AbortError')));
    await expect(pullAncNationalities(cancelled)).rejects.toThrow();
  });

  it('puts it on the patient only when it was read', () => {
    const nationality = { code: '056', name: 'ลาว' };
    const read = new Map([['1', nationality]]);
    const [withIt] = mapAncBundle([master], [], [], undefined, undefined, read);
    expect(withIt.nationality).toEqual(nationality);
    const [withoutIt] = mapAncBundle([master], [], []);
    expect('nationality' in withoutIt).toBe(false);
  });
});
