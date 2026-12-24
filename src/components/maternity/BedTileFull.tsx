// BedTileFull — one bed on the ward board: who she is, how far labour has
// got, the readings a nurse asks for first, and what nobody has recorded yet.
// Every recorded value stays on the tile (src/lib/bed-tile-facts.ts). A red
// border marks who to see first (ward-urgency.ts). The stage rule is
// classifyLabourStage (src/services/ward-board.ts), shared with the page
// heading. Sources: BP/T/P/R/SpO2/pain = ipd_nurse_note; Cx/Stn/FHR/
// contractions/oxytocin/IV/membranes = ipt_labour_partograph (latest rows).
'use client';

import type { ReactNode } from 'react';
import { CircleDashed, Lock } from 'lucide-react';
import type { BedOccupancyFull } from '@/types/maternity-ward';
import type { ConnectionConfig } from '@/types/bms-browser';
import type { LaborRisk, MaternalScreenSummaryItem } from '@/types/api';
import { STATUS_TONE } from '@/config/status-tone';
import { WatchChips } from '@/components/shared/WatchChips';
import { isAlerting } from '@/services/maternal-watch';
import { bedTileFacts, bedWatch, type BedFact } from '@/lib/bed-tile-facts';
import { maskName } from '@/lib/pii-mask';
import { formatDurationTh } from '@/lib/relative-time';
import { ScaleTrack } from '@/components/shared/ScaleTrack';
import { cn } from '@/lib/utils';
import { PatientPhoto } from '@/components/shared/PatientPhoto';
import { classifyLabourStage, LABOUR_STAGE_CM } from '@/services/ward-board';
import { isUrgentOnWard } from '@/services/ward-urgency';
import {
  BED_TILE_SECTION_EMPTY_TH,
  allergyStatus,
  labourStageDisplay,
} from '@/config/ward-display';
import {
  MATERNAL_SCREEN_TIER_LABEL_TH,
  MATERNAL_SCREEN_TIER_COLOR,
  EMERGENCY_ACUITY_LABEL_TH,
  EMERGENCY_ACUITY_COLOR,
  MATERNAL_SCREEN_FALLBACK_COLOR,
} from '@/config/maternal-screen-display';

export interface BedTileFullProps {
  bedno: string;
  /** Tile head text in place of "เตียง {bedno}" — used for patients without a
   *  usable bed (I2), e.g. "ยังไม่ได้จัดเตียง". */
  bedLabel?: string;
  /** data-testid of the tile; defaults to `bed-{bedno}`. */
  testId?: string;
  bedLock: 'Y' | 'N' | null;
  occupant: BedOccupancyFull | null;
  /** Live "now" (ms since epoch) — drives hours-since-admit + crit
   *  classification so every tile in the ward shares a single render cadence.
   *  Required (no fallback to Date.now()) so the component stays render-pure
   *  under react-hooks/purity. */
  now: number;
  onClick?: (an: string) => void;
  /** Active BMS connection — enables the patient face photo (fetched by HN).
   *  Optional so the tile still renders (with a placeholder) in tests/contexts
   *  without a live session. */
  config?: ConnectionConfig | null;
  marketplaceToken?: string | null;
  /**
   * Cross-source maternal-screen summary for THIS occupant (Phase 6 Task H4,
   * docs/superpowers/plans/2026-07-17-maternal-screening-hosxp.md GC-H3/GC-H4).
   * Resolved by the caller (WardLayoutViewFull, keyed by `occupant.an`) from
   * the central-DB `useMaternalScreenSummaries` fetch — this tile never
   * fetches on its own. `undefined`/`null`, or a summary with both axes
   * null, renders zero DOM here: a missing/failed central fetch must degrade
   * to "no chips", never an error tile (GC-H4).
   */
  maternalScreenSummary?: MaternalScreenSummaryItem | null;
  /** Her PIH and PPH risk factors from the central database, by AN. */
  risk?: LaborRisk;
}

// ─── formatting ─────────────────────────────────────────────────────────────

/** Age of the maternal-screen assessment, from the tile's `now`
 *  (render purity: no Date.now() in render). */
