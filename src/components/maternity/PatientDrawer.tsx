// PatientDrawer — side-anchored sheet with 10 tabs, each backed by a real tab
// component (Partograph … Discharge). The original stub-placeholder fallback is
// gone now that every PATIENT_DRAWER_TABS value has its own branch.
'use client';

import { useEffect } from 'react';
import { X } from 'lucide-react';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import { cn, calculateAge } from '@/lib/utils';
import { maskName } from '@/lib/pii-mask';
import type { BedOccupancy } from '@/types/maternity-ward';
import { PartographTab } from '@/components/maternity/tabs/PartographTab';
import { VitalsTab } from '@/components/maternity/tabs/VitalsTab';
import { PreLabourTab } from '@/components/maternity/tabs/PreLabourTab';
import { StageTab } from '@/components/maternity/tabs/StageTab';
import { MedicationsTab } from '@/components/maternity/tabs/MedicationsTab';
import { StageMedTab } from '@/components/maternity/tabs/StageMedTab';
import { ComplicationsTab } from '@/components/maternity/tabs/ComplicationsTab';
import { InfantTab } from '@/components/maternity/tabs/InfantTab';
import { BedTab } from '@/components/maternity/tabs/BedTab';
import { DischargeTab } from '@/components/maternity/tabs/DischargeTab';
import { FactGrid, type Fact } from '@/components/shared/FactGrid';
import { FlagChip } from '@/components/shared/FlagChip';
import { WatchChips } from '@/components/shared/WatchChips';
import type { StatusTone } from '@/config/status-tone';
import { allergyStatus } from '@/config/ward-display';
import { ADMISSION_FACT_LABELS, bedTileFacts, bedWatch, type BedFact } from '@/lib/bed-tile-facts';
import { formatHosxpDateTime } from '@/lib/hosxp-date';

const ALLERGY_TONE = {
  allergy: 'danger',
  none: 'neutral',
  unknown: 'warn',
} as const satisfies Record<ReturnType<typeof allergyStatus>['kind'], StatusTone>;

export interface PatientDrawerProps {
  open: boolean;
  occupant: BedOccupancy | null;
  onClose: () => void;
}

export interface TabDefinition {
  value: string;
  label: string;
}

// Tab order is meaningful — DO NOT reorder. Tasks 30-39 fill them in.
export const PATIENT_DRAWER_TABS: TabDefinition[] = [
  { value: 'partograph', label: 'พาร์โทกราฟ' },
  { value: 'vitals', label: 'สัญญาณชีพ' },
  { value: 'prelabour', label: 'ก่อนคลอด' },
  { value: 'stage', label: 'ระยะคลอด' },
  { value: 'medications', label: 'ยา' },
  { value: 'stage-med', label: 'ยาห้องคลอด' },
  { value: 'complications', label: 'ภาวะแทรกซ้อน' },
  { value: 'infant', label: 'ทารก' },
  { value: 'bed', label: 'เตียง' },
  { value: 'discharge', label: 'จำหน่าย' },
];

function safeAge(birthday: string | null): number | null {
  if (!birthday) return null;
  const parsed = new Date(birthday);
  if (Number.isNaN(parsed.getTime())) return null;
  return calculateAge(parsed);
}

function fullName(o: BedOccupancy): string {
  const raw = [o.pname, o.fname, o.lname].filter(Boolean).join(' ').trim();
  if (!raw) return 'ไม่ระบุชื่อ';
  return maskName(raw);
}

/** When the values in the header were taken. */
function recordedAt(o: BedOccupancy): string | null {
  return o.last_assess_date
    ? formatHosxpDateTime(o.last_assess_date, o.last_assess_time)
    : formatHosxpDateTime(o.last_observation_at);
}

function InlineFacts({ facts }: { facts: readonly BedFact[] }) {
  return facts.map(({ label, value }) => (
    <span key={label}>
      <span>{label}</span> <span className="text-ink">{value}</span>
    </span>
  ));
}

