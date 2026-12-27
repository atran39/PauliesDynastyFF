/**
 * Rate-limited historical Sleeper archiver CLI.
 *
 * Usage:
 *   # Upsert directly into Supabase (requires SUPABASE_SECRET_KEY + NEXT_PUBLIC_SUPABASE_URL):
 *   npm run backfill:sleeper
 *
 *   # Or export chunked idempotent SQL files (no secret key required locally):
 *   npm run backfill:sleeper -- --sql-out ./tmp-sleeper-sql --delay-ms 350
 */
import fs from 'node:fs';
import path from 'node:path';
import {
  fetchFullSleeperLeagueHistory,
  upsertSleeperHistoryArchive,
  type SleeperHistoryArchive,
} from '../src/lib/sleeper-history';
import { getSupabaseAdminClient } from '../src/lib/supabase';

const DEFAULT_START_LEAGUE_ID = '1312337490140475392';
const DEFAULT_LEAGUE_MAP: Array<[string, number]> = [
  ['1197273263458230272', 1],
  ['1312337490140475392', 2],
];

function parseArgs(argv: string[]) {
  let leagueId = DEFAULT_START_LEAGUE_ID;
  let delayMs = 350;
  let sqlOutDir: string | null = null;

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--league-id' && argv[i + 1]) {
      leagueId = argv[++i];
    } else if (arg === '--delay-ms' && argv[i + 1]) {
      delayMs = Number(argv[++i]) || 350;
    } else if (arg === '--sql-out' && argv[i + 1]) {
      sqlOutDir = argv[++i];
    }
  }
  return { leagueId, delayMs, sqlOutDir };
}

