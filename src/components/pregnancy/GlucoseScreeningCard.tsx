// Diabetes screening: where she stands and why, her GCT, each OGTT sample next
// to its limit, and her risk factors. Nothing here is ever green: a value under
// the limit is a value, and a factor nobody sent is said to be unknown.
import { SectionCard } from '@/components/shared/SectionCard';
import {
  GCT_MG_DL,
  GDM_RISK_NOT_SENT_TH,
  GLUCOSE_STATUS_TH,
  GLUCOSE_STATUS_TONE,
  OGTT_100G_MG_DL,
  OGTT_75G_MG_DL,
  OGTT_SAMPLE_TH,
  OGTT_SAMPLES,
  SCREENING_SOURCE_TH,
  SCREENING_UNREAD_TH,
} from '@/config/glucose-screening';
import { STATUS_TONE } from '@/config/status-tone';
import { cn, formatThaiDate } from '@/lib/utils';
import type { GctResult, GlucoseScreening, OgttResult } from '@/services/glucose-screening';

/** "26 สัปดาห์ (1 ต.ค. 69)" */
export function TakenOn({ date, week }: { date: string | null; week: number | null }) {
  const parts = [week !== null && `${week} สัปดาห์`, date && `(${formatThaiDate(date)})`];
  const text = parts.filter(Boolean).join(' ');
  return text ? <span className="text-caption text-ink-muted">ตรวจเมื่อ {text}</span> : null;
}

function Gct({ gct }: { gct: GctResult }) {
  const high = gct.grade !== 'clear';
  return (
    <div className="flex items-start justify-between gap-4">
      <div>
        <div className="text-body font-medium text-ink">GCT 50 กรัม</div>
        <TakenOn {...gct} />
      </div>
      <div className="text-right">
        <div className={cn('text-body-lg font-semibold', high ? 'text-danger-text' : 'text-ink')}>
          {gct.value} mg/dL
        </div>
        <div className="text-caption text-ink-muted">เกณฑ์ {GCT_MG_DL.raised}</div>
      </div>
    </div>
  );
}

/** Without a third hour it may have been the 75 g test, which has lower limits. */
const limitOf = (ogtt: OgttResult, sample: (typeof OGTT_SAMPLES)[number]) =>
  ogtt.values.h3 === undefined && sample !== 'h3' && ogtt.verdict !== 'diabetes'
    ? OGTT_75G_MG_DL[sample]
    : OGTT_100G_MG_DL[sample];

function Ogtt({ ogtt }: { ogtt: OgttResult }) {
  const timed = Object.keys(ogtt.values).length > 0;
  return (
    <div>
      <div className="flex flex-wrap items-baseline justify-between gap-x-4">
        <span className="text-body font-medium text-ink">OGTT (mg/dL)</span>
        <TakenOn {...ogtt} />
      </div>
      {timed && (
        <dl className="mt-1 grid grid-cols-4 gap-1">
          {OGTT_SAMPLES.map((sample) => {
            const value = ogtt.values[sample];
            const raised = ogtt.raised.includes(sample);
            return (
              <div
                key={sample}
                data-testid={`ogtt-${sample}`}
                data-raised={raised}
                className="rounded-lg bg-surface-muted px-2 py-1.5 text-center"
              >
                <dt className="text-caption text-ink-muted">{OGTT_SAMPLE_TH[sample]}</dt>
                <dd
                  className={cn(
                    'tabular-nums',
                    value === undefined
                      ? 'text-label text-ink-muted'
                      : cn(
                          'text-body-lg font-semibold',
                          raised ? 'text-danger-text' : 'text-ink',
                        ),
                  )}
                >
                  {value ?? 'ไม่มีผล'}
                </dd>
                <dd className="text-caption text-ink-muted">เกณฑ์ {limitOf(ogtt, sample)}</dd>
              </div>
            );
          })}
        </dl>
      )}
      {ogtt.unlabelled.length > 0 && (
        <p className="mt-1 text-label font-normal text-ink">
          ไม่ระบุเวลาที่เจาะ: {ogtt.unlabelled.join(', ')}
        </p>
      )}
    </div>
  );
}

export function GlucoseScreeningCard({ glucose }: { glucose: GlucoseScreening | null }) {
  return (
    <SectionCard title="คัดกรองเบาหวานขณะตั้งครรภ์" description={SCREENING_SOURCE_TH}>
      {glucose === null ? (
        <p className="text-body text-ink-muted">{SCREENING_UNREAD_TH}</p>
      ) : (
        <div className="flex flex-col gap-3">
          <div>
            <p
              className={cn(
                'text-body-lg font-semibold',
                STATUS_TONE[GLUCOSE_STATUS_TONE[glucose.status]].text,
              )}
            >
              {GLUCOSE_STATUS_TH[glucose.status]}
            </p>
            {glucose.reasons.map((r) => (
              <p key={r} className="text-body text-ink">
                {r}
              </p>
            ))}
          </div>
          {glucose.gct && <Gct gct={glucose.gct} />}
          {glucose.ogtt && <Ogtt ogtt={glucose.ogtt} />}
          <div className="border-t border-border pt-3">
            <h3 className="text-label text-ink-muted">ปัจจัยเสี่ยงเบาหวาน</h3>
            {glucose.riskFactors.length > 0 ? (
              <ul className="text-body text-ink">
                {glucose.riskFactors.map((f) => (
                  <li key={f}>{f}</li>
                ))}
              </ul>
            ) : (
              <p className="text-body text-ink">ไม่พบในข้อมูลที่ส่งมา</p>
            )}
            <p className="mt-1 text-caption text-ink-muted">ยังไม่มีข้อมูล {GDM_RISK_NOT_SENT_TH}</p>
          </div>
        </div>
      )}
    </SectionCard>
  );
}
