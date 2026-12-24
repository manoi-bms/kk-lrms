import type { DownStatus } from '@/config/down-screening';
import type { GlucoseStatus } from '@/config/glucose-screening';
import { describe, it, expect } from 'vitest';
import {
  sevBp,
  sevFhr,
  sevHb,
  sevUrineProtein,
  sevFetalMovement,
  contactSchedule,
  prePregnancyBmi,
  isLateFirstContact,
  overdueInvestigations,
  WHO_CONTACT_WEEKS,
  WHO_CONTACT_WINDOW_W,
  BP_SYS_HIGH,
  BP_DIA_HIGH,
  FHR_LOW,
  HB_LOW,
  HB_SEVERE,
  type OverdueInvestigationInput,
} from '@/services/anc-clinical';

// These tests pin the clinical rules ported verbatim out of the journey detail
// page. Expected values for *present* readings are derived from the
// pre-extraction implementation and MUST NOT change (WHO containment T1 only
// touches null-handling). The null→'normal' assertions below were replaced
// 2026-07-14 (WHO containment T1): missing clinical data must be a distinct
// 'unknown' state, never rendered/treated as normal.

describe('anc-clinical severity bands', () => {
  describe('sevBp (systolic/diastolic)', () => {
    // Full case table from the T1 brief — evaluate present components
    // independently; report the highest severity provable from present
    // data; 'unknown' only when normality cannot be proven.
    it('is unknown when normality cannot be proven from present data', () => {
      expect(sevBp(null, null)).toBe('unknown');
      expect(sevBp(120, null)).toBe('unknown');
      expect(sevBp(null, 80)).toBe('unknown');
    });
    it('flags abnormal from a single present component, even if the other is missing', () => {
      expect(sevBp(200, null)).toBe('abnormal');
      expect(sevBp(null, 95)).toBe('abnormal');
    });
    it('flags borderline from a single present component, even if the other is missing', () => {
      expect(sevBp(132, null)).toBe('borderline');
    });
    it('flags abnormal at/above the high band (>=140 / >=90)', () => {
      expect(sevBp(140, 80)).toBe('abnormal');
      expect(sevBp(120, 90)).toBe('abnormal');
      expect(sevBp(160, 100)).toBe('abnormal');
      expect(sevBp(140, 90)).toBe('abnormal');
    });
    it('flags borderline in the amber band (130-139 / 85-89)', () => {
      expect(sevBp(130, 80)).toBe('borderline');
      expect(sevBp(139, 84)).toBe('borderline');
      expect(sevBp(120, 85)).toBe('borderline');
      expect(sevBp(130, 85)).toBe('borderline');
    });
    it('is normal below the amber band when both components are present', () => {
      expect(sevBp(129, 84)).toBe('normal');
      expect(sevBp(120, 80)).toBe('normal');
    });
  });

  describe('sevFhr', () => {
    it('is unknown for a missing reading', () => {
      expect(sevFhr(null)).toBe('unknown');
    });
    it('is normal inside 110-160 inclusive', () => {
      expect(sevFhr(110)).toBe('normal');
      expect(sevFhr(140)).toBe('normal');
      expect(sevFhr(160)).toBe('normal');
    });
    it('is abnormal outside 110-160', () => {
      expect(sevFhr(109)).toBe('abnormal');
      expect(sevFhr(161)).toBe('abnormal');
      expect(sevFhr(90)).toBe('abnormal');
    });
  });

  describe('sevHb', () => {
    it('is unknown for a missing reading', () => {
      expect(sevHb(null)).toBe('unknown');
    });
    it('is abnormal below the severe-anemia band (<9)', () => {
      expect(sevHb(8.9)).toBe('abnormal');
      expect(sevHb(7)).toBe('abnormal');
    });
    it('is borderline in the anemia band (9 to <11)', () => {
      expect(sevHb(9)).toBe('borderline');
      expect(sevHb(10.9)).toBe('borderline');
    });
    it('is normal at/above 11', () => {
      expect(sevHb(11)).toBe('normal');
      expect(sevHb(13)).toBe('normal');
    });
  });

  describe('sevUrineProtein', () => {
    it('is unknown when the result is missing or empty', () => {
      expect(sevUrineProtein(null)).toBe('unknown');
      expect(sevUrineProtein(undefined)).toBe('unknown');
      expect(sevUrineProtein('')).toBe('unknown');
    });
    it('is abnormal when the result contains a "+"', () => {
      expect(sevUrineProtein('+')).toBe('abnormal');
      expect(sevUrineProtein('2+')).toBe('abnormal');
      expect(sevUrineProtein('+++')).toBe('abnormal');
    });
    it('is normal for negative and trace', () => {
      expect(sevUrineProtein('NEG')).toBe('normal');
      expect(sevUrineProtein('TRACE')).toBe('normal');
      expect(sevUrineProtein('ปกติ')).toBe('normal');
    });
    it('does not call a result it cannot read normal', () => {
      // Seen live: a number from another test, and free text.
      expect(sevUrineProtein('154')).toBe('unknown');
      expect(sevUrineProtein('รอผล')).toBe('unknown');
    });
    it('still raises any "+", however it is written', () => {
      expect(sevUrineProtein('protein 2+ sugar neg')).toBe('abnormal');
    });
  });

  describe('sevFetalMovement', () => {
    it('is unknown when not recorded', () => {
      expect(sevFetalMovement(null)).toBe('unknown');
      expect(sevFetalMovement(undefined)).toBe('unknown');
    });
    it('is abnormal when reduced fetal movement is reported', () => {
      expect(sevFetalMovement(false)).toBe('abnormal');
    });
    it('is normal when fetal movement is confirmed ok', () => {
      expect(sevFetalMovement(true)).toBe('normal');
    });
  });

  it('exposes the threshold constants used by the trend rows', () => {
    expect(BP_SYS_HIGH).toBe(140);
    expect(BP_DIA_HIGH).toBe(90);
    expect(FHR_LOW).toBe(110);
    expect(HB_LOW).toBe(11);
    expect(HB_SEVERE).toBe(9);
  });
});

