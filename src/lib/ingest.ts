import { metric } from '@vercel/functions';
import {
  computeAttributionStep,
  parseFantasyCalcPayload,
  type SnapshotTeamAssets,
} from './analytics';
import { buildFetchHeaders } from './health';
import { getSupabaseAdminClient } from './supabase';
import type {
  FantasyCalcApiResponse,
  League,
  SleeperTradeRecord,
  TradedAsset,
} from './types';

export interface IngestResult {
  leaguesProcessed: number;
  snapshotsInserted: number;
  sleeperTeamsUpdated: number;
  skippedDuplicateRun?: boolean;
}

async function fetchJson<T>(url: string): Promise<T> {
  const res = await fetch(url, {
    headers: buildFetchHeaders(url),
    cache: 'no-store',
  });
  if (!res.ok) {
    const bodySnippet = (await res.text().catch(() => '')).replace(/\s+/g, ' ').slice(0, 200);
    const server = res.headers.get('server') ?? '';
    throw new Error(
      `HTTP ${res.status} fetching ${url}${server ? ` [server=${server}]` : ''}${bodySnippet ? `: ${bodySnippet}` : ''}`
    );
  }
  return (await res.json()) as T;
}

/**
 * Optional webhook alert (Slack/Discord/generic JSON) when scheduled ingestion fails.
 * Configure ALERT_WEBHOOK_URL in Vercel env vars to receive push alerts.
 */
export async function sendIngestionFailureAlert(
  errorMessage: string,
  executionId: string,
  source: 'schedule' | 'manual',
  webhookUrl: string | undefined = process.env.ALERT_WEBHOOK_URL
): Promise<boolean> {
  if (!webhookUrl) return false;
  const text = `⚠️ Paulie's Dynasty FF ${source} pull failed (${executionId}): ${errorMessage}`;
  try {
    const res = await fetch(webhookUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        text,
        content: text,
        source,
        executionId,
        error: errorMessage,
        timestamp: new Date().toISOString(),
      }),
    });
    metric('ingestion.alert_sent', 1, { outcome: res.ok ? 'success' : 'error', source });
    return res.ok;
  } catch (alertErr) {
    console.error('Failed to deliver ingestion failure alert webhook:', alertErr);
    metric('ingestion.alert_sent', 1, { outcome: 'error', source });
    return false;
  }
}

/**
 * Ingest a parsed FantasyCalc snapshot into Supabase and incrementally update
 * daily_value_attribution against the previous daily snapshot.
 */
