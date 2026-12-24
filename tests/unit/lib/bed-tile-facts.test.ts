import { describe, expect, it } from 'vitest';
import { BED_TILE_SECTION_FIELDS } from '@/config/ward-display';
import { bedTileFacts } from '@/lib/bed-tile-facts';
import { makeOccupant } from '../../helpers/ward-fixtures';

const base = { an: 'AN1', bedno: '01', roomno: 'LR1' } as const;
const values = (list: Array<{ label: string; value: string | null }>) =>
  Object.fromEntries(list.map((f) => [f.label, f.value]));

describe('bedTileFacts', () => {
  it('leads with blood pressure, pulse, fetal heart and contractions', () => {
    const f = bedTileFacts(
      makeOccupant({
        ...base,
        last_bp_sys: 138,
        last_bp_dia: 88,
        last_pulse: 92,
        last_fhr: 148,
        last_contr_freq: 2,
        last_contr_duration: 45,
        last_contr_strength: 'moderate',
      }),
    );
    expect(f.main.map((m) => [m.label, m.value, m.note ?? null])).toEqual([
      ['ความดัน', '138/88', null],
      ['ชีพจร', '92', null],
      ['หัวใจทารก', '148', null],
      ['หดรัดตัว', '2 ใน 10 นาที', '45 วินาที moderate'],
    ]);
  });

  it('a main fact without a record stays in place as null; none at all drops the row', () => {
    expect(values(bedTileFacts(makeOccupant({ ...base, last_fhr: 140 })).main)).toEqual({
      ความดัน: null,
      ชีพจร: null,
      หัวใจทารก: '140',
      หดรัดตัว: null,
    });
    expect(bedTileFacts(makeOccupant({ ...base })).main).toEqual([]);
  });

  it('every other recorded value is listed, and 0 counts as recorded', () => {
    const f = bedTileFacts(
      makeOccupant({
        ...base,
        last_temp: 37.2,
        last_rr: 20,
        last_spo2: 98,
        last_spo2_o2: 99,
        last_station: '-1',
        last_amniotic: 'clear',
        last_pain: 0,
        last_iv_fluids: 'RLS',
        last_oxytocin_uml: 4,
        last_oxytocin_drops: 12,
        incharge_doctor_name: 'ดร.X',
        pttype_name: 'UC',
        last_weight: 59,
        last_height: 161,
        last_bsa: 1.62,
        prediag: 'เจ็บครรภ์คลอด',
      }),
    );
    expect(values(f.details)).toEqual({
      อุณหภูมิ: '37.2 °C',
      หายใจ: '20',
      'SpO₂ RA': '98',
      'O₂': '99',
      ส่วนนำ: '-1',
      ถุงน้ำ: 'clear',
      ปวด: '0/10',
      IV: 'RLS',
      Oxytocin: '4 mU/นาที',
      หยด: '12 หยด/นาที',
      แพทย์: 'ดร.X',
      สิทธิ: 'UC',
      ร่างกาย: 'BW 59 kg Ht 161 cm BSA 1.62',
      อาการแรกรับ: 'เจ็บครรภ์คลอด',
    });
  });

  it('names what has no record: a whole group by its name, a partial group by its fields', () => {
    expect(bedTileFacts(makeOccupant({ ...base })).missing).toEqual([
      'สัญญาณชีพ',
      'การหดรัดตัวและหัวใจทารก',
      'ส่วนนำ',
      'ถุงน้ำ',
      'ปวด',
      'สารน้ำและยา',
      'แพทย์และสิทธิ',
    ]);
    const partial = bedTileFacts(
      makeOccupant({ ...base, last_temp: 37, last_station: '0', last_iv_fluids: 'RLS', pttype_name: 'UC' }),
    );
    // Nothing in the main row is recorded, so its vitals are named here too.
    expect(partial.missing).toEqual([
      'ความดัน',
      'ชีพจร',
      'หายใจ',
      'SpO₂',
      'การหดรัดตัวและหัวใจทารก',
      'ถุงน้ำ',
      'ปวด',
    ]);
  });

  it('a gap already visible as a dash in the main row is not named twice', () => {
    const f = bedTileFacts(makeOccupant({ ...base, last_bp_sys: 120, last_bp_dia: 80 }));
    expect(f.missing).not.toContain('ชีพจร');
    expect(f.missing).not.toContain('การหดรัดตัวและหัวใจทารก');
  });

  it('half a blood pressure is shown as it was recorded', () => {
    expect(values(bedTileFacts(makeOccupant({ ...base, last_bp_sys: 120 })).main)['ความดัน']).toBe('120/—');
  });

  it.each(
    Object.values(BED_TILE_SECTION_FIELDS)
      .flat()
      // The cervix has its own scale on the tile.
      .filter((f) => f !== 'last_cervix_cm'),
  )('never hides a recorded value: %s alone appears on the tile', (field) => {
    const f = bedTileFacts(makeOccupant({ ...base, [field]: 7 }));
    const shown = [...f.main, ...f.details].map((x) => `${x.value ?? ''} ${x.note ?? ''}`).join(' ');
    expect(shown).toContain('7');
  });
});
