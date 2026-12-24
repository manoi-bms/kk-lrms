// Due dates are stored at midnight UTC (07:00 in Thailand). "Past due" is a
// question about calendar days: she is not overdue on the day itself.
import { describe, expect, it } from 'vitest';
import { ancOpsCutoffs, classifyEdcDue } from '@/config/anc-ops';
import { bangkokDaysUntil } from '@/lib/bangkok-time';

const EDC = '2026-12-24T00:00:00.000Z'; // due 24 Dec, stored as 07:00 Bangkok
const at = (bangkok: string) => new Date(`${bangkok}:00+07:00`);

describe('classifyEdcDue', () => {
  it('is due, not overdue, through the whole due date', () => {
    for (const t of ['2026-12-24T00:01', '2026-12-24T07:01', '2026-12-24T23:59']) {
      expect(classifyEdcDue(EDC, at(t))).toBe('dueSoon');
    }
  });
  it('is overdue from the next Thai midnight', () => {
    expect(classifyEdcDue(EDC, at('2026-12-25T00:00'))).toBe('overdue');
  });
  it('gives the query the same boundary', () => {
    expect(ancOpsCutoffs(at('2026-12-24T15:00')).overdueBefore).toBe(at('2026-12-24T00:00').toISOString());
  });
});

describe('bangkokDaysUntil', () => {
  it('counts calendar days, whatever the hour', () => {
    expect(bangkokDaysUntil(EDC, at('2026-12-24T23:00'))).toBe(0);
    expect(bangkokDaysUntil(EDC, at('2026-12-25T22:00'))).toBe(-1);
    expect(bangkokDaysUntil(EDC, at('2026-12-17T01:00'))).toBe(7);
  });
});
