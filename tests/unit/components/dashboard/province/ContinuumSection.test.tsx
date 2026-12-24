import { describe, it, expect } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { ContinuumSection } from '@/components/dashboard/province/ContinuumSection';
import { ANC_REGISTRY_LABEL_TH } from '@/config/anc-freshness';
import { makeContinuum, makeStageKPIs } from '../../../../helpers/dashboard-fixtures';

describe('ContinuumSection', () => {
  it('links each board number to its board', () => {
    render(<ContinuumSection continuum={makeContinuum()} delivered={makeStageKPIs().delivered} />);
    expect(screen.getByRole('region', { name: 'ฝากครรภ์และการส่งต่อ' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: `${ANC_REGISTRY_LABEL_TH} 1,169` })).toHaveAttribute('href', '/pregnancies');
    expect(screen.getByRole('link', { name: 'ครรภ์เสี่ยงสูง HR3 106' })).toHaveAttribute('href', '/pregnancies?risk=HR3');
    expect(screen.getByRole('link', { name: /ใกล้คลอด ≤\d+ วัน 172/ })).toHaveAttribute('href', '/pregnancies?cohort=due_soon');
    const ref = screen.getByTestId('continuum-referrals');
    expect(within(ref).getByText('31')).toBeInTheDocument();
    expect(within(ref).getByText('วันนี้ 2 ราย')).toBeInTheDocument();
  });
  it('HR3 is amber, not red — red is reserved for acute intrapartum risk', () => {
    render(<ContinuumSection continuum={makeContinuum()} delivered={makeStageKPIs().delivered} />);
    expect(within(screen.getByTestId('continuum-hr3')).getByText('106')).toHaveClass('text-warn-text');
  });
  it('adds this month’s births with the two outcomes that need a look', () => {
    render(<ContinuumSection continuum={makeContinuum()} delivered={makeStageKPIs().delivered} />);
    const born = screen.getByTestId('continuum-delivered');
    expect(within(born).getByRole('link')).toHaveAttribute('href', '/outcomes');
    expect(born).toHaveTextContent('40');
    expect(born).toHaveTextContent('น้ำหนักน้อย 4');
    expect(born).toHaveTextContent('Apgar ต่ำ 3');
  });
  it('the ANC registry tile explains its criteria', () => {
    render(<ContinuumSection continuum={makeContinuum()} delivered={makeStageKPIs().delivered} />);
    expect(screen.getByRole('button', { name: `คำอธิบาย: ${ANC_REGISTRY_LABEL_TH}` })).toBeInTheDocument();
  });
});
