// One citizen ID, records from several hospitals: which of them are hers?
import { describe, expect, it } from 'vitest';
import { recordsOfHer, type IdentityRecord } from '@/services/history-identity';

const MALI = 'นางสาวมาลี ทดสอบ';
const SUDA = 'นางสุดา ทดสอบ';
const her = (over: Partial<IdentityRecord> = {}): IdentityRecord => ({
  hospitalId: 'home', name: MALI, bornOn: null, bornYear: 1998, ...over,
});
const at = (hospitalId: string, over: Partial<IdentityRecord> = {}) => her({ hospitalId, ...over });
/** What the page is about: a pregnancy, whose name any hospital can replace. */
const pregnancy = (over: Partial<IdentityRecord> = {}) => her({ fromRegister: true, ...over });
const kept = (subject: IdentityRecord, records: IdentityRecord[]) => {
  const { hers, nameDiffers } = recordsOfHer(subject, records);
  return { hers: records.map((r) => hers.has(r)), nameDiffers };
};

describe('recordsOfHer', () => {
  it('goes by the first name and the year of birth', () => {
    expect(kept(her(), [
      at('hub', { name: 'มาลี' }),
      at('hub', { name: SUDA }),
      at('hub', { bornYear: 1981 }),
      at('hub', { bornYear: 1999 }),
      at('hub', { bornYear: null }),
    ]).hers).toEqual([true, false, false, true, true]);
  });

  it('knows her by the birthday where another hospital spells her name differently', () => {
    const birthday = { bornOn: '1998-02-03' };
    expect(kept(her(), [at('home', birthday), at('hub', { name: 'Mali', ...birthday })]).hers).toEqual([true, true]);
    expect(kept(her(), [at('hub', { name: 'Mali', ...birthday })]).hers).toEqual([false]);
  });

  it('follows names and birthdays from record to record', () => {
    const birthday = { bornOn: '1998-02-03' };
    const records = [at('home', birthday), at('hub', { name: 'Mali', ...birthday }), at('hub', { name: 'Miss Mali Test' })];
    expect(kept(pregnancy(), records)).toEqual({ hers: [true, true, true], nameDiffers: false });
    // The same when the hub put its spelling on the pregnancy.
    expect(kept(pregnancy({ name: 'Mali Test' }), records).hers).toEqual([true, true, true]);
  });

  it('never lets the name on a pregnancy vouch for another record', () => {
    const renamed = pregnancy({ name: SUDA });
    const suda = at('hub', { name: 'สุดา', bornOn: '1998-09-09' });
    // On the page of her own admission.
    expect(kept(her(), [at('home', { bornOn: '1998-02-03' }), renamed, suda]).hers).toEqual([true, true, false]);
    // On the page of an earlier pregnancy at the same hospital.
    expect(kept(pregnancy(), [at('home'), renamed, suda]).hers).toEqual([true, true, false]);
    // On the page of the other woman's admission.
    expect(kept(at('hub', { name: SUDA }), [suda, renamed, at('home')]).hers).toEqual([true, false, false]);
  });

  it('does not go by age where the birthdays say otherwise', () => {
    const mali = at('hub', { name: 'มาลี', bornOn: '1998-02-03' });
    const suda = at('home', { name: 'สุดา', bornOn: '1998-09-09' });
    expect(kept(her(), [suda, mali])).toEqual({ hers: [false, true], nameDiffers: false });
    expect(kept(pregnancy(), [at('home'), suda, mali])).toEqual({ hers: [true, false, true], nameDiffers: false });
  });

  it('goes by age in her own hospital, and says that the name differs', () => {
    expect(kept(her(), [at('home', { name: 'มาลัย' })])).toEqual({ hers: [true], nameDiffers: true });
    expect(kept(her(), [at('home', { name: 'มาลัย', bornYear: null })])).toEqual({ hers: [false], nameDiffers: false });
    expect(kept(her(), [at('home')])).toEqual({ hers: [true], nameDiffers: false });
  });

  // Any hospital's push can replace the name on a pregnancy.
  it.each([
    ['both birthdays known', '1998-02-03', '1998-09-09'],
    ['none in her own hospital', null, '1998-09-09'],
  ])('trusts neither when the name came from the hospital of someone else: %s', (_, home, hub) => {
    expect(kept(pregnancy({ name: SUDA }), [
      at('home', { bornOn: home }),
      at('hub', { name: 'สุดา', bornOn: hub }),
    ])).toEqual({ hers: [false, false], nameDiffers: false });
  });

  it('follows her through a change of first name', () => {
    const now = 'นางสาวณัฐชา ทดสอบ';
    expect(kept(pregnancy({ name: now }), [at('home', { name: now }), at('home'), at('hub')])).toEqual({
      hers: [true, true, true],
      // Two names, and nothing but her age to join them.
      nameDiffers: true,
    });
  });

  it('goes by age where no name was saved, unless that fits two women', () => {
    const nameless = her({ name: null });
    expect(kept(nameless, [at('hub')]).hers).toEqual([true]);
    expect(kept(nameless, [at('hub'), at('other', { name: SUDA })]).hers).toEqual([false, false]);
    expect(kept(nameless, [at('home'), at('hub'), at('other', { name: SUDA })]).hers).toEqual([true, true, false]);
    expect(kept(nameless, [at('hub', { bornYear: null })]).hers).toEqual([false]);
    expect(kept(her({ name: null, bornYear: null }), [at('hub')]).hers).toEqual([false]);
  });

  it('lets the village register of a hospital that knows her spell her name its own way', () => {
    expect(kept(her(), [
      at('hub'),
      at('hub', { name: 'มาลัย', fromRegister: true }),
      at('hub', { name: 'มาลัย' }),
      at('other', { name: 'มาลัย', fromRegister: true }),
    ]).hers).toEqual([true, true, false, false]);
  });
});
