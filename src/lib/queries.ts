import { cache } from 'react';
import { unstable_cache } from 'next/cache';
import { metric } from '@vercel/functions';
import {
  buildAttributionMoveDetails,
  computeShipOfTheseusReport,
  findPickAllocationSnapshotIds,
  findSystemPickGlitchSnapshotIds,
  type AttributionDraftInput,
  type AttributionSleeperTxInput,
  type AttributionSnapshotAssetInput,
  type AttributionTenureInput,
  type TurnoverCheckpointAsset,
  type TurnoverPlayerMeta,
  type TurnoverSnapshotRef,
} from './analytics';
import {
  CACHE_TAGS,
  CHROME_CACHE_REVALIDATE_SECONDS,
  DASHBOARD_CACHE_REVALIDATE_SECONDS,
  normalizeSeasonCacheKey,
} from './cache';
import {
  buildChessiesAlphaPayload,
  computeChessiesSeasonReport,
  type ChessiesMatchupInput,
  type ChessiesPlayerInput,
} from './chessies-alpha';
import { evaluateIngestionHealth } from './health';
import {
  computeInjuryImpactPayload,
  type InjuryMatchupPlayerInput,
  type OfficialInjuryInput,
  type PreseasonPlayerRankInput,
  type StartupDraftPickInput,
} from './injury-impact';
import {
  attachTopScoreLineups,
  buildLeagueHistoryPayload,
  type HistoryBracketInput,
  type HistoryDraftInput,
  type HistoryDraftPickInput,
  type HistoryManagerInput,
  type HistoryMatchupInput,
  type HistoryMatchupStarterInput,
  type HistorySeasonInput,
} from './league-history';
import {
  getSupabaseAdminClientIfConfigured,
  getSupabasePublicClient,
} from './supabase';
import { isExcludedTradeTransactionId } from './sleeper-trades';
import type {
  AttributionMoveDayDetail,
  ChessiesAlphaPayload,
  DailyAttributionRow,
  DashboardChromeData,
  IngestionRunSummary,
  InjuryImpactPayload,
  League,
  LeagueHistoryPayload,
  PlayerTenureRow,
  RosterAssetWithPlayer,
  RosterTurnoverPayload,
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

const getCachedDashboardChrome = unstable_cache(
  async (seasonKey: string): Promise<DashboardChromeData> => {
    const supabase = getSupabasePublicClient();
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
        targetLeagueIds: [],
        latestLeagueId: null,
        latestSnapshot: null,
        ingestionHealth: evaluateIngestionHealth(null, null),
        latestTeamSnapshots: [],
        owners: [],
        teamNameByOwner: {},
      };
    }

    let selectedSeason: number | 'all' = leagues[0].season;
    let targetLeagueIds: number[] = [leagues[0].id];

    if (seasonKey === 'all') {
      selectedSeason = 'all';
      targetLeagueIds = leagues.map((l) => l.id);
    } else if (seasonKey !== 'default') {
      const parsed = Number(seasonKey);
      const match = leagues.find((l) => l.season === parsed);
      if (match) {
        selectedSeason = match.season;
        targetLeagueIds = [match.id];
      }
    }

    const latestLeagueId = targetLeagueIds[0] ?? null;
    const adminSupabase = getSupabaseAdminClientIfConfigured();

    const [latestSnapRes, latestGlobalSnapRes, latestRunRes] = await Promise.all([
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
    ]);

    if (latestSnapRes.error) throw new Error(latestSnapRes.error.message);

    const latestSnapshot = (latestSnapRes.data ?? null) as SnapshotSummary | null;
    const latestGlobalSnapshot = (latestGlobalSnapRes.data ?? null) as {
      snapshot_date: string;
      captured_at: string;
    } | null;
    const latestRun = (latestRunRes.data ?? null) as IngestionRunSummary | null;
    const ingestionHealth = evaluateIngestionHealth(latestGlobalSnapshot, latestRun);

    let latestTeamSnapshots: TeamSnapshot[] = [];
    if (latestSnapshot) {
      const { data: teamsData, error: teamsErr } = await supabase
        .from('team_snapshots')
        .select(
          'snapshot_id, league_id, snapshot_date, owner_id, owner, roster_id, team_name, dynasty_overall_value, dynasty_overall_rank, dynasty_qb_value, dynasty_qb_rank, dynasty_rb_value, dynasty_rb_rank, dynasty_wr_value, dynasty_wr_rank, dynasty_te_value, dynasty_te_rank, dynasty_pick_value, dynasty_pick_rank, dynasty_trend_30_day, adjusted_average_age, redraft_overall_value, redraft_overall_rank, redraft_qb_value, redraft_qb_rank, redraft_rb_value, redraft_rb_rank, redraft_wr_value, redraft_wr_rank, redraft_te_value, redraft_te_rank, redraft_trend_30_day, wins, losses, ties, points_scored, ppg_rank, max_points_for_rank'
        )
        .eq('snapshot_id', latestSnapshot.id)
        .order('dynasty_overall_rank', { ascending: true });

      if (teamsErr) throw new Error(teamsErr.message);
      latestTeamSnapshots = (teamsData ?? []) as TeamSnapshot[];
    }

    const ownerSet = new Set<string>();
    const teamNameByOwner: Record<string, string> = {};
    for (const row of latestTeamSnapshots) {
      ownerSet.add(row.owner);
      teamNameByOwner[row.owner] = row.team_name;
    }

    const owners = [...ownerSet].sort((a, b) => a.localeCompare(b));

    return {
      leagues,
      selectedSeason,
      targetLeagueIds,
      latestLeagueId,
      latestSnapshot,
      ingestionHealth,
      latestTeamSnapshots,
      owners,
      teamNameByOwner,
    };
  },
  ['dashboard-chrome-v1'],
  {
    revalidate: CHROME_CACHE_REVALIDATE_SECONDS,
    tags: [CACHE_TAGS.ALL, CACHE_TAGS.DAILY, CACHE_TAGS.WEEKLY, CACHE_TAGS.CHROME],
  }
);

/**
 * Lightweight shared dashboard chrome loader (leagues, health banner, latest snapshot,
 * and 12 latest team snapshots for the KPI ribbon).
 * Backed by cross-request Data Cache + per-request React.cache() deduplication.
 */
export const getDashboardChrome = cache(
  async (seasonParam?: string): Promise<DashboardChromeData> => {
    const startedAt = performance.now();
    const seasonKey = normalizeSeasonCacheKey(seasonParam);
    try {
      const data = await getCachedDashboardChrome(seasonKey);
      metric('dashboard.chrome.loaded', 1, {
        outcome: 'success',
        season: String(data.selectedSeason),
      });
      return data;
    } catch (error) {
      metric('dashboard.chrome.loaded', 1, { outcome: 'error' });
      throw error;
    } finally {
      metric('dashboard.chrome.duration_ms', performance.now() - startedAt);
    }
  }
);

const getCachedTrendsHistory = unstable_cache(
  async (leagueIdsKey: string): Promise<TeamHistoryPoint[]> => {
    const leagueIds = leagueIdsKey
      .split(',')
      .map(Number)
      .filter((n) => Number.isFinite(n));
    if (leagueIds.length === 0) return [];

    const supabase = getSupabasePublicClient();
    return fetchAllRows<TeamHistoryPoint>((from, to) =>
      supabase
        .from('team_snapshots')
        .select(
          'snapshot_id, league_id, snapshot_date, owner, dynasty_overall_value, redraft_overall_value'
        )
        .in('league_id', leagueIds)
        .order('snapshot_date', { ascending: true })
        .order('snapshot_id', { ascending: true })
        .order('owner', { ascending: true })
        .range(from, to)
    );
  },
  ['dashboard-trends-history-v2'],
  {
    revalidate: DASHBOARD_CACHE_REVALIDATE_SECONDS,
    tags: [CACHE_TAGS.ALL, CACHE_TAGS.DAILY, CACHE_TAGS.TRENDS],
  }
);

/**
 * Value Trends subpage data (chrome + daily team value history).
 */
