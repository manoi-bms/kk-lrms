import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MaternalWatchCard } from '@/components/patient/detail/MaternalWatchCard';
import { evaluateWatch, type WatchReading } from '@/services/maternal-watch';

const at = new Date(Date.now() - 20 * 60_000).toISOString();
const reading = (over: Partial<WatchReading> = {}): WatchReading => ({
  at,
  pulse: null,
  sbp: null,
  dbp: null,
  respiratoryRate: null,
  temperature: null,
  spo2: null,
  bloodLossMl: null,
  urineProtein: null,
  ...over,
});
const row = (key: string) => screen.getByTestId(`watch-${key}`);

describe('MaternalWatchCard', () => {
  it('shows the shock index with the pulse and pressure it came from', () => {
    render(
      <MaternalWatchCard
        watch={evaluateWatch({
          readings: [reading({ pulse: 126, sbp: 84, dbp: 50 })],
          deliveredAt: null,
          factors: ['prev_csection'],
          factorsKnown: true,
        })}
      />,
    );
    expect(row('shock')).toHaveTextContent('1.50');
    expect(row('shock')).toHaveTextContent('ต้องดูทันที');
    expect(row('shock')).toHaveTextContent('ชีพจร 126 ความดันตัวบน 84');
    expect(row('pph')).toHaveTextContent('มีความเสี่ยง');
    expect(row('pph')).toHaveTextContent('เคยผ่าตัดคลอด');
  });

  it('with nothing recorded, says what is missing and never that she is fine', () => {
    const { container } = render(
      <MaternalWatchCard
        watch={evaluateWatch({ readings: [], deliveredAt: null, factors: [], factorsKnown: false })}
      />,
    );
    for (const key of ['shock', 'pih', 'pph', 'meows']) {
      expect(row(key)).toHaveTextContent('ข้อมูลไม่พอ');
      expect(row(key)).toHaveTextContent('ยังไม่มีข้อมูล:');
    }
    expect(container).not.toHaveTextContent('ปกติ');
    expect(container.innerHTML).not.toMatch(/ok-text|bg-ok/);
  });

  // The page also lists other visits, where the same thing may well be recorded.
  it('says which records it looked in, before she is admitted', () => {
    const { pih } = evaluateWatch({ readings: [], deliveredAt: null, factors: [], factorsKnown: false });
    render(<MaternalWatchCard watch={{ pih }} readFrom="การฝากครรภ์" />);
    expect(row('pih')).toHaveTextContent('ยังไม่มีข้อมูลจากการฝากครรภ์: ความดันโลหิต');
  });

  it('says it could not be worked out, and that the rules are provisional', () => {
    render(<MaternalWatchCard watch={null} />);
    const card = screen.getByRole('region', { name: 'เฝ้าระวังมารดา' });
    expect(card).toHaveTextContent('ยังคำนวณไม่ได้');
    expect(card).toHaveTextContent('เกณฑ์ชั่วคราว');
  });
});
