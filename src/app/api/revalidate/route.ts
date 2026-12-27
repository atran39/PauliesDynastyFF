import crypto from 'node:crypto';
import { revalidateTag } from 'next/cache';
import { NextResponse } from 'next/server';
import { metric } from '@vercel/functions';
import { ALLOWED_REVALIDATE_TAGS, CACHE_TAGS } from '@/lib/cache';
import {
  getAttributionPageData,
  getChessiesAlphaPageData,
  getDashboardChrome,
  getLeagueHistoryPageData,
  getProductionPageData,
  getTeamDetailPageData,
  getTradesPageData,
  getTrendsPageData,
  getTurnoverPageData,
} from '@/lib/queries';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

function tokensMatch(provided: string, expected: string): boolean {
  const a = crypto.createHash('sha256').update(provided).digest();
  const b = crypto.createHash('sha256').update(expected).digest();
  return crypto.timingSafeEqual(a, b);
}

interface WarmTask {
  name: string;
  run: () => Promise<unknown>;
}

async function prewarmCacheForTags(tags: string[]): Promise<{
  warmed: string[];
  errors: string[];
}> {
  const tagSet = new Set(tags);
  const warmAll = tagSet.has(CACHE_TAGS.ALL);
  const warmDaily = warmAll || tagSet.has(CACHE_TAGS.DAILY);
  const warmWeekly = warmAll || tagSet.has(CACHE_TAGS.WEEKLY);

  const warmed: string[] = [];
  const errors: string[] = [];

  // 1. Warm default chrome first so we dynamically discover all seasons (including future rollovers)
  let seasons: number[] = [];
  let activeSeason: number | null = null;
  try {
    const defaultChrome = await getDashboardChrome(undefined);
    warmed.push('chrome:default');
    seasons = defaultChrome.leagues.map((l) => l.season);
    activeSeason =
      typeof defaultChrome.selectedSeason === 'number' ? defaultChrome.selectedSeason : null;
  } catch (err) {
    errors.push(`chrome:default: ${err instanceof Error ? err.message : String(err)}`);
  }

  const seasonStrings = seasons.map(String);
  const nonActiveSeasonStrings = seasons
    .filter((s) => s !== activeSeason)
    .map(String);

  const tasks: WarmTask[] = [];

  // Warm chrome for 'all' and each explicit season query param
  tasks.push({ name: 'chrome:all', run: () => getDashboardChrome('all') });
  for (const s of seasonStrings) {
    tasks.push({ name: `chrome:${s}`, run: () => getDashboardChrome(s) });
  }

  if (warmDaily || tagSet.has(CACHE_TAGS.TRENDS)) {
    tasks.push({ name: 'trends:default', run: () => getTrendsPageData(undefined) });
    tasks.push({ name: 'trends:all', run: () => getTrendsPageData('all') });
    for (const s of nonActiveSeasonStrings) {
      tasks.push({ name: `trends:${s}`, run: () => getTrendsPageData(s) });
    }
  }

  if (warmDaily || tagSet.has(CACHE_TAGS.ATTRIBUTION)) {
    tasks.push({ name: 'attribution:default', run: () => getAttributionPageData(undefined) });
    tasks.push({ name: 'attribution:all', run: () => getAttributionPageData('all') });
    for (const s of nonActiveSeasonStrings) {
      tasks.push({ name: `attribution:${s}`, run: () => getAttributionPageData(s) });
    }
  }

  if (warmDaily || tagSet.has(CACHE_TAGS.TRADES)) {
    // Underlying getCachedTradesData is season-independent — 1 call warms all seasons
    tasks.push({ name: 'trades:all', run: () => getTradesPageData(undefined) });
  }

  if (warmDaily || tagSet.has(CACHE_TAGS.TURNOVER)) {
    tasks.push({ name: 'turnover:default', run: () => getTurnoverPageData(undefined) });
    tasks.push({ name: 'turnover:all', run: () => getTurnoverPageData('all') });
    for (const s of seasonStrings) {
      tasks.push({ name: `turnover:${s}`, run: () => getTurnoverPageData(s) });
    }
  }

  if (warmDaily || tagSet.has(CACHE_TAGS.PRODUCTION)) {
    tasks.push({ name: 'production:default', run: () => getProductionPageData(undefined) });
    tasks.push({ name: 'production:all', run: () => getProductionPageData('all') });
    for (const s of nonActiveSeasonStrings) {
      tasks.push({ name: `production:${s}`, run: () => getProductionPageData(s) });
    }
  }

  if (warmDaily || tagSet.has(CACHE_TAGS.TEAM)) {
    tasks.push({ name: 'team:default', run: () => getTeamDetailPageData(undefined) });
    for (const s of nonActiveSeasonStrings) {
      tasks.push({ name: `team:${s}`, run: () => getTeamDetailPageData(s) });
    }
  }

  if (warmWeekly || tagSet.has(CACHE_TAGS.CHESSIE)) {
    // Underlying getCachedChessiesAlphaPayload is season-independent — 1 call warms all seasons
    tasks.push({ name: 'chessies-alpha:all', run: () => getChessiesAlphaPageData(undefined) });
  }

  if (warmDaily || warmWeekly || tagSet.has(CACHE_TAGS.HISTORY)) {
    // Underlying getCachedLeagueHistoryPayload is season-independent — 1 call warms all seasons
    tasks.push({ name: 'history:all', run: () => getLeagueHistoryPageData(undefined) });
  }

  const results = await Promise.allSettled(tasks.map((t) => t.run()));
  results.forEach((res, idx) => {
    const name = tasks[idx].name;
    if (res.status === 'fulfilled') {
      warmed.push(name);
    } else {
      const msg = res.reason instanceof Error ? res.reason.message : String(res.reason);
      errors.push(`${name}: ${msg}`);
    }
  });

  return { warmed, errors };
}

