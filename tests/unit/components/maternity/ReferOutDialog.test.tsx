/* @vitest-environment jsdom */
/* @vitest-environment-options { "url": "http://localhost/" } */
// The refer-out form writes one HOSxP record per admission, so it must never
// save over, or beside, a record it could not read.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { SWRConfig } from 'swr';

vi.mock('@/services/maternity-ward', () => ({
  getPatientReferOut: vi.fn(),
  listReferCauses: vi.fn(async () => [{ id: 1, name: 'เกินขีดความสามารถ' }]),
  listReferTypes: vi.fn(async () => [{ refer_type: 1, refer_type_name: 'ส่งต่อเพื่อรักษา' }]),
  listReferoutEmergencyTypes: vi.fn(async () => [
    { referout_emergency_type_id: 1, referout_emergency_type_name: 'วิกฤต' },
  ]),
  searchDoctors: vi.fn(async () => []),
  searchHospcodes: vi.fn(async () => []),
  searchIcd10: vi.fn(async () => []),
  searchSpecialties: vi.fn(async () => []),
  upsertReferOut: vi.fn(),
}));

import {
  getPatientReferOut,
  listReferCauses,
  listReferoutEmergencyTypes,
  upsertReferOut,
} from '@/services/maternity-ward';
import { ReferOutDialog } from '@/components/maternity/ReferOutDialog';

const mockGet = vi.mocked(getPatientReferOut);
const mockSave = vi.mocked(upsertReferOut);
const config = { apiUrl: 'https://t.example/api', bearerToken: 'B', appIdentifier: 'X' };
const row = {
  referout_id: 77,
  refer_hospcode: '10670',
  refer_date: '2026-04-19',
  refer_time: '14:30:00',
  refer_cause: 1,
  refer_type: 1,
};

function open(onClose = vi.fn()) {
  const cache = new Map();
  const ui = (isOpen: boolean) => (
    <SWRConfig value={{ provider: () => cache, dedupingInterval: 0, shouldRetryOnError: false }}>
      <ReferOutDialog
        open={isOpen}
        config={config as never}
        userInfo={{ loginname: 'n1', fullname: 'N', hospcode: '10998' } as never}
        hcode="10998"
        an="AN1"
        hn="HN1"
        onClose={onClose}
      />
    </SWRConfig>
  );
  const { rerender } = render(ui(true));
  return {
    dialog: screen.getByRole('dialog'),
    onClose,
    reopen: () => {
      rerender(ui(false));
      rerender(ui(true));
      return screen.getByRole('dialog');
    },
  };
}

beforeEach(() => {
  mockGet.mockReset();
  mockSave.mockReset();
});

