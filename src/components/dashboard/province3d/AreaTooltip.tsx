// The pop-up over a sub-district on the maps of where pregnant women live.
import type { PregnancyMapArea } from '@/types/api';

export interface AreaTooltipProps {
  name: string;
  districtName: string;
  /** null = the figures have not been read. */
  area: PregnancyMapArea | 'nobody' | null;
}

export function AreaTooltip({ name, districtName, area }: AreaTooltipProps) {
  return (
    <div className="w-52 space-y-2 whitespace-normal p-1 font-sans text-label text-ink">
      <div>
        <p className="text-body font-semibold">ต.{name}</p>
        <p className="text-caption text-ink-muted">อ.{districtName}</p>
      </div>
      {area && area !== 'nobody' ? (
        <div className="border-t border-border pt-2">
          <AreaFacts area={area} />
        </div>
      ) : (
        <p className="border-t border-border pt-2 text-caption text-ink-muted">
          {area ? 'ไม่มีหญิงตั้งครรภ์ในทะเบียน' : 'ยังไม่ได้ข้อมูลหญิงตั้งครรภ์'}
        </p>
      )}
    </div>
  );
}

export function AreaFacts({ area }: { area: PregnancyMapArea }) {
  return (
    <dl className="flex flex-wrap gap-x-4 gap-y-1">
      <Fact label="หญิงตั้งครรภ์" count={area.total} strong />
      {area.hr3 > 0 && <Fact label="HR3" count={area.hr3} />}
      {area.foreign > 0 && <Fact label="ต่างชาติ" count={area.foreign} />}
    </dl>
  );
}

function Fact({ label, count, strong }: { label: string; count: number; strong?: boolean }) {
  return (
    <div>
      <dt className="text-caption text-ink-muted">{label}</dt>
      <dd className={strong ? 'text-body-lg font-semibold tabular-nums' : 'text-body tabular-nums'}>
        {count.toLocaleString('en-US')} ราย
      </dd>
    </div>
  );
}
