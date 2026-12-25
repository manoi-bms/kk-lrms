// What the heights and colours of the 3D map mean, under the map.
import { MAP_LEGEND, type HospitalStatusTone } from '@/config/hospital-status';
import { AREA_SHAPES_CREDIT, REFERRAL_ARC_TH, type MapLayer } from '@/config/province-map';
import { STATUS_TONE } from '@/config/status-tone';
import { sceneTheme } from '@/lib/province3d/theme';
import { cn } from '@/lib/utils';

const [NONE, MOST] = sceneTheme('light').ramp;

export function MapLayerLegend({
  layer,
  most,
  hasRoutes,
}: {
  layer: MapLayer;
  /** Women in the busiest sub-district. */
  most: number;
  hasRoutes: boolean;
}) {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-caption text-ink-muted">
      {layer === 'homes' ? (
        <span className="inline-flex items-center gap-2">
          จำนวนหญิงตั้งครรภ์ในตำบล
          <span className="tabular-nums">0</span>
          <span
            aria-hidden="true"
            className="h-2 w-24 rounded-full border border-border"
            style={{ background: `linear-gradient(90deg, ${NONE}, ${MOST})` }}
          />
          <span className="tabular-nums">{most.toLocaleString('en-US')}</span>
        </span>
      ) : (
        <>
          <span>ความสูงของแท่งคือจำนวนผู้คลอด</span>
          {MAP_LEGEND.light.items.map(({ tone, label }) => (
            <Key key={label} tone={tone} label={label} />
          ))}
          {hasRoutes && <span>{REFERRAL_ARC_TH}</span>}
        </>
      )}
      <span>{AREA_SHAPES_CREDIT}</span>
    </div>
  );
}

function Key({ tone, label }: { tone: HospitalStatusTone; label: string }) {
  return (
    <span className="inline-flex items-center gap-1.5 text-ink">
      <span aria-hidden="true" className={cn('h-2 w-2 rounded-full', STATUS_TONE[tone].dot)} />
      {label}
    </span>
  );
}
