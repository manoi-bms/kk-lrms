import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { HospitalList } from '@/components/dashboard/province/HospitalList';
import { ConnectionStatus } from '@/types/domain';
import { makeHospital } from '../../../../helpers/dashboard-fixtures';

const quiet = makeHospital({ hcode: '10999', name: 'รพ.เงียบ', counts: { low: 0, medium: 0, high: 0, total: 0 }, ancCounts: { total: 0, hr3: 0 } });
const low = makeHospital({ hcode: '10671', name: 'รพ.ชุมแพ', counts: { low: 4, medium: 0, high: 0, total: 4 } });
const high = makeHospital({ hcode: '10670', name: 'รพ.ขอนแก่น', counts: { low: 0, medium: 0, high: 1, total: 1 } });

describe('HospitalList', () => {
  it('puts hospitals with high-risk labour first and links each to its page', () => {
    render(<HospitalList hospitals={[quiet, low, high]} />);
    const rows = screen.getAllByTestId('hospital-row');
    expect(rows.map((r) => r.getAttribute('href'))).toEqual(['/hospitals/10670', '/hospitals/10671', '/hospitals/10999']);
    expect(rows[0]).toHaveTextContent('เสี่ยงสูง 1');
    expect(rows[1]).toHaveTextContent('4 ราย');
  });
  it('says in words how fresh each hospital is', () => {
    render(<HospitalList hospitals={[makeHospital({ lastSyncAt: null })]} />);
    expect(screen.getByTestId('hospital-row')).toHaveTextContent('ยังไม่เคยซิงค์');
  });
  it('a short list links to the rest', () => {
    render(<HospitalList hospitals={[quiet, low, high]} limit={2} />);
    expect(screen.getAllByTestId('hospital-row')).toHaveLength(2);
    expect(screen.getByRole('link', { name: 'ดูโรงพยาบาลทั้งหมด 3 แห่ง' })).toHaveAttribute('href', '/hospitals');
  });
  it('names a lost connection in words', () => {
    render(<HospitalList hospitals={[makeHospital({ connectionStatus: ConnectionStatus.OFFLINE })]} />);
    expect(screen.getByTestId('hospital-row')).toHaveTextContent('ออฟไลน์');
  });
});
