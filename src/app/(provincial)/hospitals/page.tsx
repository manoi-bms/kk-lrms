// Hospitals — provincial directory on the shared list-page pattern (UI
// sub-project 4): area toggle, KPI tiles summed from per-hospital server
// aggregates, a map + level-grouped roster that select in sync. Roll-ups:
// services/hospital-roster.ts. Status words: config/hospital-status.ts.
'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { NETWORK_RETRY_REMEDY } from '@/lib/actionable-errors';
import { useDashboard } from '@/hooks/useDashboard';
import { useSetBreadcrumbs } from '@/components/layout/BreadcrumbContext';
import { LoadingState } from '@/components/shared/LoadingState';
import { ErrorState } from '@/components/shared/ErrorState';
import { ListPageLayout } from '@/components/shared/ListPageLayout';
import { SectionCard } from '@/components/shared/SectionCard';
import { KpiGrid } from '@/components/shared/KpiGrid';
import { KpiTile } from '@/components/shared/KpiTile';
import { EmptyState } from '@/components/shared/EmptyState';
import { FlagChip } from '@/components/shared/FlagChip';
import { FilterChips, SearchField } from '@/components/shared/FilterBar';
import { LIST_CARD_CLASS, ResponsiveTable } from '@/components/shared/ResponsiveTable';
import { SplitBar, SplitLegend, type SplitPart } from '@/components/shared/SplitBar';
import { HintButton } from '@/components/shared/HintButton';
import type { DataTableColumn } from '@/components/shared/DataTable';
import { RiskBar } from '@/components/dashboard/shared';
import { ProvinceMap } from '@/components/dashboard/ProvinceMap';
import { ANC_REGISTRY_CRITERIA_TH, ANC_REGISTRY_LABEL_TH } from '@/config/anc-freshness';
import {
  classifyPartographCoverage,
  classifySyncHealth,
  PARTOGRAPH_QUALITY,
  SYNC_HEALTH,
  type PartographCoverageClass,
  type SyncHealthClass,
} from '@/config/hospital-network';
import { HOSPITAL_LINK_STATUS, SYNC_HEALTH_TH } from '@/config/hospital-status';
import { LIST_PAGE } from '@/config/list-page';
import { hospitalsHeadline } from '@/config/page-headlines';
import {
  groupRosterByLevel,
  rosterArea,
  searchRoster,
  summarizeRoster,
  type RosterArea,
  type RosterGroup,
  type RosterSummary,
} from '@/services/hospital-roster';
import { formatRelativeAge } from '@/lib/relative-time';
import { knownCount } from '@/lib/sync-age';
import { cn } from '@/lib/utils';
import type { DashboardHospital } from '@/types/api';

const SYNC_DOT: Record<SyncHealthClass, string> = {
  ok: 'bg-ok',
  stale: 'bg-warn',
  critical: 'bg-danger',
  never: 'bg-ink-subtle',
  blocked: 'bg-danger',
};
const SYNC_TEXT: Record<SyncHealthClass, string> = {
  ok: 'text-ink-muted',
  stale: 'text-warn-text',
  critical: 'text-danger-text',
  never: 'text-ink-muted',
  blocked: 'text-danger-text',
};
const PARTO_TEXT: Record<PartographCoverageClass, string> = {
  ok: 'text-ok-text',
  warn: 'text-warn-text',
  critical: 'text-danger-text',
  none: 'text-ink-muted',
};

/** Bar order: freshest first, then older, then the ones with no data at all. */
const SYNC_ORDER: SyncHealthClass[] = ['ok', 'stale', 'critical', 'never', 'blocked'];

function syncParts(sync: RosterSummary['sync']): SplitPart<SyncHealthClass>[] {
  return SYNC_ORDER.map((k) => ({
    key: k,
    label: SYNC_HEALTH_TH[k],
    count: sync[k],
    swatch: SYNC_DOT[k],
    testId: `sync-${k}`,
  }));
}