export async function getTrendsPageData(seasonParam?: string): Promise<{
  chrome: DashboardChromeData;
  teamHistory: TeamHistoryPoint[];
}> {
  const startedAt = performance.now();
  const chrome = await getDashboardChrome(seasonParam);

  if (chrome.targetLeagueIds.length === 0) {
    return { chrome, teamHistory: [] };
  }

  try {
    const leagueIdsKey = [...chrome.targetLeagueIds].sort((a, b) => a - b).join(',');
    const teamHistory = await getCachedTrendsHistory(leagueIdsKey);

    // Include any historical owner not present in the latest snapshot
    const ownerSet = new Set(chrome.owners);
    for (const row of teamHistory) ownerSet.add(row.owner);
    const mergedChrome: DashboardChromeData = {
      ...chrome,
      owners: [...ownerSet].sort((a, b) => a.localeCompare(b)),
    };

    metric('dashboard.page.loaded', 1, { page: 'trends', outcome: 'success' });
    return { chrome: mergedChrome, teamHistory };
  } catch (error) {
    metric('dashboard.page.loaded', 1, { page: 'trends', outcome: 'error' });
    throw error;
  } finally {
    metric('dashboard.page.duration_ms', performance.now() - startedAt, { page: 'trends' });
  }
}

const getCachedAttributionData = unstable_cache(
  async (
    leagueIdsKey: string
  ): Promise<{
    attributionRows: DailyAttributionRow[];
    moveDetails: Record<string, AttributionMoveDayDetail>;
  }> => {
    const leagueIds = leagueIdsKey
      .split(',')
      .map(Number)
      .filter((n) => Number.isFinite(n));
    if (leagueIds.length === 0) {
      return { attributionRows: [], moveDetails: {} };
    }

    const supabase = getSupabasePublicClient();
    const [
      attributionRows,
      snapshotsRes,
      tradesRes,
      rawTenures,
      draftsRes,
      draftPicksRes,
      waiverTxsRes,
      managersRes,
      playersRes,
    ] = await Promise.all([
      fetchAllRows<DailyAttributionRow>((from, to) =>
        supabase
          .from('daily_value_attribution')
          .select(
            'league_id, snapshot_id, snapshot_date, owner, retained_asset_repricing, additions_value, departures_value, net_roster_change, reported_value_change'
          )
          .in('league_id', leagueIds)
          .order('snapshot_date', { ascending: true })
          .order('snapshot_id', { ascending: true })
          .order('owner', { ascending: true })
          .range(from, to)
      ),
      supabase
        .from('snapshots')
        .select('id, league_id, snapshot_date, captured_at')
        .order('snapshot_date', { ascending: true })
        .order('captured_at', { ascending: true })
        .order('id', { ascending: true }),
      supabase
        .from('sleeper_trades')
        .select(
          'id, transaction_id, league_id, season, week, traded_at, trade_date, roster_ids, has_picks, sides'
        )
        .order('traded_at', { ascending: false }),
      fetchAllRows<{
        owner: string;
        start_snapshot_id: number;
        end_snapshot_id: number;
        start_value: number;
        end_value: number;
        player:
          | { name: string; position: string; nfl_team: string | null }
          | Array<{ name: string; position: string; nfl_team: string | null }>
          | null;
      }>((from, to) =>
        supabase
          .from('player_tenures')
          .select(
            'owner, start_snapshot_id, end_snapshot_id, start_value, end_value, player:players(name, position, nfl_team)'
          )
          .order('id', { ascending: true })
          .range(from, to)
      ),
      supabase
        .from('sleeper_drafts')
        .select('draft_id, season, rounds, status, start_time')
        .eq('status', 'complete')
        .lte('rounds', 6),
      supabase
        .from('sleeper_draft_picks')
        .select('draft_id, owner, round, draft_slot, player_name, position')
        .order('pick_no', { ascending: true }),
      fetchAllRows<{
        transaction_id: string;
        season: number;
        type: string;
        status_updated_at: string | null;
        created_at: string | null;
        adds: Record<string, number> | null;
        drops: Record<string, number> | null;
      }>((from, to) =>
        supabase
          .from('sleeper_transactions')
          .select('transaction_id, season, type, status_updated_at, created_at, adds, drops')
          .eq('status', 'complete')
          .in('type', ['waiver', 'free_agent', 'commissioner'])
          .order('status_updated_at', { ascending: true })
          .range(from, to)
      ),
      supabase
        .from('sleeper_league_managers')
        .select('season, roster_id, display_name, username'),
      fetchAllRows<{
        sleeper_id: string | null;
        name: string;
        position: string;
        nfl_team: string | null;
      }>((from, to) =>
        supabase
          .from('players')
          .select('sleeper_id, name, position, nfl_team')
          .not('sleeper_id', 'is', null)
          .order('id', { ascending: true })
          .range(from, to)
      ),
    ]);

    if (snapshotsRes.error) throw new Error(snapshotsRes.error.message);
    if (tradesRes.error) throw new Error(tradesRes.error.message);
    if (draftsRes.error) throw new Error(draftsRes.error.message);
    if (draftPicksRes.error) throw new Error(draftPicksRes.error.message);
    if (managersRes.error) throw new Error(managersRes.error.message);

    // Build latest snapshot per date to match ingest.ts's exact prior-day snapshot lookup
    const latestSnapByDate = new Map<string, { id: number; snapshot_date: string }>();
    for (const s of snapshotsRes.data ?? []) {
      latestSnapByDate.set(String(s.snapshot_date), {
        id: Number(s.id),
        snapshot_date: String(s.snapshot_date),
      });
    }
    const orderedDateSnaps = [...latestSnapByDate.values()].sort((a, b) =>
      a.snapshot_date.localeCompare(b.snapshot_date)
    );

    const glitchIds = findSystemPickGlitchSnapshotIds(attributionRows);
    const pickAllocationSnapshotIds = findPickAllocationSnapshotIds(attributionRows);

    // Build move details for every real non-zero move day so any season/window filter has full breakdowns
    const allRealMoveDays = attributionRows.filter(
      (r) =>
        !glitchIds.has(r.snapshot_id) &&
        (r.additions_value !== 0 || r.departures_value !== 0 || r.net_roster_change !== 0)
    );

    const prevSnapshotByCurrId = new Map<number, { id: number; snapshot_date: string }>();
    const neededSnapIds = new Set<number>();
    for (const day of allRealMoveDays) {
      neededSnapIds.add(day.snapshot_id);
      let prev: { id: number; snapshot_date: string } | null = null;
      for (const ds of orderedDateSnaps) {
        if (ds.snapshot_date < day.snapshot_date) {
          prev = ds;
        } else {
          break;
        }
      }
      if (prev) {
        prevSnapshotByCurrId.set(day.snapshot_id, prev);
        neededSnapIds.add(prev.id);
      }
    }

    let snapshotAssets: AttributionSnapshotAssetInput[] = [];
    if (neededSnapIds.size > 0) {
      const snapIdList = [...neededSnapIds].sort((a, b) => a - b);
      const rawAssets = await fetchAllRows<{
        snapshot_id: number;
        owner: string;
        player_id: number;
        occurrence: number;
        dynasty_value: number;
        player:
          | { name: string; position: string; nfl_team: string | null }
          | Array<{ name: string; position: string; nfl_team: string | null }>
          | null;
      }>((from, to) =>
        supabase
          .from('roster_assets')
          .select(
            'snapshot_id, owner, player_id, occurrence, dynasty_value, player:players(name, position, nfl_team)'
          )
          .in('snapshot_id', snapIdList)
          .order('snapshot_id', { ascending: true })
          .order('owner', { ascending: true })
          .order('player_id', { ascending: true })
          .order('occurrence', { ascending: true })
          .range(from, to)
      );

      snapshotAssets = rawAssets.map((a) => {
        const p = Array.isArray(a.player) ? a.player[0] ?? null : a.player;
        return {
          snapshot_id: Number(a.snapshot_id),
          owner: a.owner,
          player_id: Number(a.player_id),
          occurrence: Number(a.occurrence),
          dynasty_value: Number(a.dynasty_value ?? 0),
          name: p?.name ?? `Player #${a.player_id}`,
          position: p?.position ?? '—',
          nfl_team: p?.nfl_team ?? null,
        };
      });
    }

    const tenures: AttributionTenureInput[] = rawTenures.map((t) => {
      const p = Array.isArray(t.player) ? t.player[0] ?? null : t.player;
      return {
        owner: t.owner,
        start_snapshot_id: Number(t.start_snapshot_id),
        end_snapshot_id: Number(t.end_snapshot_id),
        start_value: Number(t.start_value ?? 0),
        end_value: Number(t.end_value ?? 0),
        name: p?.name ?? 'Unknown Player',
        position: p?.position ?? '—',
        nfl_team: p?.nfl_team ?? null,
      };
    });

    const picksByDraftId = new Map<string, AttributionDraftInput['picks']>();
    for (const dp of draftPicksRes.data ?? []) {
      const did = String(dp.draft_id);
      const list = picksByDraftId.get(did) ?? [];
      list.push({
        owner: String(dp.owner ?? ''),
        round: Number(dp.round ?? 0),
        draft_slot: Number(dp.draft_slot ?? 0),
        player_name: String(dp.player_name ?? ''),
        position: String(dp.position ?? '—'),
      });
      picksByDraftId.set(did, list);
    }

    const drafts: AttributionDraftInput[] = (draftsRes.data ?? []).map((d) => ({
      draft_id: String(d.draft_id),
      season: Number(d.season ?? 0),
      rounds: Number(d.rounds ?? 0),
      start_date: d.start_time ? String(d.start_time).slice(0, 10) : null,
      picks: picksByDraftId.get(String(d.draft_id)) ?? [],
    }));

    const ownerBySeasonRoster = new Map<string, string>();
    for (const m of managersRes.data ?? []) {
      const owner = String(m.display_name || m.username || '');
      if (owner) ownerBySeasonRoster.set(`${m.season}:${m.roster_id}`, owner);
    }

    const playerBySleeperId = new Map<
      string,
      { name: string; position: string; nflTeam: string | null }
    >();
    for (const p of playersRes) {
      if (!p.sleeper_id) continue;
      playerBySleeperId.set(String(p.sleeper_id), {
        name: p.name,
        position: p.position || '—',
        nflTeam: p.nfl_team ?? null,
      });
    }

    const waiverTransactions: AttributionSleeperTxInput[] = [];
    for (const tx of waiverTxsRes) {
      const ts = tx.status_updated_at || tx.created_at;
      if (!ts) continue;
      const txDate = String(ts).slice(0, 10);
      const addedByOwner = new Map<
        string,
        Array<{ name: string; position: string; nflTeam: string | null }>
      >();
      const droppedByOwner = new Map<
        string,
        Array<{ name: string; position: string; nflTeam: string | null }>
      >();

      for (const [sid, rosterId] of Object.entries(tx.adds ?? {})) {
        const owner = ownerBySeasonRoster.get(`${tx.season}:${rosterId}`);
        if (!owner) continue;
        const p = playerBySleeperId.get(sid) ?? {
          name: `Player ${sid}`,
          position: '—',
          nflTeam: null,
        };
        const list = addedByOwner.get(owner) ?? [];
        list.push(p);
        addedByOwner.set(owner, list);
      }

      for (const [sid, rosterId] of Object.entries(tx.drops ?? {})) {
        const owner = ownerBySeasonRoster.get(`${tx.season}:${rosterId}`);
        if (!owner) continue;
        const p = playerBySleeperId.get(sid) ?? {
          name: `Player ${sid}`,
          position: '—',
          nflTeam: null,
        };
        const list = droppedByOwner.get(owner) ?? [];
        list.push(p);
        droppedByOwner.set(owner, list);
      }

      const ownersInTx = new Set([...addedByOwner.keys(), ...droppedByOwner.keys()]);
      for (const owner of ownersInTx) {
        waiverTransactions.push({
          transaction_id: tx.transaction_id,
          type: tx.type,
          tx_date: txDate,
          owner,
          added: addedByOwner.get(owner) ?? [],
          dropped: droppedByOwner.get(owner) ?? [],
        });
      }
    }

    const moveDetails = buildAttributionMoveDetails({
      moveDays: allRealMoveDays,
      prevSnapshotByCurrId,
      snapshotAssets,
      trades: ((tradesRes.data ?? []) as SleeperTradeRecord[]).filter(
        (t) => !isExcludedTradeTransactionId(t.transaction_id)
      ),
      tenures,
      drafts,
      waiverTransactions,
      pickAllocationSnapshotIds,
    });

    return { attributionRows, moveDetails };
  },
  ['dashboard-attribution-rows-v7'],
  {
    revalidate: DASHBOARD_CACHE_REVALIDATE_SECONDS,
    tags: [CACHE_TAGS.ALL, CACHE_TAGS.DAILY, CACHE_TAGS.ATTRIBUTION],
  }
);

