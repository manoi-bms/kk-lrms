// What to know about a woman before advising on her: drug allergies, long-term
// conditions, and how her pressure and weight have moved. What has not been
// received is said to be missing; "none recorded" is never "none".
import type { ReactNode } from 'react';
import { FactGrid, type Fact } from '@/components/shared/FactGrid';
import { FlagChip } from '@/components/shared/FlagChip';
import { SectionCard } from '@/components/shared/SectionCard';
import { HISTORY_SENSITIVE_NOTE } from '@/config/health-history-display';
import { formatBangkokDate, formatBangkokStamp } from '@/lib/bangkok-time';
import type { HealthHistory, HistoryBp } from '@/services/health-history';
import { isHighBp } from '@/services/vital-findings';

const day = (iso: string) => formatBangkokDate(new Date(iso));
const pressure = (bp: HistoryBp) => `${bp.sbp ?? '—'}/${bp.dbp ?? '—'}`;
const when = (bp: HistoryBp) =>
  bp.gaWeeks !== null ? `ที่ ${bp.gaWeeks} สัปดาห์` : `เมื่อ ${day(bp.at)}`;

function earlyFact({ earlyBp, raisedBefore }: HealthHistory['highlights']): Fact {
  const fact: Fact = {
    label: 'ความดันก่อน 20 สัปดาห์',
    value: earlyBp && pressure(earlyBp),
    note: earlyBp && when(earlyBp),
    tone: earlyBp && isHighBp(earlyBp) ? 'danger' : undefined,
  };
  if (!raisedBefore || raisedBefore.at === earlyBp?.at) return fact;
  const whose = raisedBefore.earlierPregnancy ? 'ครรภ์ก่อนเคยสูง' : 'เคยสูง';
  return {
    ...fact,
    note: `${whose} ${pressure(raisedBefore)} เมื่อ ${day(raisedBefore.at)}`,
    noteTone: 'danger',
  };
}

function highestFact(highest: HealthHistory['highlights']['highestBp']): Fact {
  const label = 'ความดันสูงสุดตั้งแต่ 20 สัปดาห์';
  if (!highest) return { label, value: null };
  const often = highest.raised > 0 ? ` สูง ${highest.raised} จาก ${highest.measured} ครั้งที่วัด` : '';
  return {
    label,
    value: pressure(highest),
    note: when(highest) + often,
    tone: isHighBp(highest) ? 'danger' : undefined,
  };
}

function weightFact(weight: HealthHistory['highlights']['weight']): Fact {
  const label = 'น้ำหนักเปลี่ยนในครรภ์นี้';
  if (!weight || weight.first.at === weight.last.at) return { label, value: null };
  if (!weight.believable) {
    return {
      label,
      value: null,
      note: `บันทึกไว้ ${weight.first.kg} และ ${weight.last.kg} กก. ต่างกันเกินจริง กรุณาตรวจกับโรงพยาบาล`,
      noteTone: 'warn',
    };
  }
  const gain = Math.round((weight.last.kg - weight.first.kg) * 10) / 10;
  return {
    label,
    value: gain > 0 ? `+${gain}` : String(gain),
    unit: 'กก.',
    note: `${weight.first.kg} เป็น ${weight.last.kg} กก.`,
  };
}

function Allergies({ allergies, sources }: Pick<HealthHistory, 'allergies' | 'sources'>) {
  const { items, notes, unread, withheld } = allergies;
  const quiet = 'text-label font-normal text-ink-muted';
  const lines: ReactNode[] = [
    ...items.map((a) => (
      <li key={`${a.hospitalName}-${a.agent}-${a.symptom}`}>
        <span className="text-body-lg font-semibold text-danger-text">
          {a.agent ?? 'ไม่ระบุชื่อยา'}
        </span>{' '}
        <span className="text-label font-normal text-ink">
          {[a.symptom, a.hospitalName].filter(Boolean).join(', ')}
        </span>
      </li>
    )),
    ...withheld.map((name) => (
      <li key={`held-${name}`} className="text-label font-semibold text-danger-text">
        มีบันทึกแพ้ยาที่ไม่แสดงที่นี่ ให้สอบถาม {name} ก่อนสั่งยา
      </li>
    )),
    ...notes.map((n) => (
      <li key={`note-${n.hospitalName}`} className="text-body text-ink">
        “{n.text}” <span className={quiet}>จากบัตรผู้ป่วย {n.hospitalName}</span>
      </li>
    )),
    ...unread.map((name) => (
      <li key={`unread-${name}`} className={quiet}>
        อ่านข้อมูลแพ้ยาไม่ได้จาก {name}
      </li>
    )),
  ];
  if (lines.length === 0) {
    return (
      <p className={quiet}>
        {sources.length === 0
          ? 'ยังไม่ได้รับข้อมูลแพ้ยาจากโรงพยาบาล'
          : 'ไม่มีบันทึกการแพ้ยาใน HOSxP ให้ถามผู้ป่วยซ้ำก่อนสั่งยา'}
      </p>
    );
  }
  return <ul className="flex flex-col gap-1">{lines}</ul>;
}

