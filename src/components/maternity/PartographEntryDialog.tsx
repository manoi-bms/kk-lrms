// PartographEntryDialog — modal port of HOSxPIPDLabourPartographEntryFormUnit.
// Batch 1 (done): 7 Thai sections covering all 21 editable columns + Save /
// Cancel / Delete / Copy-Prev.
// Batch 2 (this pass): abnormal-range highlighting, live status panel, auto
// hour_no, BeforePost validation, soft confirmations. Mirrors the semantics of
// ApplyAbnormalStyles + UpdateStatusPanel + ComputeHourNo +
// PartographCDSBeforePost + DoSoftConfirmations from the Delphi unit.
'use client';

import { useMemo, useState } from 'react';
import type { PartographRow } from '@/types/maternity-ward';
import { isActivePhase } from '@/config/labour-progress';
import { LABOUR_PHASE_LABEL_TH } from '@/config/obstetric-display';
import { formatRelativeTime } from '@/lib/utils';
import type { ChipTone } from './shared/DraggableChips';
import { FoldedSection, FormButton, FormSection } from './shared/DrawerForm';
import { EntryDialog, EntryField } from './shared/EntryDialog';

type Mode = 'add' | 'edit';

export interface PartographEntryDialogProps {
  open: boolean;
  mode: Mode;
  /** The row being edited, or null when adding. */
  initialRow: PartographRow | null;
  /** All observations for this AN (used for prev-row / hour_no / soft-confirm). */
  observations: PartographRow[];
  saving: boolean;
  /** Why the last save or delete failed. What was typed stays in the form. */
  writeError: string | null;
  onSave: (payload: Partial<PartographRow>) => void;
  onDelete: (id: number) => void;
  onCancel: () => void;
}

// Editable column catalogue, mirrored from the Delphi DBEdit bindings.
type AnyEditableField =
  | 'observe_datetime'
  | 'hour_no'
  | 'fetal_heart_rate'
  | 'cervical_dilation_cm'
  | 'contraction_per_10min'
  | 'contraction_duration_sec'
  | 'oxytocin_uml'
  | 'oxytocin_drops_min'
  | 'pulse'
  | 'bp_systolic'
  | 'bp_diastolic'
  | 'temperature'
  | 'urine_volume_ml'
  | 'drugs_iv_fluids'
  | 'note'
  | 'amniotic_fluid'
  | 'moulding'
  | 'descent_of_head'
  | 'contraction_strength'
  | 'urine_protein'
  | 'urine_acetone'
  | 'urine_glucose';

// Options preserved from the Delphi cxDBComboBox Properties.Items; keeps the
// port self-contained instead of pulling the `labour_amniotic_type` etc
// lookup tables over BMS for now. Future: wire via getBmsLookup.
const AMNIOTIC_OPTIONS = ['', 'Clear', 'Meconium (light)', 'Meconium (thick)', 'Blood', 'Absent'];
const MOULDING_OPTIONS = ['', '0', '+', '++', '+++'];
const DESCENT_OPTIONS = ['', '5/5', '4/5', '3/5', '2/5', '1/5', '0/5'];
const CONTRACTION_STRENGTH_OPTIONS = ['', 'Mild', 'Moderate', 'Strong'];
const URINE_DIPSTICK_OPTIONS = ['', 'negative', 'trace', '1+', '2+', '3+', '4+'];

type DraftState = Record<AnyEditableField, string> & {
  // Tracks whether the user has manually touched hour_no; when false, we keep
  // auto-deriving it from observe_datetime (matches the Delphi hint behavior).
  _hourNoTouched: boolean;
};

function blankDraft(): DraftState {
  return {
    observe_datetime: '',
    hour_no: '',
    fetal_heart_rate: '',
    amniotic_fluid: '',
    moulding: '',
    cervical_dilation_cm: '',
    descent_of_head: '',
    contraction_per_10min: '',
    contraction_duration_sec: '',
    contraction_strength: '',
    oxytocin_uml: '',
    oxytocin_drops_min: '',
    drugs_iv_fluids: '',
    pulse: '',
    bp_systolic: '',
    bp_diastolic: '',
    temperature: '',
    urine_volume_ml: '',
    urine_protein: '',
    urine_acetone: '',
    urine_glucose: '',
    note: '',
    _hourNoTouched: false,
  };
}

