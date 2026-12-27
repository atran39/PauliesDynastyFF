import { NextResponse } from 'next/server';
import { metric } from '@vercel/functions';
import { evaluateIngestionHealth } from '@/lib/health';
import {
  getSupabaseAdminClientIfConfigured,
  getSupabasePublicClient,
} from '@/lib/supabase';
import type { IngestionRunSummary } from '@/lib/types';

export const dynamic = 'force-dynamic';

/**
 * Sanitize health failure reasons for unauthenticated public responses so internal
 * upstream URLs, SQL diagnostics, or stack snippets are kept in server logs only.
 */
function sanitizePublicHealthReason(
  status: 'healthy' | 'stale' | 'failed',
  latestSnapshotDate: string | null,
  snapshotAgeHours: number | null
): string | null {
  if (status === 'healthy') return null;
  if (status === 'failed') {
    return 'Most recent scheduled data pull failed. Check workflow logs or webhook alerts for details.';
  }
  if (!latestSnapshotDate || snapshotAgeHours === null) {
    return 'No snapshots found in the database.';
  }
  return `Latest snapshot (${latestSnapshotDate}) is ${Math.round(snapshotAgeHours)}h old.`;
}

export async function GET() {
  try {
    const supabase = getSupabasePublicClient();
    const adminSupabase = getSupabaseAdminClientIfConfigured();

    const [countRes, latestSnapRes, latestRunRes] = await Promise.all([
      supabase.from('snapshots').select('id', { count: 'exact', head: true }),
      supabase
        .from('snapshots')
        .select('snapshot_date, captured_at')
        .order('captured_at', { ascending: false })
        .limit(1)
        .maybeSingle(),
      adminSupabase
        ? adminSupabase
            .from('ingestion_runs')
            .select('status, source, started_at, finished_at, snapshots_inserted, error_message')
            .order('started_at', { ascending: false })
            .limit(1)
            .maybeSingle()
        : Promise.resolve({ data: null, error: null }),
    ]);

    if (countRes.error) {
      console.error('[/api/health] snapshot count query failed:', countRes.error.message);
      return NextResponse.json({ ok: false, error: 'Database health check failed.' }, { status: 503 });
    }
    if (latestSnapRes.error) {
      console.error('[/api/health] latest snapshot query failed:', latestSnapRes.error.message);
      return NextResponse.json({ ok: false, error: 'Database health check failed.' }, { status: 503 });
    }

    const latestSnapshot = (latestSnapRes.data ?? null) as {
      snapshot_date: string;
      captured_at: string;
    } | null;
    const latestRun = (latestRunRes.data ?? null) as IngestionRunSummary | null;
    const health = evaluateIngestionHealth(latestSnapshot, latestRun);

    if (health.status !== 'healthy' && health.reason) {
      console.warn(`[/api/health] status=${health.status} reason=${health.reason}`);
    }

    metric('health.check', 1, { status: health.status });

    const ok = health.status === 'healthy';
    return NextResponse.json(
      {
        ok,
        status: health.status,
        reason: sanitizePublicHealthReason(
          health.status,
          health.latestSnapshotDate,
          health.snapshotAgeHours
        ),
        snapshots: countRes.count ?? 0,
        latestSnapshotDate: health.latestSnapshotDate,
        latestCapturedAt: health.latestCapturedAt,
        snapshotAgeHours: health.snapshotAgeHours,
        latestRun: health.latestRun
          ? {
              status: health.latestRun.status,
              source: health.latestRun.source,
              started_at: health.latestRun.started_at,
              finished_at: health.latestRun.finished_at,
              snapshots_inserted: health.latestRun.snapshots_inserted,
            }
          : null,
        timestamp: new Date().toISOString(),
      },
      { status: ok ? 200 : 503 }
    );
  } catch (err) {
    console.error('[/api/health] unexpected error:', err);
    metric('health.check', 1, { status: 'error' });
    return NextResponse.json(
      { ok: false, error: 'Internal health check error.' },
      { status: 500 }
    );
  }
}
