import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { VitalTrends } from '@/components/patient/detail/VitalTrends';
import type { VitalSignEntry } from '@/types/api';

const entry = (hour: number, over: Partial<VitalSignEntry>): VitalSignEntry => ({
  measuredAt: `2026-12-24T0${hour}:00:00Z`,
  maternalHr: null,
  fetalHr: null,
  sbp: null,
  dbp: null,
  pphAmountMl: null,
  ...over,
});

describe('VitalTrends', () => {
  it('draws the shock index only where pulse and pressure were taken together', () => {
    render(
      <VitalTrends
        vitals={[
          entry(1, { maternalHr: 80, sbp: 120, dbp: 80 }),
          entry(2, { maternalHr: 90 }),
          entry(3, { maternalHr: 126, sbp: 84, dbp: 50 }),
        ]}
      />,
    );
    const chart = screen.getByRole('img', { name: /^Shock index/ });
    expect(chart).toHaveAccessibleName(/0\.67.*1\.5/);
    expect(chart).not.toHaveAccessibleName(/90/);
  });

  it('draws breathing, temperature and SpO₂ from nurse notes, and nothing for what is absent', () => {
    render(
      <VitalTrends vitals={[entry(1, { respiratoryRate: 22, temperature: 37.4, spo2: 97 })]} />,
    );
    expect(screen.getByRole('img', { name: /อัตราหายใจ.*22/ })).toBeInTheDocument();
    expect(screen.getByRole('img', { name: /อุณหภูมิ.*37\.4/ })).toBeInTheDocument();
    expect(screen.getByRole('img', { name: /SpO₂.*97/ })).toBeInTheDocument();
    expect(screen.queryByRole('img', { name: /Shock index/ })).toBeNull();
    expect(screen.getAllByRole('figure')).toHaveLength(3);
  });
});