export async function ingestFantasyCalcPayload(
  payload: FantasyCalcApiResponse,
  capturedAtIso: string,
  sourceFilename: string | null = null
): Promise<{ leagueId: number; snapshotId: number }> {
  const supabase = getSupabaseAdminClient();
  const parsed = parseFantasyCalcPayload(payload, capturedAtIso, sourceFilename);

  // 1. Upsert league
  const { data: leagueRow, error: leagueErr } = await supabase
    .from('leagues')
    .upsert(
      {
        sleeper_league_id: parsed.league.sleeper_league_id,
        season: parsed.league.season,
        name: parsed.league.name,
        settings: parsed.league.settings,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'sleeper_league_id' }
    )
    .select('id')
    .single();

  if (leagueErr || !leagueRow) {
    throw new Error(`Failed to upsert league: ${leagueErr?.message}`);
  }
  const leagueId = Number(leagueRow.id);

  // 2. Upsert players catalog
  if (parsed.players.length > 0) {
    const { error: playersErr } = await supabase.from('players').upsert(
      parsed.players.map((p) => ({
        ...p,
        updated_at: new Date().toISOString(),
      })),
      { onConflict: 'id' }
    );
    if (playersErr) throw new Error(`Failed to upsert players: ${playersErr.message}`);
  }

  // 3. Upsert snapshot
  const { data: snapRow, error: snapErr } = await supabase
    .from('snapshots')
    .upsert(
      {
        league_id: leagueId,
        ...parsed.snapshot,
      },
      { onConflict: 'league_id,captured_at' }
    )
    .select('id')
    .single();

  if (snapErr || !snapRow) {
    throw new Error(`Failed to upsert snapshot: ${snapErr?.message}`);
  }
  const snapshotId = Number(snapRow.id);

  // 4. Upsert team snapshots
  if (parsed.teamSnapshots.length > 0) {
    const { error: teamsErr } = await supabase.from('team_snapshots').upsert(
      parsed.teamSnapshots.map((t) => ({
        snapshot_id: snapshotId,
        league_id: leagueId,
        ...t,
      })),
      { onConflict: 'snapshot_id,owner' }
    );
    if (teamsErr) throw new Error(`Failed to upsert team_snapshots: ${teamsErr.message}`);
  }

  // 5. Upsert roster assets
  if (parsed.rosterAssets.length > 0) {
    const { error: assetsErr } = await supabase.from('roster_assets').upsert(
      parsed.rosterAssets.map((a) => ({
        snapshot_id: snapshotId,
        ...a,
      })),
      { onConflict: 'snapshot_id,owner,player_id,occurrence' }
    );
    if (assetsErr) throw new Error(`Failed to upsert roster_assets: ${assetsErr.message}`);
  }

  // 6. Compute incremental daily value attribution against the latest prior-day snapshot
  const { data: prevSnap } = await supabase
    .from('snapshots')
    .select('id, snapshot_date')
    .lt('snapshot_date', parsed.snapshot.snapshot_date)
    .order('snapshot_date', { ascending: false })
    .order('captured_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  if (prevSnap) {
    const [prevTeamsRes, prevAssetsRes] = await Promise.all([
      supabase
        .from('team_snapshots')
        .select('owner, dynasty_overall_value')
        .eq('snapshot_id', prevSnap.id),
      supabase
        .from('roster_assets')
        .select('owner, player_id, occurrence, dynasty_value')
        .eq('snapshot_id', prevSnap.id),
    ]);

    if (prevTeamsRes.data && prevAssetsRes.data && prevAssetsRes.data.length > 0) {
      const prevMap = new Map<string, SnapshotTeamAssets>();
      for (const t of prevTeamsRes.data) {
        prevMap.set(t.owner, {
          owner: t.owner,
          reportedValue: Number(t.dynasty_overall_value),
          assets: new Map(),
        });
      }
      for (const a of prevAssetsRes.data) {
        prevMap.get(a.owner)?.assets.set(`${a.player_id}#${a.occurrence}`, Number(a.dynasty_value));
      }

      const currMap = new Map<string, SnapshotTeamAssets>();
      for (const t of parsed.teamSnapshots) {
        currMap.set(t.owner, {
          owner: t.owner,
          reportedValue: t.dynasty_overall_value,
          assets: new Map(),
        });
      }
      for (const a of parsed.rosterAssets) {
        currMap.get(a.owner)?.assets.set(`${a.player_id}#${a.occurrence}`, a.dynasty_value);
      }

      const attrRows = computeAttributionStep(prevMap, currMap);
      await supabase.from('daily_value_attribution').upsert(
        attrRows.map((r) => ({
          league_id: leagueId,
          snapshot_id: snapshotId,
          snapshot_date: parsed.snapshot.snapshot_date,
          ...r,
        })),
        { onConflict: 'snapshot_id,owner' }
      );
    }
  }

  return { leagueId, snapshotId };
}

/**
 * Sync regular-season starter Yards & Touchdowns from Sleeper API for a league.
 */
