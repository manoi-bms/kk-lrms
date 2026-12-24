// The cards of the patient summary. Cut-offs are pinned in
// services/patient-findings.test.ts; this is about what the reader sees.
import { describe, it, expect } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { AdmissionCard } from '@/components/patient/detail/AdmissionCard';
import { CpdFactorsCard } from '@/components/patient/detail/CpdFactorsCard';
import { PatientFactsStrip } from '@/components/patient/detail/PatientFactsStrip';
import { VitalsCard } from '@/components/patient/detail/VitalsCard';
import { RiskLevel } from '@/types/domain';

const ago = (min: number) => new Date(Date.now() - min * 60_000).toISOString();
const vital = (over: object = {}) => ({
  measuredAt: ago(12),
  maternalHr: null,
  fetalHr: null,
  sbp: null,
  dbp: null,
  pphAmountMl: null,
  ...over,
});
const tile = (label: string) => screen.getByText(label).closest('[data-vital-tile]') as HTMLElement;
const fact = (label: string) => screen.getByText(label).closest('[data-fact]') as HTMLElement;

describe('VitalsCard', () => {
  it('colours the number only, never the row', () => {
    render(
      <VitalsCard laborStatus="ACTIVE" vitals={[vital({ sbp: 165, dbp: 100, maternalHr: 80 })]} />,
    );
    expect(tile('ความดันโลหิต').className).not.toMatch(/tint|border-l/);
    expect(screen.getByText('165/100')).toHaveClass('text-danger-text');
    expect(screen.getByText('80')).toHaveClass('text-ink');
  });

  it('gives the time once when everything was measured together', () => {
    render(
      <VitalsCard laborStatus="ACTIVE" vitals={[vital({ sbp: 118, dbp: 76, maternalHr: 80 })]} />,
    );
    expect(screen.getAllByText(/12 นาทีที่แล้ว/)).toHaveLength(1);
  });

  it('gives each time when they differ', () => {
    render(
      <VitalsCard
        laborStatus="ACTIVE"
        vitals={[vital({ sbp: 118, dbp: 76, measuredAt: ago(40) }), vital({ maternalHr: 80 })]}
      />,
    );
    expect(tile('ความดันโลหิต')).toHaveTextContent('40 นาทีที่แล้ว');
    expect(tile('ชีพจรมารดา')).toHaveTextContent('12 นาทีที่แล้ว');
  });

  it('names what was never measured on one line', () => {
    render(<VitalsCard laborStatus="DELIVERED" vitals={[vital({ maternalHr: 80 })]} />);
    const line = tile('ไม่มีข้อมูล');
    for (const label of ['ความดันโลหิต', 'ชีพจรทารก', 'เลือดออกหลังคลอด']) {
      expect(line).toHaveTextContent(label);
    }
    expect(screen.getAllByText('ไม่มีข้อมูล')).toHaveLength(1);
  });

  it('does not miss blood loss after a birth that has not happened', () => {
    render(
      <VitalsCard
        laborStatus="ACTIVE"
        vitals={[vital({ maternalHr: 80, sbp: 118, dbp: 76, fetalHr: '140' })]}
      />,
    );
    expect(screen.queryByText('เลือดออกหลังคลอด')).toBeNull();
    expect(screen.queryByText('ไม่มีข้อมูล')).toBeNull();
  });

  it('says so in one line when there are no readings at all', () => {
    render(<VitalsCard laborStatus="ACTIVE" vitals={[]} />);
    expect(screen.getByText('ยังไม่มีบันทึกสัญญาณชีพ')).toBeInTheDocument();
    expect(document.querySelector('[data-vital-tile]')).toBeNull();
  });

  it('reads the trend out', () => {
    render(
      <VitalsCard
        laborStatus="ACTIVE"
        vitals={[vital({ maternalHr: 80 }), vital({ maternalHr: 95 })]}
      />,
    );
    expect(screen.getByRole('img', { name: 'แนวโน้มชีพจรมารดา 80, 95' })).toBeInTheDocument();
  });
});

const values = {
  gravida: 1,
  gaWeeks: 38,
  gaDay: 2,
  ancCount: 8,
  heightCm: 148,
  weightKg: 70,
  weightDiffKg: 12,
  prePregnancyWeightKg: null,
  fundalHeightCm: 33,
  usWeightG: 2900,
  hematocritPct: null,
};
const cpd = {
  score: 4,
  riskLevel: RiskLevel.LOW,
  recommendation: null,
  factors: {
    gravida: 2,
    ancCount: 0,
    gaWeeks: 0,
    heightCm: 2,
    weightDiffKg: 0,
    fundalHeightCm: 0,
    usWeightG: 0,
    hematocritPct: null,
  },
  missingFactors: ['hematocritPct'],
  calculatedAt: ago(42),
};

