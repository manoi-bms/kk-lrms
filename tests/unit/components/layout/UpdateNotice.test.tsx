import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

vi.mock('@/config/build', async (original) => ({
  ...(await original<typeof import('@/config/build')>()),
  BUILD_ID: 'aaa1111',
}));

import { UpdateNotice } from '@/components/layout/UpdateNotice';

describe('UpdateNotice', () => {
  it('stays away while the page is up to date or the server has not said', () => {
    const { container, rerender } = render(<UpdateNotice servedBuild={null} />);
    expect(container).toBeEmptyDOMElement();
    rerender(<UpdateNotice servedBuild="aaa1111" />);
    expect(container).toBeEmptyDOMElement();
  });

  it('asks to save first, and reloads only when told to', async () => {
    const onReload = vi.fn();
    render(<UpdateNotice servedBuild="bbb2222" onReload={onReload} />);
    const notice = screen.getByRole('status');
    expect(notice).toHaveTextContent('มีเวอร์ชันใหม่');
    expect(notice).toHaveTextContent('บันทึกงานที่ค้างไว้ก่อน');
    expect(onReload).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole('button', { name: 'โหลดหน้าใหม่' }));
    expect(onReload).toHaveBeenCalledOnce();
  });
});
