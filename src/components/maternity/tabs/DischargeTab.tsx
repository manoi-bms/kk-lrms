// DischargeTab — composite write to ipt + iptadm via dischargePatient.
//
// HOSxP source reference:
//   C:\Projects\BMS XE2 Application\BMS HOSxP XE\hosxpxe\HOSxPIPDRegistryPackage\
//     HOSxPIPDPatientAdmitDischargeEntryFrameUnit.{pas,dfm}
//
// Field semantics learned from the Delphi form:
//   - dchdate / dchtime           — when the patient was discharged
//   - dchtype  (varchar 2 FK)     — circumstances of discharge (dchtype master).
//   - dchstts  (varchar 2 FK)     — clinical outcome at discharge (dchstts master).
//   - dch_doctor                  — discharging doctor (free-text doctor code)
//   - ipt_spclty (varchar 2 FK)   — specialty at discharge (spclty master).
//                                   '03' = สูติกรรม (Obstetrics), maternity LR canon.
//   - dch_severe_type_id (int FK) — severity at discharge (ipt_severe_type, 1..4).
//   - followup (Y/N)              — whether followup is required.
//   - confirm_discharge (Y/N)     — CRITICAL gate. WARD_BEDS_OCCUPANCY filters
//                                   on confirm_discharge='N'; until this flips
//                                   to 'Y' the patient stays on the active ward
//                                   roster even with dchdate/dchtime filled.
//                                   Our service forces it to 'Y' on save.
'use client';

import { useEffect, useRef, useState } from 'react';
import useSWR from 'swr';
import { useBmsSession } from '@/hooks/useBmsSession';
import {
  dischargePatient,
  getPatientIptDischarge,
  getPatientReferOut,
  listDchStatuses,
  listDchTypes,
  listIptSevereTypes,
  listSpecialties,
  searchDoctors,
} from '@/services/maternity-ward';
import type { BedOccupancy } from '@/types/maternity-ward';
import { cn } from '@/lib/utils';
import { ReferOutDialog } from '../ReferOutDialog';
import { LookupAutocomplete, type LookupItem } from '../shared/LookupAutocomplete';
import { SimpleChipRow } from '../shared/DraggableChips';
import {
  FORM_INPUT,
  FieldLabel,
  FormButton,
  FormError,
  FormField,
  FormInput,
  FormNotice,
  FormSection,
  NoRecords,
  TabTitle,
} from '../shared/DrawerForm';
import { hosxpWriteErrorText } from '@/lib/actionable-errors';
import { formatHosxpDateTime, formatStay, withThaiOffset } from '@/lib/hosxp-date';

// ─── Helpers ───────────────────────────────────────────────────────────────

function todayIso(): string {
  const d = new Date();
  const p = (n: number) => n.toString().padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}