const SYNC_HINT = {
  title: 'ความสดของข้อมูล (ไม่ใช่แค่การเชื่อมต่อ)',
  body: `${SYNC_HEALTH_TH.ok} = ส่งข้อมูลจาก HOSxP ภายใน ${SYNC_HEALTH.staleAfterMinutes} นาทีล่าสุด ${SYNC_HEALTH_TH.never} = ไม่เคยมีข้อมูล ${SYNC_HEALTH_TH.blocked} = ระบบระงับไว้ (ดูเหตุผลที่แถวรายชื่อ) สถานะ "${HOSPITAL_LINK_STATUS.online.labelTh}" อย่างเดียวไม่รับประกันว่าข้อมูลเป็นปัจจุบัน`,
};

/** Relative last-sync age with a status dot; blocked / never get their words. */
function SyncCell({ hospital }: { hospital: DashboardHospital }) {
  const health = classifySyncHealth(hospital.syncStatus, hospital.lastSyncAt);
  const text =
    health === 'blocked' || health === 'never'
      ? SYNC_HEALTH_TH[health]
      : formatRelativeAge(hospital.lastSyncAt, 'th');
  return (
    <span
      className={cn('inline-flex items-center gap-1.5 text-label tabular-nums', SYNC_TEXT[health])}
      title={hospital.syncBlockedReason ?? SYNC_HEALTH_TH[health]}
    >
      <span aria-hidden="true" className={cn('h-2 w-2 shrink-0 rounded-full', SYNC_DOT[health])} />
      {text}
    </span>
  );
}

/** Partograph coverage "charted/recent" over the quality window; "—" when no
 *  recent admissions. */
function PartoCell({ hospital }: { hospital: DashboardHospital }) {
  const pq = hospital.partographQuality;
  const cls = classifyPartographCoverage(pq.laborRecent, pq.withPartograph);
  return (
    <span
      data-testid="parto-cell"
      data-parto={cls}
      className={cn('text-label font-semibold tabular-nums', PARTO_TEXT[cls])}
      title={
        cls === 'none'
          ? `ไม่มีผู้คลอดรับใหม่ใน ${PARTOGRAPH_QUALITY.windowDays} วัน`
          : `บันทึกพาร์โทกราฟ ${pq.withPartograph} จาก ${pq.laborRecent} ราย (${PARTOGRAPH_QUALITY.windowDays} วัน)`
      }
    >
      {cls === 'none' ? '—' : `${pq.withPartograph}/${pq.laborRecent}`}
    </span>
  );
}

function HospitalName({ hospital: h, asLink }: { hospital: DashboardHospital; asLink: boolean }) {
  return (
    <div className="flex min-w-0 flex-col gap-0.5">
      <span className="flex flex-wrap items-center gap-1.5">
        {asLink ? (
          // tabIndex -1: the row is the keyboard target; the link keeps
          // middle-click / open-in-new-tab (spec L2).
          <Link
            href={`/hospitals/${h.hcode}`}
            tabIndex={-1}
            className="text-body font-semibold text-ink hover:underline"
          >
            {h.name}
          </Link>
        ) : (
          <span className="text-body font-semibold text-ink">{h.name}</span>
        )}
        {h.counts.high > 0 && <FlagChip tone="danger">เสี่ยงสูง {h.counts.high}</FlagChip>}
        {h.ancCounts.hr3 > 0 && (
          <FlagChip tone="warn" title={`ครรภ์เสี่ยงสูง (HR3) ${h.ancCounts.hr3} ราย`}>
            HR3 {h.ancCounts.hr3}
          </FlagChip>
        )}
      </span>
      <span className="text-caption tabular-nums text-ink-muted">รหัส {h.hcode}</span>
    </div>
  );
}

/** A count, or "not known" when no data came in for a day: that is not zero. */
function CountCell({ count, hospital }: { count: number; hospital: DashboardHospital }) {
  const known = knownCount(count, hospital.lastSyncAt);
  if (known === null) return <span className="font-normal text-ink-muted">ไม่ทราบ</span>;
  return known > 0 ? known.toLocaleString('en-US') : <span className="text-ink-muted">0</span>;
}

