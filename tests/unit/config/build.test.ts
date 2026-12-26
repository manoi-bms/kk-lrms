import { describe, expect, it } from 'vitest';
import { isOtherBuild } from '@/config/build';

describe('isOtherBuild', () => {
  it('is true only when the server is known to run something else', () => {
    expect(isOtherBuild('bbb2222', 'aaa1111')).toBe(true);
    expect(isOtherBuild('aaa1111', 'aaa1111')).toBe(false);
    expect(isOtherBuild(null, 'aaa1111')).toBe(false);
    expect(isOtherBuild(undefined, 'aaa1111')).toBe(false);
    expect(isOtherBuild('', 'aaa1111')).toBe(false);
  });

  it('says nothing about builds without a number', () => {
    expect(isOtherBuild('dev', 'aaa1111')).toBe(false);
    expect(isOtherBuild('bbb2222', 'dev')).toBe(false);
  });
});