/**
 * Attribution subpage data (chrome + daily_value_attribution rows + top move day diffs).
 */
export async function getAttributionPageData(seasonParam?: string): Promise<{
  chrome: DashboardChromeData;
  attributionRows: DailyAttributionRow[];
  moveDetails: Record<string, AttributionMoveDayDetail>;
}> {
  const startedAt = performance.now();
  const chrome = await getDashboardChrome(seasonParam);

  if (chrome.targetLeagueIds.length === 0) {
    return { chrome, attributionRows: [], moveDetails: {} };
  }

  try {
    const leagueIdsKey = [...chrome.targetLeagueIds].sort((a, b) => a - b).join(',');
    const { attributionRows, moveDetails } = await getCachedAttributionData(leagueIdsKey);

    metric('dashboard.page.loaded', 1, { page: 'attribution', outcome: 'success' });
    return { chrome, attributionRows, moveDetails };
  } catch (error) {
    metric('dashboard.page.loaded', 1, { page: 'attribution', outcome: 'error' });
    throw error;
  } finally {
    metric('dashboard.page.duration_ms', performance.now() - startedAt, { page: 'attribution' });
  }
}

const getCachedTradesData = unstable_cache(
  async (): Promise<{
    playerTenures: PlayerTenureRow[];
    sleeperTrades: SleeperTradeRecord[];
    snapRangeByLeague: Record<number, { minSnap: number; maxSnap: number }>;
  }> => {
    const supabase = getSupabasePublicClient();
    const [playerTenures, sleeperTradesRes, snapshotsRes] = await Promise.all([
      fetchAllRows<PlayerTenureRow>((from, to) =>
        supabase
          .from('player_tenures')
          .select(
            'id, player_id, tenure_index, owner, team_name, tenure_start, tenure_end, start_snapshot_id, end_snapshot_id, start_value, end_value, start_rank, end_rank, value_change, pct_change, days, snapshots_count, is_direct_trade, next_owner, next_end_value, trade_alpha, player:players(id, name, position, nfl_team)'
          )
          .order('value_change', { ascending: false })
          .order('id', { ascending: true })
          .range(from, to)
      ),
      supabase
        .from('sleeper_trades')
        .select(
          'id, transaction_id, league_id, season, week, traded_at, trade_date, roster_ids, has_picks, sides'
        )
        .order('traded_at', { ascending: false }),
      supabase.from('snapshots').select('id, league_id'),
    ]);

    if (sleeperTradesRes.error) throw new Error(sleeperTradesRes.error.message);
    if (snapshotsRes.error) throw new Error(snapshotsRes.error.message);

    const snapRangeByLeague: Record<number, { minSnap: number; maxSnap: number }> = {};
    for (const s of snapshotsRes.data ?? []) {
      const lid = Number(s.league_id);
      const sid = Number(s.id);
      const existing = snapRangeByLeague[lid];
      if (!existing) {
        snapRangeByLeague[lid] = { minSnap: sid, maxSnap: sid };
      } else {
        if (sid < existing.minSnap) existing.minSnap = sid;
        if (sid > existing.maxSnap) existing.maxSnap = sid;
      }
    }

    return {
      playerTenures,
      sleeperTrades: ((sleeperTradesRes.data ?? []) as SleeperTradeRecord[]).filter(
        (t) => !isExcludedTradeTransactionId(t.transaction_id)
      ),
      snapRangeByLeague,
    };
  },
  ['dashboard-trades-v3'],
  {
    revalidate: DASHBOARD_CACHE_REVALIDATE_SECONDS,
    tags: [CACHE_TAGS.ALL, CACHE_TAGS.DAILY, CACHE_TAGS.TRADES],
  }
);

