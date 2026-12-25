// Past visits, diagnoses and drug allergies of the women being followed, read
// in the hospital's browser.
import { describe, expect, it, vi } from 'vitest';
import {
  HISTORY_VISIT_ROW_LIMIT,
  pullHealthHistory,
  sendHealthHistory,
  type HealthHistorySection,
  type HistoryPatient,
} from '@/lib/health-history-pull';

type Row = Record<string, unknown>;
const mali: HistoryPatient = { hn: '000012', cid: '1100500090006' };

const visit = (over: Row = {}): Row => ({
  hn: '000012',
  vn: '690101080000',
  vstdate: '2026-01-01',
  vsttime: '08:30:00',
  bps: '118',
  bpd: '74',
  pulse: 82,
  rr: 18,
  temperature: '36.8',
  bw: '55.2',
  spo2: null,
  o2sat: 98,
  er_vn: null,
  an: null,
  dchdate: null,
  ...over,
});

/** Answers each query by the table it reads. */
function hospital(answers: { visits?: Row[] | Error; dx?: Row[] | Error; admitDx?: Row[]; allergy?: Row[] | Error; note?: Row[] }) {
  const seen: string[] = [];
  const run = vi.fn(async (sql: string): Promise<Row[]> => {
    seen.push(sql);
    const pick = /FROM ovstdiag/.test(sql)
      ? answers.dx
      : /FROM iptdiag/.test(sql)
        ? answers.admitDx
        : /FROM opd_allergy/.test(sql)
          ? answers.allergy
          : /FROM patient/.test(sql)
            ? answers.note
            : answers.visits;
    if (pick instanceof Error) throw pick;
    return pick ?? [];
  });
  return { run, seen };
}

describe('reading past visits', () => {
  it('asks only about these women, two years back, and skips protected visits', async () => {
    const { run, seen } = hospital({ visits: [visit()] });
    await pullHealthHistory(run, [mali]);
    const visits = seen.find((s) => /FROM ovst o/.test(s))!;
    expect(visits).toContain("o.hn IN ('000012')");
    expect(visits).toMatch(/o\.vstdate >= '\d{4}-\d{2}-\d{2}'/);
    for (const sql of seen.filter((s) => /ovst|iptdiag/.test(s))) {
      expect(sql).toContain('NOT EXISTS (SELECT 1 FROM visit_protect');
    }
  });

  it('never asks for free text or the clinic she was seen in', async () => {
    const { run, seen } = hospital({ visits: [visit()] });
    await pullHealthHistory(run, [mali]);
    expect(seen.join('\n')).not.toMatch(/\bcc\b|\bhpi\b|\bpmh\b|main_dep|spclty|kskdepartment/);
  });

  it('gives each woman her visits, in Thai time', async () => {
    const { run } = hospital({ visits: [visit()] });
    const section = await pullHealthHistory(run, [mali]);
    expect(section).toMatchObject({ complete: true });
    expect(section!.women).toEqual([
      expect.objectContaining({
        cid: mali.cid,
        visits: [
          {
            visitNo: '690101080000',
            an: null,
            kind: 'opd',
            visitedAt: '2026-01-01T08:30:00+07:00',
            dischargedOn: null,
            sbp: 118,
            dbp: 74,
            pulse: 82,
            respiratoryRate: 18,
            temperature: 36.8,
            spo2: 98,
            weightKg: 55.2,
            diagnoses: [],
          },
        ],
      }),
    ]);
  });

  it('tells an emergency visit and an admission from an ordinary one', async () => {
    const { run } = hospital({
      visits: [
        visit({ vn: '1', er_vn: '1' }),
        visit({ vn: '2', er_vn: '2', an: '69000001', dchdate: '2026-01-04' }),
      ],
    });
    const { women } = (await pullHealthHistory(run, [mali]))!;
    expect(women[0].visits.map((v) => [v.visitNo, v.kind, v.an, v.dischargedOn])).toEqual([
      ['1', 'er', null, null],
      ['2', 'ipd', '69000001', '2026-01-04'],
    ]);
  });

  it('drops impossible values but keeps the visit', async () => {
    const { run } = hospital({ visits: [visit({ bps: 0, bpd: 0, pulse: 900, bw: 8105, temperature: 0 })] });
    const { women } = (await pullHealthHistory(run, [mali]))!;
    expect(women[0].visits[0]).toMatchObject({ sbp: null, dbp: null, pulse: null, weightKg: null, temperature: null, respiratoryRate: 18 });
  });

  it('leaves out a visit that says nothing', async () => {
    const { run } = hospital({
      visits: [visit({ bps: null, bpd: null, pulse: null, rr: null, temperature: null, bw: null, o2sat: null })],
    });
    expect((await pullHealthHistory(run, [mali]))!.women[0].visits).toEqual([]);
  });

  it('reads an older HOSxP that has no SpO2 columns', async () => {
    const run = vi.fn(async (sql: string): Promise<Row[]> => {
      if (/spo2|o2sat/.test(sql)) throw new Error('Unknown column');
      return /FROM ovst o/.test(sql) ? [visit({ spo2: undefined, o2sat: undefined })] : [];
    });
    const { women, read } = (await pullHealthHistory(run, [mali]))!;
    expect(women[0].visits[0]).toMatchObject({ sbp: 118, spo2: null });
    expect(read).toMatchObject({ diagnoses: true, spo2: false });
  });

  it('is not complete when a query hit its limit', async () => {
    const { run } = hospital({ visits: Array.from({ length: HISTORY_VISIT_ROW_LIMIT }, (_, i) => visit({ vn: String(i) })) });
    expect((await pullHealthHistory(run, [mali]))!.complete).toBe(false);
  });

  it('gives nothing when visits cannot be read, and stops when the sync is cancelled', async () => {
    const failed = hospital({ visits: new Error('no table') });
    expect(await pullHealthHistory(failed.run, [mali])).toBeNull();
    const cancelled = vi.fn(async () => Promise.reject(new DOMException('x', 'AbortError')));
    await expect(pullHealthHistory(cancelled, [mali])).rejects.toThrow();
  });

  it('asks nothing when there is nobody to ask about, and puts only plain numbers in the query', async () => {
    const { run } = hospital({});
    expect(await pullHealthHistory(run, [])).toBeNull();
    expect(await pullHealthHistory(run, [{ hn: "1' OR '1'='1", cid: mali.cid }])).toBeNull();
    expect(run).not.toHaveBeenCalled();
  });

});

