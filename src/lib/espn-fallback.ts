/**
 * ESPN Fantasy Football weekly pre-game projection fallback.
 *
 * Used strictly when Sleeper's API wipes an active player's weekly projection
 * to 0.00 (even though the player played and recorded non-zero fantasy points).
 * Projected stat lines from ESPN are scored with the league's exact Sleeper
 * scoring_settings so point totals remain 100% rules-consistent.
 */

export const ESPN_STAT_MAP: Record<string, string> = {
  '3': 'pass_yd',
  '4': 'pass_td',
  '19': 'pass_2pt',
  '20': 'pass_int',
  '24': 'rush_yd',
  '25': 'rush_td',
  '26': 'rush_2pt',
  '42': 'rec_yd',
  '43': 'rec_td',
  '44': 'rec_2pt',
  '53': 'rec',
  '72': 'fum_lost',
};

export interface EspnPlayerStatBlock {
  seasonId: number;
  scoringPeriodId: number;
  statSourceId: number;
  appliedTotal?: number;
  stats?: Record<string, number>;
}

export interface EspnPlayerCatalogEntry {
  id: number;
  player?: {
    fullName?: string;
    stats?: EspnPlayerStatBlock[];
  };
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function normalizePlayerName(name: string): string {
  return name
    .toLowerCase()
    .replace(/\b(jr\.?|sr\.?|ii|iii|iv|v)\b/g, '')
    .replace(/[^a-z0-9]/g, '')
    .trim();
}

export function convertEspnStatsToSleeper(
  espnStats: Record<string, number> | undefined
): Record<string, number> {
  const out: Record<string, number> = {};
  if (!espnStats) return out;
  for (const [espnKey, sleeperKey] of Object.entries(ESPN_STAT_MAP)) {
    const val = espnStats[espnKey];
    if (typeof val === 'number' && Number.isFinite(val) && val !== 0) {
      out[sleeperKey] = round2(val);
    }
  }
  return out;
}

export interface EspnWeeklyProjectionIndex {
  byEspnId: Map<string, Record<string, number>>;
  byNormName: Map<string, Record<string, number>>;
}

/**
 * Pure indexer that extracts weekly projected stat maps (statSourceId === 1)
 * from raw ESPN `kona_player_info` entries for a given season (and optional week).
 */
export function indexEspnWeeklyProjections(
  entries: EspnPlayerCatalogEntry[],
  season: number,
  targetWeek?: number
): EspnWeeklyProjectionIndex {
  const byEspnId = new Map<string, Record<string, number>>();
  const byNormName = new Map<string, Record<string, number>>();

  for (const entry of entries) {
    const espnId = entry.id;
    const normName = entry.player?.fullName ? normalizePlayerName(entry.player.fullName) : '';
    for (const st of entry.player?.stats ?? []) {
      if (st.statSourceId !== 1 || st.scoringPeriodId <= 0) continue;
      if (st.seasonId !== season) continue;
      if (targetWeek !== undefined && st.scoringPeriodId !== targetWeek) continue;

      const converted = convertEspnStatsToSleeper(st.stats);
      if (Object.keys(converted).length === 0) continue;

      byEspnId.set(`${st.seasonId}:${espnId}:${st.scoringPeriodId}`, converted);
      if (normName) {
        byNormName.set(`${st.seasonId}:${normName}:${st.scoringPeriodId}`, converted);
      }
    }
  }

  return { byEspnId, byNormName };
}

/**
 * Fetch ESPN's fantasy player catalog for a given season (politely paginated).
 */
export async function fetchEspnSeasonCatalog(
  season: number,
  options: { delayMs?: number; maxPages?: number; fetchImpl?: typeof fetch } = {}
): Promise<EspnPlayerCatalogEntry[]> {
  const { delayMs = 350, maxPages = 3, fetchImpl = fetch } = options;
  const all: EspnPlayerCatalogEntry[] = [];

  for (let page = 0; page < maxPages; page++) {
    if (page > 0 && delayMs > 0) {
      await new Promise((r) => setTimeout(r, delayMs));
    }
    const offset = page * 500;
    const url = `https://lm-api-reads.fantasy.espn.com/apis/v3/games/ffl/seasons/${season}/segments/0/leaguedefaults/3?scoringPeriodId=1&view=kona_player_info`;
    const filter = JSON.stringify({
      players: {
        limit: 500,
        offset,
        sortPercOwned: { sortAsc: false, sortPriority: 1 },
      },
    });
    const res = await fetchImpl(url, {
      headers: { 'x-fantasy-filter': filter },
      cache: 'no-store',
    });
    if (!res.ok) {
      break;
    }
    const data = (await res.json()) as { players?: EspnPlayerCatalogEntry[] };
    const chunk = data.players ?? [];
    all.push(...chunk);
    if (chunk.length < 500) break;
  }

  return all;
}
