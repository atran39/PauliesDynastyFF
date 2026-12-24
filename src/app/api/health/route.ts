import { NextResponse } from 'next/server';
import { metric } from '@vercel/functions';
import { evaluateIngestionHealth } from '@/lib/health';
import {
  getSupabaseAdminClientIfConfigured,
  getSupabasePublicClient,
} from '@/lib/supabase';
import type { IngestionRunSummary } from '@/lib/types';

export const dynamic = 'force-dynamic';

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
      return NextResponse.json({ ok: false, error: countRes.error.message }, { status: 503 });
    }
    if (latestSnapRes.error) {
      return NextResponse.json(
        { ok: false, error: latestSnapRes.error.message },
        { status: 503 }
      );
    }

    const latestSnapshot = (latestSnapRes.data ?? null) as {
      snapshot_date: string;
      captured_at: string;
    } | null;
    const latestRun = (latestRunRes.data ?? null) as IngestionRunSummary | null;
    const health = evaluateIngestionHealth(latestSnapshot, latestRun);

    metric('health.check', 1, { status: health.status });

    const ok = health.status === 'healthy';
    return NextResponse.json(
      {
        ok,
        status: health.status,
        reason: health.reason,
        snapshots: countRes.count ?? 0,
        latestSnapshotDate: health.latestSnapshotDate,
        latestCapturedAt: health.latestCapturedAt,
        snapshotAgeHours: health.snapshotAgeHours,
        latestRun: health.latestRun,
        timestamp: new Date().toISOString(),
      },
      { status: ok ? 200 : 503 }
    );
  } catch (err) {
    metric('health.check', 1, { status: 'error' });
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : 'Unknown error' },
      { status: 500 }
    );
  }
}
