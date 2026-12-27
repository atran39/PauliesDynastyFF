'use client';

import { useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { buildSeasonHref } from './navigation';

/**
 * Returns a stable callback that navigates to `/team?owner=...&season=...`.
 */
export function useNavigateToTeam(selectedSeason?: number | 'all') {
  const router = useRouter();
  return useCallback(
    (owner: string) => {
      router.push(buildSeasonHref('/team', selectedSeason, { owner }));
    },
    [router, selectedSeason]
  );
}
