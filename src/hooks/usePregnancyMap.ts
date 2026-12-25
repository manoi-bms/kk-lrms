'use client';

import { LIST_PAGE } from '@/config/list-page';
import { useListData } from '@/hooks/useListData';
import type { PregnancyMapResponse } from '@/types/api';

/** Pregnant women by where they live; fetched only while a map shows them. */
export const usePregnancyMap = (shown: boolean) =>
  useListData<PregnancyMapResponse>(shown ? '/api/journeys/map' : null, LIST_PAGE.refreshMs);
