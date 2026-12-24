import { describe, expect, it } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { MaternalWatchSection } from '@/components/dashboard/province/MaternalWatchSection';
import { makeWatchOverview } from '../../../../helpers/dashboard-fixtures';

const table = (name: RegExp) => screen.getByRole('table', { name });
const row = (name: RegExp, key: string) => within(table(name)).getByTestId(`watch-row-${key}`);
const cells = (r: HTMLElement) =>
  within(r)
    .getAllByRole('cell')
    .map((c) => c.textContent);

describe('MaternalWatchSection', () => {
  it('counts each condition for women in labour, from the server', () => {
    render(<MaternalWatchSection watch={makeWatchOverview()} />);
    expect(table(/ในห้องคลอด 19 ราย/)).toBeInTheDocument();
    expect(cells(row(/ในห้องคลอด/, 'shock'))).toEqual(['1', '0', '–']);
    expect(cells(row(/ในห้องคลอด/, 'pih'))).toEqual(['0', '1', '4']);
    expect(cells(row(/ในห้องคลอด/, 'pph'))).toEqual(['0', '0', '3']);
  });

  it('counts pregnancies and opens the matching list', () => {
    render(<MaternalWatchSection watch={makeWatchOverview()} />);
    const pih = row(/1,267 ราย/, 'pih');
    expect(cells(pih)).toEqual(['2', '35', '126']);
    const links = within(pih).getAllByRole('link');
    expect(links.map((l) => l.getAttribute('href'))).toEqual([
      '/pregnancies?cohort=pih_danger',
      '/pregnancies?cohort=pih_warn',
      '/pregnancies?cohort=pih_risk',
    ]);
    expect(links[0]).toHaveAccessibleName(/PIH.*ต้องดูทันที.*2 ราย/);
    expect(cells(row(/1,267 ราย/, 'pph'))).toEqual(['–', '–', '100']);
  });

  it('says how many women had too little data, and never uses green', () => {
    const { container } = render(<MaternalWatchSection watch={makeWatchOverview()} />);
    expect(row(/ในห้องคลอด/, 'shock')).toHaveTextContent('ข้อมูลไม่พอ 11 ราย');
    expect(row(/1,267 ราย/, 'pih')).toHaveTextContent('ข้อมูลไม่พอ 191 ราย');
    expect(container.innerHTML).not.toMatch(/ok-text|bg-ok|risk-low/);
  });

  it('marks the thresholds as provisional', () => {
    render(<MaternalWatchSection watch={makeWatchOverview()} />);
    expect(screen.getByRole('region', { name: 'เฝ้าระวังมารดา' })).toHaveTextContent('เกณฑ์ชั่วคราว');
  });

  it('says it could not be worked out, and what to do meanwhile', () => {
    render(<MaternalWatchSection watch={null} />);
    expect(screen.queryByRole('table')).toBeNull();
    expect(screen.getByText(/ยังคำนวณไม่ได้.*หน้าผู้ป่วย/)).toBeInTheDocument();
  });
});
