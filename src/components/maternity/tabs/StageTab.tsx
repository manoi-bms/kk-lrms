// StageTab — labor-stage data entry covering BOTH ipt_labour and the legacy
// `labor` table (delivery outcome). Save writes both sequentially; if the
// first succeeds and the second fails, an inline Thai message names the
// failed side and the failed side stays editable.
//
// Bug fixed (2026-04-28): the previous version returned early with
// "ไม่พบข้อมูล" when both rows were null — typical for fresh admissions —
// hiding the edit button entirely so users couldn't enter data. Now the
// form always renders; auto-enters edit mode when no data exists; save
// dispatches insert vs. update based on whether each row was found.
//
// Field set expanded per HOSxPLaborPackage_FULL.md `labor` schema to surface
// the canonical 5-stage timeline (onset → 3cm → full dilation → birth →
// placenta) the original 6-field port was missing.
'use client';

import { useEffect, useMemo, useState } from 'react';
import useSWR from 'swr';
import { useBmsSession } from '@/hooks/useBmsSession';
import {
  getPatientLabor,
  getPatientLabour,
  getPatientPartograph,
  upsertLabor,
  upsertLabour,
} from '@/services/maternity-ward';
import type { LaborRecord, LabourRecord, PartographRow } from '@/types/maternity-ward';
import { cn } from '@/lib/utils';
import {
  EditActions,
  FieldLabel,
  FormError,
  FormField,
  FormInput,
  FormNotice,
  FormSection,
  TabStatus,
  TabTitle,
} from '../shared/DrawerForm';
import { hosxpWriteErrorText } from '@/lib/actionable-errors';
import { formatHosxpDateTime } from '@/lib/hosxp-date';

// ─── Draft state ──────────────────────────────────────────────────────────

interface DraftState {
  // ipt_labour summary
  labour_g: string;
  labour_ga: string;
  anc_count: string;
  // labor (delivery outcome) — labs
  mother_gvalue: string;
  mother_hct: string;
  mother_aging: string;
  // labor — stage timeline (date + time pairs)
  start_date: string;
  start_time: string;
  cervical_3cm_date: string;
  cervical_3cm_time: string;
  close_date: string;
  close_time: string;
  finish_date: string;
  finish_time: string;
  other_date: string;
  other_time: string;
}

function blankDraft(): DraftState {
  return {
    labour_g: '',
    labour_ga: '',
    anc_count: '',
    mother_gvalue: '',
    mother_hct: '',
    mother_aging: '',
    start_date: '',
    start_time: '',
    cervical_3cm_date: '',
    cervical_3cm_time: '',
    close_date: '',
    close_time: '',
    finish_date: '',
    finish_time: '',
    other_date: '',
    other_time: '',
  };
}

function strField(row: Record<string, unknown> | null | undefined, k: string): string {
  if (!row) return '';
  const v = row[k];
  if (v === null || v === undefined) return '';
  return String(v);
}

// Derive the first three Stage milestones from Partograph observations:
//   - onset (labour_startdate/time)            ← earliest observe_datetime
//   - active phase (labour_cervical_3cm_date/time) ← first observation
//                                                with cervical_dilation_cm ≥ 3
//   - full dilation (labour_closedate/time)    ← first observation
//                                                with cervical_dilation_cm ≥ 10
// Birth (labour_finishdate/time) and placenta (labour_otherdate/time) stay
// manual — the partograph doesn't carry an explicit birth marker. Manual
// values entered on the Stage tab always win over derived ones (see
// rowsToDraft below); we only fill blanks.
interface DerivedTimes {
  start_date: string;
  start_time: string;
  cervical_3cm_date: string;
  cervical_3cm_time: string;
  close_date: string;
  close_time: string;
}

function splitDateTime(observeDt: string): { date: string; time: string } {
  // observe_datetime comes back as 'YYYY-MM-DD HH:mm:ss' or 'YYYY-MM-DDTHH:mm:ss…'
  // Normalize either by extracting the first 10 + the next 8 chars.
  if (!observeDt) return { date: '', time: '' };
  const sep = observeDt.indexOf('T') >= 0 ? 'T' : ' ';
  const [date, rest = ''] = observeDt.split(sep);
  return { date: date ?? '', time: rest.slice(0, 8) };
}