function nowHhmmss(): string {
  const d = new Date();
  const p = (n: number) => n.toString().padStart(2, '0');
  return `${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
}

interface DraftState {
  dchdate: string;
  dchtime: string;
  dchtype: string;
  dchstts: string;
  ipt_spclty: string;
  dch_severe_type_id: string; // empty = not set; numeric string otherwise
  dch_doctor: string;
  dch_doctor_name: string; // display label paired with dch_doctor
  followup: 'Y' | 'N';
  /** confirm_discharge — user-controlled toggle bound to ipt.confirm_discharge.
   *  'Y' = the patient is officially discharged (leaves the active-ward
   *  roster). 'N' = the dch fields exist as a draft but the admission is
   *  still open. Mirrors the Delphi form's cxDBCheckBox1; HOSxP NEVER auto-
   *  sets this — it's the operator's intent. */
  confirm_discharge: 'Y' | 'N';
}

// Maternity-LR canonical defaults — '01' (With Approval) for type, '04'
// (Normal Delivery) for status, '03' (สูติกรรม) for specialty. The nurse
// can change any before confirming. Date+time auto-fill to "now".
// confirm_discharge starts at 'N' (draft mode). The user must explicitly
// flip it to 'Y' to release the bed — same as the HOSxP checkbox.
const EMPTY_DRAFT: DraftState = {
  dchdate: '',
  dchtime: '',
  dchtype: '01',
  dchstts: '04',
  ipt_spclty: '03',
  dch_severe_type_id: '',
  dch_doctor: '',
  dch_doctor_name: '',
  followup: 'N',
  confirm_discharge: 'N',
};

// ─── Quick-scenario presets (common LR patterns) ───────────────────────────

/** A HOSxP code list as select options; the stored code stays choosable while
 *  the list is loading or does not hold it. */
function codeOptions(
  rows: ReadonlyArray<{ code: string; name: string }> | undefined,
  current: string,
): Array<{ value: string; label: string }> {
  const options = (rows ?? []).map(({ code, name }) => ({
    value: code,
    label: `${name} (${code})`,
  }));
  return options.some((o) => o.value === current)
    ? options
    : [{ value: current, label: current || '—' }, ...options];
}

interface ScenarioPreset {
  id: string;
  label: string;
  patch: Partial<DraftState>;
}

const SCENARIOS: ScenarioPreset[] = [
  {
    id: 'normal-home',
    label: 'คลอดปกติ ส่งกลับบ้าน',
    patch: { dchtype: '01', dchstts: '04', followup: 'N' },
  },
  {
    id: 'refer-out',
    label: 'ส่งต่อโรงพยาบาล',
    patch: { dchtype: '04', dchstts: '03', followup: 'Y' },
  },
  {
    id: 'ama',
    label: 'ขออนุญาตกลับเอง',
    patch: { dchtype: '02', dchstts: '03', followup: 'N' },
  },
  {
    id: 'stillbirth',
    label: 'ทารกเสียชีวิตในครรภ์',
    patch: { dchstts: '08', followup: 'Y' },
  },
];

// ─── Main ──────────────────────────────────────────────────────────────────

export function DischargeTab({ occupant }: { occupant: BedOccupancy | null }) {
  const { config, userInfo } = useBmsSession();
  const [draft, setDraft] = useState<DraftState>(EMPTY_DRAFT);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [draftSaved, setDraftSaved] = useState(false);
  const [discharged, setDischarged] = useState(false);
  const [activeScenario, setActiveScenario] = useState<string | null>(null);
  const [referDialogOpen, setReferDialogOpen] = useState(false);

  // Existing referout for this AN — drives the "ยังไม่มีข้อมูลส่งต่อ" warning
  // when dchtype='04' and presents an "edit" affordance otherwise.
  const referOut = useSWR(
    config && occupant ? ['referout', config.apiUrl, occupant.an] : null,
    () => getPatientReferOut(config!, occupant!.an),
    { revalidateOnFocus: false },
  );

  // Existing ipt discharge fields. Without this, reopening the drawer after
  // saving a draft showed an empty form — the data was on the server but
  // the tab never read it back. We hydrate the draft from this row when it
  // arrives and skip straight to the discharged-confirmation view if
  // confirm_discharge='Y' was already set on a previous save.
  const iptDch = useSWR(
    config && occupant ? ['ipt-discharge', config.apiUrl, occupant.an] : null,
    () => getPatientIptDischarge(config!, occupant!.an),
    { revalidateOnFocus: false },
  );

  // Hydrate draft from the ipt row exactly once per AN. We only seed when
  // the user hasn't already edited the form (discharged === false &&
  // saving === false); otherwise we'd clobber their in-progress changes
  // on revalidate. Non-null fields win over EMPTY_DRAFT defaults.
  const seededRef = useRef<string | null>(null);
  useEffect(() => {
    const row = iptDch.data;
    if (!row || !occupant) return;
    if (seededRef.current === occupant.an) return;
    seededRef.current = occupant.an;
    const str = (v: unknown): string => (v === null || v === undefined ? '' : String(v));
    const yn = (v: unknown): 'Y' | 'N' => (v === 'Y' ? 'Y' : 'N');
    setDraft((d) => ({
      ...d,
      dchdate: str(row.dchdate).slice(0, 10) || d.dchdate,
      dchtime: str(row.dchtime).slice(0, 8) || d.dchtime,
      dchtype: str(row.dchtype) || d.dchtype,
      dchstts: str(row.dchstts) || d.dchstts,
      ipt_spclty: str(row.ipt_spclty) || d.ipt_spclty,
      dch_severe_type_id: str(row.dch_severe_type_id),
      dch_doctor: str(row.dch_doctor),
      followup: yn(row.followup),
      confirm_discharge: yn(row.confirm_discharge),
    }));
    // If confirm_discharge='Y' was already saved, the patient is already
    // discharged in HOSxP — surface the confirmation view directly so the
    // operator sees the canonical "จำหน่ายแล้ว" summary instead of a
    // re-editable form.
    if (row.confirm_discharge === 'Y') setDischarged(true);
  }, [iptDch.data, occupant]);

  // Master-table fetches — small, cacheable, never invalidate on focus.
  const dchTypes = useSWR(
    config ? ['dchtype-list', config.apiUrl] : null,
    () => listDchTypes(config!),
    { revalidateOnFocus: false },
  );
  const dchStatuses = useSWR(
    config ? ['dchstts-list', config.apiUrl] : null,
    () => listDchStatuses(config!),
    { revalidateOnFocus: false },
  );
  const specialties = useSWR(
    config ? ['spclty-list', config.apiUrl] : null,
    () => listSpecialties(config!),
    { revalidateOnFocus: false },
  );
  const severeTypes = useSWR(
    config ? ['ipt-severe-type-list', config.apiUrl] : null,
    () => listIptSevereTypes(config!),
    { revalidateOnFocus: false },
  );

  // Auto-fill date+time on mount — only when the form is freshly empty.
  useEffect(() => {
    setDraft((d) =>
      d.dchdate === '' && d.dchtime === ''
        ? { ...d, dchdate: todayIso(), dchtime: nowHhmmss() }
        : d,
    );
  }, []);

  if (!occupant) {
    return (
      <div className="p-4">
        <NoRecords>ปิดหน้าต่างนี้แล้วเลือกเตียงจากผังอีกครั้ง</NoRecords>
      </div>
    );
  }

  const hcode = userInfo?.hospcode ?? '';
  const stay =
    draft.dchdate && draft.dchtime
      ? formatStay(
          occupant.regdate,
          occupant.regtime,
          new Date(withThaiOffset(`${draft.dchdate}T${draft.dchtime}`)),
        )
      : null;

  function nameForType(code: string): string | undefined {
    return dchTypes.data?.find((t) => t.dchtype === code)?.name;
  }
  function nameForStatus(code: string): string | undefined {
    return dchStatuses.data?.find((s) => s.dchstts === code)?.name;
  }
  function nameForSpclty(code: string): string | undefined {
    return specialties.data?.find((s) => s.spclty === code)?.name;
  }
  function nameForSeverity(id: string): string | undefined {
    if (id === '') return undefined;
    const n = Number(id);
    return severeTypes.data?.find((s) => s.ipt_severe_type_id === n)?.ipt_severe_type_name;
  }

  function applyScenario(s: ScenarioPreset) {
    setDraft((d) => ({ ...d, ...s.patch }));
    setActiveScenario(s.id);
  }

  // Toggle handler for confirm_discharge — matches HOSxP cxDBCheckBox1Click.
  // When the user flips Y→N the Delphi form clears all dch fields (unless
  // system var NO_CLEAR_ADMIT_STATE='Y'). We replicate that with a confirm
  // prompt so the nurse can keep their work in progress if it was a misclick.
  function toggleConfirmDischarge(next: 'Y' | 'N') {
    if (next === draft.confirm_discharge) return;
    if (next === 'N' && draft.confirm_discharge === 'Y') {
      // Down-toggle → ask before clearing.
      const ok = window.confirm('ยกเลิกการจำหน่ายหรือไม่ วันที่ เวลา ประเภท สถานะ และแพทย์ที่กรอกไว้จะถูกล้าง');
      if (!ok) return;
      setDraft((d) => ({
        ...d,
        confirm_discharge: 'N',
        dchdate: '',
        dchtime: '',
        dchtype: '01',
        dchstts: '04',
        dch_doctor: '',
        dch_doctor_name: '',
        // Preserve specialty + severity + followup — those are draft notes
        // that may stay valid across confirm cycles, matching HOSxP behavior
        // (only the 5 fields the Delphi handler nulls are wiped).
      }));
      return;
    }
    // N→Y is just a flag flip; values stay.
    setDraft((d) => ({ ...d, confirm_discharge: 'Y' }));
  }

  async function confirmAndSave() {
    if (!config || !userInfo || !occupant) return;
    // HOSxP cxButton1Click always rejects empty dchdate ("Invalid Discharge
    // Date"). Match that — even a draft save needs a real timestamp; the
    // confirm_discharge toggle separately decides whether the bed is
    // released.
    if (!draft.dchdate || !draft.dchtime) {
      setSaveError('กรุณาระบุวันที่และเวลาจำหน่าย');
      return;
    }
    // Date sanity from HOSxP: max=today, min=admit. Catches typos.
    if (draft.dchdate && draft.dchdate > todayIso()) {
      setSaveError('วันที่จำหน่ายต้องไม่อยู่ในอนาคต');
      return;
    }
    if (draft.dchdate && occupant.regdate && draft.dchdate < occupant.regdate.slice(0, 10)) {
      setSaveError('วันที่จำหน่ายต้องไม่ก่อนวันที่รับไว้');
      return;
    }
    // Per the user's spec: don't BLOCK when dchtype='04' and no referout
    // exists, but warn the operator before they commit. A confirm prompt
    // gives them the option to cancel, open the refer dialog, then re-save.
    if (draft.dchtype === '04' && !referOut.data) {
      const proceed = window.confirm(
        `ประเภทจำหน่ายเป็น "ส่งต่อ" แต่${
          referOut.error ? 'ตรวจไม่ได้ว่ามีข้อมูลส่งต่อแล้วหรือยัง' : 'ยังไม่มีข้อมูลส่งต่อในระบบ'
        } ยืนยันบันทึกโดยไม่กรอกข้อมูลส่งต่อหรือไม่`,
      );
      if (!proceed) return;
    }
    const promptText =
      draft.confirm_discharge === 'Y'
        ? 'ยืนยันการจำหน่ายผู้ป่วยหรือไม่ ผู้ป่วยจะออกจากรายชื่อเตียงทันที'
        : 'บันทึกร่างการจำหน่ายหรือไม่ ผู้ป่วยจะยังอยู่ในรายชื่อเตียง';
    if (!window.confirm(promptText)) return;
    setSaving(true);
    setSaveError(null);
    setDraftSaved(false);
    try {
      await dischargePatient(config, userInfo, hcode, {
        an: occupant.an,
        dchdate: draft.dchdate,
        dchtime: draft.dchtime,
        dchtype: draft.dchtype,
        dchstts: draft.dchstts,
        dch_doctor: draft.dch_doctor || null,
        ipt_spclty: draft.ipt_spclty || null,
        dch_severe_type_id:
          draft.dch_severe_type_id !== '' ? Number(draft.dch_severe_type_id) : null,
        followup: draft.followup,
        confirm_discharge: draft.confirm_discharge,
      });
      // Switch to the discharged-confirmation view ONLY when confirm_discharge='Y'.
      // For draft saves we stay on the form so the nurse can keep editing.
      if (draft.confirm_discharge === 'Y') setDischarged(true);
      else setDraftSaved(true);
    } catch (e) {
      setSaveError(
        hosxpWriteErrorText(draft.confirm_discharge === 'Y' ? 'จำหน่าย' : 'บันทึกร่างการจำหน่าย', e),
      );
    } finally {
      setSaving(false);
    }
  }

  const admitted = formatHosxpDateTime(occupant.regdate, occupant.regtime) ?? '';
  const leaving = draft.confirm_discharge === 'Y';

  if (discharged) {
    const at = formatHosxpDateTime(draft.dchdate, draft.dchtime);
    return (
      <div className="space-y-5 p-4">
        <TabTitle title="การจำหน่าย" note="จำหน่ายแล้ว" />
        <FormNotice tone="ok">ดำเนินการจำหน่ายเรียบร้อย{at && ` เมื่อ ${at}`}</FormNotice>
        <div className="grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-3">
          <FormField readOnly label="รับไว้เมื่อ" value={admitted} />
          <FormField readOnly label="ระยะเวลานอน" value={stay ?? ''} />
          <FormField
            readOnly
            label="ประเภทจำหน่าย"
            value={nameForType(draft.dchtype) ?? draft.dchtype}
          />
          <FormField
            readOnly
            label="สถานะจำหน่าย"
            value={nameForStatus(draft.dchstts) ?? draft.dchstts}
          />
          <FormField
            readOnly
            label="แผนก"
            value={nameForSpclty(draft.ipt_spclty) ?? draft.ipt_spclty}
          />
          <FormField
            readOnly
            label="ความรุนแรง"
            value={nameForSeverity(draft.dch_severe_type_id) ?? ''}
          />
          <FormField
            readOnly
            label="แพทย์ผู้สั่งจำหน่าย"
            value={draft.dch_doctor_name || draft.dch_doctor}
          />
          <FormField
            readOnly
            label="นัดติดตาม"
            value={draft.followup === 'Y' ? 'ต้องนัด' : 'ไม่ต้องนัด'}
          />
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5 p-4">
      <TabTitle title="การจำหน่าย" note={`ยังไม่มีการจำหน่าย รับไว้เมื่อ ${admitted || 'ไม่ทราบเวลา'}`} />

      {iptDch.error && (
        <FormError>
          อ่านข้อมูลจำหน่ายเดิมไม่ได้ ตรวจใน HOSxP ก่อนบันทึก เพราะค่าที่กรอกที่นี่จะแทนที่ของเดิม (รายละเอียด:{' '}
          {(iptDch.error as Error).message})
        </FormError>
      )}

      <div>
        <FieldLabel>เติมค่าตามกรณีที่พบบ่อย แล้วแก้ไขต่อได้</FieldLabel>
        <div className="mt-1.5">
          <SimpleChipRow
            ariaLabel="กรณีที่พบบ่อย"
            options={SCENARIOS.map(({ id, label }) => ({ value: id, label }))}
            selected={activeScenario ?? ''}
            onPick={(id) => {
              const scenario = SCENARIOS.find((s) => s.id === id);
              if (scenario) applyScenario(scenario);
            }}
          />
        </div>
      </div>

      <FormSection title="วันที่และผู้สั่งจำหน่าย" cols="grid-cols-1 sm:grid-cols-2 lg:grid-cols-4">
        <div className="flex flex-col gap-1">
          <FieldLabel required>วันที่จำหน่าย</FieldLabel>
          <FormInput
            ariaLabel="dchdate"
            type="date"
            value={draft.dchdate}
            onChange={(v) => setDraft((d) => ({ ...d, dchdate: v }))}
          />
        </div>
        <div className="flex flex-col gap-1">
          <FieldLabel required>เวลาจำหน่าย</FieldLabel>
          <FormInput
            ariaLabel="dchtime"
            type="time"
            value={draft.dchtime}
            onChange={(v) => setDraft((d) => ({ ...d, dchtime: v }))}
          />
          {stay && <p className="text-caption text-ink-muted">นอนโรงพยาบาล {stay}</p>}
        </div>
        <div className="flex flex-col gap-1 sm:col-span-2">
          <FieldLabel hint={draft.dch_doctor ? `รหัส ${draft.dch_doctor}` : undefined}>
            แพทย์ผู้สั่งจำหน่าย
          </FieldLabel>
          {config ? (
            <LookupAutocomplete
              ariaLabel="dch_doctor"
              placeholder="พิมพ์ชื่อหรือรหัสแพทย์"
              value={draft.dch_doctor}
              valueLabel={draft.dch_doctor_name}
              fetch={async (q) => {
                const rows = await searchDoctors(config, q);
                return rows.map<LookupItem>((r) => ({
                  value: r.code,
                  primary: r.name,
                  secondary: r.code,
                }));
              }}
              onPick={(it) =>
                setDraft((d) => ({ ...d, dch_doctor: it.value, dch_doctor_name: it.primary }))
              }
            />
          ) : (
            <input aria-label="dch_doctor" className={FORM_INPUT} disabled />
          )}
        </div>
      </FormSection>

      <FormSection title="ผลการรักษา" cols="grid-cols-1 sm:grid-cols-2 lg:grid-cols-3">
        <FormField
          label="ประเภทจำหน่าย"
          ariaLabel="dchtype"
          value={draft.dchtype}
          onChange={(v) => setDraft((d) => ({ ...d, dchtype: v }))}
          options={codeOptions(
            dchTypes.data?.map((t) => ({ code: t.dchtype, name: t.name })),
            draft.dchtype,
          )}
        />
        <FormField
          label="สถานะจำหน่าย"
          ariaLabel="dchstts"
          value={draft.dchstts}
          onChange={(v) => setDraft((d) => ({ ...d, dchstts: v }))}
          options={codeOptions(
            dchStatuses.data?.map((t) => ({ code: t.dchstts, name: t.name })),
            draft.dchstts,
          )}
        />
        <FormField
          label="แผนกที่จำหน่าย"
          ariaLabel="ipt_spclty"
          value={draft.ipt_spclty}
          onChange={(v) => setDraft((d) => ({ ...d, ipt_spclty: v }))}
          options={codeOptions(
            specialties.data?.map((t) => ({ code: t.spclty, name: t.name })),
            draft.ipt_spclty,
          )}
        />
        <div className="flex flex-col gap-1.5 lg:col-span-2">
          <FieldLabel>ความรุนแรงตอนจำหน่าย</FieldLabel>
          <SimpleChipRow
            ariaLabel="ความรุนแรงตอนจำหน่าย"
            options={[
              { value: '', label: 'ไม่ระบุ' },
              ...(severeTypes.data ?? []).map((t) => ({
                value: String(t.ipt_severe_type_id),
                label: t.ipt_severe_type_name.trim(),
              })),
            ]}
            selected={draft.dch_severe_type_id}
            onPick={(v) => setDraft((d) => ({ ...d, dch_severe_type_id: v }))}
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <FieldLabel>นัดติดตาม</FieldLabel>
          <SimpleChipRow
            ariaLabel="นัดติดตาม"
            options={[
              { value: 'N', label: 'ไม่ต้องนัด' },
              { value: 'Y', label: 'ต้องนัด' },
            ]}
            selected={draft.followup}
            onPick={(v) => setDraft((d) => ({ ...d, followup: v === 'Y' ? 'Y' : 'N' }))}
          />
        </div>
      </FormSection>

      {/* The referral is a separate record: discharging does not create it. */}
      {draft.dchtype === '04' && (
        <FormNotice tone={referOut.data ? 'ok' : 'warn'}>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0 flex-1 basis-72">
              <p className="font-semibold">
                {referOut.data
                  ? `มีข้อมูลส่งต่อแล้ว${referOut.data.refer_hospcode ? ` ปลายทาง ${referOut.data.refer_hospcode}` : ''}`
                  : referOut.error
                    ? 'ตรวจไม่ได้ว่ามีข้อมูลส่งต่อแล้วหรือยัง'
                    : 'ยังไม่มีข้อมูลส่งต่อ'}
              </p>
              <p>
                {referOut.data
                  ? 'ตรวจรายละเอียดก่อนยืนยันการจำหน่าย'
                  : 'กรอกโรงพยาบาลปลายทาง เหตุผล และการรักษาที่ให้ก่อนส่ง'}
              </p>
            </div>
            <FormButton
              tone={referOut.data ? 'quiet' : 'primary'}
              onClick={() => setReferDialogOpen(true)}
              disabled={!config}
            >
              {referOut.data ? 'แก้ไขข้อมูลส่งต่อ' : 'เพิ่มข้อมูลส่งต่อ'}
            </FormButton>
          </div>
        </FormNotice>
      )}
      {(draft.dchstts === '08' || draft.dchstts === '09') && (
        <FormNotice tone="warn">
          สถานะนี้คือ{draft.dchstts === '08' ? 'ทารกเสียชีวิตในครรภ์' : 'เสียชีวิต'} ให้บันทึกการเสียชีวิตใน HOSxP
          ด้วย
        </FormNotice>
      )}

      {/* ipt.confirm_discharge: off keeps her on the ward list as a draft. */}
      <section className={cn('rounded-xl p-4', leaving ? 'bg-danger-tint' : 'bg-surface-muted')}>
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex min-w-0 flex-1 basis-80 items-start gap-3">
            <button
              type="button"
              role="switch"
              aria-checked={leaving}
              aria-label="confirm_discharge"
              onClick={() => toggleConfirmDischarge(leaving ? 'N' : 'Y')}
              className={cn(
                'relative mt-0.5 inline-flex h-7 w-12 shrink-0 items-center rounded-full outline-none transition-colors focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2',
                leaving ? 'bg-danger' : 'bg-ink-subtle',
              )}
            >
              <span
                aria-hidden="true"
                className={cn(
                  'inline-block h-5 w-5 rounded-full bg-surface-card transition-transform',
                  leaving ? 'translate-x-6' : 'translate-x-1',
                )}
              />
            </button>
            <div>
              <p className="text-body-lg font-semibold text-ink">จำหน่ายและคืนเตียง</p>
              <p className="text-label text-ink">
                {leaving
                  ? 'เมื่อบันทึก ผู้ป่วยจะออกจากรายชื่อเตียงทันที'
                  : 'ตอนนี้เป็นร่าง ผู้ป่วยยังอยู่ในรายชื่อเตียง เปิดสวิตช์เมื่อพร้อมจำหน่ายจริง'}
              </p>
            </div>
          </div>
          <FormButton
            tone={leaving ? 'confirm' : 'primary'}
            onClick={confirmAndSave}
            disabled={saving || !config}
            className="px-6"
          >
            {saving ? 'กำลังบันทึก…' : leaving ? 'ยืนยันการจำหน่าย' : 'บันทึกร่าง'}
          </FormButton>
        </div>
      </section>
      <FormError>{saveError}</FormError>
      {draftSaved && <FormNotice tone="ok">บันทึกร่างแล้ว ผู้ป่วยยังอยู่ในรายชื่อเตียง</FormNotice>}

      <ReferOutDialog
        open={referDialogOpen}
        config={config}
        userInfo={userInfo ?? null}
        hcode={hcode}
        an={occupant.an}
        hn={occupant.hn}
        defaultDate={draft.dchdate}
        defaultTime={draft.dchtime}
        onClose={() => setReferDialogOpen(false)}
        onSaved={() => {
          void referOut.mutate();
        }}
      />
    </div>
  );
}
