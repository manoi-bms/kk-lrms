// Where the women on the ANC register live. Counts only: the names stay on the
// register, which the map opens for one area. The address is the one on her
// HOSxP patient card, so it may not be where she stays now.
import type { DatabaseAdapter } from '@/db/adapter';
import { ancFreshnessSql, ancRegistryScopeSql } from '@/config/anc-freshness';
import { UNKNOWN_NATIONALITY_TH, isForeign } from '@/config/nationality';
import { AncRiskLevel, CareStage } from '@/types/domain';
import type { PregnancyMapArea, PregnancyMapResponse } from '@/types/api';

interface GroupRow {
  province: string | null;
  province_name: string | null;
  area: string | null;
  tambon_name: string | null;
  district_name: string | null;
  nationality_code: string | null;
  nationality_name: string | null;
  hr3: number | string;
  total: number | string;
}

const busiestFirst = (
  a: { total: number; code: string | null },
  b: { total: number; code: string | null },
) => b.total - a.total || (a.code ?? '').localeCompare(b.code ?? '');

export async function getPregnancyMap(
  db: DatabaseAdapter,
  provinceCode: string,
  now: Date = new Date(),
): Promise<PregnancyMapResponse> {
  const fresh = ancFreshnessSql('mj', now);
  const rows = await db.query<GroupRow>(
    `SELECT w.*, p.province_name, t.tambon_name, d.district_name
       FROM (SELECT mj.changwat_code AS province,
                    mj.changwat_code || mj.amphur_code || mj.tambon_code AS area,
                    mj.nationality_code, MAX(mj.nationality_name) AS nationality_name,
                    COUNT(*) FILTER (WHERE mj.anc_risk_level = ?) AS hr3,
                    COUNT(*) AS total
               FROM maternal_journeys mj
              WHERE mj.care_stage = ? AND ${ancRegistryScopeSql('mj')} AND ${fresh.clause}
              GROUP BY 1, 2, 3) w
       LEFT JOIN provinces p ON p.province_code = w.province
       LEFT JOIN tambons t ON t.tambon_code = w.area
       LEFT JOIN districts d ON d.district_code = t.district_code`,
    [AncRiskLevel.HR3, CareStage.PREGNANCY, ...fresh.params],
  );

  const areas = new Map<string, PregnancyMapArea>();
  const outside = new Map<string, PregnancyMapResponse['outside'][number]>();
  const nationalities = new Map<string, PregnancyMapResponse['nationalities'][number]>();
  let total = 0;
  let unknown = 0;

  for (const row of rows) {
    const women = Number(row.total);
    total += women;

    const nationality = nationalities.get(row.nationality_code ?? '') ?? {
      code: row.nationality_code,
      name: row.nationality_code ? (row.nationality_name ?? '') : UNKNOWN_NATIONALITY_TH,
      total: 0,
    };
    nationality.total += women;
    nationalities.set(row.nationality_code ?? '', nationality);

    if (row.province && row.province !== provinceCode && row.province_name) {
      const place = outside.get(row.province) ?? {
        code: row.province,
        name: row.province_name,
        total: 0,
      };
      place.total += women;
      outside.set(row.province, place);
    } else if (row.area && row.tambon_name && row.province === provinceCode) {
      const area = areas.get(row.area) ?? {
        code: row.area,
        name: row.tambon_name,
        districtName: row.district_name ?? '',
        total: 0,
        hr3: 0,
        foreign: 0,
      };
      area.total += women;
      area.hr3 += Number(row.hr3);
      if (isForeign(row.nationality_code)) area.foreign += women;
      areas.set(row.area, area);
    } else {
      unknown += women;
    }
  }

  return {
    provinceCode,
    total,
    areas: [...areas.values()].sort(busiestFirst),
    outside: [...outside.values()].sort(busiestFirst),
    unknown,
    // Not recorded comes last, whatever its size.
    nationalities: [...nationalities.values()].sort(
      (a, b) => Number(a.code === null) - Number(b.code === null) || busiestFirst(a, b),
    ),
    updatedAt: now.toISOString(),
  };
}
