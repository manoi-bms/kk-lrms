// MedicationsTab — labour_medication CRUD with table + inline-edit row.
// Visual matches the v2 dialog design language; data + UX upgrades:
//   * Drug name autocomplete via PATIENT_LABOUR_MED_BY_AN ⨝ s_drugitems
//     (medication_name) plus inline DRUG_LOOKUP search.
//   * DrugUsagePicker — autocomplete over the `drugusage` master table
//     (mirrors HOSxPMedicationOrderFrameUnit R84-R86). Falls back to chip
//     presets + free-text typing.
//   * EditRow + the picker components live at module scope so React keeps
//     a stable component identity across parent re-renders — fixes the
//     prior remount bug where picking a drug blanked the search input.
'use client';

import { useState } from 'react';
import useSWR from 'swr';
import { useBmsSession } from '@/hooks/useBmsSession';
import {
  deleteLabourMedication,
  getPatientLabourMedications,
  searchDrugUsage,
  searchDrugs,
  upsertLabourMedication,
} from '@/services/maternity-ward';
import type { LabourMedRow } from '@/types/maternity-ward';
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

// ─── Types & helpers ──────────────────────────────────────────────────────

type EditState = {
  labour_medication_id?: number;
  icode: string;
  qty: string;
  drugusage: string;
  medication_note_text: string;
};

const EMPTY_DRAFT: EditState = {
  icode: '',
  qty: '',
  drugusage: '',
  medication_note_text: '',
};