/**
 * Tenures & Trades subpage data (cached across seasons, filtered to selected season).
 */
export async function getTradesPageData(seasonParam?: string): Promise<{
  chrome: DashboardChromeData;
  playerTenures: PlayerTenureRow[];
  sleeperTrades: SleeperTradeRecord[];
}> {
  const startedAt = performance.now();

  try {
    const [chrome, tradesData] = await Promise.all([
      getDashboardChrome(seasonParam),
      getCachedTradesData(),
    ]);

    let playerTenures = tradesData.playerTenures;
    let sleeperTrades = tradesData.sleeperTrades;

    if (chrome.selectedSeason !== 'all') {
      const targetSeason = chrome.selectedSeason;
      sleeperTrades = sleeperTrades.filter((tr) => Number(tr.season) === targetSeason);

      const leagueRanges = chrome.targetLeagueIds
        .map((lid) => tradesData.snapRangeByLeague[lid])
        .filter((r): r is { minSnap: number; maxSnap: number } => Boolean(r));

      if (leagueRanges.length > 0) {
        const minSnap = Math.min(...leagueRanges.map((r) => r.minSnap));
        const maxSnap = Math.max(...leagueRanges.map((r) => r.maxSnap));
        playerTenures = playerTenures.filter(
          (t) => t.end_snapshot_id >= minSnap && t.start_snapshot_id <= maxSnap
        );
      }
    }

    metric('dashboard.page.loaded', 1, { page: 'trades', outcome: 'success' });
    return {
      chrome,
      playerTenures,
      sleeperTrades,
    };
  } catch (error) {
    metric('dashboard.page.loaded', 1, { page: 'trades', outcome: 'error' });
    throw error;
  } finally {
    metric('dashboard.page.duration_ms', performance.now() - startedAt, { page: 'trades' });
  }
}

const getCachedTurnoverPayload = unstable_cache(
  async (seasonKey: string): Promise<RosterTurnoverPayload> => {
    const supabase = getSupabasePublicClient();
    const [chrome, allSnapshotsRes, allPlayers, allPlayerProduction] = await Promise.all([
      getCachedDashboardChrome(seasonKey),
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
      fetchAllRows<SleeperPlayerProductionRow>((from, to) =>
        supabase
          .from('sleeper_player_production')
          .select(
            'league_id, season, last_scored_week, roster_id, owner, team_name, sleeper_player_id, player_name, position, nfl_team, starts, starter_points, bench_points, total_roster_points, max_week_points'
          )
          .order('starter_points', { ascending: false })
          .order('league_id', { ascending: true })
          .order('roster_id', { ascending: true })
          .order('sleeper_player_id', { ascending: true })
          .range(from, to)
      ),
    ]);

    if (allSnapshotsRes.error) throw new Error(allSnapshotsRes.error.message);

    const allSnapshots = (allSnapshotsRes.data ?? []) as TurnoverSnapshotRef[];
    const checkpointIdSet = new Set<number>();
    const firstByLeague = new Map<number, number>();
    const firstInSeasonByLeague = new Map<number, number>();
    const lastByLeagueMonth = new Map<string, number>();

    const seasonByLeagueId = new Map<number, number>(
      chrome.leagues.map((l) => [l.id, l.season])
    );

    for (const s of allSnapshots) {
      if (!firstByLeague.has(s.league_id)) firstByLeague.set(s.league_id, s.id);
      const leagueSeason = seasonByLeagueId.get(s.league_id);
      if (
        leagueSeason !== undefined &&
        !firstInSeasonByLeague.has(s.league_id) &&
        s.snapshot_date >= `${leagueSeason}-09-01`
      ) {
        firstInSeasonByLeague.set(s.league_id, s.id);
      }
      lastByLeagueMonth.set(`${s.league_id}:${s.snapshot_date.slice(0, 7)}`, s.id);
    }
    for (const id of firstByLeague.values()) checkpointIdSet.add(id);
    for (const id of firstInSeasonByLeague.values()) checkpointIdSet.add(id);
    for (const id of lastByLeagueMonth.values()) checkpointIdSet.add(id);
    if (chrome.latestSnapshot) checkpointIdSet.add(chrome.latestSnapshot.id);

    const checkpointIds = [...checkpointIdSet];
    const checkpointSnapshots = allSnapshots.filter((s) => checkpointIdSet.has(s.id));

    const checkpointAssets =
      checkpointIds.length > 0
        ? await fetchAllRows<TurnoverCheckpointAsset>((from, to) =>
            supabase
              .from('roster_assets')
              .select('snapshot_id, owner, player_id, dynasty_value, starter')
              .in('snapshot_id', checkpointIds)
              .order('snapshot_id', { ascending: true })
              .order('owner', { ascending: true })
              .order('player_id', { ascending: true })
              .order('occurrence', { ascending: true })
              .range(from, to)
          )
        : [];

    const playersById = new Map<number, TurnoverPlayerMeta>(allPlayers.map((p) => [p.id, p]));
    const leaguesBySeasonAsc = [...chrome.leagues].sort((a, b) => a.season - b.season);
    const earliestLeague = leaguesBySeasonAsc[0];
    const latestLeague = leaguesBySeasonAsc[leaguesBySeasonAsc.length - 1];
    const prodByLeague = (leagueId: number) =>
      allPlayerProduction.filter((r) => r.league_id === leagueId);

    const allTime =
      earliestLeague && latestLeague
        ? computeShipOfTheseusReport({
            checkpoints: checkpointSnapshots,
            assets: checkpointAssets,
            playersById,
            teamNameByOwner: chrome.teamNameByOwner,
            baselineSeasonProduction: prodByLeague(earliestLeague.id),
            currentSeasonProduction: prodByLeague(latestLeague.id),
            baselineSeason: earliestLeague.season,
            currentSeason: latestLeague.season,
          })
        : null;

    const activeTargetLeague =
      chrome.leagues.find((l) => l.id === chrome.latestLeagueId) ?? latestLeague ?? null;
    // Align single-season turnover to NFL season kickoff (Sep 1+), falling back to
    // league creation during the offseason before September snapshots exist.
    const kickoffCutoff = activeTargetLeague ? `${activeTargetLeague.season}-09-01` : null;
    const allLeagueCheckpoints = activeTargetLeague
      ? checkpointSnapshots.filter((s) => s.league_id === activeTargetLeague.id)
      : [];
    const inSeasonCheckpoints =
      kickoffCutoff && allLeagueCheckpoints.some((s) => s.snapshot_date >= kickoffCutoff)
        ? allLeagueCheckpoints.filter((s) => s.snapshot_date >= kickoffCutoff)
        : allLeagueCheckpoints;
    const seasonCheckpoints = inSeasonCheckpoints;
    const seasonCheckpointIdSet = new Set(seasonCheckpoints.map((s) => s.id));
    const season =
      activeTargetLeague && seasonCheckpoints.length > 0
        ? computeShipOfTheseusReport({
            checkpoints: seasonCheckpoints,
            assets: checkpointAssets.filter((a) => seasonCheckpointIdSet.has(a.snapshot_id)),
            playersById,
            teamNameByOwner: chrome.teamNameByOwner,
            baselineSeasonProduction: prodByLeague(activeTargetLeague.id),
            currentSeasonProduction: prodByLeague(activeTargetLeague.id),
            baselineSeason: activeTargetLeague.season,
            currentSeason: activeTargetLeague.season,
          })
        : null;

    return { allTime, season };
  },
  ['dashboard-turnover-v4'],
  {
    revalidate: DASHBOARD_CACHE_REVALIDATE_SECONDS,
    tags: [CACHE_TAGS.ALL, CACHE_TAGS.DAILY, CACHE_TAGS.TURNOVER],
  }
);

