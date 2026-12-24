// Every ANC lab result on file for a pregnancy, from all hospitals involved.
// Display decisions come from buildJourneyLabPanel / presentLabResult.
'use client';

import type { ReactNode } from 'react';
import { TrendCharts, chartsWithData, type TrendChart } from '@/components/charts/TrendCharts';
import { LabTile, type LabTileStatus } from '@/components/patient/LabTile';
import { EmptyState } from '@/components/shared/EmptyState';
import { ErrorState } from '@/components/shared/ErrorState';
import { InlineNotice } from '@/components/shared/InlineNotice';
import { LoadingState } from '@/components/shared/LoadingState';
import { NoRecordLine } from '@/components/shared/NoRecordLine';
import { SectionCard } from '@/components/shared/SectionCard';
import {
  ANC_LAB_ACCESS_DENIED,
  ANC_LAB_EARLIER_POSITIVE_NOTE,
  ANC_LAB_GREY_LEGEND,
  ANC_LAB_OWN_RESULTS_NOTICE,
  ANC_LAB_SOURCE_LABEL,
} from '@/config/anc-lab-display';
import { useJourneyLabs } from '@/hooks/useJourneyLabs';
import { formatBangkokDate, formatBangkokStamp } from '@/lib/bangkok-time';
import { cn } from '@/lib/utils';
import type { JourneyLabResult } from '@/services/anc-lab-results';
import {
  buildJourneyLabPanel,
  presentLabResult,
  type JourneyLabPanelModel,
  type LabTone,
  type LabTrend,
} from '@/services/anc-lab-presentation';

const SECTION_TITLE = 'ผลตรวจทางห้องปฏิบัติการทั้งหมดจาก HOSxP';

const STATUS_FOR_TONE: Record<LabTone, LabTileStatus> = {
  abnormal: 'abnormal',
  normal: 'normal',
  neutral: 'neutral',
  concealed: 'concealed',
  unreadable: 'unreadable',
  none: 'missing',
};

const GRID = 'grid grid-cols-[repeat(auto-fill,minmax(11rem,1fr))] gap-x-6 gap-y-5';

/** When, how far along and where; each entry stays whole when the line wraps. */
function ResultContext({ r }: { r: JourneyLabResult }) {
  const parts = [
    r.resultDate ? formatBangkokDate(new Date(r.resultDate)) : 'ไม่ระบุวันที่',
    r.gaWeeks !== null && `GA ${r.gaWeeks} สัปดาห์`,
    r.hospitalName,
    ANC_LAB_SOURCE_LABEL[r.source],
  ].filter((p): p is string => Boolean(p));
  return (
    <span className="flex flex-wrap gap-x-3">
      {parts.map((p) => (
        <span key={p}>{p}</span>
      ))}
    </span>
  );
}

function ResultNotes({ r }: { r: JourneyLabResult }) {
  const p = presentLabResult(r);
  return (
    <div className="text-caption text-ink-muted">
      <ResultContext r={r} />
      {r.normalReference && <div>ค่าอ้างอิง HOSxP: {r.normalReference}</div>}
      {r.canonicalTest === null && p.hosxpFlagged && <div>HOSxP ระบุว่าผิดปกติ</div>}
      {r.classificationNote === 'value_shape_mismatch' && (
        <div>รูปแบบผลไม่ตรงกับชื่อการตรวจ กรุณาตรวจสอบใน HOSxP</div>
      )}
      {p.note && <div className="text-warn-text">{p.note}</div>}
      {p.contextUnreadable && p.tone !== 'unreadable' && (
        <div className="text-warn-text">อ่านข้อมูลประกอบบางส่วนไม่ได้ กรุณาตรวจสอบใน HOSxP</div>
      )}
    </div>
  );
}

function OlderResults({ rows }: { rows: JourneyLabResult[] }) {
  if (rows.length === 0) return null;
  return (
    <ul aria-label="ผลก่อนหน้า" className="mt-1 flex flex-col gap-1.5 text-caption text-ink-muted">
      {rows.map((r) => {
        const p = presentLabResult(r);
        const abnormal = p.tone === 'abnormal';
        return (
          <li key={r.id}>
            <span className="flex flex-wrap gap-x-2">
              <span
                className={cn(
                  'font-semibold tabular-nums',
                  abnormal ? 'text-danger-text' : 'text-ink',
                )}
              >
                {p.value ?? p.stateLabel ?? '—'}
                {p.value !== null && r.unit ? ` ${r.unit}` : ''}
              </span>
              {p.value !== null && p.stateLabel}
            </span>
            <ResultContext r={r} />
          </li>
        );
      })}
    </ul>
  );
}

function ResultTile({
  label,
  r,
  older = [],
  earlierPositive = null,
}: {
  label: string;
  r: JourneyLabResult;
  older?: JourneyLabResult[];
  earlierPositive?: JourneyLabResult | null;
}) {
  const p = presentLabResult(r, { earlierPositive: earlierPositive !== null });
  return (
    <LabTile
      testId={`lab-tile-${label}`}
      label={label}
      value={p.value}
      unit={r.unit}
      status={STATUS_FOR_TONE[p.tone]}
      statusLabel={p.stateLabel}
    >
      {earlierPositive && (
        <div
          data-testid="lab-earlier-positive"
          className="text-caption font-semibold text-danger-text"
        >
          {ANC_LAB_EARLIER_POSITIVE_NOTE}{' '}
          {earlierPositive.resultDate
            ? formatBangkokDate(new Date(earlierPositive.resultDate))
            : 'ไม่ระบุวันที่'}
        </div>
      )}
      <ResultNotes r={r} />
      <OlderResults rows={older} />
    </LabTile>
  );
}

