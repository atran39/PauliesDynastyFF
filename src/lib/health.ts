import type { IngestionHealthStatus, IngestionRunSummary } from './types';

export const STALE_SNAPSHOT_THRESHOLD_HOURS = 36;

export interface SnapshotTimestampRef {
  snapshot_date: string;
  captured_at: string;
}

/**
 * Standard request headers for upstream FantasyCalc and Sleeper API calls.
 */
export function buildFetchHeaders(url: string): Record<string, string> {
  const headers: Record<string, string> = {
    Accept: 'application/json, text/plain, */*',
    'Accept-Language': 'en-US,en;q=0.9',
    'User-Agent':
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  };

  if (url.includes('api.fantasycalc.com')) {
    headers.Origin = 'https://fantasycalc.com';
    headers.Referer = 'https://fantasycalc.com/';
  }

  return headers;
}

/**
 * Evaluate overall ingestion health from the latest global snapshot and latest run log.
 */
export function evaluateIngestionHealth(
  latestSnapshot: SnapshotTimestampRef | null,
  latestRun: IngestionRunSummary | null,
  nowMs: number = Date.now(),
  staleThresholdHours: number = STALE_SNAPSHOT_THRESHOLD_HOURS
): IngestionHealthStatus {
  const capturedMs = latestSnapshot ? Date.parse(latestSnapshot.captured_at) : Number.NaN;
  const snapshotAgeHours = Number.isFinite(capturedMs)
    ? Math.max(0, Number(((nowMs - capturedMs) / 3_600_000).toFixed(1)))
    : null;

  const runStartedMs = latestRun ? Date.parse(latestRun.started_at) : Number.NaN;
  const runFinishedMs =
    latestRun?.finished_at ? Date.parse(latestRun.finished_at) : Number.NaN;
  const runEffectiveMs = Number.isFinite(runFinishedMs)
    ? Math.max(Number.isFinite(runStartedMs) ? runStartedMs : runFinishedMs, runFinishedMs)
    : runStartedMs;
  const latestRunIsNewerThanSnapshot =
    !Number.isFinite(capturedMs) ||
    (Number.isFinite(runEffectiveMs) && runEffectiveMs >= capturedMs);

  if (latestRun?.status === 'failed' && latestRunIsNewerThanSnapshot) {
    return {
      status: 'failed',
      reason: latestRun.error_message || 'Most recent scheduled data pull failed.',
      latestSnapshotDate: latestSnapshot?.snapshot_date ?? null,
      latestCapturedAt: latestSnapshot?.captured_at ?? null,
      snapshotAgeHours,
      latestRun,
    };
  }

  if (!latestSnapshot || snapshotAgeHours === null) {
    return {
      status: 'stale',
      reason: 'No snapshots found in the database.',
      latestSnapshotDate: null,
      latestCapturedAt: null,
      snapshotAgeHours: null,
      latestRun,
    };
  }

  if (snapshotAgeHours > staleThresholdHours) {
    return {
      status: 'stale',
      reason: `Latest snapshot (${latestSnapshot.snapshot_date}) is ${Math.round(
        snapshotAgeHours
      )}h old (expected < ${staleThresholdHours}h).`,
      latestSnapshotDate: latestSnapshot.snapshot_date,
      latestCapturedAt: latestSnapshot.captured_at,
      snapshotAgeHours,
      latestRun,
    };
  }

  return {
    status: 'healthy',
    reason: null,
    latestSnapshotDate: latestSnapshot.snapshot_date,
    latestCapturedAt: latestSnapshot.captured_at,
    snapshotAgeHours,
    latestRun,
  };
}