/**
 * Ship of Theseus Roster Turnover subpage data (caches computed report).
 */
export async function getTurnoverPageData(seasonParam?: string): Promise<{
  chrome: DashboardChromeData;
  rosterTurnover: RosterTurnoverPayload;
}> {
  const startedAt = performance.now();
  const seasonKey = normalizeSeasonCacheKey(seasonParam);

  try {
    const [chrome, rosterTurnover] = await Promise.all([
      getDashboardChrome(seasonParam),
      getCachedTurnoverPayload(seasonKey),
    ]);

    metric('dashboard.page.loaded', 1, { page: 'turnover', outcome: 'success' });
    return { chrome, rosterTurnover };
  } catch (error) {
    metric('dashboard.page.loaded', 1, { page: 'turnover', outcome: 'error' });
    throw error;
  } finally {
    metric('dashboard.page.duration_ms', performance.now() - startedAt, { page: 'turnover' });
  }
}

const getCachedChessiesAlphaPayload = unstable_cache(
  async (): Promise<ChessiesAlphaPayload> => {
    const supabase = getSupabasePublicClient();

    const [sleeperSeasonsRes, sleeperManagersRes, allSleeperMatchups, allSleeperMatchupPlayers] =
      await Promise.all([
        supabase
          .from('sleeper_league_seasons')
          .select('league_id, season, last_scored_week, roster_positions')
          .order('season', { ascending: true }),
        supabase
          .from('sleeper_league_managers')
          .select('season, display_name, username, team_name')
          .order('season', { ascending: true }),
        fetchAllRows<ChessiesMatchupInput>((from, to) =>
          supabase
            .from('sleeper_matchups')
            .select(
              'league_id, season, week, is_playoff, roster_id, owner, team_name, opponent_roster_id, opponent_owner, opponent_points, points, result, starters'
            )
            .order('season', { ascending: true })
            .order('league_id', { ascending: true })
            .order('week', { ascending: true })
            .order('roster_id', { ascending: true })
            .range(from, to)
        ),
        fetchAllRows<ChessiesPlayerInput>((from, to) =>
          supabase
            .from('sleeper_matchup_players')
            .select(
              'league_id, season, week, roster_id, owner, sleeper_player_id, player_name, position, nfl_team, is_starter, starter_slot, actual_points, projected_points, projection_source'
            )
            .order('season', { ascending: true })
            .order('league_id', { ascending: true })
            .order('week', { ascending: true })
            .order('roster_id', { ascending: true })
            .order('sleeper_player_id', { ascending: true })
            .range(from, to)
        ),
      ]);

    const teamNameByOwner: Record<string, string> = {};
    for (const m of sleeperManagersRes.data ?? []) {
      const owner = String(m.display_name || m.username || '');
      if (owner && m.team_name) teamNameByOwner[owner] = String(m.team_name);
    }

    const sleeperSeasonMeta = (sleeperSeasonsRes.data ?? []) as Array<{
      league_id: number;
      season: number;
      last_scored_week: number | null;
      roster_positions: string[] | null;
    }>;

    const seasonReports = sleeperSeasonMeta
      .map((meta) =>
        computeChessiesSeasonReport({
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
          matchups: allSleeperMatchups.filter(
            (m) => Number(m.league_id) === Number(meta.league_id)
          ),
          players: allSleeperMatchupPlayers.filter(
            (p) => Number(p.league_id) === Number(meta.league_id)
          ),
          teamNameByOwner,
        })
      )
      .filter((r): r is NonNullable<typeof r> => r !== null);

    return buildChessiesAlphaPayload(seasonReports);
  },
  ['dashboard-chessies-alpha-v4'],
  {
    revalidate: DASHBOARD_CACHE_REVALIDATE_SECONDS,
    tags: [CACHE_TAGS.ALL, CACHE_TAGS.WEEKLY, CACHE_TAGS.CHESSIE],
  }
);

/**
 * CHESSIE's Alpha subpage data (season-independent cached optimizer report).
 */
export async function getChessiesAlphaPageData(seasonParam?: string): Promise<{
  chrome: DashboardChromeData;
  chessiesAlpha: ChessiesAlphaPayload;
}> {
  const startedAt = performance.now();

  try {
    const [chrome, chessiesAlpha] = await Promise.all([
      getDashboardChrome(seasonParam),
      getCachedChessiesAlphaPayload(),
    ]);

    metric('dashboard.page.loaded', 1, { page: 'chessies-alpha', outcome: 'success' });
    return { chrome, chessiesAlpha };
  } catch (error) {
    metric('dashboard.page.loaded', 1, { page: 'chessies-alpha', outcome: 'error' });
    throw error;
  } finally {
    metric('dashboard.page.duration_ms', performance.now() - startedAt, { page: 'chessies-alpha' });
  }
}

