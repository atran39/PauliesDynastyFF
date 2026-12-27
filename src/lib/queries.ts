import { cache } from 'react';
import { metric } from '@vercel/functions';
import {
  computeShipOfTheseusReport,
  type TurnoverCheckpointAsset,
  type TurnoverPlayerMeta,
  type TurnoverSnapshotRef,
} from './analytics';
import {
  buildChessiesAlphaPayload,
  computeChessiesSeasonReport,
  type ChessiesMatchupInput,
  type ChessiesPlayerInput,
} from './chessies-alpha';
import { evaluateIngestionHealth } from './health';
import {
  getSupabaseAdminClientIfConfigured,
  getSupabasePublicClient,
} from './supabase';
import type {
  DailyAttributionRow,
  DashboardPayload,
  IngestionRunSummary,
  League,
  PlayerTenureRow,
  RosterAssetWithPlayer,
  SleeperPlayerProductionRow,
  SleeperProductionRow,
  SleeperTradeRecord,
  SnapshotSummary,
  TeamHistoryPoint,
  TeamSnapshot,
} from './types';

const PAGE_SIZE = 1000;

async function fetchAllRows<T>(
  buildQuery: (
    from: number,
    to: number
  ) => PromiseLike<{ data: unknown[] | null; error: { message: string } | null }>
): Promise<T[]> {
  const all: T[] = [];
  let offset = 0;

  while (true) {
    const { data, error } = await buildQuery(offset, offset + PAGE_SIZE - 1);
    if (error) throw new Error(error.message);
    if (!data || data.length === 0) break;
    all.push(...(data as T[]));
    if (data.length < PAGE_SIZE) break;
    offset += PAGE_SIZE;
  }

  return all;
}

