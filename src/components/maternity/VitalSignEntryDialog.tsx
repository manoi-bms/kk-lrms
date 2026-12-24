// VitalSignEntryDialog — modal port of HOSxPIPDPatientAdmitNurseNoteEntryForm.
// Batch 2.1 (this pass): switches the backend from ipt_pregnancy_vital_sign to
// ipd_nurse_note and lands the header + core vitals + biometric +
// physical-exam + obstetric + note sections. Batches 2.2 and 2.3 add extended
// vitals / scores / fluid I/O / stool-urine / text blocks on top of this
// same shell.
'use client';

import { useMemo, useState } from 'react';
import type { NurseNoteRow } from '@/types/maternity-ward';
import { cn } from '@/lib/utils';
import type { ChipTone } from './shared/DraggableChips';
import { FieldLabel, FoldedSection, FormSection } from './shared/DrawerForm';
import { EntryDialog, EntryField } from './shared/EntryDialog';

type Mode = 'add' | 'edit';

export interface VitalSignEntryDialogProps {
  open: boolean;
  mode: Mode;
  initialRow: NurseNoteRow | null;
  saving: boolean;
  /** Why the last save or delete failed. What was typed stays in the form. */
  writeError: string | null;
  onSave: (payload: Partial<NurseNoteRow>) => void;
  onDelete: (id: number) => void;
  onCancel: () => void;
}

// Full nurse-note field catalog covering Batches 2.1 → 2.3.
type AnyField =
  | 'note_date'
  | 'note_time'
  | 'ipd_nurse_shift_id'
  // Core + extended vitals
  | 'temperature'
  | 'pulse'
  | 'heart_rate'
  | 'bp_systolic'
  | 'bp_diastolic'
  | 'ibps'
  | 'ibpd'
  | 'imap'
  | 'respiratory_rate'
  | 'spo2_ra'
  | 'spo2_o2'
  | 'etco2'
  | 'cvp'
  | 'icp'
  | 'pvc'
  | 'pain_score'
  | 'sedation_score'
  | 'news2_score'
  | 'sos_score'
  | 'has_hypercapnic_rf'
  | 'has_oxygen_ventilator'
  // Biometric
  | 'weight'
  | 'height'
  | 'bmi'
  | 'bsa'
  | 'waist'
  | 'weight_loss'
  // Physical exam
  | 'lung_text'
  | 'heart_text'
  | 'abdomen_text'
  | 'fetal_heart_text'
  // Obstetric
  | 'cervical_open_size'
  | 'eff'
  | 'station'
  // Fluid intake
  | 'fluid_intake_oral'
  | 'fluid_intake_parenteral'
  | 'fluid_intake_1'
  | 'fluid_intake_1_int'
  | 'fluid_intake_2'
  | 'fluid_intake_2_int'
  | 'fluid_intake_3'
  | 'fluid_intake_3_int'
  | 'fluid_intake_4'
  | 'fluid_intake_4_int'
  | 'fluid_intake_medication1'
  | 'fluid_intake_medication1_int'
  | 'fluid_intake_medication2'
  | 'fluid_intake_medication2_int'
  | 'fluid_intake_medication3'
  | 'fluid_intake_medication3_int'
  // Fluid output
  | 'fluid_output_urine'
  | 'fluid_output_emesis'
  | 'fluid_output_drainage'
  | 'fluid_output_drainage_2'
  | 'fluid_output_drainage_3'
  | 'fluid_output_drainage_4'
  | 'fluid_output_aspiration'
  | 'fluid_blood_loss'
  // Stool / urine
  | 'urine_qty'
  | 'urine_qty_unit'
  | 'stools_qty'
  | 'stools_qty_unit'
  // Text blocks
  | 'ipd_nurse_note_diet_text'
  | 'medication_text'
  | 'bottom_note_text'
  | 'note';

type DraftState = Record<AnyField, string>;

const STATION_OPTIONS = ['', '5/5', '4/5', '3/5', '2/5', '1/5', '0/5'];
const YN_OPTIONS = [
  { value: '', label: '—' },
  { value: 'Y', label: 'ใช่' },
  { value: 'N', label: 'ไม่ใช่' },
];
const URINE_UNIT_OPTIONS = ['', 'ml', 'cc', 'ครั้ง'];
const STOOL_UNIT_OPTIONS = ['', 'ครั้ง', 'g'];

