/**
 * Shared cache tags, TTLs, and key normalization for Next.js Data Cache (`unstable_cache`)
 * and on-demand stale-while-revalidate invalidation (`POST /api/revalidate`).
 */

export const CACHE_TAGS = {
  ALL: 'dashboard',
  DAILY: 'dashboard:daily',
  WEEKLY: 'dashboard:weekly',
  CHROME: 'dashboard:chrome',
  TRENDS: 'dashboard:trends',
  ATTRIBUTION: 'dashboard:attribution',
  TRADES: 'dashboard:trades',
  TURNOVER: 'dashboard:turnover',
  CHESSIE: 'dashboard:chessie',
  PRODUCTION: 'dashboard:production',
  TEAM: 'dashboard:team',
  HISTORY: 'dashboard:history',
} as const;

export type DashboardCacheTag = (typeof CACHE_TAGS)[keyof typeof CACHE_TAGS];

export const ALLOWED_REVALIDATE_TAGS = new Set<string>(Object.values(CACHE_TAGS));

/**
 * 1-hour fallback TTL for shared dashboard chrome (KPI ribbon + ingestion health banner).
 * Keeps failure/staleness alerts responsive even if a workflow fails before revalidating,
 * while still invalidating immediately via `POST /api/revalidate` after daily/weekly jobs.
 */
export const CHROME_CACHE_REVALIDATE_SECONDS = 3600;

/**
 * 24-hour fallback TTL for heavy per-tab analytics datasets.
 * Data only changes during scheduled daily/weekly workflows, which trigger
 * immediate on-demand stale-while-revalidate invalidation via `/api/revalidate`.
 */
export const DASHBOARD_CACHE_REVALIDATE_SECONDS = 86400;

/**
 * Normalize `?season=...` into a bounded cache key so arbitrary query strings
 * cannot create unbounded cache entries or bypass cache hits.
 */
export function normalizeSeasonCacheKey(seasonParam?: string): string {
  if (!seasonParam) return 'default';
  const trimmed = seasonParam.trim().toLowerCase();
  if (trimmed === 'all') return 'all';
  if (/^\d{4}$/.test(trimmed)) return trimmed;
  return 'default';
}