describe('WHO 8-contact schedule', () => {
  it('uses the WHO 2016 target weeks with a ±1w window', () => {
    expect(WHO_CONTACT_WEEKS).toEqual([12, 20, 26, 30, 34, 36, 38, 40]);
    expect(WHO_CONTACT_WINDOW_W).toBe(1);
  });

  const states = (ga: number | null, attended: number[]) =>
    contactSchedule(ga, attended).contacts.map((c) => c.state);

  it('counts a visit within one week of a target as that contact', () => {
    expect(states(28, [12, 21, 27])).toEqual([
      'attended',
      'attended',
      'attended',
      'ahead',
      'ahead',
      'ahead',
      'ahead',
      'ahead',
    ]);
  });

  // The old rule answered "next visit: week 12, 18 weeks late" to a woman at 30
  // weeks who had missed the first one. Nobody can attend a week that has gone.
  it('names the next contact she can still attend, and lists the ones that passed', () => {
    const s = contactSchedule(30, [20]);
    expect(s.next).toEqual({ week: 30, weeksAway: 0, due: true });
    expect(s.contacts.filter((c) => c.state === 'missed').map((c) => c.week)).toEqual([12, 26]);
  });

  it('counts weeks to a contact that is not due yet', () => {
    expect(contactSchedule(22, [12, 20]).next).toEqual({ week: 26, weeksAway: 4, due: false });
  });

  it('has nothing next once every target is behind her, attended or not', () => {
    const all = contactSchedule(41, WHO_CONTACT_WEEKS);
    expect(all.next).toBeNull();
    expect(all.contacts.every((c) => c.state === 'attended')).toBe(true);
    const late = contactSchedule(42, [12, 20]);
    expect(late.next).toBeNull();
    expect(late.contacts.filter((c) => c.state === 'missed')).toHaveLength(6);
  });

  // An unknown week is not week 0: nothing can be called missed, due or done.
  it('says only which contacts were attended when her week is unknown', () => {
    expect(contactSchedule(null, []).next).toBeNull();
    expect(states(null, [20])).toEqual([
      'unknown',
      'attended',
      'unknown',
      'unknown',
      'unknown',
      'unknown',
      'unknown',
      'unknown',
    ]);
  });
});

describe('prePregnancyBmi', () => {
  it('computes kg / m^2 rounded to one decimal', () => {
    expect(prePregnancyBmi(160, 56)).toBe(21.9);
    expect(prePregnancyBmi(170, 70)).toBe(24.2);
  });
  it('returns null when height or weight is missing', () => {
    expect(prePregnancyBmi(null, 56)).toBeNull();
    expect(prePregnancyBmi(160, null)).toBeNull();
  });
  it('rejects implausible height (<=100cm) and non-positive weight', () => {
    expect(prePregnancyBmi(100, 56)).toBeNull();
    expect(prePregnancyBmi(90, 56)).toBeNull();
    expect(prePregnancyBmi(160, 0)).toBeNull();
  });
});

describe('isLateFirstContact', () => {
  it('is true when the first ANC contact is at/after GA 10w (RTCOG < 10w target)', () => {
    expect(isLateFirstContact(10)).toBe(true);
    expect(isLateFirstContact(14)).toBe(true);
  });
  it('is false before GA 10w or when unknown', () => {
    expect(isLateFirstContact(9)).toBe(false);
    expect(isLateFirstContact(null)).toBe(false);
  });
});