export async function syncSleeperProductionForLeague(league: League): Promise<number> {
  const supabase = getSupabaseAdminClient();

  interface SleeperLeagueInfo {
    season?: string;
    settings?: { last_scored_leg?: number };
  }
  interface SleeperUser {
    user_id: string;
    display_name?: string;
    username?: string;
    metadata?: { team_name?: string };
  }
  interface SleeperRoster {
    roster_id: number;
    owner_id?: string;
  }
  interface SleeperMatchup {
    roster_id: number;
    starters?: string[];
    starters_points?: number[];
    players_points?: Record<string, number>;
  }

  const leagueInfo = await fetchJson<SleeperLeagueInfo>(
    `https://api.sleeper.app/v1/league/${league.sleeper_league_id}`
  );
  const season = Number(leagueInfo.season || league.season);
  const lastScoredWeek = Number(leagueInfo.settings?.last_scored_leg || 0);
  if (lastScoredWeek < 1) return 0;

  const [users, rosters] = await Promise.all([
    fetchJson<SleeperUser[]>(`https://api.sleeper.app/v1/league/${league.sleeper_league_id}/users`),
    fetchJson<SleeperRoster[]>(`https://api.sleeper.app/v1/league/${league.sleeper_league_id}/rosters`),
  ]);

  const usersById = new Map(users.map((u) => [u.user_id, u]));
  const totals = new Map<
    number,
    {
      roster_id: number;
      owner_id: string | null;
      owner: string | null;
      team_name: string;
      pass_yards: number;
      rush_yards: number;
      rec_yards: number;
      pass_tds: number;
      rush_tds: number;
      rec_tds: number;
    }
  >();

  for (const roster of rosters) {
    const user = roster.owner_id ? usersById.get(roster.owner_id) : undefined;
    const teamName =
      user?.metadata?.team_name ||
      user?.display_name ||
      user?.username ||
      `Roster ${roster.roster_id}`;
    totals.set(roster.roster_id, {
      roster_id: roster.roster_id,
      owner_id: roster.owner_id ?? null,
      owner: user?.display_name || user?.username || null,
      team_name: teamName,
      pass_yards: 0,
      rush_yards: 0,
      rec_yards: 0,
      pass_tds: 0,
      rush_tds: 0,
      rec_tds: 0,
    });
  }

  const weeks = Array.from({ length: lastScoredWeek }, (_, idx) => idx + 1);
  const weeklyPayloads = await Promise.all(
    weeks.map(async (week) => {
      const [stats, matchups] = await Promise.all([
        fetchJson<Record<string, Record<string, number>>>(
          `https://api.sleeper.app/v1/stats/nfl/regular/${season}/${week}`
        ),
        fetchJson<SleeperMatchup[]>(
          `https://api.sleeper.app/v1/league/${league.sleeper_league_id}/matchups/${week}`
        ),
      ]);
      return { stats, matchups };
    })
  );

  // Also aggregate per-player starter & bench fantasy points for in-season breakdowns
  const { data: knownPlayers } = await supabase
    .from('players')
    .select('sleeper_id, name, position, nfl_team')
    .not('sleeper_id', 'is', null);

  const playerMetaBySid = new Map<
    string,
    { name: string; position: string; nfl_team: string | null }
  >();
  for (const kp of knownPlayers || []) {
    if (kp.sleeper_id) {
      playerMetaBySid.set(String(kp.sleeper_id), {
        name: kp.name,
        position: kp.position,
        nfl_team: kp.nfl_team ?? null,
      });
    }
  }

  const playerAgg = new Map<
    string,
    {
      roster_id: number;
      owner: string | null;
      team_name: string;
      sleeper_player_id: string;
      player_name: string;
      position: string;
      nfl_team: string | null;
      starts: number;
      starter_points: number;
      bench_points: number;
      max_week_points: number;
    }
  >();

  for (const { stats, matchups } of weeklyPayloads) {
    for (const matchup of matchups || []) {
      const entry = totals.get(matchup.roster_id);
      if (!entry) continue;
      const starters = (matchup.starters || []).map(String);
      const startersSet = new Set(starters.filter((id) => id && id !== '0'));
      const starterPtsArr = matchup.starters_points || [];
      const playersPts = matchup.players_points || {};

      starters.forEach((playerId, idx) => {
        if (!playerId || playerId === '0') return;
        const ps = stats?.[playerId];
        if (ps) {
          entry.pass_yards += Number(ps.pass_yd || 0);
          entry.rush_yards += Number(ps.rush_yd || 0);
          entry.rec_yards += Number(ps.rec_yd || 0);
          entry.pass_tds += Number(ps.pass_td || 0);
          entry.rush_tds += Number(ps.rush_td || 0);
          entry.rec_tds += Number(ps.rec_td || 0);
        }

        const pts = Number(starterPtsArr[idx] ?? playersPts[playerId] ?? 0);
        const key = `${matchup.roster_id}:${playerId}`;
        let pEntry = playerAgg.get(key);
        if (!pEntry) {
          const meta = playerMetaBySid.get(playerId);
          pEntry = {
            roster_id: matchup.roster_id,
            owner: entry.owner,
            team_name: entry.team_name,
            sleeper_player_id: playerId,
            player_name: meta?.name ?? `Player ${playerId}`,
            position: meta?.position ?? 'UNK',
            nfl_team: meta?.nfl_team ?? null,
            starts: 0,
            starter_points: 0,
            bench_points: 0,
            max_week_points: 0,
          };
          playerAgg.set(key, pEntry);
        }
        pEntry.starts += 1;
        pEntry.starter_points += pts;
        if (pts > pEntry.max_week_points) pEntry.max_week_points = pts;
      });

      for (const [playerId, rawPts] of Object.entries(playersPts)) {
        if (!playerId || playerId === '0' || startersSet.has(playerId)) continue;
        const pts = Number(rawPts || 0);
        if (pts === 0) continue;
        const key = `${matchup.roster_id}:${playerId}`;
        let pEntry = playerAgg.get(key);
        if (!pEntry) {
          const meta = playerMetaBySid.get(playerId);
          pEntry = {
            roster_id: matchup.roster_id,
            owner: entry.owner,
            team_name: entry.team_name,
            sleeper_player_id: playerId,
            player_name: meta?.name ?? `Player ${playerId}`,
            position: meta?.position ?? 'UNK',
            nfl_team: meta?.nfl_team ?? null,
            starts: 0,
            starter_points: 0,
            bench_points: 0,
            max_week_points: 0,
          };
          playerAgg.set(key, pEntry);
        }
        pEntry.bench_points += pts;
      }
    }
  }

  const playerProdRows = [...playerAgg.values()]
    .filter((r) => r.starts > 0 || Math.abs(r.bench_points) >= 1)
    .map((r) => ({
      league_id: league.id,
      season,
      last_scored_week: lastScoredWeek,
      roster_id: r.roster_id,
      owner: r.owner,
      team_name: r.team_name,
      sleeper_player_id: r.sleeper_player_id,
      player_name: r.player_name,
      position: r.position,
      nfl_team: r.nfl_team,
      starts: r.starts,
      starter_points: Number(r.starter_points.toFixed(2)),
      bench_points: Number(r.bench_points.toFixed(2)),
      total_roster_points: Number((r.starter_points + r.bench_points).toFixed(2)),
      max_week_points: Number(r.max_week_points.toFixed(2)),
      updated_at: new Date().toISOString(),
    }));

  if (playerProdRows.length > 0) {
    await supabase
      .from('sleeper_player_production')
      .upsert(playerProdRows, { onConflict: 'league_id,roster_id,sleeper_player_id' });
  }

  const rows = [...totals.values()].map((t) => ({
    league_id: league.id,
    season,
    last_scored_week: lastScoredWeek,
    roster_id: t.roster_id,
    owner_id: t.owner_id,
    owner: t.owner,
    team_name: t.team_name,
    total_yards: Number((t.pass_yards + t.rush_yards + t.rec_yards).toFixed(1)),
    total_tds: Number((t.pass_tds + t.rush_tds + t.rec_tds).toFixed(1)),
    pass_yards: Number(t.pass_yards.toFixed(1)),
    rush_yards: Number(t.rush_yards.toFixed(1)),
    rec_yards: Number(t.rec_yards.toFixed(1)),
    pass_tds: Number(t.pass_tds.toFixed(1)),
    rush_tds: Number(t.rush_tds.toFixed(1)),
    rec_tds: Number(t.rec_tds.toFixed(1)),
    updated_at: new Date().toISOString(),
  }));

  const { error } = await supabase
    .from('sleeper_team_production')
    .upsert(rows, { onConflict: 'league_id,roster_id' });
  if (error) throw new Error(`Failed to upsert sleeper_team_production: ${error.message}`);

  return rows.length;
}

