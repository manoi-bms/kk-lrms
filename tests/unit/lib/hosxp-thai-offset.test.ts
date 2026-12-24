// HOSxP writes Thai clock time with no zone. Production Postgres runs in UTC,
// so a bare timestamp was stored 7 hours late (found 2026-12-24).
import { describe, expect, it } from 'vitest';
import { withThaiOffset } from '@/lib/hosxp-date';

describe('withThaiOffset', () => {
  it.each([
    ['2026-12-24T12:54:00', '2026-12-24T05:54:00.000Z'],
    ['2026-12-24 12:54:00', '2026-12-24T05:54:00.000Z'],
    ['2026-12-24T12:54', '2026-12-24T05:54:00.000Z'],
    ['2026-12-24T03:00:00', '2026-12-23T20:00:00.000Z'],
  ])('reads %s as Thai time', (raw, instant) => {
    expect(new Date(withThaiOffset(raw)!).toISOString()).toBe(instant);
  });

  it('leaves a time that names its zone alone', () => {
    expect(withThaiOffset('2026-12-24T12:54:00+07:00')).toBe('2026-12-24T12:54:00+07:00');
    expect(withThaiOffset('2026-12-24T05:54:00.000Z')).toBe('2026-12-24T05:54:00.000Z');
  });

  it('leaves a plain date, an empty value and nonsense alone', () => {
    expect(withThaiOffset('2026-12-24')).toBe('2026-12-24');
    expect(withThaiOffset(null)).toBeNull();
    expect(withThaiOffset('ไม่ทราบ')).toBe('ไม่ทราบ');
  });
});
