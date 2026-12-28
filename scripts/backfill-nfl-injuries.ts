/**
 * One-time / on-demand backfill for `public.nfl_player_injuries` from official
 * nflverse weekly NFL injury reports + weekly rosters (plus Sleeper live fallback
 * for any active season week not yet published by nflverse).
 *
 * Usage:
 *   # Upsert directly into Supabase (requires SUPABASE_SECRET_KEY):
 *   npm run backfill:injuries
 *
 *   # Or export idempotent SQL files (works with public read-only key locally):
 *   npm run backfill:injuries -- --seasons 2025,2026 --sql-out ./tmp-injuries-sql
 */
import fs from 'node:fs';
import path from 'node:path';
import { loadEnvConfig } from '@next/env';
import {
  fetchSeasonNflInjuryRows,
  syncSeasonNflInjuries,
  type NflPlayerInjuryRow,
} from '../src/lib/nfl-injuries';
import { getSupabasePublicClient } from '../src/lib/supabase';

loadEnvConfig(process.cwd());

function parseArgs(argv: string[]) {
  let seasons: number[] | null = null;
  let sqlOutDir: string | null = null;

  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--seasons' && argv[i + 1]) {
      seasons = argv[++i]
        .split(',')
        .map((s) => Number(s.trim()))
        .filter((n) => Number.isFinite(n) && n >= 2020);
    } else if (argv[i] === '--sql-out' && argv[i + 1]) {
      sqlOutDir = argv[++i];
    }
  }
  return { seasons, sqlOutDir };
}

function sqlLit(val: string | number | null | undefined): string {
  if (val === null || val === undefined) return 'NULL';
  if (typeof val === 'number') return String(val);
  return `'${String(val).replace(/'/g, "''")}'`;
}

function buildUpsertSql(rows: NflPlayerInjuryRow[]): string {
  if (rows.length === 0) return '';
  const values = rows
    .map(
      (r) =>
        `(${sqlLit(r.season)},${sqlLit(r.week)},${sqlLit(r.sleeper_player_id)},${sqlLit(r.gsis_id)},${sqlLit(r.player_name)},${sqlLit(r.position)},${sqlLit(r.nfl_team)},${sqlLit(r.injury_status)},${sqlLit(r.primary_injury)},${sqlLit(r.source)},now())`
    )
    .join(',\n');

  return `insert into public.nfl_player_injuries (season, week, sleeper_player_id, gsis_id, player_name, position, nfl_team, injury_status, primary_injury, source, updated_at)
values
${values}
on conflict (season, week, sleeper_player_id) do update set
  gsis_id = excluded.gsis_id,
  player_name = excluded.player_name,
  position = excluded.position,
  nfl_team = excluded.nfl_team,
  injury_status = excluded.injury_status,
  primary_injury = excluded.primary_injury,
  source = excluded.source,
  updated_at = now();
`;
}

async function main() {
  const { seasons: argSeasons, sqlOutDir } = parseArgs(process.argv.slice(2));
  let seasons = argSeasons;

  if (!seasons || seasons.length === 0) {
    const supabase = getSupabasePublicClient();
    const { data, error } = await supabase
      .from('leagues')
      .select('season')
      .order('season', { ascending: true });
    if (error) throw new Error(error.message);
    seasons = Array.from(new Set((data ?? []).map((l) => Number(l.season)))).sort((a, b) => a - b);
  }

  let liveNflSeason: number | null = null;
  let liveNflWeek: number | null = null;
  try {
    const stateRes = await fetch('https://api.sleeper.app/v1/state/nfl', { cache: 'no-store' });
    if (stateRes.ok) {
      const state = (await stateRes.json()) as { season?: string; week?: number };
      if (state.season) liveNflSeason = Number(state.season);
      if (typeof state.week === 'number') liveNflWeek = state.week;
    }
  } catch {
    // Non-fatal
  }

  console.log(
    `[backfill:injuries] Syncing seasons=${seasons.join(', ')} (Sleeper live state: ${liveNflSeason ?? '?'} Wk ${liveNflWeek ?? '?'}) mode=${sqlOutDir ? 'sql-out' : 'supabase-upsert'}`
  );

  if (sqlOutDir) {
    fs.mkdirSync(sqlOutDir, { recursive: true });
    let fileIdx = 1;
    for (const season of seasons) {
      const includeSleeperLiveWeek =
        liveNflSeason === season && liveNflWeek && liveNflWeek >= 1 && liveNflWeek <= 18
          ? liveNflWeek
          : undefined;
      const fetched = await fetchSeasonNflInjuryRows(season, {
        includeSleeperLiveWeek,
        onProgress: (msg) => console.log(msg),
      });
      const allRows = [...fetched.nflverseRows, ...fetched.sleeperLiveRows];
      const CHUNK = 800;
      for (let i = 0; i < allRows.length; i += CHUNK) {
        const chunk = allRows.slice(i, i + CHUNK);
        const prefix =
          i === 0 && fetched.maxNflverseWeek > 0
            ? `delete from public.nfl_player_injuries where season = ${season} and week <= ${fetched.maxNflverseWeek};\n`
            : '';
        const outPath = path.join(
          sqlOutDir,
          `${String(fileIdx++).padStart(2, '0')}_injuries_${season}_${Math.floor(i / CHUNK) + 1}.sql`
        );
        fs.writeFileSync(outPath, prefix + buildUpsertSql(chunk), 'utf8');
        console.log(`[backfill:injuries] Wrote ${outPath} (${chunk.length} rows)`);
      }
    }
    return;
  }

  for (const season of seasons) {
    const includeSleeperLiveWeek =
      liveNflSeason === season && liveNflWeek && liveNflWeek >= 1 && liveNflWeek <= 18
        ? liveNflWeek
        : undefined;
    const res = await syncSeasonNflInjuries(season, {
      includeSleeperLiveWeek,
      onProgress: (msg) => console.log(msg),
    });
    console.log(`[backfill:injuries] Done ${season}:`, res);
  }
}

main().catch((err) => {
  console.error('[backfill:injuries] FAILED:', err);
  process.exit(1);
});