function toNumberOrNull(v: string): number | null {
  if (v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

// (Removed DRUGUSAGE_PRESETS: previous hardcoded chip values were Thai
// description strings like '1x3 oral' / 'PRN' — but `labour_medication.drugusage`
// is a varchar(7) FK to drugusage.drugusage (the CODE, e.g. '1703' or 'P11').
// Committing a description corrupted real rows: a saved value of '13pt(1 เม'
// in the field on this BMS proves the bug. The drugusage lookup picker is now
// the only source of truth — it commits the code while displaying the
// shortlist for human readability.)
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
  initialDrugUsage: string;
  saving: boolean;
  onCancel: () => void;
  onSave: () => void;
}

function EditRow({
  config,
  draft,
  setDraft,
  initialDrugLabel,
  initialDrugUsage,
  saving,
  onCancel,
  onSave,
}: EditRowProps) {
  return (
    <tr>
      <td colSpan={5}>
        <div className="space-y-4 rounded-2xl bg-brand-soft p-4">
          {/* DRUG SECTION */}
          <div className="rounded-xl bg-surface-card p-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-[2fr_1fr]">
              <div className="flex flex-col gap-1">
                <FieldLabel>ค้นหายา</FieldLabel>
                <LookupPicker
                  ariaLabel="drug_search"
                  placeholder="พิมพ์ชื่อยา เช่น Pethi…"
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

          {/* QTY + USAGE + NOTE */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-[0.6fr_2fr_1.4fr]">
            {/* qty with draggable chip presets — tap to set, drag to micro-adjust */}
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

            {/* drugusage — search by description, store the code.
                The picker shows shortlist (description) as the visible primary
                + drugusage code as the small secondary. Picking commits the
                CODE to draft.drugusage; the displayed text in the search box
                shows the description for the nurse's confirmation. */}
            <div className="flex flex-col gap-1.5">
              <FieldLabel>วิธีใช้</FieldLabel>
              <LookupPicker
                ariaLabel="drugusage_search"
                placeholder="พิมพ์คำอธิบายหรือรหัสวิธีใช้…"
                initialQuery={initialDrugUsage}
                fetch={async (q) => {
                  const rows = await searchDrugUsage(config, q);
                  return rows.map((r) => ({
                    primary: r.shortlist,
                    secondary: r.drugusage,
                    payload: r.drugusage,
                  }));
                }}
                onPick={(it) => setDraft((d) => ({ ...d, drugusage: it.payload }))}
              />
              <FormInput
                ariaLabel="drugusage"
                value={draft.drugusage}
                onChange={(v) => setDraft((d) => ({ ...d, drugusage: v }))}
                placeholder="รหัสวิธีใช้ เช่น 1703"
              />
              <div className="text-caption text-ink-muted">ระบบบันทึกรหัส ไม่ใช่คำอธิบาย</div>
            </div>

            {/* note */}
            <div className="flex flex-col gap-1.5">
              <FieldLabel>หมายเหตุ</FieldLabel>
              <div className="h-7" aria-hidden />
              <div className="h-10" aria-hidden />
              <FormInput
                ariaLabel="medication_note_text"
                value={draft.medication_note_text}
                onChange={(v) => setDraft((d) => ({ ...d, medication_note_text: v }))}
                placeholder="เช่น ก่อนอาหาร"
              />
            </div>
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

export function MedicationsTab({ an }: { an: string }) {
  const { config, userInfo } = useBmsSession();
  const { data, error, isLoading, mutate } = useSWR<LabourMedRow[]>(
    config ? ['labour-meds', config.apiUrl, an] : null,
    () => getPatientLabourMedications(config!, an),
  );

  const [editingId, setEditingId] = useState<number | 'new' | null>(null);
  const [draft, setDraft] = useState<EditState>(EMPTY_DRAFT);
  const [initialDrugLabel, setInitialDrugLabel] = useState('');
  const [initialDrugUsage, setInitialDrugUsage] = useState('');
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  if (!config || isLoading || error) {
    return <TabStatus hasSession={!!config} error={error as Error | undefined} />;
  }

  const hcode = userInfo?.hospcode ?? '';
  const rows = data ?? [];
  const isEmpty = rows.length === 0 && editingId !== 'new';

  function startAdd() {
    setEditingId('new');
    setDraft(EMPTY_DRAFT);
    setInitialDrugLabel('');
    setInitialDrugUsage('');
  }
  function startEdit(row: LabourMedRow) {
    setEditingId(row.labour_medication_id);
    setDraft({
      labour_medication_id: row.labour_medication_id,
      icode: row.icode ?? '',
      qty: row.qty?.toString() ?? '',
      drugusage: row.drugusage ?? '',
      medication_note_text: row.medication_note_text ?? '',
    });
    setInitialDrugLabel(row.medication_name ?? '');
    // Seed the picker with the description (drugusage_text) for human
    // readability; the underlying field stores the code (drugusage). When the
    // legacy data has a corrupted code (description string accidentally
    // written into the column), drugusage_text will be null — fall back to
    // the raw code so the user at least sees what's stored and can fix it.
    setInitialDrugUsage(row.drugusage_text ?? row.drugusage ?? '');
  }
  function cancel() {
    setEditingId(null);
    setDraft(EMPTY_DRAFT);
  }
  async function save() {
    if (!config || !userInfo) return;
    // labour_medication.icode is NOT NULL in HOSxP. An empty drug picker
    // would slip through as '' on the insert and create an unresolvable row.
    if (!draft.icode || draft.icode.trim() === '') {
      setSaveError('กรุณาเลือกยาก่อนบันทึก');
      return;
    }
    setSaving(true);
    setSaveError(null);
    try {
      const payload: Partial<LabourMedRow> = {
        icode: draft.icode,
        qty: toNumberOrNull(draft.qty),
        drugusage: draft.drugusage || null,
        medication_note_text: draft.medication_note_text || null,
      };
      if (typeof draft.labour_medication_id === 'number') {
        payload.labour_medication_id = draft.labour_medication_id;
      }
      try {
        await upsertLabourMedication(config, userInfo, an, payload, hcode);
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
      await deleteLabourMedication(config, userInfo, id, hcode);
      await mutate();
    } catch (e) {
      setSaveError(hosxpWriteErrorText('ลบรายการยา', e));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-4 p-4">
      <TabTitle title="บันทึกการให้ยา" note={rows.length > 0 ? `${rows.length} รายการ` : undefined}>
        <AddButton onClick={startAdd} disabled={editingId !== null}>
          เพิ่มรายการยา
        </AddButton>
      </TabTitle>

      <FormError>{saveError}</FormError>

      {isEmpty ? (
        <NoRecords>
          กดปุ่ม <strong>เพิ่มรายการยา</strong> ด้านบนเพื่อบันทึกยาใหม่
        </NoRecords>
      ) : (
        <RecordTable
          columns={[
            { label: 'ยา' },
            { label: 'จำนวน', end: true },
            { label: 'วิธีใช้' },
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
              initialDrugUsage={initialDrugUsage}
              saving={saving}
              onCancel={cancel}
              onSave={save}
            />
          )}
          {rows.map((row) =>
            editingId === row.labour_medication_id ? (
              <EditRow
                key={`edit-${row.labour_medication_id}`}
                config={config}
                draft={draft}
                setDraft={setDraft}
                initialDrugLabel={initialDrugLabel}
                initialDrugUsage={initialDrugUsage}
                saving={saving}
                onCancel={cancel}
                onSave={save}
              />
            ) : (
              <tr key={row.labour_medication_id}>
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
                <td className="text-right font-semibold tabular-nums text-ink">{row.qty ?? '—'}</td>
                <td className="text-ink">
                  {row.drugusage_text ? (
                    <div className="flex flex-col gap-0.5">
                      <span>{row.drugusage_text}</span>
                      <span className="tabular-nums text-caption text-ink-muted">
                        {row.drugusage}
                      </span>
                    </div>
                  ) : row.drugusage ? (
                    <span className="tabular-nums">{row.drugusage}</span>
                  ) : (
                    '—'
                  )}
                </td>
                <td className="text-ink">{row.medication_note_text ?? '—'}</td>
                <td>
                  <RowActions
                    onEdit={() => startEdit(row)}
                    onDelete={() => remove(row.labour_medication_id)}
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
