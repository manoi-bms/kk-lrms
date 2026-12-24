/* @vitest-environment jsdom */
// What the map says when the pointer rests on a hospital.
import { describe, expect, it } from 'vitest';
import { render } from '@testing-library/react';
import { HospitalMapTooltip } from '@/components/dashboard/HospitalMapTooltip';
import { makeHospital } from '../../../helpers/dashboard-fixtures';

const hoursAgo = (h: number) => new Date(Date.now() - h * 3_600_000).toISOString();
const text = (over: Parameters<typeof makeHospital>[0]) =>
  render(<HospitalMapTooltip name="รพ.พล" hospital={makeHospital(over)} />).container.textContent;

describe('HospitalMapTooltip', () => {
  it('counts women in labour by risk, and pregnancies with their HR3 share', () => {
    const shown = text({
      lastSyncAt: hoursAgo(1),
      counts: { low: 1, medium: 0, high: 2, total: 3 },
      ancCounts: { total: 40, hr3: 5 },
    });
    expect(shown).toMatch(/รพ\.พล/);
    expect(shown).toMatch(/ในห้องคลอด3 ราย/);
    expect(shown).toMatch(/เสี่ยงสูง 2/);
    expect(shown).not.toMatch(/ปานกลาง/);
    expect(shown).toMatch(/ฝากครรภ์40 ราย/);
    expect(shown).toMatch(/HR3 5/);
  });

  it('says zero only from data less than a day old', () => {
    const none = {
      counts: { low: 0, medium: 0, high: 0, total: 0 },
      ancCounts: { total: 0, hr3: 0 },
    };
    expect(text({ ...none, lastSyncAt: hoursAgo(2) })).toMatch(/ในห้องคลอด0 ราย/);
    expect(text({ ...none, lastSyncAt: hoursAgo(30) })).toMatch(/ในห้องคลอดไม่ทราบ/);
    expect(text({ ...none, lastSyncAt: null })).toMatch(/ฝากครรภ์ไม่ทราบ/);
  });

  it('says how old the data is, in Thai', () => {
    const shown = text({ lastSyncAt: hoursAgo(3) });
    expect(shown).toMatch(/ข้อมูลเมื่อ 3 ชั่วโมงที่แล้ว/);
    expect(shown).not.toMatch(/SYNC|LABOR|ANC|→/);
    expect(text({ lastSyncAt: null })).toMatch(/ยังไม่เคยซิงค์/);
  });

  it('a pin with no record at all does not read as empty', () => {
    const { container } = render(<HospitalMapTooltip name="รพ.ใหม่" hospital={undefined} />);
    expect(container.textContent).toMatch(/ในห้องคลอดไม่ทราบ/);
  });
});
