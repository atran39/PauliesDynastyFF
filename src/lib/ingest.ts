import { metric } from '@vercel/functions';
import {
  applySnapshotToPlayerTenures,
  computeAttributionStep,
  parseFantasyCalcPayload,
  type SnapshotPlayerObservation,
  type SnapshotTeamAssets,
  type StoredPlayerTenure,
} from './analytics';
import { buildFetchHeaders } from './health';
import {
  buildSleeperTradeRecord,
  draftPickResolutionKey,
  formatPickSlot,
  repriceSleeperTradeSides,
  type RawSleeperTradeTransaction,
  type ResolvedDraftPickInfo,
  type TradePlayerMeta,
  type TradeRosterMeta,
} from './sleeper-trades';
import { getSupabaseAdminClient } from './supabase';
import type {
  FantasyCalcApiResponse,
  League,
  SleeperTradeRecord,
} from './types';

export interface IngestResult {
  leaguesProcessed: number;
  snapshotsInserted: number;
  sleeperTeamsUpdated: number;
  newLeaguesDiscovered?: number;
  newTradesInserted?: number;
  tradesRepriced?: number;
  tenuresUpserted?: number;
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
 * Sync any newly completed Sleeper drafts (e.g. annual May rookie draft) for active
 * leagues into `sleeper_drafts` & `sleeper_draft_picks` so traded future picks
 * immediately resolve into their drafted rookies the next morning.
 */
async function syncCompletedDraftsForLeagues(leagues: League[]): Promise<number> {
  if (leagues.length === 0) return 0;
  const supabase = getSupabaseAdminClient();

  const { data: existingComplete } = await supabase
    .from('sleeper_drafts')
    .select('draft_id')
    .eq('status', 'complete');
  const alreadySynced = new Set((existingComplete ?? []).map((d) => String(d.draft_id)));

  interface RawDraft {
    draft_id: string;
    season: string;
    type?: string;
    status: string;
    start_time?: number | null;
    draft_order?: Record<string, number> | null;
    slot_to_roster_id?: Record<string, number> | null;
    settings?: Record<string, unknown> | null;
    metadata?: Record<string, unknown> | null;
  }
  interface RawDraftPick {
    pick_no: number;
    round: number;
    draft_slot: number;
    roster_id: number;
    picked_by?: string | null;
    player_id: string;
    is_keeper?: boolean | null;
    metadata?: Record<string, unknown> | null;
  }
  interface RawUser {
    user_id: string;
    display_name?: string;
    username?: string;
  }

  let draftsSynced = 0;
  const nowIso = new Date().toISOString();

  for (const league of leagues) {
    const drafts = await fetchJson<RawDraft[]>(
      `https://api.sleeper.app/v1/league/${league.sleeper_league_id}/drafts`
    );
    const newlyComplete = (drafts ?? []).filter(
      (d) => d.status === 'complete' && !alreadySynced.has(String(d.draft_id))
    );
    if (newlyComplete.length === 0) continue;

    const users = await fetchJson<RawUser[]>(
      `https://api.sleeper.app/v1/league/${league.sleeper_league_id}/users`
    );
    const userById = new Map(users.map((u) => [u.user_id, u]));

    for (const d of newlyComplete) {
      const picks = await fetchJson<RawDraftPick[]>(
        `https://api.sleeper.app/v1/draft/${d.draft_id}/picks`
      );
      const season = Number(d.season || league.season);
      const rounds = Number((d.settings as { rounds?: number } | null)?.rounds ?? 0);

      await supabase.from('sleeper_drafts').upsert(
        {
          draft_id: String(d.draft_id),
          league_id: league.id,
          season,
          draft_type: String(d.type ?? 'linear'),
          status: d.status,
          rounds,
          start_time: d.start_time ? new Date(d.start_time).toISOString() : null,
          draft_order: d.draft_order ?? {},
          slot_to_roster_id: d.slot_to_roster_id ?? {},
          settings: d.settings ?? {},
          metadata: d.metadata ?? {},
          traded_picks: [],
          updated_at: nowIso,
        },
        { onConflict: 'draft_id' }
      );

      if (picks && picks.length > 0) {
        const pickRows = picks.map((p) => {
          const meta = (p.metadata ?? {}) as Record<string, unknown>;
          const first = String(meta.first_name ?? '').trim();
          const last = String(meta.last_name ?? '').trim();
          const playerName =
            [first, last].filter(Boolean).join(' ') || `Player ${p.player_id}`;
          const picker = p.picked_by ? userById.get(String(p.picked_by)) : undefined;
          return {
            draft_id: String(d.draft_id),
            league_id: league.id,
            season,
            pick_no: Number(p.pick_no),
            round: Number(p.round),
            draft_slot: Number(p.draft_slot),
            roster_id: Number(p.roster_id),
            picked_by: p.picked_by ? String(p.picked_by) : null,
            owner: picker?.display_name || picker?.username || null,
            sleeper_player_id: String(p.player_id),
            player_name: playerName,
            position: meta.position ? String(meta.position) : null,
            nfl_team: meta.team ? String(meta.team) : null,
            is_keeper: Boolean(p.is_keeper),
            metadata: meta,
          };
        });
        await supabase
          .from('sleeper_draft_picks')
          .upsert(pickRows, { onConflict: 'draft_id,pick_no' });
      }

      alreadySynced.add(String(d.draft_id));
      draftsSynced += 1;
    }
  }

  return draftsSynced;
}

/**
 * Load a map of resolved draft picks (keyed by `${season}:${round}:${originalOwner}`)
 * from `sleeper_drafts` + `sleeper_draft_picks` + `sleeper_league_managers` (with
 * `team_snapshots` fallback) so traded future picks automatically resolve to their
 * drafted rookies once a rookie draft completes.
 */
async function loadResolvedDraftPicksMap(): Promise<Map<string, ResolvedDraftPickInfo>> {
  const supabase = getSupabaseAdminClient();
  const [draftsRes, picksRes, managersRes, teamSnapRes] = await Promise.all([
    supabase
      .from('sleeper_drafts')
      .select('draft_id, league_id, season, status, rounds, slot_to_roster_id')
      .eq('status', 'complete'),
    supabase
      .from('sleeper_draft_picks')
      .select('draft_id, season, round, draft_slot, roster_id, sleeper_player_id, player_name, position'),
    supabase
      .from('sleeper_league_managers')
      .select('league_id, season, roster_id, display_name, username'),
    supabase
      .from('team_snapshots')
      .select('league_id, roster_id, owner')
      .order('snapshot_id', { ascending: false })
      .limit(200),
  ]);

  const ownerByLeagueRoster = new Map<string, string>();
  for (const t of teamSnapRes.data ?? []) {
    const key = `${t.league_id}:${t.roster_id}`;
    if (!ownerByLeagueRoster.has(key) && t.owner) {
      ownerByLeagueRoster.set(key, String(t.owner));
    }
  }
  for (const m of managersRes.data ?? []) {
    const owner = String(m.display_name || m.username || `Roster ${m.roster_id}`);
    ownerByLeagueRoster.set(`${m.league_id}:${m.roster_id}`, owner);
  }

  const draftById = new Map<
    string,
    { league_id: number; season: number; rounds: number; slot_to_roster_id: Record<string, number> }
  >();
  for (const d of draftsRes.data ?? []) {
    // Only rookie drafts (<= 6 rounds; skip inaugural 25-round startup draft)
    if (Number(d.rounds ?? 0) > 6) continue;
    draftById.set(String(d.draft_id), {
      league_id: Number(d.league_id),
      season: Number(d.season),
      rounds: Number(d.rounds ?? 0),
      slot_to_roster_id: (d.slot_to_roster_id ?? {}) as Record<string, number>,
    });
  }

  const resolved = new Map<string, ResolvedDraftPickInfo>();
  for (const p of picksRes.data ?? []) {
    const draft = draftById.get(String(p.draft_id));
    if (!draft) continue;
    const slot = Number(p.draft_slot);
    const originalRosterId = Number(draft.slot_to_roster_id[String(slot)] ?? p.roster_id);
    const originalOwner = ownerByLeagueRoster.get(`${draft.league_id}:${originalRosterId}`);
    if (!originalOwner) continue;

    const round = Number(p.round);
    const key = draftPickResolutionKey(draft.season, round, originalOwner);
    resolved.set(key, {
      season: draft.season,
      round,
      pickInRound: slot,
      pickSlot: formatPickSlot(round, slot),
      originalOwner,
      playerSleeperId: p.sleeper_player_id ? String(p.sleeper_player_id) : null,
      playerName: String(p.player_name),
      position: String(p.position ?? 'UNK'),
    });
  }

  return resolved;
}

/**
 * Fetch live FantasyCalc current dynasty values map (by sleeperId and by player name).
 */
async function fetchFantasyCalcCurrentValueMaps(): Promise<{
  valueBySleeperId: Map<string, number>;
  valueByName: Map<string, number>;
}> {
  interface FcCurrentRow {
    player?: { sleeperId?: string | null; name?: string };
    value?: number | null;
  }

  const fcRows = await fetchJson<FcCurrentRow[]>(
    'https://api.fantasycalc.com/values/current?isDynasty=true&numQbs=2&numTeams=12&ppr=0.5'
  );

  const valueBySleeperId = new Map<string, number>();
  const valueByName = new Map<string, number>();
  for (const row of fcRows || []) {
    const val = Math.round(Number(row.value || 0));
    if (row.player?.sleeperId) valueBySleeperId.set(String(row.player.sleeperId), val);
    if (row.player?.name) valueByName.set(row.player.name, val);
  }
  return { valueBySleeperId, valueByName };
}

export interface LeagueRolloverResult {
  discovered: League[];
  deactivatedLeagueIds: number[];
  issues: string[];
}

/**
 * Auto-discover annual Sleeper league rollovers (e.g. 2026 -> 2027) via
 * `/v1/user/{user_id}/leagues/nfl/{season + 1}`. Inserts any newly renewed league
 * into `leagues` (`is_active = true`) and deactivates the completed prior season
 * once FantasyCalc serves the renewed league.
 *
 * Returns any API, FantasyCalc readiness, or DB errors in `issues` so callers
 * can surface alerts while still completing today's snapshot for active leagues.
 */
export async function discoverRenewedSleeperLeagues(
  activeLeagues: League[],
  fetchImpl: typeof fetch = fetch
): Promise<LeagueRolloverResult> {
  const supabase = getSupabaseAdminClient();
  const discovered: League[] = [];
  const deactivatedLeagueIds: number[] = [];
  const issues: string[] = [];

  interface SleeperLeagueBrief {
    league_id: string;
    previous_league_id?: string | null;
    season: string;
    name: string;
    status?: string;
    settings?: Record<string, unknown>;
  }
  interface SleeperUserBrief {
    user_id: string;
    is_owner?: boolean;
  }

  const fetchJsonLocal = async <T>(url: string): Promise<T> => {
    const res = await fetchImpl(url, {
      headers: buildFetchHeaders(url),
      cache: 'no-store',
    });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status} fetching ${url}`);
    }
    return (await res.json()) as T;
  };

  const { data: existingLeagues, error: existingErr } = await supabase
    .from('leagues')
    .select('sleeper_league_id');
  if (existingErr) {
    issues.push(`Failed loading existing leagues for rollover check: ${existingErr.message}`);
    return { discovered, deactivatedLeagueIds, issues };
  }

  const existingSleeperIds = new Set(
    (existingLeagues ?? []).map((l) => String(l.sleeper_league_id))
  );

  for (const league of activeLeagues) {
    try {
      const [rawLeague, users] = await Promise.all([
        fetchJsonLocal<SleeperLeagueBrief>(
          `https://api.sleeper.app/v1/league/${league.sleeper_league_id}`
        ),
        fetchJsonLocal<SleeperUserBrief[]>(
          `https://api.sleeper.app/v1/league/${league.sleeper_league_id}/users`
        ),
      ]);

      const probeUser = (users ?? []).find((u) => u.is_owner) ?? users?.[0];
      if (!probeUser?.user_id) {
        issues.push(
          `Rollover check found no Sleeper users for ${league.season} league ${league.sleeper_league_id}.`
        );
        continue;
      }

      const nextSeason = Number(rawLeague.season || league.season) + 1;
      const userLeagues = await fetchJsonLocal<SleeperLeagueBrief[]>(
        `https://api.sleeper.app/v1/user/${probeUser.user_id}/leagues/nfl/${nextSeason}`
      );

      const renewed = (userLeagues ?? []).find(
        (candidate) => candidate.previous_league_id === league.sleeper_league_id
      );
      if (!renewed) continue;

      // Verify FantasyCalc has indexed the renewed league before activating it
      let fantasyCalcReady = false;
      let fantasyCalcReason = 'unknown error';
      try {
        const fcUrl = `https://api.fantasycalc.com/leagues/${renewed.league_id}?site=sleeper`;
        const checkRes = await fetchImpl(fcUrl, {
          headers: buildFetchHeaders(fcUrl),
          cache: 'no-store',
        });
        fantasyCalcReady = checkRes.ok;
        if (!checkRes.ok) {
          fantasyCalcReason = `HTTP ${checkRes.status}`;
        }
      } catch (fcErr) {
        fantasyCalcReady = false;
        fantasyCalcReason = fcErr instanceof Error ? fcErr.message : String(fcErr);
      }

      if (!fantasyCalcReady) {
        issues.push(
          `Renewed ${nextSeason} Sleeper league ${renewed.league_id} ("${renewed.name}") was detected, but FantasyCalc returned ${fantasyCalcReason} — rollover could not be activated.`
        );
        continue;
      }

      if (!existingSleeperIds.has(renewed.league_id)) {
        const { data: inserted, error: insErr } = await supabase
          .from('leagues')
          .upsert(
            {
              sleeper_league_id: renewed.league_id,
              season: Number(renewed.season || nextSeason),
              name: renewed.name || league.name,
              is_active: true,
              settings: renewed.settings ?? {},
              updated_at: new Date().toISOString(),
            },
            { onConflict: 'sleeper_league_id' }
          )
          .select('id, sleeper_league_id, season, name, is_active, season_start_date, settings')
          .single();

        if (insErr || !inserted) {
          issues.push(
            `Failed to insert renewed ${nextSeason} Sleeper league ${renewed.league_id} into Supabase: ${insErr?.message ?? 'no row returned'}`
          );
          continue;
        }

        existingSleeperIds.add(renewed.league_id);
        discovered.push(inserted as League);
      }

      // Deactivate the prior league once Sleeper marks it complete and the renewed league is live
      if (rawLeague.status === 'complete') {
        const { error: deactErr } = await supabase
          .from('leagues')
          .update({ is_active: false, updated_at: new Date().toISOString() })
          .eq('id', league.id);
        if (deactErr) {
          issues.push(
            `Failed to deactivate completed ${league.season} league ${league.id}: ${deactErr.message}`
          );
        } else {
          deactivatedLeagueIds.push(league.id);
        }
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      issues.push(
        `Sleeper league rollover check failed for ${league.season} (${league.sleeper_league_id}): ${msg}`
      );
    }
  }

  return { discovered, deactivatedLeagueIds, issues };
}