function Group({
  title,
  testId,
  children,
}: {
  title: string;
  testId?: string;
  children: ReactNode;
}) {
  return (
    <div data-testid={testId}>
      <h3 className="mb-3 text-body font-semibold text-ink">{title}</h3>
      {children}
    </div>
  );
}

type TrendPoint = LabTrend['points'][number];

const trendChart = (t: LabTrend): TrendChart<TrendPoint> => ({
  title: t.labelTh,
  unit: t.unit ?? '',
  series: [{ key: t.test, label: t.labelTh, read: (p) => p.value }],
  marks: [],
});

function MissingTests({ items }: { items: JourneyLabPanelModel['missing'] }) {
  if (items.length === 0) return null;
  return (
    <div data-testid="lab-missing-list">
      <NoRecordLine what="ผล" names={items.map((m) => m.labelTh)} />
    </div>
  );
}

function Provenance({ sources }: { sources: JourneyLabPanelModel['sources'] }) {
  return (
    <p data-testid="lab-provenance" className="flex flex-wrap gap-x-4 text-label text-ink-muted">
      <span>แหล่งข้อมูล: HOSxP</span>
      {sources.map((s) => (
        <span key={s.hospitalName}>
          {s.hospitalName} ซิงก์ล่าสุด {formatBangkokStamp(new Date(s.lastSyncedAt))}
        </span>
      ))}
    </p>
  );
}

function PanelBody({
  panel,
  showMissing,
}: {
  panel: JourneyLabPanelModel;
  /** Off when only part of the record is visible: absent here may exist elsewhere. */
  showMissing: boolean;
}) {
  return (
    <div className="flex flex-col gap-6">
      <div>
        <Provenance sources={panel.sources} />
        <p className="mt-1 text-caption text-ink-muted">
          สีแดงแสดงเฉพาะผลที่ HOSxP หรือตัวผลตรวจระบุว่าผิดปกติ ระบบไม่ได้ประเมินค่าตัวเลขในส่วนนี้
        </p>
        <p className="text-caption text-ink-muted">{ANC_LAB_GREY_LEGEND}</p>
      </div>
      {panel.trends.length > 0 && (
        <TrendCharts
          charts={panel.trends.flatMap((t) => chartsWithData([trendChart(t)], t.points))}
          nameOf={(p: TrendPoint) => formatBangkokDate(new Date(p.date))}
        />
      )}
      {panel.groups.map((group) => (
        <Group key={group.id} title={group.titleTh}>
          <div className={GRID}>
            {group.tests.map((t) => (
              <ResultTile
                key={t.test}
                label={t.labelTh}
                r={t.latest}
                older={t.older}
                earlierPositive={t.earlierPositive}
              />
            ))}
          </div>
        </Group>
      ))}
      {panel.other.length > 0 && (
        <Group title="ผลตรวจอื่น ๆ" testId="lab-other">
          <div className={GRID}>
            {panel.other.map((r) => (
              <ResultTile
                key={r.id}
                label={r.labItemsName ?? r.ancLabName ?? 'ไม่ระบุชื่อการตรวจ'}
                r={r}
              />
            ))}
          </div>
        </Group>
      )}
      {showMissing && <MissingTests items={panel.missing} />}
    </div>
  );
}

export function JourneyLabPanel({ journeyId }: { journeyId: string }) {
  const { results, tier, error, isForbidden, isLoading, mutate } = useJourneyLabs(journeyId);
  const ownResultsOnly = tier === 'own_results';

  let body: ReactNode;
  if (isForbidden) {
    body = (
      <ErrorState
        variant="banner"
        message={ANC_LAB_ACCESS_DENIED.message}
        remedy={ANC_LAB_ACCESS_DENIED.remedy}
      />
    );
  } else if (results === null && isLoading) {
    body = <LoadingState message="กำลังโหลดผลตรวจ..." />;
  } else if (results === null) {
    body = (
      <ErrorState
        message="โหลดผลตรวจไม่สำเร็จ"
        remedy="กดลองใหม่ หากยังไม่ได้ให้แจ้งผู้ดูแลระบบ"
        onRetry={() => void mutate()}
      />
    );
  } else {
    const panel = buildJourneyLabPanel(results);
    body = (
      <>
        {error && (
          <ErrorState
            variant="banner"
            message="อัปเดตผลตรวจไม่สำเร็จ กำลังแสดงข้อมูลล่าสุดที่โหลดไว้"
            remedy="กดลองใหม่ หากยังไม่ได้ให้แจ้งผู้ดูแลระบบ"
            onRetry={() => void mutate()}
          />
        )}
        {ownResultsOnly && (
          <InlineNotice tone="info" className="mb-2">
            {ANC_LAB_OWN_RESULTS_NOTICE}
          </InlineNotice>
        )}
        {results.length === 0 ? (
          <>
            <EmptyState
              title={ownResultsOnly ? 'โรงพยาบาลนี้ยังไม่มีผลตรวจของผู้ป่วยรายนี้' : 'ยังไม่มีผลตรวจในระบบ'}
              description="ผลตรวจจะแสดงเมื่อ HOSxP ของโรงพยาบาลซิงก์ข้อมูลเข้ามา"
            />
            {!ownResultsOnly && <MissingTests items={panel.missing} />}
          </>
        ) : (
          <PanelBody panel={panel} showMissing={!ownResultsOnly} />
        )}
      </>
    );
  }

  return <SectionCard title={SECTION_TITLE}>{body}</SectionCard>;
}