describe('CpdFactorsCard — value and points in one table', () => {
  const rows = () => within(screen.getByRole('table')).getAllByRole('row').slice(1);
  const rowOf = (name: string) => screen.getByRole('rowheader', { name }).closest('tr')!;

  it('leads with what raises the score', () => {
    render(<CpdFactorsCard values={values} cpd={cpd} />);
    expect(rows()[0]).toHaveTextContent('จำนวนครรภ์');
    expect(rows()[1]).toHaveTextContent('ส่วนสูง (ซม.)');
    expect(rowOf('จำนวนครรภ์')).toHaveTextContent('+2/2');
    expect(rowOf('ยอดมดลูก (ซม.)')).toHaveTextContent('0/2');
  });

  it('says in words what is off about a value', () => {
    render(<CpdFactorsCard values={values} cpd={cpd} />);
    const height = within(rowOf('ส่วนสูง (ซม.)'));
    expect(height.getByText('148')).toHaveClass('text-danger-text');
    expect(height.getByText('ผิดปกติ')).toBeInTheDocument();
    expect(within(rowOf('น้ำหนักเด็ก U/S (กรัม)')).getByText('2,900')).toHaveClass('text-ink');
  });

  it('adds up at the foot, and says what a missing factor means for the total', () => {
    render(<CpdFactorsCard values={values} cpd={cpd} />);
    expect(rowOf('คะแนนรวม')).toHaveTextContent('4/14.5');
    expect(rowOf('Hematocrit (%)')).toHaveTextContent('ไม่มีข้อมูล');
    expect(screen.getByText('ขาดข้อมูล 1 ปัจจัย คะแนนจริงอาจสูงกว่านี้')).toBeInTheDocument();
    expect(screen.getByText(/คำนวณเมื่อ 42 นาทีที่แล้ว/)).toBeInTheDocument();
  });

  it('without a score, still shows the values, and no points column', () => {
    render(<CpdFactorsCard values={values} cpd={null} />);
    expect(within(rowOf('ส่วนสูง (ซม.)')).getByText('148')).toBeInTheDocument();
    expect(screen.queryByRole('columnheader', { name: 'คะแนน' })).toBeNull();
    expect(screen.queryByText('คะแนนรวม')).toBeNull();
    expect(screen.getByText('ยังไม่มีคะแนน CPD')).toBeInTheDocument();
  });
});

describe('AdmissionCard', () => {
  const none = {
    bpSystolicAdmit: null,
    bpDiastolicAdmit: null,
    pulseAdmit: null,
    rrAdmit: null,
    temperatureAdmit: null,
    cervicalOpenCmAdmit: null,
    effacementPctAdmit: null,
    stationAdmit: null,
  };
  it('is absent when nothing was recorded', () => {
    const { container } = render(<AdmissionCard values={none} />);
    expect(container).toBeEmptyDOMElement();
  });
  it('shows what was', () => {
    render(<AdmissionCard values={{ ...none, bpSystolicAdmit: 162, bpDiastolicAdmit: 96 }} />);
    expect(fact('ความดันโลหิต')).toHaveAttribute('data-tone', 'danger');
    expect(fact('ความดันโลหิต')).toHaveTextContent('สูงมาก');
  });
});

describe('PatientFactsStrip', () => {
  const show = (over: object = {}) =>
    render(
      <PatientFactsStrip
        laborStatus="ACTIVE"
        gaWeeks={39}
        gaDay={2}
        admitDate={ago(182)}
        cervix={{ value: 6, at: ago(90) }}
        latestVitalAt={ago(10)}
        cpd={{ score: 7, riskLevel: RiskLevel.MEDIUM }}
        {...over}
      />,
    );

  it('gives the score with its level in words', () => {
    show();
    expect(fact('คะแนน CPD')).toHaveTextContent('7 / 14.5');
    expect(fact('คะแนน CPD')).toHaveTextContent('เสี่ยงปานกลาง');
    expect(fact('คะแนน CPD')).toHaveAttribute('data-tone', 'warn');
  });

  it('a low score is not coloured, and no score is not a low one', () => {
    show({ cpd: { score: 0, riskLevel: RiskLevel.LOW } });
    expect(fact('คะแนน CPD')).toHaveAttribute('data-tone', 'none');
    show({ cpd: null });
    expect(screen.getByText('ยังไม่มีคะแนน')).toBeInTheDocument();
  });

  it.each([
    [33, 'danger', 'ก่อนกำหนดมาก'],
    [36, 'warn', 'ก่อนกำหนด'],
    [39, 'none', 'ครบกำหนด'],
    [42, 'danger', 'เกินกำหนด'],
  ] as const)('GA %s → %s, %s', (gaWeeks, tone, note) => {
    show({ gaWeeks });
    expect(fact('อายุครรภ์')).toHaveAttribute('data-tone', tone);
    expect(fact('อายุครรภ์')).toHaveTextContent(note);
  });

  it.each([
    [3, 'ระยะแฝง', 'none'],
    [4, 'ระยะเร่ง', 'none'],
    [7, 'ระยะเร่ง', 'none'],
    [8, 'ระยะเปลี่ยนผ่าน', 'warn'],
    [null, 'รอประเมิน', 'none'],
  ] as const)('cervix %s → %s', (value, note, tone) => {
    show({ cervix: value === null ? null : { value, at: ago(90) } });
    expect(fact('ปากมดลูก')).toHaveTextContent(note);
    expect(fact('ปากมดลูก')).toHaveAttribute('data-tone', tone);
  });

  it('says how old the cervix finding is', () => {
    show();
    expect(fact('ปากมดลูก')).toHaveTextContent('ระยะเร่ง 1 ชม.ก่อน');
  });

  it('counts how long she has been in, only while she is in labour', () => {
    show();
    expect(fact('รับไว้')).toHaveTextContent('3 ชม. 2 นาที');
    show({ laborStatus: 'DISCHARGED' });
    expect(screen.getByText('รับไว้เมื่อ')).toBeInTheDocument();
  });

  it('readings older than an hour are late, not an emergency', () => {
    show({ latestVitalAt: ago(125) });
    expect(fact('วัดสัญญาณชีพ')).toHaveAttribute('data-tone', 'warn');
    expect(fact('วัดสัญญาณชีพ')).toHaveTextContent('2 ชม.ที่แล้ว');
  });

  it('nobody is late with readings for a woman who has left', () => {
    show({ latestVitalAt: ago(125), laborStatus: 'DISCHARGED' });
    expect(fact('วัดสัญญาณชีพ')).toHaveAttribute('data-tone', 'none');
  });
});
