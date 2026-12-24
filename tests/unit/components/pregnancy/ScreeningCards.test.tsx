// The two screening cards on her page: what was found, what is missing, and
// never a good sign where there is only silence.
import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { DownScreeningCard } from '@/components/pregnancy/DownScreeningCard';
import { GlucoseScreeningCard } from '@/components/pregnancy/GlucoseScreeningCard';
import type { DownScreening } from '@/services/down-screening';
import type { GlucoseScreening } from '@/services/glucose-screening';

const day = { date: '2026-10-01', week: 26 };
const none: GlucoseScreening = {
  status: 'needs_test',
  reasons: ['ถึงช่วงตรวจ 24-28 สัปดาห์ แล้ว'],
  gct: null,
  ogtt: null,
  riskFactors: [],
};

describe('GlucoseScreeningCard', () => {
  const card = (over: Partial<GlucoseScreening> | null) => {
    const { container } = render(<GlucoseScreeningCard glucose={over && { ...none, ...over }} />);
    return { container, region: screen.getByRole('region', { name: 'คัดกรองเบาหวานขณะตั้งครรภ์' }) };
  };

  it('shows the status, the GCT and why', () => {
    const { region } = card({
      status: 'needs_ogtt',
      reasons: ['GCT 152 mg/dL'],
      gct: { ...day, value: 152, grade: 'raised' },
    });
    expect(region).toHaveTextContent('GCT สูง ยังไม่มีผล OGTT');
    expect(region).toHaveTextContent('152 mg/dL');
    expect(region).toHaveTextContent('26 สัปดาห์');
    expect(region).toHaveTextContent('เกณฑ์ 140');
  });

  it('puts every OGTT sample beside its limit', () => {
    card({
      status: 'diabetes',
      ogtt: {
        ...day,
        values: { fasting: 96, h1: 190, h2: 150 },
        raised: ['fasting', 'h1'],
        unlabelled: [],
        verdict: 'diabetes',
      },
    });
    const cell = (sample: string) => screen.getByTestId(`ogtt-${sample}`);
    expect(cell('fasting')).toHaveTextContent('96');
    expect(cell('fasting')).toHaveTextContent('95');
    expect(cell('fasting')).toHaveAttribute('data-raised', 'true');
    expect(cell('h2')).toHaveAttribute('data-raised', 'false');
    expect(cell('h3')).toHaveTextContent('ไม่มีผล');
  });

  it('lists samples of unknown hour instead of guessing', () => {
    const { region } = card({
      status: 'needs_review',
      ogtt: { ...day, values: {}, raised: [], unlabelled: [170, 98], verdict: 'incomplete' },
    });
    expect(region).toHaveTextContent('ไม่ระบุเวลาที่เจาะ: 170, 98');
    expect(screen.queryByTestId('ogtt-h1')).toBeNull();
  });

  it('lists her risk factors', () => {
    expect(card({ riskFactors: ['อายุ 35 ปีขึ้นไป'] }).region).toHaveTextContent(
      'อายุ 35 ปีขึ้นไป',
    );
  });

  it('does not call her low risk when no factor was found', () => {
    const { region } = card({});
    expect(region).toHaveTextContent('ไม่พบในข้อมูลที่ส่งมา');
    expect(region).toHaveTextContent(/ยังไม่มีข้อมูล.*BMI/);
  });

  it('never uses green', () => {
    const { container } = card({ status: 'clear', gct: { ...day, value: 110, grade: 'clear' } });
    expect(container.innerHTML).not.toMatch(/ok-text|bg-ok|risk-low/);
  });

  it('says it could not be read', () => {
    expect(card(null).region).toHaveTextContent('โหลดผลคัดกรองไม่สำเร็จ');
  });
});

describe('DownScreeningCard', () => {
  const card = (down: DownScreening | null, withheld = false) => {
    render(<DownScreeningCard down={down} withheld={withheld} />);
    return screen.getByRole('region', { name: 'คัดกรองดาวน์ซินโดรม' });
  };

  it('says when there is no result, and where to look', () => {
    const region = card({ status: 'no_result', tests: [] });
    expect(region).toHaveTextContent('ยังไม่มีผลในระบบ');
    expect(region).toHaveTextContent('HOSxP');
  });

  it('shows a high-risk result as a screen, not a diagnosis', () => {
    const region = card({
      status: 'high_risk',
      tests: [{ name: 'NIPT', outcome: 'positive', ...day }],
    });
    expect(region).toHaveTextContent('เสี่ยงสูง');
    expect(region).toHaveTextContent('NIPT');
    expect(region).toHaveTextContent('ยังไม่ใช่ผลยืนยัน');
  });

  it('tells a restricted viewer it is restricted, not absent', () => {
    const region = card(null, true);
    expect(region).toHaveTextContent('จำกัดสิทธิ์');
    expect(region).not.toHaveTextContent('ยังไม่มีผล');
  });

  it('says it could not be read', () => {
    expect(card(null)).toHaveTextContent('โหลดผลคัดกรองไม่สำเร็จ');
  });
});
