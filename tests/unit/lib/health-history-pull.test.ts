// Past visits, diagnoses and drug allergies of the women being followed, read
// in the hospital's browser.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  HISTORY_PULL_INTERVAL_MS,
  HISTORY_RETRY_MS,
  HISTORY_VISIT_ROW_LIMIT,
  HISTORY_WOMEN_PER_REQUEST,
  historySchedule,
  pullHealthHistory,
  recentMothers,
  sendHealthHistory,
  type HealthHistorySection,
  type HistorySent,
} from '@/lib/health-history-pull';

type Row = Record<string, unknown>;
const mali = '1100500090006';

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

/** Made-up: Mali is HN 000012, anyone else goes by the end of her citizen ID. */
const hnOf = (cid: string) => (cid === mali ? '000012' : String(Number(cid.slice(-4)) + 1));

/** Answers each query by the table it reads. */
function hospital(answers: { visits?: Row[] | Error; dx?: Row[] | Error; admitDx?: Row[]; allergy?: Row[] | Error; note?: Row[] | Error; hns?: Row[] | Error }) {
  const seen: string[] = [];
  const run = vi.fn(async (sql: string): Promise<Row[]> => {
    seen.push(sql);
    const pick = /FROM ovstdiag/.test(sql)
      ? answers.dx
      : /FROM iptdiag/.test(sql)
        ? answers.admitDx
        : /FROM opd_allergy/.test(sql)
          ? answers.allergy
          : /pt\.cid IN/.test(sql)
            ? (answers.hns ?? [...sql.matchAll(/'(\d{13})'/g)].map(([, cid]) => ({ cid, hn: hnOf(cid), fname: 'มาลี', birthday: '1998-02-03' })))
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
        cid: mali,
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
      if (/pt\.cid IN/.test(sql)) return [{ cid: mali, hn: '000012', fname: 'มาลี', birthday: null }];
      return /FROM ovst o/.test(sql) ? [visit({ spo2: undefined, o2sat: undefined })] : [];
    });
    const { women, read } = (await pullHealthHistory(run, [mali]))!;
    expect(women[0].visits[0]).toMatchObject({ sbp: 118, spo2: null });
    expect(read).toMatchObject({ diagnoses: true, spo2: false });
  });

  it('keeps a visit that may only have had an SpO2 when that could not be read', async () => {
    const { run } = hospital({ visits: [visit({ bps: null, bpd: null, pulse: null, rr: null, temperature: null, bw: null, o2sat: null })] });
    run.mockImplementationOnce(async () => [{ cid: mali, hn: '000012', fname: 'ก', birthday: null }]);
    run.mockImplementationOnce(async () => Promise.reject(new Error('timeout')));
    const section = (await pullHealthHistory(run, [mali]))!;
    expect(section.read.spo2).toBe(false);
    expect(section.women[0].visits).toHaveLength(1);
  });

  it('asks who went home from the labour ward in the last six weeks', async () => {
    const run = vi.fn(async (): Promise<Row[]> => [{ cid: mali }, { cid: null }]);
    expect(await recentMothers(run)).toEqual([mali]);
    const [sql] = run.mock.calls[0] as unknown as [string];
    const from = /dchdate >= '([\d-]+)'/.exec(sql)![1];
    expect(Math.round((Date.now() - Date.parse(from)) / 86_400_000)).toBeOneOf([42, 43]);
    expect(sql).toMatch(/ipt_admit_type_id = 3/);
  });

  it('goes on without them when that cannot be read', async () => {
    expect(await recentMothers(async () => Promise.reject(new Error('timeout')))).toEqual([]);
  });

  it('is not complete when a query hit its limit', async () => {
    const { run } = hospital({ visits: Array.from({ length: HISTORY_VISIT_ROW_LIMIT }, (_, i) => visit({ vn: String(i) })) });
    expect((await pullHealthHistory(run, [mali]))!.complete).toBe(false);
  });

  it('asks again in halves when there was more than one query may return', async () => {
    const women = Array.from({ length: 4 }, (_, i) => String(10 ** 12 + i));
    const { run } = hospital({});
    run.mockImplementation(async (sql: string) => {
      const asked = [...sql.matchAll(/'(\d{13})'/g)].map(([, cid]) => cid);
      if (/pt\.cid IN/.test(sql)) return asked.map((cid) => ({ cid, hn: hnOf(cid), fname: 'ก', birthday: null }));
      if (!/FROM ovst o/.test(sql)) return [];
      const hns = sql.match(/o\.hn IN \(([^)]*)\)/)![1].split(',').length;
      return Array.from({ length: hns > 2 ? HISTORY_VISIT_ROW_LIMIT : 1 }, (_, i) => visit({ vn: String(i), hn: hnOf(women[0]) }));
    });
    const posted: HealthHistorySection[] = [];
    const sent = await sendHealthHistory(run, women, async (section) => void posted.push(section));
    expect(posted.map((x) => x.women.length)).toEqual([2, 2]);
    expect(posted.every((x) => x.complete)).toBe(true);
    expect(sent).toMatchObject({ women: 4, complete: true });
  });

  it('goes on to the next women when the hospital has none of the first ones', async () => {
    const women = Array.from({ length: HISTORY_WOMEN_PER_REQUEST + 1 }, (_, i) => String(10 ** 12 + i));
    const last = women.at(-1)!;
    const { run } = hospital({});
    run.mockImplementation(async (sql: string) =>
      /pt\.cid IN/.test(sql) && sql.includes(last) ? [{ cid: last, hn: hnOf(last), fname: 'ก', birthday: null }] : []);
    const posted: HealthHistorySection[] = [];
    await sendHealthHistory(run, women, async (section) => void posted.push(section));
    expect(posted.map((x) => x.women.map((w) => w.cid))).toEqual([[last]]);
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
    expect(await pullHealthHistory(run, ["1' OR '1'='1"])).toBeNull();
    expect(run).not.toHaveBeenCalled();
    const odd = hospital({ hns: [{ cid: mali, hn: "1' OR '1'='1" }] });
    expect(await pullHealthHistory(odd.run, [mali])).toBeNull();
    expect(odd.run).toHaveBeenCalledTimes(1);
  });

});