describe('sending the history', () => {
  const many = Array.from({ length: 450 }, (_, i) => ({
    hn: String(i + 1),
    cid: String(10 ** 12 + i),
  }));

  it('sends a large register in several small requests, each on its own', async () => {
    const { run, seen } = hospital({});
    const post = vi.fn(async () => {});
    expect(await sendHealthHistory(run, many, post)).toEqual({ women: 450, visits: 0, complete: true });
    expect(post).toHaveBeenCalledTimes(3);
    expect(seen.filter((s) => /FROM ovst o/.test(s))).toHaveLength(3);
  });

  it('keeps a woman registered twice in one request, as one woman', async () => {
    const { run } = hospital({
      visits: [visit({ vn: '1' }), visit({ vn: '2', hn: '9' })],
      allergy: [{ hn: '9', agent: 'Penicillin', symptom: null }],
    });
    const others = many.slice(100, 300);
    const sections: HealthHistorySection[] = [];
    await sendHealthHistory(run, [mali, ...others, { hn: '9', cid: mali.cid }], async (s) => {
      sections.push(s);
    });
    const hers = sections.flatMap((s) => s.women).filter((w) => w.cid === mali.cid);
    expect(hers).toHaveLength(1);
    expect(hers[0].visits.map((v) => v.visitNo)).toEqual(['1', '2']);
    expect(hers[0].allergies).toEqual([{ agent: 'Penicillin', symptom: null }]);
  });

  it('stops at a hospital whose visits cannot be read', async () => {
    const { run } = hospital({ visits: new Error('no table') });
    const post = vi.fn(async () => {});
    expect(await sendHealthHistory(run, many, post)).toBeNull();
    expect(post).not.toHaveBeenCalled();
  });

  it('tells the caller when a request is refused, so it can try again', async () => {
    const { run } = hospital({});
    await expect(
      sendHealthHistory(run, [mali], async () => Promise.reject(new Error('HTTP 500'))),
    ).rejects.toThrow('HTTP 500');
  });
});