describe('ReferOutDialog', () => {
  it('cannot be saved while the earlier referral is unread, and says why', async () => {
    mockGet.mockRejectedValue(new Error('rest 500'));
    const { dialog } = open();
    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      /อ่านข้อมูลส่งต่อเดิมไม่ได้.*rest 500/,
    );
    expect(within(dialog).getByRole('button', { name: 'บันทึก' })).toBeDisabled();

    mockGet.mockResolvedValue(row as never);
    fireEvent.click(within(dialog).getByRole('button', { name: 'ลองใหม่' }));
    await waitFor(() => expect(within(dialog).getByRole('button', { name: 'บันทึก' })).toBeEnabled());
    expect(within(dialog).queryByRole('alert')).toBeNull();
  });

  it('a failed save keeps the form open and says what to do', async () => {
    mockGet.mockResolvedValue(row as never);
    mockSave.mockRejectedValue(new Error('rest 500'));
    const { dialog, onClose } = open();
    const save = within(dialog).getByRole('button', { name: 'บันทึก' });
    await waitFor(() => expect(save).toBeEnabled());
    fireEvent.click(save);
    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      /บันทึกข้อมูลส่งต่อไม่สำเร็จ.*rest 500/,
    );
    expect(mockSave.mock.calls[0][2]).toMatchObject({ referout_id: 77, refer_hospcode: '10670' });
    expect(onClose).not.toHaveBeenCalled();
  });

  it('asks for the destination before saving', async () => {
    mockGet.mockResolvedValue(null);
    const { dialog } = open();
    const save = within(dialog).getByRole('button', { name: 'บันทึก' });
    await waitFor(() => expect(save).toBeEnabled());
    fireEvent.click(save);
    expect(within(dialog).getByRole('alert')).toHaveTextContent(/โรงพยาบาลปลายทาง/);
    expect(mockSave).not.toHaveBeenCalled();
  });

  it('a list of choices that did not load says so and can be asked for again', async () => {
    mockGet.mockResolvedValue(null);
    vi.mocked(listReferCauses).mockRejectedValueOnce(new Error('rest 502'));
    const { dialog } = open();
    const note = await within(dialog).findByText(/โหลดตัวเลือกไม่ได้/);
    fireEvent.click(within(note.parentElement!).getByRole('button', { name: 'ลองใหม่' }));
    expect(await within(dialog).findByText('เกินขีดความสามารถ')).toBeInTheDocument();
  });

  it.each([
    'refer_hospcode_search',
    'refer_doctor',
    'refer_spclty',
    'pdx',
    'pre_diagnosis',
    'car_registration_no',
  ])('Enter in %s does not save: only the button does', async (field) => {
    mockGet.mockResolvedValue(row as never);
    mockSave.mockResolvedValue({ referout_id: 77 } as never);
    const { dialog, onClose } = open();
    const save = within(dialog).getByRole('button', { name: 'บันทึก' });
    await waitFor(() => expect(save).toBeEnabled());
    await userEvent.type(within(dialog).getByLabelText(field), 'ก{Enter}');
    expect(mockSave).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
    await userEvent.click(save);
    await waitFor(() => expect(mockSave).toHaveBeenCalledTimes(1));
  });

  it.each([
    ['a referral', row],
    ['no referral', null],
  ])('opened again after reading %s, waits for a fresh read before saving', async (_, first) => {
    mockGet.mockResolvedValue(first as never);
    const { dialog, reopen } = open();
    await waitFor(() => expect(within(dialog).getByRole('button', { name: 'บันทึก' })).toBeEnabled());

    mockGet.mockRejectedValue(new Error('rest 500'));
    const again = reopen();
    expect(within(again).getByRole('button', { name: 'บันทึก' })).toBeDisabled();
    expect(await within(again).findByRole('alert')).toHaveTextContent(/อ่านข้อมูลส่งต่อเดิมไม่ได้/);
    expect(within(again).getByRole('button', { name: 'บันทึก' })).toBeDisabled();

    mockGet.mockResolvedValue(first as never);
    fireEvent.click(within(again).getByRole('button', { name: 'ลองใหม่' }));
    await waitFor(() => expect(within(again).getByRole('button', { name: 'บันทึก' })).toBeEnabled());
  });

  it('cannot be typed into until the earlier record is in, which would replace it', async () => {
    let answer: (r: unknown) => void = () => {};
    mockGet.mockReturnValue(new Promise((r) => (answer = r)) as never);
    const { dialog } = open();
    expect(within(dialog).getByLabelText('pre_diagnosis')).toBeDisabled();
    answer(null);
    await waitFor(() => expect(within(dialog).getByLabelText('pre_diagnosis')).toBeEnabled());
  });

  it('opened again, does not repeat the last save error', async () => {
    mockGet.mockResolvedValue(row as never);
    mockSave.mockRejectedValue(new Error('rest 500'));
    const { dialog, reopen } = open();
    const save = within(dialog).getByRole('button', { name: 'บันทึก' });
    await waitFor(() => expect(save).toBeEnabled());
    fireEvent.click(save);
    await within(dialog).findByRole('alert');
    fireEvent.click(within(dialog).getByRole('button', { name: 'ยกเลิก' }));
    expect(within(reopen()).queryByRole('alert')).toBeNull();
  });

  it('the urgency can be cleared even when its list did not load', async () => {
    mockGet.mockResolvedValue({ ...row, referout_emergency_type_id: 1 } as never);
    mockSave.mockResolvedValue({ referout_id: 77 } as never);
    vi.mocked(listReferoutEmergencyTypes).mockRejectedValueOnce(new Error('rest 502'));
    const { dialog } = open();
    await within(dialog).findByText(/โหลดตัวเลือกไม่ได้/);
    fireEvent.click(within(dialog).getByRole('button', { name: 'ไม่ระบุ' }));
    fireEvent.click(within(dialog).getByRole('button', { name: 'บันทึก' }));
    await waitFor(() => expect(mockSave).toHaveBeenCalled());
    expect(mockSave.mock.calls[0][2]).toMatchObject({ referout_emergency_type_id: null });
  });

  it('reads in Thai, without column names or record ids', async () => {
    mockGet.mockResolvedValue(row as never);
    const { dialog } = open();
    await within(dialog).findByText('เกินขีดความสามารถ');
    expect(within(dialog).getByRole('heading', { name: 'ส่งต่อโรงพยาบาล' })).toBeInTheDocument();
    expect(dialog.textContent).not.toMatch(
      /referout_id|refer_cause|refer_type|spclty|_text|default|Destination|Clinical brief|emergency type/,
    );
  });
});
