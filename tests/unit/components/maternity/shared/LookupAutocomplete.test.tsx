// Task C7: characterization tests for LookupAutocomplete, written BEFORE the
// react-hooks v6 refactor (set-state-in-effect fixes) to lock in existing
// behavior: debounced fetch and re-seeding when the parent commits a new
// value. Must pass against both the pre-refactor and post-refactor code.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { LookupAutocomplete } from '@/components/maternity/shared/LookupAutocomplete';
import { LookupPicker } from '@/components/maternity/shared/LookupPicker';

// Mirror the component's actual LookupItem shape when writing these items.
const items = [{ value: '1', primary: 'Paracetamol', secondary: '500mg' }];

describe('LookupAutocomplete', () => {
  beforeEach(() => vi.useFakeTimers({ shouldAdvanceTime: true }));
  afterEach(() => vi.useRealTimers());

  it('debounces typing, then fetches and shows results', async () => {
    const fetchFn = vi.fn(async () => items);
    render(
      <LookupAutocomplete
        ariaLabel="ค้นหายา"
        placeholder="พิมพ์ชื่อยา"
        value=""
        valueLabel=""
        fetch={fetchFn}
        onPick={() => {}}
      />,
    );
    fireEvent.change(screen.getByLabelText('ค้นหายา'), { target: { value: 'Para' } });
    expect(fetchFn).not.toHaveBeenCalled(); // debounce window
    await act(async () => {
      vi.advanceTimersByTime(350);
    });
    await waitFor(() => expect(fetchFn).toHaveBeenCalledWith('Para'));
  });

  it('re-seeds the input when the parent commits a new value', async () => {
    const { rerender } = render(
      <LookupAutocomplete
        ariaLabel="ค้นหายา"
        placeholder=""
        value=""
        valueLabel=""
        fetch={async () => []}
        onPick={() => {}}
      />,
    );
    rerender(
      <LookupAutocomplete
        ariaLabel="ค้นหายา"
        placeholder=""
        value="42"
        valueLabel="Paracetamol"
        fetch={async () => []}
        onPick={() => {}}
      />,
    );
    expect((screen.getByLabelText('ค้นหายา') as HTMLInputElement).value).toBe('Paracetamol');
  });
});

// Only a picked row is saved, so words that were typed and not picked must not
// look as if they will be.
describe.each([
  [
    'LookupAutocomplete',
    (saved: string, fetch: () => Promise<never[]>) => (
      <LookupAutocomplete
        ariaLabel="ค้นหา"
        placeholder=""
        value={saved && 'A1'}
        valueLabel={saved}
        fetch={fetch}
        onPick={() => {}}
      />
    ),
  ],
  [
    'LookupPicker',
    (saved: string, fetch: () => Promise<never[]>) => (
      <LookupPicker
        ariaLabel="ค้นหา"
        placeholder=""
        initialQuery={saved}
        fetch={fetch}
        onPick={() => {}}
      />
    ),
  ],
])('%s, typed but not picked', (_, ui) => {
  const type = (value: string) =>
    fireEvent.change(screen.getByLabelText('ค้นหา'), { target: { value } });

  it('says which earlier choice would still be saved, until it is typed back', () => {
    render(ui('รพ.เก่า', async () => []));
    expect(screen.queryByText(/ยังไม่ได้เลือก/)).toBeNull();
    type('รพ.ใหม่');
    expect(screen.getByText(/ยังไม่ได้เลือกจากรายการ.*รพ\.เก่า/)).toBeInTheDocument();
    type('');
    expect(screen.getByText(/ยังไม่ได้เลือกจากรายการ.*รพ\.เก่า/)).toBeInTheDocument();
    type('รพ.เก่า');
    expect(screen.queryByText(/ยังไม่ได้เลือก/)).toBeNull();
  });

  it('says the words will not be saved when nothing was chosen before', () => {
    render(ui('', async () => []));
    type('รพ.ใหม่');
    expect(screen.getByText(/ยังไม่ได้เลือกจากรายการ.*ไม่ถูกบันทึก/)).toBeInTheDocument();
    type('');
    expect(screen.queryByText(/ยังไม่ได้เลือก/)).toBeNull();
  });

  it('a search that failed says so, instead of looking like no match', async () => {
    render(
      ui('', async () => {
        throw new Error('rest 502');
      }),
    );
    type('รพ.ใหม่');
    expect(await screen.findByText(/ค้นหาไม่ได้/)).toBeInTheDocument();
  });
});