describe('reading diagnoses', () => {
  const dx = (over: Row = {}): Row => ({ vn: '690101080000', icd10: 'J00', diagtype: '1', name: 'Common cold', ...over });

  it('puts them on the visit, main one first', async () => {
    const { run } = hospital({
      visits: [visit()],
      dx: [dx({ icd10: 'O13', diagtype: '2', name: 'Gestational hypertension' }), dx()],
    });
    const { women } = (await pullHealthHistory(run, [mali]))!;
    expect(women[0].visits[0].diagnoses).toEqual([
      { code: 'J00', name: 'Common cold' },
      { code: 'O13', name: 'Gestational hypertension' },
    ]);
  });

  it('includes those of an admission, each code once', async () => {
    const { run } = hospital({ visits: [visit({ an: '69000001' })], dx: [dx()], admitDx: [dx(), dx({ icd10: 'O14.9', name: 'Pre-eclampsia' })] });
    const { women } = (await pullHealthHistory(run, [mali]))!;
    expect(women[0].visits[0].diagnoses.map((d) => d.code)).toEqual(['J00', 'O14.9']);
  });

  it('never lets a sensitive one leave, and does not mark that it was there', async () => {
    const { run } = hospital({ visits: [visit()], dx: [dx({ icd10: 'J18.9', name: 'Pneumonia in HIV disease' }), dx({ icd10: 'B24', name: 'HIV disease' }), dx({ icd10: '9904', name: 'Transfusion' })] });
    const section = await pullHealthHistory(run, [mali]);
    expect(section!.women[0].visits[0].diagnoses).toEqual([]);
    expect(JSON.stringify(section!.women[0].visits)).not.toMatch(/HIV|B24|J18|held/i);
    expect(section!.women[0].allergyWithheld).toBe(false);
  });

  it('keeps a visit with no readings when its diagnoses could not be read', async () => {
    const blank = { bps: null, bpd: null, pulse: null, rr: null, temperature: null, bw: null, o2sat: null };
    const { run } = hospital({ visits: [visit(blank)], dx: new Error('no table') });
    expect((await pullHealthHistory(run, [mali]))!.women[0].visits).toHaveLength(1);
  });

  it('still sends the readings when diagnoses cannot be read, but not as a full picture', async () => {
    const { run } = hospital({ visits: [visit()], dx: new Error('no table') });
    const section = (await pullHealthHistory(run, [mali]))!;
    expect(section.women[0].visits[0].sbp).toBe(118);
    expect(section.read.diagnoses).toBe(false);
  });
});

describe('reading drug allergies', () => {
  it('gives the drug and the reaction, leaving out rows HOSxP itself ignores', async () => {
    const { run, seen } = hospital({
      visits: [],
      allergy: [
        { hn: '000012', agent: 'Penicillin', symptom: 'ผื่น' },
        { hn: '000012', agent: null, symptom: 'บวม' },
      ],
    });
    const { women } = (await pullHealthHistory(run, [mali]))!;
    expect(women[0].allergies).toEqual([
      { agent: 'Penicillin', symptom: 'ผื่น' },
      { agent: null, symptom: 'บวม' },
    ]);
    expect(seen.find((s) => /opd_allergy/.test(s))).toContain("COALESCE(a.no_alert, 'N') <> 'Y'");
  });

  it('keeps "none recorded" apart from "could not be read"', async () => {
    const none = hospital({ visits: [visit()] });
    expect((await pullHealthHistory(none.run, [mali]))!.women[0].allergies).toEqual([]);
    const failed = hospital({ visits: [visit()], allergy: new Error('no table') });
    expect((await pullHealthHistory(failed.run, [mali]))!.women[0].allergies).toBeNull();
  });

  it('does not name a drug that would reveal HIV, but says that something is held back', async () => {
    const { run } = hospital({
      allergy: [
        { hn: '000012', agent: 'Nevirapine', symptom: 'ผื่น' },
        { hn: '000012', agent: 'Penicillin', symptom: null },
      ],
      note: [{ hn: '000012', drugallergy: 'แพ้ efavirenz' }],
    });
    const section = (await pullHealthHistory(run, [mali]))!;
    expect(section.women[0]).toMatchObject({
      allergies: [{ agent: 'Penicillin', symptom: null }],
      allergyNote: null,
      allergyWithheld: true,
    });
    expect(JSON.stringify(section)).not.toMatch(/nevirapine|efavirenz/i);
  });

  it('carries the note on the patient card word for word', async () => {
    const { run } = hospital({ note: [{ hn: '000012', drugallergy: ' ปฏิเสธแพ้ยา ' }] });
    expect((await pullHealthHistory(run, [mali]))!.women[0].allergyNote).toBe('ปฏิเสธแพ้ยา');
  });
});
