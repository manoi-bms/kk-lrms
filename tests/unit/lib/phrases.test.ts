import { describe, expect, it } from 'vitest';
import { phrases } from '@/lib/phrases';

describe('phrases', () => {
  it('splits at spaces but keeps a number with its noun and its unit', () => {
    expect(phrases('โรงพยาบาล 26 แห่ง ข้อมูลสด 1,006 แห่ง')).toEqual([
      'โรงพยาบาล\u00a026\u00a0แห่ง',
      'ข้อมูลสด\u00a01,006\u00a0แห่ง',
    ]);
    expect(phrases('2 รายเลยกำหนดคลอด ยังไม่มีบันทึกคลอด')).toEqual([
      '2\u00a0รายเลยกำหนดคลอด',
      'ยังไม่มีบันทึกคลอด',
    ]);
    expect(phrases('ฝากครรภ์')).toEqual(['ฝากครรภ์']);
  });
});