function blankDraft(): DraftState {
  return {
    note_date: '',
    note_time: '',
    ipd_nurse_shift_id: '',
    temperature: '',
    pulse: '',
    heart_rate: '',
    bp_systolic: '',
    bp_diastolic: '',
    ibps: '',
    ibpd: '',
    imap: '',
    respiratory_rate: '',
    spo2_ra: '',
    spo2_o2: '',
    etco2: '',
    cvp: '',
    icp: '',
    pvc: '',
    pain_score: '',
    sedation_score: '',
    news2_score: '',
    sos_score: '',
    has_hypercapnic_rf: '',
    has_oxygen_ventilator: '',
    weight: '',
    height: '',
    bmi: '',
    bsa: '',
    waist: '',
    weight_loss: '',
    lung_text: '',
    heart_text: '',
    abdomen_text: '',
    fetal_heart_text: '',
    cervical_open_size: '',
    eff: '',
    station: '',
    fluid_intake_oral: '',
    fluid_intake_parenteral: '',
    fluid_intake_1: '',
    fluid_intake_1_int: '',
    fluid_intake_2: '',
    fluid_intake_2_int: '',
    fluid_intake_3: '',
    fluid_intake_3_int: '',
    fluid_intake_4: '',
    fluid_intake_4_int: '',
    fluid_intake_medication1: '',
    fluid_intake_medication1_int: '',
    fluid_intake_medication2: '',
    fluid_intake_medication2_int: '',
    fluid_intake_medication3: '',
    fluid_intake_medication3_int: '',
    fluid_output_urine: '',
    fluid_output_emesis: '',
    fluid_output_drainage: '',
    fluid_output_drainage_2: '',
    fluid_output_drainage_3: '',
    fluid_output_drainage_4: '',
    fluid_output_aspiration: '',
    fluid_blood_loss: '',
    urine_qty: '',
    urine_qty_unit: '',
    stools_qty: '',
    stools_qty_unit: '',
    ipd_nurse_note_diet_text: '',
    medication_text: '',
    bottom_note_text: '',
    note: '',
  };
}

function todayLocal(): { date: string; time: string } {
  const d = new Date();
  const p = (n: number) => n.toString().padStart(2, '0');
  return {
    date: `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`,
    time: `${p(d.getHours())}:${p(d.getMinutes())}`,
  };
}

function asStr(v: unknown): string {
  if (v === null || v === undefined) return '';
  if (typeof v === 'number') return Number.isFinite(v) ? String(v) : '';
  return String(v);
}

// Derive the standard 3-shift `ipd_nurse_shift_id` from a HH:MM time string.
// Matches the Delphi PulseTempChartEntryFrame query
//   SELECT ipd_nurse_shift_id FROM ipd_nurse_shift
//   WHERE time_min <= :note_time ORDER BY time_min DESC LIMIT 1
// against the canonical shift table rows confirmed live:
//   1 = เช้า   08:00–15:59:59
//   2 = บ่าย  16:00–23:59:59
//   3 = ดึก   00:00–07:59:59
const SHIFT_OPTIONS = [
  { id: 1, label: 'เช้า', range: '08–16 น.' },
  { id: 2, label: 'บ่าย', range: '16–24 น.' },
  { id: 3, label: 'ดึก', range: '00–08 น.' },
] as const;

function deriveShiftId(noteTime: string): number | null {
  const m = /^(\d{2}):(\d{2})/.exec(noteTime);
  if (!m) return null;
  const minutes = Number(m[1]) * 60 + Number(m[2]);
  if (minutes >= 480 && minutes <= 959) return 1; // 08:00–15:59
  if (minutes >= 960 && minutes <= 1439) return 2; // 16:00–23:59
  if (minutes >= 0 && minutes <= 479) return 3; // 00:00–07:59
  return null;
}

function rowToDraft(row: NurseNoteRow | null): DraftState {
  const d = blankDraft();
  if (!row) {
    const now = todayLocal();
    d.note_date = now.date;
    d.note_time = now.time;
    const sid = deriveShiftId(now.time);
    if (sid !== null) d.ipd_nurse_shift_id = String(sid);
    return d;
  }
  // Generic copy — iterate the draft keys and pull from the row when present.
  for (const k of Object.keys(d) as AnyField[]) {
    const v = (row as Record<string, unknown>)[k];
    if (v === null || v === undefined) continue;
    if (k === 'note_time' && typeof v === 'string') {
      d[k] = v.slice(0, 5);
    } else {
      d[k] = asStr(v);
    }
  }
  if (!d.note_date) d.note_date = asStr(row.note_date);
  return d;
}

