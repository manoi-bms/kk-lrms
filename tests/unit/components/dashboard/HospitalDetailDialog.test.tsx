import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { HospitalDetailDialog } from '@/components/dashboard/HospitalDetailDialog';
import { makeHighRiskPatient } from '../../../helpers/dashboard-fixtures';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));

const hospital = {
  hcode: '10670',
  name: 'รพ.ทดสอบ',
  level: 'M1',
  connectionStatus: 'ONLINE',
  lastSyncAt: null,
  counts: { low: 57, medium: 2, high: 40, total: 99 },
} as never;

function open(patients = [makeHighRiskPatient({ hcode: '10670' })]) {
  render(
    <HospitalDetailDialog hcode="10670" hospital={hospital} allHighRiskPatients={patients} open onClose={vi.fn()} />,
  );
}

describe('HospitalDetailDialog', () => {
  it('lists the women in labour here, with counts from server totals', () => {
    open([makeHighRiskPatient({ hcode: '10670' }), makeHighRiskPatient({ an: 'AN-ELSEWHERE', hcode: '11004' })]);
    expect(screen.getByRole('heading', { level: 3, name: 'ผู้คลอดที่โรงพยาบาลนี้' })).toBeInTheDocument();
    expect(screen.getAllByTestId('patient-row')).toHaveLength(1);
    expect(screen.getByRole('button', { name: 'ทั้งหมด 99' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'เสี่ยงสูง 40' })).toBeInTheDocument();
  });
  it('is in Thai throughout and links to the full page', () => {
    open();
    const dialog = screen.getByRole('dialog', { name: 'รพ.ทดสอบ' });
    expect(dialog).not.toHaveTextContent(/ACTIVE LABOR|threshold|Refers to|Last sync|Full page|HIGH|MEDIUM|never|wks/);
    expect(screen.getByRole('link', { name: 'เปิดหน้าโรงพยาบาล' })).toHaveAttribute('href', '/hospitals/10670');
  });
});
