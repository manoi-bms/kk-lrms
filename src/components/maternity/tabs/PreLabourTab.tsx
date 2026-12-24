// PreLabourTab — pre-labour data entry covering BOTH ipt_pregnancy and
// ipt_labour. Single Save writes both tables sequentially; if pregnancy
// succeeds and labour fails, the second-step error surfaces in a Thai inline
// message and the failed side stays editable.
//
// Bug fixed (2026-04-28): the previous version returned early with
// "ไม่พบข้อมูล" when both rows were null — typical for fresh admissions —
// hiding the edit button entirely so users couldn't enter data. Now the form
// always renders and auto-enters edit mode when no data exists. Save dispatches
// to insert vs. update based on whether the row was found.
//
// Field set expanded to match HOSxPIPDLaborPrecareEntryFrameUnit + ipt_labour
// schema per knowledge base: G/T/P/A/L counts, LMP, EDC, GA weeks + days,
// preg_no, anc_count, anc_complete, labor_date.
'use client';

import { useEffect, useState } from 'react';
import useSWR from 'swr';
import { useBmsSession } from '@/hooks/useBmsSession';
import {
  getPatientLabour,
  getPatientPregnancy,
  upsertLabour,
  upsertPregnancy,
} from '@/services/maternity-ward';
import type { LabourRecord, PregnancyRecord } from '@/types/maternity-ward';

interface DraftState {
  // ipt_pregnancy
  preg_number: string;
  anc_complete: string;
  labor_date: string;
  // ipt_labour
  g: string; // gravida
  t: string; // term
  p: string; // pre-term
  a: string; // abortion
  l: string; // living
  ga: string; // GA weeks
  ga_day: string; // GA days
  preg_no: string; // pregnancy number
  anc_count: string;
  lmp: string;
  edc: string;
  lmp_from_us: string;
}

function blankDraft(): DraftState {
  return {
    preg_number: '',
    anc_complete: '',
    labor_date: '',
    g: '',
    t: '',
    p: '',
    a: '',
    l: '',
    ga: '',
    ga_day: '',
    preg_no: '',
    anc_count: '',
    lmp: '',
    edc: '',
    lmp_from_us: '',
  };
}

function rowsToDraft(
  pregnancy: PregnancyRecord | null | undefined,
  labour: LabourRecord | null | undefined,
): DraftState {
  const d = blankDraft();
  if (pregnancy) {
    d.preg_number = pregnancy.preg_number?.toString() ?? '';
    d.anc_complete = pregnancy.anc_complete ?? '';
    d.labor_date = pregnancy.labor_date ?? '';
  }
  if (labour) {
    const lr = labour as Record<string, unknown>;
    d.g = labour.g?.toString() ?? '';
    d.ga = labour.ga?.toString() ?? '';
    d.anc_count = labour.anc_count?.toString() ?? '';
    d.t = (lr.t as number | null)?.toString() ?? '';
    d.p = (lr.p as number | null)?.toString() ?? '';
    d.a = (lr.a as number | null)?.toString() ?? '';
    d.l = (lr.l as number | null)?.toString() ?? '';
    d.ga_day = (lr.ga_day as number | null)?.toString() ?? '';
    d.preg_no = (lr.preg_no as number | null)?.toString() ?? '';
    d.lmp = (lr.lmp as string | null) ?? '';
    d.edc = (lr.edc as string | null) ?? '';
    d.lmp_from_us = (lr.lmp_from_us as string | null) ?? '';
  }
  return d;
}

