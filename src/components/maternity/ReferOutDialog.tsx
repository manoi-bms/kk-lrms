// ReferOutDialog — full-form modal for the discharge-by-transfer flow.
//
// HOSxP source reference:
//   ReferButtonClick in HOSxPIPDPatientAdmitDischargeEntryFrameUnit.pas
//     loads HOSxPReferPackage.bpl and opens HOSxPReferOutEntryForm.
//   The Delphi form is keyed by referout.vn = AN (one row per admission).
//
// Sections (matches the analysis we agreed on):
//   1. ปลายทาง (Destination)        — refer_hospcode + date/time + doctor + spclty
//   2. เหตุผลและประเภท              — refer_cause / refer_type / emergency level
//   3. ข้อมูลคลินิก (clinical brief) — pre_diagnosis, pdx, pmh, hpi, lab,
//                                     treatment, request, ptstatus
//   4. ทีมส่งต่อ (transit team)     — with_doctor / nurse / ambulance + plate
//
// Validation: refer_hospcode + refer_cause + refer_type are required.
// On INSERT, mintSerial mints referout_id; on UPDATE we forward it.
// hospcode + refer_hospcode are kept aligned in the service layer.
'use client';

import { useEffect, useState } from 'react';
import useSWR from 'swr';
import {
  getPatientReferOut,
  listReferCauses,
  listReferTypes,
  listReferoutEmergencyTypes,
  searchDoctors,
  searchHospcodes,
  searchIcd10,
  searchSpecialties,
  upsertReferOut,
} from '@/services/maternity-ward';
import type { ConnectionConfig, UserInfo } from '@/types/bms-browser';
import type { ReferOutRow } from '@/types/maternity-ward';
import { cn } from '@/lib/utils';
import { hosxpWriteErrorText } from '@/lib/actionable-errors';
import { SimpleChipRow } from './shared/DraggableChips';
import { FORM_INPUT, FieldLabel, FormButton, FormInput, FormSection } from './shared/DrawerForm';
import { EntryDialog } from './shared/EntryDialog';
import { LookupAutocomplete, type LookupItem } from './shared/LookupAutocomplete';

interface DraftState {
  referout_id?: number;
  refer_hospcode: string;
  refer_hospcode_name: string; // display label paired with refer_hospcode
  refer_date: string;
  refer_time: string;
  doctor: string; // doctor.code committed to DB
  doctor_name: string; // display label paired with doctor
  spclty: string;
  spclty_name: string; // display label paired with spclty
  refer_cause: string; // numeric string (master id) or '' for unset
  refer_type: string;
  referout_emergency_type_id: string;
  pre_diagnosis: string;
  pdx: string; // ICD10 code committed to DB
  pdx_name: string; // display label (Thai or English) paired with pdx
  pmh: string;
  hpi: string;
  lab_text: string;
  treatment_text: string;
  request_text: string;
  ptstatus_text: string;
  with_doctor: 'Y' | 'N';
  with_nurse: 'Y' | 'N';
  with_ambulance: 'Y' | 'N';
  car_registration_no: string;
}

const EMPTY_DRAFT: DraftState = {
  refer_hospcode: '',
  refer_hospcode_name: '',
  refer_date: '',
  refer_time: '',
  doctor: '',
  doctor_name: '',
  spclty: '03', // maternity-LR default
  spclty_name: 'สูติกรรม',
  refer_cause: '1',
  refer_type: '1',
  referout_emergency_type_id: '',
  pre_diagnosis: '',
  pdx: '',
  pdx_name: '',
  pmh: '',
  hpi: '',
  lab_text: '',
  treatment_text: '',
  request_text: '',
  ptstatus_text: '',
  with_doctor: 'N',
  with_nurse: 'Y',
  with_ambulance: 'Y',
  car_registration_no: '',
};

export interface ReferOutDialogProps {
  open: boolean;
  config: ConnectionConfig | null;
  userInfo: UserInfo | null;
  hcode: string;
  an: string;
  hn: string | null | undefined;
  /** Default refer date/time (typically the discharge date/time on the
   *  parent tab). Used only when no existing referout row is found. */
  defaultDate?: string;
  defaultTime?: string;
  onClose: () => void;
  /** Fired after a successful save so the parent tab can reflect that
   *  refer-out data now exists (clears the "no referral data" warning). */
  onSaved?: (row: ReferOutRow) => void;
}

