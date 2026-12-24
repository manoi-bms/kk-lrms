// PIH and PPH risk by AN for the ward board, from the central database. Kept
// apart from the live HOSxP feed: when it fails, the board still works and only
// these chips are missing, which the board says.
'use client';

import { useMemo } from 'react';
import useSWR from 'swr';
import { LIST_PAGE } from '@/config/list-page';
import type { LaborRisk, LaborRiskResponse } from '@/types/api';

export function useLaborRisk(hcode: string | null | undefined) {
  const { data, error, mutate } = useSWR<LaborRiskResponse>(
    hcode ? `/api/hospitals/${hcode}/labor-watch` : null,
    { refreshInterval: LIST_PAGE.refreshMs },
  );
  const byAn = useMemo(
    () => new Map<string, LaborRisk>((data?.women ?? []).map((w) => [w.an, w])),
    [data],
  );
  return { byAn, failed: Boolean(error) && !data, mutate: () => mutate() };
}
