// The kiosk wall display's labour table: high-risk women only, AN and HN but no
// names (anyone in the ward can read it). Its look is frozen; the pages use
// LaborRoster instead.
'use client';

import { useMemo } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { MIN_TEXT_PX } from '@/config/design-tokens';
import { classifyRiskLevel } from '@/config/risk-levels';
import { ANC_OPS } from '@/config/anc-ops';
import { RiskLevel } from '@/types/domain';
import { cn, buildPatientId } from '@/lib/utils';
import type { HighRiskPatient } from '@/types/api';
import { PartographCell, SectionLabel } from './shared';
import { MaternalScreenCell } from './MaternalScreenCell';

export interface KioskLaborTableProps {
  patients: HighRiskPatient[];
  isLoading?: boolean;
  maxRows?: number;
  /** ANC pressure shown in the empty state — with a quiet labor floor the
   *  panel would otherwise read as "nothing to watch" while high-risk
   *  pregnancies are approaching term. */
  ancFallback?: { hr3: number; dueSoon: number } | null;
  /** Server count for the header; the patients array can be capped. */
  totalActive?: number | null;
}

/** Kiosk CPD colour: kiosk palette, but the tier boundaries are the shared
 *  RISK_LEVELS rule (classifyRiskLevel) so a score reads the same on every screen. */
function kioskCpdColor(score: number): string {
  const level = classifyRiskLevel(score);
  return level === RiskLevel.HIGH ? 'var(--kiosk-high)' : level === RiskLevel.MEDIUM ? 'var(--kiosk-med)' : 'var(--kiosk-low)';
}

function KioskRiskChip({ riskLevel }: { riskLevel: string }) {
  const color =
    riskLevel === 'HIGH' ? 'var(--kiosk-high)' : riskLevel === 'MEDIUM' ? 'var(--kiosk-med)' : 'var(--kiosk-low)';
  return (
    <span
      data-risk={riskLevel}
      className={cn(
        'inline-block border px-1.5 py-0.5 text-center font-mono text-caption font-semibold tracking-[0.04em]',
        riskLevel === 'HIGH' && 'shadow-[0_0_8px_var(--kiosk-high)]',
      )}
      style={{ color, borderColor: color, background: 'transparent' }}
    >
      {riskLevel}
    </span>
  );
}

/** Where this woman is in her labour, for a board that lists everyone admitted
 *  and not yet discharged.
 *
 *  Both states are meaningful and neither is an error: รอคลอด is still in
 *  labour, คลอดแล้ว has given birth and is on the ward postpartum — still
 *  needing watching (PPH), which is exactly why she is not removed from the
 *  list. Deliberately NOT colour-coded on the risk palette: clinical risk is
 *  the RISK / CPD / PARTOGRAPH columns' job, and reusing those colours here
 *  would read as "delivered = safe". */
function LaborStageCell({ deliveredAt }: { deliveredAt: string | null }) {
  const delivered = Boolean(deliveredAt);
  return (
    <div style={{ fontSize: 13, lineHeight: 1.25 }}>
      <span
        className="inline-block border px-1.5 py-0.5 font-mono tracking-[0.04em] whitespace-nowrap"
        style={{
          color: delivered ? 'var(--kiosk-dim)' : 'var(--kiosk-ink)',
          borderColor: 'var(--kiosk-rule)',
          background: 'transparent',
        }}
      >
        {delivered ? 'คลอดแล้ว' : 'รอคลอด'}
      </span>
      {delivered && (
        <div className="font-mono" style={{ color: 'var(--kiosk-dim)', fontSize: MIN_TEXT_PX }}>
          {admitTime(deliveredAt)}
        </div>
      )}
    </div>
  );
}

