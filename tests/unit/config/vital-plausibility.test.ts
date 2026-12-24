import { describe, expect, it } from 'vitest';
import { plausibleBp, plausibleVital } from '@/config/vital-plausibility';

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
});
