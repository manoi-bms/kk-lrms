import { describe, it, expect } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { LABOR_ROSTER_HINT } from '@/components/dashboard/province/metric-hints';
import { RISK_LEVELS } from '@/config/risk-levels';
import { RiskLevel } from '@/types/domain';

const text = renderToStaticMarkup(<>{LABOR_ROSTER_HINT.body}</>).replace(/<[^>]+>/g, '');

describe('labour roster hint', () => {
  it('no developer jargon: no labor_status, no file paths', () => {
    expect(text).not.toMatch(/labor_status|ACTIVE\b|src\/|\.ts\b/);
  });
  it('states the real rule: not yet discharged, delivered women included', () => {
    expect(text).toContain('ยังไม่จำหน่ายจากห้องคลอด');
    expect(text).toContain('คลอดแล้วแต่ยังไม่จำหน่าย');
  });
  it('thresholds come from RISK_LEVELS', () => {
    const hi = RISK_LEVELS[RiskLevel.HIGH].minScore;
    const med = RISK_LEVELS[RiskLevel.MEDIUM].minScore;
    expect(text).toContain(`เกณฑ์ CPD ของระบบ (สูง ≥ ${hi}, ปานกลาง ≥ ${med})`);
  });
  it('says where women without a score are counted', () => {
    expect(text).toContain('ยังไม่มีคะแนน');
  });
});