/**
 * On-demand cache invalidation and pre-warming endpoint called by GitHub Actions
 * immediately after daily ingestion or weekly matchup harvests.
 *
 * Body options:
 * - `{ tags?: string[], action?: 'revalidate' | 'warm' }`
 *   - `action: 'revalidate'` (default): expires tags immediately via `revalidateTag(tag, { expire: 0 })`
 *   - `action: 'warm'`: pre-populates the Next.js Data Cache for all loaders matching `tags`
 */
export async function POST(request: Request) {
  const startedAt = performance.now();
  const expectedSecret = process.env.REVALIDATE_SECRET;
  if (!expectedSecret) {
    return NextResponse.json(
      { ok: false, error: 'REVALIDATE_SECRET is not configured.' },
      { status: 500 }
    );
  }

  const authHeader = request.headers.get('authorization') ?? '';
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  const token = match?.[1]?.trim() ?? '';

  if (!token || !tokensMatch(token, expectedSecret)) {
    metric('cache.revalidated', 1, { outcome: 'unauthorized' });
    return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
  }

  let requestedTags: string[] = [CACHE_TAGS.ALL];
  let action: 'revalidate' | 'warm' = 'revalidate';
  try {
    const body = (await request.json().catch(() => null)) as {
      tags?: unknown;
      action?: unknown;
    } | null;
    if (body && Array.isArray(body.tags) && body.tags.length > 0) {
      requestedTags = body.tags.map(String);
    }
    if (body?.action === 'warm') {
      action = 'warm';
    }
  } catch {
    // Empty body defaults to invalidating all dashboard tags
  }

  const validTags = [...new Set(requestedTags.filter((t) => ALLOWED_REVALIDATE_TAGS.has(t)))];
  if (validTags.length === 0) {
    return NextResponse.json(
      { ok: false, error: 'No valid cache tags supplied.' },
      { status: 400 }
    );
  }

  if (action === 'warm') {
    const { warmed, errors } = await prewarmCacheForTags(validTags);
    const durationMs = Math.round(performance.now() - startedAt);
    metric('cache.prewarmed', 1, {
      outcome: errors.length === 0 ? 'success' : 'partial',
    });
    metric('cache.prewarm_duration_ms', durationMs);

    return NextResponse.json({
      ok: errors.length === 0,
      action: 'warm',
      tags: validTags,
      warmedCount: warmed.length,
      warmed,
      errors,
      durationMs,
      timestamp: new Date().toISOString(),
    });
  }

  for (const tag of validTags) {
    // Immediate expiration for external webhook triggers so the follow-up warm step
    // always populates fresh data rather than reading a stale-while-revalidate entry.
    revalidateTag(tag, { expire: 0 });
  }

  metric('cache.revalidated', validTags.length, { outcome: 'success' });

  return NextResponse.json({
    ok: true,
    action: 'revalidate',
    revalidated: validTags,
    durationMs: Math.round(performance.now() - startedAt),
    timestamp: new Date().toISOString(),
  });
}
