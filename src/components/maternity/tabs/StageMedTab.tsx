// StageMedTab — labour_stage_medication CRUD with table + inline-edit row.
// Mirrors the v2 design of MedicationsTab so the kiosk reads as one app:
//   * Drug-name autocomplete (LookupPicker over s_drugitems via searchDrugs).
//   * qty chip presets above a free-text input.
//   * Date + time pickers (medication_date / medication_time).
//   * Hoisted EditRow + module-scope helpers — fixes the same remount bug
//     the Medications tab originally had.
//   * v2 visual: cyan brand bar, slate-900 title rule, 18px bold title,
//     hoverable rows, dashed empty-state with CTA.
//
// Service notes:
//   * PATIENT_STAGE_MED_BY_AN was reduced to a single LEFT JOIN
//     (s_drugitems only) because BMS Validation rejected the second JOIN
//     (opduser) in this tunnel — the row's `staff` (loginname) is shown
//     directly when the joined name is absent.
//   * getPatientStageMedications sorts client-side by (medication_date,
//     medication_time) — BMS validator also rejects ORDER BY in this query.
'use client';

import { useState } from 'react';
import useSWR from 'swr';
import { useBmsSession } from '@/hooks/useBmsSession';
import {
  deleteStageMedication,
  getPatientStageMedications,
  searchDrugs,
  upsertStageMedication,
} from '@/services/maternity-ward';
import type { StageMedRow } from '@/types/maternity-ward';
import type { ConnectionConfig } from '@/types/bms-browser';
import { ChipRow as DraggableChipRow, type ChipOption } from '../shared/DraggableChips';
import {
  AddButton,
  FieldLabel,
  FormError,
  FormInput,
  NoRecords,
  RecordTable,
  RowActions,
  SaveActions,
  TabStatus,
  TabTitle,
} from '../shared/DrawerForm';
import { LookupPicker } from '../shared/LookupPicker';
import { hosxpWriteErrorText } from '@/lib/actionable-errors';
import { formatHosxpDateTime } from '@/lib/hosxp-date';

// ─── Types & helpers ──────────────────────────────────────────────────────

type EditState = {
  labour_stage_medication_id?: number;
  icode: string;
  med_number: string;
  qty: string;
  medication_date: string;
  medication_time: string;
  medication_note: string;
};

const EMPTY_DRAFT: EditState = {
  icode: '',
  med_number: '',
  qty: '',
  medication_date: '',
  medication_time: '',
  medication_note: '',
};