const getCachedProductionData = unstable_cache(
  async (leagueIdsKey: string): Promise<{
    sleeperProduction: SleeperProductionRow[];
    sleeperPlayerProduction: SleeperPlayerProductionRow[];
    injuryImpact: InjuryImpactPayload;
  }> => {
    const leagueIds = leagueIdsKey
      .split(',')
      .map(Number)
      .filter((n) => Number.isFinite(n));
    if (leagueIds.length === 0) {
      const emptyReport = {
        seasons: [],
        maxWeekIncluded: 0,
        teams: [],
        topPlayerInjuries: [],
        leagueAvg: {
          missedGames: 0,
          expectedPointsLost: 0,
          adpImpactScore: 0,
          blendedImpactScore: 0,
        },
      };
      return {
        sleeperProduction: [],
        sleeperPlayerProduction: [],
        injuryImpact: { regularSeason: emptyReport, fullSeason: emptyReport },
      };
    }

    const supabase = getSupabasePublicClient();
    const [
      prodRes,
      playerProd,
      rawMatchupPlayers,
      leaguesRes,
      snapshotsRes,
      draftsRes,
      draftPicksRes,
    ] = await Promise.all([
      supabase
        .from('sleeper_team_production')
        .select(
          'league_id, season, last_scored_week, roster_id, owner_id, owner, team_name, total_yards, total_tds, pass_yards, rush_yards, rec_yards, pass_tds, rush_tds, rec_tds'
        )
        .in('league_id', leagueIds)
        .order('season', { ascending: false })
        .order('total_yards', { ascending: false }),
      fetchAllRows<SleeperPlayerProductionRow>((from, to) =>
        supabase
          .from('sleeper_player_production')
          .select(
            'league_id, season, last_scored_week, roster_id, owner, team_name, sleeper_player_id, player_name, position, nfl_team, starts, starter_points, bench_points, total_roster_points, max_week_points'
          )
          .in('league_id', leagueIds)
          .order('season', { ascending: false })
          .order('starter_points', { ascending: false })
          .order('league_id', { ascending: true })
          .order('roster_id', { ascending: true })
          .order('sleeper_player_id', { ascending: true })
          .range(from, to)
      ),
      fetchAllRows<{
        season: number;
        week: number;
        owner: string | null;
        sleeper_player_id: string;
        player_name: string;
        position: string;
        nfl_team: string | null;
        is_starter: boolean;
        actual_points: number | null;
        projected_points: number | null;
        projected_stats: Record<string, unknown> | null;
      }>((from, to) =>
        supabase
          .from('sleeper_matchup_players')
          .select(
            'season, week, owner, sleeper_player_id, player_name, position, nfl_team, is_starter, actual_points, projected_points, projected_stats'
          )
          .in('league_id', leagueIds)
          .in('position', ['QB', 'RB', 'WR', 'TE'])
          .order('season', { ascending: true })
          .order('week', { ascending: true })
          .order('id', { ascending: true })
          .range(from, to)
      ),
      supabase
        .from('leagues')
        .select('id, season')
        .in('id', leagueIds),
      supabase
        .from('snapshots')
        .select('id, league_id, snapshot_date')
        .in('league_id', leagueIds)
        .order('snapshot_date', { ascending: true })
        .order('id', { ascending: true }),
      supabase
        .from('sleeper_drafts')
        .select('draft_id, season, rounds')
        .in('league_id', leagueIds)
        .gte('rounds', 15),
      supabase
        .from('sleeper_draft_picks')
        .select('draft_id, season, pick_no, sleeper_player_id')
        .in('league_id', leagueIds)
        .order('pick_no', { ascending: true }),
    ]);

    if (prodRes.error) throw new Error(prodRes.error.message);
    if (leaguesRes.error) throw new Error(leaguesRes.error.message);
    if (snapshotsRes.error) throw new Error(snapshotsRes.error.message);
    if (draftsRes.error) throw new Error(draftsRes.error.message);
    if (draftPicksRes.error) throw new Error(draftPicksRes.error.message);

    const rawTeamProd = (prodRes.data ?? []) as SleeperProductionRow[];

    // Find the latest POPULATED pre-season snapshot per league (skipping compacted empty snapshots
    // whose roster_assets were pruned, picking the latest snapshot on/before Sep 15 with redraft_value > 0).
    const seasonByLeagueId = new Map<number, number>(
      (leaguesRes.data ?? []).map((l) => [Number(l.id), Number(l.season)])
    );
    const targetSeasons = [...new Set([...seasonByLeagueId.values()])];

    const snapsByLeague = new Map<number, Array<{ id: number; snapshot_date: string }>>();
    for (const s of snapshotsRes.data ?? []) {
      const lid = Number(s.league_id);
      const list = snapsByLeague.get(lid) ?? [];
      list.push({ id: Number(s.id), snapshot_date: String(s.snapshot_date) });
      snapsByLeague.set(lid, list);
    }

    const resolvePreseasonSnapsForLeague = async (
      lid: number
    ): Promise<{ snapId: number; preCampSnapId: number | null; season: number } | null> => {
      const season = seasonByLeagueId.get(lid);
      const snaps = snapsByLeague.get(lid) ?? [];
      if (!season || snaps.length === 0) return null;

      const cutoff = `${season}-09-15`;
      const windowStart = `${season}-07-15`;
      const preCampCutoff = `${season}-08-05`;
      const primaryCandidates = snaps
        .filter((s) => s.snapshot_date >= windowStart && s.snapshot_date <= cutoff)
        .map((s) => s.id);
      const fallbackCandidates = snaps
        .filter((s) => s.snapshot_date <= cutoff)
        .map((s) => s.id);
      const allIds = snaps.map((s) => s.id);

      let snapId: number | null = null;
      for (const candidateIds of [primaryCandidates, fallbackCandidates, allIds]) {
        if (candidateIds.length === 0) continue;
        const { data: hit } = await supabase
          .from('roster_assets')
          .select('snapshot_id')
          .in('snapshot_id', candidateIds)
          .gt('redraft_value', 0)
          .order('snapshot_id', { ascending: false })
          .limit(1);
        if (hit && hit.length > 0 && hit[0].snapshot_id != null) {
          snapId = Number(hit[0].snapshot_id);
          break;
        }
      }
      if (snapId == null) return null;

      // Also locate an earlier pre-training-camp snapshot (on/before Aug 5) so players who suffer
      // a season-ending August training-camp injury (zeroing their late-Aug redraft_value) retain
      // their pre-injury redraft value.
      let preCampSnapId: number | null = null;
      const preCampCandidates = snaps
        .filter((s) => s.snapshot_date <= preCampCutoff && s.id < snapId)
        .map((s) => s.id);
      if (preCampCandidates.length > 0) {
        const { data: preHit } = await supabase
          .from('roster_assets')
          .select('snapshot_id')
          .in('snapshot_id', preCampCandidates)
          .gt('redraft_value', 0)
          .order('snapshot_id', { ascending: false })
          .limit(1);
        if (preHit && preHit.length > 0 && preHit[0].snapshot_id != null) {
          preCampSnapId = Number(preHit[0].snapshot_id);
        }
      }

      return { snapId, preCampSnapId, season };
    };

    const [resolvedPreseasonSnaps, rawOfficialInjuries] = await Promise.all([
      Promise.all(leagueIds.map((lid) => resolvePreseasonSnapsForLeague(lid))),
      targetSeasons.length > 0
        ? fetchAllRows<OfficialInjuryInput>((from, to) =>
            supabase
              .from('nfl_player_injuries')
              .select('season, week, sleeper_player_id, injury_status, primary_injury')
              .in('season', targetSeasons)
              .order('season', { ascending: true })
              .order('week', { ascending: true })
              .order('sleeper_player_id', { ascending: true })
              .range(from, to)
          )
        : Promise.resolve([] as OfficialInjuryInput[]),
    ]);

    const primarySnapIdSet = new Set<number>();
    const preCampSnapIdSet = new Set<number>();
    const seasonBySnapId = new Map<number, number>();
    for (const r of resolvedPreseasonSnaps) {
      if (!r) continue;
      primarySnapIdSet.add(r.snapId);
      seasonBySnapId.set(r.snapId, r.season);
      if (r.preCampSnapId != null) {
        preCampSnapIdSet.add(r.preCampSnapId);
        seasonBySnapId.set(r.preCampSnapId, r.season);
      }
    }
    const allPreseasonSnapIds = [...primarySnapIdSet, ...preCampSnapIdSet];

    const rawPreseasonAssets =
      allPreseasonSnapIds.length > 0
        ? await fetchAllRows<{
            snapshot_id: number;
            redraft_value: number | null;
            dynasty_value: number | null;
            overall_rank: number | null;
            player:
              | { sleeper_id: string | null; position: string | null }
              | Array<{ sleeper_id: string | null; position: string | null }>
              | null;
          }>((from, to) =>
            supabase
              .from('roster_assets')
              .select(
                'snapshot_id, redraft_value, dynasty_value, overall_rank, player:players(sleeper_id, position)'
              )
              .in('snapshot_id', allPreseasonSnapIds)
              .order('snapshot_id', { ascending: true })
              .order('id', { ascending: true })
              .range(from, to)
          )
        : [];

    // Identify players officially injured in Week 1 (IR/PUP/NFI/Out) so training-camp injuries
    // that zeroed out late-August redraft_value can restore their pre-camp redraft_value.
    const wk1InjuredKeys = new Set<string>();
    for (const oi of rawOfficialInjuries) {
      if (oi.week === 1) {
        wk1InjuredKeys.add(`${oi.season}:${oi.sleeper_player_id}`);
      }
    }

    const TRACKED_POS = new Set(['QB', 'RB', 'WR', 'TE']);
    const preCampBySeasonPlayer = new Map<
      string,
      { redraft_value: number; dynasty_value: number; overall_rank: number | null }
    >();
    for (const a of rawPreseasonAssets) {
      const snapId = Number(a.snapshot_id);
      if (!preCampSnapIdSet.has(snapId)) continue;
      const p = Array.isArray(a.player) ? a.player[0] ?? null : a.player;
      const sid = p?.sleeper_id ? String(p.sleeper_id) : null;
      const pos = p?.position ? String(p.position).toUpperCase() : '';
      const season = seasonBySnapId.get(snapId);
      if (!sid || !season || !TRACKED_POS.has(pos)) continue;
      preCampBySeasonPlayer.set(`${season}:${sid}`, {
        redraft_value: Number(a.redraft_value ?? 0),
        dynasty_value: Number(a.dynasty_value ?? 0),
        overall_rank: a.overall_rank != null ? Number(a.overall_rank) : null,
      });
    }

    const preseasonRanks: PreseasonPlayerRankInput[] = [];
    for (const a of rawPreseasonAssets) {
      const snapId = Number(a.snapshot_id);
      if (!primarySnapIdSet.has(snapId)) continue;
      const p = Array.isArray(a.player) ? a.player[0] ?? null : a.player;
      const sid = p?.sleeper_id ? String(p.sleeper_id) : null;
      const pos = p?.position ? String(p.position).toUpperCase() : '';
      const season = seasonBySnapId.get(snapId);
      if (!sid || !season || !TRACKED_POS.has(pos)) continue;

      let redraftValue = Number(a.redraft_value ?? 0);
      let dynastyValue = Number(a.dynasty_value ?? 0);
      let overallRank = a.overall_rank != null ? Number(a.overall_rank) : null;

      const key = `${season}:${sid}`;
      if (redraftValue <= 0 && wk1InjuredKeys.has(key)) {
        const preCamp = preCampBySeasonPlayer.get(key);
        if (preCamp && preCamp.redraft_value > 0) {
          redraftValue = preCamp.redraft_value;
          dynastyValue = Math.max(dynastyValue, preCamp.dynasty_value);
          if (preCamp.overall_rank != null) {
            overallRank =
              overallRank != null
                ? Math.min(overallRank, preCamp.overall_rank)
                : preCamp.overall_rank;
          }
        }
      }

      preseasonRanks.push({
        season,
        sleeper_player_id: sid,
        redraft_value: redraftValue,
        dynasty_value: dynastyValue,
        overall_rank: overallRank,
      });
    }

    const startupDraftIds = new Set((draftsRes.data ?? []).map((d) => String(d.draft_id)));
    const startupPicks: StartupDraftPickInput[] = (draftPicksRes.data ?? [])
      .filter((dp) => startupDraftIds.has(String(dp.draft_id)) && dp.sleeper_player_id)
      .map((dp) => ({
        season: Number(dp.season),
        sleeper_player_id: String(dp.sleeper_player_id),
        pick_no: Number(dp.pick_no),
      }));

    const teamNameByOwner: Record<string, string> = {};
    for (const r of rawTeamProd) {
      const ownerKey = r.owner || r.team_name;
      if (ownerKey && !teamNameByOwner[ownerKey]) {
        teamNameByOwner[ownerKey] = r.team_name;
      }
    }

    const matchupPlayers: InjuryMatchupPlayerInput[] = rawMatchupPlayers
      .filter((m) => Boolean(m.owner))
      .map((m) => {
        const rawAdp = m.projected_stats?.adp_dd_ppr;
        const parsedAdp =
          typeof rawAdp === 'number'
            ? rawAdp
            : typeof rawAdp === 'string' && Number.isFinite(Number(rawAdp))
              ? Number(rawAdp)
              : null;
        return {
          season: Number(m.season),
          week: Number(m.week),
          owner: String(m.owner),
          sleeper_player_id: String(m.sleeper_player_id),
          player_name: m.player_name,
          position: m.position,
          nfl_team: m.nfl_team ?? null,
          is_starter: Boolean(m.is_starter),
          actual_points: Number(m.actual_points ?? 0),
          projected_points: Number(m.projected_points ?? 0),
          adp_dd_ppr: parsedAdp,
        };
      });

    const injuryImpact = computeInjuryImpactPayload({
      matchupPlayers,
      preseasonRanks,
      startupPicks,
      officialInjuries: rawOfficialInjuries,
      teamNameByOwner,
      owners: Object.keys(teamNameByOwner),
    });

    if (leagueIds.length === 1) {
      return {
        sleeperProduction: rawTeamProd,
        sleeperPlayerProduction: playerProd,
        injuryImpact,
      };
    }

    // Multi-season ("All Seasons"): aggregate team and player totals across all seasons
    const teamAgg = new Map<string, SleeperProductionRow>();
    for (const r of rawTeamProd) {
      const key = r.owner || r.team_name;
      const prev = teamAgg.get(key);
      if (!prev) {
        teamAgg.set(key, {
          ...r,
          total_yards: Number(r.total_yards),
          total_tds: Number(r.total_tds),
          pass_yards: Number(r.pass_yards),
          rush_yards: Number(r.rush_yards),
          rec_yards: Number(r.rec_yards),
          pass_tds: Number(r.pass_tds),
          rush_tds: Number(r.rush_tds),
          rec_tds: Number(r.rec_tds),
          last_scored_week: Number(r.last_scored_week),
        });
      } else {
        prev.total_yards = Number((prev.total_yards + Number(r.total_yards)).toFixed(1));
        prev.total_tds = Number((prev.total_tds + Number(r.total_tds)).toFixed(1));
        prev.pass_yards = Number((prev.pass_yards + Number(r.pass_yards)).toFixed(1));
        prev.rush_yards = Number((prev.rush_yards + Number(r.rush_yards)).toFixed(1));
        prev.rec_yards = Number((prev.rec_yards + Number(r.rec_yards)).toFixed(1));
        prev.pass_tds = Number((prev.pass_tds + Number(r.pass_tds)).toFixed(1));
        prev.rush_tds = Number((prev.rush_tds + Number(r.rush_tds)).toFixed(1));
        prev.rec_tds = Number((prev.rec_tds + Number(r.rec_tds)).toFixed(1));
        prev.last_scored_week += Number(r.last_scored_week);
      }
    }

    const totalWeeksAcrossSeasons = [...new Map(rawTeamProd.map((r) => [r.season, Number(r.last_scored_week)])).values()].reduce(
      (s, w) => s + w,
      0
    );

    const playerAgg = new Map<string, SleeperPlayerProductionRow>();
    for (const r of playerProd) {
      const ownerKey = r.owner || r.team_name;
      const key = `${ownerKey}:${r.sleeper_player_id}`;
      const prev = playerAgg.get(key);
      if (!prev) {
        playerAgg.set(key, {
          ...r,
          last_scored_week: totalWeeksAcrossSeasons || Number(r.last_scored_week),
          starts: Number(r.starts),
          starter_points: Number(r.starter_points),
          bench_points: Number(r.bench_points),
          total_roster_points: Number(r.total_roster_points),
          max_week_points: Number(r.max_week_points),
        });
      } else {
        prev.starts += Number(r.starts);
        prev.starter_points = Number((prev.starter_points + Number(r.starter_points)).toFixed(2));
        prev.bench_points = Number((prev.bench_points + Number(r.bench_points)).toFixed(2));
        prev.total_roster_points = Number(
          (prev.total_roster_points + Number(r.total_roster_points)).toFixed(2)
        );
        prev.max_week_points = Math.max(prev.max_week_points, Number(r.max_week_points));
      }
    }

    return {
      sleeperProduction: [...teamAgg.values()].sort((a, b) => b.total_yards - a.total_yards),
      sleeperPlayerProduction: [...playerAgg.values()].sort(
        (a, b) => b.starter_points - a.starter_points
      ),
      injuryImpact,
    };
  },
  ['dashboard-production-v7'],
  {
    revalidate: DASHBOARD_CACHE_REVALIDATE_SECONDS,
    tags: [CACHE_TAGS.ALL, CACHE_TAGS.DAILY, CACHE_TAGS.WEEKLY, CACHE_TAGS.PRODUCTION],
  }
);

