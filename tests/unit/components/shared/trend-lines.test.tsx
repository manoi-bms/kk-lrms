import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { TrendLines } from '@/components/charts/TrendLines';

const props = {
  label: 'ความดัน',
  unit: 'mmHg',
  points: ['1 ต.ค.', '1 พ.ย.', '1 ธ.ค.'],
  series: [
    { key: 'sys', label: 'ตัวบน', values: [120, null, 150] },
    { key: 'dia', label: 'ตัวล่าง', values: [80, 85, 95] },
  ],
  marks: [{ value: 140, label: '140' }],
};

describe('TrendLines', () => {
  it('is one picture with a read-out of every reading', () => {
    render(<TrendLines {...props} />);
    expect(screen.getByRole('img').getAttribute('aria-label')).toBe(
      'ความดัน (mmHg): ตัวบน 1 ต.ค. 120, 1 ธ.ค. 150; ตัวล่าง 1 ต.ค. 80, 1 พ.ย. 85, 1 ธ.ค. 95',
    );
  });

  it('draws a dot per reading and never joins the line across a gap', () => {
    const { container } = render(<TrendLines {...props} />);
    expect(container.querySelectorAll('[data-dot="sys"]')).toHaveLength(2);
    expect(container.querySelectorAll('[data-dot="dia"]')).toHaveLength(3);
    expect(container.querySelectorAll('polyline[data-line="sys"]')).toHaveLength(0);
    expect(container.querySelectorAll('polyline[data-line="dia"]')).toHaveLength(1);
  });

  it('names each line at its end and labels the threshold', () => {
    render(<TrendLines {...props} />);
    expect(screen.getByText('ตัวบน 150')).toBeInTheDocument();
    expect(screen.getByText('ตัวล่าง 95')).toBeInTheDocument();
    expect(screen.getByText('140')).toBeInTheDocument();
  });

  it('pointing at a date shows the readings of that day', () => {
    const { container } = render(<TrendLines {...props} />);
    fireEvent.mouseEnter(container.querySelectorAll('[data-hit]')[1]);
    expect(screen.getByTestId('trend-tooltip')).toHaveTextContent('1 พ.ย.');
    expect(screen.getByTestId('trend-tooltip')).toHaveTextContent('ตัวบน—');
    expect(screen.getByTestId('trend-tooltip')).toHaveTextContent('ตัวล่าง85');
  });

  it('with many readings keeps only the last dot, and the one pointed at', () => {
    const values = Array.from({ length: 30 }, (_, i) => 100 + i);
    const { container } = render(
      <TrendLines
        label="ชีพจร"
        unit="bpm"
        points={values.map((v) => `t${v}`)}
        series={[{ key: 'hr', label: 'ชีพจร', values }]}
      />,
    );
    expect(container.querySelectorAll('[data-dot="hr"]')).toHaveLength(1);
    fireEvent.mouseEnter(container.querySelectorAll('[data-hit]')[3]);
    expect(container.querySelectorAll('[data-dot="hr"]')).toHaveLength(2);
  });

  it('draws nothing when nothing was measured', () => {
    const { container } = render(
      <TrendLines {...props} series={[{ key: 'a', label: 'ก', values: [null, null, null] }]} />,
    );
    expect(container).toBeEmptyDOMElement();
  });

  it('uses the height for a small range such as a shock index', () => {
    const { container } = render(
      <TrendLines
        label="Shock index"
        unit=""
        points={['08:00', '09:00']}
        series={[{ key: 'si', label: 'ล่าสุด', values: [0.6, 1.4] }]}
        marks={[]}
      />,
    );
    const ys = container
      .querySelector('polyline')!
      .getAttribute('points')!
      .split(' ')
      .map((p) => Number(p.split(',')[1]));
    const height = Number(container.querySelector('svg')!.getAttribute('viewBox')!.split(' ')[3]);
    expect(Math.abs(ys[0] - ys[1])).toBeGreaterThan(height * 0.6);
  });
});