function PatientHeader({ occupant }: { occupant: BedOccupancy }) {
  const age = safeAge(occupant.birthday);
  const allergy = allergyStatus(occupant.allergy_count);
  const now = new Date();
  // Her shock index stands beside her pulse, so it is not a chip as well.
  const { pih, meows } = bedWatch(occupant, now);
  const { main, details } = bedTileFacts(occupant, now);
  const vitals: Fact[] = [
    { label: 'ปากมดลูก', value: occupant.last_cervix_cm, unit: 'ซม.' },
    ...main.map(({ label, value, note, noteTone }) => ({ label, value, note, tone: noteTone })),
  ];
  const admission = details.filter((f) => ADMISSION_FACT_LABELS.has(f.label));
  const otherReadings = details.filter((f) => !ADMISSION_FACT_LABELS.has(f.label));
  const room = occupant.roomname || occupant.roomno;
  const taken = recordedAt(occupant);
  const identity = [
    occupant.bedno?.trim() && `เตียง ${occupant.bedno.trim()}`,
    room && `ห้อง ${room}`,
    age !== null && `อายุ ${age} ปี`,
    occupant.gravida !== null && `G${occupant.gravida}`,
    occupant.ga !== null && `${occupant.ga} สัปดาห์`,
    occupant.blood_grp ? `หมู่เลือด ${occupant.blood_grp}` : 'ไม่ทราบหมู่เลือด',
  ].filter((v): v is string => !!v);

  return (
    <div className="space-y-4 px-5 pb-4 pt-5">
      <div className="space-y-1.5 pr-12">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
          <h2 className="text-title text-ink">{fullName(occupant)}</h2>
          <FlagChip tone={ALLERGY_TONE[allergy.kind]} title={allergy.titleTh}>
            {allergy.kind === 'allergy' ? `แพ้ยา ${occupant.allergy_count} รายการ` : allergy.labelTh}
          </FlagChip>
          <WatchChips watch={{ pih, meows }} />
        </div>
        <p className="flex flex-wrap gap-x-4 gap-y-0.5 text-body text-ink">
          {identity.map((part) => (
            <span key={part}>{part}</span>
          ))}
        </p>
        <p className="flex flex-wrap gap-x-4 gap-y-0.5 text-label tabular-nums text-ink-muted">
          <span>
            AN <span>{occupant.an}</span>
          </span>
          <span>
            HN <span>{occupant.hn}</span>
          </span>
          <span>
            รับไว้ {formatHosxpDateTime(occupant.regdate, occupant.regtime) ?? 'ไม่ทราบเวลา'}
          </span>
          <InlineFacts facts={admission} />
        </p>
      </div>
      <div className="space-y-2">
        <FactGrid facts={vitals} className="grid-cols-3 md:grid-cols-5" />
        <p className="flex flex-wrap gap-x-4 gap-y-0.5 text-label tabular-nums text-ink-muted">
          <InlineFacts facts={otherReadings} />
          <span>{taken ? `บันทึกล่าสุด ${taken}` : 'ยังไม่มีบันทึกการตรวจตั้งแต่รับไว้'}</span>
        </p>
      </div>
    </div>
  );
}

