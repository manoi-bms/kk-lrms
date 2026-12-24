// ComplicationsTab — labour complication CRUD keyed by ipt_labour_id
// (resolved from getPatientLabour(an)).
//
// Bug fixed (2026-04-28): the query selected `lcl.name AS complication_name`
// but the live `labour_complication` table column is
// `labour_complication_name`. The SQL error caused the tab to render either
// empty or with a "โหลดไม่สำเร็จ" banner — fixed at the query layer.
//
// UX upgrades — match the Medications/DR Med tabs:
//   * v2 design language (cyan brand bar, slate-900 title rule, large
//     readable typography, hoisted EditRow).
//   * Complication-name dropdown sourced from labour_complication. Users
//     pick a known complication instead of typing the integer ID — the
//     picker writes labour_complication_id under the hood while showing
//     the Thai/English name in the input.
//   * Clearer empty-state when no ipt_labour record yet — explains why
//     Add is disabled and points at the Pre-labour / Stage tabs.
'use client';

import { useMemo, useRef, useState } from 'react';
import useSWR from 'swr';
import { useBmsSession } from '@/hooks/useBmsSession';
import {
  deleteComplication,
  getPatientComplications,
  getPatientLabour,
  listLabourComplications,
  upsertComplication,
} from '@/services/maternity-ward';
import type { ComplicationRow, LabourRecord } from '@/types/maternity-ward';
import type { ConnectionConfig } from '@/types/bms-browser';
import { AnchoredDropdown } from '../shared/AnchoredDropdown';

type EditState = {
  ipt_labour_complication_id?: number;
  labour_complication_id: string;
  complication_note: string;
  labour_stage_id: string;
};

const EMPTY_DRAFT: EditState = {
  labour_complication_id: '',
  complication_note: '',
  labour_stage_id: '',
};

