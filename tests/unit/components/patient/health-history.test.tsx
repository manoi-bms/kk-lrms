// What a consulting doctor sees of a woman's earlier visits. Missing data must
// never read as normal, and "none recorded" is not "not received".
import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { HealthHighlightsCard } from '@/components/patient/history/HealthHighlightsCard';
import { HistoryTable } from '@/components/patient/history/HistoryTable';
import { HistoryTrends } from '@/components/patient/history/HistoryTrends';
import type { HealthHistory } from '@/services/health-history';
import { healthHistory, historyEntry } from '../../../helpers/health-history-fixtures';

const card = (over: Partial<HealthHistory> = {}) => {
  render(<HealthHighlightsCard history={healthHistory(over)} />);
  return screen.getByRole('region', { name: 'ประวัติสุขภาพที่ควรรู้' });
};
const allergies = (over: Partial<HealthHistory['allergies']>) =>
  card({ allergies: { items: [], notes: [], unread: [], withheld: [], ...over } });
const highlights = (over: Partial<HealthHistory['highlights']>) =>
  card({ highlights: { ...healthHistory().highlights, ...over } });
const fact = (region: HTMLElement, label: string) =>
  within(region).getByText(label).closest('[data-fact]') as HTMLElement;

describe('drug allergies', () => {
  it('names the drug, the reaction and who recorded it', () => {
    const region = allergies({
      items: [{ agent: 'Penicillin', symptom: 'ผื่น', hospitalName: 'รพ.ชุมชน' }],
    });
    expect(region).toHaveTextContent('Penicillin');
    expect(region).toHaveTextContent('ผื่น');
    expect(region).toHaveTextContent('รพ.ชุมชน');
    expect(region).not.toHaveTextContent('ไม่มีบันทึกการแพ้ยา');
  });

  it('says none is recorded, never that she has none', () => {
    const region = allergies({});
    expect(region).toHaveTextContent('ไม่มีบันทึกการแพ้ยา');
    expect(region).not.toHaveTextContent('ไม่แพ้ยา');
  });

  it('does not call it "none" when a hospital could not read it', () => {
    const region = allergies({ unread: ['รพ.ศูนย์'] });
    expect(region).toHaveTextContent('อ่านข้อมูลแพ้ยาไม่ได้จาก รพ.ศูนย์');
    expect(region).not.toHaveTextContent('ไม่มีบันทึกการแพ้ยา');
  });

  it('sends the doctor to the hospital when an entry is held back', () => {
    const region = allergies({ withheld: ['รพ.ศูนย์'] });
    expect(region).toHaveTextContent('มีบันทึกแพ้ยาที่ไม่แสดงที่นี่ ให้สอบถาม รพ.ศูนย์ ก่อนสั่งยา');
    expect(region).not.toHaveTextContent('ไม่มีบันทึกการแพ้ยา');
  });

  it('does not call it "none" when no hospital has sent it', () => {
    const region = card({ sources: [] });
    expect(region).toHaveTextContent('ยังไม่ได้รับข้อมูลแพ้ยา');
    expect(region).not.toHaveTextContent('ไม่มีบันทึกการแพ้ยา');
  });

  it('shows the note on her card as it was written, without judging it', () => {
    const region = allergies({ notes: [{ text: 'ปฏิเสธแพ้ยา', hospitalName: 'รพ.ชุมชน' }] });
    expect(within(region).getByText(/ปฏิเสธแพ้ยา/).className).not.toMatch(/danger/);
  });
});

