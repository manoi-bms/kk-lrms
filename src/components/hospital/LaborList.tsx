// The labour ward, one row per woman: who, what needs a look, how far along.
'use client';
import { ConsoleRowLink } from '@/components/hospital/ConsoleRowLink';
import { FlagChip } from '@/components/shared/FlagChip';
import { ScaleTrack } from '@/components/shared/ScaleTrack';
import { ScoreSquare } from '@/components/shared/ScoreSquare';
import { HOSPITAL_CONSOLE } from '@/config/hospital-network';
import { maskName } from '@/lib/pii-mask';
import { formatDurationTh } from '@/lib/relative-time';
import { buildPatientId } from '@/lib/utils';
import { laborRiskLevel, laborSignals, type LaborSignal } from '@/services/hospital-console';
import type { ConsoleLaborPatient } from '@/types/hospital-console';

/** Flags as chips; a gap in the record as plain words, so that a ward that
 *  charts on paper is not a wall of amber. */
export function LaborSignals({ signals }: { signals: readonly LaborSignal[] }) {
  if (signals.length === 0) return null;
  return (
    <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1">
      {signals.map((s) =>
        s.tone === 'note' ? (
          <span key={s.key} className="text-caption text-ink-muted">
            {s.label}
          </span>
        ) : (
          <FlagChip key={s.key} tone={s.tone}>
            {s.label}
          </FlagChip>
        ),
      )}
    </div>
  );
}

export function LaborFacts({ patient: p }: { patient: ConsoleLaborPatient }) {
  return (
    <div className="flex flex-wrap gap-x-3 text-label font-normal text-ink-muted">
      <span>อายุ {p.age} ปี</span>
      {p.gravida != null && <span>ครรภ์ที่ {p.gravida}</span>}
      {p.ga_weeks != null && <span>{p.ga_weeks} สัปดาห์</span>}
      <span className="tabular-nums">AN {p.an}</span>
    </div>
  );
}

export function LaborList({
  patients,
  hcode,
  selected,
  onSelect,
}: {
  patients: readonly ConsoleLaborPatient[];
  hcode: string;
  selected: string | null;
  onSelect: (an: string) => void;
}) {
  return (
    <ul className="-mx-5 -mb-5 divide-y divide-border overflow-hidden rounded-b-2xl border-t border-border">
      {patients.map((p) => {
        const stay = formatDurationTh(p.admit_date);
        const cervix = p.latest?.cervixCm;
        // The square already shows a high score in red.
        const signals = laborSignals(p).filter((s) => s.key !== 'cpd');
        return (
          <li key={p.an}>
            <ConsoleRowLink
              href={`/patients/${buildPatientId(hcode, p.an)}`}
              selected={selected === p.an}
              onSelect={() => onSelect(p.an)}
              className="grid-cols-[auto_minmax(0,1fr)] @min-[560px]:grid-cols-[auto_minmax(0,1fr)_8rem]"
            >
              <ScoreSquare score={p.cpd_score} level={laborRiskLevel(p)} />
              <div className="min-w-0">
                <div className="text-body-lg font-semibold text-ink">{maskName(p.name)}</div>
                <LaborFacts patient={p} />
                <LaborSignals signals={signals} />
              </div>
              <div className="col-start-2 flex flex-wrap items-baseline gap-x-4 text-label @min-[560px]:col-start-auto @min-[560px]:block">
                {cervix ? (
                  <div>
                    <span className="font-normal text-ink-muted">ปากมดลูก</span>{' '}
                    <span className="text-ink tabular-nums">{cervix.value} ซม.</span>
                    <ScaleTrack
                      value={cervix.value}
                      max={10}
                      marks={[HOSPITAL_CONSOLE.nearSecondStageCervixCm]}
                      fillClass="bg-brand"
                      className="mt-1 h-1.5"
                    />
                  </div>
                ) : (
                  <div className="font-normal text-ink-muted">ไม่มีบันทึกปากมดลูก</div>
                )}
                {stay && (
                  <div className="font-normal text-ink-muted @min-[560px]:mt-1">รับไว้ {stay}</div>
                )}
              </div>
            </ConsoleRowLink>
          </li>
        );
      })}
    </ul>
  );
}