/**
 * Fetch and insert any newly completed Sleeper trades for active leagues into
 * `sleeper_trades` (including both players and draft picks), using the closest
 * FantasyCalc snapshot on or before each trade date for `valueAtTrade`.
 */
export async function syncNewSleeperTradesForLeagues(
  leagues: League[],
  fcMaps?: { valueBySleeperId: Map<string, number>; valueByName: Map<string, number> },
  resolvedPicksByKey?: Map<string, ResolvedDraftPickInfo>
): Promise<number> {
  if (leagues.length === 0) return 0;
  const supabase = getSupabaseAdminClient();

  const [valueMaps, resolvedPicks, existingTradesRes, dbPlayersRes] = await Promise.all([
    fcMaps ? Promise.resolve(fcMaps) : fetchFantasyCalcCurrentValueMaps(),
    resolvedPicksByKey ? Promise.resolve(resolvedPicksByKey) : loadResolvedDraftPicksMap(),
    supabase.from('sleeper_trades').select('transaction_id'),
    supabase
      .from('players')
      .select('id, sleeper_id, name, position')
      .not('sleeper_id', 'is', null),
  ]);

  const existingTxIds = new Set(
    (existingTradesRes.data ?? []).map((r) => String(r.transaction_id))
  );

  const playerMetaBySleeperId = new Map<string, TradePlayerMeta>();
  const sleeperIdByPlayerId = new Map<number, string>();
  for (const p of dbPlayersRes.data ?? []) {
    if (!p.sleeper_id) continue;
    const sid = String(p.sleeper_id);
    playerMetaBySleeperId.set(sid, {
      playerId: Number(p.id),
      sleeperId: sid,
      name: String(p.name),
      position: String(p.position),
    });
    sleeperIdByPlayerId.set(Number(p.id), sid);
  }

  const snapshotValueCache = new Map<string, Map<string, number>>();
  const loadValuesForDate = async (tradeDate: string): Promise<Map<string, number>> => {
    const cached = snapshotValueCache.get(tradeDate);
    if (cached) return cached;

    const { data: snap } = await supabase
      .from('snapshots')
      .select('id')
      .lte('snapshot_date', tradeDate)
      .order('snapshot_date', { ascending: false })
      .order('captured_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    const map = new Map<string, number>();
    if (snap?.id) {
      const { data: assets } = await supabase
        .from('roster_assets')
        .select('player_id, dynasty_value')
        .eq('snapshot_id', snap.id);
      for (const a of assets ?? []) {
        const sid = sleeperIdByPlayerId.get(Number(a.player_id));
        if (sid) map.set(sid, Math.round(Number(a.dynasty_value || 0)));
      }
    }
    snapshotValueCache.set(tradeDate, map);
    return map;
  };

  interface SleeperLeagueInfo {
    season?: string;
    settings?: { last_scored_leg?: number; leg?: number };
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

  const newRecords: SleeperTradeRecord[] = [];

  for (const league of leagues) {
    const [leagueInfo, users, rosters] = await Promise.all([
      fetchJson<SleeperLeagueInfo>(
        `https://api.sleeper.app/v1/league/${league.sleeper_league_id}`
      ),
      fetchJson<SleeperUser[]>(
        `https://api.sleeper.app/v1/league/${league.sleeper_league_id}/users`
      ),
      fetchJson<SleeperRoster[]>(
        `https://api.sleeper.app/v1/league/${league.sleeper_league_id}/rosters`
      ),
    ]);

    const season = Number(leagueInfo.season || league.season);
    const maxWeek = Math.min(
      18,
      Math.max(1, Number(leagueInfo.settings?.last_scored_leg ?? 1), Number(leagueInfo.settings?.leg ?? 1))
    );

    const usersById = new Map(users.map((u) => [u.user_id, u]));
    const rosterMetaById = new Map<number, TradeRosterMeta>();
    for (const r of rosters) {
      const user = r.owner_id ? usersById.get(r.owner_id) : undefined;
      const owner = user?.display_name || user?.username || `Roster ${r.roster_id}`;
      const teamName = user?.metadata?.team_name || owner;
      rosterMetaById.set(r.roster_id, {
        roster_id: r.roster_id,
        owner,
        team_name: teamName,
      });
    }

    for (let week = 1; week <= maxWeek; week++) {
      const txs = await fetchJson<RawSleeperTradeTransaction[]>(
        `https://api.sleeper.app/v1/league/${league.sleeper_league_id}/transactions/${week}`
      );
      for (const tx of txs ?? []) {
        if (tx.type !== 'trade' || tx.status !== 'complete') continue;
        if (existingTxIds.has(String(tx.transaction_id))) continue;

        const tsMs = Number(tx.status_updated || tx.created || Date.now());
        const tradeDate = new Date(tsMs).toISOString().slice(0, 10);
        const valueAtTradeMap = await loadValuesForDate(tradeDate);

        const rec = buildSleeperTradeRecord({
          tx,
          leagueId: league.id,
          season,
          week,
          rosterMetaById,
          playerMetaBySleeperId,
          valueAtTradeBySleeperId: valueAtTradeMap,
          valueNowBySleeperId: valueMaps.valueBySleeperId,
          valueNowByName: valueMaps.valueByName,
          resolvedPicksByKey: resolvedPicks,
        });

        if (rec) {
          existingTxIds.add(rec.transaction_id);
          newRecords.push(rec);
        }
      }
    }
  }

  if (newRecords.length > 0) {
    const nowIso = new Date().toISOString();
    const { error } = await supabase.from('sleeper_trades').upsert(
      newRecords.map((r) => ({ ...r, updated_at: nowIso })),
      { onConflict: 'transaction_id' }
    );
    if (error) throw new Error(`Failed upserting new sleeper_trades: ${error.message}`);
  }

  return newRecords.length;
}

/**
 * Re-value all stored Sleeper trades' current values (`valueNow`) against the
 * latest FantasyCalc dynasty values and auto-resolve any future picks whose
 * rookie draft has since completed.
 */
export async function refreshSleeperTradesCurrentValues(
  fcMaps?: { valueBySleeperId: Map<string, number>; valueByName: Map<string, number> },
  resolvedPicksByKey?: Map<string, ResolvedDraftPickInfo>
): Promise<number> {
  const supabase = getSupabaseAdminClient();

  const [valueMaps, resolvedPicks, tradesRes] = await Promise.all([
    fcMaps ? Promise.resolve(fcMaps) : fetchFantasyCalcCurrentValueMaps(),
    resolvedPicksByKey ? Promise.resolve(resolvedPicksByKey) : loadResolvedDraftPicksMap(),
    supabase.from('sleeper_trades').select('id, transaction_id, sides'),
  ]);

  if (tradesRes.error || !tradesRes.data || tradesRes.data.length === 0) return 0;

  let updated = 0;
  for (const row of tradesRes.data as Pick<SleeperTradeRecord, 'id' | 'transaction_id' | 'sides'>[]) {
    const nextSides = repriceSleeperTradeSides({
      sides: row.sides || [],
      valueNowBySleeperId: valueMaps.valueBySleeperId,
      valueNowByName: valueMaps.valueByName,
      resolvedPicksByKey: resolvedPicks,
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
 * Incrementally advance `player_tenures` for every chronological snapshot newer
 * than `max(player_tenures.end_snapshot_id)`. Keeps hold durations, roster
 * transitions, and direct-trade sell/buy alpha continuously fresh daily.
 */
export async function syncPlayerTenures(): Promise<number> {
  const supabase = getSupabaseAdminClient();

  const { data: maxRow, error: maxErr } = await supabase
    .from('player_tenures')
    .select('end_snapshot_id, tenure_end')
    .order('end_snapshot_id', { ascending: false })
    .limit(1)
    .maybeSingle();

  if (maxErr) throw new Error(`Failed querying player_tenures watermark: ${maxErr.message}`);

  const lastProcessedSnapId = maxRow ? Number(maxRow.end_snapshot_id) : null;
  const lastCapturedAt = maxRow ? String(maxRow.tenure_end) : null;

  let snapQuery = supabase
    .from('snapshots')
    .select('id, captured_at')
    .order('captured_at', { ascending: true })
    .order('id', { ascending: true });

  if (lastCapturedAt) {
    snapQuery = snapQuery.gt('captured_at', lastCapturedAt);
  }

  const { data: pendingSnaps, error: snapErr } = await snapQuery;
  if (snapErr) throw new Error(`Failed loading pending snapshots for tenures: ${snapErr.message}`);
  if (!pendingSnaps || pendingSnaps.length === 0) return 0;

  // Load non-PICK player filter once
  const nonPickPlayerIds = new Set<number>();
  let pOffset = 0;
  while (true) {
    const { data: pBatch, error: pErr } = await supabase
      .from('players')
      .select('id, position')
      .neq('position', 'PICK')
      .order('id', { ascending: true })
      .range(pOffset, pOffset + 999);
    if (pErr) throw new Error(`Failed loading players for tenures: ${pErr.message}`);
    if (!pBatch || pBatch.length === 0) break;
    for (const p of pBatch) nonPickPlayerIds.add(Number(p.id));
    if (pBatch.length < 1000) break;
    pOffset += 1000;
  }

  let prevSnapId = lastProcessedSnapId;
  let totalUpserted = 0;

  for (const snap of pendingSnaps) {
    const snapId = Number(snap.id);
    if (prevSnapId !== null && snapId === prevSnapId) continue;

    const [assetsRes, teamsRes] = await Promise.all([
      supabase
        .from('roster_assets')
        .select('player_id, owner, dynasty_value, overall_rank')
        .eq('snapshot_id', snapId),
      supabase
        .from('team_snapshots')
        .select('owner, team_name')
        .eq('snapshot_id', snapId),
    ]);

    if (assetsRes.error) throw new Error(`Failed loading roster_assets for snap ${snapId}: ${assetsRes.error.message}`);
    if (teamsRes.error) throw new Error(`Failed loading team_snapshots for snap ${snapId}: ${teamsRes.error.message}`);

    const teamNameByOwner = new Map<string, string>();
    for (const t of teamsRes.data ?? []) {
      teamNameByOwner.set(String(t.owner), String(t.team_name));
    }

    const observations: SnapshotPlayerObservation[] = [];
    const ownerSet = new Set<string>();
    for (const a of assetsRes.data ?? []) {
      const pid = Number(a.player_id);
      if (!nonPickPlayerIds.has(pid)) continue;
      const owner = String(a.owner);
      ownerSet.add(owner);
      observations.push({
        player_id: pid,
        owner,
        team_name: teamNameByOwner.get(owner) ?? owner,
        dynasty_value: Number(a.dynasty_value || 0),
        overall_rank: a.overall_rank != null ? Number(a.overall_rank) : null,
      });
    }

    // Completeness guard: never advance tenures on a broken/partial snapshot
    if (ownerSet.size < 10 || observations.length < 100) {
      console.warn(
        `[syncPlayerTenures] Skipping incomplete snapshot ${snapId} (owners=${ownerSet.size}, players=${observations.length})`
      );
      continue;
    }

    // Load open tenures from prevSnapId, their direct-trade parents, and max tenure_index per player
    const openTenuresByPlayerId = new Map<number, StoredPlayerTenure>();
    const parentTradeTenuresByPlayerId = new Map<number, StoredPlayerTenure>();
    const maxTenureIndexByPlayerId = new Map<number, number>();

    const obsPlayerIds = [...new Set(observations.map((o) => o.player_id))];

    if (prevSnapId !== null) {
      const { data: openRows, error: openErr } = await supabase
        .from('player_tenures')
        .select(
          'player_id, tenure_index, owner, team_name, tenure_start, tenure_end, start_snapshot_id, end_snapshot_id, start_value, end_value, start_rank, end_rank, value_change, pct_change, days, snapshots_count, is_direct_trade, next_owner, next_end_value, trade_alpha'
        )
        .eq('end_snapshot_id', prevSnapId);
      if (openErr) throw new Error(`Failed loading open tenures for snap ${prevSnapId}: ${openErr.message}`);

      for (const r of openRows ?? []) {
        const t = r as StoredPlayerTenure;
        openTenuresByPlayerId.set(Number(t.player_id), {
          ...t,
          player_id: Number(t.player_id),
          tenure_index: Number(t.tenure_index),
          start_snapshot_id: Number(t.start_snapshot_id),
          end_snapshot_id: Number(t.end_snapshot_id),
          start_value: Number(t.start_value),
          end_value: Number(t.end_value),
          value_change: Number(t.value_change),
          pct_change: t.pct_change != null ? Number(t.pct_change) : null,
          days: Number(t.days),
          snapshots_count: Number(t.snapshots_count),
          next_end_value: t.next_end_value != null ? Number(t.next_end_value) : null,
          trade_alpha: t.trade_alpha != null ? Number(t.trade_alpha) : null,
        });
      }
    }

    // Fetch existing tenure history for all players present in this snapshot (chunked by 200 IDs)
    for (let i = 0; i < obsPlayerIds.length; i += 200) {
      const slice = obsPlayerIds.slice(i, i + 200);
      const { data: histRows, error: histErr } = await supabase
        .from('player_tenures')
        .select(
          'player_id, tenure_index, owner, team_name, tenure_start, tenure_end, start_snapshot_id, end_snapshot_id, start_value, end_value, start_rank, end_rank, value_change, pct_change, days, snapshots_count, is_direct_trade, next_owner, next_end_value, trade_alpha'
        )
        .in('player_id', slice);
      if (histErr) throw new Error(`Failed loading tenure history: ${histErr.message}`);

      for (const r of histRows ?? []) {
        const pid = Number(r.player_id);
        const idx = Number(r.tenure_index);
        const prevMax = maxTenureIndexByPlayerId.get(pid) ?? 0;
        if (idx > prevMax) maxTenureIndexByPlayerId.set(pid, idx);

        const open = openTenuresByPlayerId.get(pid);
        if (open && r.is_direct_trade && idx === open.tenure_index - 1) {
          parentTradeTenuresByPlayerId.set(pid, {
            ...(r as StoredPlayerTenure),
            player_id: pid,
            tenure_index: idx,
            start_snapshot_id: Number(r.start_snapshot_id),
            end_snapshot_id: Number(r.end_snapshot_id),
            start_value: Number(r.start_value),
            end_value: Number(r.end_value),
            value_change: Number(r.value_change),
            pct_change: r.pct_change != null ? Number(r.pct_change) : null,
            days: Number(r.days),
            snapshots_count: Number(r.snapshots_count),
            next_end_value: r.next_end_value != null ? Number(r.next_end_value) : null,
            trade_alpha: r.trade_alpha != null ? Number(r.trade_alpha) : null,
          });
        }
      }
    }

    const upserts = applySnapshotToPlayerTenures({
      snapshot: { id: snapId, captured_at: String(snap.captured_at) },
      observations,
      openTenuresByPlayerId,
      parentTradeTenuresByPlayerId,
      maxTenureIndexByPlayerId,
    });

    for (let i = 0; i < upserts.length; i += 250) {
      const batch = upserts.slice(i, i + 250);
      const { error: upErr } = await supabase
        .from('player_tenures')
        .upsert(batch, { onConflict: 'player_id,tenure_index' });
      if (upErr) throw new Error(`Failed upserting player_tenures for snap ${snapId}: ${upErr.message}`);
    }

    totalUpserted += upserts.length;
    prevSnapId = snapId;
  }

  return totalUpserted;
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
  let newLeaguesDiscovered = 0;
  let newTradesInserted = 0;
  let tradesRepriced = 0;
  let tenuresUpserted = 0;

  try {
    const { data: activeLeagues, error: leaguesErr } = await supabase
      .from('leagues')
      .select('id, sleeper_league_id, season, name, is_active, season_start_date, settings')
      .eq('is_active', true);

    if (leaguesErr) throw new Error(leaguesErr.message);

    let leagues = (activeLeagues ?? []) as League[];
    const stepErrors: string[] = [];

    // 1. Auto-discover any renewed Sleeper league for next season (e.g. 2026 -> 2027)
    try {
      const rollover = await discoverRenewedSleeperLeagues(leagues);
      newLeaguesDiscovered = rollover.discovered.length;
      if (rollover.discovered.length > 0 || rollover.deactivatedLeagueIds.length > 0) {
        const deactivatedSet = new Set(rollover.deactivatedLeagueIds);
        leagues = [
          ...leagues.filter((l) => !deactivatedSet.has(l.id)),
          ...rollover.discovered,
        ];
        metric('ingestion.league_rollover', rollover.discovered.length, { outcome: 'success' });
      }
      if (rollover.issues.length > 0) {
        metric('ingestion.league_rollover', rollover.issues.length, { outcome: 'error' });
        stepErrors.push(...rollover.issues.map((i) => `League rollover: ${i}`));
      }
    } catch (rolloverErr) {
      const msg = rolloverErr instanceof Error ? rolloverErr.message : String(rolloverErr);
      metric('ingestion.league_rollover', 1, { outcome: 'error' });
      stepErrors.push(`League rollover error: ${msg}`);
    }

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
        const msg = sleeperErr instanceof Error ? sleeperErr.message : String(sleeperErr);
        console.error(
          `Sleeper production sync error for league ${league.sleeper_league_id}:`,
          sleeperErr
        );
        metric('ingestion.sleeper_sync', 1, { outcome: 'error' });
        stepErrors.push(`Sleeper production (${league.sleeper_league_id}): ${msg}`);
      }

      leaguesProcessed += 1;
    }

    // 2. Sync newly completed drafts, new Sleeper trades, & re-price all trades/picks
    try {
      await syncCompletedDraftsForLeagues(leagues);
      const [fcMaps, resolvedPicks] = await Promise.all([
        fetchFantasyCalcCurrentValueMaps(),
        loadResolvedDraftPicksMap(),
      ]);
      newTradesInserted = await syncNewSleeperTradesForLeagues(leagues, fcMaps, resolvedPicks);
      tradesRepriced = await refreshSleeperTradesCurrentValues(fcMaps, resolvedPicks);
      metric('ingestion.trades_synced', newTradesInserted, { outcome: 'success' });
    } catch (tradeErr) {
      const msg = tradeErr instanceof Error ? tradeErr.message : String(tradeErr);
      console.error('Sleeper trade sync/re-valuation error:', tradeErr);
      metric('ingestion.trades_synced', 1, { outcome: 'error' });
      stepErrors.push(`Sleeper trades sync: ${msg}`);
    }

    // 3. Incrementally advance player_tenures for any newly ingested snapshots
    try {
      tenuresUpserted = await syncPlayerTenures();
      metric('ingestion.tenures_synced', tenuresUpserted, { outcome: 'success' });
    } catch (tenureErr) {
      const msg = tenureErr instanceof Error ? tenureErr.message : String(tenureErr);
      console.error('player_tenures sync error:', tenureErr);
      metric('ingestion.tenures_synced', 1, { outcome: 'error' });
      stepErrors.push(`Player tenures sync: ${msg}`);
    }

    // 4. If any rollover or secondary sync step failed, alert across all channels
    //    (webhook + ingestion_runs/health banner + non-zero GitHub Actions failure)
    //    AFTER today's primary snapshot has already been saved.
    if (stepErrors.length > 0) {
      const combinedMessage = `Daily ingest partial failure (${stepErrors.length}): ${stepErrors.join(' | ')}`;
      console.error(`::error::${combinedMessage}`);
      throw new Error(combinedMessage);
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
    return {
      leaguesProcessed,
      snapshotsInserted,
      sleeperTeamsUpdated,
      newLeaguesDiscovered,
      newTradesInserted,
      tradesRepriced,
      tenuresUpserted,
    };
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