function toNumberOrNull(v: string): number | null {
  if (v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

const STAGE_OPTIONS = [
  { value: '', label: '—' },
  { value: '1', label: 'ระยะที่ 1 ปากมดลูกเปิด' },
  { value: '2', label: 'ระยะที่ 2 เบ่งคลอด' },
  { value: '3', label: 'ระยะที่ 3 รกคลอด' },
];
import {
  AddButton,
  FORM_INPUT,
  FieldLabel,
  FormError,
  NoRecords,
  RecordTable,
  RowActions,
  SaveActions,
  TabStatus,
  TabTitle,
} from '../shared/DrawerForm';
import { hosxpWriteErrorText } from '@/lib/actionable-errors';

// ─── ComplicationPicker — name dropdown over labour_complication ─────────

interface ComplicationOption {
  labour_complication_id: number;
  name: string;
}

function ComplicationPicker({
  config,
  selectedId,
  onPick,
}: {
  config: ConnectionConfig;
  selectedId: string;
  onPick: (opt: ComplicationOption) => void;
}) {
  const { data: options } = useSWR<ComplicationOption[]>(
    config ? ['labour-complication-list', config.apiUrl] : null,
    () => listLabourComplications(config),
  );

  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);

  // Resolve the selected name from the option list whenever selectedId or
  // options change, so editing an existing row populates the search input
  // with the current complication's name.
  const selectedName = useMemo(() => {
    if (!selectedId || !options) return '';
    const sid = Number(selectedId);
    return options.find((o) => o.labour_complication_id === sid)?.name ?? '';
  }, [selectedId, options]);

  // Render-phase adjust (react.dev "you might not need an effect"): seed the
  // search input with the resolved name the first time it becomes available
  // for this selection, without clobbering subsequent user typing.
  const [seededFor, setSeededFor] = useState('');
  if (selectedName && selectedName !== seededFor && query === '') {
    setSeededFor(selectedName);
    setQuery(selectedName);
  }

  const filtered = useMemo(() => {
    if (!options) return [];
    const q = query.trim().toLowerCase();
    if (q === '' || q === selectedName.toLowerCase()) return options.slice(0, 50);
    return options.filter((o) => o.name.toLowerCase().includes(q)).slice(0, 50);
  }, [options, query, selectedName]);

  return (
    <>
      <input
        ref={inputRef}
        type="text"
        value={query}
        onChange={(e) => {
          setQuery(e.target.value);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        placeholder="พิมพ์เพื่อค้นหา หรือคลิกเลือก…"
        aria-label="complication_search"
        className={FORM_INPUT}
      />
      <AnchoredDropdown
        open={open && filtered.length > 0}
        anchorRef={inputRef}
        onDismiss={() => setOpen(false)}
      >
        {filtered.map((o) => (
          <button
            key={o.labour_complication_id}
            type="button"
            onClick={() => {
              onPick(o);
              setQuery(o.name);
              setOpen(false);
            }}
            className="flex w-full items-center justify-between gap-3 border-b border-border px-3 py-2 text-left transition-colors last:border-b-0 hover:bg-brand-soft"
          >
            <span className="text-label font-semibold text-ink">{o.name}</span>
            <span className="text-label tabular-nums text-ink-muted">
              รหัส {o.labour_complication_id}
            </span>
          </button>
        ))}
      </AnchoredDropdown>
    </>
  );
}

// ─── EditRow — module-scope ───────────────────────────────────────────────

interface EditRowProps {
  config: ConnectionConfig;
  draft: EditState;
  setDraft: React.Dispatch<React.SetStateAction<EditState>>;
  saving: boolean;
  onCancel: () => void;
  onSave: () => void;
}

function EditRow({ config, draft, setDraft, saving, onCancel, onSave }: EditRowProps) {
  return (
    <tr>
      <td colSpan={4}>
        <div className="space-y-4 rounded-2xl bg-brand-soft p-4">
          <div className="grid grid-cols-1 gap-3 lg:grid-cols-[2fr_0.7fr_2fr]">
            <div className="flex flex-col gap-1">
              <FieldLabel>ภาวะแทรกซ้อน</FieldLabel>
              <ComplicationPicker
                config={config}
                selectedId={draft.labour_complication_id}
                onPick={(opt) =>
                  setDraft((d) => ({
                    ...d,
                    labour_complication_id: String(opt.labour_complication_id),
                  }))
                }
              />
              <input
                type="text"
                aria-label="labour_complication_id"
                value={draft.labour_complication_id}
                onChange={(e) =>
                  setDraft((d) => ({ ...d, labour_complication_id: e.target.value }))
                }
                placeholder="รหัส (เลือกจากรายการ หรือพิมพ์เอง)"
                className={FORM_INPUT}
              />
            </div>
            <div className="flex flex-col gap-1">
              <FieldLabel>ระยะ</FieldLabel>
              <select
                aria-label="labour_stage_id"
                value={draft.labour_stage_id}
                onChange={(e) => setDraft((d) => ({ ...d, labour_stage_id: e.target.value }))}
                className={FORM_INPUT}
              >
                {STAGE_OPTIONS.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex flex-col gap-1">
              <FieldLabel>หมายเหตุ</FieldLabel>
              <input
                type="text"
                aria-label="complication_note"
                value={draft.complication_note}
                onChange={(e) => setDraft((d) => ({ ...d, complication_note: e.target.value }))}
                placeholder="รายละเอียดที่ต้องบันทึก"
                className={FORM_INPUT}
              />
            </div>
          </div>
          <SaveActions
            saving={saving}
            onCancel={onCancel}
            onSave={onSave}
            blocked={draft.labour_complication_id.trim() ? undefined : 'เลือกภาวะแทรกซ้อนก่อนบันทึก'}
          />
        </div>
      </td>
    </tr>
  );
}

// ─── Main ──────────────────────────────────────────────────────────────────

export function ComplicationsTab({ an }: { an: string }) {
  const { config, userInfo } = useBmsSession();
  const labour = useSWR<LabourRecord | null>(config ? ['labour', config.apiUrl, an] : null, () =>
    getPatientLabour(config!, an),
  );
  // Use null/undefined check, NOT truthy: ipt_labour_id=0 is a real value
  // for legacy rows on the test hospital (sentinel-keyed admissions). The
  // earlier `!iptLabourId` falsy check disabled the Add button + skipped the
  // comps fetch for any AN whose labour row carried id=0 — surfaced by user
  // bug report on AN 000056222.
  const iptLabourId =
    labour.data?.ipt_labour_id !== undefined && labour.data?.ipt_labour_id !== null
      ? labour.data.ipt_labour_id
      : null;
  const hasLabour = iptLabourId !== null;
  const comps = useSWR<ComplicationRow[]>(
    config && hasLabour ? ['complications', config.apiUrl, iptLabourId] : null,
    () => getPatientComplications(config!, iptLabourId as number),
  );

  const [editingId, setEditingId] = useState<number | 'new' | null>(null);
  const [draft, setDraft] = useState<EditState>(EMPTY_DRAFT);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const err = (labour.error ?? comps.error) as Error | undefined;
  if (!config || labour.isLoading || (hasLabour && comps.isLoading) || err) {
    return <TabStatus hasSession={!!config} error={err} />;
  }

  const hcode = userInfo?.hospcode ?? '';
  const rows = comps.data ?? [];
  const noLabour = !hasLabour;
  const isEmpty = (noLabour || rows.length === 0) && editingId !== 'new';

  function startAdd() {
    setEditingId('new');
    setDraft(EMPTY_DRAFT);
    setSaveError(null);
  }

  function startEdit(row: ComplicationRow) {
    setEditingId(row.ipt_labour_complication_id);
    setDraft({
      ipt_labour_complication_id: row.ipt_labour_complication_id,
      labour_complication_id: row.labour_complication_id?.toString() ?? '',
      complication_note: row.complication_note ?? '',
      labour_stage_id: row.labour_stage_id?.toString() ?? '',
    });
    setSaveError(null);
  }

  function cancel() {
    setEditingId(null);
    setDraft(EMPTY_DRAFT);
    setSaveError(null);
  }

  async function save() {
    if (!config || !userInfo) return;
    // Explicit null check — id=0 is valid on legacy sentinel labour rows.
    if (iptLabourId === null) {
      setSaveError(
        'ผู้คลอดรายนี้ยังไม่มีบันทึกการคลอดใน HOSxP บันทึกที่แท็บก่อนคลอดหรือระยะคลอดก่อน แล้วกลับมาเพิ่มภาวะแทรกซ้อน',
      );
      return;
    }
    // ipt_labour_complication.labour_complication_id and labour_stage_id are
    // both NOT NULL in HOSxP. The picker can leave them blank, which would
    // surface as a 500 from the BMS tunnel — block here with an actionable
    // Thai message instead.
    const complicationId = toNumberOrNull(draft.labour_complication_id);
    const stageId = toNumberOrNull(draft.labour_stage_id);
    if (complicationId === null) {
      setSaveError('กรุณาเลือกภาวะแทรกซ้อนก่อนบันทึก');
      return;
    }
    if (stageId === null) {
      setSaveError('กรุณาเลือกระยะ (Stage) ก่อนบันทึก');
      return;
    }
    setSaving(true);
    setSaveError(null);
    try {
      const payload: Partial<ComplicationRow> = {
        labour_complication_id: complicationId,
        complication_note: draft.complication_note || null,
        labour_stage_id: stageId,
      };
      if (typeof draft.ipt_labour_complication_id === 'number') {
        payload.ipt_labour_complication_id = draft.ipt_labour_complication_id;
      }
      try {
        await upsertComplication(config, userInfo, iptLabourId, payload, hcode);
      } catch (e) {
        // Surface the actual error so silent-failure mode (the user's bug
        // report "ไม่สามารถเพิ่มข้อมูล") becomes visible — previously a
        // throw inside try/finally only flipped saving off without ever
        // showing what went wrong.
        setSaveError(hosxpWriteErrorText('บันทึกภาวะแทรกซ้อน', e));
        return;
      }
      await comps.mutate();
      setEditingId(null);
      setDraft(EMPTY_DRAFT);
    } finally {
      setSaving(false);
    }
  }

  async function remove(id: number) {
    if (!config || !userInfo) return;
    if (!window.confirm('ยืนยันการลบรายการนี้หรือไม่?')) return;
    setSaving(true);
    setSaveError(null);
    try {
      await deleteComplication(config, userInfo, id, hcode);
      await comps.mutate();
    } catch (e) {
      setSaveError(hosxpWriteErrorText('ลบภาวะแทรกซ้อน', e));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-4 p-4">
      <TabTitle title="ภาวะแทรกซ้อน" note={rows.length > 0 ? `${rows.length} รายการ` : undefined}>
        <AddButton
          onClick={startAdd}
          disabled={editingId !== null || noLabour}
          title={noLabour ? 'บันทึกข้อมูลที่แท็บก่อนคลอดหรือระยะคลอดก่อน' : undefined}
        >
          เพิ่มภาวะแทรกซ้อน
        </AddButton>
      </TabTitle>

      <FormError>{saveError}</FormError>

      {/* Empty state — distinguishes "no labour record" from "no complications". */}
      {isEmpty ? (
        <NoRecords>
          {noLabour ? (
            <>
              ผู้คลอดรายนี้ยังไม่มีบันทึกการคลอดใน HOSxP ไปที่แท็บ <strong>ก่อนคลอด</strong> หรือ{' '}
              <strong>ระยะคลอด</strong> เพื่อบันทึกก่อน
            </>
          ) : (
            <>
              กดปุ่ม <strong>เพิ่มภาวะแทรกซ้อน</strong> ด้านบนเพื่อบันทึก
            </>
          )}
        </NoRecords>
      ) : (
        <RecordTable
          columns={[
            { label: 'ภาวะแทรกซ้อน' },
            { label: 'หมายเหตุ' },
            { label: 'ระยะ', end: true },
            { label: 'การจัดการ', end: true },
          ]}
        >
          {editingId === 'new' && (
            <EditRow
              config={config}
              draft={draft}
              setDraft={setDraft}
              saving={saving}
              onCancel={cancel}
              onSave={save}
            />
          )}
          {rows.map((row) =>
            editingId === row.ipt_labour_complication_id ? (
              <EditRow
                key={`edit-${row.ipt_labour_complication_id}`}
                config={config}
                draft={draft}
                setDraft={setDraft}
                saving={saving}
                onCancel={cancel}
                onSave={save}
              />
            ) : (
              <tr key={row.ipt_labour_complication_id}>
                <td>
                  <div className="flex flex-col gap-0.5">
                    <span className="font-semibold text-ink">{row.complication_name ?? '—'}</span>
                    <span className="text-label tabular-nums text-ink-muted">
                      รหัส {row.labour_complication_id ?? '—'}
                    </span>
                  </div>
                </td>
                <td className="text-ink">{row.complication_note ?? '—'}</td>
                <td className="text-right font-semibold tabular-nums text-ink">
                  {row.labour_stage_id ?? '—'}
                </td>
                <td>
                  <RowActions
                    onEdit={() => startEdit(row)}
                    onDelete={() => remove(row.ipt_labour_complication_id)}
                    editDisabled={editingId !== null}
                    deleteDisabled={editingId !== null || saving}
                  />
                </td>
              </tr>
            ),
          )}
        </RecordTable>
      )}
    </div>
  );
}