describe('conditions and figures', () => {
  it('lists conditions with when they were last seen', () => {
    const region = highlights({
      conditions: [
        { key: 'chronic_ht', label: 'ความดันโลหิตสูงเรื้อรัง', lastAt: '2026-11-20T02:00:00.000Z', hospitalName: 'รพ.ชุมชน' },
      ],
    });
    expect(region).toHaveTextContent('ความดันโลหิตสูงเรื้อรัง');
    expect(region).toHaveTextContent('20 พ.ย. 2569');
  });

  it('always says that sensitive diagnoses are not shown', () => {
    expect(card()).toHaveTextContent('ไม่แสดงการวินิจฉัยที่เป็นข้อมูลอ่อนไหว');
  });

  it('sets early pressure beside the highest since', () => {
    const region = card();
    expect(fact(region, 'ความดันก่อน 20 สัปดาห์')).toHaveTextContent('116/72');
    expect(fact(region, 'ความดันก่อน 20 สัปดาห์')).toHaveAttribute('data-tone', 'none');
    const highest = fact(region, 'ความดันสูงสุดตั้งแต่ 20 สัปดาห์');
    expect(highest).toHaveTextContent('148/94');
    expect(highest).toHaveTextContent('สูง 1 จาก 4 ครั้งที่วัด');
    expect(highest).toHaveAttribute('data-tone', 'danger');
  });

  it('warns of an earlier high reading without colouring a normal one', () => {
    const early = healthHistory().highlights.earlyBp!;
    const region = highlights({
      raisedBefore: { ...early, sbp: 152, dbp: 96, at: '2025-11-20T02:00:00.000Z', earlierPregnancy: false },
    });
    const shown = fact(region, 'ความดันก่อน 20 สัปดาห์');
    const note = within(shown).getByText('เคยสูง 152/96 เมื่อ 20 พ.ย. 2568');
    expect(note.className).toMatch(/danger/);
    expect(within(shown).getByText('116/72').className).not.toMatch(/danger/);
  });

  it('colours the early pressure when that reading itself was high', () => {
    const early = { ...healthHistory().highlights.earlyBp!, sbp: 146, dbp: 92 };
    const region = highlights({ earlyBp: early, raisedBefore: { ...early, earlierPregnancy: false } });
    expect(fact(region, 'ความดันก่อน 20 สัปดาห์')).toHaveAttribute('data-tone', 'danger');
  });

  it('says when the high pressure was in an earlier pregnancy, also without a reading of this one', () => {
    const early = healthHistory().highlights.earlyBp!;
    const region = highlights({
      earlyBp: null,
      raisedBefore: { ...early, sbp: 168, dbp: 110, at: '2025-11-20T02:00:00.000Z', earlierPregnancy: true },
    });
    const shown = fact(region, 'ความดันก่อน 20 สัปดาห์');
    expect(shown).toHaveTextContent('—');
    expect(shown).toHaveTextContent('ครรภ์ก่อนเคยสูง 168/110 เมื่อ 20 พ.ย. 2568');
  });

  it('does not say "none found" for a hospital whose diagnoses could not be read', () => {
    const region = highlights({ diagnosesUnread: ['รพ.ศูนย์'] });
    expect(region).toHaveTextContent('อ่านการวินิจฉัยไม่ได้จาก รพ.ศูนย์');
    expect(region).not.toHaveTextContent('ไม่พบ');
  });

  it('says which records were left out because they may be of someone else', () => {
    expect(card({ otherPersonAt: ['รพ.ศูนย์'] })).toHaveTextContent(
      'ไม่แสดงข้อมูลที่อาจเป็นของคนอื่นจาก รพ.ศูนย์ เพราะพบชื่อหรือวันเกิดไม่ตรงกันในเลขบัตรประชาชนนี้ กรุณาตรวจเลขบัตรกับโรงพยาบาล',
    );
  });

  it('still says that allergies could not be read when that hospital is the only one', () => {
    const region = card({
      sources: [],
      otherPersonAt: ['รพ.ศูนย์'],
      allergies: { items: [], notes: [], unread: ['รพ.ศูนย์'], withheld: [] },
    });
    expect(region).toHaveTextContent('อ่านข้อมูลแพ้ยาไม่ได้จาก รพ.ศูนย์');
    expect(region).not.toHaveTextContent('ยังไม่ได้รับข้อมูลแพ้ยา');
  });

  it('asks to check who she is when her own hospital has another first name', () => {
    expect(card({ nameDiffers: true })).toHaveTextContent(
      'ชื่อในเวชระเบียนของโรงพยาบาลไม่ตรงกับชื่อในหน้านี้ กรุณายืนยันตัวผู้ป่วยก่อนใช้ข้อมูล',
    );
  });

  it('says nothing of the kind when every record is hers', () => {
    const region = card();
    expect(region).not.toHaveTextContent('อาจเป็นของคนอื่น');
    expect(region).not.toHaveTextContent('ยืนยันตัวผู้ป่วย');
  });

  it('gives each hospital its own date', () => {
    const region = card({
      sources: [
        { hospitalName: 'รพ.ชุมชน', syncedAt: '2026-12-25T00:20:00.000Z' },
        { hospitalName: 'รพ.ศูนย์', syncedAt: '2026-09-03T03:00:00.000Z' },
      ],
    });
    expect(region).toHaveTextContent('รพ.ชุมชน ณ 25 ธ.ค. 2569 07:20');
    expect(region).toHaveTextContent('รพ.ศูนย์ ณ 3 ก.ย. 2569 10:00');
  });

  it('shows her weight gain with where it started', () => {
    const weight = fact(card(), 'น้ำหนักเปลี่ยนในครรภ์นี้');
    expect(weight).toHaveTextContent('+8.5');
    expect(weight).toHaveTextContent('52 เป็น 60.5 กก.');
  });

  it('asks to check two weights that cannot both be right, and gives no change', () => {
    const { weight } = healthHistory().highlights;
    const region = highlights({
      weight: {
        first: { ...weight!.first, kg: 99 },
        last: { ...weight!.last, kg: 55 },
        believable: false,
      },
    });
    const shown = fact(region, 'น้ำหนักเปลี่ยนในครรภ์นี้');
    expect(shown).not.toHaveTextContent('-44');
    expect(shown).toHaveTextContent('—');
    expect(shown).toHaveTextContent('บันทึกไว้ 99 และ 55 กก.');
    expect(within(shown).getByText(/กรุณาตรวจกับโรงพยาบาล/).className).toMatch(/warn/);
  });

  it('shows a dash where nothing was measured', () => {
    const region = highlights({ earlyBp: null, highestBp: null, weight: null });
    expect(within(region).getAllByText('—')).toHaveLength(3);
  });
});

