// VitalsTab — list + chart view of ipd_nurse_note rows.
// Batch 2.1 (this pass): switched data source from ipt_pregnancy_vital_sign
// to ipd_nurse_note (the comprehensive HOSxP nurse-note table). Dialog
// carries the header + core vitals + biometric + physical exam + obstetric
// + note sections; Batches 2.2 and 2.3 will expand it to the remaining
// ~40 fields (fluid I/O, scores, text blocks).
'use client';

import { useState } from 'react';
import useSWR from 'swr';
import { useBmsSession } from '@/hooks/useBmsSession';
import { deleteNurseNote, getPatientNurseNotes, upsertNurseNote } from '@/services/maternity-ward';
import type { NurseNoteRow } from '@/types/maternity-ward';
import { VitalSignChart } from '@/components/maternity/vitals/VitalSignChart';
import { VitalSignEntryDialog } from '@/components/maternity/VitalSignEntryDialog';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import { AddButton, FormButton, NoRecords, RecordTable, TabStatus } from '../shared/DrawerForm';
import { hosxpWriteErrorText } from '@/lib/actionable-errors';
import { formatHosxpDateTime } from '@/lib/hosxp-date';

type DialogState =
  | { open: false }
  | { open: true; mode: 'add'; row: null }
  | { open: true; mode: 'edit'; row: NurseNoteRow };

export function VitalsTab({ an }: { an: string }) {
  const { config, userInfo, marketplaceToken } = useBmsSession();
  const { data, error, isLoading, mutate } = useSWR<NurseNoteRow[]>(
    config ? ['nurse-notes', config.apiUrl, an] : null,
    () => getPatientNurseNotes(config!, an),
  );

  const [dialog, setDialog] = useState<DialogState>({ open: false });
  const [saving, setSaving] = useState(false);
  const [writeError, setWriteError] = useState<string | null>(null);

  // A reload that fails behind an open form must not take the form, and what was
  // typed in it, away.
  if (!config || isLoading || (error && !dialog.open)) {
    return <TabStatus hasSession={!!config} error={error as Error | undefined} />;
  }

  const hcode = userInfo?.hospcode ?? '';
  const rows = data ?? [];
  const isEmpty = rows.length === 0;

  function openAdd() {
    setWriteError(null);
    setDialog({ open: true, mode: 'add', row: null });
  }
  function openEdit(row: NurseNoteRow) {
    if (row.nurse_note_id === undefined) return;
    setWriteError(null);
    setDialog({ open: true, mode: 'edit', row });
  }
  function closeDialog() {
    setDialog({ open: false });
  }

  async function handleSave(payload: Partial<NurseNoteRow>) {
    if (!config || !userInfo) return;
    setSaving(true);
    setWriteError(null);
    try {
      await upsertNurseNote(config, userInfo, an, payload, hcode);
      await mutate();
      closeDialog();
    } catch (e) {
      setWriteError(hosxpWriteErrorText('บันทึกสัญญาณชีพ', e));
      void mutate();
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(id: number) {
    if (!config || !userInfo) return;
    setSaving(true);
    setWriteError(null);
    try {
      await deleteNurseNote(config, userInfo, id, hcode);
      await mutate();
      closeDialog();
    } catch (e) {
      setWriteError(hosxpWriteErrorText('ลบสัญญาณชีพ', e));
      void mutate();
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="p-4">
      <Tabs defaultValue="chart" className="gap-3">
        <div className="flex items-center gap-3">
          <TabsList variant="line" className="justify-start">
            <TabsTrigger value="chart">กราฟ</TabsTrigger>
            <TabsTrigger value="table">ตาราง</TabsTrigger>
          </TabsList>
          <AddButton onClick={openAdd} disabled={dialog.open} className="ml-auto">
            เพิ่มข้อมูลใหม่
          </AddButton>
        </div>

        <TabsContent value="chart">
          <div className="overflow-auto">
            <VitalSignChart an={an} config={config} marketplaceToken={marketplaceToken} />
          </div>
        </TabsContent>

        <TabsContent value="table">
          {isEmpty ? (
            <NoRecords>
              กดปุ่ม <strong>เพิ่มข้อมูลใหม่</strong> ด้านบนเพื่อบันทึกครั้งแรก
            </NoRecords>
          ) : (
            <RecordTable
              columns={[
                { label: 'วันที่และเวลา' },
                { label: 'ชีพจร' },
                { label: 'ความดัน' },
                { label: 'อุณหภูมิ' },
                { label: 'หายใจ' },
                { label: 'SpO₂' },
                { label: 'การจัดการ', end: true },
              ]}
            >
              {rows.map((row, i) => {
                const id = row.nurse_note_id;
                return (
                  <tr key={id ?? i}>
                    <td className="tabular-nums">
                      {formatHosxpDateTime(row.note_date, row.note_time) ?? '—'}
                    </td>
                    <td>{row.pulse ?? '—'}</td>
                    <td>
                      {row.bp_systolic ?? '—'}/{row.bp_diastolic ?? '—'}
                    </td>
                    <td>{row.temperature ?? '—'}</td>
                    <td>{row.respiratory_rate ?? '—'}</td>
                    <td>{row.spo2_ra ?? '—'}</td>
                    <td className="text-right">
                      <FormButton
                        small
                        onClick={() => openEdit(row)}
                        disabled={dialog.open || id === undefined}
                        title={id === undefined ? 'รายการนี้ไม่มีรหัสจาก HOSxP จึงแก้ไขที่นี่ไม่ได้' : ''}
                      >
                        แก้ไข
                      </FormButton>
                    </td>
                  </tr>
                );
              })}
            </RecordTable>
          )}
        </TabsContent>
      </Tabs>

      {dialog.open && (
        <VitalSignEntryDialog
          key={dialog.mode === 'edit' ? `edit-${dialog.row.nurse_note_id}` : 'add'}
          open
          mode={dialog.mode}
          initialRow={dialog.mode === 'edit' ? dialog.row : null}
          saving={saving}
          writeError={writeError}
          onSave={(payload) => void handleSave(payload)}
          onDelete={(id) => void handleDelete(id)}
          onCancel={closeDialog}
        />
      )}
    </div>
  );
}
