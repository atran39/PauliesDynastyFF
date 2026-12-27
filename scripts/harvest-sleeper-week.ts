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
import {
  harvestWeeklyProjections,
  harvestWeeklyScores,
} from '../src/lib/sleeper-history';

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
  console.log(
    `[harvest:sleeper] starting mode=${mode} weekOverride=${weekOverride ?? 'auto'} delayMs=${delayMs}`
  );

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
  }
}

main().catch((err) => {
  console.error('[harvest:sleeper] FAILED:', err);
  process.exit(1);
});