function deriveStageTimesFromPartograph(rows: PartographRow[] | undefined): DerivedTimes {
  const empty: DerivedTimes = {
    start_date: '',
    start_time: '',
    cervical_3cm_date: '',
    cervical_3cm_time: '',
    close_date: '',
    close_time: '',
  };
  if (!rows || rows.length === 0) return empty;
  // Ascending sort so [0] is the earliest observation.
  const sorted = [...rows].sort((a, b) => a.observe_datetime.localeCompare(b.observe_datetime));
  const earliest = sorted[0];
  const first3cm = sorted.find((r) => (r.cervical_dilation_cm ?? -1) >= 3);
  const firstFull = sorted.find((r) => (r.cervical_dilation_cm ?? -1) >= 10);

  const onset = earliest ? splitDateTime(earliest.observe_datetime) : { date: '', time: '' };
  const active = first3cm ? splitDateTime(first3cm.observe_datetime) : { date: '', time: '' };
  const full = firstFull ? splitDateTime(firstFull.observe_datetime) : { date: '', time: '' };

  return {
    start_date: onset.date,
    start_time: onset.time,
    cervical_3cm_date: active.date,
    cervical_3cm_time: active.time,
    close_date: full.date,
    close_time: full.time,
  };
}

// Fill blanks from `derived`, but never override a value the nurse already
// typed on the labor row.
function preferLabor(stored: string, derived: string): string {
  return stored !== '' ? stored : derived;
}

