// tests/unit/components/patient/detail.test.tsx
import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { PartographWorkspace, cdssTabBadge } from '@/components/patient/detail/PartographWorkspace';
import { AncSummaryCard } from '@/components/patient/detail/AncSummaryCard';
import { NewbornOutcomesCard } from '@/components/patient/detail/NewbornOutcomesCard';
import type { CdssAlertDto } from '@/types/api';

const alert = (severity: CdssAlertDto['severity']): CdssAlertDto => ({
  severity,
  section: 'FHR',
  message: 'm',
  obsIndex: 0,
});

describe('cdssTabBadge — the most severe CDSS level present (countBySeverity unchanged)', () => {
  it.each([
    [[], null],
    [[alert('INFO')], null],
    [[alert('WARN')], { label: 'ระวัง 1', tone: 'brand' }],
    [[alert('WARN'), alert('ALERT'), alert('ALERT')], { label: 'เตือน 2', tone: 'warn' }],
    [[alert('ALERT'), alert('CRITICAL')], { label: 'วิกฤต 1', tone: 'danger' }],
  ] as const)('%j → %j', (alerts, badge) => {
    expect(cdssTabBadge([...alerts])).toEqual(badge);
  });
});

describe('PartographWorkspace with nothing recorded', () => {
  it('says so once instead of drawing an empty form, and keeps the vital trends', () => {
    render(
      <PartographWorkspace
        partogram={{
          startTime: '2026-12-24T01:00:00Z',
          entries: [],
          observations: [],
          alerts: [],
          severity: { highest: null, counts: { critical: 0, alert: 0, warn: 0, info: 0 } },
          source: 'none',
          lastObservedAt: null,
        }}
        error={null}
        onRetry={() => {}}
        vitals={[
          {
            measuredAt: '2026-12-24T02:00:00Z',
            maternalHr: 80,
            fetalHr: '140',
            sbp: 118,
            dbp: 74,
            pphAmountMl: null,
          },
        ]}
        header={{ an: 'AN1' }}
      />,
    );
    expect(screen.getByText('ยังไม่มีข้อมูลพาร์โทกราฟสำหรับผู้คลอดรายนี้')).toBeInTheDocument();
    expect(screen.queryByTestId('partograph-form')).toBeNull();
    expect(screen.queryByText('บันทึกการสังเกต')).toBeNull();
    expect(screen.getByRole('img', { name: /ความดันโลหิต.*ตัวบน.*118/ })).toBeInTheDocument();
  });
});

describe('AncSummaryCard', () => {
  const journey = {
    journeyId: 'j-1',
    careStage: 'LABOR',
    ancRiskLevel: 'HR3',
    ancVisitCount: 3,
    lastAncDate: new Date(Date.now() - 40 * 86_400_000).toISOString(),
    lmp: null,
    edc: null,
    referrals: [],
    newborns: [],
  };
  it('risk via AncRiskChip, Thai care stage, visit band and stale last visit from config', () => {
    render(<AncSummaryCard journey={journey} now={Date.now()} />);
    expect(document.querySelector('[data-risk="HR3"]')).not.toBeNull();
    expect(screen.getByText('ความเสี่ยงสูง')).toBeInTheDocument();
    const fact = (label: string) => screen.getByText(label).closest('[data-fact]')!;
    expect(fact('ระยะการดูแล')).toHaveTextContent('ระหว่างคลอด');
    expect(screen.getByText('ต่ำกว่ามาตรฐาน')).toBeInTheDocument(); // 3 < 4
    expect(fact('จำนวนครั้ง')).toHaveTextContent('3 / 8');
    expect(fact('ครั้งสุดท้าย')).toHaveTextContent('40 วันที่แล้ว');
    expect(fact('ครั้งสุดท้าย')).toHaveAttribute('data-tone', 'danger'); // > 28 days
    expect(screen.getByRole('link', { name: 'ดูประวัติฝากครรภ์' })).toHaveAttribute(
      'href',
      '/pregnancies/j-1',
    );
  });

  it('says what is known about diabetes, and nothing when it could not be read', () => {
    const glucose = { reasons: ['OGTT ถึงเกณฑ์ 2 ค่า'], status: 'diabetes' as const };
    const { rerender } = render(
      <AncSummaryCard journey={{ ...journey, glucose }} now={Date.now()} />,
    );
    const fact = () => screen.queryByText('คัดกรองเบาหวาน')?.closest('[data-fact]');
    expect(fact()).toHaveTextContent('น้ำตาลในเลือดสูงขณะตั้งครรภ์');
    expect(fact()).toHaveTextContent('OGTT ถึงเกณฑ์ 2 ค่า');
    expect(fact()).toHaveAttribute('data-tone', 'danger');
    const unknown = { reasons: [], status: 'unknown' as const };
    rerender(<AncSummaryCard journey={{ ...journey, glucose: unknown }} now={Date.now()} />);
    expect(fact()).toHaveTextContent('ไม่มีผลตรวจน้ำตาลในระบบ');
    rerender(<AncSummaryCard journey={{ ...journey, glucose: null }} now={Date.now()} />);
    expect(fact()).toBeUndefined();
  });
});

describe('NewbornOutcomesCard', () => {
  it('flags LBW and low Apgar with the newborn thresholds', () => {
    render(
      <NewbornOutcomesCard
        newborns={[
          {
            infantNumber: 1,
            sex: '2',
            birthWeightG: 2300,
            apgar1min: 7,
            apgar5min: 6,
            bornAt: new Date().toISOString(),
          },
        ]}
      />,
    );
    expect(screen.getByText('LBW')).toBeInTheDocument();
    expect(screen.getByTestId('newborn-apgar-1')).toHaveAttribute('data-low', 'true');
    expect(screen.getByText('เพศหญิง')).toBeInTheDocument();
  });

  it('numbers babies only when the birth had more than one', () => {
    const baby = {
      sex: '1',
      birthWeightG: 3000,
      apgar1min: 9,
      apgar5min: 9,
      bornAt: new Date().toISOString(),
    };
    const { rerender } = render(<NewbornOutcomesCard newborns={[{ ...baby, infantNumber: 3 }]} />);
    expect(screen.queryByText(/ทารกคนที่/)).toBeNull();
    expect(screen.getByText('เพศชาย')).toBeInTheDocument();
    rerender(
      <NewbornOutcomesCard
        newborns={[
          { ...baby, infantNumber: 1 },
          { ...baby, infantNumber: 2, sex: null },
        ]}
      />,
    );
    expect(screen.getByText('ทารกคนที่ 2')).toBeInTheDocument();
    expect(screen.getByText('ไม่ระบุเพศ')).toBeInTheDocument();
  });
});