/**
 * Sleeper Production subpage data (chrome + selected season or combined All Seasons production).
 */
export async function getProductionPageData(seasonParam?: string): Promise<{
  chrome: DashboardChromeData;
  sleeperProduction: SleeperProductionRow[];
  sleeperPlayerProduction: SleeperPlayerProductionRow[];
  injuryImpact: InjuryImpactPayload;
}> {
  const startedAt = performance.now();
  const chrome = await getDashboardChrome(seasonParam);

  if (chrome.targetLeagueIds.length === 0) {
    const emptyReport = {
      seasons: [],
      maxWeekIncluded: 0,
      teams: [],
      topPlayerInjuries: [],
      leagueAvg: {
        missedGames: 0,
        expectedPointsLost: 0,
        adpImpactScore: 0,
        blendedImpactScore: 0,
      },
    };
    return {
      chrome,
      sleeperProduction: [],
      sleeperPlayerProduction: [],
      injuryImpact: { regularSeason: emptyReport, fullSeason: emptyReport },
    };
  }

  try {
    const leagueIdsKey = [...chrome.targetLeagueIds].sort((a, b) => a - b).join(',');
    const prod = await getCachedProductionData(leagueIdsKey);

    metric('dashboard.page.loaded', 1, { page: 'production', outcome: 'success' });
    return {
      chrome,
      sleeperProduction: prod.sleeperProduction,
      sleeperPlayerProduction: prod.sleeperPlayerProduction,
      injuryImpact: prod.injuryImpact,
    };
  } catch (error) {
    metric('dashboard.page.loaded', 1, { page: 'production', outcome: 'error' });
    throw error;
  } finally {
    metric('dashboard.page.duration_ms', performance.now() - startedAt, { page: 'production' });
  }
}

