// เฝ้าระวังมารดา: shock index, PIH, PPH and MEOWS for one woman. Each row gives
// the finding, what it rests on, what was not recorded, and when. "Not enough
// data" is said in words, and nothing here is ever green.
import { HintButton } from '@/components/shared/HintButton';
import { SectionCard } from '@/components/shared/SectionCard';
import {
  WATCH_HINT_TH,
  WATCH_LEVEL_TH,
  WATCH_NAME_TH,
  WATCH_PROVISIONAL_TH,
  type WatchKey,
  type WatchLevel,
} from '@/config/maternal-watch';
import { cn, formatRelativeTime } from '@/lib/utils';
import type { MaternalWatch } from '@/services/maternal-watch';

const TEXT: Record<WatchLevel, string> = {
  danger: 'text-danger-text',
  warn: 'text-warn-text',
  risk_high: 'text-warn-text',
  risk: 'text-ink',
  unknown: 'text-ink-muted',
  clear: 'text-ink',
};

const ORDER: readonly WatchKey[] = ['shock', 'pih', 'pph', 'meows'];

function Row({ name, watch }: { name: WatchKey; watch: MaternalWatch }) {
  const w = watch[name];
  const value = name === 'shock' ? watch.shock.value : null;
  return (
    <li
      data-testid={`watch-${name}`}
      data-level={w.level}
      className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-5 py-3"
    >
      <div className="min-w-0">
        <div className="flex items-center gap-1.5 text-body font-medium text-ink">
          {WATCH_NAME_TH[name]}
          <HintButton
            label={WATCH_NAME_TH[name]}
            title={WATCH_NAME_TH[name]}
            body={
              <ul className="flex flex-col gap-1">
                {WATCH_HINT_TH[name].map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ul>
            }
            className="text-ink-muted"
          />
        </div>
        {name !== 'shock' && w.label && (
          <div className={cn('text-body font-semibold', TEXT[w.level])}>{w.label}</div>
        )}
        {w.reasons.length > 0 && (
          <ul className="flex flex-wrap gap-x-4 text-label font-normal text-ink">
            {w.reasons.map((r) => (
              <li key={r}>{r}</li>
            ))}
          </ul>
        )}
        {w.missing.length > 0 && (
          <div className="text-caption text-ink-muted">ยังไม่มีข้อมูล: {w.missing.join(', ')}</div>
        )}
        {w.at && (
          <div className="text-caption text-ink-muted">วัดเมื่อ {formatRelativeTime(w.at)}</div>
        )}
      </div>
      <div className="text-right">
        {value !== null && (
          <div className={cn('text-title font-semibold tabular-nums', TEXT[w.level])}>
            {value.toFixed(2)}
          </div>
        )}
        <div className={cn('text-label', TEXT[w.level])}>{WATCH_LEVEL_TH[w.level]}</div>
      </div>
    </li>
  );
}

export function MaternalWatchCard({ watch }: { watch: MaternalWatch | null }) {
  return (
    <SectionCard title="เฝ้าระวังมารดา" description={WATCH_PROVISIONAL_TH}>
      {watch === null ? (
        <p className="text-body text-ink-muted">
          ยังคำนวณไม่ได้ในขณะนี้ ให้ดูสัญญาณชีพและประวัติฝากครรภ์โดยตรง ระบบจะลองใหม่ภายใน 30 วินาที
        </p>
      ) : (
        <ul className="-my-3 divide-y divide-border">
          {ORDER.map((name) => (
            <Row key={name} name={name} watch={watch} />
          ))}
        </ul>
      )}
    </SectionCard>
  );
}