export function PatientDrawer({ open, occupant, onClose }: PatientDrawerProps) {
  // Escape key handling — only when open, listener attached on document.
  useEffect(() => {
    if (!open) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose();
    }
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  // Lock the page scroll while the drawer is open. Without this the bed-card
  // grid behind the backdrop receives mouse-wheel events when the drawer's
  // own scroll container reaches its top/bottom (scroll chaining). The inner
  // <div className="...overflow-auto overscroll-contain"> below also pins
  // wheel events to the drawer, but body lock is the belt to that suspenders.
  useEffect(() => {
    if (!open) return;
    if (typeof document === 'undefined') return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
  }, [open]);

  if (!open) return null;

  return (
    <div role="dialog" aria-modal="true" aria-label="ข้อมูลผู้ป่วย" className="fixed inset-0 z-50 flex">
      {/* Backdrop — click outside to close. Not a button so screen readers don't
          announce a duplicate close affordance; the X button handles that. */}
      <div
        data-testid="patient-drawer-backdrop"
        aria-hidden="true"
        onClick={onClose}
        className="flex-1 cursor-default bg-ink/40"
      />
      {/* Sheet panel — slides in from right; full width on mobile, 60vw desktop.
          min-h-0 + h-full pin the panel to the dialog's 100vh: without min-h-0,
          a tall tab (Discharge has 4 sections + chips) lets the panel grow
          past 100vh because flex items default to min-height:auto = content
          height. That growth defeats every overflow constraint downstream —
          the inner Tabs scroll wrapper never gets a finite size to scroll
          inside, and the bottom of the active tab falls below the dialog. */}
      <div
        className={cn(
          'relative flex h-full max-h-screen min-h-0 w-full flex-col bg-surface-card shadow-xl',
          'max-w-[1100px] md:w-[85vw] lg:w-[70vw] xl:w-[60vw]',
          'animate-in slide-in-from-right',
        )}
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="ปิด"
          className="absolute right-2 top-1 z-20 inline-flex h-10 w-10 items-center justify-center rounded-full bg-surface-card text-ink-muted outline-none transition-colors hover:bg-surface-muted hover:text-ink focus-visible:ring-2 focus-visible:ring-brand md:right-3 md:top-3"
        >
          <X className="h-5 w-5" aria-hidden />
        </button>
        {/* On a phone the header is taller than half the screen, so all of it
            scrolls and only the tabs stay; from md up the open tab scrolls. */}
        <div className="flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain md:overflow-hidden">
          <div className="border-b border-border">
            {occupant ? (
              <PatientHeader occupant={occupant} />
            ) : (
              <div className="space-y-2 px-5 py-5" aria-busy="true">
                <div
                  aria-hidden="true"
                  className="h-6 w-56 animate-pulse rounded bg-surface-muted"
                />
                <div
                  aria-hidden="true"
                  className="h-4 w-80 animate-pulse rounded bg-surface-muted"
                />
                <span className="sr-only">กำลังโหลดข้อมูลผู้คลอด…</span>
              </div>
            )}
          </div>

          {occupant && (
            // min-h-0 here for the same flexbox-shrink reason as on the panel:
            // without it, the wrapper expands to fit the active Tabs's content
            // and the inner scroller never receives a bounded height.
            <div className="md:min-h-0 md:flex-1 md:overflow-hidden">
              <Tabs
                defaultValue={PATIENT_DRAWER_TABS[0].value}
                className="flex min-h-0 flex-col gap-0 md:h-full"
              >
                {/* Ten tabs do not fit a phone: the row scrolls sideways. */}
                <TabsList
                  variant="line"
                  className="sticky top-0 z-10 w-full shrink-0 justify-start gap-0 overflow-x-auto overflow-y-hidden border-b border-border bg-surface-card py-0 pl-3 pr-14 group-data-horizontal/tabs:h-12 md:static md:pr-3"
                >
                  {PATIENT_DRAWER_TABS.map((t) => (
                    <TabsTrigger
                      key={t.value}
                      value={t.value}
                      className="h-full flex-none rounded-none px-3 text-body text-ink-muted after:bg-brand hover:text-ink data-active:font-semibold data-active:text-brand group-data-horizontal/tabs:after:bottom-0"
                    >
                      {t.label}
                    </TabsTrigger>
                  ))}
                </TabsList>
                {/* min-h-0 is the critical bit: without it, the flex child
                  grows to fit its tallest tab's content rather than capping
                  at the parent's height, so overflow-auto has nothing to
                  scroll. The Discharge tab (4 sections) was the first to
                  surface this since other tabs fit within ~80vh. */}
                <div className="px-1 py-1 md:min-h-0 md:flex-1 md:overflow-auto md:overscroll-contain">
                  {PATIENT_DRAWER_TABS.map((t) => (
                    <TabsContent key={t.value} value={t.value}>
                      {t.value === 'partograph' ? (
                        <PartographTab an={occupant.an} occupant={occupant} />
                      ) : t.value === 'vitals' ? (
                        <VitalsTab an={occupant.an} />
                      ) : t.value === 'prelabour' ? (
                        <PreLabourTab an={occupant.an} />
                      ) : t.value === 'stage' ? (
                        <StageTab an={occupant.an} />
                      ) : t.value === 'medications' ? (
                        <MedicationsTab an={occupant.an} />
                      ) : t.value === 'stage-med' ? (
                        <StageMedTab an={occupant.an} />
                      ) : t.value === 'complications' ? (
                        <ComplicationsTab an={occupant.an} />
                      ) : t.value === 'infant' ? (
                        <InfantTab an={occupant.an} />
                      ) : t.value === 'bed' ? (
                        <BedTab occupant={occupant} />
                      ) : (
                        // Terminal branch — the only remaining tab is 'discharge'.
                        // Every PATIENT_DRAWER_TABS value now has a real branch, so
                        // there is no placeholder fallback to render.
                        <DischargeTab occupant={occupant} />
                      )}
                    </TabsContent>
                  ))}
                </div>
              </Tabs>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
