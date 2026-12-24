// The old helper matched single letters, so BREECH (has a C) and TRANSVERSE
// (has a V) were both shown as CEPHALIC. Every value below is one the
// hospitals really record.
import { describe, expect, it } from 'vitest';
import { fetalPosition } from '@/lib/fetal-position';

describe('fetalPosition', () => {
  it.each([
    ['BREECH', 'ท่าก้น'],
    ['TRANSVERSE', 'ท่าขวาง'],
    ['FOOT', 'ท่าเท้า'],
    [' breech ', 'ท่าก้น'],
  ])('%s is named and marked as not head-down', (recorded, text) => {
    expect(fetalPosition(recorded)).toEqual({ text, notHeadDown: true });
  });

  it.each(['LOA', 'ROA', 'OPP', 'ไม่ทราบ', 'LOT', 'VERTEX'])(
    '%s is shown exactly as recorded, never guessed at',
    (recorded) => {
      expect(fetalPosition(recorded)).toEqual({ text: recorded, notHeadDown: false });
    },
  );

  it.each([null, undefined, '', '  '])('%j is no record', (recorded) => {
    expect(fetalPosition(recorded)).toEqual({ text: null, notHeadDown: false });
  });
});
