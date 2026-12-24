import { describe, expect, it } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { ScreeningSection } from '@/components/dashboard/province/ScreeningSection';
import { makeScreeningOverview } from '../../../../helpers/dashboard-fixtures';

const rows = (name: RegExp) =>
  within(screen.getByRole('table', { name }))
    .getAllByRole('row')
    .map((r) => {
      const link = within(r).queryByRole('link');
      return [
        within(r).getByRole('rowheader').textContent,
        within(r).getByRole('cell').textContent,
        link?.getAttribute('href') ?? null,
      ];
    });

describe('ScreeningSection', () => {
  it('says how many women have high blood sugar, and each count opens its list', () => {
    render(<ScreeningSection screening={makeScreeningOverview()} />);
    expect(rows(/เบาหวานขณะตั้งครรภ์/)).toEqual([
      ['น้ำตาลในเลือดสูงขณะตั้งครรภ์', '118', '/pregnancies?cohort=glucose_high'],
      ['GCT สูง ยังไม่มีผล OGTT', '21', '/pregnancies?cohort=glucose_ogtt'],
      ['ผลน้ำตาลสูงบางค่า ยังสรุปไม่ได้', '9', '/pregnancies?cohort=glucose_review'],
      ['ถึงช่วงตรวจ ยังไม่มีผลตรวจน้ำตาล', '610', '/pregnancies?cohort=glucose_untested'],
      ['ยังไม่ถึงช่วงตรวจ หรือไม่ทราบอายุครรภ์', '420', null],
      ['ผลน้ำตาลไม่ถึงเกณฑ์เบาหวาน', '89', null],
    ]);
  });

  it('counts Down syndrome screening, without a list where the result is restricted', () => {
    render(<ScreeningSection screening={makeScreeningOverview()} />);
    expect(rows(/ดาวน์ซินโดรม/)).toEqual([
      ['เสี่ยงสูงหรือโครโมโซมผิดปกติ', '2', null],
      ['ยังไม่มีผลในระบบ', '1,150', '/pregnancies?cohort=down_untested'],
      ['รอผล หรือระบบอ่านผลไม่ได้', '3', null],
      ['ยังไม่ถึงช่วงตรวจ', '100', null],
      ['เสี่ยงต่ำหรือโครโมโซมปกติ', '12', null],
    ]);
  });

  it('a zero is not a link', () => {
    const o = makeScreeningOverview();
    o.glucose.diabetes = 0;
    render(<ScreeningSection screening={o} />);
    expect(rows(/เบาหวานขณะตั้งครรภ์/)[0]).toEqual(['น้ำตาลในเลือดสูงขณะตั้งครรภ์', '0', null]);
  });

  it('never uses green, and says when it could not be worked out', () => {
    const { container, rerender } = render(<ScreeningSection screening={makeScreeningOverview()} />);
    expect(container.innerHTML).not.toMatch(/ok-text|bg-ok|risk-low/);
    rerender(<ScreeningSection screening={null} />);
    expect(screen.queryByRole('table')).toBeNull();
    expect(container).toHaveTextContent('ยังคำนวณไม่ได้');
  });
});