describe('sending the history', () => {
  const many = Array.from({ length: 450 }, (_, i) => String(10 ** 12 + i));

  it('sends a large register in several small requests, each on its own', async () => {
    const { run, seen } = hospital({});
    const post = vi.fn(async () => {});
    expect(await sendHealthHistory(run, many, post)).toEqual({ women: 450, visits: 0, complete: true });
    expect(post).toHaveBeenCalledTimes(3);
    expect(seen.filter((s) => /FROM ovst o/.test(s))).toHaveLength(3);
  });

  it('finds every HN she has at the hospital, also one no list mentions now', async () => {
    const { run } = hospital({
      hns: [
        { cid: mali, hn: '000012', fname: 'มาลี', birthday: '1998-02-03' },
        { cid: mali, hn: '9', fname: 'มาลี ', birthday: '1998-02-03T00:00:00.000Z' },
      ],
      visits: [visit({ vn: '1' }), visit({ vn: '2', hn: '9' })],
      allergy: [{ hn: '9', agent: 'Penicillin', symptom: null }],
    });
    const sections: HealthHistorySection[] = [];
    // She is on both the labour and the antenatal list.
    await sendHealthHistory(run, [mali, mali], async (s) => void sections.push(s));
    expect(sections.flatMap((s) => s.women)).toHaveLength(1);
    expect(sections[0].women[0].visits.map((v) => v.visitNo)).toEqual(['1', '2']);
    expect(sections[0].women[0].allergies).toEqual([{ agent: 'Penicillin', symptom: null }]);
  });

  it.each([
    ['another first name', { fname: 'สุดา', birthday: '1998-02-03' }],
    ['another birthday', { fname: 'มาลี', birthday: '1990-02-03' }],
    ['no birthday', { fname: 'มาลี', birthday: null }],
  ])('mixes no two women who share a citizen ID by mistake: %s', async (_, second) => {
    const { run, seen } = hospital({
      hns: [
        { cid: mali, hn: '000012', fname: 'มาลี', birthday: '1998-02-03' },
        { cid: mali, hn: '9', ...second },
      ],
      visits: [visit({ vn: '1' }), visit({ vn: '2', hn: '9' })],
      allergy: [{ hn: '9', agent: 'Penicillin', symptom: null }],
    });
    const section = (await pullHealthHistory(run, [mali]))!;
    expect(section.women).toEqual([
      expect.objectContaining({ cid: mali, person: null, visits: [], allergies: null }),
    ]);
    // Names and birthdays are only compared here; neither is sent.
    expect(JSON.stringify(section)).not.toMatch(/มาลี|สุดา|1998/);
    expect(seen).toHaveLength(1);
  });

  it('says who the record is of, so that the server can tell it from another woman', async () => {
    const { run } = hospital({ visits: [visit()] });
    const [woman] = (await pullHealthHistory(run, [mali]))!.women;
    expect(woman.person).toEqual({ firstName: 'มาลี', bornOn: '1998-02-03' });
  });

  it('sends nothing when her HNs cannot be read, so nothing is taken for deleted', async () => {
    const { run } = hospital({ hns: new Error('timeout'), visits: [visit()] });
    expect(await pullHealthHistory(run, [mali])).toBeNull();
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

  it('still sends the other women when one request is refused', async () => {
    const { run } = hospital({});
    const post = vi.fn(async () => {}).mockRejectedValueOnce(new Error('HTTP 500'));
    await expect(sendHealthHistory(run, many, post)).rejects.toThrow('HTTP 500');
    expect(post).toHaveBeenCalledTimes(3);
  });
});

describe('when the history is sent', () => {
  const sent = { women: 1, visits: 1, complete: true };
  beforeEach(() => vi.useFakeTimers({ now: new Date('2026-12-25T02:00:00Z') }));
  afterEach(() => vi.useRealTimers());
  const later = (ms: number) => vi.setSystemTime(Date.now() + ms);

  it('runs once an hour, and sooner after a failure', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const start = historySchedule();
    const send = vi.fn(async (): Promise<HistorySent | null> => sent);
    await start(send);
    await start(send);
    expect(send).toHaveBeenCalledTimes(1);
    later(HISTORY_PULL_INTERVAL_MS);
    send.mockRejectedValueOnce(new Error('patient 000012: HTTP 500'));
    await start(send);
    // Said where the hospital can see it, without the text of the error.
    expect(warn).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(warn.mock.calls)).not.toContain('000012');
    later(HISTORY_RETRY_MS);
    send.mockResolvedValueOnce(null);
    await start(send);
    expect(warn).toHaveBeenCalledTimes(2);
    later(HISTORY_RETRY_MS);
    await start(send);
    expect(send).toHaveBeenCalledTimes(4);
  });

  it('never runs twice at once, however long one takes', async () => {
    const start = historySchedule();
    let finish = (_: HistorySent) => {};
    const send = vi.fn(() => new Promise<HistorySent>((resolve) => (finish = resolve)));
    const first = start(send);
    later(2 * HISTORY_PULL_INTERVAL_MS);
    await start(send);
    expect(send).toHaveBeenCalledTimes(1);
    finish(sent);
    await first;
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

  it('does not say "none recorded" when the note on the card could not be read', async () => {
    const note = new Error('timeout');
    const empty = (await pullHealthHistory(hospital({ visits: [visit()], note }).run, [mali]))!;
    expect(empty.women[0].allergies).toBeNull();
    expect(empty.read.allergies).toBe(false);
    const allergy = [{ hn: '000012', agent: 'Penicillin', symptom: null }];
    const listed = (await pullHealthHistory(hospital({ allergy, note }).run, [mali]))!;
    expect(listed.women[0].allergies).toEqual([{ agent: 'Penicillin', symptom: null }]);
    expect(listed.read.allergies).toBe(false);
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
