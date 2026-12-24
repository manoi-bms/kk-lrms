// Rules behind /hospitals/[hcode]: which women need a look, in what order.
import { describe, expect, it } from 'vitest';
import {
  dueWithinDays,
  groupByTrimester,
  hasLaborAlarm,
  isAncVisitOverdue,
  laborRiskCounts,
  laborRiskLevel,
  laborSignals,
  sortByUrgency,
} from '@/services/hospital-console';
import { makeLatest, makeWatch } from '../../helpers/dashboard-fixtures';
import type { ConsoleLaborPatient } from '@/types/hospital-console';
import type { JourneyListItem } from '@/types/api';

const NOW = new Date('2026-12-24T08:00:00Z'); // 15:00 in Thailand
const hoursAgo = (h: number) => new Date(NOW.getTime() - h * 3600_000).toISOString();

function woman(over: Partial<ConsoleLaborPatient> = {}): ConsoleLaborPatient {
  return {
    id: 'p',
    hn: 'H',
    an: 'A',
    name: 'น',
    age: 28,
    gravida: 1,
    ga_weeks: 39,
    anc_count: 8,
    admit_date: hoursAgo(2),
    labor_status: 'ACTIVE',
    cpd_score: 2,
    cpd_risk_level: 'LOW',
    latest: makeLatest(
      { sbp: 120, dbp: 80, maternalHr: 80, fetalHr: '140', cervixCm: 5 },
      hoursAgo(1),
    ),
    partograph_alert_count: 0,
    ...over,
  };
}
const vitals = (sbp: number | null, dbp: number | null, fetal_hr: string | null = '140') => ({
  latest: makeLatest({ sbp, dbp, maternalHr: 80, fetalHr: fetal_hr }, hoursAgo(1)),
});
const labels = (over: Partial<ConsoleLaborPatient>) =>
  laborSignals(woman(over), NOW).map((s) => `${s.tone}:${s.label}`);

describe('laborSignals', () => {
  it('says nothing about a woman with ordinary findings', () => {
    expect(laborSignals(woman(), NOW)).toEqual([]);
  });

  it('names the blood pressure in words with the reading, at the unchanged cut-offs', () => {
    expect(labels(vitals(139, 89))).toEqual([]);
    expect(labels(vitals(140, 80))).toEqual(['warn:ความดันสูง 140/80']);
    expect(labels(vitals(120, 90))).toEqual(['warn:ความดันสูง 120/90']);
    expect(labels(vitals(160, 100))).toEqual(['danger:ความดันสูงมาก 160/100']);
    expect(labels(vitals(150, 110))).toEqual(['danger:ความดันสูงมาก 150/110']);
  });

  it('names a fast or slow fetal heart', () => {
    expect(labels(vitals(120, 80, '160'))).toEqual([]);
    expect(labels(vitals(120, 80, '172'))).toEqual(['danger:หัวใจทารกเร็ว 172']);
    expect(labels(vitals(120, 80, '104'))).toEqual(['danger:หัวใจทารกช้า 104']);
    expect(labels(vitals(120, 80, 'ฟังไม่ได้'))).toEqual([]);
  });

  it('raises no alarm from a reading more than a day old', () => {
    const old = makeLatest({ sbp: 170, dbp: 112, fetalHr: '180' }, hoursAgo(30));
    expect(labels({ latest: old })).toEqual([]);
  });

  it('flags a high CPD score even when the stored level lags behind', () => {
    expect(labels({ cpd_score: 11, cpd_risk_level: 'LOW' })).toEqual(['danger:คะแนน CPD สูง 11']);
  });

  it('a long stay is amber, and after four days asks to check the discharge instead', () => {
    expect(labels({ admit_date: hoursAgo(11) })).toEqual([]);
    expect(labels({ admit_date: hoursAgo(13) })).toEqual(['warn:รับไว้เกิน 12 ชม.']);
    expect(labels({ admit_date: hoursAgo(24 * 5) })).toEqual(['warn:ตรวจสอบการจำหน่าย']);
  });

  it('a missing partograph is a quiet note, never an alarm and never silence', () => {
    const w = woman({ partograph_alert_count: null, admit_date: hoursAgo(5) });
    expect(laborSignals(w, NOW)).toEqual([
      { key: 'partograph', tone: 'note', label: 'ยังไม่มีพาร์โทกราฟ' },
    ]);
    expect(hasLaborAlarm(w, NOW)).toBe(false);
  });

  describe('with the maternal watch', () => {
    const none = makeWatch();

    it('adds the shock index and MEOWS, and one entry per pressure', () => {
      const watch = makeWatch({
        shock: { ...none.shock, level: 'danger', value: 1.5, label: 'Shock index 1.50' },
        pih: { ...none.pih, level: 'danger', label: 'ความดันสูงมาก 160/100' },
      });
      expect(labels({ ...vitals(160, 100), watch })).toEqual([
        'danger:Shock index 1.50',
        'danger:ความดันสูงมาก 160/100',
      ]);
    });

    it('a risk factor is words, not an alarm, and does not move her up', () => {
      const watch = makeWatch({ pph: { ...none.pph, level: 'risk', label: 'เสี่ยงตกเลือด' } });
      expect(labels({ watch })).toEqual(['note:เสี่ยงตกเลือด']);
      expect(hasLaborAlarm(woman({ watch }), NOW)).toBe(false);
    });

    it('a dangerous shock index puts her first', () => {
      const watch = makeWatch({
        shock: { ...none.shock, level: 'danger', value: 1.5, label: 'Shock index 1.50' },
      });
      const list = [
        woman({ an: 'HIGH', cpd_score: 12, cpd_risk_level: 'HIGH' }),
        woman({ an: 'SHOCK', cpd_score: 1, watch }),
      ];
      expect(sortByUrgency(list, NOW).map((p) => p.an)).toEqual(['SHOCK', 'HIGH']);
    });
  });
});

