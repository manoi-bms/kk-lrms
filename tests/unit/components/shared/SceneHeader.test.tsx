import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { SceneHeader } from '@/components/shared/SceneHeader';

afterEach(() => {
  vi.unstubAllEnvs();
});

/** The attention line around a phrase: it carries the colour. */
const line = (phrase: string) => screen.getByText(phrase).closest('[data-tone]');

describe('SceneHeader', () => {
  it('has one h1 that reads as the whole sentence, urgent part included', () => {
    render(<SceneHeader scene="ward" title="มีผู้คลอด 4 ราย" attention="เตียง 06 ต้องประเมินด่วน" />);
    const headings = screen.getAllByRole('heading', { level: 1 });
    expect(headings).toHaveLength(1);
    expect(headings[0]).toHaveTextContent('มีผู้คลอด 4 ราย เตียง 06 ต้องประเมินด่วน');
  });

  it('marks the second line urgent only when it is', () => {
    const { rerender } = render(<SceneHeader scene="ward" title="ก" attention="ข" />);
    expect(line('ข')).toHaveClass('text-danger-text');
    rerender(<SceneHeader scene="ward" title="ก" attention="ข" attentionTone="calm" />);
    expect(line('ข')).not.toHaveClass('text-danger-text');
  });

  it('has a middle tone for work that is late but not an emergency', () => {
    render(<SceneHeader scene="referral" title="ก" attention="ข" attentionTone="warn" />);
    expect(line('ข')).toHaveClass('text-warn-text');
  });

  it('wraps between phrases, never inside "26 แห่ง"', () => {
    render(<SceneHeader scene="hospital" title="โรงพยาบาล 26 แห่ง ข้อมูลสด 6 แห่ง" />);
    const h1 = screen.getByRole('heading', { level: 1 });
    expect(h1).toHaveTextContent('โรงพยาบาล 26 แห่ง ข้อมูลสด 6 แห่ง');
    const parts = [...h1.querySelectorAll('[data-phrase]')].map((p) => p.textContent);
    expect(parts).toEqual(['โรงพยาบาล\u00a026\u00a0แห่ง', 'ข้อมูลสด\u00a06\u00a0แห่ง']);
  });

  it('keeps each finding of a list on one line', () => {
    render(
      <SceneHeader scene="ward" title="ก" attention={['ความดันสูงมาก 165/100', 'หัวใจทารกเร็ว 185']} />,
    );
    const parts = [...document.querySelectorAll('[data-tone] [data-phrase]')];
    expect(parts.map((p) => p.textContent)).toEqual(['ความดันสูงมาก 165/100', 'หัวใจทารกเร็ว 185']);
  });

  it('takes less height on a page about one person', () => {
    const { container, rerender } = render(<SceneHeader scene="ward" title="ก" />);
    expect(container.firstElementChild!.className).toContain('min-h-60');
    rerender(<SceneHeader scene="ward" title="ก" compact />);
    expect(container.firstElementChild!.className).not.toContain('min-h-60');
  });

  it('keeps the picture out of the accessibility tree', () => {
    const { container } = render(<SceneHeader scene="anc" title="ฝากครรภ์" />);
    expect(container.querySelector('img')).toHaveAttribute('alt', '');
    expect(screen.queryByRole('img')).toBeNull();
  });

  it('drops the picture, not the words, when pictures are switched off', () => {
    vi.stubEnv('NEXT_PUBLIC_ILLUSTRATIONS_ENABLED', 'false');
    const { container } = render(<SceneHeader scene="anc" title="ฝากครรภ์" />);
    expect(container.querySelector('img')).toBeNull();
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('ฝากครรภ์');
  });

  it('shows when the page data was read, and the page actions', () => {
    render(
      <SceneHeader
        scene="province"
        title="ภาพรวม"
        freshness={{ lastSyncAt: new Date().toISOString(), label: 'ข้อมูลหน้านี้ ณ' }}
        actions={<button type="button">รีเฟรช</button>}
      />,
    );
    expect(screen.getByRole('status')).toHaveTextContent('ข้อมูลหน้านี้ ณ');
    expect(screen.getByRole('button', { name: 'รีเฟรช' })).toBeInTheDocument();
  });

  it('a live picture takes the place of the painted one', () => {
    const { container } = render(
      <SceneHeader scene="province" title="ทั้งจังหวัด" visual={<div data-testid="live" />} />,
    );
    expect(screen.getByTestId('live')).toBeInTheDocument();
    expect(container.querySelector('img')).toBeNull();
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('ทั้งจังหวัด');
  });
});
