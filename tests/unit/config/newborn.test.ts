import { describe, expect, it } from 'vitest';
import { infantSexTh } from '@/config/newborn';

describe('infantSexTh', () => {
  it.each([
    ['1', 'ชาย'],
    ['2', 'หญิง'],
    [1, 'ชาย'],
    ['M', 'ชาย'],
    ['F', 'หญิง'],
  ])('reads %s as %s', (code, word) => expect(infantSexTh(code)).toBe(word));

  it.each([null, undefined, '', '0', '3', 'X', 'constructor'])('does not guess from %s', (code) =>
    expect(infantSexTh(code)).toBeNull(),
  );
});