function toNumberOrNull(v: string): number | null {
  if (v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function todayLocal(): { date: string; time: string } {
  const d = new Date();
  const p = (n: number) => n.toString().padStart(2, '0');
  return {
    date: `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`,
    time: `${p(d.getHours())}:${p(d.getMinutes())}`,
  };
}

// Numeric qty chips support click-and-drag micro-adjust (±1 per 8px) —
// nurses tap a preset then drag to fine-tune (e.g., 5 → 7) without retyping.
const QTY_CHIPS: ChipOption[] = [
  { value: '1', label: '1' },
  { value: '2', label: '2' },
  { value: '3', label: '3' },
  { value: '5', label: '5' },
  { value: '10', label: '10' },
];

interface EditRowProps {
  config: ConnectionConfig;
  draft: EditState;
  setDraft: React.Dispatch<React.SetStateAction<EditState>>;
  initialDrugLabel: string;
  saving: boolean;
  onCancel: () => void;
  onSave: () => void;
}

function EditRow({
  config,
  draft,
  setDraft,
  initialDrugLabel,
  saving,
  onCancel,
  onSave,
}: EditRowProps) {
  return (
    <tr>
      <td colSpan={6}>
        <div className="space-y-4 rounded-2xl bg-brand-soft p-4">
          {/* DRUG SECTION — name autocomplete + icode display */}
          <div className="rounded-xl bg-surface-card p-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-[2fr_1fr]">
              <div className="flex flex-col gap-1">
                <FieldLabel>ค้นหายา</FieldLabel>
                <LookupPicker
                  ariaLabel="drug_search"
                  placeholder="พิมพ์ชื่อยา เช่น Oxytocin…"
                  initialQuery={initialDrugLabel}
                  fetch={async (q) => {
                    const rows = await searchDrugs(config, q);
                    return rows.map((r) => ({
                      primary: r.label,
                      secondary: r.icode,
                      payload: r.icode,
                    }));
                  }}
                  onPick={(it) => setDraft((d) => ({ ...d, icode: it.payload }))}
                />
                <div className="text-caption text-ink-muted">พิมพ์ชื่อยาบางส่วน แล้วเลือกจากผลค้นหา</div>
              </div>
              <div className="flex flex-col gap-1">
                <FieldLabel>รหัสยา</FieldLabel>
                <FormInput
                  ariaLabel="icode"
                  value={draft.icode}
                  onChange={(v) => setDraft((d) => ({ ...d, icode: v }))}
                  placeholder="ระบบเติมเอง"
                />
                <div className="text-caption text-ink-muted">เลือกจากผลค้นหา หรือพิมพ์เอง</div>
              </div>
            </div>
          </div>

          {/* TIMING + QTY + SEQUENCE */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_0.8fr_0.8fr_1fr]">
            <div className="flex flex-col gap-1">
              <FieldLabel>วันที่</FieldLabel>
              <FormInput
                ariaLabel="medication_date"
                value={draft.medication_date}
                onChange={(v) => setDraft((d) => ({ ...d, medication_date: v }))}
                type="date"
              />
            </div>
            <div className="flex flex-col gap-1">
              <FieldLabel>เวลา</FieldLabel>
              <FormInput
                ariaLabel="medication_time"
                value={draft.medication_time}
                onChange={(v) => setDraft((d) => ({ ...d, medication_time: v }))}
                type="time"
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <FieldLabel>จำนวน</FieldLabel>
              <DraggableChipRow
                ariaLabel="qty quick picks"
                options={QTY_CHIPS}
                selected={draft.qty}
                onPick={(v) => setDraft((d) => ({ ...d, qty: v }))}
                step={1}
                range={{ min: 1, max: 99 }}
              />
              <FormInput
                ariaLabel="qty"
                value={draft.qty}
                onChange={(v) => setDraft((d) => ({ ...d, qty: v }))}
                type="number"
              />
            </div>
            <div className="flex flex-col gap-1">
              <FieldLabel>ลำดับ</FieldLabel>
              <FormInput
                ariaLabel="med_number"
                value={draft.med_number}
                onChange={(v) => setDraft((d) => ({ ...d, med_number: v }))}
                type="number"
                placeholder="1"
              />
            </div>
          </div>

          {/* NOTE */}
          <div className="flex flex-col gap-1">
            <FieldLabel>หมายเหตุ</FieldLabel>
            <FormInput
              ariaLabel="medication_note"
              value={draft.medication_note}
              onChange={(v) => setDraft((d) => ({ ...d, medication_note: v }))}
              placeholder="เช่น IV bolus, IM, oral"
            />
          </div>

          <SaveActions
            saving={saving}
            onCancel={onCancel}
            onSave={onSave}
            blocked={draft.icode.trim() ? undefined : 'เลือกยาก่อนบันทึก'}
          />
        </div>
      </td>
    </tr>
  );
}

// ─── Main ──────────────────────────────────────────────────────────────────

export function StageMedTab({ an }: { an: string }) {
  const { config, userInfo } = useBmsSession();
  const { data, error, isLoading, mutate } = useSWR<StageMedRow[]>(
    config ? ['stage-meds', config.apiUrl, an] : null,
    () => getPatientStageMedications(config!, an),
  );

  const [editingId, setEditingId] = useState<number | 'new' | null>(null);
  const [draft, setDraft] = useState<EditState>(EMPTY_DRAFT);
  const [initialDrugLabel, setInitialDrugLabel] = useState('');
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  if (!config || isLoading || error) {
    return <TabStatus hasSession={!!config} error={error as Error | undefined} />;
  }

  const hcode = userInfo?.hospcode ?? '';
  const rows = data ?? [];
  const isEmpty = rows.length === 0 && editingId !== 'new';

  function startAdd() {
    const now = todayLocal();
    setEditingId('new');
    setDraft({
      ...EMPTY_DRAFT,
      medication_date: now.date,
      medication_time: now.time,
    });
    setInitialDrugLabel('');
  }
  function startEdit(row: StageMedRow) {
    setEditingId(row.labour_stage_medication_id);
    setDraft({
      labour_stage_medication_id: row.labour_stage_medication_id,
      icode: row.icode ?? '',
      med_number: row.med_number?.toString() ?? '',
      qty: row.qty?.toString() ?? '',
      medication_date: row.medication_date ?? '',
      medication_time: (row.medication_time ?? '').slice(0, 5),
      medication_note: row.medication_note ?? '',
    });
    setInitialDrugLabel(row.medication_name ?? '');
  }
  function cancel() {
    setEditingId(null);
    setDraft(EMPTY_DRAFT);
  }
  async function save() {
    if (!config || !userInfo) return;
    // labour_stage_medication.icode is NOT NULL in HOSxP.
    if (!draft.icode || draft.icode.trim() === '') {
      setSaveError('กรุณาเลือกยาก่อนบันทึก');
      return;
    }
    setSaving(true);
    setSaveError(null);
    try {
      const payload: Partial<StageMedRow> = {
        icode: draft.icode,
        med_number: toNumberOrNull(draft.med_number),
        qty: toNumberOrNull(draft.qty),
        medication_date: draft.medication_date || null,
        medication_time: draft.medication_time || null,
        medication_note: draft.medication_note || null,
      };
      if (typeof draft.labour_stage_medication_id === 'number') {
        payload.labour_stage_medication_id = draft.labour_stage_medication_id;
      }
      try {
        await upsertStageMedication(config, userInfo, an, payload, hcode);
      } catch (e) {
        setSaveError(hosxpWriteErrorText('บันทึกรายการยา', e));
        return;
      }
      await mutate();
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
      await deleteStageMedication(config, userInfo, id, hcode);
      await mutate();
    } catch (e) {
      setSaveError(hosxpWriteErrorText('ลบรายการยา', e));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-4 p-4">
      {/* Title + add button */}
      <TabTitle
        title="บันทึกการให้ยาในห้องคลอด"
        note={rows.length > 0 ? `${rows.length} รายการ` : undefined}
      >
        <AddButton onClick={startAdd} disabled={editingId !== null}>
          เพิ่มรายการยา
        </AddButton>
      </TabTitle>

      <FormError>{saveError}</FormError>

      {isEmpty ? (
        <NoRecords>
          กดปุ่ม <strong>เพิ่มรายการยา</strong> ด้านบนเพื่อบันทึกยาที่ให้ในห้องคลอด
        </NoRecords>
      ) : (
        <RecordTable
          columns={[
            { label: 'วันที่และเวลา' },
            { label: 'ยา' },
            { label: 'ผู้บันทึก' },
            { label: 'จำนวน', end: true },
            { label: 'หมายเหตุ' },
            { label: 'การจัดการ', end: true },
          ]}
        >
          {editingId === 'new' && (
            <EditRow
              config={config}
              draft={draft}
              setDraft={setDraft}
              initialDrugLabel={initialDrugLabel}
              saving={saving}
              onCancel={cancel}
              onSave={save}
            />
          )}
          {rows.map((row) =>
            editingId === row.labour_stage_medication_id ? (
              <EditRow
                key={`edit-${row.labour_stage_medication_id}`}
                config={config}
                draft={draft}
                setDraft={setDraft}
                initialDrugLabel={initialDrugLabel}
                saving={saving}
                onCancel={cancel}
                onSave={save}
              />
            ) : (
              <tr key={row.labour_stage_medication_id}>
                <td>
                  <div className="flex flex-col gap-0.5">
                    <span className="font-semibold tabular-nums text-ink">
                      {formatHosxpDateTime(row.medication_date) ?? '—'}
                    </span>
                    <span className="text-caption tabular-nums text-ink-muted">
                      {row.medication_time ? `${row.medication_time.slice(0, 5)} น.` : '—'}
                    </span>
                  </div>
                </td>
                <td>
                  <div className="flex flex-col gap-0.5">
                    {row.medication_name ? (
                      <>
                        <span className="font-semibold text-ink">{row.medication_name}</span>
                        <span className="tabular-nums text-label text-ink-muted">{row.icode}</span>
                      </>
                    ) : (
                      <span className="tabular-nums font-semibold text-ink">{row.icode}</span>
                    )}
                  </div>
                </td>
                <td className="text-ink">{row.staff_name ?? row.staff ?? '—'}</td>
                <td className="text-right font-semibold tabular-nums text-ink">{row.qty ?? '—'}</td>
                <td className="text-ink">{row.medication_note ?? '—'}</td>
                <td>
                  <RowActions
                    onEdit={() => startEdit(row)}
                    onDelete={() => remove(row.labour_stage_medication_id)}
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