const ROSTER_COLUMNS: DataTableColumn<DashboardHospital>[] = [
  {
    key: 'name',
    header: 'โรงพยาบาล',
    className: 'min-w-[160px]',
    cell: (h) => <HospitalName hospital={h} asLink />,
  },
  {
    key: 'anc',
    header: 'ANC',
    numeric: true,
    cell: (h) => <CountCell count={h.ancCounts.total} hospital={h} />,
  },
  {
    key: 'labor',
    header: 'ห้องคลอด',
    numeric: true,
    cell: (h) => <CountCell count={h.counts.total} hospital={h} />,
  },
  { key: 'parto', header: 'พาร์โทกราฟ', numeric: true, cell: (h) => <PartoCell hospital={h} /> },
  { key: 'sync', header: 'ซิงค์ล่าสุด', cell: (h) => <SyncCell hospital={h} /> },
];

function RosterCard({
  hospital: h,
  selected,
  onHover,
}: {
  hospital: DashboardHospital;
  selected: boolean;
  onHover: () => void;
}) {
  return (
    <Link
      href={`/hospitals/${h.hcode}`}
      data-testid={`hospital-card-${h.hcode}`}
      data-hcode={h.hcode}
      onPointerEnter={onHover}
      className={cn(LIST_CARD_CLASS, selected && 'bg-brand-soft')}
    >
      <HospitalName hospital={h} asLink={false} />
      <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-label text-ink-muted">
        <span>
          ANC{' '}
          <b className="tabular-nums text-ink">
            <CountCell count={h.ancCounts.total} hospital={h} />
          </b>
        </span>
        <span>
          ห้องคลอด{' '}
          <b className="tabular-nums text-ink">
            <CountCell count={h.counts.total} hospital={h} />
          </b>
        </span>
        <span className="inline-flex items-center gap-1">
          พาร์โทกราฟ <PartoCell hospital={h} />
        </span>
        <SyncCell hospital={h} />
      </div>
    </Link>
  );
}

function LevelHeading({ group: g }: { group: RosterGroup }) {
  // A total of nothing is only zero when every hospital in it sent data.
  const total = (n: number) =>
    n === 0 && g.hospitals.some((h) => knownCount(0, h.lastSyncAt) === null)
      ? 'ไม่ทราบ'
      : n.toLocaleString('en-US');
  return (
    <div className="flex flex-wrap items-baseline justify-between gap-x-4">
      <h3 className="text-body-lg font-semibold text-ink">
        {g.nameTh}{' '}
        <span className="text-label font-normal text-ink-muted">{g.hospitals.length} แห่ง</span>
      </h3>
      <p className="flex flex-wrap gap-x-3 text-caption font-normal text-ink-muted">
        <span>ANC {total(g.stats.anc)}</span>
        <span>ห้องคลอด {total(g.stats.labor)}</span>
        {g.stats.high > 0 && <span>เสี่ยงสูง {g.stats.high}</span>}
      </p>
    </div>
  );
}

