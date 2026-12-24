/* @vitest-environment jsdom */
/* @vitest-environment-options { "url": "http://localhost/" } */
// The refer-out form writes one HOSxP record per admission, so it must never
// save over, or beside, a record it could not read.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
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

import { getPatientReferOut, listReferCauses, upsertReferOut } from '@/services/maternity-ward';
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
  render(
    <SWRConfig
      value={{ provider: () => new Map(), dedupingInterval: 0, shouldRetryOnError: false }}
    >
      <ReferOutDialog
        open
        config={config as never}
        userInfo={{ loginname: 'n1', fullname: 'N', hospcode: '10998' } as never}
        hcode="10998"
        an="AN1"
        hn="HN1"
        onClose={onClose}
      />
    </SWRConfig>,
  );
  return { dialog: screen.getByRole('dialog'), onClose };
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
