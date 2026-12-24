import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { SplitBar, SplitLegend, type SplitPart } from '@/components/shared/SplitBar';
import { ScaleTrack } from '@/components/shared/ScaleTrack';
import { CountBars } from '@/components/charts/CountBars';

const PARTS: SplitPart[] = [
  { key: 'a', label: 'ต่ำ', count: 1814, swatch: 'bg-ok', testId: 'part-a' },
  { key: 'b', label: 'กลาง', count: 0, swatch: 'bg-warn', testId: 'part-b' },
  { key: 'c', label: 'สูง', count: 106, swatch: 'bg-danger', testId: 'part-c' },
];

describe('SplitBar', () => {
  it('draws one segment per non-empty part, sized by count, and reads out every part', () => {
    render(<SplitBar label="ความเสี่ยง" unit="ราย" parts={PARTS} />);
    const bar = screen.getByRole('img', { name: 'ความเสี่ยง: ต่ำ 1,814 ราย, กลาง 0 ราย, สูง 106 ราย' });
    const segments = [...bar.querySelectorAll<HTMLElement>('[data-segment]')];
    expect(segments.map((s) => s.dataset.segment)).toEqual(['a', 'c']);
    expect(segments[0].style.flexGrow).toBe('1814');
  });
});

describe('SplitLegend', () => {
  it('as a filter: each part is a toggle with its count', () => {
    const onSelect = vi.fn();
    render(<SplitLegend label="กรองตามความเสี่ยง" unit="ราย" parts={PARTS} value="c" onSelect={onSelect} />);
    const group = screen.getByRole('group', { name: 'กรองตามความเสี่ยง' });
    expect(within(group).getByRole('button', { name: /สูง 106 ราย/ })).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(within(group).getByTestId('part-a'));
    expect(onSelect).toHaveBeenCalledWith('a');
  });
  it('without a filter it is plain text, not dead buttons', () => {
    render(<SplitLegend label="สรุป" unit="แห่ง" parts={PARTS} />);
    expect(screen.queryByRole('button')).toBeNull();
    expect(screen.getByTestId('part-c')).toHaveTextContent('สูง 106 แห่ง');
  });
  it('shows a dash, never a zero, while the counts are unknown', () => {
    render(<SplitLegend label="สรุป" unit="ราย" parts={[{ ...PARTS[0], count: null }]} />);
    expect(screen.getByTestId('part-a')).toHaveTextContent('—');
    expect(screen.getByTestId('part-a')).not.toHaveTextContent('0');
  });
});

describe('ScaleTrack', () => {
  it('fills by share of the scale, clamps, and marks the thresholds', () => {
    const { container, rerender } = render(<ScaleTrack value={30} max={40} marks={[34]} fillClass="bg-brand" />);
    const fill = () => container.querySelector<HTMLElement>('[data-fill]');
    expect(fill()?.style.width).toBe('75%');
    expect(container.querySelector<HTMLElement>('[data-mark]')?.style.left).toBe('85%');
    rerender(<ScaleTrack value={44} max={40} marks={[]} fillClass="bg-brand" />);
    expect(fill()?.style.width).toBe('100%');
    rerender(<ScaleTrack value={null} max={40} marks={[]} fillClass="bg-brand" />);
    expect(fill()).toBeNull();
  });
});

describe('CountBars', () => {
  it('reads out every column and shows a zero day as an empty column', () => {
    render(
      <CountBars
        label="ส่งต่อรายวัน"
        unit="ราย"
        items={[
          { key: 'd1', label: '01/07', count: 0 },
          { key: 'd2', label: '02/07', count: 8, note: 'LBW 2' },
        ]}
      />,
    );
    const chart = screen.getByRole('img', { name: 'ส่งต่อรายวัน: 01/07 0 ราย, 02/07 8 ราย LBW 2' });
    const bars = [...chart.querySelectorAll<HTMLElement>('[data-bar]')];
    // The bar grows by its count and the space above it by what is missing, so
    // each number sits right on top of its own column.
    expect(bars.map((b) => b.style.flexGrow)).toEqual(['0', '8']);
    const gaps = [...chart.querySelectorAll<HTMLElement>('[data-gap]')];
    expect(gaps.map((g) => g.style.flexGrow)).toEqual(['8', '0']);
  });
});