function sqlLiteral(val: unknown, colType?: 'jsonb' | 'int[]'): string {
  if (val === null || val === undefined) return 'NULL';
  if (colType === 'jsonb') {
    const json = JSON.stringify(val).replace(/'/g, "''");
    return `'${json}'::jsonb`;
  }
  if (colType === 'int[]') {
    const arr = Array.isArray(val) ? val.map((n) => Number(n)) : [];
    return `ARRAY[${arr.join(',')}]::integer[]`;
  }
  if (typeof val === 'boolean') return val ? 'true' : 'false';
  if (typeof val === 'number') return Number.isFinite(val) ? String(val) : 'NULL';
  return `'${String(val).replace(/'/g, "''")}'`;
}

function buildUpsertSqlChunks<T extends Record<string, unknown>>(params: {
  table: string;
  columns: Array<{ name: string; type?: 'jsonb' | 'int[]' }>;
  conflictCols: string[];
  rows: T[];
  chunkSize?: number;
}): string[] {
  const { table, columns, conflictCols, rows, chunkSize = 250 } = params;
  if (rows.length === 0) return [];

  const colNames = columns.map((c) => c.name);
  const updateCols = colNames.filter((c) => !conflictCols.includes(c));
  const chunks: string[] = [];

  for (let i = 0; i < rows.length; i += chunkSize) {
    const slice = rows.slice(i, i + chunkSize);
    const valuesSql = slice
      .map(
        (row) =>
          `(${columns.map((c) => sqlLiteral(row[c.name], c.type)).join(', ')})`
      )
      .join(',\n');

    const sql =
      `INSERT INTO public.${table} (${colNames.join(', ')}) VALUES\n${valuesSql}\n` +
      `ON CONFLICT (${conflictCols.join(', ')}) DO UPDATE SET\n` +
      updateCols.map((c) => `  ${c} = EXCLUDED.${c}`).join(',\n') +
      ';\n';
    chunks.push(sql);
  }

  return chunks;
}

function writeSqlArchive(archive: SleeperHistoryArchive, outDir: string): string[] {
  fs.mkdirSync(outDir, { recursive: true });
  const files: string[] = [];
  let seq = 1;

  const emit = (label: string, sqlChunks: string[]) => {
    for (let i = 0; i < sqlChunks.length; i++) {
      const filename = `${String(seq++).padStart(3, '0')}_${label}_${String(i + 1).padStart(2, '0')}.sql`;
      const fullPath = path.join(outDir, filename);
      fs.writeFileSync(fullPath, sqlChunks[i], 'utf8');
      files.push(fullPath);
    }
  };

  emit(
    'league_seasons',
    buildUpsertSqlChunks({
      table: 'sleeper_league_seasons',
      conflictCols: ['league_id'],
      columns: [
        { name: 'league_id' },
        { name: 'sleeper_league_id' },
        { name: 'previous_league_id' },
        { name: 'season' },
        { name: 'name' },
        { name: 'status' },
        { name: 'total_rosters' },
        { name: 'playoff_week_start' },
        { name: 'last_scored_week' },
        { name: 'current_leg' },
        { name: 'draft_id' },
        { name: 'avatar' },
        { name: 'roster_positions', type: 'jsonb' },
        { name: 'scoring_settings', type: 'jsonb' },
        { name: 'settings', type: 'jsonb' },
        { name: 'metadata', type: 'jsonb' },
      ],
      rows: archive.leagueSeasons as unknown as Record<string, unknown>[],
      chunkSize: 50,
    })
  );

  emit(
    'managers',
    buildUpsertSqlChunks({
      table: 'sleeper_league_managers',
      conflictCols: ['league_id', 'roster_id'],
      columns: [
        { name: 'league_id' },
        { name: 'season' },
        { name: 'roster_id' },
        { name: 'owner_id' },
        { name: 'co_owners', type: 'jsonb' },
        { name: 'username' },
        { name: 'display_name' },
        { name: 'team_name' },
        { name: 'avatar' },
        { name: 'is_commissioner' },
        { name: 'wins' },
        { name: 'losses' },
        { name: 'ties' },
        { name: 'fpts' },
        { name: 'fpts_against' },
        { name: 'ppts' },
        { name: 'total_moves' },
        { name: 'waiver_budget_used' },
        { name: 'waiver_position' },
        { name: 'final_rank' },
        { name: 'record_string' },
        { name: 'roster_settings', type: 'jsonb' },
        { name: 'roster_players', type: 'jsonb' },
        { name: 'roster_taxi', type: 'jsonb' },
        { name: 'roster_reserve', type: 'jsonb' },
      ],
      rows: archive.managers as unknown as Record<string, unknown>[],
      chunkSize: 50,
    })
  );

  emit(
    'brackets',
    buildUpsertSqlChunks({
      table: 'sleeper_playoff_brackets',
      conflictCols: ['league_id', 'bracket_type', 'match_id'],
      columns: [
        { name: 'league_id' },
        { name: 'season' },
        { name: 'bracket_type' },
        { name: 'round' },
        { name: 'match_id' },
        { name: 'team1_roster_id' },
        { name: 'team2_roster_id' },
        { name: 'winner_roster_id' },
        { name: 'loser_roster_id' },
        { name: 'placement' },
        { name: 'team1_from', type: 'jsonb' },
        { name: 'team2_from', type: 'jsonb' },
        { name: 'raw', type: 'jsonb' },
      ],
      rows: archive.playoffBrackets as unknown as Record<string, unknown>[],
      chunkSize: 100,
    })
  );

  emit(
    'drafts',
    buildUpsertSqlChunks({
      table: 'sleeper_drafts',
      conflictCols: ['draft_id'],
      columns: [
        { name: 'draft_id' },
        { name: 'league_id' },
        { name: 'season' },
        { name: 'draft_type' },
        { name: 'status' },
        { name: 'rounds' },
        { name: 'start_time' },
        { name: 'draft_order', type: 'jsonb' },
        { name: 'slot_to_roster_id', type: 'jsonb' },
        { name: 'settings', type: 'jsonb' },
        { name: 'metadata', type: 'jsonb' },
        { name: 'traded_picks', type: 'jsonb' },
      ],
      rows: archive.drafts as unknown as Record<string, unknown>[],
      chunkSize: 50,
    })
  );

  emit(
    'draft_picks',
    buildUpsertSqlChunks({
      table: 'sleeper_draft_picks',
      conflictCols: ['draft_id', 'pick_no'],
      columns: [
        { name: 'draft_id' },
        { name: 'league_id' },
        { name: 'season' },
        { name: 'pick_no' },
        { name: 'round' },
        { name: 'draft_slot' },
        { name: 'roster_id' },
        { name: 'picked_by' },
        { name: 'owner' },
        { name: 'sleeper_player_id' },
        { name: 'player_name' },
        { name: 'position' },
        { name: 'nfl_team' },
        { name: 'is_keeper' },
        { name: 'metadata', type: 'jsonb' },
      ],
      rows: archive.draftPicks as unknown as Record<string, unknown>[],
      chunkSize: 200,
    })
  );

  emit(
    'traded_picks',
    buildUpsertSqlChunks({
      table: 'sleeper_traded_picks',
      conflictCols: ['league_id', 'pick_season', 'round', 'original_roster_id'],
      columns: [
        { name: 'league_id' },
        { name: 'pick_season' },
        { name: 'round' },
        { name: 'original_roster_id' },
        { name: 'owner_roster_id' },
        { name: 'previous_owner_roster_id' },
        { name: 'original_owner' },
        { name: 'current_owner' },
      ],
      rows: archive.tradedPicks as unknown as Record<string, unknown>[],
      chunkSize: 200,
    })
  );

  emit(
    'transactions',
    buildUpsertSqlChunks({
      table: 'sleeper_transactions',
      conflictCols: ['transaction_id'],
      columns: [
        { name: 'transaction_id' },
        { name: 'league_id' },
        { name: 'season' },
        { name: 'week' },
        { name: 'type' },
        { name: 'status' },
        { name: 'creator' },
        { name: 'created_at' },
        { name: 'status_updated_at' },
        { name: 'roster_ids', type: 'int[]' },
        { name: 'consenter_ids', type: 'int[]' },
        { name: 'adds', type: 'jsonb' },
        { name: 'drops', type: 'jsonb' },
        { name: 'draft_picks', type: 'jsonb' },
        { name: 'waiver_budget', type: 'jsonb' },
        { name: 'settings', type: 'jsonb' },
        { name: 'metadata', type: 'jsonb' },
      ],
      rows: archive.transactions as unknown as Record<string, unknown>[],
      chunkSize: 300,
    })
  );

  emit(
    'matchups',
    buildUpsertSqlChunks({
      table: 'sleeper_matchups',
      conflictCols: ['league_id', 'week', 'roster_id'],
      columns: [
        { name: 'league_id' },
        { name: 'season' },
        { name: 'week' },
        { name: 'is_playoff' },
        { name: 'matchup_id' },
        { name: 'roster_id' },
        { name: 'owner' },
        { name: 'team_name' },
        { name: 'opponent_roster_id' },
        { name: 'opponent_owner' },
        { name: 'opponent_team_name' },
        { name: 'points' },
        { name: 'custom_points' },
        { name: 'opponent_points' },
        { name: 'projected_points' },
        { name: 'opponent_projected_points' },
        { name: 'bench_points' },
        { name: 'bench_projected_points' },
        { name: 'points_over_projected' },
        { name: 'result' },
        { name: 'margin' },
        { name: 'starters', type: 'jsonb' },
        { name: 'starters_points', type: 'jsonb' },
        { name: 'players', type: 'jsonb' },
        { name: 'players_points', type: 'jsonb' },
      ],
      rows: archive.matchups as unknown as Record<string, unknown>[],
      chunkSize: 150,
    })
  );

  emit(
    'matchup_players',
    buildUpsertSqlChunks({
      table: 'sleeper_matchup_players',
      conflictCols: ['league_id', 'week', 'roster_id', 'sleeper_player_id'],
      columns: [
        { name: 'league_id' },
        { name: 'season' },
        { name: 'week' },
        { name: 'roster_id' },
        { name: 'owner' },
        { name: 'sleeper_player_id' },
        { name: 'player_name' },
        { name: 'position' },
        { name: 'nfl_team' },
        { name: 'is_starter' },
        { name: 'starter_slot' },
        { name: 'starter_index' },
        { name: 'actual_points' },
        { name: 'projected_points' },
        { name: 'points_diff' },
        { name: 'actual_stats', type: 'jsonb' },
        { name: 'projected_stats', type: 'jsonb' },
      ],
      rows: archive.matchupPlayers as unknown as Record<string, unknown>[],
      chunkSize: 600,
    })
  );

  return files;
}

async function main() {
  const { leagueId, delayMs, sqlOutDir } = parseArgs(process.argv.slice(2));
  const dbLeagueMap = new Map<string, number>(DEFAULT_LEAGUE_MAP);

  if (!sqlOutDir) {
    const supabase = getSupabaseAdminClient();
    const { data, error } = await supabase.from('leagues').select('id, sleeper_league_id');
    if (error) throw new Error(`Failed loading leagues table: ${error.message}`);
    dbLeagueMap.clear();
    for (const row of data ?? []) {
      dbLeagueMap.set(String(row.sleeper_league_id), Number(row.id));
    }
  }

  console.log(
    `[backfill:sleeper] Starting from league=${leagueId}, delayMs=${delayMs}, mode=${sqlOutDir ? `sql-out(${sqlOutDir})` : 'supabase-upsert'}`
  );

  const archive = await fetchFullSleeperLeagueHistory({
    startSleeperLeagueId: leagueId,
    dbLeagueIdBySleeperId: dbLeagueMap,
    clientOptions: { minIntervalMs: delayMs },
    onProgress: (msg) => console.log(msg),
  });

  console.log('[backfill:sleeper] Fetch complete:', {
    requests: archive.requestCount,
    retries: archive.retryCount,
    leagueSeasons: archive.leagueSeasons.length,
    managers: archive.managers.length,
    matchups: archive.matchups.length,
    matchupPlayers: archive.matchupPlayers.length,
    playoffBrackets: archive.playoffBrackets.length,
    drafts: archive.drafts.length,
    draftPicks: archive.draftPicks.length,
    transactions: archive.transactions.length,
    tradedPicks: archive.tradedPicks.length,
  });

  if (sqlOutDir) {
    const files = writeSqlArchive(archive, sqlOutDir);
    console.log(`[backfill:sleeper] Wrote ${files.length} SQL chunk file(s) to ${sqlOutDir}`);
  } else {
    await upsertSleeperHistoryArchive(archive, (msg) => console.log(msg));
    console.log('[backfill:sleeper] Supabase upsert complete.');
  }
}

main().catch((err) => {
  console.error('[backfill:sleeper] FAILED:', err);
  process.exit(1);
});