/** A long clinical note: what was found, given or asked for. */
function NoteField({
  name,
  label,
  placeholder,
  value,
  onChange,
}: {
  name: string;
  label: string;
  placeholder: string;
  value: string;
  onChange: (v: string) => void;
}) {
  return (
    <div className="flex flex-col gap-1">
      <FieldLabel htmlFor={`refer-${name}`}>{label}</FieldLabel>
      <textarea
        id={`refer-${name}`}
        aria-label={name}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        rows={3}
        className={cn(FORM_INPUT, 'h-auto min-h-24 py-2 leading-relaxed')}
      />
    </div>
  );
}

function ChoiceField({
  label,
  required,
  options,
  selected,
  onPick,
  list,
}: {
  label: string;
  required?: boolean;
  options: ReadonlyArray<{ value: string; label: string }>;
  selected: string;
  onPick: (v: string) => void;
  /** The HOSxP list the options come from. */
  list?: { data?: unknown; error?: unknown; mutate: () => Promise<unknown> };
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <FieldLabel required={required}>{label}</FieldLabel>
      {list && list.data === undefined && (
        <div className="flex flex-wrap items-center gap-3 text-label text-ink-muted">
          <span>{list.error ? 'โหลดตัวเลือกไม่ได้' : 'กำลังโหลดตัวเลือก…'}</span>
          {!!list.error && (
            <FormButton small onClick={() => void list.mutate()}>
              ลองใหม่
            </FormButton>
          )}
        </div>
      )}
      {options.length > 0 && (
        <SimpleChipRow ariaLabel={label} options={options} selected={selected} onPick={onPick} />
      )}
    </div>
  );
}

const NOTES = [
  { name: 'pmh', label: 'ประวัติเดิม', placeholder: 'โรคประจำตัว การคลอดครั้งก่อน การผ่าตัด' },
  { name: 'hpi', label: 'ประวัติครั้งนี้', placeholder: 'อาการนำ ระยะเวลา การดำเนินโรค' },
  { name: 'lab_text', label: 'ผลตรวจทางห้องปฏิบัติการ', placeholder: 'Hb, Hct, หมู่เลือด ผลจองเลือด' },
  { name: 'treatment_text', label: 'การรักษาที่ให้ก่อนส่ง', placeholder: 'สารน้ำ ยา เลือดที่ให้แล้ว' },
  {
    name: 'request_text',
    label: 'สิ่งที่ขอให้ปลายทางทำ',
    placeholder: 'การตรวจ การรักษา หรือการผ่าตัดที่ต้องการ',
  },
  {
    name: 'ptstatus_text',
    label: 'อาการขณะส่ง',
    placeholder: 'สัญญาณชีพ ระดับความรู้สึกตัว สายน้ำเกลือที่ให้อยู่',
  },
] as const;

const yesNo = (yes: string, no: string) => [
  { value: 'N', label: no },
  { value: 'Y', label: yes },
];

/** Mounted per opening: every opening reads the earlier referral again and
 *  starts from it, never from what an earlier opening left behind. */
export function ReferOutDialog({ open, ...props }: ReferOutDialogProps) {
  return open ? <ReferOutForm {...props} /> : null;
}

