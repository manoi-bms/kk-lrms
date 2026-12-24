// Down syndrome screening. Every pregnant woman should have a result, so no
// result is itself a finding; and a high-risk screen is not a diagnosis.
import { describe, expect, it } from 'vitest';
import { evaluateDown, type DownInput, type DownReading } from '@/services/down-screening';

const reading = (
  test: DownReading['test'],
  interpretation: DownReading['interpretation'],
  date = '2026-10-01',
): DownReading => ({ test, interpretation, date, week: 13 });
const judge = (over: Partial<DownInput> = {}) =>
  evaluateDown({ readings: [], method: null, result: null, gaWeeks: 20, pregnant: true, ...over });

describe('evaluateDown', () => {
  it.each([
    ['low-risk NIPT', [reading('DOWN_NIPT', 'negative')], 'low_risk'],
    ['high-risk NIPT', [reading('DOWN_NIPT', 'positive')], 'high_risk'],
    ['abnormal Quad', [reading('DOWN_SERUM', 'abnormal')], 'high_risk'],
    ['normal chromosomes', [reading('KARYOTYPE', 'negative')], 'normal'],
    ['abnormal chromosomes', [reading('KARYOTYPE', 'abnormal')], 'abnormal'],
    ['text nobody can read', [reading('DOWN_SCREEN', 'unknown')], 'unclear'],
    ['a result the hospital hides', [reading('DOWN_SCREEN', 'concealed')], 'unclear'],
    ['an order without a result', [reading('DOWN_NIPT', 'missing')], 'pending'],
  ] as const)('%s', (_, readings, status) => {
    expect(judge({ readings }).status).toBe(status);
  });

  it('only a chromosome test settles a high-risk screen', () => {
    const quad = reading('DOWN_SERUM', 'positive');
    const later = '2026-11-01';
    expect(judge({ readings: [quad, reading('DOWN_NIPT', 'negative', later)] }).status).toBe(
      'high_risk',
    );
    expect(judge({ readings: [quad, reading('KARYOTYPE', 'negative', later)] }).status).toBe(
      'normal',
    );
    expect(judge({ readings: [quad, reading('KARYOTYPE', 'missing', later)] }).status).toBe(
      'high_risk',
    );
  });

  it('takes a coded result from hospitals that send one', () => {
    expect(judge({ method: 'CFDNA', result: 'HIGH_RISK' })).toMatchObject({
      status: 'high_risk',
      tests: [{ name: 'NIPT', outcome: 'positive', date: null }],
    });
    expect(judge({ method: 'QUAD_T2', result: 'LOW_RISK' }).status).toBe('low_risk');
    expect(judge({ method: 'CFDNA', result: 'PENDING' }).status).toBe('pending');
    expect(judge({ method: 'NONE', result: null }).status).toBe('no_result');
  });

  it('no result is a finding from week 11, and when her week is unknown', () => {
    expect(judge({ gaWeeks: 10 }).status).toBe('not_due');
    expect(judge({ gaWeeks: 11 }).status).toBe('no_result');
    expect(judge({ gaWeeks: null }).status).toBe('no_result');
    expect(judge({ gaWeeks: 10, pregnant: false }).status).toBe('no_result');
  });

  it('lists the tests, newest first', () => {
    const { tests } = judge({
      readings: [
        reading('DOWN_SERUM', 'positive', '2026-09-01'),
        reading('KARYOTYPE', 'negative', '2026-10-15'),
      ],
    });
    expect(tests.map((t) => [t.name, t.date])).toEqual([
      ['ตรวจโครโมโซม', '2026-10-15'],
      ['ตรวจเลือด (Quad)', '2026-09-01'],
    ]);
  });
});