const getCachedTeamRosterAssets = unstable_cache(
  async (snapshotId: number): Promise<RosterAssetWithPlayer[]> => {
    const supabase = getSupabasePublicClient();
    return fetchAllRows<RosterAssetWithPlayer>((from, to) =>
      supabase
        .from('roster_assets')
        .select(
          'snapshot_id, owner_id, owner, player_id, occurrence, dynasty_value, redraft_value, overall_rank, position_rank, trend_30_day, starter, tier, player:players(id, sleeper_id, name, position, nfl_team, age, birthday, college, yoe)'
        )
        .eq('snapshot_id', snapshotId)
        .order('dynasty_value', { ascending: false })
        .order('owner', { ascending: true })
        .order('player_id', { ascending: true })
        .order('occurrence', { ascending: true })
        .range(from, to)
    );
  },
  ['dashboard-team-roster-assets-v2'],
  {
    revalidate: DASHBOARD_CACHE_REVALIDATE_SECONDS,
    tags: [CACHE_TAGS.ALL, CACHE_TAGS.DAILY, CACHE_TAGS.TEAM],
  }
);

/**
 * Team & Waivers subpage data (chrome + cached latest snapshot's roster assets).
 */
export async function getTeamDetailPageData(seasonParam?: string): Promise<{
  chrome: DashboardChromeData;
  latestRosterAssets: RosterAssetWithPlayer[];
}> {
  const startedAt = performance.now();
  const chrome = await getDashboardChrome(seasonParam);

  if (!chrome.latestSnapshot) {
    return { chrome, latestRosterAssets: [] };
  }

  try {
    const latestRosterAssets = await getCachedTeamRosterAssets(chrome.latestSnapshot.id);

    metric('dashboard.page.loaded', 1, { page: 'team', outcome: 'success' });
    return { chrome, latestRosterAssets };
  } catch (error) {
    metric('dashboard.page.loaded', 1, { page: 'team', outcome: 'error' });
    throw error;
  } finally {
    metric('dashboard.page.duration_ms', performance.now() - startedAt, { page: 'team' });
  }
}

const getCachedLeagueHistoryPayload = unstable_cache(
  async (): Promise<LeagueHistoryPayload> => {
    const supabase = getSupabasePublicClient();

    const [seasonsRes, managersRes, matchups, bracketsRes, draftsRes, draftPicks] =
      await Promise.all([
        supabase
          .from('sleeper_league_seasons')
          .select('league_id, season, name, status, playoff_week_start, last_scored_week, metadata')
          .order('season', { ascending: false }),
        supabase
          .from('sleeper_league_managers')
          .select(
            'league_id, season, roster_id, display_name, username, team_name, avatar, wins, losses, ties, fpts, fpts_against, ppts, final_rank, roster_settings'
          )
          .order('season', { ascending: false })
          .order('roster_id', { ascending: true }),
        fetchAllRows<HistoryMatchupInput>((from, to) =>
          supabase
            .from('sleeper_matchups')
            .select(
              'league_id, season, week, is_playoff, matchup_id, roster_id, owner, team_name, opponent_roster_id, opponent_owner, points, opponent_points, result'
            )
            .order('season', { ascending: true })
            .order('league_id', { ascending: true })
            .order('week', { ascending: true })
            .order('roster_id', { ascending: true })
            .range(from, to)
        ),
        supabase
          .from('sleeper_playoff_brackets')
          .select(
            'league_id, season, bracket_type, round, match_id, team1_roster_id, team2_roster_id, winner_roster_id, loser_roster_id, placement'
          )
          .order('season', { ascending: false })
          .order('bracket_type', { ascending: true })
          .order('round', { ascending: true })
          .order('match_id', { ascending: true }),
        supabase
          .from('sleeper_drafts')
          .select('draft_id, league_id, season, draft_type, status, rounds')
          .order('season', { ascending: false })
          .order('draft_id', { ascending: false }),
        fetchAllRows<HistoryDraftPickInput>((from, to) =>
          supabase
            .from('sleeper_draft_picks')
            .select('draft_id, season, pick_no, round, draft_slot, owner, player_name, position, nfl_team')
            .order('season', { ascending: false })
            .order('draft_id', { ascending: true })
            .order('pick_no', { ascending: true })
            .range(from, to)
        ),
      ]);

    if (seasonsRes.error) throw new Error(seasonsRes.error.message);
    if (managersRes.error) throw new Error(managersRes.error.message);
    if (bracketsRes.error) throw new Error(bracketsRes.error.message);
    if (draftsRes.error) throw new Error(draftsRes.error.message);

    const payload = buildLeagueHistoryPayload({
      seasons: (seasonsRes.data ?? []) as HistorySeasonInput[],
      managers: (managersRes.data ?? []) as HistoryManagerInput[],
      matchups,
      brackets: (bracketsRes.data ?? []) as HistoryBracketInput[],
      drafts: (draftsRes.data ?? []) as HistoryDraftInput[],
      draftPicks,
    });

    // Attach full starting lineups + player points for Top 10 highest & Bottom 10 lowest single-week scores
    const scoreSpotlightEntries = [
      ...payload.records.highestWeeks,
      ...payload.records.lowestWeeks,
    ];
    const spotlightWeeks = Array.from(new Set(scoreSpotlightEntries.map((e) => e.week)));
    const spotlightLeagueIds = Array.from(new Set(scoreSpotlightEntries.map((e) => e.leagueId)));
    const spotlightRosterIds = Array.from(new Set(scoreSpotlightEntries.map((e) => e.rosterId)));
    if (
      spotlightWeeks.length > 0 &&
      spotlightLeagueIds.length > 0 &&
      spotlightRosterIds.length > 0
    ) {
      const starterRows = await fetchAllRows<HistoryMatchupStarterInput>((from, to) =>
        supabase
          .from('sleeper_matchup_players')
          .select(
            'league_id, season, week, roster_id, player_name, position, nfl_team, starter_slot, actual_points, projected_points'
          )
          .eq('is_starter', true)
          .in('league_id', spotlightLeagueIds)
          .in('week', spotlightWeeks)
          .in('roster_id', spotlightRosterIds)
          .order('season', { ascending: true })
          .order('league_id', { ascending: true })
          .order('week', { ascending: true })
          .order('roster_id', { ascending: true })
          .order('starter_slot', { ascending: true })
          .order('player_name', { ascending: true })
          .range(from, to)
      );
      payload.records.highestWeeks = attachTopScoreLineups(
        payload.records.highestWeeks,
        starterRows
      );
      payload.records.lowestWeeks = attachTopScoreLineups(
        payload.records.lowestWeeks,
        starterRows
      );
    }

    return payload;
  },
  ['dashboard-league-history-v9'],
  {
    revalidate: DASHBOARD_CACHE_REVALIDATE_SECONDS,
    tags: [CACHE_TAGS.ALL, CACHE_TAGS.DAILY, CACHE_TAGS.WEEKLY, CACHE_TAGS.HISTORY],
  }
);

/**
 * Sleeper-style League History subpage data (all-time standings, trophy room,
 * playoff brackets, H2H rivalry matrix, league record book, and draft history).
 */
export async function getLeagueHistoryPageData(seasonParam?: string): Promise<{
  chrome: DashboardChromeData;
  leagueHistory: LeagueHistoryPayload;
}> {
  const startedAt = performance.now();

  try {
    const [chrome, leagueHistory] = await Promise.all([
      getDashboardChrome(seasonParam),
      getCachedLeagueHistoryPayload(),
    ]);

    metric('dashboard.page.loaded', 1, { page: 'history', outcome: 'success' });
    return { chrome, leagueHistory };
  } catch (error) {
    metric('dashboard.page.loaded', 1, { page: 'history', outcome: 'error' });
    throw error;
  } finally {
    metric('dashboard.page.duration_ms', performance.now() - startedAt, { page: 'history' });
  }
}