describe('labour roster order and counts', () => {
  it('puts a dangerous reading first, then the higher CPD score, as on the dashboard', () => {
    const rows = [
      woman({ an: 'low', cpd_score: 1 }),
      woman({ an: 'mid', cpd_score: 7, cpd_risk_level: 'MEDIUM' }),
      woman({ an: 'bp', cpd_score: 0, ...vitals(170, 100) }),
      woman({ an: 'high', cpd_score: 12, cpd_risk_level: 'HIGH' }),
    ];
    expect(sortByUrgency(rows, NOW).map((p) => p.an)).toEqual(['bp', 'high', 'mid', 'low']);
  });

  it('a woman without a score is counted as unscored, not as low risk', () => {
    expect(
      laborRiskCounts([
        woman(),
        woman({ cpd_score: null, cpd_risk_level: null }),
        woman({ cpd_score: 6, cpd_risk_level: 'MEDIUM' }),
      ]),
    ).toEqual({ low: 1, medium: 1, high: 0, unscored: 1 });
    expect(laborRiskLevel(woman({ cpd_score: null, cpd_risk_level: null }))).toBeNull();
  });
});

describe('ANC register rules', () => {
  const j = (over: Partial<JourneyListItem>) =>
    ({
      gaWeeks: 30,
      edc: null,
      lastAncDate: null,
      ancRiskLevel: 'LOW',
      ...over,
    }) as JourneyListItem;

  it('a woman due today is still due, at any hour of the day', () => {
    const dueToday = j({ edc: '2026-12-24T00:00:00Z' });
    const yesterday = j({ edc: '2026-12-23T00:00:00Z' });
    const inSeven = j({ edc: '2026-12-31T00:00:00Z' });
    const inEight = j({ edc: '2027-01-01T00:00:00Z' });
    expect(dueWithinDays([dueToday, yesterday, inSeven, inEight, j({})], 7, NOW)).toBe(2);
  });

  it('counts a visit as overdue from day 14, and never when no visit is known', () => {
    expect(isAncVisitOverdue(hoursAgo(24 * 14), NOW)).toBe(true);
    expect(isAncVisitOverdue(hoursAgo(24 * 13), NOW)).toBe(false);
    expect(isAncVisitOverdue(null, NOW)).toBe(false);
  });

  it('groups by trimester, latest first, higher risk first within a group', () => {
    const groups = groupByTrimester([
      j({ id: 'a', gaWeeks: 20 }),
      j({ id: 'b', gaWeeks: 39 }),
      j({ id: 'c', gaWeeks: 30, ancRiskLevel: 'HR3' }),
      j({ id: 'd', gaWeeks: null }),
    ]);
    expect(groups.map((g) => [g.key, g.rows.map((r) => r.id)])).toEqual([
      ['T3', ['c', 'b']],
      ['T2', ['a']],
      ['unknown', ['d']],
    ]);
    expect(groups[0]).toMatchObject({ title: 'ไตรมาสที่ 3', highRisk: 1 });
  });
});
