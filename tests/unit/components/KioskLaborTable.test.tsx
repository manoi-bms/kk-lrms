// The kiosk wall display's labour table. Its look is frozen; these pin what it
// must keep telling people across a ward.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { KioskLaborTable } from '@/components/dashboard/KioskLaborTable';
import { makeHighRiskPatient } from '../../helpers/dashboard-fixtures';

const push = vi.hoisted(() => vi.fn());
vi.mock('next/navigation', () => ({ useRouter: () => ({ push }) }));

const ago = (mins: number) => new Date(Date.now() - mins * 60_000).toISOString();
const show = (over: Parameters<typeof makeHighRiskPatient>[0] = {}) =>
  render(<KioskLaborTable patients={[makeHighRiskPatient(over)]} />);

beforeEach(() => push.mockClear());

describe('kiosk labour table', () => {
  it('shows AN and HN but never the name', () => {
    const { container } = show();
    expect(screen.getByText('AN001')).toBeInTheDocument();
    expect(screen.getByText('HN HN001')).toBeInTheDocument();
    expect(container).not.toHaveTextContent('สมศรี');
  });
  it('keeps its English columns and risk word', () => {
    const { container } = show();
    for (const c of ['RISK', 'AN / HN', 'GA', 'CPD', 'HOSPITAL', 'PARTOGRAPH']) expect(screen.getByText(c)).toBeInTheDocument();
    expect(container.querySelector('[data-risk="HIGH"]')!.textContent).toBe('HIGH');
  });
  it('lists high-risk women only, highest score first, up to maxRows', () => {
    const { container } = render(
      <KioskLaborTable
       
        maxRows={2}
        patients={[
          makeHighRiskPatient({ an: 'A11', cpdScore: 11 }),
          makeHighRiskPatient({ an: 'A15', cpdScore: 15 }),
          makeHighRiskPatient({ an: 'A12', cpdScore: 12 }),
          makeHighRiskPatient({ an: 'A07', cpdScore: 7, riskLevel: 'MEDIUM' }),
        ]}
      />,
    );
    const rows = [...container.querySelectorAll('[data-testid="patient-row"]')].map((r) => r.textContent!.match(/A\d\d/)![0]);
    expect(rows).toEqual(['A15', 'A12']);
  });
  it.each([
    [45, '45น'],
    [5 * 60 + 20, '5ชม 20น'],
    [3 * 24 * 60 + 4 * 60, '3ว 4ชม'],
    [-3, 'เพิ่งรับ'],
  ])('time since admission: %i minutes → %s', (mins, text) => {
    show({ admitDate: ago(mins) });
    expect(screen.getByText(text)).toBeInTheDocument();
  });
  it('says whether she has delivered and keeps her listed', () => {
    show({ deliveredAt: ago(60) });
    expect(screen.getByText('คลอดแล้ว')).toBeInTheDocument();
    expect(screen.getByText('AN001')).toBeInTheDocument();
  });
  it.each([
    ['CRITICAL', 'ALERT'],
    ['ALERT', 'ALERT'],
    ['WARN', 'WARN'],
  ] as const)('partograph %s reads %s', (partographSeverity, text) => {
    show({ partographSeverity });
    expect(screen.getByText(text)).toBeInTheDocument();
  });
  it('the first high-risk row is lit', () => {
    const { container } = show();
    expect((container.querySelector('[data-testid="patient-row"]') as HTMLElement).style.background).toContain('linear-gradient');
  });
  it('opens the patient', () => {
    const { container } = show();
    fireEvent.click(container.querySelector('[data-testid="patient-row"]')!);
    expect(push).toHaveBeenCalledWith('/patients/10670-AN001');
  });
  it('an empty board points at the pregnancies to watch', () => {
    render(<KioskLaborTable patients={[]} ancFallback={{ hr3: 6, dueSoon: 9 }} />);
    expect(screen.getByText('ไม่มีผู้คลอดเสี่ยงสูงในห้องคลอดขณะนี้')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'ครรภ์เสี่ยงสูง HR3 6 ราย' })).toBeInTheDocument();
  });
});