/**
 * Re-value all stored Sleeper trades' current values (`valueNow`) against the
 * latest FantasyCalc dynasty values so pick & player trade alpha stays live daily.
 */
export async function refreshSleeperTradesCurrentValues(): Promise<number> {
  const supabase = getSupabaseAdminClient();

  interface FcCurrentRow {
    player?: { sleeperId?: string | null; name?: string };
    value?: number | null;
  }

  const [fcRows, tradesRes] = await Promise.all([
    fetchJson<FcCurrentRow[]>(
      'https://api.fantasycalc.com/values/current?isDynasty=true&numQbs=2&numTeams=12&ppr=0.5'
    ),
    supabase.from('sleeper_trades').select('id, transaction_id, sides'),
  ]);

  if (tradesRes.error || !tradesRes.data || tradesRes.data.length === 0) return 0;

  const valueBySleeperId = new Map<string, number>();
  const valueByName = new Map<string, number>();
  for (const row of fcRows || []) {
    const val = Math.round(Number(row.value || 0));
    if (row.player?.sleeperId) valueBySleeperId.set(String(row.player.sleeperId), val);
    if (row.player?.name) valueByName.set(row.player.name, val);
  }

  const updateAsset = (asset: TradedAsset): TradedAsset => {
    let nextVal = asset.valueNow;
    if (asset.kind === 'player' && asset.sleeperId) {
      nextVal = valueBySleeperId.get(asset.sleeperId) ?? 0;
    } else if (asset.kind === 'pick') {
      if (asset.resolvedPlayerName) {
        nextVal = valueByName.get(asset.resolvedPlayerName) ?? asset.valueNow;
      } else if (asset.season && asset.round && asset.round <= 4) {
        const fpKey = `FP_${asset.season}_${asset.round}`;
        nextVal = valueBySleeperId.get(fpKey) ?? asset.valueNow;
      }
    }
    return {
      ...asset,
      valueNow: nextVal,
      delta: nextVal - asset.valueAtTrade,
    };
  };

  let updated = 0;
  for (const row of tradesRes.data as Pick<SleeperTradeRecord, 'id' | 'transaction_id' | 'sides'>[]) {
    const nextSides = (row.sides || []).map((side) => {
      const acquired = side.acquired.map(updateAsset);
      const sent = side.sent.map(updateAsset);
      const acquiredNow = acquired.reduce((s, a) => s + a.valueNow, 0);
      const sentNow = sent.reduce((s, a) => s + a.valueNow, 0);
      const buyAlpha = acquiredNow - side.acquiredAtTrade;
      const sellAlpha = side.sentAtTrade - sentNow;
      return {
        ...side,
        acquired,
        sent,
        acquiredNow,
        sentNow,
        netNow: acquiredNow - sentNow,
        buyAlpha,
        sellAlpha,
        netAlpha: buyAlpha + sellAlpha,
      };
    });

    await supabase
      .from('sleeper_trades')
      .update({ sides: nextSides, updated_at: new Date().toISOString() })
      .eq('id', row.id);
    updated += 1;
  }

  return updated;
}

