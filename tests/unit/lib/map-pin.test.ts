import { describe, it, expect } from 'vitest';
import { countPin } from '@/lib/map-pin';

const pin = (over = {}) => {
  const p = countPin({ color: '#123456', count: 0, isHigh: false, isSelected: false, isOffline: false, ...over });
  const el = document.createElement('div');
  el.innerHTML = p.html;
  return { ...p, el: el.firstElementChild as HTMLElement };
};

describe('countPin', () => {
  it('shows how many women are in labour there', () => {
    expect(pin({ count: 3 }).el.textContent).toBe('3');
  });
  it('a hospital with nobody in labour is a small dot, not a zero', () => {
    const dot = pin();
    expect(dot.el.textContent).toBe('');
    expect(dot.sizePx).toBeLessThan(pin({ count: 1 }).sizePx);
  });
  it('only high risk is filled; the rest are outlined', () => {
    expect(pin({ count: 1, isHigh: true }).el.className).toContain('kk-count-pin--high');
    expect(pin({ count: 1 }).el.className).not.toContain('kk-count-pin--high');
  });
  it('a hospital that is offline looks faded', () => {
    expect(pin({ count: 1, isOffline: true }).el.className).toContain('kk-count-pin--offline');
  });
});
