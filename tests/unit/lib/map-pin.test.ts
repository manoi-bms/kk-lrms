import { describe, it, expect } from 'vitest';
import { countPin, pinRisk } from '@/lib/map-pin';
import { makeHospital } from '../../helpers/dashboard-fixtures';

const pin = (over = {}) => {
  const p = countPin({
    color: '#123456',
    count: 0,
    isHigh: false,
    isSelected: false,
    isOffline: false,
    ...over,
  });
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

describe('pinRisk — green is a claim, so it needs data', () => {
  const now = new Date('2026-12-24T12:00:00Z');
  const ago = (h: number) => new Date(now.getTime() - h * 3_600_000).toISOString();
  const none = { low: 0, medium: 0, high: 0, total: 0 };
  const site = (over = {}) =>
    makeHospital({ counts: none, ancCounts: { total: 5, hr3: 0 }, lastSyncAt: ago(1), ...over });

  it('data from the last day with nobody at risk is low', () => {
    expect(pinRisk(site(), now)).toBe('low');
    expect(pinRisk(site({ lastSyncAt: ago(23) }), now)).toBe('low');
  });
  it('a hospital that never sent data, or not for a day, is unknown rather than low', () => {
    expect(pinRisk(site({ lastSyncAt: null, syncStatus: 'NEVER_SYNCED' }), now)).toBe('unknown');
    expect(pinRisk(site({ lastSyncAt: ago(25) }), now)).toBe('unknown');
    expect(pinRisk(site({ lastSyncAt: ago(25), counts: { ...none, low: 1, total: 1 } }), now)).toBe(
      'unknown',
    );
    expect(pinRisk(undefined, now)).toBe('unknown');
  });
  it('a known risk stays on the map however old the data is', () => {
    expect(
      pinRisk(site({ lastSyncAt: ago(50), counts: { ...none, high: 1, total: 1 } }), now),
    ).toBe('high');
    expect(pinRisk(site({ lastSyncAt: ago(50), ancCounts: { total: 5, hr3: 1 } }), now)).toBe(
      'medium',
    );
  });
});