describe('overdueInvestigations (RTCOG OB 66-029)', () => {
  const clear = {
    gaWeeks: null as number | null,
    anatomyScanDate: null as string | null,
    gbsResult: null as string | null,
    tdapGiven: false,
    mcvFl: null as number | null,
    dcipResult: null as string | null,
    hbEResult: null as string | null,
    thalassemiaTestsDone: [],
    glucoseStatus: null as GlucoseStatus | null,
    downStatus: null as DownStatus | null,
  };

  it('reports nothing in early pregnancy with no data', () => {
    expect(overdueInvestigations({ ...clear, gaWeeks: 10 })).toEqual([]);
  });

  it('reports nothing when GA is unknown (treated as 0)', () => {
    expect(overdueInvestigations({ ...clear, gaWeeks: null })).toEqual([]);
  });

  it('flags a missed thalassemia screen after GA 16', () => {
    const result = overdueInvestigations({ ...clear, gaWeeks: 20 });
    expect(result.map((r) => r.key)).toEqual(['thalassemia']);
    expect(result[0]).toMatchObject({ dueBy: '16w', severity: 'warn' });
  });

  const thalassemiaOverdue = (input: Partial<OverdueInvestigationInput>) =>
    overdueInvestigations({ ...clear, gaWeeks: 20, ...input }).some((r) => r.key === 'thalassemia');

  // OF + DCIP is the standard Thai screen; many hospitals never record an MCV.
  it.each([
    ['OF and DCIP from the lab rows', { thalassemiaTestsDone: ['OF', 'DCIP'] }],
    ['OF with a DCIP summary', { thalassemiaTestsDone: ['OF'], dcipResult: 'NEG' }],
    ['MCV with a DCIP lab row', { mcvFl: 82, thalassemiaTestsDone: ['DCIP'] }],
    ['MCV with Hb typing', { mcvFl: 82, thalassemiaTestsDone: ['HB_TYPING'] }],
  ] as const)('counts thalassemia screening as done for %s', (_label, input) => {
    expect(thalassemiaOverdue(input)).toBe(false);
  });

  it.each([
    ['OF alone', { thalassemiaTestsDone: ['OF'] }],
    ['DCIP alone', { thalassemiaTestsDone: ['DCIP'] }],
    ['MCV with OF, which screen for the same trait', { mcvFl: 82, thalassemiaTestsDone: ['OF'] }],
    ['OF with a pending DCIP', { thalassemiaTestsDone: ['OF'], dcipResult: 'PENDING' }],
    ['no lab rows', { thalassemiaTestsDone: [] }],
  ] as const)('still flags thalassemia screening for %s', (_label, input) => {
    expect(thalassemiaOverdue(input)).toBe(true);
  });

  it('flags every investigation, in order, for a term patient with nothing done', () => {
    const result = overdueInvestigations({
      ...clear,
      gaWeeks: 38,
      glucoseStatus: 'needs_test',
      downStatus: 'no_result',
    });
    expect(result.map((r) => r.key)).toEqual([
      'down',
      'anatomy_scan',
      'glucose',
      'gbs',
      'tdap',
      'thalassemia',
    ]);
  });

  it('suppresses each check once its result/action is present', () => {
    const result = overdueInvestigations({
      gaWeeks: 38,
      anatomyScanDate: '2026-02-01',
      gbsResult: 'NEG',
      tdapGiven: true,
      mcvFl: 80,
      dcipResult: 'NEG',
      hbEResult: null,
      thalassemiaTestsDone: [],
      glucoseStatus: 'clear',
      downStatus: 'low_risk',
    });
    expect(result).toEqual([]);
  });

  it('treats a PENDING GBS as still overdue', () => {
    const gbs = overdueInvestigations({ ...clear, gaWeeks: 37, gbsResult: 'PENDING' });
    expect(gbs.map((r) => r.key)).toContain('gbs');
  });

  it('asks for a sugar test and a Down test only when their own rules say one is due', () => {
    const keys = (over: Partial<OverdueInvestigationInput>) =>
      overdueInvestigations({ ...clear, ...over }).map((r) => r.key);
    expect(keys({ gaWeeks: 29, glucoseStatus: 'needs_test' })).toContain('glucose');
    // Still inside the 24-28 week window: due, not overdue.
    expect(keys({ gaWeeks: 28, glucoseStatus: 'needs_test' })).not.toContain('glucose');
    expect(keys({ gaWeeks: 29, glucoseStatus: 'diabetes' })).not.toContain('glucose');
    expect(keys({ gaWeeks: 19, downStatus: 'no_result' })).toContain('down');
    expect(keys({ gaWeeks: 18, downStatus: 'no_result' })).not.toContain('down');
    expect(keys({ gaWeeks: 19, downStatus: 'pending' })).not.toContain('down');
    // Withheld from this viewer, or not loaded: nothing is known, so nothing is claimed.
    expect(keys({ gaWeeks: 38 })).not.toContain('down');
    expect(keys({ gaWeeks: 38 })).not.toContain('glucose');
  });

  it('respects the GA boundaries (anatomy >22, gbs/tdap thresholds)', () => {
    expect(overdueInvestigations({ ...clear, gaWeeks: 22 }).map((r) => r.key)).not.toContain(
      'anatomy_scan',
    );
    expect(overdueInvestigations({ ...clear, gaWeeks: 23 }).map((r) => r.key)).toContain(
      'anatomy_scan',
    );
    expect(overdueInvestigations({ ...clear, gaWeeks: 36 }).map((r) => r.key)).toContain('tdap');
    expect(overdueInvestigations({ ...clear, gaWeeks: 36 }).map((r) => r.key)).not.toContain('gbs');
    expect(overdueInvestigations({ ...clear, gaWeeks: 37 }).map((r) => r.key)).toContain('gbs');
  });
});