function rowsToDraft(
  labour: LabourRecord | null | undefined,
  labor: LaborRecord | null | undefined,
  partograph?: PartographRow[],
): DraftState {
  const d = blankDraft();
  if (labour) {
    d.labour_g = labour.g?.toString() ?? '';
    d.labour_ga = labour.ga?.toString() ?? '';
    d.anc_count = labour.anc_count?.toString() ?? '';
  }
  if (labor) {
    const lr = labor as Record<string, unknown>;
    d.mother_gvalue = labor.mother_gvalue?.toString() ?? '';
    d.mother_hct = labor.mother_hct?.toString() ?? '';
    d.mother_aging = labor.mother_aging?.toString() ?? '';
    d.start_date = strField(lr, 'labour_startdate');
    d.start_time = strField(lr, 'labour_starttime');
    d.cervical_3cm_date = strField(lr, 'labour_cervical_3cm_date');
    d.cervical_3cm_time = strField(lr, 'labour_cervical_3cm_time');
    d.close_date = strField(lr, 'labour_closedate');
    d.close_time = strField(lr, 'labour_closetime');
    d.finish_date = strField(lr, 'labour_finishdate');
    d.finish_time = strField(lr, 'labour_finishtime');
    d.other_date = strField(lr, 'labour_otherdate');
    d.other_time = strField(lr, 'labour_othertime');
  }
  // Auto-fill stage-1/2/3 timestamps from partograph observations when the
  // labor row didn't store them. Manual-entered values always win.
  const derived = deriveStageTimesFromPartograph(partograph);
  d.start_date = preferLabor(d.start_date, derived.start_date);
  d.start_time = preferLabor(d.start_time, derived.start_time);
  d.cervical_3cm_date = preferLabor(d.cervical_3cm_date, derived.cervical_3cm_date);
  d.cervical_3cm_time = preferLabor(d.cervical_3cm_time, derived.cervical_3cm_time);
  d.close_date = preferLabor(d.close_date, derived.close_date);
  d.close_time = preferLabor(d.close_time, derived.close_time);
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

/** One moment of the labour: its date and its time, under one name. */
function TimePair({
  label,
  date,
  time,
  onDate,
  onTime,
  ariaDate,
  ariaTime,
  readOnly,
}: {
  label: string;
  date: string;
  time: string;
  onDate: (v: string) => void;
  onTime: (v: string) => void;
  ariaDate: string;
  ariaTime: string;
  readOnly: boolean;
}) {
  if (readOnly) {
    return (
      <div>
        <FieldLabel>{label}</FieldLabel>
        <div
          className={cn(
            'text-body-lg tabular-nums',
            date ? 'font-semibold text-ink' : 'text-ink-muted',
          )}
        >
          {formatHosxpDateTime(date, time) ?? '—'}
        </div>
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-1">
      <FieldLabel>{label}</FieldLabel>
      <div className="grid grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)] gap-2">
        <FormInput ariaLabel={ariaDate} value={date} onChange={onDate} type="date" />
        <FormInput ariaLabel={ariaTime} value={time} onChange={onTime} type="time" />
      </div>
    </div>
  );
}

// ─── Main ──────────────────────────────────────────────────────────────────

export function StageTab({ an }: { an: string }) {
  const { config, userInfo } = useBmsSession();
  const labour = useSWR<LabourRecord | null>(config ? ['labour', config.apiUrl, an] : null, () =>
    getPatientLabour(config!, an),
  );
  const labor = useSWR<LaborRecord | null>(config ? ['labor', config.apiUrl, an] : null, () =>
    getPatientLabor(config!, an),
  );
  // Partograph observations feed the derived stage-1/2/3 timestamps. We
  // tolerate failures here (treated as "no derivation available") so a
  // partograph fetch error doesn't block manual stage entry.
  const partograph = useSWR<PartographRow[]>(
    config ? ['partograph', config.apiUrl, an] : null,
    () => getPatientPartograph(config!, an),
  );

  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<DraftState>(() => blankDraft());
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  // Pre-compute derived times so the section header can show a count + source
  // hint even when the user has already filled the labor row manually.
  const derivedTimes = useMemo(
    () => deriveStageTimesFromPartograph(partograph.data),
    [partograph.data],
  );

  const labourReady = !labour.isLoading && !labour.error;
  const laborReady = !labor.isLoading && !labor.error;
  // Partograph readiness intentionally NOT a blocker — derive runs whenever
  // its data lands, but the form is usable even before partograph loads.
  useEffect(() => {
    if (!labourReady || !laborReady) return;
    if (editing) return;
    setDraft(rowsToDraft(labour.data, labor.data, partograph.data));
    if (labour.data === null && labor.data === null) {
      setEditing(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [labourReady, laborReady, labour.data, labor.data, partograph.data]);

  const err = (labour.error ?? labor.error) as Error | undefined;
  if (!config || labour.isLoading || labor.isLoading || err) {
    return <TabStatus hasSession={!!config} error={err} />;
  }

  const hcode = userInfo?.hospcode ?? '';
  const labourExists = labour.data !== null;
  const laborExists = labor.data !== null;
  const noRowsYet = !labourExists && !laborExists;

  function startEdit() {
    setDraft(rowsToDraft(labour.data, labor.data, partograph.data));
    setSaveError(null);
    setEditing(true);
  }
  function cancel() {
    setDraft(rowsToDraft(labour.data, labor.data, partograph.data));
    setSaveError(null);
    setEditing(false);
  }

  async function save() {
    if (!config || !userInfo) return;
    setSaving(true);
    setSaveError(null);
    try {
      try {
        // Forward the surrogate PK on the update path — BMS REST endpoint
        // expects /api/rest/ipt_labour/{ipt_labour_id}, not /{an}.
        const labourFields: Partial<LabourRecord> & { ipt_labour_id?: number } = {
          g: toIntOrNull(draft.labour_g),
          ga: toIntOrNull(draft.labour_ga),
          anc_count: toIntOrNull(draft.anc_count),
        };
        if (labourExists && labour.data?.ipt_labour_id !== undefined) {
          labourFields.ipt_labour_id = labour.data.ipt_labour_id;
        }
        await upsertLabour(config, userInfo, an, labourFields, hcode, labourExists);
      } catch (e) {
        setSaveError(hosxpWriteErrorText('บันทึกข้อมูลการคลอด', e));
        return;
      }
      try {
        const laborFields: Partial<LaborRecord> & { laborid?: number } = {
          mother_gvalue: toIntOrNull(draft.mother_gvalue),
          mother_hct: toFloatOrNull(draft.mother_hct),
          mother_aging: toIntOrNull(draft.mother_aging),
          labour_startdate: toStrOrNull(draft.start_date),
          labour_starttime: toStrOrNull(draft.start_time),
          labour_cervical_3cm_date: toStrOrNull(draft.cervical_3cm_date),
          labour_cervical_3cm_time: toStrOrNull(draft.cervical_3cm_time),
          labour_closedate: toStrOrNull(draft.close_date),
          labour_closetime: toStrOrNull(draft.close_time),
          labour_finishdate: toStrOrNull(draft.finish_date),
          labour_finishtime: toStrOrNull(draft.finish_time),
          labour_otherdate: toStrOrNull(draft.other_date),
          labour_othertime: toStrOrNull(draft.other_time),
        };
        if (laborExists && labor.data?.laborid !== undefined) {
          laborFields.laborid = labor.data.laborid;
        }
        await upsertLabor(config, userInfo, an, laborFields, hcode, laborExists);
      } catch (e) {
        setSaveError(`ข้อมูลการคลอดบันทึกแล้ว แต่${hosxpWriteErrorText('บันทึกเวลาและข้อมูลมารดา', e)}`);
        return;
      }
      await Promise.all([labour.mutate(), labor.mutate()]);
      setEditing(false);
    } finally {
      setSaving(false);
    }
  }

  // Only the times the labour record itself does not hold.
  const recorded = labor.data as Record<string, unknown> | null | undefined;
  const fromPartograph = (
    [
      ['เริ่มเจ็บครรภ์', 'labour_startdate', derivedTimes.start_date, derivedTimes.start_time],
      [
        'ปากมดลูกเปิด 3 ซม.',
        'labour_cervical_3cm_date',
        derivedTimes.cervical_3cm_date,
        derivedTimes.cervical_3cm_time,
      ],
      ['ปากมดลูกเปิดหมด', 'labour_closedate', derivedTimes.close_date, derivedTimes.close_time],
    ] as const
  ).flatMap(([label, column, date, time]) => {
    const at = formatHosxpDateTime(date, time);
    return at && !recorded?.[column] ? [{ label, at }] : [];
  });

  return (
    <div className="space-y-4 p-4">
      {/* Title + action bar */}
      <TabTitle title="ระยะคลอด">
        <EditActions
          editing={editing}
          saving={saving}
          onEdit={startEdit}
          onCancel={cancel}
          onSave={save}
        />
      </TabTitle>

      {/* Empty-state banner — keeps "ไม่พบข้อมูล" phrase + adds CTA */}
      {noRowsYet && editing && (
        <FormNotice>
          ไม่พบข้อมูลระยะคลอดของผู้คลอดรายนี้ กรอกด้านล่างแล้วกด <strong>บันทึก</strong> เพื่อเริ่มบันทึก
        </FormNotice>
      )}

      <FormError>{saveError}</FormError>

      {/* Times the partograph filled in, so nobody takes them for typed ones. */}
      {fromPartograph.length > 0 && (
        <FormNotice>
          <p className="font-semibold">
            เติมเวลาจากพาร์โทกราฟให้แล้ว {fromPartograph.length} ช่อง ค่าที่บันทึกเองใช้แทนเสมอ
          </p>
          <ul className="mt-1 flex flex-wrap gap-x-5 text-ink-muted">
            {fromPartograph.map(({ label, at }) => (
              <li key={label}>
                {label} <span className="tabular-nums text-ink">{at}</span>
              </li>
            ))}
          </ul>
        </FormNotice>
      )}

      {/* Stage timeline — 5 milestones, each a date+time pair */}
      <FormSection title="เวลาของแต่ละระยะ" cols="grid-cols-1 sm:grid-cols-2 lg:grid-cols-3">
        <TimePair
          label="เริ่มเจ็บครรภ์"
          date={draft.start_date}
          time={draft.start_time}
          onDate={(v) => setDraft((d) => ({ ...d, start_date: v }))}
          onTime={(v) => setDraft((d) => ({ ...d, start_time: v }))}
          ariaDate="labour_startdate"
          ariaTime="labour_starttime"
          readOnly={!editing}
        />
        <TimePair
          label="ปากมดลูกเปิด 3 ซม."
          date={draft.cervical_3cm_date}
          time={draft.cervical_3cm_time}
          onDate={(v) => setDraft((d) => ({ ...d, cervical_3cm_date: v }))}
          onTime={(v) => setDraft((d) => ({ ...d, cervical_3cm_time: v }))}
          ariaDate="labour_cervical_3cm_date"
          ariaTime="labour_cervical_3cm_time"
          readOnly={!editing}
        />
        <TimePair
          label="ปากมดลูกเปิดหมด"
          date={draft.close_date}
          time={draft.close_time}
          onDate={(v) => setDraft((d) => ({ ...d, close_date: v }))}
          onTime={(v) => setDraft((d) => ({ ...d, close_time: v }))}
          ariaDate="labour_closedate"
          ariaTime="labour_closetime"
          readOnly={!editing}
        />
        <TimePair
          label="ทารกเกิด"
          date={draft.finish_date}
          time={draft.finish_time}
          onDate={(v) => setDraft((d) => ({ ...d, finish_date: v }))}
          onTime={(v) => setDraft((d) => ({ ...d, finish_time: v }))}
          ariaDate="labour_finishdate"
          ariaTime="labour_finishtime"
          readOnly={!editing}
        />
        <TimePair
          label="รกคลอด"
          date={draft.other_date}
          time={draft.other_time}
          onDate={(v) => setDraft((d) => ({ ...d, other_date: v }))}
          onTime={(v) => setDraft((d) => ({ ...d, other_time: v }))}
          ariaDate="labour_otherdate"
          ariaTime="labour_othertime"
          readOnly={!editing}
        />
      </FormSection>

      {/* Maternal labs */}
      <FormSection title="ข้อมูลมารดา" cols="grid-cols-2 sm:grid-cols-3 lg:grid-cols-4">
        <FormField
          label="ครรภ์ที่"
          ariaLabel="mother_gvalue"
          type="number"
          value={draft.mother_gvalue}
          onChange={(v) => setDraft((d) => ({ ...d, mother_gvalue: v }))}
          readOnly={!editing}
        />
        <FormField
          label="Hct"
          ariaLabel="mother_hct"
          type="number"
          value={draft.mother_hct}
          onChange={(v) => setDraft((d) => ({ ...d, mother_hct: v }))}
          readOnly={!editing}
          hint="%"
        />
        <FormField
          label="อายุ"
          ariaLabel="mother_aging"
          type="number"
          value={draft.mother_aging}
          onChange={(v) => setDraft((d) => ({ ...d, mother_aging: v }))}
          readOnly={!editing}
          hint="ปี"
        />
      </FormSection>

      {/* Labour summary — fields shared with PreLabourTab; kept here for
          backward-compat with existing tests that exercise labour_g etc. */}
      <FormSection title="การตั้งครรภ์" cols="grid-cols-2 sm:grid-cols-3 lg:grid-cols-4">
        <FormField
          label="ตั้งครรภ์ (G)"
          ariaLabel="labour_g"
          type="number"
          value={draft.labour_g}
          onChange={(v) => setDraft((d) => ({ ...d, labour_g: v }))}
          readOnly={!editing}
        />
        <FormField
          label="อายุครรภ์"
          ariaLabel="labour_ga"
          type="number"
          value={draft.labour_ga}
          onChange={(v) => setDraft((d) => ({ ...d, labour_ga: v }))}
          readOnly={!editing}
          hint="สัปดาห์"
        />
        <FormField
          label="ฝากครรภ์แล้ว"
          ariaLabel="anc_count"
          type="number"
          value={draft.anc_count}
          onChange={(v) => setDraft((d) => ({ ...d, anc_count: v }))}
          readOnly={!editing}
          hint="ครั้ง"
        />
      </FormSection>
    </div>
  );
}