export const getDashboardData = cache(
  async (seasonParam?: string): Promise<DashboardPayload> => {
    const startedAt = performance.now();
    const supabase = getSupabasePublicClient();

    try {
      // 1. Load configured leagues (seasons)
      const { data: leaguesData, error: leaguesErr } = await supabase
        .from('leagues')
        .select('id, sleeper_league_id, season, name, is_active, season_start_date, settings')
        .order('season', { ascending: false });

      if (leaguesErr) throw new Error(leaguesErr.message);
      const leagues = (leaguesData ?? []) as League[];

      if (leagues.length === 0) {
        return {
          leagues: [],
          selectedSeason: 'all',
          latestSnapshot: null,
          ingestionHealth: evaluateIngestionHealth(null, null),
          latestTeamSnapshots: [],
          teamHistory: [],
          attributionRows: [],
          playerTenures: [],
          sleeperTrades: [],
          sleeperProduction: [],
          sleeperPlayerProduction: [],
          latestRosterAssets: [],
          rosterTurnover: { allTime: null, season: null },
          chessiesAlpha: { seasons: [], bySeason: {}, allTime: null },
          owners: [],
          teamNameByOwner: {},
        };
      }

      let selectedSeason: number | 'all' = leagues[0].season;
      let targetLeagueIds: number[] = [leagues[0].id];

      if (seasonParam === 'all') {
        selectedSeason = 'all';
        targetLeagueIds = leagues.map((l) => l.id);
      } else if (seasonParam) {
        const parsed = Number(seasonParam);
        const match = leagues.find((l) => l.season === parsed);
        if (match) {
          selectedSeason = match.season;
          targetLeagueIds = [match.id];
        }
      }

      // Primary league for latest snapshot & roster drilldown
      const latestLeagueId = targetLeagueIds[0];
      const adminSupabase = getSupabaseAdminClientIfConfigured();

      // 2. Parallel fetches — eliminate request waterfalls!
      const [
        latestSnapRes,
        latestGlobalSnapRes,
        latestRunRes,
        allSnapshotsRes,
        allPlayersRes,
        teamHistory,
        attributionRows,
        playerTenures,
        sleeperTradesRes,
        sleeperProdRes,
        allPlayerProdRes,
        sleeperSeasonsRes,
        allSleeperMatchups,
        allSleeperMatchupPlayers,
      ] = await Promise.all([
        supabase
          .from('snapshots')
          .select(
            'id, league_id, captured_at, source_updated_at, snapshot_date, max_qb_value, max_rb_value, max_wr_value, max_te_value, max_pick_value, top_waivers'
          )
          .in('league_id', targetLeagueIds)
          .order('captured_at', { ascending: false })
          .limit(1)
          .maybeSingle(),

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

        supabase
          .from('snapshots')
          .select('id, league_id, snapshot_date')
          .order('snapshot_date', { ascending: true })
          .order('id', { ascending: true }),

        fetchAllRows<TurnoverPlayerMeta>((from, to) =>
          supabase
            .from('players')
            .select('id, sleeper_id, name, position, nfl_team')
            .order('id', { ascending: true })
            .range(from, to)
        ),

        fetchAllRows<TeamHistoryPoint>((from, to) =>
          supabase
            .from('team_snapshots')
            .select(
              'snapshot_id, league_id, snapshot_date, owner, dynasty_overall_value, redraft_overall_value'
            )
            .in('league_id', targetLeagueIds)
            .order('snapshot_date', { ascending: true })
            .order('snapshot_id', { ascending: true })
            .range(from, to)
        ),

        fetchAllRows<DailyAttributionRow>((from, to) =>
          supabase
            .from('daily_value_attribution')
            .select(
              'league_id, snapshot_id, snapshot_date, owner, retained_asset_repricing, additions_value, departures_value, net_roster_change, reported_value_change'
            )
            .in('league_id', targetLeagueIds)
            .order('snapshot_date', { ascending: true })
            .range(from, to)
        ),

        fetchAllRows<PlayerTenureRow>((from, to) =>
          supabase
            .from('player_tenures')
            .select(
              'id, player_id, tenure_index, owner, team_name, tenure_start, tenure_end, start_snapshot_id, end_snapshot_id, start_value, end_value, start_rank, end_rank, value_change, pct_change, days, snapshots_count, is_direct_trade, next_owner, next_end_value, trade_alpha, player:players(id, name, position, nfl_team)'
            )
            .order('value_change', { ascending: false })
            .range(from, to)
        ),

        supabase
          .from('sleeper_trades')
          .select(
            'id, transaction_id, league_id, season, week, traded_at, trade_date, roster_ids, has_picks, sides'
          )
          .order('traded_at', { ascending: false }),

        supabase
          .from('sleeper_team_production')
          .select(
            'league_id, season, last_scored_week, roster_id, owner_id, owner, team_name, total_yards, total_tds, pass_yards, rush_yards, rec_yards, pass_tds, rush_tds, rec_tds'
          )
          .eq('league_id', latestLeagueId)
          .order('total_yards', { ascending: false }),

        fetchAllRows<SleeperPlayerProductionRow>((from, to) =>
          supabase
            .from('sleeper_player_production')
            .select(
              'league_id, season, last_scored_week, roster_id, owner, team_name, sleeper_player_id, player_name, position, nfl_team, starts, starter_points, bench_points, total_roster_points, max_week_points'
            )
            .order('starter_points', { ascending: false })
            .range(from, to)
        ),

        supabase
          .from('sleeper_league_seasons')
          .select('league_id, season, last_scored_week, roster_positions')
          .order('season', { ascending: true }),

        fetchAllRows<ChessiesMatchupInput>((from, to) =>
          supabase
            .from('sleeper_matchups')
            .select(
              'league_id, season, week, is_playoff, roster_id, owner, team_name, opponent_roster_id, opponent_owner, opponent_points, points, result'
            )
            .order('season', { ascending: true })
            .order('week', { ascending: true })
            .order('roster_id', { ascending: true })
            .range(from, to)
        ),

        fetchAllRows<ChessiesPlayerInput>((from, to) =>
          supabase
            .from('sleeper_matchup_players')
            .select(
              'league_id, season, week, roster_id, owner, sleeper_player_id, player_name, position, nfl_team, is_starter, starter_slot, actual_points, projected_points'
            )
            .order('season', { ascending: true })
            .order('week', { ascending: true })
            .order('roster_id', { ascending: true })
            .range(from, to)
        ),
      ]);

      if (latestSnapRes.error) throw new Error(latestSnapRes.error.message);
      if (allSnapshotsRes.error) throw new Error(allSnapshotsRes.error.message);
      if (sleeperTradesRes.error) throw new Error(sleeperTradesRes.error.message);
      if (sleeperProdRes.error) throw new Error(sleeperProdRes.error.message);

      const latestSnapshot = (latestSnapRes.data ?? null) as SnapshotSummary | null;
      const latestGlobalSnapshot = (latestGlobalSnapRes.data ?? null) as {
        snapshot_date: string;
        captured_at: string;
      } | null;
      const latestRun = (latestRunRes.data ?? null) as IngestionRunSummary | null;
      const ingestionHealth = evaluateIngestionHealth(latestGlobalSnapshot, latestRun);
      const sleeperTrades = (sleeperTradesRes.data ?? []) as SleeperTradeRecord[];
      const sleeperProduction = (sleeperProdRes.data ?? []) as SleeperProductionRow[];
      const allPlayerProduction = allPlayerProdRes;
      const sleeperPlayerProduction = allPlayerProduction.filter(
        (r) => r.league_id === latestLeagueId
      );

      // Select bounded checkpoint snapshots (first per league + last per league-month + latest)
      const allSnapshots = (allSnapshotsRes.data ?? []) as TurnoverSnapshotRef[];
      const checkpointIdSet = new Set<number>();
      const firstByLeague = new Map<number, number>();
      const lastByLeagueMonth = new Map<string, number>();
      for (const s of allSnapshots) {
        if (!firstByLeague.has(s.league_id)) firstByLeague.set(s.league_id, s.id);
        lastByLeagueMonth.set(`${s.league_id}:${s.snapshot_date.slice(0, 7)}`, s.id);
      }
      for (const id of firstByLeague.values()) checkpointIdSet.add(id);
      for (const id of lastByLeagueMonth.values()) checkpointIdSet.add(id);
      if (latestSnapshot) checkpointIdSet.add(latestSnapshot.id);
      const checkpointIds = [...checkpointIdSet];
      const checkpointSnapshots = allSnapshots.filter((s) => checkpointIdSet.has(s.id));

      // 3. Load latest team snapshots, latest roster assets, & bounded checkpoint assets in parallel
      let latestTeamSnapshots: TeamSnapshot[] = [];
      let latestRosterAssets: RosterAssetWithPlayer[] = [];
      let checkpointAssets: TurnoverCheckpointAsset[] = [];

      const [latestTeamsRes, assets, turnoverAssets] = await Promise.all([
        latestSnapshot
          ? supabase
              .from('team_snapshots')
              .select(
                'snapshot_id, league_id, snapshot_date, owner_id, owner, roster_id, team_name, dynasty_overall_value, dynasty_overall_rank, dynasty_qb_value, dynasty_qb_rank, dynasty_rb_value, dynasty_rb_rank, dynasty_wr_value, dynasty_wr_rank, dynasty_te_value, dynasty_te_rank, dynasty_pick_value, dynasty_pick_rank, dynasty_trend_30_day, adjusted_average_age, redraft_overall_value, redraft_overall_rank, redraft_qb_value, redraft_qb_rank, redraft_rb_value, redraft_rb_rank, redraft_wr_value, redraft_wr_rank, redraft_te_value, redraft_te_rank, redraft_trend_30_day, wins, losses, ties, points_scored, ppg_rank, max_points_for_rank'
              )
              .eq('snapshot_id', latestSnapshot.id)
              .order('dynasty_overall_rank', { ascending: true })
          : Promise.resolve({ data: [], error: null }),
        latestSnapshot
          ? fetchAllRows<RosterAssetWithPlayer>((from, to) =>
              supabase
                .from('roster_assets')
                .select(
                  'snapshot_id, owner_id, owner, player_id, occurrence, dynasty_value, redraft_value, overall_rank, position_rank, trend_30_day, starter, tier, player:players(id, sleeper_id, name, position, nfl_team, age, birthday, college, yoe)'
                )
                .eq('snapshot_id', latestSnapshot.id)
                .order('dynasty_value', { ascending: false })
                .range(from, to)
            )
          : Promise.resolve([]),
        checkpointIds.length > 0
          ? fetchAllRows<TurnoverCheckpointAsset>((from, to) =>
              supabase
                .from('roster_assets')
                .select('snapshot_id, owner, player_id, dynasty_value, starter')
                .in('snapshot_id', checkpointIds)
                .order('snapshot_id', { ascending: true })
                .range(from, to)
            )
          : Promise.resolve([]),
      ]);
      if (latestTeamsRes.error) throw new Error(latestTeamsRes.error.message);
      latestTeamSnapshots = (latestTeamsRes.data ?? []) as TeamSnapshot[];
      latestRosterAssets = assets;
      checkpointAssets = turnoverAssets;

      const ownerSet = new Set<string>();
      const teamNameByOwner: Record<string, string> = {};
      for (const row of teamHistory) {
        ownerSet.add(row.owner);
      }
      for (const row of latestTeamSnapshots) {
        ownerSet.add(row.owner);
        teamNameByOwner[row.owner] = row.team_name;
      }

      const owners = [...ownerSet].sort((a, b) => a.localeCompare(b));

      // Compute Ship of Theseus turnover reports (All-Time Origin + Selected Season) on the server
      const playersById = new Map<number, TurnoverPlayerMeta>(
        allPlayersRes.map((p) => [p.id, p])
      );
      const leaguesBySeasonAsc = [...leagues].sort((a, b) => a.season - b.season);
      const earliestLeague = leaguesBySeasonAsc[0];
      const latestLeague = leaguesBySeasonAsc[leaguesBySeasonAsc.length - 1];
      const prodByLeague = (leagueId: number) =>
        allPlayerProduction.filter((r) => r.league_id === leagueId);

      const allTimeTurnover =
        earliestLeague && latestLeague
          ? computeShipOfTheseusReport({
              checkpoints: checkpointSnapshots,
              assets: checkpointAssets,
              playersById,
              teamNameByOwner,
              baselineSeasonProduction: prodByLeague(earliestLeague.id),
              currentSeasonProduction: prodByLeague(latestLeague.id),
              baselineSeason: earliestLeague.season,
              currentSeason: latestLeague.season,
            })
          : null;

      const activeTargetLeague =
        leagues.find((l) => l.id === latestLeagueId) ?? latestLeague ?? null;
      const seasonCheckpoints = activeTargetLeague
        ? checkpointSnapshots.filter((s) => s.league_id === activeTargetLeague.id)
        : [];
      const seasonCheckpointIdSet = new Set(seasonCheckpoints.map((s) => s.id));
      const seasonTurnover =
        activeTargetLeague && seasonCheckpoints.length > 0
          ? computeShipOfTheseusReport({
              checkpoints: seasonCheckpoints,
              assets: checkpointAssets.filter((a) => seasonCheckpointIdSet.has(a.snapshot_id)),
              playersById,
              teamNameByOwner,
              baselineSeasonProduction: prodByLeague(activeTargetLeague.id),
              currentSeasonProduction: prodByLeague(activeTargetLeague.id),
              baselineSeason: activeTargetLeague.season,
              currentSeason: activeTargetLeague.season,
            })
          : null;

      // Compute CHESSIE's Alpha (Start/Sit Alpha) per season + All-Time on the server
      const sleeperSeasonMeta = (sleeperSeasonsRes.data ?? []) as Array<{
        league_id: number;
        season: number;
        last_scored_week: number | null;
        roster_positions: string[] | null;
      }>;
      const chessiesSeasonReports = sleeperSeasonMeta
        .map((meta) => {
          const seasonMatchups = allSleeperMatchups.filter(
            (m) => Number(m.league_id) === Number(meta.league_id)
          );
          const seasonPlayers = allSleeperMatchupPlayers.filter(
            (p) => Number(p.league_id) === Number(meta.league_id)
          );
          return computeChessiesSeasonReport({
            season: Number(meta.season),
            rosterPositions: meta.roster_positions ?? [
              'QB',
              'RB',
              'RB',
              'WR',
              'WR',
              'WR',
              'TE',
              'FLEX',
              'FLEX',
              'SUPER_FLEX',
            ],
            lastScoredWeek: Number(meta.last_scored_week ?? 17),
            matchups: seasonMatchups,
            players: seasonPlayers,
            teamNameByOwner,
          });
        })
        .filter((r): r is NonNullable<typeof r> => r !== null);

      const chessiesAlpha = buildChessiesAlphaPayload(chessiesSeasonReports);

      metric('dashboard.query.loaded', 1, {
        outcome: 'success',
        season: String(selectedSeason),
      });

      return {
        leagues,
        selectedSeason,
        latestSnapshot,
        ingestionHealth,
        latestTeamSnapshots,
        teamHistory,
        attributionRows,
        playerTenures,
        sleeperTrades,
        sleeperProduction,
        sleeperPlayerProduction,
        latestRosterAssets,
        rosterTurnover: {
          allTime: allTimeTurnover,
          season: seasonTurnover,
        },
        chessiesAlpha,
        owners,
        teamNameByOwner,
      };
    } catch (error) {
      metric('dashboard.query.loaded', 1, { outcome: 'error' });
      throw error;
    } finally {
      metric('dashboard.query.duration_ms', performance.now() - startedAt);
    }
  }
);
