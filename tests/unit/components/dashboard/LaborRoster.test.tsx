// The labour roster on `/` and in the hospital dialog: one row per woman,
// highest CPD first, with only what the hospitals actually record.
import { describe, it, expect, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { LaborRoster } from '@/components/dashboard/LaborRoster';
import { formatDurationTh } from '@/lib/relative-time';
import type { MaternalWatch, ShockWatch } from '@/services/maternal-watch';
import { makeHighRiskPatient, makeWatch } from '../../../helpers/dashboard-fixtures';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));

const counts = { total: 3, high: 1, medium: 1, low: 1 };
const three = [
  makeHighRiskPatient({ an: 'AN-LOW', cpdScore: 2, riskLevel: 'LOW' }),
  makeHighRiskPatient({ an: 'AN-HIGH', cpdScore: 14.5, riskLevel: 'HIGH' }),
  makeHighRiskPatient({ an: 'AN-MED', cpdScore: 7, riskLevel: 'MEDIUM' }),
];
const rows = () => screen.queryAllByTestId('patient-row');
const ago = (mins: number) => new Date(Date.now() - mins * 60_000).toISOString();

describe('LaborRoster', () => {
  it('opens on everyone in labour, highest CPD score first', () => {
    render(<LaborRoster patients={three} counts={counts} />);
    expect(rows().map((r) => r.textContent!.match(/AN-\w+/)![0])).toEqual([
      'AN-HIGH',
      'AN-MED',
      'AN-LOW',
    ]);
  });

  it('each row is a real link to the patient, with the name masked', () => {
    render(<LaborRoster patients={[three[1]]} counts={counts} />);
    const link = within(rows()[0]).getByRole('link');
    expect(link).toHaveAttribute('href', '/patients/10670-AN-HIGH');
    expect(link).toHaveTextContent('สมศรี ใ.');
    expect(rows()[0]).not.toHaveTextContent('ใจดี');
  });

  it('filters show server counts and narrow the list', () => {
    render(
      <LaborRoster patients={three} counts={{ total: 1234, high: 9, medium: 4, low: 1221 }} />,
    );
    expect(screen.getByRole('button', { name: 'ทั้งหมด 1,234' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    fireEvent.click(screen.getByRole('button', { name: 'เสี่ยงสูง 9' }));
    expect(rows()).toHaveLength(1);
    expect(rows()[0]).toHaveTextContent('AN-HIGH');
  });

  it('the score is a named risk chip: level in words, not only colour', () => {
    render(<LaborRoster patients={[three[1]]} counts={counts} />);
    const chip = rows()[0].querySelector('[data-risk="HIGH"]')!;
    expect(chip).toHaveTextContent('14.5');
    expect(chip).toHaveTextContent('สูง');
    expect(chip).toHaveAttribute('aria-label', 'เสี่ยงสูง คะแนน 14.5');
  });

  it('a woman without a score is said to have none, never shown as 0 or low', () => {
    render(
      <LaborRoster
        patients={[makeHighRiskPatient({ cpdScore: 0, riskLevel: 'UNSCORED' })]}
        counts={counts}
      />,
    );
    expect(rows()[0]).toHaveTextContent('ยังไม่มีคะแนน');
    expect(rows()[0].querySelector('[data-risk]')).toBeNull();
  });

  it('says whether she has delivered, and keeps her on the board', () => {
    render(
      <LaborRoster
        patients={[
          makeHighRiskPatient({ an: 'AN-A' }),
          makeHighRiskPatient({ an: 'AN-B', deliveredAt: ago(60) }),
        ]}
        counts={counts}
      />,
    );
    expect(rows()[0]).toHaveTextContent('รอคลอด');
    expect(rows()[1]).toHaveTextContent('คลอดแล้ว');
  });

  it('shows a partograph signal only when there is one; no partograph is never "OK"', () => {
    const { rerender } = render(<LaborRoster patients={[makeHighRiskPatient()]} counts={counts} />);
    expect(rows()[0]).not.toHaveTextContent(/OK|พาร์โทกราฟ/);
    rerender(
      <LaborRoster
        patients={[
          makeHighRiskPatient({ partographSeverity: 'CRITICAL', partographAlertCount: 2 }),
        ]}
        counts={counts}
      />,
    );
    expect(rows()[0]).toHaveTextContent('พาร์โทกราฟเตือน 2 ข้อ');
  });

  it('a long list opens on the first rows and says how many more there are', () => {
    const many = Array.from({ length: 12 }, (_, i) => makeHighRiskPatient({ an: `AN-${i}` }));
    render(
      <LaborRoster
        patients={many}
        counts={{ total: 12, high: 12, medium: 0, low: 0 }}
        initialRows={8}
      />,
    );
    expect(rows()).toHaveLength(8);
    fireEvent.click(screen.getByRole('button', { name: 'ดูทั้งหมด 12 ราย' }));
    expect(rows()).toHaveLength(12);
  });

  it('the calm case is a finished state, not an empty table', () => {
    render(<LaborRoster patients={[]} counts={{ total: 0, high: 0, medium: 0, low: 0 }} />);
    expect(screen.getByRole('heading', { name: 'ไม่มีผู้คลอดในห้องคลอดขณะนี้' })).toBeInTheDocument();
  });

  it('a filter with nobody in it says so', () => {
    render(<LaborRoster patients={[three[0]]} counts={{ total: 1, high: 0, medium: 0, low: 1 }} />);
    fireEvent.click(screen.getByRole('button', { name: 'เสี่ยงสูง 0' }));
    expect(screen.getByRole('heading', { name: 'ไม่มีผู้คลอดกลุ่มเสี่ยงสูงขณะนี้' })).toBeInTheDocument();
  });
});

describe('formatDurationTh', () => {
  const now = Date.parse('2026-12-24T10:00:00Z');
  const at = (mins: number) => new Date(now - mins * 60_000).toISOString();
  it.each([
    [45, '45 นาที'],
    [5 * 60 + 20, '5 ชม. 20 นาที'],
    [6 * 60, '6 ชม.'],
    // Keeps counting past a day: three days on a labour board is the signal.
    [3 * 24 * 60 + 4 * 60, '3 วัน 4 ชม.'],
    [-3, 'เพิ่งรับ'],
  ])('%i minutes → %s', (mins, text) => {
    expect(formatDurationTh(at(mins), now)).toBe(text);
  });
  it('is null without a usable time', () => {
    expect(formatDurationTh(null, now)).toBeNull();
    expect(formatDurationTh('not a date', now)).toBeNull();
  });

  describe('maternal watch', () => {
    const shock = (over: Partial<ShockWatch>): ShockWatch => ({ ...makeWatch().shock, ...over });
    const show = (watch: MaternalWatch | undefined, over = {}) =>
      render(<LaborRoster patients={[makeHighRiskPatient({ watch, ...over })]} counts={counts} />);

    it('a dangerous reading goes above a higher CPD score', () => {
      const watch = makeWatch({
        shock: shock({ level: 'danger', value: 1.75, label: 'Shock index 1.75' }),
      });
      render(
        <LaborRoster
          patients={[
            ...three,
            makeHighRiskPatient({ an: 'AN-SHOCK', cpdScore: 1, riskLevel: 'LOW', watch }),
          ]}
          counts={counts}
        />,
      );
      expect(rows()[0]).toHaveTextContent('AN-SHOCK');
      expect(rows()[0]).toHaveTextContent('Shock index 1.75');
    });

    it('shows a normal shock index as a plain number, never in green', () => {
      show(makeWatch({ shock: shock({ level: 'clear', value: 0.72 }) }));
      const text = screen.getByText('Shock index 0.72');
      expect(text.className).not.toMatch(/ok/);
    });

    it('says when there is no value, when it is old and when it failed', () => {
      const { unmount } = show(makeWatch());
      expect(rows()[0]).toHaveTextContent('ไม่มีค่า shock index');
      unmount();
      const old = show(makeWatch({ shock: shock({ level: 'unknown', value: 0.8, stale: true }) }));
      expect(rows()[0]).toHaveTextContent('Shock index 0.80 (เกิน 24 ชม.)');
      old.unmount();
      show(undefined);
      expect(rows()[0]).toHaveTextContent('ยังคำนวณ shock index ไม่ได้');
    });

    it('names a PIH or PPH finding and gives its reasons', () => {
      show(
        makeWatch({
          pih: {
            level: 'warn',
            label: 'BP 145/92',
            reasons: ['ความดันตั้งแต่ 140/90'],
            missing: [],
            at: null,
          },
          pph: { level: 'risk', label: 'เสี่ยงตกเลือด', reasons: ['ครรภ์แฝด'], missing: [], at: null },
        }),
      );
      expect(screen.getByText('BP 145/92')).toHaveAttribute('title', 'ความดันตั้งแต่ 140/90');
      expect(screen.getByText('เสี่ยงตกเลือด')).toHaveAttribute('title', 'ครรภ์แฝด');
    });
  });
});