function Conditions({ highlights, sources }: Pick<HealthHistory, 'highlights' | 'sources'>) {
  const { conditions, diagnosesUnread } = highlights;
  const quiet = 'text-label font-normal text-ink-muted';
  if (conditions.length === 0 && diagnosesUnread.length === 0) {
    return (
      <p className={quiet}>
        {sources.length === 0
          ? 'ยังไม่ได้รับการวินิจฉัยจากโรงพยาบาล'
          : 'ไม่พบโรคเรื้อรังที่ระบบติดตาม การวินิจฉัยแต่ละครั้งอยู่ในตารางการมาโรงพยาบาล'}
      </p>
    );
  }
  return (
    <ul className="flex flex-col gap-1.5">
      {conditions.map((c) => (
        <li key={c.key} className="flex flex-wrap items-baseline gap-x-2">
          <FlagChip tone="warn">{c.label}</FlagChip>
          <span className="text-caption text-ink-muted">
            พบล่าสุด {day(c.lastAt)}, {c.hospitalName}
          </span>
        </li>
      ))}
      {diagnosesUnread.map((name) => (
        <li key={`unread-${name}`} className={quiet}>
          อ่านการวินิจฉัยไม่ได้จาก {name}
        </li>
      ))}
    </ul>
  );
}

function provenance(sources: HealthHistory['sources']): string {
  if (sources.length === 0) {
    return 'ตอนนี้มีเฉพาะข้อมูลฝากครรภ์และการรับไว้คลอด เวชระเบียนครั้งอื่นจะมาเมื่อโรงพยาบาลซิงก์ข้อมูลรอบถัดไป';
  }
  const each = sources.map((s) => `${s.hospitalName} ณ ${formatBangkokStamp(new Date(s.syncedAt))}`);
  return `เวชระเบียนย้อนหลัง 2 ปีจาก ${each.join(', ')}`;
}

export function HealthHighlightsCard({ history }: { history: HealthHistory }) {
  const { highlights, allergies, sources, otherPersonAt, nameDiffers } = history;
  const heading = 'mb-1.5 text-label font-semibold text-ink';
  return (
    <SectionCard title="ประวัติสุขภาพที่ควรรู้" description={provenance(sources)}>
      <div className="@container">
        <div className="grid grid-cols-1 gap-x-10 gap-y-5 @min-[44rem]:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,1.6fr)]">
          <div>
            <h3 className={heading}>แพ้ยา</h3>
            <Allergies allergies={allergies} sources={sources} />
          </div>
          <div>
            <h3 className={heading}>โรคและภาวะที่เคยวินิจฉัย</h3>
            <Conditions highlights={highlights} sources={sources} />
          </div>
          <FactGrid
            facts={[
              earlyFact(highlights),
              highestFact(highlights.highestBp),
              weightFact(highlights.weight),
            ]}
            className="grid-cols-[repeat(auto-fit,minmax(9.5rem,1fr))]"
          />
        </div>
        <div className="mt-4 flex flex-col gap-1.5 border-t border-border pt-3 text-caption text-ink-muted">
          {otherPersonAt.length > 0 && (
            <p className="text-label text-warn-text">
              ไม่แสดงข้อมูลที่อาจเป็นของคนอื่นจาก {otherPersonAt.join(', ')} เพราะพบชื่อหรือวันเกิดไม่ตรงกันในเลขบัตรประชาชนนี้
              กรุณาตรวจเลขบัตรกับโรงพยาบาล
            </p>
          )}
          {nameDiffers && (
            <p className="text-label text-warn-text">
              ชื่อในเวชระเบียนของโรงพยาบาลไม่ตรงกับชื่อในหน้านี้ กรุณายืนยันตัวผู้ป่วยก่อนใช้ข้อมูล
            </p>
          )}
          <p>{HISTORY_SENSITIVE_NOTE}</p>
        </div>
      </div>
    </SectionCard>
  );
}
