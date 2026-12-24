// The top of the patient page: who she is, what needs attention, how to find
// her in HOSxP. Everything clinical is said once, further down.
import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { PatientHeader } from '@/components/patient/PatientHeader';
import { maskName } from '@/lib/pii-mask';

const patient = {
  hn: '12345',
  an: 'AN-001',
  name: 'นางสาวทดสอบ ใจดี',
  age: 28,
  gravida: 2,
  para: 1,
  abortion: 0,
  livingChildren: 1,
  laborStatus: 'ACTIVE',
  hospital: { name: 'รพ.ขอนแก่น' },
  syncedAt: new Date(Date.now() - 10 * 60_000).toISOString(),
};
const show = (over: object = {}, props: object = {}) =>
  render(<PatientHeader patient={{ ...patient, ...over }} {...props} />);

describe('PatientHeader', () => {
  it('is headed by the masked name (PDPA), never the full one', () => {
    show();
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(maskName(patient.name));
    expect(document.body.textContent).not.toContain('ใจดี');
    show({ name: '' });
    expect(screen.getAllByRole('heading', { level: 1 })[1]).toHaveTextContent('ไม่ทราบชื่อ');
  });

  it('says what needs attention on the second line', () => {
    show({}, { attention: ['ความดันสูงมาก 165/100'], attentionTone: 'urgent' });
    const line = screen.getByText('ความดันสูงมาก 165/100').closest('[data-tone]')!;
    expect(line).toHaveAttribute('data-tone', 'urgent');
  });

  it('gives what it takes to find her: age, GPAL, AN, HN and hospital', () => {
    show();
    for (const text of ['อายุ 28 ปี', 'G2 P1 A0 L1', 'AN AN-001', 'HN 12345', 'รพ.ขอนแก่น']) {
      expect(screen.getByText(text)).toBeInTheDocument();
    }
  });

  it.each([
    ['ACTIVE', 'คลอดอยู่'],
    ['DELIVERED', 'คลอดแล้ว'],
    ['TRANSFERRED', 'ส่งต่อแล้ว'],
    ['DISCHARGED', 'จำหน่ายแล้ว'],
  ])('%s reads %s', (laborStatus, label) => {
    show({ laborStatus });
    expect(screen.getByText(label)).toBeInTheDocument();
  });

  it('says when HOSxP last sent her data', () => {
    show();
    expect(screen.getByRole('status')).toHaveTextContent(/ข้อมูลจาก HOSxP .*10 นาที/);
  });

  it('carries the page actions', () => {
    const onClick = vi.fn();
    show({}, { actions: <button onClick={onClick}>ย้อนกลับ</button> });
    screen.getByRole('button', { name: 'ย้อนกลับ' }).click();
    expect(onClick).toHaveBeenCalled();
  });
});
