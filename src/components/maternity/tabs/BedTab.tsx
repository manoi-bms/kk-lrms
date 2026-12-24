// BedTab: where she is now, and every bed she has been in this admission. The
// history matters when an incident is reviewed: it says who moved her and why.
'use client';

import useSWR from 'swr';
import { useBmsSession } from '@/hooks/useBmsSession';
import { formatHosxpDateTime, formatStay } from '@/lib/hosxp-date';
import { getPatientBedMoves } from '@/services/maternity-ward';
import type { BedMoveRow, BedOccupancy } from '@/types/maternity-ward';
import { FormError, FormField, FormSection, NoRecords, TabTitle } from '../shared/DrawerForm';

function roomLabel({ roomname, roomno }: BedOccupancy): string {
  if (roomname && roomno && roomname !== roomno) return `${roomname} (${roomno})`;
  return roomname || roomno || '';
}

function place(
  ward: string | null | undefined,
  wardName: string | null | undefined,
  bedno: string | null | undefined,
  roomno?: string | null,
): string {
  return (
    [wardName || (ward && `วอร์ด ${ward}`), roomno && `ห้อง ${roomno}`, bedno && `เตียง ${bedno}`]
      .filter(Boolean)
      .join(' ') || 'ไม่ระบุตำแหน่ง'
  );
}

function MoveHistory({ moves }: { moves: BedMoveRow[] }) {
  return (
    <ol className="col-span-full divide-y divide-border">
      {moves.map((row, i) => {
        const first = !row.oward && !row.obedno;
        const to = place(row.nward, row.nward_name, row.nbedno, row.nroomno);
        return (
          <li
            key={row.iptbedmove_id ?? i}
            className="grid gap-x-6 gap-y-1 py-3 first:pt-0 sm:grid-cols-[13rem_minmax(0,1fr)]"
          >
            <span className="text-label tabular-nums text-ink-muted">
              {formatHosxpDateTime(row.movedate, row.movetime) ?? 'ไม่ทราบเวลา'}
            </span>
            <div className="min-w-0">
              <p className="text-body text-ink">
                {first ? 'รับไว้ที่ ' : `ย้ายจาก ${place(row.oward, row.oward_name, row.obedno)} ไป `}
                <span className="font-semibold">{to}</span>
              </p>
              {(row.movereason || row.staff) && (
                <p className="text-label text-ink-muted">
                  {[row.movereason && `เพราะ ${row.movereason}`, row.staff && `โดย ${row.staff}`]
                    .filter(Boolean)
                    .join(' ')}
                </p>
              )}
            </div>
          </li>
        );
      })}
    </ol>
  );
}

export function BedTab({ occupant }: { occupant: BedOccupancy | null }) {
  const { config } = useBmsSession();
  const moves = useSWR<BedMoveRow[]>(
    config && occupant ? ['bed-moves', config.apiUrl, occupant.an] : null,
    () => getPatientBedMoves(config!, occupant!.an),
  );

  if (!occupant) {
    return (
      <div className="p-4">
        <NoRecords>ปิดหน้าต่างนี้แล้วเลือกเตียงจากผังอีกครั้ง</NoRecords>
      </div>
    );
  }

  const rows = moves.data ?? [];

  return (
    <div className="space-y-5 p-4">
      <TabTitle title="เตียงปัจจุบัน" />
      <div className="grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-3">
        <FormField readOnly label="เตียง" value={occupant.bedno ?? ''} />
        <FormField readOnly label="ห้อง" value={roomLabel(occupant)} />
        <FormField readOnly label="ประเภทเตียง" value={occupant.bedtype ?? ''} />
        <FormField readOnly label="วอร์ด" value={occupant.ward} />
        <FormField
          readOnly
          label="รับไว้เมื่อ"
          value={formatHosxpDateTime(occupant.regdate, occupant.regtime) ?? ''}
        />
        <FormField
          readOnly
          label="อยู่มาแล้ว"
          value={formatStay(occupant.regdate, occupant.regtime) ?? ''}
        />
      </div>

      <FormSection title="ประวัติการย้ายเตียง" cols="grid-cols-1">
        {!config ? (
          <p className="text-label text-ink-muted">
            ดูประวัติไม่ได้ เพราะยังไม่ได้เชื่อมต่อ HOSxP ให้เปิดระบบนี้จาก HOSxP อีกครั้ง
          </p>
        ) : moves.error ? (
          <FormError>
            โหลดประวัติไม่สำเร็จ ตรวจสอบการเชื่อมต่อ HOSxP แล้วเปิดแท็บนี้อีกครั้ง (รายละเอียด:{' '}
            {(moves.error as Error).message})
          </FormError>
        ) : moves.isLoading ? (
          <p className="text-label text-ink-muted">กำลังโหลด…</p>
        ) : rows.length === 0 ? (
          <p className="text-label text-ink-muted">ยังไม่มีการย้ายเตียงตั้งแต่รับไว้</p>
        ) : (
          <MoveHistory moves={rows} />
        )}
      </FormSection>
    </div>
  );
}
