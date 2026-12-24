import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { SceneHeader } from '@/components/shared/SceneHeader';

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('SceneHeader', () => {
  it('has one h1 that reads as the whole sentence, urgent part included', () => {
    render(
      <SceneHeader scene="ward" title="มีผู้คลอด 4 ราย" attention="เตียง 06 ต้องประเมินด่วน" />,
    );
    const headings = screen.getAllByRole('heading', { level: 1 });
    expect(headings).toHaveLength(1);
    expect(headings[0]).toHaveTextContent('มีผู้คลอด 4 ราย เตียง 06 ต้องประเมินด่วน');
  });

  it('marks the second line urgent only when it is', () => {
    const { rerender } = render(<SceneHeader scene="ward" title="ก" attention="ข" />);
    expect(screen.getByText('ข')).toHaveClass('text-danger-text');
    rerender(<SceneHeader scene="ward" title="ก" attention="ข" attentionTone="calm" />);
    expect(screen.getByText('ข')).not.toHaveClass('text-danger-text');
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
});