function fmtScreenAge(assessedAt: string | null, now: number): string | null {
  if (!assessedAt) return null;
  const ms = Date.parse(assessedAt);
  if (!Number.isFinite(ms)) return null;
  const diffMin = Math.floor(Math.max(0, now - ms) / 60_000);
  if (diffMin < 60) return `${Math.max(1, diffMin)} นาที`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr} ชม.`;
  return `${Math.floor(diffHr / 24)} วัน`;
}

function thaiName(o: BedOccupancyFull): string {
  const raw = [o.pname, o.fname, o.lname].filter(Boolean).join(' ').trim();
  return raw ? maskName(raw) : 'ไม่ระบุชื่อ';
}

function calcAge(birthday: string | null, now: number): number | null {
  if (!birthday) return null;
  const bd = Date.parse(birthday);
  if (!Number.isFinite(bd)) return null;
  const ageMs = now - bd;
  if (ageMs < 0) return null;
  return Math.floor(ageMs / (365.25 * 24 * 3_600_000));
}

/** Cervix colour, unchanged: < 4 cm red, ≥ 7 cm amber, otherwise brand
 *  (the same cut-offs as the stage rule). */
type CxTone = 'danger' | 'warn' | 'brand';
function cervixTone(cx: number): CxTone {
  if (cx >= LABOUR_STAGE_CM.transitionFrom) return 'warn';
  if (cx < LABOUR_STAGE_CM.activeFrom) return 'danger';
  return 'brand';
}
const CX_BAR: Record<CxTone, string> = { danger: 'bg-danger', warn: 'bg-warn', brand: 'bg-brand' };
const CX_TEXT: Record<CxTone, string> = {
  danger: 'text-danger-text',
  warn: 'text-warn-text',
  brand: 'text-ink',
};

// ─── building blocks ────────────────────────────────────────────────────────

const PILL =
  'inline-flex items-center whitespace-nowrap rounded-full border px-2 py-0.5 text-caption font-semibold';
const ALLERGY_PILL: Record<ReturnType<typeof allergyStatus>['kind'], string> = {
  allergy: 'border-danger bg-danger text-white',
  none: 'border-ok/40 text-ok-text',
  unknown: 'border-warn/40 bg-warn-tint text-warn-text',
};

/** Vacant or closed bed: number and one word. Still a drop target for a move. */
function VacantTile({ bedno, locked }: { bedno: string; locked: boolean }) {
  return (
    <article
      data-testid={`bed-${bedno}`}
      data-stage={locked ? 'locked' : 'empty'}
      title={locked ? 'เตียงถูกล็อกใน HOSxP' : undefined}
      className={cn(
        'flex min-w-0 flex-wrap items-center justify-between gap-x-3 rounded-xl px-4 py-3 text-ink-muted',
        locked
          ? 'cursor-not-allowed bg-surface-muted'
          : 'cursor-default border border-dashed border-ink-subtle/50',
      )}
    >
      <span className="text-body-lg tabular-nums text-ink">เตียง {bedno}</span>
      <span className="inline-flex items-center gap-1 text-label">
        {locked && <Lock aria-hidden="true" className="h-4 w-4 shrink-0" />}
        <span>{locked ? 'ปิดใช้งาน' : 'ว่าง'}</span>
      </span>
    </article>
  );
}

/** Dilatation on a 0–10 cm scale, marked where active and transition begin. */
function CervixScale({ cm, examinedAgo }: { cm: number | null; examinedAgo: string | null }) {
  const tone = cm === null ? null : cervixTone(cm);
  return (
    <div data-testid="bed-cervix">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <span className="text-label text-ink-muted">
          ปากมดลูก{' '}
          {tone === null ? (
            BED_TILE_SECTION_EMPTY_TH
          ) : (
            <b className={cn('text-body-lg font-semibold tabular-nums', CX_TEXT[tone])}>{cm} ซม.</b>
          )}
        </span>
        {cm !== null && examinedAgo && (
          <span className="text-caption text-ink-muted">ตรวจ {examinedAgo}ก่อน</span>
        )}
      </div>
      <ScaleTrack
        value={cm}
        max={10}
        marks={Object.values(LABOUR_STAGE_CM)}
        fillClass={tone === null ? '' : CX_BAR[tone]}
        className="mt-1.5"
      />
    </div>
  );
}

function MainFact({ fact, pulse }: { fact: BedFact; pulse: boolean }) {
  return (
    <div className="min-w-0">
      <dt className="text-caption text-ink-muted">{fact.label}</dt>
      <dd className="flex items-center gap-1.5 text-body-lg font-semibold tabular-nums text-ink">
        <span>{fact.value ?? '—'}</span>
        {pulse && (
          <span
            data-testid="fhr-pulse"
            aria-hidden="true"
            className="h-2 w-2 shrink-0 rounded-full bg-brand motion-safe:animate-[kk-heartbeat_0.85s_ease-in-out_infinite]"
          />
        )}
      </dd>
      {fact.note && (
        <dd
          className={cn(
            'text-caption',
            fact.noteTone ? cn('font-semibold', STATUS_TONE[fact.noteTone].text) : 'text-ink-muted',
          )}
        >
          {fact.note}
        </dd>
      )}
    </div>
  );
}

/** Maternal-screen pill. Its colour comes from the display config (GC-H3)
 *  and never changes the tile border/background, which is reserved for the stage alarm. */
function ScreenPill({
  testId,
  color,
  children,
}: {
  testId: string;
  color: string;
  children: ReactNode;
}) {
  return (
    <span data-testid={testId} className={PILL} style={{ color, borderColor: color }}>
      {children}
    </span>
  );
}

// ─── tile ───────────────────────────────────────────────────────────────────

export function BedTileFull({
  bedno,
  bedLabel,
  testId,
  bedLock,
  occupant,
  now,
  onClick,
  config,
  marketplaceToken,
  maternalScreenSummary,
  risk,
}: BedTileFullProps) {
  // B1: an admitted patient always wins over the lock flag.
  if (!occupant) return <VacantTile bedno={bedno} locked={bedLock === 'Y'} />;

  const stage = classifyLabourStage(occupant, now);
  const cx = occupant.last_cervix_cm;
  const display = labourStageDisplay(stage, cx);
  const alarm = isUrgentOnWard(occupant, now);
  const at = new Date(now);
  const facts = bedTileFacts(occupant, at);
  const live = bedWatch(occupant, at);
  // A high pressure in the live note outranks a risk factor known from before.
  const watch = {
    pih: isAlerting({ pih: live.pih }) ? live.pih : (risk?.pih ?? live.pih),
    ...(risk ? { pph: risk.pph } : {}),
    meows: live.meows,
  };
  const name = thaiName(occupant);
  const age = calcAge(occupant.birthday, now);
  const allergy = allergyStatus(occupant.allergy_count);

  // Cross-source maternal-screen pills (Task H4): zero DOM unless one axis is present (GC-H4).
  const screenTier = maternalScreenSummary?.localTier ?? null;
  const screenAcuity = maternalScreenSummary?.emergencyAcuity ?? null;
  const showScreenPills = screenTier !== null || screenAcuity !== null;
  const screenAgeLabel = showScreenPills
    ? fmtScreenAge(maternalScreenSummary?.assessedAt ?? null, now)
    : null;

  const demographics = [
    age !== null ? `อายุ ${age} ปี` : null,
    occupant.gravida !== null ? `G${occupant.gravida}` : null,
    occupant.ga !== null ? `GA ${occupant.ga} สัปดาห์` : null,
  ].filter((d) => d !== null);

  const headLabel = bedLabel ?? `เตียง ${bedno}`;
  const open = () => onClick?.(occupant.an);
  // HOSxP sends local date and time; both parse as local, like hoursSinceAdmit.
  const admittedFor = formatDurationTh(
    `${occupant.regdate}T${occupant.regtime ?? '00:00:00'}`,
    now,
  );
  const noted = occupant.last_assess_time?.slice(0, 5);

  return (
    // A keyboard-operable button (Enter/Space). Keys stop here so the dnd-kit
    // drag handle on the wrapper (Space/Enter = pick up) does not also fire.
    <article
      data-testid={testId ?? `bed-${bedno}`}
      data-stage={stage}
      role="button"
      tabIndex={0}
      aria-label={`${headLabel} · ${name} — เปิดรายละเอียดผู้คลอด`}
      onClick={open}
      onKeyDown={(e) => {
        if (e.key !== 'Enter' && e.key !== ' ') return;
        e.preventDefault();
        e.stopPropagation();
        open();
      }}
      className={cn(
        'flex min-w-0 flex-1 cursor-pointer flex-col gap-4 rounded-2xl border-2 bg-surface-card p-5 shadow-soft transition-shadow hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2',
        alarm ? 'border-danger' : 'border-transparent',
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-title tabular-nums text-ink">{headLabel}</span>
        <span
          title={display.hint}
          className={cn('rounded-full px-3 py-1 text-label', display.className)}
        >
          {display.labelTh}
        </span>
      </div>

      <div className="flex items-start gap-3">
        <PatientPhoto
          hn={occupant.hn}
          config={config}
          marketplaceToken={marketplaceToken}
          name={name}
          size={56}
        />
        <div className="min-w-0">
          <div className="truncate text-body-lg font-semibold text-ink">{name}</div>
          {demographics.length > 0 && (
            <div className="flex flex-wrap gap-x-3 text-label text-ink-muted">
              {demographics.map((d) => (
                <span key={d}>{d}</span>
              ))}
            </div>
          )}
          <div className="flex flex-wrap gap-x-3 text-caption text-ink-muted">
            <span>
              AN <span className="text-ink">{occupant.an}</span>
            </span>
            <span>
              HN <span className="text-ink">{occupant.hn}</span>
            </span>
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        <span title={allergy.titleTh} className={cn(PILL, ALLERGY_PILL[allergy.kind])}>
          {allergy.labelTh}
        </span>
        {occupant.blood_grp && (
          <span
            title={`หมู่เลือด ${occupant.blood_grp}`}
            className={cn(PILL, 'border-border text-ink')}
          >
            {occupant.blood_grp}
          </span>
        )}
        <WatchChips watch={watch} />
        {bedLock === 'Y' && (
          <span
            data-testid="bed-locked-occupied"
            className={cn(PILL, 'border-warn/40 bg-warn-tint text-warn-text')}
          >
            เตียงถูกล็อกใน HOSxP
          </span>
        )}
        {showScreenPills && (
          <span
            data-testid="bed-maternal-screen"
            title="การคัดกรองท้องถิ่น (โหมดเงา — ยังไม่ได้รับการรับรอง)"
            className="flex items-center gap-1"
          >
            {screenTier && (
              <ScreenPill
                testId="bed-maternal-screen-tier"
                color={MATERNAL_SCREEN_TIER_COLOR[screenTier] ?? MATERNAL_SCREEN_FALLBACK_COLOR}
              >
                {MATERNAL_SCREEN_TIER_LABEL_TH[screenTier]}
              </ScreenPill>
            )}
            {screenAcuity && (
              <ScreenPill
                testId="bed-maternal-screen-acuity"
                color={EMERGENCY_ACUITY_COLOR[screenAcuity] ?? MATERNAL_SCREEN_FALLBACK_COLOR}
              >
                {EMERGENCY_ACUITY_LABEL_TH[screenAcuity]}
              </ScreenPill>
            )}
            {screenAgeLabel && (
              <span data-testid="bed-maternal-screen-age" className="text-caption text-ink-muted">
                {screenAgeLabel}
              </span>
            )}
          </span>
        )}
      </div>

      <CervixScale
        cm={cx}
        examinedAgo={formatDurationTh(occupant.last_observation_at, now, 'ไม่ถึง 1 นาที')}
      />

      {facts.main.length > 0 && (
        <dl className="grid grid-cols-2 gap-x-4 gap-y-2">
          {facts.main.map((f) => (
            <MainFact key={f.label} fact={f} pulse={f.label === 'หัวใจทารก' && f.value !== null} />
          ))}
        </dl>
      )}

      {facts.details.length > 0 && (
        <dl className="flex flex-wrap gap-x-4 gap-y-1 text-label font-normal">
          {facts.details.map((f) => (
            <div key={f.label} className="flex min-w-0 max-w-full gap-1.5">
              <dt className="shrink-0 text-ink-muted">{f.label}</dt>
              <dd title={f.value ?? undefined} className="truncate tabular-nums text-ink">
                {f.value}
              </dd>
            </div>
          ))}
        </dl>
      )}

      {facts.missing.length > 0 && (
        <p
          data-testid="bed-missing"
          className="flex items-start gap-1.5 text-caption text-ink-muted"
        >
          <CircleDashed aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" />
          <span>
            {BED_TILE_SECTION_EMPTY_TH}: {facts.missing.join(', ')}
          </span>
        </p>
      )}

      <div className="mt-auto flex flex-wrap justify-between gap-x-4 border-t border-border pt-3 text-label text-ink-muted">
        <span>
          รับไว้{' '}
          <b className={cn('font-semibold tabular-nums', alarm ? 'text-danger-text' : 'text-ink')}>
            {admittedFor ?? '—'}
          </b>
        </span>
        {noted && (
          <span>
            บันทึกล่าสุด <span className="tabular-nums text-ink">{noted}</span>
            {occupant.last_assess_staff ? ` โดย ${occupant.last_assess_staff}` : ''}
          </span>
        )}
      </div>
    </article>
  );
}