function toLocalDatetimeInput(iso: string | null | undefined): string {
  if (!iso) return '';
  // Trim seconds + timezone so `<input type="datetime-local">` accepts it.
  const m = /^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2})/.exec(iso);
  return m ? `${m[1]}T${m[2]}` : '';
}

function nowLocalDatetime(): string {
  const d = new Date();
  const p = (n: number) => n.toString().padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

function rowToDraft(row: PartographRow | null): DraftState {
  const d = blankDraft();
  if (!row) {
    d.observe_datetime = nowLocalDatetime();
    return d;
  }
  d.observe_datetime = toLocalDatetimeInput(row.observe_datetime) || nowLocalDatetime();
  d.hour_no = row.hour_no?.toString() ?? '';
  d._hourNoTouched = row.hour_no !== null && row.hour_no !== undefined;
  d.fetal_heart_rate = row.fetal_heart_rate?.toString() ?? '';
  d.amniotic_fluid = row.amniotic_fluid ?? '';
  d.moulding = row.moulding ?? '';
  d.cervical_dilation_cm = row.cervical_dilation_cm?.toString() ?? '';
  d.descent_of_head = row.descent_of_head ?? '';
  d.contraction_per_10min = row.contraction_per_10min?.toString() ?? '';
  d.contraction_duration_sec = row.contraction_duration_sec?.toString() ?? '';
  d.contraction_strength = row.contraction_strength ?? '';
  d.oxytocin_uml = row.oxytocin_uml?.toString() ?? '';
  d.oxytocin_drops_min = row.oxytocin_drops_min?.toString() ?? '';
  d.drugs_iv_fluids = row.drugs_iv_fluids ?? '';
  d.pulse = row.pulse?.toString() ?? '';
  d.bp_systolic = row.bp_systolic?.toString() ?? '';
  d.bp_diastolic = row.bp_diastolic?.toString() ?? '';
  d.temperature = row.temperature?.toString() ?? '';
  d.urine_volume_ml = row.urine_volume_ml?.toString() ?? '';
  d.urine_protein = row.urine_protein ?? '';
  d.urine_acetone = row.urine_acetone ?? '';
  d.urine_glucose = row.urine_glucose ?? '';
  d.note = row.note ?? '';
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

function buildPayload(draft: DraftState): Partial<PartographRow> {
  return {
    // Re-serialize the local datetime back to ISO-ish so the server stays
    // timezone-agnostic (BMS stores naive datetimes).
    observe_datetime: draft.observe_datetime ? `${draft.observe_datetime}:00` : undefined,
    hour_no: toIntOrNull(draft.hour_no),
    fetal_heart_rate: toIntOrNull(draft.fetal_heart_rate),
    amniotic_fluid: toStrOrNull(draft.amniotic_fluid),
    moulding: toStrOrNull(draft.moulding),
    cervical_dilation_cm: toFloatOrNull(draft.cervical_dilation_cm),
    descent_of_head: toStrOrNull(draft.descent_of_head),
    contraction_per_10min: toIntOrNull(draft.contraction_per_10min),
    contraction_duration_sec: toIntOrNull(draft.contraction_duration_sec),
    contraction_strength: toStrOrNull(draft.contraction_strength),
    oxytocin_uml: toFloatOrNull(draft.oxytocin_uml),
    oxytocin_drops_min: toIntOrNull(draft.oxytocin_drops_min),
    drugs_iv_fluids: toStrOrNull(draft.drugs_iv_fluids),
    pulse: toIntOrNull(draft.pulse),
    bp_systolic: toIntOrNull(draft.bp_systolic),
    bp_diastolic: toIntOrNull(draft.bp_diastolic),
    temperature: toFloatOrNull(draft.temperature),
    urine_volume_ml: toIntOrNull(draft.urine_volume_ml),
    urine_protein: toStrOrNull(draft.urine_protein),
    urine_acetone: toStrOrNull(draft.urine_acetone),
    urine_glucose: toStrOrNull(draft.urine_glucose),
    note: toStrOrNull(draft.note),
  };
}

// Abnormal-range rules — identical thresholds to Delphi's MarkAbnormal calls.
// Returned as a plain record so the render path is a pure lookup.
function abnormalRanges(draft: DraftState): Partial<Record<AnyEditableField, boolean>> {
  const fhr = toIntOrNull(draft.fetal_heart_rate);
  const pulse = toIntOrNull(draft.pulse);
  const bps = toIntOrNull(draft.bp_systolic);
  const bpd = toIntOrNull(draft.bp_diastolic);
  const temp = toFloatOrNull(draft.temperature);
  return {
    fetal_heart_rate: fhr !== null && fhr > 0 && (fhr < 110 || fhr > 160),
    pulse: pulse !== null && pulse > 0 && (pulse < 60 || pulse > 100),
    bp_systolic: bps !== null && bps >= 140,
    bp_diastolic: bpd !== null && bpd >= 90,
    temperature: temp !== null && temp >= 38,
  };
}

// HasObservationValue port — at least one clinical field must be set.
function hasClinicalValue(payload: Partial<PartographRow>): boolean {
  const checked: (keyof PartographRow)[] = [
    'fetal_heart_rate',
    'amniotic_fluid',
    'moulding',
    'cervical_dilation_cm',
    'descent_of_head',
    'contraction_per_10min',
    'contraction_duration_sec',
    'contraction_strength',
    'oxytocin_uml',
    'oxytocin_drops_min',
    'drugs_iv_fluids',
    'pulse',
    'bp_systolic',
    'bp_diastolic',
    'temperature',
    'urine_volume_ml',
    'urine_protein',
    'urine_acetone',
    'urine_glucose',
  ];
  return checked.some((k) => {
    const v = payload[k];
    return v !== undefined && v !== null && v !== '';
  });
}

// BeforePost port — returns a Thai error string when the payload is
// semantically invalid, or null when it's OK to proceed.
function beforePostValidation(payload: Partial<PartographRow>, nowMs: number): string | null {
  if (payload.observe_datetime) {
    const obsMs = Date.parse(payload.observe_datetime);
    if (Number.isFinite(obsMs) && obsMs > nowMs) {
      return 'เวลาที่สังเกตต้องไม่อยู่ในอนาคต';
    }
  }
  const hasUml = payload.oxytocin_uml !== null && payload.oxytocin_uml !== undefined;
  const hasDrops = payload.oxytocin_drops_min !== null && payload.oxytocin_drops_min !== undefined;
  if (hasUml !== hasDrops) {
    return 'กรอกความเข้มข้นและอัตราหยดของ Oxytocin ให้ครบทั้งสองช่อง หรือปล่อยว่างทั้งคู่';
  }
  const per10 = payload.contraction_per_10min;
  if (per10 !== null && per10 !== undefined && per10 > 0) {
    const dur = payload.contraction_duration_sec;
    const str = payload.contraction_strength;
    if (dur === null || dur === undefined || !str) {
      return 'เมื่อมีการหดรัดตัวของมดลูก ต้องระบุว่านานครั้งละกี่วินาทีและแรงแค่ไหนด้วย';
    }
  }
  return null;
}

// ComputeHourNo port — derive hour_no from observe_datetime against the
// earliest OTHER observation for this AN.
function computeHourNo(
  observeDatetimeIso: string | undefined,
  observations: PartographRow[],
  excludeId: number | undefined,
): number | null {
  if (!observeDatetimeIso) return null;
  const obsMs = Date.parse(observeDatetimeIso);
  if (!Number.isFinite(obsMs)) return null;
  const others = observations.filter(
    (o) => o.ipt_labour_partograph_id !== excludeId && !!o.observe_datetime,
  );
  if (others.length === 0) return 1;
  const firstMs = Math.min(
    ...others.map((o) => Date.parse(o.observe_datetime!)).filter(Number.isFinite),
  );
  if (!Number.isFinite(firstMs)) return 1;
  if (obsMs <= firstMs) return 1;
  return Math.floor((obsMs - firstMs) / 3_600_000) + 1;
}

// DoSoftConfirmations port — returns a list of Thai confirm messages. The
// caller should window.confirm() each in turn and abort on the first "no".
function softConfirmations(
  payload: Partial<PartographRow>,
  observations: PartographRow[],
  excludeId: number | undefined,
): string[] {
  const msgs: string[] = [];
  if (!payload.observe_datetime) return msgs;
  const obsMs = Date.parse(payload.observe_datetime);
  if (!Number.isFinite(obsMs)) return msgs;
  const priors = observations
    .filter((o) => o.ipt_labour_partograph_id !== excludeId && !!o.observe_datetime)
    .map((o) => ({ ...o, _ms: Date.parse(o.observe_datetime!) }))
    .filter((o) => Number.isFinite(o._ms))
    .sort((a, b) => b._ms - a._ms);
  if (priors.length === 0) return msgs;

  const dup = priors.find((p) => Math.abs(p._ms - obsMs) / 60_000 <= 5);
  if (dup) {
    const time = new Date(dup._ms).toLocaleTimeString('th-TH', {
      timeZone: 'Asia/Bangkok',
      hour: '2-digit',
      minute: '2-digit',
    });
    msgs.push(`มีบันทึกพาร์โทกราฟเวลา ${time} อยู่แล้ว ห่างกันไม่เกิน 5 นาที ต้องการบันทึกต่อหรือไม่`);
  }

  const newest = priors[0];
  const prevDil = newest.cervical_dilation_cm;
  const curDil = payload.cervical_dilation_cm;
  if (
    prevDil !== null &&
    prevDil !== undefined &&
    prevDil > 0 &&
    curDil !== null &&
    curDil !== undefined &&
    curDil > 0 &&
    curDil < prevDil
  ) {
    msgs.push(`ปากมดลูกลดลงจาก ${prevDil} ซม. เป็น ${curDil} ซม. ต้องการบันทึกต่อหรือไม่`);
  }

  if ((obsMs - newest._ms) / 3_600_000 > 2) {
    msgs.push('บันทึกครั้งล่าสุดห่างไปเกิน 2 ชั่วโมง ต้องการบันทึกต่อหรือไม่');
  }
  return msgs;
}

// Values nurses pick most often. `tone` marks the clinical zone of each.
const FHR_CHIPS = [
  { value: '130', label: '130', tone: 'ok' as ChipTone },
  { value: '140', label: '140', tone: 'ok' as ChipTone },
  { value: '145', label: '145', tone: 'ok' as ChipTone },
  { value: '150', label: '150', tone: 'ok' as ChipTone },
  { value: '155', label: '155', tone: 'ok' as ChipTone },
];
const CX_CHIPS = [
  { value: '0', label: '0' },
  { value: '2', label: '2' },
  { value: '4', label: '4' }, // active phase begins
  { value: '6', label: '6' },
  { value: '8', label: '8' },
  { value: '10', label: '10' }, // fully dilated
];
const DESCENT_CHIPS = [
  { value: '5/5', label: '5/5' },
  { value: '4/5', label: '4/5' },
  { value: '3/5', label: '3/5' },
  { value: '2/5', label: '2/5' },
  { value: '1/5', label: '1/5' },
  { value: '0/5', label: '0/5' },
];
const STRENGTH_CHIPS = [
  { value: 'Mild', label: 'Mild' },
  { value: 'Moderate', label: 'Moderate' },
  { value: 'Strong', label: 'Strong' },
];
const CONTR_FREQ_CHIPS = [
  { value: '1', label: '1' },
  { value: '2', label: '2' },
  { value: '3', label: '3', tone: 'ok' as ChipTone },
  { value: '4', label: '4', tone: 'ok' as ChipTone },
  { value: '5', label: '5', tone: 'warn' as ChipTone }, // tachysystole border
];
const CONTR_DUR_CHIPS = [
  { value: '30', label: '30' },
  { value: '40', label: '40', tone: 'ok' as ChipTone },
  { value: '50', label: '50', tone: 'ok' as ChipTone },
  { value: '60', label: '60', tone: 'ok' as ChipTone },
];
const PULSE_CHIPS = [
  { value: '60', label: '60', tone: 'ok' as ChipTone },
  { value: '70', label: '70', tone: 'ok' as ChipTone },
  { value: '80', label: '80', tone: 'ok' as ChipTone },
  { value: '90', label: '90', tone: 'ok' as ChipTone },
  { value: '100', label: '100', tone: 'ok' as ChipTone },
];
const BP_SYS_CHIPS = [
  { value: '100', label: '100', tone: 'ok' as ChipTone },
  { value: '110', label: '110', tone: 'ok' as ChipTone },
  { value: '120', label: '120', tone: 'ok' as ChipTone },
  { value: '130', label: '130', tone: 'warn' as ChipTone },
  { value: '140', label: '140', tone: 'crit' as ChipTone },
];
const BP_DIA_CHIPS = [
  { value: '60', label: '60', tone: 'ok' as ChipTone },
  { value: '70', label: '70', tone: 'ok' as ChipTone },
  { value: '80', label: '80', tone: 'ok' as ChipTone },
  { value: '90', label: '90', tone: 'crit' as ChipTone },
];
const TEMP_CHIPS = [
  { value: '36.5', label: '36.5', tone: 'ok' as ChipTone },
  { value: '37.0', label: '37.0', tone: 'ok' as ChipTone },
  { value: '37.5', label: '37.5', tone: 'ok' as ChipTone },
  { value: '38.0', label: '38.0', tone: 'warn' as ChipTone },
  { value: '38.5', label: '38.5', tone: 'crit' as ChipTone },
];
const OXY_UML_CHIPS = [
  { value: '5', label: '5' },
  { value: '10', label: '10' },
  { value: '15', label: '15' },
  { value: '20', label: '20' },
];
const OXY_DROPS_CHIPS = [
  { value: '10', label: '10' },
  { value: '20', label: '20' },
  { value: '30', label: '30' },
  { value: '40', label: '40' },
];

export function PartographEntryDialog({
  open,
  mode,
  initialRow,
  observations,
  saving,
  writeError,
  onSave,
  onDelete,
  onCancel,
}: PartographEntryDialogProps) {
  // The parent remounts us (via `key`) when add/edit/different row changes, so
  // initializing once from `initialRow` is correct — no re-seeding effect.
  const [draft, setDraft] = useState<DraftState>(() => rowToDraft(initialRow));
  const [error, setError] = useState<string | null>(null);

  const excludeId = initialRow?.ipt_labour_partograph_id;

  // Previous (newest) observation, excluding the row being edited.
  const prevRow = useMemo<PartographRow | null>(() => {
    const priors = observations
      .filter((o) => o.ipt_labour_partograph_id !== excludeId && !!o.observe_datetime)
      .sort((a, b) => (b.observe_datetime ?? '').localeCompare(a.observe_datetime ?? ''));
    return priors[0] ?? null;
  }, [observations, excludeId]);

  // Auto hour_no: applied only while the user hasn't touched the field.
  const autoHourNo = useMemo(() => {
    const obsIso = draft.observe_datetime ? `${draft.observe_datetime}:00` : '';
    return computeHourNo(obsIso, observations, excludeId);
  }, [draft.observe_datetime, observations, excludeId]);

  const effectiveHourNo = draft._hourNoTouched
    ? draft.hour_no
    : autoHourNo !== null
      ? String(autoHourNo)
      : '';

  const abnormal = useMemo(() => abnormalRanges(draft), [draft]);

  // Status panel derivations — mirrors UpdateStatusPanel.
  const obsCount = observations.filter((o) => o.ipt_labour_partograph_id !== excludeId).length;
  const dilationNow = toFloatOrNull(draft.cervical_dilation_cm);
  const prevDil = prevRow?.cervical_dilation_cm ?? null;
  const phase =
    (dilationNow !== null && isActivePhase(dilationNow)) ||
    (prevDil !== null && isActivePhase(prevDil))
      ? 'active'
      : 'latent';
  const lastEntry = prevRow?.observe_datetime ?? null;

  function set(field: AnyEditableField, value: string) {
    setDraft((d) => ({
      ...d,
      [field]: value,
      // Mark hour_no as user-touched so auto-derive stops overwriting it.
      ...(field === 'hour_no' ? { _hourNoTouched: true } : null),
    }));
    if (error) setError(null);
  }

  function handleCopyPrev() {
    if (!prevRow) return;
    setDraft((d) => ({
      ...d,
      pulse: prevRow.pulse?.toString() ?? '',
      bp_systolic: prevRow.bp_systolic?.toString() ?? '',
      bp_diastolic: prevRow.bp_diastolic?.toString() ?? '',
      temperature: prevRow.temperature?.toString() ?? '',
      urine_volume_ml: prevRow.urine_volume_ml?.toString() ?? '',
      urine_protein: prevRow.urine_protein ?? '',
      urine_acetone: prevRow.urine_acetone ?? '',
      urine_glucose: prevRow.urine_glucose ?? '',
    }));
  }

  function handleSave() {
    const payload = buildPayload({
      ...draft,
      // Auto hour_no feeds into save unless user typed one.
      hour_no: draft._hourNoTouched ? draft.hour_no : String(autoHourNo ?? ''),
    });
    if (!hasClinicalValue(payload)) {
      setError('กรุณากรอกข้อมูลอย่างน้อย 1 ช่องก่อนบันทึก');
      return;
    }
    const validationError = beforePostValidation(payload, Date.now());
    if (validationError) {
      setError(validationError);
      return;
    }
    for (const msg of softConfirmations(payload, observations, excludeId)) {
      if (!window.confirm(msg)) return;
    }
    if (mode === 'edit' && initialRow?.ipt_labour_partograph_id) {
      payload.ipt_labour_partograph_id = initialRow.ipt_labour_partograph_id;
    }
    onSave(payload);
  }

  function handleDelete() {
    if (mode !== 'edit' || !initialRow?.ipt_labour_partograph_id) return;
    if (!window.confirm('ยืนยันการลบรายการนี้หรือไม่?')) return;
    onDelete(initialRow.ipt_labour_partograph_id);
  }

  return (
    <EntryDialog
      open={open}
      title={mode === 'add' ? 'เพิ่มบันทึกพาร์โทกราฟ' : 'แก้ไขบันทึกพาร์โทกราฟ'}
      status={
        <p data-testid="partograph-status" className="text-label text-ink-muted">
          <span className="font-semibold text-ink">{LABOUR_PHASE_LABEL_TH[phase]}</span>
          {lastEntry
            ? ` บันทึกแล้ว ${obsCount} รายการ ล่าสุด ${formatRelativeTime(lastEntry)}`
            : ' ยังไม่มีบันทึกก่อนหน้านี้'}
        </p>
      }
      saving={saving}
      error={error ?? writeError}
      onSubmit={handleSave}
      onCancel={onCancel}
      onDelete={mode === 'edit' ? handleDelete : undefined}
      actions={
        <FormButton
          onClick={handleCopyPrev}
          disabled={!prevRow || saving}
          title="คัดลอกสัญญาณชีพและปัสสาวะจากครั้งก่อน"
        >
          คัดลอกครั้งก่อน
        </FormButton>
      }
    >
      <FormSection title="เวลาที่ตรวจ" cols="grid-cols-1 sm:grid-cols-[2fr_1fr_1fr]">
        <EntryField
          name="observe_datetime"
          label="วันที่และเวลา"
          type="datetime"
          value={draft.observe_datetime}
          onChange={(v) => set('observe_datetime', v)}
        />
        <EntryField
          name="hour_no"
          label="ชั่วโมงที่"
          hint={
            !draft._hourNoTouched
              ? 'คำนวณให้'
              : autoHourNo !== null
                ? `ระบบคำนวณได้ ${autoHourNo}`
                : undefined
          }
          value={effectiveHourNo}
          onChange={(v) => set('hour_no', v)}
        />
      </FormSection>

      <div className="grid gap-x-8 gap-y-5 lg:grid-cols-2">
        <FormSection title="ทารกในครรภ์" cols="grid-cols-3">
          <EntryField
            name="fetal_heart_rate"
            label="หัวใจทารก"
            hint="ปกติ 110–160"
            value={draft.fetal_heart_rate}
            onChange={(v) => set('fetal_heart_rate', v)}
            abnormal={abnormal.fetal_heart_rate}
            chips={FHR_CHIPS}
            chipRange={{ min: 60, max: 220 }}
          />
          <EntryField
            name="amniotic_fluid"
            label="น้ำคร่ำ"
            value={draft.amniotic_fluid}
            options={AMNIOTIC_OPTIONS}
            onChange={(v) => set('amniotic_fluid', v)}
          />
          <EntryField
            name="moulding"
            label="กะโหลกเกยกัน"
            value={draft.moulding}
            options={MOULDING_OPTIONS}
            onChange={(v) => set('moulding', v)}
          />
        </FormSection>

        <FormSection title="ความก้าวหน้าของการคลอด" cols="grid-cols-2">
          <EntryField
            name="cervical_dilation_cm"
            label="ปากมดลูก"
            hint="ซม. 0–10"
            type="float"
            value={draft.cervical_dilation_cm}
            onChange={(v) => set('cervical_dilation_cm', v)}
            chips={CX_CHIPS}
            chipRange={{ min: 0, max: 10 }}
          />
          <EntryField
            name="descent_of_head"
            label="ระดับศีรษะทารก"
            value={draft.descent_of_head}
            options={DESCENT_OPTIONS}
            onChange={(v) => set('descent_of_head', v)}
            chips={DESCENT_CHIPS}
          />
        </FormSection>
      </div>

      <FormSection title="การหดรัดตัวของมดลูก" cols="grid-cols-3">
        <EntryField
          name="contraction_per_10min"
          label="จำนวนครั้ง"
          hint="ใน 10 นาที"
          value={draft.contraction_per_10min}
          onChange={(v) => set('contraction_per_10min', v)}
          chips={CONTR_FREQ_CHIPS}
          chipRange={{ min: 0, max: 10 }}
        />
        <EntryField
          name="contraction_duration_sec"
          label="นานครั้งละ"
          hint="วินาที"
          value={draft.contraction_duration_sec}
          onChange={(v) => set('contraction_duration_sec', v)}
          chips={CONTR_DUR_CHIPS}
          chipRange={{ min: 10, max: 120 }}
        />
        <EntryField
          name="contraction_strength"
          label="ความแรง"
          value={draft.contraction_strength}
          options={CONTRACTION_STRENGTH_OPTIONS}
          onChange={(v) => set('contraction_strength', v)}
          chips={STRENGTH_CHIPS}
        />
      </FormSection>
      <FormSection title="สัญญาณชีพมารดา" cols="grid-cols-2 sm:grid-cols-4">
        <EntryField
          name="pulse"
          label="ชีพจร"
          hint="ปกติ 60–100"
          value={draft.pulse}
          onChange={(v) => set('pulse', v)}
          abnormal={abnormal.pulse}
          chips={PULSE_CHIPS}
          chipRange={{ min: 30, max: 200 }}
        />
        <EntryField
          name="bp_systolic"
          label="ความดันตัวบน"
          hint="ปกติต่ำกว่า 140"
          value={draft.bp_systolic}
          onChange={(v) => set('bp_systolic', v)}
          abnormal={abnormal.bp_systolic}
          chips={BP_SYS_CHIPS}
          chipRange={{ min: 60, max: 220 }}
        />
        <EntryField
          name="bp_diastolic"
          label="ความดันตัวล่าง"
          hint="ปกติต่ำกว่า 90"
          value={draft.bp_diastolic}
          onChange={(v) => set('bp_diastolic', v)}
          abnormal={abnormal.bp_diastolic}
          chips={BP_DIA_CHIPS}
          chipRange={{ min: 30, max: 130 }}
        />
        <EntryField
          name="temperature"
          label="อุณหภูมิ"
          hint="°C ปกติต่ำกว่า 38"
          type="float"
          value={draft.temperature}
          onChange={(v) => set('temperature', v)}
          abnormal={abnormal.temperature}
          chips={TEMP_CHIPS}
          chipRange={{ min: 34, max: 42 }}
        />
      </FormSection>

      <FoldedSection
        title="ยาและสารน้ำ"

        cols="grid-cols-3"
        defaultOpen={
          draft.oxytocin_uml !== '' ||
          draft.oxytocin_drops_min !== '' ||
          draft.drugs_iv_fluids !== ''
        }
        note="เมื่อให้ยาหรือสารน้ำ"
      >
        <EntryField
          name="oxytocin_uml"
          label="Oxytocin"
          hint="ยูนิต/มล."
          type="float"
          value={draft.oxytocin_uml}
          onChange={(v) => set('oxytocin_uml', v)}
          chips={OXY_UML_CHIPS}
          chipRange={{ min: 0, max: 100 }}
        />
        <EntryField
          name="oxytocin_drops_min"
          label="อัตราหยด Oxytocin"
          hint="หยด/นาที"
          value={draft.oxytocin_drops_min}
          onChange={(v) => set('oxytocin_drops_min', v)}
          chips={OXY_DROPS_CHIPS}
          chipRange={{ min: 0, max: 100 }}
        />
        <EntryField
          name="drugs_iv_fluids"
          label="สารน้ำและยาอื่น"
          type="text"
          value={draft.drugs_iv_fluids}
          onChange={(v) => set('drugs_iv_fluids', v)}
        />
      </FoldedSection>

      <FoldedSection
        title="ปัสสาวะ"

        cols="grid-cols-2 sm:grid-cols-4"
        defaultOpen={
          draft.urine_volume_ml !== '' ||
          draft.urine_protein !== '' ||
          draft.urine_acetone !== '' ||
          draft.urine_glucose !== ''
        }
        note="ทุกครั้งที่ปัสสาวะ"
      >
        <EntryField
          name="urine_volume_ml"
          label="ปริมาตร"
          hint="มล."
          value={draft.urine_volume_ml}
          onChange={(v) => set('urine_volume_ml', v)}
        />
        <EntryField
          name="urine_protein"
          label="โปรตีน"
          value={draft.urine_protein}
          options={URINE_DIPSTICK_OPTIONS}
          onChange={(v) => set('urine_protein', v)}
        />
        <EntryField
          name="urine_acetone"
          label="อะซิโตน"
          value={draft.urine_acetone}
          options={URINE_DIPSTICK_OPTIONS}
          onChange={(v) => set('urine_acetone', v)}
        />
        <EntryField
          name="urine_glucose"
          label="น้ำตาล"
          value={draft.urine_glucose}
          options={URINE_DIPSTICK_OPTIONS}
          onChange={(v) => set('urine_glucose', v)}
        />
      </FoldedSection>

      <FoldedSection
        title="บันทึกเพิ่มเติม"

        cols="grid-cols-1"
        defaultOpen={draft.note !== ''}
      >
        <EntryField
          name="note"
          label="บันทึก"
          type="textarea"
          value={draft.note}
          onChange={(v) => set('note', v)}
          wide
        />
      </FoldedSection>
    </EntryDialog>
  );
}
