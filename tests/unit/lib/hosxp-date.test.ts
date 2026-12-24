// HOSxP date hygiene — some sites store Buddhist-Era years (พ.ศ.) in DATE
// columns (พล: birth_date 2556-11-03). Unsanitized, one such row poisons the
// MAX(born_at)-based sync cutoff and bricks the hospital's incremental sync.
import { describe, it, expect } from 'vitest';
import {
  normalizeHosxpDate,
  isPlausibleEventDate,
  formatHosxpDateTime,
  formatStay,
} from '@/lib/hosxp-date';

describe('normalizeHosxpDate', () => {
  it('converts Buddhist-Era years to Gregorian', () => {
    expect(normalizeHosxpDate('2556-11-03')).toBe('2013-11-03');
    expect(normalizeHosxpDate('2569-07-01')).toBe('2026-07-01');
  });

  it('passes Gregorian dates and null through unchanged', () => {
    expect(normalizeHosxpDate('2026-07-01')).toBe('2026-07-01');
    expect(normalizeHosxpDate(null)).toBeNull();
    expect(normalizeHosxpDate('')).toBeNull();
  });

  it('keeps time components intact', () => {
    expect(normalizeHosxpDate('2569-07-01T10:30:00')).toBe('2026-07-01T10:30:00');
  });
});

describe('isPlausibleEventDate', () => {
  const now = new Date('2026-07-10T00:00:00Z');
  it('rejects future dates beyond tolerance and accepts past dates', () => {
    expect(isPlausibleEventDate('2026-07-09', now)).toBe(true);
    expect(isPlausibleEventDate('2026-07-10', now)).toBe(true);
    expect(isPlausibleEventDate('2100-01-01', now)).toBe(false);
    expect(isPlausibleEventDate(null, now)).toBe(false);
  });
});

describe('formatHosxpDateTime — HOSxP clock time in Thai words', () => {
  it('joins the date and time HOSxP keeps in two columns', () => {
    expect(formatHosxpDateTime('2026-04-19', '10:05:00')).toBe('19 เม.ย. 2569 10:05 น.');
    expect(formatHosxpDateTime('2026-04-19T00:00:00', '23:59')).toBe('19 เม.ย. 2569 23:59 น.');
  });
  it('reads one combined value, with a space or a T', () => {
    expect(formatHosxpDateTime('2026-12-24 13:08:04')).toBe('24 ธ.ค. 2569 13:08 น.');
    expect(formatHosxpDateTime('2026-12-24T13:08')).toBe('24 ธ.ค. 2569 13:08 น.');
  });
  it('shows the date alone when no time was recorded', () => {
    expect(formatHosxpDateTime('2026-04-19', null)).toBe('19 เม.ย. 2569');
  });
  it('is null for a missing or unreadable date', () => {
    expect(formatHosxpDateTime(null, '10:00')).toBeNull();
    expect(formatHosxpDateTime('0000-00-00', '10:00')).toBeNull();
  });
});

describe('formatStay', () => {
  const until = new Date('2026-04-21T13:30:00+07:00');

  it('counts from the Thai clock time HOSxP stored, wherever the code runs', () => {
    expect(formatStay('2026-04-19', '10:00:00', until)).toBe('2 วัน 3 ชม.');
    expect(formatStay('2026-04-21', '10:00:00', until)).toBe('3 ชม. 30 นาที');
    expect(formatStay('2026-04-21', '13:10', until)).toBe('20 นาที');
  });

  it('reads a Buddhist-era year', () => {
    expect(formatStay('2569-04-21', '10:00:00', until)).toBe('3 ชม. 30 นาที');
  });

  it('says nothing for an unknown admission or one after the end', () => {
    expect(formatStay(null, '10:00:00', until)).toBeNull();
    expect(formatStay('2026-04-22', '10:00:00', until)).toBeNull();
    expect(formatStay('2026-04-19', '10:00:00', new Date(NaN))).toBeNull();
  });
});
