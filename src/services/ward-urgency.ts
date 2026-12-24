// Who on the ward to see first, for the page heading and the red tile border.
import { bedWatch } from '@/lib/bed-tile-facts';
import { worstWatchLevel } from '@/services/maternal-watch';
import { classifyLabourStage, dedupeOccupantsByAn, placeOccupants } from '@/services/ward-board';
import type { BedOccupancyFull, BedSlot } from '@/types/maternity-ward';

export interface UrgentWomen {
  total: number;
  /** Their beds in roster order. Shorter than `total` when someone has none. */
  beds: string[];
}

/** Over the prolonged-latent rule, or a dangerous reading in the newest nurse note. */
export function isUrgentOnWard(o: BedOccupancyFull, now: number): boolean {
  return (
    classifyLabourStage(o, now) === 'prolongedLatent' ||
    worstWatchLevel(bedWatch(o, new Date(now))) === 'danger'
  );
}

export function urgentWomen(
  beds: BedSlot[],
  occupancy: BedOccupancyFull[],
  now: number,
): UrgentWomen {
  return {
    total: dedupeOccupantsByAn(occupancy).filter((o) => isUrgentOnWard(o, now)).length,
    beds: [...placeOccupants(beds, occupancy).byBed].flatMap(([bedno, list]) =>
      list.filter((o) => isUrgentOnWard(o, now)).map(() => bedno.trim()),
    ),
  };
}
