// ContractionTable component tests
import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { ContractionTable } from '@/components/patient/ContractionTable';
import type { ContractionEntry } from '@/types/api';

const sampleContractions: ContractionEntry[] = [
  {
    measuredAt: '2026-01-15T10:00:00Z',
    per10Min: 5,
    durationSec: 40,
    intensity: 'MILD',
  },
  {
    measuredAt: '2026-01-15T10:10:00Z',
    per10Min: 3,
    durationSec: 50,
    intensity: 'MODERATE',
  },
  {
    measuredAt: '2026-01-15T10:20:00Z',
    per10Min: 2,
    durationSec: 60,
    intensity: 'STRONG',
  },
];

describe('ContractionTable', () => {
  it('renders table headers', () => {
    render(<ContractionTable contractions={sampleContractions} />);
    expect(screen.getByText('เวลา')).toBeTruthy();
    expect(screen.getByText('ครั้งใน 10 นาที')).toBeTruthy();
    expect(screen.getByText('นานครั้งละ (วินาที)')).toBeTruthy();
    expect(screen.getByText('ความรุนแรง')).toBeTruthy();
  });

  it('renders contraction rows with correct data', () => {
    render(<ContractionTable contractions={sampleContractions} />);
    // Check rate values
    expect(screen.getByText('5')).toBeTruthy();
    expect(screen.getByText('3')).toBeTruthy();
    expect(screen.getByText('2')).toBeTruthy();
    // Check duration values
    expect(screen.getByText('40')).toBeTruthy();
    expect(screen.getByText('50')).toBeTruthy();
    expect(screen.getByText('60')).toBeTruthy();
  });

  it('shows intensity badge MILD as เบา', () => {
    render(<ContractionTable contractions={[sampleContractions[0]]} />);
    expect(screen.getByText('เบา')).toBeTruthy();
  });

  it('shows intensity badge MODERATE as ปานกลาง', () => {
    render(<ContractionTable contractions={[sampleContractions[1]]} />);
    expect(screen.getByText('ปานกลาง')).toBeTruthy();
  });

  it('shows intensity badge STRONG as รุนแรง', () => {
    render(<ContractionTable contractions={[sampleContractions[2]]} />);
    expect(screen.getByText('รุนแรง')).toBeTruthy();
  });

  it('shows empty state when no contractions', () => {
    render(<ContractionTable contractions={[]} />);
    expect(screen.getByText('ยังไม่มีข้อมูลการหดรัดตัว')).toBeTruthy();
  });

  it('does not render table when no contractions', () => {
    const { container } = render(<ContractionTable contractions={[]} />);
    expect(container.querySelector('table')).toBeNull();
  });

  it('renders section header', () => {
    render(<ContractionTable contractions={sampleContractions} />);
    expect(screen.getByText('การหดรัดตัวของมดลูก (UC)')).toBeTruthy();
  });

  it('shows a dash for what was not recorded', () => {
    const partial: ContractionEntry[] = [
      {
        measuredAt: '2026-01-15T10:00:00Z',
        per10Min: null,
        durationSec: 40,
        intensity: null,
      },
    ];
    render(<ContractionTable contractions={partial} />);
    // Neither the rate nor the strength is invented.
    expect(screen.getAllByText('-')).toHaveLength(2);
    expect(screen.queryByText('เบา')).toBeNull();
  });
});
