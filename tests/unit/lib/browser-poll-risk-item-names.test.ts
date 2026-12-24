// Hospitals add risk items of their own (ids above 18), and the same id means
// something else at the next hospital, so the wording has to come with the data.
import { describe, expect, it } from 'vitest';
import { pullAncRiskItemNames } from '@/lib/browser-poll';

const row = (id: unknown, name: unknown) => ({
  person_anc_classifying_item_id: id,
  person_anc_classifying_item_name: name,
  person_anc_classifying_type_id: 2,
});

describe('pullAncRiskItemNames', () => {
  it('sends the wording of the items the provincial list does not have', async () => {
    const names = await pullAncRiskItemNames(async () => [
      row(14, 'เบาหวาน'),
      row('19', ' เสี่ยงเบาหวานขณะตั้งครรภ์ (GDM) '),
      row(20, 'BMI เกิน 30'),
      row(21, null),
      row(null, 'ไม่มีรหัส'),
    ]);
    expect(names).toEqual({ 19: 'เสี่ยงเบาหวานขณะตั้งครรภ์ (GDM)', 20: 'BMI เกิน 30' });
  });

  it('does without them when this HOSxP cannot answer, but stops when told to', async () => {
    const fail = (error: unknown) => async () => {
      throw error;
    };
    expect(await pullAncRiskItemNames(fail(new Error('no such table')))).toEqual({});
    await expect(
      pullAncRiskItemNames(fail(new DOMException('aborted', 'AbortError'))),
    ).rejects.toThrow('aborted');
  });
});
