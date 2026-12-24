import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { HighRiskSection } from '@/components/dashboard/province/HighRiskSection';
import { makeHighRiskPatient } from '../../../../helpers/dashboard-fixtures';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));

describe('HighRiskSection', () => {
  it('titles the list in Thai and quotes the server total, not the row count', () => {
    render(
      <HighRiskSection
        patients={[makeHighRiskPatient()]}
        isLoading={false}
        summary={{ totalActive: 1234, totalHigh: 9, totalMedium: 5, totalLow: 1220 }}
      />,
    );
    expect(screen.getByRole('region', { name: 'ผู้คลอดในห้องคลอด' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'ทั้งหมด 1,234' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'เสี่ยงสูง 9' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'คำอธิบาย: ผู้คลอดในห้องคลอด' })).toBeInTheDocument();
  });
});
