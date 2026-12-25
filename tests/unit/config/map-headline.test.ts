import { describe, expect, it } from 'vitest';
import { mapHeadline } from '@/config/page-headlines';

describe('mapHeadline', () => {
  it('says how many women are on the map and how many are not', () => {
    expect(
      mapHeadline({ total: 1267, areas: 195, outside: 200, unknown: 3 }),
    ).toEqual({
      title: 'หญิงตั้งครรภ์ 1,064 ราย อยู่ใน 195 ตำบลของจังหวัด',
      attention: 'อีก 200 รายอยู่นอกจังหวัด และ 3 รายไม่มีที่อยู่',
      attentionTone: 'calm',
    });
  });

  it('says nothing more when every woman is on the map', () => {
    expect(mapHeadline({ total: 5, areas: 2, outside: 0, unknown: 0 })).toEqual({
      title: 'หญิงตั้งครรภ์ 5 ราย อยู่ใน 2 ตำบลของจังหวัด',
    });
  });

  it('does not speak of zero while the figures are not known', () => {
    expect(mapHeadline(null)).toEqual({ title: 'แผนที่จังหวัด' });
    expect(mapHeadline({ total: 0, areas: 0, outside: 0, unknown: 0 })).toEqual({
      title: 'ยังไม่มีหญิงตั้งครรภ์ในทะเบียน',
    });
  });
});