export default function HospitalsPage() {
  useSetBreadcrumbs([{ label: 'แดชบอร์ด', href: '/' }, { label: 'โรงพยาบาล' }]);
  const router = useRouter();
  const { hospitals, isLoading, error, updatedAt, mutate } = useDashboard();
  const [area, setArea] = useState<RosterArea>('khonkaen');
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState<string | null>(null);
  const rosterRef = useRef<HTMLDivElement>(null);

  const kk = useMemo(() => hospitals.filter((h) => rosterArea(h) === 'khonkaen'), [hospitals]);
  const other = useMemo(() => hospitals.filter((h) => rosterArea(h) === 'other'), [hospitals]);
  const areaHospitals = area === 'khonkaen' ? kk : other;
  // Search narrows the roster only — the map keeps the whole area for
  // spatial context.
  const roster = useMemo(() => searchRoster(areaHospitals, search), [areaHospitals, search]);
  const { rows, groupOf } = useMemo(() => {
    const groups = groupRosterByLevel(roster);
    return {
      rows: groups.flatMap((g) => g.hospitals),
      groupOf: new Map(groups.flatMap((g) => g.hospitals.map((h) => [h.hcode, g] as const))),
    };
  }, [roster]);
  const s = useMemo(() => summarizeRoster(areaHospitals), [areaHospitals]);

  const parts = syncParts(s.sync);

  // A pin click selects a hospital: bring its row/card into view inside the
  // roster pane (hidden view's copy is display:none, so the call is a no-op).
  useEffect(() => {
    if (!selected || !rosterRef.current) return;
    for (const el of rosterRef.current.querySelectorAll<HTMLElement>('[data-hcode]')) {
      if (el.dataset.hcode === selected)
        el.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' });
    }
  }, [selected]);

  if (isLoading) return <LoadingState message="กำลังโหลดรายชื่อโรงพยาบาล..." />;

  // Fetch failed with nothing cached — an all-zero roster would look like an
  // empty province, so show the failure instead.
  if (error && !updatedAt) {
    return (
      <ErrorState
        message="ไม่สามารถโหลดข้อมูลโรงพยาบาลได้"
        detail={error instanceof Error ? error.message : String(error)}
        remedy={NETWORK_RETRY_REMEDY}
        onRetry={() => mutate()}
      />
    );
  }

  return (
    <ListPageLayout
      scene="hospital"
      {...hospitalsHeadline(s.hospitals, s.sync.ok)}
      subtitle={`มีผู้ป่วยในระบบ ${s.withWorkload} แห่ง`}
      updatedAt={updatedAt}
      stale={
        error
          ? {
              message: 'การเชื่อมต่อล้มเหลว — แสดงข้อมูลโรงพยาบาลเดิมจากแคช',
              onRetry: () => void mutate(),
              refreshSeconds: LIST_PAGE.refreshMs / 1000,
            }
          : null
      }
      actions={
        <FilterChips
          label="พื้นที่"
          hideLabel
          value={area}
          onChange={(v) => {
            setArea(v as RosterArea);
            setSelected(null);
          }}
          options={[
            { value: 'khonkaen', label: 'จ.ขอนแก่น', count: kk.length },
            { value: 'other', label: 'จังหวัดอื่น / ภายนอก', count: other.length },
          ]}
        />
      }
    >
      <SectionCard
        title="ภาพรวมเครือข่าย"
        actions={<HintButton label="ความสดของข้อมูล" {...SYNC_HINT} className="text-ink-muted" />}
      >
        <SplitBar label="การส่งข้อมูล" unit="แห่ง" parts={parts} />
        <SplitLegend
          label="การส่งข้อมูลของโรงพยาบาล"
          unit="แห่ง"
          parts={parts.filter((p) => p.count)}
          className="mt-3"
        />
        <KpiGrid flat min="md" count={3} className="mt-5">
          <KpiTile
            testId="kpi-anc"
            label={ANC_REGISTRY_LABEL_TH}
            count={s.anc}
            unit="ราย"
            sub={`ครรภ์เสี่ยงสูง HR3 ${s.ancHr3} ราย`}
            hint={{
              title: 'ทะเบียนฝากครรภ์ทั้งพื้นที่',
              body: `ผลรวมของทุกโรงพยาบาลในพื้นที่นี้ — ${ANC_REGISTRY_CRITERIA_TH}`,
            }}
          />
          <KpiTile
            testId="kpi-labor"
            label="ผู้คลอดในห้องคลอด"
            count={s.labor.total}
            unit="ราย"
            sub={
              s.labor.total > 0 ? (
                <span className="flex flex-col gap-1">
                  <RiskBar
                    low={s.labor.low}
                    medium={s.labor.medium}
                    high={s.labor.high}
                    height={6}
                  />
                  <span>เสี่ยงสูง {s.labor.high} ราย</span>
                </span>
              ) : (
                'ไม่มีผู้คลอดที่กำลังรอคลอด'
              )
            }
            hint={{
              title: 'ห้องคลอดทั้งพื้นที่',
              body: 'ผู้ที่กำลังรอคลอด (labor_status = ACTIVE) รวมทุกโรงพยาบาล แถบสีคือสัดส่วนความเสี่ยง CPD ล่าสุด: ต่ำ / ปานกลาง / สูง',
            }}
          />
          <KpiTile
            testId="kpi-partograph"
            label={`การบันทึกพาร์โทกราฟ (${PARTOGRAPH_QUALITY.windowDays} วัน)`}
            count={s.parto.pct}
            unit="%"
            tone={s.parto.below > 0 ? 'warn' : 'default'}
            sub={`บันทึก ${s.parto.charted} จาก ${s.parto.recent} ราย ${s.parto.below > 0 ? `ต่ำกว่าเกณฑ์ ${s.parto.below} แห่ง` : 'ทุกแห่งผ่านเกณฑ์'}`}
            hint={{
              title: 'คุณภาพการบันทึกพาร์โทกราฟ',
              body: `สัดส่วนผู้คลอดที่รับใหม่ใน ${PARTOGRAPH_QUALITY.windowDays} วันที่ผ่านมา ที่มีการบันทึกพาร์โทกราฟอย่างน้อย 1 จุด — ต่ำกว่า ${PARTOGRAPH_QUALITY.warnBelowPct}% สีเหลือง ต่ำกว่า ${PARTOGRAPH_QUALITY.criticalBelowPct}% สีแดง หากโรงพยาบาลไม่บันทึกเลย ส่วนกลางจะมองไม่เห็นภาวะวิกฤตระหว่างคลอด`,
            }}
          />
        </KpiGrid>
      </SectionCard>

      {/* Two columns only when the page content is wide enough (spec L4):
          640px keeps the roster table at ≥ 560px inside its card. */}
      <div className="grid grid-cols-1 items-start gap-5 @min-[1160px]:grid-cols-[minmax(0,1fr)_640px]">
        <SectionCard
          title="แผนที่เครือข่ายโรงพยาบาล"
          description="เลือกหมุดเพื่อไปยังโรงพยาบาลในรายชื่อ"
          className="min-w-0"
        >
          <div className="h-[360px] overflow-hidden rounded-xl border border-border @min-[1160px]:h-[max(480px,calc(100dvh_-_var(--app-header-h,0px)_-_260px))]">
            <ProvinceMap
              hospitals={areaHospitals}
              selected={selected}
              onSelect={setSelected}
              size="full"
            />
          </div>
        </SectionCard>

        <SectionCard
          title="รายชื่อโรงพยาบาล"
          actions={
            <span className="text-label text-ink-muted">
              แสดง {roster.length} จาก {areaHospitals.length} แห่ง
            </span>
          }
          className="min-w-0"
        >
          <SearchField
            label="ค้นหา"
            value={search}
            onChange={setSearch}
            placeholder="ชื่อหรือรหัสโรงพยาบาล"
          />
          <div
            ref={rosterRef}
            // Beside the map the table scrolls in its own pane; stacked, the page scrolls.
            className="mt-4 @min-[1160px]:[--roster-max:calc(100dvh_-_var(--app-header-h,0px)_-_200px)]"
          >
            <ResponsiveTable<DashboardHospital>
              tableFrom="sm"
              caption="รายชื่อโรงพยาบาล"
              cardListLabel="รายชื่อโรงพยาบาล"
              columns={ROSTER_COLUMNS}
              rows={rows}
              maxHeight="var(--roster-max, none)"
              rowKey={(h) => h.hcode}
              rowGroup={(h) => {
                const g = groupOf.get(h.hcode)!;
                return { key: g.level, header: <LevelHeading group={g} /> };
              }}
              rowAttrs={(h) => ({
                'data-testid': `hospital-row-${h.hcode}`,
                'data-sync': classifySyncHealth(h.syncStatus, h.lastSyncAt),
                'data-hcode': h.hcode,
              })}
              isRowSelected={(h) => h.hcode === selected}
              onRowPointerEnter={(h) => setSelected(h.hcode)}
              onRowClick={(h) => router.push(`/hospitals/${h.hcode}`)}
              rowLabel={(h) => `เปิดหน้าโรงพยาบาล ${h.name}`}
              renderCard={(h) => (
                <RosterCard
                  hospital={h}
                  selected={h.hcode === selected}
                  onHover={() => setSelected(h.hcode)}
                />
              )}
              empty={
                <EmptyState
                  title="ไม่พบโรงพยาบาลที่ตรงกับคำค้น"
                  description='ลองค้นด้วยชื่อย่อ เช่น "พล" หรือรหัส 5 หลัก'
                />
              }
            />
          </div>
        </SectionCard>
      </div>
    </ListPageLayout>
  );
}