describe('every visit', () => {
  it('groups them by where they fall, and says what kind each was', () => {
    render(<HistoryTable title="ทุกครั้งที่มาโรงพยาบาล" entries={healthHistory().entries} />);
    const table = screen.getByRole('table', { name: 'ทุกครั้งที่มาโรงพยาบาล' });
    expect(within(table).getAllByRole('columnheader', { name: /ครรภ์นี้$/ })).toHaveLength(2);
    for (const word of ['ฉุกเฉิน', 'ฝากครรภ์', 'ผู้ป่วยนอก']) {
      expect(within(table).getByText(word)).toBeInTheDocument();
    }
    expect(table).toHaveTextContent('Threatened preterm labour');
    expect(table).toHaveTextContent('ความดันสูง');
  });

  it('marks only the reading that is off', () => {
    render(<HistoryTable title="ทุกครั้ง" entries={healthHistory().entries} />);
    const table = screen.getByRole('table', { name: 'ทุกครั้ง' });
    expect(within(table).getByText('148/94').className).toMatch(/danger/);
    expect(within(table).getAllByText('118/74')[0].className).not.toMatch(/danger/);
  });

  it('shows the latest first and the rest on request', () => {
    const many = Array.from({ length: 12 }, (_, i) => historyEntry({ id: `v${i}`, sbp: 100 + i }));
    render(<HistoryTable title="ทุกครั้ง" entries={many} />);
    const rows = () => within(screen.getByRole('table')).getAllByText(/^1\d\d\/74$/);
    expect(rows()).toHaveLength(8);
    fireEvent.click(screen.getByRole('button', { name: 'ดูทั้งหมด 12 ครั้ง' }));
    expect(rows()).toHaveLength(12);
  });

  it('says so when there is nothing', () => {
    render(<HistoryTable title="ทุกครั้ง" entries={[]} />);
    expect(screen.getByText(/ยังไม่มีบันทึก/)).toBeInTheDocument();
  });
});

describe('trends', () => {
  it('draws pressure, pulse and weight over all visits, oldest first', () => {
    render(<HistoryTrends title="แนวโน้ม" history={healthHistory()} visits={[]} />);
    expect(screen.getByText('ความดันโลหิต')).toBeInTheDocument();
    expect(screen.getByText('ชีพจร')).toBeInTheDocument();
    expect(screen.getByText('น้ำหนัก')).toBeInTheDocument();
    expect(screen.queryByText('หัวใจทารก')).toBeNull();
    expect(screen.getByText(/ระยะห่างไม่ใช่เวลาจริง/)).toBeInTheDocument();
  });

  it('draws nothing from a single reading', () => {
    const { container } = render(
      <HistoryTrends title="แนวโน้ม" history={healthHistory({ entries: [historyEntry()] })} visits={[]} />,
    );
    expect(container).toBeEmptyDOMElement();
  });
});