function admitTime(iso: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  return d.toLocaleTimeString('th-TH', {
    timeZone: 'Asia/Bangkok',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
}

/** How long she has been admitted, as a duration.
 *
 *  Deliberately NOT formatRelativeTime: that collapses to a calendar date past
 *  24h, which hides the number that matters most. A woman on the labour board
 *  for three days is the single loudest signal on it — prolonged labour
 *  clinically, and a data-entry or discharge problem operationally (the
 *  รพ.น้ำพอง admissions sat for days behind an unchanged "08:28"). */
function admitElapsed(iso: string | null): string | null {
  if (!iso) return null;
  // Clock read lives here, not in the component body: reading it during render
  // trips react-hooks/purity. This mirrors formatRelativeTime, which the LAST
  // VITAL column beside this one already uses. The value refreshes on the
  // dashboard's normal SWR re-render rather than ticking on its own.
  const now = Date.now();
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return null;
  const mins = Math.floor((now - ms) / 60000);
  // Clock skew between the hospital's HOSxP and this server can put an
  // admission a few minutes in the future; show it as brand new, not negative.
  if (mins < 1) return 'เพิ่งรับ';
  if (mins < 60) return `${mins}น`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) {
    const rem = mins % 60;
    return rem === 0 ? `${hours}ชม` : `${hours}ชม ${rem}น`;
  }
  const days = Math.floor(hours / 24);
  const remH = hours % 24;
  return remH === 0 ? `${days}ว` : `${days}ว ${remH}ชม`;
}

function SkeletonRow() {
  return (
    <div
      className="grid items-center gap-2 border-b px-2 py-2"
      style={{ gridTemplateColumns: GRID_COLS, borderColor: 'var(--kiosk-rule)' }}
    >
      {COLUMNS.map((c) => (
        <div key={c.key} className="h-3 animate-pulse rounded bg-white/10" />
      ))}
    </div>
  );
}

// 'screen' (GC-W2) is a SEPARATE slot from 'partograph': maternal labor-triage
// screening axes never merge into partograph severity.
const COLUMNS = [
  { key: 'risk', label: 'RISK', w: '72px' },
  { key: 'anhn', label: 'AN / HN', w: '140px' },
  { key: 'ga', label: 'GA', w: '50px' },
  { key: 'cpd', label: 'CPD', w: '50px' },
  // minmax, not plain 1fr: each row is its own grid, and a long name would
  // otherwise resolve 1fr differently per row and break the columns.
  { key: 'hospital', label: 'HOSPITAL', w: 'minmax(180px, 1fr)' },
  { key: 'admit', label: 'ADMIT / นาน', w: '86px' },
  { key: 'labor', label: 'สถานะ', w: '92px' },
  { key: 'partograph', label: 'PARTOGRAPH', w: '120px' },
  { key: 'screen', label: 'คัดกรอง (เงา)', w: '130px' },
] as const;
const GRID_COLS = COLUMNS.map((c) => c.w).join(' ');

export function KioskLaborTable({
  patients,
  isLoading = false,
  maxRows,
  ancFallback,
  totalActive,
}: KioskLaborTableProps) {
  const router = useRouter();

  const shown = useMemo(() => {
    const high = patients.filter((p) => p.riskLevel === 'HIGH').sort((a, b) => b.cpdScore - a.cpdScore);
    return maxRows ? high.slice(0, maxRows) : high;
  }, [patients, maxRows]);

  const rule = 'var(--kiosk-rule)';
  const ink = 'var(--kiosk-ink)';
  const dim = 'var(--kiosk-dim)';

  return (
    <div>
      <SectionLabel idx={1} right={<span>AUTO-SORT · HIGH → MED · {totalActive ?? patients.length} ACTIVE</span>}>
        High-risk &amp; Active labor
      </SectionLabel>

      <div className="overflow-x-auto">
        <div
          className="grid gap-2 border-t border-b px-2 py-2 font-mono text-caption tracking-[0.1em]"
          style={{ gridTemplateColumns: GRID_COLS, color: dim, borderColor: rule }}
        >
          {COLUMNS.map((c) => (
            <div key={c.key}>{c.label}</div>
          ))}
        </div>

        {isLoading ? (
          Array.from({ length: 5 }).map((_, i) => <SkeletonRow key={i} />)
        ) : shown.length === 0 ? (
          <div className="border-b px-2 py-8 text-center font-mono text-caption" style={{ color: dim, borderColor: rule }}>
            <div>ไม่มีผู้คลอดเสี่ยงสูงในห้องคลอดขณะนี้</div>
            {ancFallback && (ancFallback.hr3 > 0 || ancFallback.dueSoon > 0) && (
              <div className="mt-2 flex flex-wrap items-center justify-center gap-x-3 gap-y-1">
                <span>เฝ้าระวังล่วงหน้า:</span>
                <Link
                  href="/pregnancies?risk=HR3"
                  className="underline decoration-dotted underline-offset-2"
                  style={{ color: 'var(--risk-high)' }}
                >
                  ครรภ์เสี่ยงสูง HR3 {ancFallback.hr3} ราย
                </Link>
                <Link
                  href="/pregnancies?cohort=due_soon"
                  className="underline decoration-dotted underline-offset-2"
                  style={{ color: 'var(--risk-medium)' }}
                >
                  ใกล้คลอด ≤{ANC_OPS.dueSoonDays} วัน {ancFallback.dueSoon} ราย
                </Link>
              </div>
            )}
          </div>
        ) : (
          shown.map((p, i) => {
            const open = () => router.push(`/patients/${buildPatientId(p.hcode, p.an)}`);
            const elapsed = admitElapsed(p.admitDate);
            const cpdColor = kioskCpdColor(p.cpdScore);
            return (
              <div
                key={p.an}
                data-testid="patient-row"
                onClick={open}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    open();
                  }
                }}
                tabIndex={0}
                role="button"
                className="grid cursor-pointer items-center gap-2 border-b px-2 text-sm transition-colors hover:bg-white/5"
                style={{
                  gridTemplateColumns: GRID_COLS,
                  height: 56,
                  borderColor: rule,
                  background: i === 0 ? 'linear-gradient(to right, rgba(224,92,92,0.18), transparent 60%)' : 'transparent',
                }}
              >
                <div>
                  <KioskRiskChip riskLevel={p.riskLevel} />
                </div>
                <div className="font-mono" style={{ color: ink, fontSize: 14 }}>
                  <div className="font-semibold">{p.an}</div>
                  <div className="font-normal" style={{ color: dim, fontSize: 11 }}>
                    HN {p.hn}
                  </div>
                </div>
                <div className="font-mono tabular-nums" style={{ color: ink, fontSize: 18 }}>
                  {p.gaWeeks != null ? (
                    <>
                      {p.gaWeeks}
                      <span style={{ color: dim, fontSize: 11 }}>w</span>
                    </>
                  ) : (
                    '—'
                  )}
                </div>
                <div
                  className="font-mono font-semibold tabular-nums"
                  style={{
                    color: cpdColor,
                    fontSize: 20,
                    textShadow: classifyRiskLevel(p.cpdScore) !== RiskLevel.LOW ? `0 0 8px ${cpdColor}` : 'none',
                  }}
                >
                  {p.cpdScore}
                </div>
                <div className="truncate" style={{ color: ink, fontSize: 14 }}>
                  {p.hospital}
                </div>
                <div className="font-mono" style={{ color: ink, fontSize: 14 }}>
                  {admitTime(p.admitDate)}
                  {elapsed && <div style={{ color: dim, fontSize: 11, fontWeight: 400 }}>{elapsed}</div>}
                </div>
                <LaborStageCell deliveredAt={p.deliveredAt ?? null} />
                <div>
                  <PartographCell severity={p.partographSeverity ?? null} count={p.partographAlertCount ?? 0} variant="kiosk" />
                </div>
                <div>
                  <MaternalScreenCell
                    tier={p.maternalScreenLocalTier ?? null}
                    acuity={p.maternalScreenEmergencyAcuity ?? null}
                    isComplete={p.maternalScreenIsComplete ?? null}
                    assessedAt={p.maternalScreenAssessedAt ?? null}
                    variant="kiosk"
                  />
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
