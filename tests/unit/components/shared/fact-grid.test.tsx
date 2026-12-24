import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { FactGrid } from '@/components/shared/FactGrid';

const cell = (label: string) => screen.getByText(label).closest('[data-fact]') as HTMLElement;

describe('FactGrid', () => {
  it('pairs each label with its value and unit', () => {
    render(<FactGrid facts={[{ label: 'ชีพจร', value: 90, unit: 'ครั้ง/นาที' }]} />);
    expect(cell('ชีพจร')).toHaveTextContent('ชีพจร90 ครั้ง/นาที');
    expect(screen.getByText('ชีพจร').tagName).toBe('DT');
  });

  it('a missing value is a muted dash without a unit, whatever its tone', () => {
    render(<FactGrid facts={[{ label: 'Hb', value: null, unit: 'g/dL', tone: 'danger' }]} />);
    expect(cell('Hb')).toHaveTextContent(/^Hb—$/);
    expect(cell('Hb')).toHaveAttribute('data-tone', 'none');
  });

  it('zero is a value, not a gap', () => {
    render(<FactGrid facts={[{ label: 'บุตร', value: 0 }]} />);
    expect(cell('บุตร')).toHaveTextContent(/^บุตร0$/);
  });

  it('only the value carries the warning colour, and the note says why in words', () => {
    render(
      <FactGrid facts={[{ label: 'ความดัน', value: '165/100', tone: 'danger', note: 'สูงมาก' }]} />,
    );
    const c = cell('ความดัน');
    expect(c).toHaveAttribute('data-tone', 'danger');
    expect(c.querySelector('[data-value]')).toHaveClass('text-danger-text');
    expect(c.className).not.toMatch(/bg-|border/);
    expect(c).toHaveTextContent('สูงมาก');
  });
});
