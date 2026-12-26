import { describe, expect, it } from 'vitest';
import { believableWeightChange, plausibleBp, plausibleVital } from '@/config/vital-plausibility';

describe('vital plausibility', () => {
  it('keeps real extremes and drops entry errors', () => {
    expect(plausibleVital('sbp', 240)).toBe(240);
    expect(plausibleVital('sbp', 13382)).toBeNull();
    expect(plausibleVital('pulse', 411)).toBeNull();
    expect(plausibleVital('spo2', 0)).toBeNull();
    expect(plausibleVital('temperature', Number.NaN)).toBeNull();
    expect(plausibleVital('bloodLossMl', 0)).toBeNull();
  });

  it('drops both halves of a pressure that contradicts itself', () => {
    expect(plausibleBp(80, 120)).toEqual({ sbp: null, dbp: null });
    expect(plausibleBp(120, null)).toEqual({ sbp: 120, dbp: null });
  });

  it('tells a real change of weight in one pregnancy from a typing slip', () => {
    for (const [first, last] of [[60, 50], [60, 60], [60, 89], [52, 60.5]]) {
      expect(believableWeightChange(first, last)).toBe(true);
    }
    for (const [first, last] of [[99, 55], [47, 87], [82.5, 28.5]]) {
      expect(believableWeightChange(first, last)).toBe(false);
    }
  });
});