function ReferOutForm({
  config,
  userInfo,
  hcode,
  an,
  hn,
  defaultDate,
  defaultTime,
  onClose,
  onSaved,
}: Omit<ReferOutDialogProps, 'open'>) {
  const [openingId] = useState(Math.random);
  const [draft, setDraft] = useState<DraftState>(EMPTY_DRAFT);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  // Lookups
  const causes = useSWR(
    config ? ['refer-cause-list', config.apiUrl] : null,
    () => listReferCauses(config!),
    { revalidateOnFocus: false },
  );
  const types = useSWR(
    config ? ['refer-type-list', config.apiUrl] : null,
    () => listReferTypes(config!),
    { revalidateOnFocus: false },
  );
  const emergencies = useSWR(
    config ? ['refer-emergency-list', config.apiUrl] : null,
    () => listReferoutEmergencyTypes(config!),
    { revalidateOnFocus: false },
  );

  // Existing referout — populates the dialog so the nurse can edit.
  const existing = useSWR<ReferOutRow | null>(
    config ? ['referout', config.apiUrl, an, openingId] : null,
    () => getPatientReferOut(config!, an),
    { revalidateOnFocus: false },
  );

  // Fill the form once the earlier record, or its absence, is known.
  useEffect(() => {
    const row = existing.data;
    if (row) {
      const num = (v: unknown): string => (v === null || v === undefined ? '' : String(v));
      const yn = (v: unknown): 'Y' | 'N' => (v === 'Y' ? 'Y' : 'N');
      // valueLabel fields stay empty on hydrate from existing row — the
      // LookupAutocomplete components show the raw code in the input until
      // the operator picks again. (Storing the resolved name on the row
      // would require denormalizing across writes; not worth the cost.)
      setDraft({
        referout_id: row.referout_id,
        refer_hospcode: num(row.refer_hospcode ?? row.hospcode),
        refer_hospcode_name: '',
        refer_date: num(row.refer_date).slice(0, 10) || defaultDate || '',
        refer_time: num(row.refer_time).slice(0, 8) || defaultTime || '',
        doctor: num(row.doctor),
        doctor_name: '',
        spclty: num(row.spclty) || '03',
        spclty_name: '',
        refer_cause: num(row.refer_cause) || '1',
        refer_type: num(row.refer_type) || '1',
        referout_emergency_type_id: num(row.referout_emergency_type_id),
        pre_diagnosis: num(row.pre_diagnosis),
        pdx: num(row.pdx),
        pdx_name: '',
        pmh: num(row.pmh),
        hpi: num(row.hpi),
        lab_text: num(row.lab_text),
        treatment_text: num(row.treatment_text),
        request_text: num(row.request_text),
        ptstatus_text: num(row.ptstatus_text),
        with_doctor: yn(row.with_doctor),
        with_nurse: yn(row.with_nurse),
        with_ambulance: yn(row.with_ambulance),
        car_registration_no: num(row.car_registration_no),
      });
    } else if (existing.data === null && !existing.isLoading) {
      // Fresh refer-out, no existing row.
      setDraft({
        ...EMPTY_DRAFT,
        refer_date: defaultDate ?? '',
        refer_time: defaultTime ?? '',
      });
    }
  }, [existing.data, existing.isLoading, defaultDate, defaultTime]);

  async function save() {
    if (!config || !userInfo) return;
    if (!draft.refer_hospcode.trim()) {
      setSaveError('กรุณาระบุโรงพยาบาลปลายทาง');
      return;
    }
    if (draft.refer_cause === '' || draft.refer_type === '') {
      setSaveError('กรุณาระบุเหตุผลและประเภทการส่งต่อ');
      return;
    }
    setSaving(true);
    setSaveError(null);
    try {
      const result = await upsertReferOut(
        config,
        userInfo,
        {
          referout_id: draft.referout_id,
          an,
          hn: hn ?? null,
          refer_hospcode: draft.refer_hospcode || null,
          refer_date: draft.refer_date || null,
          refer_time: draft.refer_time ? `${draft.refer_time}:00`.slice(0, 8) : null,
          doctor: draft.doctor || null,
          spclty: draft.spclty || null,
          refer_cause: draft.refer_cause !== '' ? Number(draft.refer_cause) : null,
          refer_type: draft.refer_type !== '' ? Number(draft.refer_type) : null,
          referout_emergency_type_id:
            draft.referout_emergency_type_id !== ''
              ? Number(draft.referout_emergency_type_id)
              : null,
          pre_diagnosis: draft.pre_diagnosis || null,
          pdx: draft.pdx || null,
          pmh: draft.pmh || null,
          hpi: draft.hpi || null,
          lab_text: draft.lab_text || null,
          treatment_text: draft.treatment_text || null,
          request_text: draft.request_text || null,
          ptstatus_text: draft.ptstatus_text || null,
          with_doctor: draft.with_doctor,
          with_nurse: draft.with_nurse,
          with_ambulance: draft.with_ambulance,
          car_registration_no: draft.car_registration_no || null,
        },
        hcode,
      );
      if (onSaved) onSaved(result);
      onClose();
    } catch (e) {
      setSaveError(hosxpWriteErrorText('บันทึกข้อมูลส่งต่อ', e));
    } finally {
      setSaving(false);
    }
  }

  const setF = <K extends keyof DraftState>(k: K, v: DraftState[K]) =>
    setDraft((d) => ({ ...d, [k]: v }));

  // The record is written whole, one per admission: without the earlier one a
  // save would add a second.
  const waiting = existing.data === undefined;
  const unread = waiting || !!existing.error;

  return (
    <EntryDialog
      open
      title="ส่งต่อโรงพยาบาล"
      status={
        <p className="text-label text-ink-muted">
          {unread
            ? !existing.error && 'กำลังโหลดข้อมูลเดิม…'
            : draft.referout_id !== undefined
              ? 'แก้ไขข้อมูลที่บันทึกไว้'
              : 'ยังไม่มีข้อมูลเดิม'}
        </p>
      }
      saving={saving}
      error={
        existing.error ? (
          <>
            {saveError && <p>{saveError}</p>}
            <span className="flex flex-wrap items-center justify-between gap-3">
              อ่านข้อมูลส่งต่อเดิมไม่ได้ จึงยังบันทึกไม่ได้ (รายละเอียด: {(existing.error as Error).message})
              <FormButton small onClick={() => void existing.mutate()}>
                ลองใหม่
              </FormButton>
            </span>
          </>
        ) : (
          saveError
        )
      }
      blocked={unread || !config || !userInfo ? 'รอข้อมูลเดิมจาก HOSxP' : undefined}
      enterSaves={false}
      onSubmit={() => void save()}
      onCancel={onClose}
    >
      {/* Locked until the earlier record is in: it would replace what was typed. */}
      <fieldset disabled={waiting} className="space-y-5 [&>section:first-child]:border-t-0">
        <FormSection title="ปลายทาง" cols="grid-cols-2 lg:grid-cols-4">
          <div className="flex flex-col gap-1 col-span-2">
            <FieldLabel required hint={draft.refer_hospcode && `รหัส ${draft.refer_hospcode}`}>
              โรงพยาบาลปลายทาง
            </FieldLabel>
            <LookupAutocomplete
              ariaLabel="refer_hospcode_search"
              placeholder="พิมพ์ชื่อหรือรหัสโรงพยาบาล"
              value={draft.refer_hospcode}
              valueLabel={draft.refer_hospcode_name}
              fetch={async (q) =>
                config
                  ? (await searchHospcodes(config, q)).map<LookupItem>((r) => ({
                      value: r.hospcode,
                      primary: r.name,
                      secondary: r.hospcode,
                    }))
                  : []
              }
              onPick={(it) =>
                setDraft((d) => ({
                  ...d,
                  refer_hospcode: it.value,
                  refer_hospcode_name: it.primary,
                }))
              }
            />
          </div>
          <div className="flex flex-col gap-1">
            <FieldLabel>วันที่ส่งต่อ</FieldLabel>
            <FormInput
              ariaLabel="refer_date"
              type="date"
              value={draft.refer_date}
              onChange={(v) => setF('refer_date', v)}
            />
          </div>
          <div className="flex flex-col gap-1">
            <FieldLabel>เวลาส่งต่อ</FieldLabel>
            <FormInput
              ariaLabel="refer_time"
              type="time"
              value={draft.refer_time.slice(0, 5)}
              onChange={(v) => setF('refer_time', v)}
            />
          </div>
          <div className="flex flex-col gap-1 col-span-2">
            <FieldLabel hint={draft.doctor && `รหัส ${draft.doctor}`}>แพทย์ผู้ส่งต่อ</FieldLabel>
            <LookupAutocomplete
              ariaLabel="refer_doctor"
              placeholder="พิมพ์ชื่อหรือรหัสแพทย์"
              value={draft.doctor}
              valueLabel={draft.doctor_name}
              fetch={async (q) =>
                config
                  ? (await searchDoctors(config, q)).map<LookupItem>((r) => ({
                      value: r.code,
                      primary: r.name,
                      secondary: r.code,
                    }))
                  : []
              }
              onPick={(it) =>
                setDraft((d) => ({ ...d, doctor: it.value, doctor_name: it.primary }))
              }
            />
          </div>
          <div className="flex flex-col gap-1 col-span-2">
            <FieldLabel hint={draft.spclty && `รหัส ${draft.spclty}`}>แผนกที่ส่งต่อ</FieldLabel>
            <LookupAutocomplete
              ariaLabel="refer_spclty"
              placeholder="พิมพ์ชื่อแผนก เช่น สูติกรรม"
              value={draft.spclty}
              valueLabel={draft.spclty_name}
              fetch={async (q) =>
                config
                  ? (await searchSpecialties(config, q)).map<LookupItem>((r) => ({
                      value: r.spclty,
                      primary: r.name,
                      secondary: r.spclty,
                    }))
                  : []
              }
              onPick={(it) =>
                setDraft((d) => ({ ...d, spclty: it.value, spclty_name: it.primary }))
              }
            />
          </div>
        </FormSection>

        <FormSection title="เหตุผลและความเร่งด่วน" cols="grid-cols-1">
          <ChoiceField
            label="เหตุผลการส่งต่อ"
            list={causes}
            required
            options={(causes.data ?? []).map((c) => ({ value: String(c.id), label: c.name }))}
            selected={draft.refer_cause}
            onPick={(v) => setF('refer_cause', v)}
          />
          <ChoiceField
            label="ประเภทการส่งต่อ"
            list={types}
            required
            options={(types.data ?? []).map((t) => ({
              value: String(t.refer_type),
              label: t.refer_type_name,
            }))}
            selected={draft.refer_type}
            onPick={(v) => setF('refer_type', v)}
          />
          <ChoiceField
            label="ระดับความเร่งด่วน"
            list={emergencies}
            options={[
              { value: '', label: 'ไม่ระบุ' },
              ...(emergencies.data ?? []).map((e) => ({
                value: String(e.referout_emergency_type_id),
                label: e.referout_emergency_type_name,
              })),
            ]}
            selected={draft.referout_emergency_type_id}
            onPick={(v) => setF('referout_emergency_type_id', v)}
          />
        </FormSection>

        <FormSection title="ข้อมูลที่ปลายทางต้องรู้" cols="grid-cols-1 sm:grid-cols-2">
          <div className="flex flex-col gap-1">
            <FieldLabel>วินิจฉัยเบื้องต้น</FieldLabel>
            <FormInput
              ariaLabel="pre_diagnosis"
              value={draft.pre_diagnosis}
              onChange={(v) => setF('pre_diagnosis', v)}
              placeholder="เช่น ตกเลือดหลังคลอด"
            />
          </div>
          <div className="flex flex-col gap-1">
            <FieldLabel hint={draft.pdx && `รหัส ${draft.pdx}`}>โรคหลักตาม ICD-10</FieldLabel>
            <LookupAutocomplete
              ariaLabel="pdx"
              placeholder="พิมพ์รหัสหรือชื่อโรค"
              value={draft.pdx}
              valueLabel={draft.pdx_name}
              fetch={async (q) =>
                config
                  ? (await searchIcd10(config, q)).map<LookupItem>((r) => ({
                      value: r.code,
                      primary: r.tname || r.name,
                      secondary: r.code,
                    }))
                  : []
              }
              onPick={(it) => setDraft((d) => ({ ...d, pdx: it.value, pdx_name: it.primary }))}
            />
          </div>
          {NOTES.map(({ name, label, placeholder }) => (
            <NoteField
              key={name}
              name={name}
              label={label}
              placeholder={placeholder}
              value={draft[name]}
              onChange={(v) => setF(name, v)}
            />
          ))}
        </FormSection>

        <FormSection title="ทีมส่งต่อและพาหนะ" cols="grid-cols-2 lg:grid-cols-4">
          <ChoiceField
            label="แพทย์ร่วมเดินทาง"
            options={yesNo('ไปด้วย', 'ไม่ไป')}
            selected={draft.with_doctor}
            onPick={(v) => setF('with_doctor', v === 'Y' ? 'Y' : 'N')}
          />
          <ChoiceField
            label="พยาบาลร่วมเดินทาง"
            options={yesNo('ไปด้วย', 'ไม่ไป')}
            selected={draft.with_nurse}
            onPick={(v) => setF('with_nurse', v === 'Y' ? 'Y' : 'N')}
          />
          <ChoiceField
            label="รถพยาบาล"
            options={yesNo('ใช้', 'ไม่ใช้')}
            selected={draft.with_ambulance}
            onPick={(v) => setF('with_ambulance', v === 'Y' ? 'Y' : 'N')}
          />
          <div className="flex flex-col gap-1">
            <FieldLabel>ทะเบียนรถ</FieldLabel>
            <FormInput
              ariaLabel="car_registration_no"
              value={draft.car_registration_no}
              onChange={(v) => setF('car_registration_no', v)}
              placeholder="กข 1234 ขอนแก่น"
            />
          </div>
        </FormSection>
      </fieldset>
    </EntryDialog>
  );
}
