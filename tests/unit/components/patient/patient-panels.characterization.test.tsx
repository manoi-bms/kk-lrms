// tests/unit/components/patient/patient-panels.characterization.test.tsx
/* @vitest-environment jsdom */
// Characterization of the patient-detail panels that had no tests, written
// BEFORE the first restyle. The facts strip, CPD table and admission values are
// covered in patient-cards.test.tsx and services/patient-findings.test.ts.
import { describe, it, expect } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { VitalsCard } from '@/components/patient/detail/VitalsCard';
import { LaborProgressCard } from '@/components/patient/LaborProgressCard';

const HOUR = 3_600_000;
const ago = (h: number) => new Date(Date.now() - h * HOUR).toISOString();

const COPY = {
  vitalTile: (label: string) => screen.getByText(label).closest('[data-vital-tile]') as HTMLElement,
  emptyVitalTile: (label: string) =>
    screen.getByText(label).closest('[data-vital-tile]') as HTMLElement,
  criticalCount: (n: number) => `ผิดปกติ ${n} รายการ`,
  phase: { latent: 'ระยะแฝง', active: 'ระยะเร่ง', transition: 'ระยะเปลี่ยนผ่าน' },
};

describe('VitalsCard — characterization', () => {
  it('classifies each vital with the existing thresholds and counts criticals', () => {
    render(
      <VitalsCard
        laborStatus="DELIVERED"
        vitals={[
          {
            measuredAt: ago(0.2),
            maternalHr: 130,
            fetalHr: '150',
            sbp: 150,
            dbp: 95,
            pphAmountMl: null,
          },
        ]}
      />,
    );
    expect(within(COPY.vitalTile('ชีพจรมารดา')).getByText('ผิดปกติ')).toBeInTheDocument(); // 130 > 120
    expect(within(COPY.vitalTile('ชีพจรทารก')).getByText('ปกติ')).toBeInTheDocument(); // 110–160
    expect(within(COPY.vitalTile('ความดันโลหิต')).getByText('เฝ้าระวัง')).toBeInTheDocument(); // 150/95
    expect(within(COPY.emptyVitalTile('เลือดออกหลังคลอด')).getByText('ไม่มีข้อมูล')).toBeInTheDocument();
    expect(screen.getByText(COPY.criticalCount(1))).toBeInTheDocument();
    expect(screen.getByText('130')).toBeInTheDocument();
    expect(screen.getByText('150/95')).toBeInTheDocument();
    expect(screen.getByText('ปกติ: 60-100 bpm')).toBeInTheDocument();
  });
});

describe('LaborProgressCard — characterization', () => {
  it('shows the phase, dilation rate, UC intensity and alert-line crossing', () => {
    render(
      <LaborProgressCard
        partogramEntries={[
          { measuredAt: ago(3), dilationCm: 4, alertLineCm: null, actionLineCm: null },
          { measuredAt: ago(1), dilationCm: 6, alertLineCm: 8, actionLineCm: 4 },
        ]}
        contractions={[{ measuredAt: ago(1), per10Min: 3, durationSec: 45, intensity: 'STRONG' }]}
      />,
    );
    expect(screen.getByText(COPY.phase.active)).toBeInTheDocument();
    expect(screen.getByText('1.0')).toBeInTheDocument(); // (6 − 4) cm / 2 h
    expect(screen.getByText('รุนแรง')).toBeInTheDocument();
    expect(screen.getByText('3 ครั้งใน 10 นาที')).toBeInTheDocument();
    expect(screen.getByText('เกินเส้นเตือน — พิจารณาเฝ้าระวังใกล้ชิด')).toBeInTheDocument();
    expect(screen.queryByText('เกินเส้นปฏิบัติ — ควรพิจารณาดำเนินการ')).toBeNull();
  });

  // The lines are the dilation expected by now, so slow labour is BELOW them.
  // Same direction as the CDSS rule in services/partogram.ts.
  it.each([
    ['ahead of the alert line', 6, 5, 4, null],
    ['on the alert line', 6, 6, 4, null],
    ['behind the alert line', 6, 8, 4, 'เกินเส้นเตือน — พิจารณาเฝ้าระวังใกล้ชิด'],
    ['behind the action line', 6, 10, 7, 'เกินเส้นปฏิบัติ — ควรพิจารณาดำเนินการ'],
  ] as const)(
    '%s: %s cm against %s / %s',
    (_name, dilationCm, alertLineCm, actionLineCm, expected) => {
      render(
        <LaborProgressCard
          partogramEntries={[{ measuredAt: ago(1), dilationCm, alertLineCm, actionLineCm }]}
          contractions={[]}
        />,
      );
      if (expected) expect(screen.getByText(expected)).toBeInTheDocument();
      else expect(screen.queryByText(/^เกินเส้น/)).toBeNull();
    },
  );

  it.each([
    [3, 'latent'],
    [3.5, 'latent'],
    [4, 'active'],
    [7, 'active'],
    [8, 'transition'],
  ] as const)('dilation %s cm → %s phase (active from 4 cm, transition past 7)', (cm, phase) => {
    render(
      <LaborProgressCard
        partogramEntries={[
          { measuredAt: ago(1), dilationCm: cm, alertLineCm: null, actionLineCm: null },
        ]}
        contractions={[]}
      />,
    );
    expect(screen.getByText(COPY.phase[phase])).toBeInTheDocument();
  });

  const point = (h: number, dilationCm: number) => ({
    measuredAt: ago(h),
    dilationCm,
    alertLineCm: null,
    actionLineCm: null,
  });

  it('measures the rate from the start of active labour, not through the slow latent hours', () => {
    render(
      <LaborProgressCard partogramEntries={[point(9, 2), point(3, 4), point(1, 7)]} contractions={[]} />,
    );
    expect(screen.getByText('1.5')).toBeInTheDocument(); // (7 − 4) cm / 2 h, not 5 cm / 8 h
    expect(screen.queryByText(/ช้ากว่า/)).toBeNull();
  });

  it('calls 1 cm an hour slow: 1.2 to 1.5 is expected', () => {
    render(<LaborProgressCard partogramEntries={[point(3, 4), point(1, 6)]} contractions={[]} />);
    expect(screen.getByText('ช้ากว่า 1.2 ซม./ชม.')).toBeInTheDocument();
  });

  it('gives no rate for one reading in active labour', () => {
    render(<LaborProgressCard partogramEntries={[point(9, 2), point(1, 5)]} contractions={[]} />);
    expect(screen.queryByText(/ช้ากว่า/)).toBeNull();
    expect(screen.queryByText('0.4')).toBeNull();
  });

  it('empty partogram shows the empty message', () => {
    render(<LaborProgressCard partogramEntries={null} contractions={[]} />);
    expect(screen.getByText('ยังไม่มีจุดปากมดลูกบนพาร์โทกราฟ')).toBeInTheDocument();
  });
});
