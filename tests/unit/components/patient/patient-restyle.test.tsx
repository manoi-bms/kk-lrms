// tests/unit/components/patient/patient-restyle.test.tsx
import { describe, it, expect, vi } from 'vitest';
import { render, screen, act } from '@testing-library/react';
import { useRef } from 'react';
import { StickyPatientHeader } from '@/components/patient/StickyPatientHeader';
import { ReferralBanner } from '@/components/patient/ReferralBanner';
import { RiskLevel } from '@/types/domain';
import { COLOR } from '@/config/design-tokens';
import { hexToRgb } from '../../../helpers/color';

describe('StickyPatientHeader (B2)', () => {
  it('sticks under the shell header inside the content column, never fixed to the viewport', () => {
    let fire: (e: Array<{ isIntersecting: boolean }>) => void = () => {};
    vi.stubGlobal(
      'IntersectionObserver',
      class {
        constructor(cb: typeof fire) {
          fire = cb;
        }
        observe() {}
        disconnect() {}
      },
    );
    function Harness() {
      const ref = useRef<HTMLDivElement>(null);
      return (
        <>
          <div ref={ref} />
          <StickyPatientHeader
            name="นาง ทดสอบ ใจดี"
            hn="HN1"
            an="69000123"
            laborStatus="ACTIVE"
            hospitalName="รพ.ขอนแก่น"
            mainHeaderRef={ref}
          />
        </>
      );
    }
    const { container } = render(<Harness />);
    act(() => fire([{ isIntersecting: false }]));
    const bar = screen.getByRole('region', { name: 'แถบข้อมูลผู้คลอดย่อ' });
    expect(bar).toHaveTextContent('AN 69000123');
    expect(bar).toHaveTextContent('นาง ทดสอบ ใ.');
    expect(bar).not.toHaveTextContent('ใจดี');
    const anchor = bar.parentElement!;
    expect(anchor.className).toContain('sticky');
    expect(anchor.className).toContain('top-[var(--app-header-h,0px)]');
    expect(anchor.className).toContain('h-0');
    expect(container.innerHTML).not.toContain('fixed');
    expect(container.querySelector('header.sticky')).toBeNull(); // kiosk CSS must not catch it
    vi.unstubAllGlobals();
  });
});

describe('ReferralBanner on tokens', () => {
  it('does not repeat a recommendation that only differs in punctuation', () => {
    const { rerender } = render(
      <ReferralBanner score={12} riskLevel={RiskLevel.HIGH} recommendation="ควรประสานส่งต่อทันที!" />,
    );
    expect(screen.getAllByText(/ควรประสานส่งต่อทันที/)).toHaveLength(1);
    rerender(
      <ReferralBanner score={12} riskLevel={RiskLevel.HIGH} recommendation="โทรแจ้งแพทย์เวร" />,
    );
    expect(screen.getByText('โทรแจ้งแพทย์เวร')).toBeInTheDocument();
  });

  it('HIGH uses the risk tint and accent from RISK_LEVELS', () => {
    render(<ReferralBanner score={12} riskLevel={RiskLevel.HIGH} recommendation="ส่งต่อ" />);
    const banner = screen.getByRole('alert');
    expect(banner.style.backgroundColor).toBe(hexToRgb(COLOR.riskHighTint));
    expect(banner.style.borderLeftColor).toBe(hexToRgb(COLOR.riskHigh));
  });
});