/**
 * Run a full scheduled ingestion for all active leagues (idempotent by executionId).
 */
export async function runScheduledIngestion(
  executionId: string,
  source: 'schedule' | 'manual' = 'schedule'
): Promise<IngestResult> {
  const startedAt = performance.now();
  const supabase = getSupabaseAdminClient();

  // Idempotency guard: if this executionId already ran, skip cleanly
  const { data: existingRun } = await supabase
    .from('ingestion_runs')
    .select('id, status')
    .eq('execution_id', executionId)
    .maybeSingle();

  if (existingRun) {
    return {
      leaguesProcessed: 0,
      snapshotsInserted: 0,
      sleeperTeamsUpdated: 0,
      skippedDuplicateRun: true,
    };
  }

  const { data: runRow } = await supabase
    .from('ingestion_runs')
    .insert({ execution_id: executionId, source, status: 'running' })
    .select('id')
    .single();

  let leaguesProcessed = 0;
  let snapshotsInserted = 0;
  let sleeperTeamsUpdated = 0;

  try {
    const { data: activeLeagues, error: leaguesErr } = await supabase
      .from('leagues')
      .select('id, sleeper_league_id, season, name, is_active, season_start_date, settings')
      .eq('is_active', true);

    if (leaguesErr) throw new Error(leaguesErr.message);

    const leagues = (activeLeagues ?? []) as League[];
    const capturedAt = new Date().toISOString();

    for (const league of leagues) {
      const payload = await fetchJson<FantasyCalcApiResponse>(
        `https://api.fantasycalc.com/leagues/${league.sleeper_league_id}?site=sleeper`
      );
      await ingestFantasyCalcPayload(payload, capturedAt, null);
      snapshotsInserted += 1;

      try {
        sleeperTeamsUpdated += await syncSleeperProductionForLeague(league);
      } catch (sleeperErr) {
        console.error(
          `Non-fatal Sleeper production sync error for league ${league.sleeper_league_id}:`,
          sleeperErr
        );
        metric('ingestion.sleeper_sync', 1, { outcome: 'error' });
      }

      leaguesProcessed += 1;
    }

    try {
      await refreshSleeperTradesCurrentValues();
    } catch (tradeErr) {
      console.error('Non-fatal Sleeper trade re-valuation error:', tradeErr);
    }

    if (runRow?.id) {
      await supabase
        .from('ingestion_runs')
        .update({
          status: 'succeeded',
          leagues_processed: leaguesProcessed,
          snapshots_inserted: snapshotsInserted,
          finished_at: new Date().toISOString(),
        })
        .eq('id', runRow.id);
    }

    metric('ingestion.snapshots_saved', snapshotsInserted, { outcome: 'success', source });
    return { leaguesProcessed, snapshotsInserted, sleeperTeamsUpdated };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    if (runRow?.id) {
      await supabase
        .from('ingestion_runs')
        .update({
          status: 'failed',
          leagues_processed: leaguesProcessed,
          snapshots_inserted: snapshotsInserted,
          error_message: message,
          finished_at: new Date().toISOString(),
        })
        .eq('id', runRow.id);
    }
    metric('ingestion.snapshots_saved', 1, { outcome: 'error', source });
    await sendIngestionFailureAlert(message, executionId, source);
    throw err;
  } finally {
    metric('ingestion.duration_ms', performance.now() - startedAt, { source });
  }
}