function toIntOrNull(v: string): number | null {
  if (v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? Math.trunc(n) : null;
}
function toStrOrNull(v: string): string | null {
  return v === '' ? null : v;
}

const ANC_COMPLETE_OPTIONS = [
  { value: '', label: '—' },
  { value: 'Y', label: 'ครบ' },
  { value: 'N', label: 'ไม่ครบ' },
];
const YN_OPTIONS = [
  { value: '', label: '—' },
  { value: 'Y', label: 'ใช่' },
  { value: 'N', label: 'ไม่ใช่' },
];
import {
  EditActions,
  FormError,
  FormField,
  FormNotice,
  FormSection,
  TabStatus,
  TabTitle,
} from '../shared/DrawerForm';
import { hosxpWriteErrorText } from '@/lib/actionable-errors';

// ─── Main ──────────────────────────────────────────────────────────────────

export function PreLabourTab({ an }: { an: string }) {
  const { config, userInfo } = useBmsSession();
  const labour = useSWR<LabourRecord | null>(config ? ['labour', config.apiUrl, an] : null, () =>
    getPatientLabour(config!, an),
  );
  const pregnancy = useSWR<PregnancyRecord | null>(
    config ? ['pregnancy', config.apiUrl, an] : null,
    () => getPatientPregnancy(config!, an),
  );

  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<DraftState>(() => blankDraft());
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  // Auto-seed draft from server data once it arrives. Auto-enter edit mode
  // when both records are missing — fresh admission with no pre-labour rows
  // yet — so the user lands in a usable form rather than a blocked screen.
  const labourReady = !labour.isLoading && !labour.error;
  const pregnancyReady = !pregnancy.isLoading && !pregnancy.error;
  useEffect(() => {
    if (!labourReady || !pregnancyReady) return;
    if (editing) return; // don't clobber the user's in-progress edits
    setDraft(rowsToDraft(pregnancy.data, labour.data));
    if (pregnancy.data === null && labour.data === null) {
      setEditing(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [labourReady, pregnancyReady, pregnancy.data, labour.data]);

  const err = (labour.error ?? pregnancy.error) as Error | undefined;
  if (!config || labour.isLoading || pregnancy.isLoading || err) {
    return <TabStatus hasSession={!!config} error={err} />;
  }

  const hcode = userInfo?.hospcode ?? '';
  const pregnancyExists = pregnancy.data !== null;
  const labourExists = labour.data !== null;

  function startEdit() {
    setDraft(rowsToDraft(pregnancy.data, labour.data));
    setSaveError(null);
    setEditing(true);
  }

  function cancel() {
    setDraft(rowsToDraft(pregnancy.data, labour.data));
    setSaveError(null);
    setEditing(false);
  }

  async function save() {
    if (!config || !userInfo) return;
    setSaving(true);
    setSaveError(null);
    try {
      try {
        await upsertPregnancy(
          config,
          userInfo,
          an,
          {
            preg_number: toIntOrNull(draft.preg_number),
            anc_complete: toStrOrNull(draft.anc_complete),
            labor_date: toStrOrNull(draft.labor_date),
          },
          hcode,
          pregnancyExists,
        );
      } catch (e) {
        setSaveError(hosxpWriteErrorText('บันทึกข้อมูลการตั้งครรภ์', e));
        return;
      }
      try {
        // Forward the surrogate PK on the update path — BMS REST endpoint is
        // /api/rest/ipt_labour/{ipt_labour_id}, not /{an}. Same constraint
        // StageTab handles. Without this, an existing-row save fails with
        // "upsertLabour: update path requires fields.ipt_labour_id".
        const labourFields: Partial<LabourRecord> & { ipt_labour_id?: number } = {
          g: toIntOrNull(draft.g),
          ga: toIntOrNull(draft.ga),
          anc_count: toIntOrNull(draft.anc_count),
          t: toIntOrNull(draft.t),
          p: toIntOrNull(draft.p),
          a: toIntOrNull(draft.a),
          l: toIntOrNull(draft.l),
          ga_day: toIntOrNull(draft.ga_day),
          preg_no: toIntOrNull(draft.preg_no),
          lmp: toStrOrNull(draft.lmp),
          edc: toStrOrNull(draft.edc),
          lmp_from_us: toStrOrNull(draft.lmp_from_us),
        };
        if (labourExists && labour.data?.ipt_labour_id !== undefined) {
          labourFields.ipt_labour_id = labour.data.ipt_labour_id;
        }
        await upsertLabour(config, userInfo, an, labourFields, hcode, labourExists);
      } catch (e) {
        setSaveError(`ข้อมูลการตั้งครรภ์บันทึกแล้ว แต่${hosxpWriteErrorText('บันทึกข้อมูลการคลอด', e)}`);
        return;
      }
      await Promise.all([labour.mutate(), pregnancy.mutate()]);
      setEditing(false);
    } finally {
      setSaving(false);
    }
  }

  const noRowsYet = !pregnancyExists && !labourExists;

  return (
    <div className="space-y-4 p-4">
      {/* Title + action bar */}
      <TabTitle title="ข้อมูลก่อนคลอด">
        <EditActions
          editing={editing}
          saving={saving}
          onEdit={startEdit}
          onCancel={cancel}
          onSave={save}
        />
      </TabTitle>

      {/* Empty-state banner when no rows exist yet — phrase "ไม่พบข้อมูล"
           is intentional: the existing tests + clinical Thai conventions
           expect that exact phrase, and pairing it with a call-to-action
           keeps the banner informative rather than a dead-end. */}
      {noRowsYet && editing && (
        <FormNotice>
          ไม่พบข้อมูลก่อนคลอดของผู้คลอดรายนี้ กรอกด้านล่างแล้วกด <strong>บันทึก</strong> เพื่อเริ่มบันทึก
        </FormNotice>
      )}

      <FormError>{saveError}</FormError>

      {/* GTPAL — gravida / term / pre-term / abortion / living */}
      <FormSection title="ประวัติการตั้งครรภ์และการคลอด" cols="grid-cols-2 sm:grid-cols-5">
        <FormField
          label="ตั้งครรภ์ (G)"
          ariaLabel="labour_g"
          type="number"
          value={draft.g}
          onChange={(v) => setDraft((d) => ({ ...d, g: v }))}
          readOnly={!editing}
        />
        <FormField
          label="คลอดครบกำหนด (T)"
          ariaLabel="labour_t"
          type="number"
          value={draft.t}
          onChange={(v) => setDraft((d) => ({ ...d, t: v }))}
          readOnly={!editing}
        />
        <FormField
          label="คลอดก่อนกำหนด (P)"
          ariaLabel="labour_p"
          type="number"
          value={draft.p}
          onChange={(v) => setDraft((d) => ({ ...d, p: v }))}
          readOnly={!editing}
        />
        <FormField
          label="แท้ง (A)"
          ariaLabel="labour_a"
          type="number"
          value={draft.a}
          onChange={(v) => setDraft((d) => ({ ...d, a: v }))}
          readOnly={!editing}
        />
        <FormField
          label="บุตรมีชีวิต (L)"
          ariaLabel="labour_l"
          type="number"
          value={draft.l}
          onChange={(v) => setDraft((d) => ({ ...d, l: v }))}
          readOnly={!editing}
        />
      </FormSection>

      {/* Pregnancy data — ipt_pregnancy */}
      <FormSection title="การตั้งครรภ์ครั้งนี้" cols="grid-cols-2 sm:grid-cols-3 lg:grid-cols-4">
        <FormField
          label="ครรภ์ที่"
          ariaLabel="preg_no"
          type="number"
          value={draft.preg_no}
          onChange={(v) => setDraft((d) => ({ ...d, preg_no: v }))}
          readOnly={!editing}
          hint="1–20"
        />
        <FormField
          label="ครรภ์ที่ (ช่องเดิม)"
          ariaLabel="preg_number"
          type="number"
          value={draft.preg_number}
          onChange={(v) => setDraft((d) => ({ ...d, preg_number: v }))}
          readOnly={!editing}
        />
        <FormField
          label="ฝากครรภ์ครบ"
          ariaLabel="anc_complete"
          value={draft.anc_complete}
          onChange={(v) => setDraft((d) => ({ ...d, anc_complete: v }))}
          readOnly={!editing}
          options={ANC_COMPLETE_OPTIONS}
        />
        <FormField
          label="วันคลอด"
          ariaLabel="labor_date"
          type="date"
          value={draft.labor_date}
          onChange={(v) => setDraft((d) => ({ ...d, labor_date: v }))}
          readOnly={!editing}
        />
      </FormSection>

      {/* Labour record — ipt_labour */}
      <FormSection title="อายุครรภ์และการฝากครรภ์" cols="grid-cols-2 sm:grid-cols-3 lg:grid-cols-4">
        <FormField
          label="อายุครรภ์"
          ariaLabel="labour_ga"
          type="number"
          value={draft.ga}
          onChange={(v) => setDraft((d) => ({ ...d, ga: v }))}
          readOnly={!editing}
          hint="สัปดาห์"
        />
        <FormField
          label="เศษวันของอายุครรภ์"
          ariaLabel="ga_day"
          type="number"
          value={draft.ga_day}
          onChange={(v) => setDraft((d) => ({ ...d, ga_day: v }))}
          readOnly={!editing}
          hint="0–6"
        />
        <FormField
          label="ประจำเดือนครั้งสุดท้าย (LMP)"
          ariaLabel="lmp"
          type="date"
          value={draft.lmp}
          onChange={(v) => setDraft((d) => ({ ...d, lmp: v }))}
          readOnly={!editing}
        />
        <FormField
          label="กำหนดคลอด (EDC)"
          ariaLabel="edc"
          type="date"
          value={draft.edc}
          onChange={(v) => setDraft((d) => ({ ...d, edc: v }))}
          readOnly={!editing}
        />
        <FormField
          label="LMP ได้จากอัลตราซาวด์"
          ariaLabel="lmp_from_us"
          value={draft.lmp_from_us}
          onChange={(v) => setDraft((d) => ({ ...d, lmp_from_us: v }))}
          readOnly={!editing}
          options={YN_OPTIONS}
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
