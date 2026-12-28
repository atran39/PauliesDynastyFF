/**
 * Automated weekly Sleeper matchup projection & score harvester.
 *
 * Modes:
 *   --mode projections : Pre-game capture before NFL slates kick off (locks fresh projections
 *                        only for players who haven't played yet, preserving already-locked
 *                        pre-game projections for Thursday/Saturday players).
 *   --mode scores      : Post-matchup capture after games complete (saves final scores, stats,
 *                        playoff brackets, managers, and transactions while preserving locked
 *                        pre-game projections).
 *
 * Optional flags:
 *   --week <number>    : Override week number instead of auto-detecting from /v1/state/nfl
 *   --delay-ms <ms>    : Polite rate-limit spacing (default: 350ms)
 */
import crypto from 'node:crypto';
import { sendIngestionFailureAlert } from '../src/lib/ingest';
import { syncSeasonNflInjuries } from '../src/lib/nfl-injuries';
import {
  harvestWeeklyProjections,
  harvestWeeklyScores,
} from '../src/lib/sleeper-history';
import { getSupabaseAdminClient } from '../src/lib/supabase';

function parseArgs(argv: string[]) {
  let mode: 'projections' | 'scores' = 'projections';
  let weekOverride: number | undefined;
  let delayMs = 350;

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--mode' && argv[i + 1]) {
      const v = argv[++i];
      if (v === 'projections' || v === 'scores') mode = v;
      else throw new Error(`Invalid --mode "${v}". Expected "projections" or "scores".`);
    } else if (arg === '--week' && argv[i + 1]) {
      const w = Number(argv[++i]);
      if (Number.isFinite(w) && w >= 1 && w <= 18) weekOverride = w;
    } else if (arg === '--delay-ms' && argv[i + 1]) {
      delayMs = Number(argv[++i]) || 350;
    }
  }

  return { mode, weekOverride, delayMs };
}

async function main() {
  const { mode, weekOverride, delayMs } = parseArgs(process.argv.slice(2));
  const ghaRunId = process.env.GITHUB_RUN_ID;
  const ghaAttempt = process.env.GITHUB_RUN_ATTEMPT ?? '1';
  const executionId = ghaRunId
    ? `weekly-${mode}-${ghaRunId}-${ghaAttempt}`
    : `weekly-${mode}-manual-${crypto.randomUUID()}`;
  const source: 'schedule' | 'manual' =
    process.env.GITHUB_EVENT_NAME === 'schedule' ? 'schedule' : 'manual';

  console.log(
    `[harvest:sleeper] starting execution=${executionId} mode=${mode} weekOverride=${weekOverride ?? 'auto'} delayMs=${delayMs}`
  );

  try {
    if (mode === 'projections') {
      const res = await harvestWeeklyProjections({
        weekOverride,
        delayMs,
        onProgress: (m) => console.log(m),
      });
      console.log('[harvest:sleeper] projections result:', res);
    } else {
      const res = await harvestWeeklyScores({
        weekOverride,
        delayMs,
        onProgress: (m) => console.log(m),
      });
      console.log('[harvest:sleeper] scores result:', res);

      // Keep official weekly NFL injury reports + IR statuses synced alongside weekly score harvests
      try {
        const latestWeek =
          res.weeksProcessed.length > 0 ? Math.max(...res.weeksProcessed) : undefined;
        const injRes = await syncSeasonNflInjuries(res.season, {
          includeSleeperLiveWeek: latestWeek,
          onProgress: (m) => console.log(m),
        });
        console.log('[harvest:sleeper] nfl injuries sync result:', injRes);
      } catch (injErr) {
        console.warn(
          '[harvest:sleeper] Non-fatal NFL injuries sync warning:',
          injErr instanceof Error ? injErr.message : String(injErr)
        );
      }
    }
  } catch (err) {
    const rawMsg = err instanceof Error ? err.message : String(err);
    const message = `Weekly Sleeper ${mode} harvest failed: ${rawMsg}`;
    console.error(`::error::${message}`);

    // Log failure into ingestion_runs so /api/health and the dashboard banner surface it
    try {
      const supabase = getSupabaseAdminClient();
      const nowIso = new Date().toISOString();
      await supabase.from('ingestion_runs').upsert(
        {
          execution_id: executionId,
          source,
          status: 'failed',
          leagues_processed: 0,
          snapshots_inserted: 0,
          error_message: message,
          started_at: nowIso,
          finished_at: nowIso,
        },
        { onConflict: 'execution_id' }
      );
    } catch (dbErr) {
      console.error('[harvest:sleeper] Failed logging failure to ingestion_runs:', dbErr);
    }

    await sendIngestionFailureAlert(message, executionId, source);
    throw err;
  }
}

main().catch((err) => {
  console.error('[harvest:sleeper] FAILED:', err);
  process.exit(1);
});