function toIntOrNull(v: string): number | null {
  if (v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? Math.trunc(n) : null;
}
function toFloatOrNull(v: string): number | null {
  if (v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}
function toStrOrNull(v: string): string | null {
  return v === '' ? null : v;
}

// Per-field coercion map — determines how each draft string becomes its
// payload value. Defaults to text when not listed (e.g. *_text, *_qty_unit).
const FLOAT_FIELDS: AnyField[] = [
  'temperature',
  'weight',
  'height',
  'bmi',
  'bsa',
  'waist',
  'weight_loss',
  'cervical_open_size',
  'eff',
  'imap',
  'cvp',
  // Fluid counts can be decimal (e.g. intake oral 250.5 ml).
  'fluid_intake_oral',
  'fluid_intake_parenteral',
  'fluid_intake_1_int',
  'fluid_intake_2_int',
  'fluid_intake_3_int',
  'fluid_intake_4_int',
  'fluid_intake_medication1_int',
  'fluid_intake_medication2_int',
  'fluid_intake_medication3_int',
  'fluid_output_urine',
  'fluid_output_emesis',
  'fluid_output_drainage',
  'fluid_output_drainage_2',
  'fluid_output_drainage_3',
  'fluid_output_drainage_4',
  'fluid_output_aspiration',
  'fluid_blood_loss',
  'urine_qty',
  'stools_qty',
];
const INT_FIELDS: AnyField[] = [
  'ipd_nurse_shift_id',
  'pulse',
  'heart_rate',
  'bp_systolic',
  'bp_diastolic',
  'ibps',
  'ibpd',
  'respiratory_rate',
  'spo2_ra',
  'spo2_o2',
  'etco2',
  'icp',
  'pvc',
  'pain_score',
  'sedation_score',
  'news2_score',
  'sos_score',
];

function buildPayload(draft: DraftState): Partial<NurseNoteRow> {
  const payload: Record<string, unknown> = {};
  for (const k of Object.keys(draft) as AnyField[]) {
    const v = draft[k];
    if (k === 'note_date') {
      payload.note_date = toStrOrNull(v);
    } else if (k === 'note_time') {
      payload.note_time = v ? `${v}:00` : null;
    } else if (FLOAT_FIELDS.includes(k)) {
      payload[k] = toFloatOrNull(v);
    } else if (INT_FIELDS.includes(k)) {
      payload[k] = toIntOrNull(v);
    } else {
      payload[k] = toStrOrNull(v);
    }
  }
  return payload as Partial<NurseNoteRow>;
}

// Abnormal-range rules mirror HOSxPIPDPulseTempChart's clinical thresholds.
function abnormal(draft: DraftState): Partial<Record<AnyField, boolean>> {
  const temp = toFloatOrNull(draft.temperature);
  const pulse = toIntOrNull(draft.pulse);
  const hr = toIntOrNull(draft.heart_rate);
  const bps = toIntOrNull(draft.bp_systolic);
  const bpd = toIntOrNull(draft.bp_diastolic);
  const rr = toIntOrNull(draft.respiratory_rate);
  const spo2ra = toIntOrNull(draft.spo2_ra);
  const spo2o2 = toIntOrNull(draft.spo2_o2);
  return {
    temperature: temp !== null && temp >= 38,
    pulse: pulse !== null && pulse > 0 && (pulse < 60 || pulse > 100),
    heart_rate: hr !== null && hr > 0 && (hr < 60 || hr > 100),
    bp_systolic: bps !== null && bps >= 140,
    bp_diastolic: bpd !== null && bpd >= 90,
    respiratory_rate: rr !== null && rr > 0 && (rr < 12 || rr > 24),
    spo2_ra: spo2ra !== null && spo2ra > 0 && spo2ra < 95,
    spo2_o2: spo2o2 !== null && spo2o2 > 0 && spo2o2 < 95,
  };
}

// At least one clinical field must be set — note_date / note_time /
// ipd_nurse_shift_id are auto-populated header metadata and don't count
// as "the nurse entered something clinical". Everything else does.
function hasClinicalValue(p: Partial<NurseNoteRow>): boolean {
  const ignore = new Set<keyof NurseNoteRow>(['note_date', 'note_time', 'ipd_nurse_shift_id']);
  return Object.entries(p).some(([k, v]) => {
    if (ignore.has(k as keyof NurseNoteRow)) return false;
    return v !== undefined && v !== null && v !== '';
  });
}

// Values nurses pick most often. `tone` marks the clinical zone of each.
const PAIN_CHIPS = [
  { value: '0', label: '0', tone: 'severity-0' as ChipTone },
  { value: '2', label: '2', tone: 'severity-2' as ChipTone },
  { value: '4', label: '4', tone: 'severity-4' as ChipTone },
  { value: '6', label: '6', tone: 'severity-6' as ChipTone },
  { value: '8', label: '8', tone: 'severity-8' as ChipTone },
  { value: '10', label: '10', tone: 'severity-10' as ChipTone },
];
const TEMP_CHIPS = [
  { value: '36.5', label: '36.5', tone: 'ok' as ChipTone }, // normal
  { value: '37.0', label: '37.0', tone: 'ok' as ChipTone },
  { value: '37.5', label: '37.5', tone: 'ok' as ChipTone }, // upper normal
  { value: '38.0', label: '38.0', tone: 'warn' as ChipTone }, // mild fever
  { value: '38.5', label: '38.5', tone: 'crit' as ChipTone }, // fever
];
const PULSE_CHIPS = [
  { value: '60', label: '60', tone: 'ok' as ChipTone },
  { value: '70', label: '70', tone: 'ok' as ChipTone },
  { value: '80', label: '80', tone: 'ok' as ChipTone },
  { value: '90', label: '90', tone: 'ok' as ChipTone },
  { value: '100', label: '100', tone: 'ok' as ChipTone },
];
const HR_CHIPS = [
  { value: '60', label: '60', tone: 'ok' as ChipTone },
  { value: '70', label: '70', tone: 'ok' as ChipTone },
  { value: '80', label: '80', tone: 'ok' as ChipTone },
  { value: '90', label: '90', tone: 'ok' as ChipTone },
  { value: '100', label: '100', tone: 'ok' as ChipTone },
  { value: '110', label: '110', tone: 'warn' as ChipTone }, // tachycardia border
  { value: '120', label: '120', tone: 'crit' as ChipTone },
];
const BP_SYS_CHIPS = [
  { value: '100', label: '100', tone: 'ok' as ChipTone },
  { value: '110', label: '110', tone: 'ok' as ChipTone },
  { value: '120', label: '120', tone: 'ok' as ChipTone },
  { value: '130', label: '130', tone: 'warn' as ChipTone }, // pre-hypertension
  { value: '140', label: '140', tone: 'crit' as ChipTone }, // hypertension
];
const BP_DIA_CHIPS = [
  { value: '60', label: '60', tone: 'ok' as ChipTone },
  { value: '70', label: '70', tone: 'ok' as ChipTone },
  { value: '80', label: '80', tone: 'ok' as ChipTone },
  { value: '90', label: '90', tone: 'crit' as ChipTone }, // hypertension
];
const RR_CHIPS = [
  { value: '14', label: '14', tone: 'ok' as ChipTone },
  { value: '16', label: '16', tone: 'ok' as ChipTone },
  { value: '18', label: '18', tone: 'ok' as ChipTone },
  { value: '20', label: '20', tone: 'ok' as ChipTone },
  { value: '22', label: '22', tone: 'ok' as ChipTone },
];
const SPO2_CHIPS = [
  { value: '95', label: '95', tone: 'warn' as ChipTone }, // borderline
  { value: '96', label: '96', tone: 'ok' as ChipTone },
  { value: '97', label: '97', tone: 'ok' as ChipTone },
  { value: '98', label: '98', tone: 'ok' as ChipTone },
  { value: '99', label: '99', tone: 'ok' as ChipTone },
  { value: '100', label: '100', tone: 'ok' as ChipTone },
];

export function VitalSignEntryDialog({
  open,
  mode,
  initialRow,
  saving,
  writeError,
  onSave,
  onDelete,
  onCancel,
}: VitalSignEntryDialogProps) {
  const [draft, setDraft] = useState<DraftState>(() => rowToDraft(initialRow));
  const [error, setError] = useState<string | null>(null);
  const abn = useMemo(() => abnormal(draft), [draft]);

  function set(field: AnyField, value: string) {
    setDraft((d) => {
      const next: DraftState = { ...d, [field]: value };
      // Auto-derive shift from note_time on every note_time change — mirrors
      // the Delphi PulseTempChartEntryFrame logic that re-queries
      // ipd_nurse_shift whenever the time picker fires onChange. Manual
      // override is still possible by tapping a different shift chip after
      // setting note_time.
      if (field === 'note_time') {
        const sid = deriveShiftId(value);
        if (sid !== null) next.ipd_nurse_shift_id = String(sid);
      }
      return next;
    });
    if (error) setError(null);
  }

  function handleSave() {
    const payload = buildPayload(draft);
    if (!hasClinicalValue(payload)) {
      setError('กรุณากรอกข้อมูลอย่างน้อย 1 ช่องก่อนบันทึก');
      return;
    }
    if (mode === 'edit' && initialRow?.nurse_note_id) {
      (payload as Partial<NurseNoteRow>).nurse_note_id = initialRow.nurse_note_id;
    }
    onSave(payload);
  }

  function handleDelete() {
    if (mode !== 'edit' || !initialRow?.nurse_note_id) return;
    if (!window.confirm('ยืนยันการลบรายการนี้หรือไม่?')) return;
    onDelete(initialRow.nurse_note_id);
  }

  return (
    <EntryDialog
      open={open}
      title={mode === 'add' ? 'เพิ่มสัญญาณชีพ' : 'แก้ไขสัญญาณชีพ'}
      saving={saving}
      error={error ?? writeError}
      onSubmit={handleSave}
      onCancel={onCancel}
      onDelete={mode === 'edit' ? handleDelete : undefined}
    >
      <FormSection title="วันที่และเวลา" cols="grid-cols-1 sm:grid-cols-2 lg:grid-cols-[1fr_1fr_2fr]">
        <EntryField
          name="note_date"
          label="วันที่"
          type="date"
          value={draft.note_date}
          onChange={(v) => set('note_date', v)}
        />
        <EntryField
          name="note_time"
          label="เวลา"
          type="time"
          value={draft.note_time}
          onChange={(v) => set('note_time', v)}
        />
        {/* Follows the time as it is typed; tapping another shift overrides it. */}
        <div className="flex flex-col gap-1">
          <FieldLabel>เวร</FieldLabel>
          <input
            aria-label="ipd_nurse_shift_id"
            type="hidden"
            value={draft.ipd_nurse_shift_id}
            readOnly
          />
          <div className="flex gap-2" role="group" aria-label="เลือกเวร">
            {SHIFT_OPTIONS.map((s) => {
              const selected = draft.ipd_nurse_shift_id === String(s.id);
              return (
                <button
                  key={s.id}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => set('ipd_nurse_shift_id', String(s.id))}
                  className={cn(
                    'flex h-11 flex-1 items-center justify-center gap-2 rounded-lg border px-3 text-body font-semibold outline-none transition-colors focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2',
                    selected
                      ? 'border-brand bg-brand text-white'
                      : 'border-border bg-surface-card text-ink hover:border-brand/40 hover:text-brand',
                  )}
                >
                  {s.label}
                  <span
                    className={cn(
                      'text-caption font-normal tabular-nums',
                      !selected && 'text-ink-muted',
                    )}
                  >
                    {s.range}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </FormSection>

      <FormSection title="สัญญาณชีพหลัก" cols="grid-cols-2 sm:grid-cols-3 lg:grid-cols-4">
        <EntryField
          name="temperature"
          label="อุณหภูมิ"
          hint="°C ปกติต่ำกว่า 38"
          type="float"
          value={draft.temperature}
          onChange={(v) => set('temperature', v)}
          abnormal={abn.temperature}
          chips={TEMP_CHIPS}
          chipRange={{ min: 34, max: 42 }}
        />
        <EntryField
          name="pulse"
          label="ชีพจร"
          hint="ปกติ 60–100"
          value={draft.pulse}
          onChange={(v) => set('pulse', v)}
          abnormal={abn.pulse}
          chips={PULSE_CHIPS}
          chipRange={{ min: 30, max: 200 }}
        />
        <EntryField
          name="heart_rate"
          label="อัตราการเต้นหัวใจ"
          hint="ปกติ 60–100"
          value={draft.heart_rate}
          onChange={(v) => set('heart_rate', v)}
          abnormal={abn.heart_rate}
          chips={HR_CHIPS}
          chipRange={{ min: 30, max: 220 }}
        />
        <EntryField
          name="bp_systolic"
          label="ความดันตัวบน"
          hint="ปกติต่ำกว่า 140"
          value={draft.bp_systolic}
          onChange={(v) => set('bp_systolic', v)}
          abnormal={abn.bp_systolic}
          chips={BP_SYS_CHIPS}
          chipRange={{ min: 60, max: 220 }}
        />
        <EntryField
          name="bp_diastolic"
          label="ความดันตัวล่าง"
          hint="ปกติต่ำกว่า 90"
          value={draft.bp_diastolic}
          onChange={(v) => set('bp_diastolic', v)}
          abnormal={abn.bp_diastolic}
          chips={BP_DIA_CHIPS}
          chipRange={{ min: 30, max: 130 }}
        />
        <EntryField
          name="respiratory_rate"
          label="หายใจ"
          hint="ปกติ 12–24 ครั้ง/นาที"
          value={draft.respiratory_rate}
          onChange={(v) => set('respiratory_rate', v)}
          abnormal={abn.respiratory_rate}
          chips={RR_CHIPS}
          chipRange={{ min: 4, max: 60 }}
        />
        <EntryField
          name="spo2_ra"
          label="SpO₂ ไม่ใช้ออกซิเจน"
          hint="%"
          value={draft.spo2_ra}
          onChange={(v) => set('spo2_ra', v)}
          abnormal={abn.spo2_ra}
          chips={SPO2_CHIPS}
          chipRange={{ min: 50, max: 100 }}
        />
        <EntryField
          name="spo2_o2"
          label="SpO₂ ขณะให้ออกซิเจน"
          hint="%"
          value={draft.spo2_o2}
          onChange={(v) => set('spo2_o2', v)}
          abnormal={abn.spo2_o2}
          chips={SPO2_CHIPS}
          chipRange={{ min: 50, max: 100 }}
        />
        <EntryField
          name="pain_score"
          label="ความปวด"
          hint="0–10"
          value={draft.pain_score}
          onChange={(v) => set('pain_score', v)}
          chips={PAIN_CHIPS}
          chipRange={{ min: 0, max: 10 }}
        />
      </FormSection>

      <FoldedSection
        title="ร่างกาย"

        cols="grid-cols-2 sm:grid-cols-3 lg:grid-cols-6"
        defaultOpen={
          !!draft.weight ||
          !!draft.weight_loss ||
          !!draft.height ||
          !!draft.bmi ||
          !!draft.bsa ||
          !!draft.waist
        }
        note="แรกรับ / สัปดาห์ละครั้ง"
      >
        <EntryField
          name="weight"
          label="น้ำหนัก"
          hint="กก."
          type="float"
          value={draft.weight}
          onChange={(v) => set('weight', v)}
        />
        <EntryField
          name="weight_loss"
          label="น้ำหนักลด"
          hint="กก."
          type="float"
          value={draft.weight_loss}
          onChange={(v) => set('weight_loss', v)}
        />
        <EntryField
          name="height"
          label="ส่วนสูง"
          hint="ซม."
          type="float"
          value={draft.height}
          onChange={(v) => set('height', v)}
        />
        <EntryField
          name="bmi"
          label="BMI"
          type="float"
          value={draft.bmi}
          onChange={(v) => set('bmi', v)}
        />
        <EntryField
          name="bsa"
          label="BSA"
          hint="ตร.ม."
          type="float"
          value={draft.bsa}
          onChange={(v) => set('bsa', v)}
        />
        <EntryField
          name="waist"
          label="รอบเอว"
          hint="ซม."
          type="float"
          value={draft.waist}
          onChange={(v) => set('waist', v)}
        />
      </FoldedSection>

      <FoldedSection
        title="การตรวจร่างกาย"

        cols="grid-cols-1 sm:grid-cols-2"
        defaultOpen={
          !!draft.lung_text ||
          !!draft.heart_text ||
          !!draft.abdomen_text ||
          !!draft.fetal_heart_text
        }
        note="ตามรอบประเมิน"
      >
        <EntryField
          name="lung_text"
          label="ปอด"
          type="text"
          value={draft.lung_text}
          onChange={(v) => set('lung_text', v)}
        />
        <EntryField
          name="heart_text"
          label="หัวใจ"
          type="text"
          value={draft.heart_text}
          onChange={(v) => set('heart_text', v)}
        />
        <EntryField
          name="abdomen_text"
          label="หน้าท้อง"
          type="text"
          value={draft.abdomen_text}
          onChange={(v) => set('abdomen_text', v)}
        />
        <EntryField
          name="fetal_heart_text"
          label="เสียงหัวใจทารก"
          type="text"
          value={draft.fetal_heart_text}
          onChange={(v) => set('fetal_heart_text', v)}
        />
      </FoldedSection>

      <FoldedSection
        title="PV"

        cols="grid-cols-2 sm:grid-cols-3"
        defaultOpen={!!draft.cervical_open_size || !!draft.eff || !!draft.station}
        note="ผู้ป่วยอยู่ในระยะคลอด"
      >
        <EntryField
          name="cervical_open_size"
          label="ปากมดลูก"
          hint="ซม. 0–10"
          type="float"
          value={draft.cervical_open_size}
          onChange={(v) => set('cervical_open_size', v)}
        />
        <EntryField
          name="eff"
          label="ความบาง (Eff)"
          hint="%"
          type="float"
          value={draft.eff}
          onChange={(v) => set('eff', v)}
        />
        <EntryField
          name="station"
          label="Station"
          value={draft.station}
          options={STATION_OPTIONS}
          onChange={(v) => set('station', v)}
        />
      </FoldedSection>

      <FoldedSection
        title="ความดันจากสายสวน (IBP, CVP, ICP)"

        cols="grid-cols-2 sm:grid-cols-3 lg:grid-cols-6"
        defaultOpen={
          !!draft.ibps || !!draft.ibpd || !!draft.imap || !!draft.cvp || !!draft.icp || !!draft.pvc
        }
        note="ผู้ป่วยวิกฤตหรือหลังผ่าตัด"
      >
        <EntryField
          name="ibps"
          label="IBP ตัวบน"
          value={draft.ibps}
          onChange={(v) => set('ibps', v)}
        />
        <EntryField
          name="ibpd"
          label="IBP ตัวล่าง"
          value={draft.ibpd}
          onChange={(v) => set('ibpd', v)}
        />
        <EntryField
          name="imap"
          label="IMAP"
          type="float"
          value={draft.imap}
          onChange={(v) => set('imap', v)}
        />
        <EntryField
          name="cvp"
          label="CVP"
          type="float"
          value={draft.cvp}
          onChange={(v) => set('cvp', v)}
        />
        <EntryField name="icp" label="ICP" value={draft.icp} onChange={(v) => set('icp', v)} />
        <EntryField name="pvc" label="PVC" value={draft.pvc} onChange={(v) => set('pvc', v)} />
      </FoldedSection>

      <FoldedSection
        title="การหายใจและคะแนนเตือน"

        cols="grid-cols-2 sm:grid-cols-3 lg:grid-cols-6"
        defaultOpen={
          !!draft.etco2 ||
          !!draft.sedation_score ||
          !!draft.news2_score ||
          !!draft.sos_score ||
          !!draft.has_hypercapnic_rf ||
          !!draft.has_oxygen_ventilator
        }
        note="ผู้ป่วยใส่เครื่องช่วยหายใจหรือต้องเฝ้าระวัง"
      >
        <EntryField
          name="etco2"
          label="EtCO₂"
          value={draft.etco2}
          onChange={(v) => set('etco2', v)}
        />
        <EntryField
          name="sedation_score"
          label="ระดับความง่วงซึม"
          value={draft.sedation_score}
          onChange={(v) => set('sedation_score', v)}
        />
        <EntryField
          name="news2_score"
          label="NEWS2"
          value={draft.news2_score}
          onChange={(v) => set('news2_score', v)}
        />
        <EntryField
          name="sos_score"
          label="SOS"
          value={draft.sos_score}
          onChange={(v) => set('sos_score', v)}
        />
        <EntryField
          name="has_hypercapnic_rf"
          label="หายใจล้มเหลวจาก CO₂ คั่ง"
          value={draft.has_hypercapnic_rf}
          options={YN_OPTIONS}
          onChange={(v) => set('has_hypercapnic_rf', v)}
        />
        <EntryField
          name="has_oxygen_ventilator"
          label="ใช้ออกซิเจนหรือเครื่องช่วยหายใจ"
          value={draft.has_oxygen_ventilator}
          options={YN_OPTIONS}
          onChange={(v) => set('has_oxygen_ventilator', v)}
        />
      </FoldedSection>

      <FoldedSection
        title="น้ำเข้า"

        cols="grid-cols-2 sm:grid-cols-4"
        defaultOpen={
          !!draft.fluid_intake_oral ||
          !!draft.fluid_intake_parenteral ||
          !!draft.fluid_intake_1 ||
          !!draft.fluid_intake_1_int ||
          !!draft.fluid_intake_2 ||
          !!draft.fluid_intake_2_int ||
          !!draft.fluid_intake_3 ||
          !!draft.fluid_intake_3_int ||
          !!draft.fluid_intake_4 ||
          !!draft.fluid_intake_4_int
        }
      >
        <EntryField
          name="fluid_intake_oral"
          label="ทางปาก"
          hint="มล."
          type="float"
          value={draft.fluid_intake_oral}
          onChange={(v) => set('fluid_intake_oral', v)}
        />
        <EntryField
          name="fluid_intake_parenteral"
          label="ทางหลอดเลือด"
          hint="มล."
          type="float"
          value={draft.fluid_intake_parenteral}
          onChange={(v) => set('fluid_intake_parenteral', v)}
        />
        <EntryField
          name="fluid_intake_1"
          label="สารน้ำชนิดที่ 1"
          type="text"
          value={draft.fluid_intake_1}
          onChange={(v) => set('fluid_intake_1', v)}
        />
        <EntryField
          name="fluid_intake_1_int"
          label="ปริมาณ 1"
          hint="มล."
          type="float"
          value={draft.fluid_intake_1_int}
          onChange={(v) => set('fluid_intake_1_int', v)}
        />
        <EntryField
          name="fluid_intake_2"
          label="สารน้ำชนิดที่ 2"
          type="text"
          value={draft.fluid_intake_2}
          onChange={(v) => set('fluid_intake_2', v)}
        />
        <EntryField
          name="fluid_intake_2_int"
          label="ปริมาณ 2"
          hint="มล."
          type="float"
          value={draft.fluid_intake_2_int}
          onChange={(v) => set('fluid_intake_2_int', v)}
        />
        <EntryField
          name="fluid_intake_3"
          label="สารน้ำชนิดที่ 3"
          type="text"
          value={draft.fluid_intake_3}
          onChange={(v) => set('fluid_intake_3', v)}
        />
        <EntryField
          name="fluid_intake_3_int"
          label="ปริมาณ 3"
          hint="มล."
          type="float"
          value={draft.fluid_intake_3_int}
          onChange={(v) => set('fluid_intake_3_int', v)}
        />
        <EntryField
          name="fluid_intake_4"
          label="สารน้ำชนิดที่ 4"
          type="text"
          value={draft.fluid_intake_4}
          onChange={(v) => set('fluid_intake_4', v)}
        />
        <EntryField
          name="fluid_intake_4_int"
          label="ปริมาณ 4"
          hint="มล."
          type="float"
          value={draft.fluid_intake_4_int}
          onChange={(v) => set('fluid_intake_4_int', v)}
        />
      </FoldedSection>

      <FoldedSection
        title="สารน้ำพร้อมยา"

        cols="grid-cols-2 sm:grid-cols-4"
        defaultOpen={
          !!draft.fluid_intake_medication1 ||
          !!draft.fluid_intake_medication1_int ||
          !!draft.fluid_intake_medication2 ||
          !!draft.fluid_intake_medication2_int ||
          !!draft.fluid_intake_medication3 ||
          !!draft.fluid_intake_medication3_int
        }
      >
        <EntryField
          name="fluid_intake_medication1"
          label="ยาชนิดที่ 1"
          type="text"
          value={draft.fluid_intake_medication1}
          onChange={(v) => set('fluid_intake_medication1', v)}
        />
        <EntryField
          name="fluid_intake_medication1_int"
          label="ปริมาณ 1"
          hint="มล."
          type="float"
          value={draft.fluid_intake_medication1_int}
          onChange={(v) => set('fluid_intake_medication1_int', v)}
        />
        <EntryField
          name="fluid_intake_medication2"
          label="ยาชนิดที่ 2"
          type="text"
          value={draft.fluid_intake_medication2}
          onChange={(v) => set('fluid_intake_medication2', v)}
        />
        <EntryField
          name="fluid_intake_medication2_int"
          label="ปริมาณ 2"
          hint="มล."
          type="float"
          value={draft.fluid_intake_medication2_int}
          onChange={(v) => set('fluid_intake_medication2_int', v)}
        />
        <EntryField
          name="fluid_intake_medication3"
          label="ยาชนิดที่ 3"
          type="text"
          value={draft.fluid_intake_medication3}
          onChange={(v) => set('fluid_intake_medication3', v)}
        />
        <EntryField
          name="fluid_intake_medication3_int"
          label="ปริมาณ 3"
          hint="มล."
          type="float"
          value={draft.fluid_intake_medication3_int}
          onChange={(v) => set('fluid_intake_medication3_int', v)}
        />
      </FoldedSection>

      <FoldedSection
        title="น้ำออก"

        cols="grid-cols-2 sm:grid-cols-4"
        defaultOpen={
          !!draft.fluid_output_urine ||
          !!draft.fluid_output_emesis ||
          !!draft.fluid_output_drainage ||
          !!draft.fluid_output_drainage_2 ||
          !!draft.fluid_output_drainage_3 ||
          !!draft.fluid_output_drainage_4 ||
          !!draft.fluid_output_aspiration ||
          !!draft.fluid_blood_loss
        }
      >
        <EntryField
          name="fluid_output_urine"
          label="ปัสสาวะ"
          hint="มล."
          type="float"
          value={draft.fluid_output_urine}
          onChange={(v) => set('fluid_output_urine', v)}
        />
        <EntryField
          name="fluid_output_emesis"
          label="อาเจียน"
          hint="มล."
          type="float"
          value={draft.fluid_output_emesis}
          onChange={(v) => set('fluid_output_emesis', v)}
        />
        <EntryField
          name="fluid_output_drainage"
          label="สายระบาย 1"
          hint="มล."
          type="float"
          value={draft.fluid_output_drainage}
          onChange={(v) => set('fluid_output_drainage', v)}
        />
        <EntryField
          name="fluid_output_drainage_2"
          label="สายระบาย 2"
          hint="มล."
          type="float"
          value={draft.fluid_output_drainage_2}
          onChange={(v) => set('fluid_output_drainage_2', v)}
        />
        <EntryField
          name="fluid_output_drainage_3"
          label="สายระบาย 3"
          hint="มล."
          type="float"
          value={draft.fluid_output_drainage_3}
          onChange={(v) => set('fluid_output_drainage_3', v)}
        />
        <EntryField
          name="fluid_output_drainage_4"
          label="สายระบาย 4"
          hint="มล."
          type="float"
          value={draft.fluid_output_drainage_4}
          onChange={(v) => set('fluid_output_drainage_4', v)}
        />
        <EntryField
          name="fluid_output_aspiration"
          label="ดูดออก"
          hint="มล."
          type="float"
          value={draft.fluid_output_aspiration}
          onChange={(v) => set('fluid_output_aspiration', v)}
        />
        <EntryField
          name="fluid_blood_loss"
          label="เสียเลือด"
          hint="มล."
          type="float"
          value={draft.fluid_blood_loss}
          onChange={(v) => set('fluid_blood_loss', v)}
        />
      </FoldedSection>

      <FoldedSection
        title="ปัสสาวะและอุจจาระ"

        cols="grid-cols-2 sm:grid-cols-4"
        defaultOpen={
          !!draft.urine_qty ||
          !!draft.urine_qty_unit ||
          !!draft.stools_qty ||
          !!draft.stools_qty_unit
        }
      >
        <EntryField
          name="urine_qty"
          label="ปัสสาวะ"
          type="float"
          value={draft.urine_qty}
          onChange={(v) => set('urine_qty', v)}
        />
        <EntryField
          name="urine_qty_unit"
          label="หน่วยของปัสสาวะ"
          value={draft.urine_qty_unit}
          options={URINE_UNIT_OPTIONS}
          onChange={(v) => set('urine_qty_unit', v)}
        />
        <EntryField
          name="stools_qty"
          label="อุจจาระ"
          type="float"
          value={draft.stools_qty}
          onChange={(v) => set('stools_qty', v)}
        />
        <EntryField
          name="stools_qty_unit"
          label="หน่วยของอุจจาระ"
          value={draft.stools_qty_unit}
          options={STOOL_UNIT_OPTIONS}
          onChange={(v) => set('stools_qty_unit', v)}
        />
      </FoldedSection>

      <FoldedSection
        title="อาหารและยา"

        cols="grid-cols-1 sm:grid-cols-2"
        defaultOpen={!!draft.ipd_nurse_note_diet_text || !!draft.medication_text}
      >
        <EntryField
          name="ipd_nurse_note_diet_text"
          label="อาหาร"
          type="text"
          value={draft.ipd_nurse_note_diet_text}
          onChange={(v) => set('ipd_nurse_note_diet_text', v)}
        />
        <EntryField
          name="medication_text"
          label="ยา"
          type="text"
          value={draft.medication_text}
          onChange={(v) => set('medication_text', v)}
        />
      </FoldedSection>
      <FormSection title="บันทึกเพิ่มเติม" cols="grid-cols-1">
        <EntryField
          name="note"
          label="บันทึก"
          type="textarea"
          value={draft.note}
          onChange={(v) => set('note', v)}
          wide
        />
        <EntryField
          name="bottom_note_text"
          label="หมายเหตุท้ายบันทึก"
          type="textarea"
          value={draft.bottom_note_text}
          onChange={(v) => set('bottom_note_text', v)}
          wide
        />
      </FormSection>
    </EntryDialog>
  );
}
