import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { RiskRuleList } from '@/components/shared/RiskRuleList';

describe('RiskRuleList', () => {
  it('puts the gravest rule first and the hospital’s own wording last', () => {
    render(<RiskRuleList rules={['เคยแท้งบุตร', 'hr1_height', 'hr2_bp']} />);
    const levels = screen
      .getAllByRole('listitem')
      .map((li) => li.querySelector('[data-risk]')?.getAttribute('data-risk') ?? li.textContent);
    expect(levels).toEqual(['HR2', 'HR1', 'เคยแท้งบุตร']);
  });
});
