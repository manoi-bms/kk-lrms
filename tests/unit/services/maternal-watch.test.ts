// PIH, PPH, shock index and MEOWS. The rules that matter most here are about
// absence: missing, stale or impossible data must never read as normal.
import { describe, expect, it } from 'vitest';
import {
  countWatch,
  evaluateWatch,
  factorsFromAncRules,
  meows,
  pihWatch,
  pphWatch,
  shockIndex,
  shockWatch,
  worstWatchLevel,
  type WatchInput,
  type WatchReading,
} from '@/services/maternal-watch';

const NOW = new Date('2026-12-24T08:00:00Z');
const ago = (h: number) => new Date(NOW.getTime() - h * 3600_000).toISOString();

const reading = (over: Partial<WatchReading> = {}): WatchReading => ({
  at: ago(1),
  pulse: 80,
  sbp: 120,
  dbp: 80,
  respiratoryRate: 18,
  temperature: 36.8,
  spo2: 98,
  bloodLossMl: null,
  urineProtein: null,
  ...over,
});
const input = (over: Partial<WatchInput> = {}): WatchInput => ({
  readings: [reading()],
  deliveredAt: null,
  factors: [],
  factorsKnown: true,
  ...over,
});

describe('shockIndex', () => {
  it('is pulse over systolic, to two decimals', () => {
    expect(shockIndex(80, 120)).toBe(0.67);
    expect(shockIndex(112, 80)).toBe(1.4);
  });

  it('needs both halves, and refuses values that cannot be real', () => {
    expect(shockIndex(null, 120)).toBeNull();
    expect(shockIndex(90, null)).toBeNull();
    expect(shockIndex(90, 0)).toBeNull();
    expect(shockIndex(90, 13382)).toBeNull();
    expect(shockIndex(411, 120)).toBeNull();
  });
});

describe('shockWatch', () => {
  const at = (pulse: number, sbp: number) =>
    shockWatch([reading({ pulse, sbp, dbp: null })], NOW).level;

  it('changes level at 0.9, 1.4 and 1.7', () => {
    expect(at(89, 100)).toBe('clear');
    expect(at(90, 100)).toBe('warn');
    expect(at(139, 100)).toBe('warn');
    expect(at(140, 100)).toBe('danger');
    expect(at(170, 100)).toBe('danger');
  });

  it('judges the rounded number it shows, so label and number agree', () => {
    const w = shockWatch([reading({ pulse: 103, sbp: 115 })], NOW); // 0.8957
    expect(w.value).toBe(0.9);
    expect(w.level).toBe('warn');
  });

  it('uses the newest reading that has both halves', () => {
    const w = shockWatch(
      [
        reading({ at: ago(3), pulse: 130, sbp: 85 }),
        reading({ at: ago(2), pulse: 90, sbp: 120 }),
        reading({ at: ago(1), pulse: 95, sbp: null }),
      ],
      NOW,
    );
    expect(w.value).toBe(0.75);
    expect(w.at).toBe(ago(2));
  });

  it('is unknown, not clear, when nothing was measured', () => {
    expect(shockWatch([], NOW).level).toBe('unknown');
  });

  it('keeps an old value visible but does not judge it', () => {
    const w = shockWatch([reading({ at: ago(30), pulse: 150, sbp: 100 })], NOW);
    expect(w).toMatchObject({ level: 'unknown', value: 1.5, stale: true });
  });

  it('ignores a reading dated in the future', () => {
    expect(shockWatch([reading({ at: ago(-5) })], NOW).level).toBe('unknown');
  });
});

describe('pihWatch', () => {
  const level = (over: Partial<WatchInput>) => pihWatch(input(over), NOW).level;

  it('is red at 160/110, by either half', () => {
    expect(level({ readings: [reading({ sbp: 160, dbp: 90 })] })).toBe('danger');
    expect(level({ readings: [reading({ sbp: 130, dbp: 110 })] })).toBe('danger');
  });

  it('is amber from 140/90, and red when protein is 2+ or more', () => {
    expect(level({ readings: [reading({ sbp: 140, dbp: 80 })] })).toBe('warn');
    expect(level({ readings: [reading({ sbp: 139, dbp: 90 })] })).toBe('warn');
    expect(level({ readings: [reading({ sbp: 142, urineProtein: '+1' })] })).toBe('warn');
    expect(level({ readings: [reading({ sbp: 142, urineProtein: '+2' })] })).toBe('danger');
  });

  it('keeps the worst pressure of the last 24 hours after it settles', () => {
    const w = pihWatch(
      input({ readings: [reading({ at: ago(4), sbp: 172, dbp: 112 }), reading({ at: ago(1) })] }),
      NOW,
    );
    expect(w.level).toBe('danger');
    expect(w.label).toBe('ความดันสูงมาก 172/112');
    expect(w.at).toBe(ago(4));
  });

  it('says when the newest pressure was taken once nothing is raised', () => {
    const readings = [
      reading({ at: ago(6), sbp: 128, dbp: 84 }),
      reading({ at: ago(1), sbp: 112, dbp: 70 }),
    ];
    expect(pihWatch(input({ readings }), NOW)).toMatchObject({ level: 'clear', at: ago(1) });
  });

  it('is at risk with one high or two moderate factors, and names them', () => {
    const one = pihWatch(input({ factors: ['prev_preeclampsia'] }), NOW);
    expect(one.level).toBe('risk');
    expect(one.reasons).toEqual(['เคยครรภ์เป็นพิษ']);
    expect(level({ factors: ['first_pregnancy'] })).toBe('clear');
    expect(level({ factors: ['first_pregnancy', 'age_40'] })).toBe('risk');
  });

  it('is unknown without a blood pressure, even when no factor is known', () => {
    expect(level({ readings: [] })).toBe('unknown');
    expect(level({ readings: [reading({ sbp: null, dbp: null })] })).toBe('unknown');
    expect(level({ readings: [reading({ at: ago(40), sbp: 150, dbp: 95 })] })).toBe('unknown');
  });

  it('still reports the risk when the pressure is missing', () => {
    expect(level({ readings: [], factors: ['kidney'] })).toBe('risk');
  });

  it('drops an impossible or upside-down pressure instead of judging it', () => {
    expect(level({ readings: [reading({ sbp: 13382, dbp: 80 })] })).toBe('unknown');
    expect(level({ readings: [reading({ sbp: 80, dbp: 120 })] })).toBe('unknown');
  });
});

describe('pphWatch', () => {
  const watch = (over: Partial<WatchInput>) => pphWatch(input(over), NOW);

  it('is amber from 500 ml and red from 1,000 ml', () => {
    const loss = (ml: number) =>
      watch({ deliveredAt: ago(2), readings: [reading({ bloodLossMl: ml })] });
    expect(loss(499).level).toBe('clear');
    expect(loss(500).level).toBe('warn');
    expect(loss(1000).level).toBe('danger');
    expect(loss(1200).label).toBe('เสียเลือด 1,200 มล.');
  });

  it('keeps the largest amount recorded', () => {
    const w = watch({
      deliveredAt: ago(5),
      readings: [reading({ at: ago(4), bloodLossMl: 800 }), reading({ bloodLossMl: 50 })],
    });
    expect(w.label).toBe('เสียเลือด 800 มล.');
  });

  it('grades the admission factors: one medium, two high', () => {
    expect(watch({ factors: ['prev_csection'] }).level).toBe('risk');
    const two = watch({ factors: ['prev_csection', 'hct_low'] });
    expect(two.level).toBe('risk_high');
    expect(two.reasons).toEqual(['เคยผ่าตัดคลอดหรือผ่าตัดมดลูก', 'ซีด Hct ต่ำกว่า 30%']);
  });

  it('is unknown after a birth with no blood loss recorded', () => {
    const w = watch({ deliveredAt: ago(1) });
    expect(w.level).toBe('unknown');
    expect(w.missing).toEqual(['ปริมาณเลือดที่เสีย']);
  });

  it('is unknown when no risk history ever arrived', () => {
    expect(watch({ factorsKnown: false }).level).toBe('unknown');
  });
});

describe('meows', () => {
  const m = (over: Partial<WatchReading>) => meows([reading(over)], NOW);

  it('is clear only when all five core values were measured', () => {
    expect(m({}).level).toBe('clear');
    expect(m({ spo2: null }).level).toBe('clear');
    const partial = m({ respiratoryRate: null });
    expect(partial.level).toBe('unknown');
    expect(partial.missing).toEqual(['อัตราหายใจ']);
  });

  it('triggers on one red value, even when others are missing', () => {
    const w = m({ pulse: 121, respiratoryRate: null });
    expect(w.level).toBe('danger');
    expect(w.reasons).toEqual(['ชีพจร 121']);
  });

  it('triggers on two yellow values but not on one', () => {
    expect(m({ pulse: 105 }).level).toBe('clear');
    expect(m({ pulse: 105, respiratoryRate: 22 }).level).toBe('warn');
  });

  it.each([
    ['sbp', 89, 'danger'],
    ['sbp', 161, 'danger'],
    ['dbp', 101, 'danger'],
    ['pulse', 39, 'danger'],
    ['respiratoryRate', 31, 'danger'],
    ['respiratoryRate', 9, 'danger'],
    ['temperature', 38.1, 'danger'],
    ['temperature', 34.9, 'danger'],
    ['spo2', 94, 'danger'],
    ['spo2', 95, 'clear'],
    ['temperature', 38, 'clear'],
  ] as const)('%s %s is %s', (key, value, level) => {
    expect(m({ [key]: value }).level).toBe(level);
  });
});

describe('factorsFromAncRules', () => {
  it('matches the hospital list by whole label only', () => {
    expect(
      factorsFromAncRules(['เคยครรภ์เป็นพิษ', 'เบาหวาน', 'เคยผ่าตัดคลอด/ผ่าตัดมดลูก', 'ครรภ์แฝด']).sort(),
    ).toEqual(['diabetes', 'prev_csection', 'prev_preeclampsia', 'twins']);
    expect(factorsFromAncRules(['ไม่เคยครรภ์เป็นพิษ', 'รายการเสี่ยงรหัส 20'])).toEqual([]);
  });
});

describe('the overview', () => {
  it('counts every woman once per condition, the unknown ones too', () => {
    const watches = [
      evaluateWatch(input({ readings: [reading({ pulse: 150, sbp: 100 })] }), NOW),
      evaluateWatch(input({ readings: [] }), NOW),
      evaluateWatch(input(), NOW),
    ];
    const counts = countWatch(watches);
    expect(counts.total).toBe(3);
    expect(counts.shock).toMatchObject({ danger: 1, unknown: 1, clear: 1 });
    for (const key of ['pih', 'pph', 'shock', 'meows'] as const) {
      expect(Object.values(counts[key]).reduce((a, b) => a + b, 0)).toBe(3);
    }
  });

  it('takes the worst level of the four', () => {
    const w = evaluateWatch(input({ readings: [reading({ pulse: 150, sbp: 100 })] }), NOW);
    expect(worstWatchLevel(w)).toBe('danger');
    expect(worstWatchLevel(evaluateWatch(input(), NOW))).toBe('clear');
    expect(worstWatchLevel(evaluateWatch(input({ readings: [] }), NOW))).toBe('unknown');
  });
});
