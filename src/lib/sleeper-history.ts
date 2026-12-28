/**
 * Rate-limited Sleeper historical league archiver.
 *
 * Walks `previous_league_id` backwards to the inaugural season and captures:
 * - League settings & scoring rules (`sleeper_league_seasons`)
 * - Managers, rosters, standings & Max PF (`sleeper_league_managers`)
 * - Weekly team matchups with actual + projected scores (`sleeper_matchups`)
 * - Weekly player-level actual vs. projected lineups (`sleeper_matchup_players`)
 * - Winners & losers playoff brackets (`sleeper_playoff_brackets`)
 * - Drafts & draft picks (`sleeper_drafts`, `sleeper_draft_picks`)
 * - All transactions: trades, waivers, free agents, commish (`sleeper_transactions`)
 * - Traded future draft picks (`sleeper_traded_picks`)
 */
import { getSupabaseAdminClient } from './supabase';
import {
  fetchEspnSeasonCatalog,
  indexEspnWeeklyProjections,
  normalizePlayerName,
  type EspnWeeklyProjectionIndex,
} from './espn-fallback';

const SLEEPER_BASE = 'https://api.sleeper.app/v1';

const COMPACT_STAT_KEYS = [
  'gp',
  'pass_att',
  'pass_cmp',
  'pass_yd',
  'pass_td',
  'pass_int',
  'pass_2pt',
  'pass_sack',
  'rush_att',
  'rush_yd',
  'rush_td',
  'rush_2pt',
  'rec_tgt',
  'rec',
  'rec_yd',
  'rec_td',
  'rec_2pt',
  'fum',
  'fum_lost',
  'fum_rec_td',
  'off_snp',
  'tm_off_snp',
  'pts_half_ppr',
  'pts_ppr',
  'pts_std',
  'adp_dd_ppr',
  'pos_adp_dd_ppr',
] as const;

export interface SleeperClientOptions {
  /** Minimum delay in milliseconds between consecutive HTTP requests. Default: 350ms (~170 req/min). */
  minIntervalMs?: number;
  /** Maximum retries on 429 or 5xx responses. Default: 4. */
  maxRetries?: number;
  /** Base backoff delay in ms when retrying. Default: 1500ms. */
  retryBaseMs?: number;
  /** Injectable fetch implementation (for testing). */
  fetchImpl?: typeof fetch;
  /** Injectable sleep implementation (for testing). */
  sleepImpl?: (ms: number) => Promise<void>;
  /** Optional progress logger. */
  onProgress?: (msg: string) => void;
}

export class RateLimitedSleeperClient {
  private readonly minIntervalMs: number;
  private readonly maxRetries: number;
  private readonly retryBaseMs: number;
  private readonly fetchImpl: typeof fetch;
  private readonly sleepImpl: (ms: number) => Promise<void>;
  private readonly onProgress?: (msg: string) => void;
  private lastRequestAt = 0;
  private queue: Promise<void> = Promise.resolve();
  public requestCount = 0;
  public retryCount = 0;

  constructor(options: SleeperClientOptions = {}) {
    this.minIntervalMs = options.minIntervalMs ?? 350;
    this.maxRetries = options.maxRetries ?? 4;
    this.retryBaseMs = options.retryBaseMs ?? 1500;
    this.fetchImpl = options.fetchImpl ?? fetch;
    this.sleepImpl =
      options.sleepImpl ?? ((ms: number) => new Promise((resolve) => setTimeout(resolve, ms)));
    this.onProgress = options.onProgress;
  }

  /**
   * Fetch JSON sequentially with strict pacing and 429/5xx exponential backoff.
   */
  async getJson<T>(pathOrUrl: string): Promise<T> {
    const url = pathOrUrl.startsWith('http') ? pathOrUrl : `${SLEEPER_BASE}${pathOrUrl}`;

    // Serialize every request through a single-lane queue so parallel callers can never burst.
    const run = this.queue.then(() => this.executeWithRetry<T>(url));
    this.queue = run.then(
      () => undefined,
      () => undefined
    );
    return run;
  }

  private async pace(): Promise<void> {
    const now = Date.now();
    const elapsed = now - this.lastRequestAt;
    if (this.lastRequestAt > 0 && elapsed < this.minIntervalMs) {
      await this.sleepImpl(this.minIntervalMs - elapsed);
    }
    this.lastRequestAt = Date.now();
  }

  private async executeWithRetry<T>(url: string): Promise<T> {
    let attempt = 0;
    while (true) {
      await this.pace();
      this.requestCount += 1;

      const res = await this.fetchImpl(url, {
        headers: {
          Accept: 'application/json',
          'User-Agent': 'PauliesDynastyFF-Archive/1.0 (polite-rate-limited)',
        },
      });

      if (res.ok) {
        return (await res.json()) as T;
      }

      const retryable = res.status === 429 || res.status >= 500;
      if (!retryable || attempt >= this.maxRetries) {
        const snippet = (await res.text().catch(() => '')).slice(0, 200);
        throw new Error(`Sleeper API HTTP ${res.status} for ${url}${snippet ? `: ${snippet}` : ''}`);
      }

      attempt += 1;
      this.retryCount += 1;

      const retryAfterHeader = res.headers.get('retry-after');
      const retryAfterSec = retryAfterHeader ? Number(retryAfterHeader) : NaN;
      const delayMs = Number.isFinite(retryAfterSec) && retryAfterSec > 0
        ? retryAfterSec * 1000
        : this.retryBaseMs * Math.pow(2, attempt - 1);

      this.onProgress?.(
        `[sleeper] HTTP ${res.status} on ${url} — backing off ${delayMs}ms (retry ${attempt}/${this.maxRetries})`
      );
      await this.sleepImpl(delayMs);
    }
  }
}

// --- Raw Sleeper API response interfaces ---

export interface RawSleeperLeague {
  league_id: string;
  previous_league_id: string | null;
  season: string;
  name: string;
  status: string;
  total_rosters: number;
  draft_id: string | null;
  avatar: string | null;
  roster_positions?: string[];
  scoring_settings?: Record<string, number>;
  settings?: Record<string, unknown>;
  metadata?: Record<string, unknown> | null;
}

export interface RawSleeperUser {
  user_id: string;
  username?: string | null;
  display_name?: string | null;
  avatar?: string | null;
  is_owner?: boolean;
  metadata?: { team_name?: string; avatar?: string | null; [k: string]: unknown } | null;
}

export interface RawSleeperRoster {
  roster_id: number;
  owner_id: string | null;
  co_owners?: string[] | null;
  players?: string[] | null;
  starters?: string[] | null;
  taxi?: string[] | null;
  reserve?: string[] | null;
  settings?: Record<string, number | undefined> | null;
  metadata?: Record<string, unknown> | null;
}

export interface RawSleeperMatchup {
  roster_id: number;
  matchup_id: number | null;
  points: number | null;
  custom_points?: number | null;
  starters?: string[] | null;
  starters_points?: number[] | null;
  players?: string[] | null;
  players_points?: Record<string, number> | null;
}

export interface RawSleeperBracketMatch {
  r: number;
  m: number;
  t1?: number | null;
  t2?: number | null;
  w?: number | null;
  l?: number | null;
  p?: number | null;
  t1_from?: Record<string, number> | null;
  t2_from?: Record<string, number> | null;
}

export interface RawSleeperDraft {
  draft_id: string;
  season: string;
  type: string;
  status: string;
  start_time?: number | null;
  draft_order?: Record<string, number> | null;
  slot_to_roster_id?: Record<string, number> | null;
  settings?: Record<string, unknown> | null;
  metadata?: Record<string, unknown> | null;
}

export interface RawSleeperDraftPick {
  pick_no: number;
  round: number;
  draft_slot: number;
  roster_id: number;
  picked_by?: string | null;
  player_id: string;
  is_keeper?: boolean | null;
  metadata?: Record<string, unknown> | null;
}

export interface RawSleeperTradedPick {
  season: string;
  round: number;
  roster_id: number;
  owner_id: number;
  previous_owner_id?: number | null;
}

export interface RawSleeperTransaction {
  transaction_id: string;
  type: string;
  status: string;
  creator?: string | null;
  created: number;
  status_updated?: number | null;
  leg?: number | null;
  roster_ids?: number[] | null;
  consenter_ids?: number[] | null;
  adds?: Record<string, number> | null;
  drops?: Record<string, number> | null;
  draft_picks?: unknown[] | null;
  waiver_budget?: unknown[] | null;
  settings?: Record<string, unknown> | null;
  metadata?: Record<string, unknown> | null;
}

export interface RawSleeperPlayerCatalogEntry {
  player_id?: string;
  full_name?: string;
  first_name?: string;
  last_name?: string;
  position?: string | null;
  fantasy_positions?: string[] | null;
  team?: string | null;
}

const OFFENSIVE_FANTASY_POSITIONS = new Set(['QB', 'RB', 'WR', 'TE', 'FB', 'K', 'DEF']);

function resolveSleeperFantasyPosition(p: RawSleeperPlayerCatalogEntry): string {
  if (p.position && OFFENSIVE_FANTASY_POSITIONS.has(p.position)) return p.position;
  const offPos = (p.fantasy_positions ?? []).find((pos) => OFFENSIVE_FANTASY_POSITIONS.has(pos));
  return offPos || p.position || 'UNK';
}

// --- Normalized DB row types ---

export interface SleeperLeagueSeasonRow {
  league_id: number;
  sleeper_league_id: string;
  previous_league_id: string | null;
  season: number;
  name: string;
  status: string;
  total_rosters: number;
  playoff_week_start: number | null;
  last_scored_week: number | null;
  current_leg: number | null;
  draft_id: string | null;
  avatar: string | null;
  roster_positions: string[];
  scoring_settings: Record<string, number>;
  settings: Record<string, unknown>;
  metadata: Record<string, unknown>;
}

export interface SleeperLeagueManagerRow {
  league_id: number;
  season: number;
  roster_id: number;
  owner_id: string | null;
  co_owners: string[];
  username: string | null;
  display_name: string | null;
  team_name: string;
  avatar: string | null;
  is_commissioner: boolean;
  wins: number;
  losses: number;
  ties: number;
  fpts: number;
  fpts_against: number;
  ppts: number;
  total_moves: number;
  waiver_budget_used: number;
  waiver_position: number | null;
  final_rank: number | null;
  record_string: string | null;
  roster_settings: Record<string, number | undefined>;
  roster_players: string[];
  roster_taxi: string[];
  roster_reserve: string[];
}

export interface SleeperMatchupRow {
  league_id: number;
  season: number;
  week: number;
  is_playoff: boolean;
  matchup_id: number | null;
  roster_id: number;
  owner: string | null;
  team_name: string;
  opponent_roster_id: number | null;
  opponent_owner: string | null;
  opponent_team_name: string | null;
  points: number;
  custom_points: number | null;
  opponent_points: number | null;
  projected_points: number;
  opponent_projected_points: number | null;
  bench_points: number;
  bench_projected_points: number;
  points_over_projected: number;
  result: 'W' | 'L' | 'T' | 'BYE' | null;
  margin: number | null;
  starters: string[];
  starters_points: number[];
  players: string[];
  players_points: Record<string, number>;
}

export interface SleeperMatchupPlayerRow {
  league_id: number;
  season: number;
  week: number;
  roster_id: number;
  owner: string | null;
  sleeper_player_id: string;
  player_name: string;
  position: string;
  nfl_team: string | null;
  is_starter: boolean;
  starter_slot: string;
  starter_index: number | null;
  actual_points: number;
  projected_points: number | null;
  points_diff: number | null;
  actual_stats: Record<string, number>;
  projected_stats: Record<string, number>;
  projection_captured_at?: string | null;
  projection_source?: 'sleeper' | 'espn_fallback';
}

export interface SleeperPlayoffBracketRow {
  league_id: number;
  season: number;
  bracket_type: 'winners' | 'losers';
  round: number;
  match_id: number;
  team1_roster_id: number | null;
  team2_roster_id: number | null;
  winner_roster_id: number | null;
  loser_roster_id: number | null;
  placement: number | null;
  team1_from: Record<string, number> | null;
  team2_from: Record<string, number> | null;
  raw: RawSleeperBracketMatch;
}

export interface SleeperDraftRow {
  draft_id: string;
  league_id: number;
  season: number;
  draft_type: string;
  status: string;
  rounds: number;
  start_time: string | null;
  draft_order: Record<string, number>;
  slot_to_roster_id: Record<string, number>;
  settings: Record<string, unknown>;
  metadata: Record<string, unknown>;
  traded_picks: RawSleeperTradedPick[];
}

export interface SleeperDraftPickRow {
  draft_id: string;
  league_id: number;
  season: number;
  pick_no: number;
  round: number;
  draft_slot: number;
  roster_id: number;
  picked_by: string | null;
  owner: string | null;
  sleeper_player_id: string;
  player_name: string;
  position: string | null;
  nfl_team: string | null;
  is_keeper: boolean;
  metadata: Record<string, unknown>;
}

export interface SleeperTransactionRow {
  transaction_id: string;
  league_id: number;
  season: number;
  week: number;
  type: string;
  status: string;
  creator: string | null;
  created_at: string;
  status_updated_at: string | null;
  roster_ids: number[];
  consenter_ids: number[];
  adds: Record<string, number>;
  drops: Record<string, number>;
  draft_picks: unknown[];
  waiver_budget: unknown[];
  settings: Record<string, unknown>;
  metadata: Record<string, unknown>;
}

export interface SleeperTradedPickRow {
  league_id: number;
  pick_season: string;
  round: number;
  original_roster_id: number;
  owner_roster_id: number;
  previous_owner_roster_id: number | null;
  original_owner: string | null;
  current_owner: string | null;
}

export interface SleeperHistoryArchive {
  leagueSeasons: SleeperLeagueSeasonRow[];
  managers: SleeperLeagueManagerRow[];
  matchups: SleeperMatchupRow[];
  matchupPlayers: SleeperMatchupPlayerRow[];
  playoffBrackets: SleeperPlayoffBracketRow[];
  drafts: SleeperDraftRow[];
  draftPicks: SleeperDraftPickRow[];
  transactions: SleeperTransactionRow[];
  tradedPicks: SleeperTradedPickRow[];
  requestCount: number;
  retryCount: number;
}

// --- Pure helpers ---

export function round2(val: number): number {
  return Math.round(val * 100) / 100;
}

/**
 * Compute exact fantasy points for a player's stat/projection map using the league's
 * own `scoring_settings`. Returns null if no stat map is present.
 */
export function computeLeagueFantasyPoints(
  stats: Record<string, number> | null | undefined,
  scoringSettings: Record<string, number> | null | undefined
): number | null {
  if (!stats || typeof stats !== 'object') return null;
  const entries = Object.entries(stats);
  if (entries.length === 0) return null;

  if (scoringSettings && Object.keys(scoringSettings).length > 0) {
    let total = 0;
    let matchedAny = false;
    for (const [statKey, weight] of Object.entries(scoringSettings)) {
      const statVal = stats[statKey];
      if (typeof statVal === 'number' && Number.isFinite(statVal) && typeof weight === 'number') {
        total += statVal * weight;
        matchedAny = true;
      }
    }
    if (matchedAny) return round2(total);
  }

  if (typeof stats.pts_half_ppr === 'number') return round2(stats.pts_half_ppr);
  if (typeof stats.pts_ppr === 'number') return round2(stats.pts_ppr);
  if (typeof stats.pts_std === 'number') return round2(stats.pts_std);
  return 0;
}

/**
 * Pick a compact, fantasy-relevant subset of stats to avoid storing bloated JSONB.
 */
export function compactStats(stats: Record<string, number> | null | undefined): Record<string, number> {
  if (!stats) return {};
  const out: Record<string, number> = {};
  for (const key of COMPACT_STAT_KEYS) {
    const v = stats[key];
    if (typeof v === 'number' && Number.isFinite(v) && v !== 0) {
      out[key] = round2(v);
    }
  }
  return out;
}

/**
 * Derive final league placement ranks from Sleeper's winners & losers playoff brackets.
 * For a 12-team league:
 *   - Winners bracket `p: 1` => winner is #1, loser is #2
 *   - Winners bracket `p: 3` => winner is #3, loser is #4
 *   - Winners bracket `p: 5` => winner is #5, loser is #6
 *   - Losers bracket `p` placements map into the bottom half (7..12) when available:
 *     - `playoffType === 0` (Sleeper Toilet Bowl, default): losers advance toward `p = 1`,
 *       so `m.w` (the team that advanced in the Toilet Bowl by losing its matchup) finishes
 *       WORSE (`totalRosters - (m.p - 1)`), and `m.l` finishes BETTER (`totalRosters - m.p`).
 *       Thus `p = 1` `m.w` = 12th (Poop King / Toilet Bowl loser) and `m.l` = 11th.
 *     - `playoffType === 1` (Sleeper Consolation Bracket): winners advance toward `p = 1`
 *       (7th place), so `m.w` = `winnersCount + m.p` and `m.l` = `winnersCount + m.p + 1`.
 */
export function deriveFinalRanksFromBrackets(
  winnersBracket: RawSleeperBracketMatch[],
  losersBracket: RawSleeperBracketMatch[],
  totalRosters: number,
  playoffType = 0
): Map<number, number> {
  const ranks = new Map<number, number>();
  for (const m of winnersBracket) {
    if (typeof m.p === 'number' && m.p > 0) {
      if (typeof m.w === 'number') ranks.set(m.w, m.p);
      if (typeof m.l === 'number') ranks.set(m.l, m.p + 1);
    }
  }

  const winnersCount = ranks.size;
  if (winnersCount > 0 && losersBracket.length > 0) {
    for (const m of losersBracket) {
      if (typeof m.p === 'number' && m.p > 0) {
        if (playoffType === 1) {
          // Consolation bracket: winners advance (p=1 -> 7th/8th, p=3 -> 9th/10th, p=5 -> 11th/12th)
          const base = winnersCount + m.p;
          if (typeof m.w === 'number' && !ranks.has(m.w) && base <= totalRosters) {
            ranks.set(m.w, base);
          }
          if (typeof m.l === 'number' && !ranks.has(m.l) && base + 1 <= totalRosters) {
            ranks.set(m.l, base + 1);
          }
        } else {
          // Toilet Bowl (playoff_type === 0): losers advance (p=1 -> 12th/11th, p=3 -> 10th/9th, p=5 -> 8th/7th)
          const worseRank = totalRosters - (m.p - 1);
          const betterRank = totalRosters - m.p;
          if (
            typeof m.w === 'number' &&
            !ranks.has(m.w) &&
            worseRank > winnersCount &&
            worseRank <= totalRosters
          ) {
            ranks.set(m.w, worseRank);
          }
          if (
            typeof m.l === 'number' &&
            !ranks.has(m.l) &&
            betterRank > winnersCount &&
            betterRank <= totalRosters
          ) {
            ranks.set(m.l, betterRank);
          }
        }
      }
    }
  }

  return ranks;
}

export interface BuiltWeekMatchups {
  matchups: SleeperMatchupRow[];
  matchupPlayers: SleeperMatchupPlayerRow[];
}

/**
 * Transform one week's raw Sleeper matchups + weekly stats + weekly projections
 * into normalized team matchup rows and player-level lineup rows.
 */
export function buildWeekMatchups(params: {
  leagueId: number;
  season: number;
  week: number;
  isPlayoff: boolean;
  isWeekScored: boolean;
  rosterPositions: string[];
  scoringSettings: Record<string, number>;
  managersByRosterId: Map<number, { owner: string | null; team_name: string }>;
  playerCatalog: Map<string, { name: string; position: string; nfl_team: string | null }>;
  rawMatchups: RawSleeperMatchup[];
  weekStats: Record<string, Record<string, number>>;
  weekProjections: Record<string, Record<string, number>>;
}): BuiltWeekMatchups {
  const {
    leagueId,
    season,
    week,
    isPlayoff,
    isWeekScored,
    rosterPositions,
    scoringSettings,
    managersByRosterId,
    playerCatalog,
    rawMatchups,
    weekStats,
    weekProjections,
  } = params;

  const starterSlots = rosterPositions.filter((pos) => pos !== 'BN');

  // First pass: compute per-roster starter/bench actual & projected totals and player rows
  const perRoster = new Map<
    number,
    {
      raw: RawSleeperMatchup;
      owner: string | null;
      teamName: string;
      actualPoints: number;
      projectedPoints: number;
      benchPoints: number;
      benchProjectedPoints: number;
      starters: string[];
      startersPoints: number[];
      players: string[];
      playersPoints: Record<string, number>;
    }
  >();

  const matchupPlayers: SleeperMatchupPlayerRow[] = [];

  for (const m of rawMatchups) {
    const mgr = managersByRosterId.get(m.roster_id);
    const owner = mgr?.owner ?? null;
    const teamName = mgr?.team_name ?? `Roster ${m.roster_id}`;

    const starters = (m.starters ?? []).map(String);
    const starterPtsArr = (m.starters_points ?? []).map((v) => round2(Number(v ?? 0)));
    const players = (m.players ?? []).map(String);
    const playersPtsRaw = m.players_points ?? {};
    const playersPoints: Record<string, number> = {};
    for (const [pid, pts] of Object.entries(playersPtsRaw)) {
      playersPoints[String(pid)] = round2(Number(pts ?? 0));
    }

    const starterIndexByPid = new Map<string, number>();
    starters.forEach((pid, idx) => {
      if (pid && pid !== '0' && !starterIndexByPid.has(pid)) {
        starterIndexByPid.set(pid, idx);
      }
    });

    let projectedStarterSum = 0;
    let benchActualSum = 0;
    let benchProjectedSum = 0;

    // Union of starters + players + players_points keys
    const allPids = new Set<string>();
    for (const pid of starters) if (pid && pid !== '0') allPids.add(pid);
    for (const pid of players) if (pid && pid !== '0') allPids.add(pid);
    for (const pid of Object.keys(playersPoints)) if (pid && pid !== '0') allPids.add(pid);

    for (const pid of allPids) {
      const sIdx = starterIndexByPid.get(pid);
      const isStarter = sIdx !== undefined;
      const starterSlot = isStarter ? (starterSlots[sIdx] ?? 'FLEX') : 'BN';
      const actualPts = isStarter
        ? round2(starterPtsArr[sIdx] ?? playersPoints[pid] ?? 0)
        : round2(playersPoints[pid] ?? 0);

      const rawProj = weekProjections[pid];
      const rawAct = weekStats[pid];
      const projPts = computeLeagueFantasyPoints(rawProj, scoringSettings);

      if (isStarter) {
        projectedStarterSum += projPts ?? 0;
      } else {
        benchActualSum += actualPts;
        benchProjectedSum += projPts ?? 0;
      }

      const meta = playerCatalog.get(pid);
      matchupPlayers.push({
        league_id: leagueId,
        season,
        week,
        roster_id: m.roster_id,
        owner,
        sleeper_player_id: pid,
        player_name: meta?.name ?? `Player ${pid}`,
        position: meta?.position ?? 'UNK',
        nfl_team: meta?.nfl_team ?? null,
        is_starter: isStarter,
        starter_slot: starterSlot,
        starter_index: isStarter ? sIdx : null,
        actual_points: actualPts,
        projected_points: projPts,
        points_diff: projPts !== null ? round2(actualPts - projPts) : null,
        actual_stats: compactStats(rawAct),
        projected_stats: compactStats(rawProj),
      });
    }

    const actualPoints = round2(Number(m.custom_points ?? m.points ?? 0));
    perRoster.set(m.roster_id, {
      raw: m,
      owner,
      teamName,
      actualPoints,
      projectedPoints: round2(projectedStarterSum),
      benchPoints: round2(benchActualSum),
      benchProjectedPoints: round2(benchProjectedSum),
      starters,
      startersPoints: starterPtsArr,
      players,
      playersPoints,
    });
  }

  // Group by matchup_id to link head-to-head opponents
  const byMatchupId = new Map<number, number[]>();
  for (const [rosterId, entry] of perRoster.entries()) {
    const mid = entry.raw.matchup_id;
    if (mid !== null && mid !== undefined) {
      const list = byMatchupId.get(mid) ?? [];
      list.push(rosterId);
      byMatchupId.set(mid, list);
    }
  }

  const matchups: SleeperMatchupRow[] = [];
  for (const [rosterId, entry] of perRoster.entries()) {
    const mid = entry.raw.matchup_id ?? null;
    const peers = mid !== null ? (byMatchupId.get(mid) ?? []) : [];
    const oppRosterId = peers.find((id) => id !== rosterId) ?? null;
    const opp = oppRosterId !== null ? perRoster.get(oppRosterId) ?? null : null;

    let result: 'W' | 'L' | 'T' | 'BYE' | null = null;
    let margin: number | null = null;
    if (opp) {
      margin = round2(entry.actualPoints - opp.actualPoints);
      if (isWeekScored || entry.actualPoints > 0 || opp.actualPoints > 0) {
        if (entry.actualPoints > opp.actualPoints) result = 'W';
        else if (entry.actualPoints < opp.actualPoints) result = 'L';
        else result = 'T';
      }
    } else if (isPlayoff && (isWeekScored || mid === null)) {
      result = 'BYE';
    }

    matchups.push({
      league_id: leagueId,
      season,
      week,
      is_playoff: isPlayoff,
      matchup_id: mid,
      roster_id: rosterId,
      owner: entry.owner,
      team_name: entry.teamName,
      opponent_roster_id: oppRosterId,
      opponent_owner: opp?.owner ?? null,
      opponent_team_name: opp?.teamName ?? null,
      points: entry.actualPoints,
      custom_points: entry.raw.custom_points != null ? round2(Number(entry.raw.custom_points)) : null,
      opponent_points: opp ? opp.actualPoints : null,
      projected_points: entry.projectedPoints,
      opponent_projected_points: opp ? opp.projectedPoints : null,
      bench_points: entry.benchPoints,
      bench_projected_points: entry.benchProjectedPoints,
      points_over_projected: round2(entry.actualPoints - entry.projectedPoints),
      result,
      margin,
      starters: entry.starters,
      starters_points: entry.startersPoints,
      players: entry.players,
      players_points: entry.playersPoints,
    });
  }

  return { matchups, matchupPlayers };
}

/**
 * Walk `previous_league_id` backwards from a starting Sleeper league ID and fetch
 * the entire historical archive politely without getting rate limited.
 */
export async function fetchFullSleeperLeagueHistory(params: {
  startSleeperLeagueId: string;
  /** Map of sleeper_league_id -> internal Postgres leagues.id */
  dbLeagueIdBySleeperId: Map<string, number>;
  /** Optional known player metadata from DB (fallback before fetching /players/nfl) */
  knownPlayers?: Map<string, { name: string; position: string; nfl_team: string | null }>;
  clientOptions?: SleeperClientOptions;
  onProgress?: (msg: string) => void;
}): Promise<SleeperHistoryArchive> {
  const {
    startSleeperLeagueId,
    dbLeagueIdBySleeperId,
    knownPlayers,
    clientOptions,
    onProgress,
  } = params;

  const client = new RateLimitedSleeperClient({
    minIntervalMs: 350,
    ...clientOptions,
    onProgress,
  });

  // 1. Discover every season in the league chain via previous_league_id
  const rawLeagues: RawSleeperLeague[] = [];
  let cursor: string | null = startSleeperLeagueId;
  const visited = new Set<string>();

  while (cursor && cursor !== '0' && !visited.has(cursor)) {
    visited.add(cursor);
    onProgress?.(`[sleeper] Discovering league ${cursor}...`);
    const league: RawSleeperLeague = await client.getJson<RawSleeperLeague>(`/league/${cursor}`);
    rawLeagues.push(league);
    cursor = league.previous_league_id ?? null;
  }

  // Sort chronologically (oldest season first)
  rawLeagues.sort((a, b) => Number(a.season) - Number(b.season));
  onProgress?.(
    `[sleeper] Found ${rawLeagues.length} season(s): ${rawLeagues.map((l) => `${l.season} (${l.league_id})`).join(', ')}`
  );

  // 2. Fetch Sleeper NFL player catalog once so every historical/retired/rookie player resolves cleanly
  const playerCatalog = new Map<string, { name: string; position: string; nfl_team: string | null }>(
    knownPlayers ?? []
  );
  onProgress?.('[sleeper] Fetching NFL player catalog (/players/nfl)...');
  const rawPlayers = await client.getJson<Record<string, RawSleeperPlayerCatalogEntry>>('/players/nfl');
  for (const [pid, p] of Object.entries(rawPlayers || {})) {
    const name =
      p.full_name ||
      [p.first_name, p.last_name].filter(Boolean).join(' ').trim() ||
      `Player ${pid}`;
    playerCatalog.set(pid, {
      name,
      position: resolveSleeperFantasyPosition(p),
      nfl_team: p.team || null,
    });
  }
  onProgress?.(`[sleeper] Loaded ${playerCatalog.size} player metadata records.`);

  const archive: SleeperHistoryArchive = {
    leagueSeasons: [],
    managers: [],
    matchups: [],
    matchupPlayers: [],
    playoffBrackets: [],
    drafts: [],
    draftPicks: [],
    transactions: [],
    tradedPicks: [],
    requestCount: 0,
    retryCount: 0,
  };

  for (const rawLeague of rawLeagues) {
    const season = Number(rawLeague.season);
    const dbLeagueId = dbLeagueIdBySleeperId.get(rawLeague.league_id);
    if (dbLeagueId === undefined) {
      throw new Error(
        `Sleeper league ${rawLeague.league_id} (season ${season}) is missing from leagues table. Upsert it first.`
      );
    }

    const settings = (rawLeague.settings ?? {}) as Record<string, unknown>;
    const scoringSettings = rawLeague.scoring_settings ?? {};
    const rosterPositions = rawLeague.roster_positions ?? [];
    const playoffWeekStart = Number(settings.playoff_week_start ?? 15);
    const lastScoredWeek = Number(settings.last_scored_leg ?? 0);
    const currentLeg = Number(settings.leg ?? lastScoredWeek);
    // Capture up through week 17 (or last_scored_leg/current_leg, whichever is greater, capped at 18)
    const maxWeek = Math.min(18, Math.max(17, lastScoredWeek, currentLeg));

    archive.leagueSeasons.push({
      league_id: dbLeagueId,
      sleeper_league_id: rawLeague.league_id,
      previous_league_id: rawLeague.previous_league_id ?? null,
      season,
      name: rawLeague.name,
      status: rawLeague.status,
      total_rosters: rawLeague.total_rosters,
      playoff_week_start: Number.isFinite(playoffWeekStart) ? playoffWeekStart : null,
      last_scored_week: Number.isFinite(lastScoredWeek) ? lastScoredWeek : null,
      current_leg: Number.isFinite(currentLeg) ? currentLeg : null,
      draft_id: rawLeague.draft_id ?? null,
      avatar: rawLeague.avatar ?? null,
      roster_positions: rosterPositions,
      scoring_settings: scoringSettings,
      settings,
      metadata: rawLeague.metadata ?? {},
    });

    onProgress?.(`[sleeper] Season ${season}: fetching users, rosters, brackets, drafts, traded picks...`);
    const users = await client.getJson<RawSleeperUser[]>(`/league/${rawLeague.league_id}/users`);
    const rosters = await client.getJson<RawSleeperRoster[]>(`/league/${rawLeague.league_id}/rosters`);
    const winnersBracket = await client.getJson<RawSleeperBracketMatch[]>(
      `/league/${rawLeague.league_id}/winners_bracket`
    );
    const losersBracket = await client.getJson<RawSleeperBracketMatch[]>(
      `/league/${rawLeague.league_id}/losers_bracket`
    );
    const rawTradedPicks = await client.getJson<RawSleeperTradedPick[]>(
      `/league/${rawLeague.league_id}/traded_picks`
    );
    const rawDrafts = await client.getJson<RawSleeperDraft[]>(
      `/league/${rawLeague.league_id}/drafts`
    );

    const usersById = new Map(users.map((u) => [u.user_id, u]));
    const finalRanks = deriveFinalRanksFromBrackets(
      winnersBracket ?? [],
      losersBracket ?? [],
      rawLeague.total_rosters,
      Number(settings.playoff_type ?? 0)
    );

    const managersByRosterId = new Map<number, { owner: string | null; team_name: string }>();
    for (const r of rosters) {
      const user = r.owner_id ? usersById.get(r.owner_id) : undefined;
      const owner = user?.display_name || user?.username || null;
      const teamName =
        user?.metadata?.team_name ||
        user?.display_name ||
        user?.username ||
        `Roster ${r.roster_id}`;

      managersByRosterId.set(r.roster_id, { owner, team_name: teamName });

      const rs = r.settings ?? {};
      const fpts = round2(Number(rs.fpts ?? 0) + Number(rs.fpts_decimal ?? 0) / 100);
      const fptsAgainst = round2(
        Number(rs.fpts_against ?? 0) + Number(rs.fpts_against_decimal ?? 0) / 100
      );
      const ppts = round2(Number(rs.ppts ?? 0) + Number(rs.ppts_decimal ?? 0) / 100);

      archive.managers.push({
        league_id: dbLeagueId,
        season,
        roster_id: r.roster_id,
        owner_id: r.owner_id ?? null,
        co_owners: r.co_owners ?? [],
        username: user?.username ?? null,
        display_name: user?.display_name ?? null,
        team_name: teamName,
        avatar:
          (typeof user?.metadata?.avatar === 'string' && user.metadata.avatar.trim().length > 0
            ? user.metadata.avatar.trim()
            : null) ??
          user?.avatar ??
          null,
        is_commissioner: Boolean(user?.is_owner),
        wins: Number(rs.wins ?? 0),
        losses: Number(rs.losses ?? 0),
        ties: Number(rs.ties ?? 0),
        fpts,
        fpts_against: fptsAgainst,
        ppts,
        total_moves: Number(rs.total_moves ?? 0),
        waiver_budget_used: Number(rs.waiver_budget_used ?? 0),
        waiver_position: rs.waiver_position != null ? Number(rs.waiver_position) : null,
        final_rank: finalRanks.get(r.roster_id) ?? null,
        record_string: typeof r.metadata?.record === 'string' ? r.metadata.record : null,
        roster_settings: rs,
        roster_players: (r.players ?? []).map(String),
        roster_taxi: (r.taxi ?? []).map(String),
        roster_reserve: (r.reserve ?? []).map(String),
      });
    }

    // Playoff brackets
    for (const m of winnersBracket ?? []) {
      archive.playoffBrackets.push({
        league_id: dbLeagueId,
        season,
        bracket_type: 'winners',
        round: m.r,
        match_id: m.m,
        team1_roster_id: m.t1 ?? null,
        team2_roster_id: m.t2 ?? null,
        winner_roster_id: m.w ?? null,
        loser_roster_id: m.l ?? null,
        placement: m.p ?? null,
        team1_from: m.t1_from ?? null,
        team2_from: m.t2_from ?? null,
        raw: m,
      });
    }
    for (const m of losersBracket ?? []) {
      archive.playoffBrackets.push({
        league_id: dbLeagueId,
        season,
        bracket_type: 'losers',
        round: m.r,
        match_id: m.m,
        team1_roster_id: m.t1 ?? null,
        team2_roster_id: m.t2 ?? null,
        winner_roster_id: m.w ?? null,
        loser_roster_id: m.l ?? null,
        placement: m.p ?? null,
        team1_from: m.t1_from ?? null,
        team2_from: m.t2_from ?? null,
        raw: m,
      });
    }

    // Traded future picks
    for (const tp of rawTradedPicks ?? []) {
      archive.tradedPicks.push({
        league_id: dbLeagueId,
        pick_season: String(tp.season),
        round: Number(tp.round),
        original_roster_id: Number(tp.roster_id),
        owner_roster_id: Number(tp.owner_id),
        previous_owner_roster_id: tp.previous_owner_id != null ? Number(tp.previous_owner_id) : null,
        original_owner: managersByRosterId.get(tp.roster_id)?.owner ?? null,
        current_owner: managersByRosterId.get(tp.owner_id)?.owner ?? null,
      });
    }

    // Drafts & picks
    for (const d of rawDrafts ?? []) {
      const draftTradedPicks = await client.getJson<RawSleeperTradedPick[]>(
        `/draft/${d.draft_id}/traded_picks`
      );
      archive.drafts.push({
        draft_id: d.draft_id,
        league_id: dbLeagueId,
        season: Number(d.season || season),
        draft_type: d.type,
        status: d.status,
        rounds: Number((d.settings as Record<string, unknown> | null)?.rounds ?? 0),
        start_time: d.start_time ? new Date(d.start_time).toISOString() : null,
        draft_order: d.draft_order ?? {},
        slot_to_roster_id: d.slot_to_roster_id ?? {},
        settings: d.settings ?? {},
        metadata: d.metadata ?? {},
        traded_picks: draftTradedPicks ?? [],
      });

      if (d.status === 'complete' || d.status === 'drafting') {
        const rawPicks = await client.getJson<RawSleeperDraftPick[]>(`/draft/${d.draft_id}/picks`);
        for (const pk of rawPicks ?? []) {
          const meta = pk.metadata ?? {};
          const cat = playerCatalog.get(String(pk.player_id));
          const first = typeof meta.first_name === 'string' ? meta.first_name : '';
          const last = typeof meta.last_name === 'string' ? meta.last_name : '';
          const fallbackName = [first, last].filter(Boolean).join(' ').trim();

          archive.draftPicks.push({
            draft_id: d.draft_id,
            league_id: dbLeagueId,
            season: Number(d.season || season),
            pick_no: pk.pick_no,
            round: pk.round,
            draft_slot: pk.draft_slot,
            roster_id: pk.roster_id,
            picked_by: pk.picked_by ?? null,
            owner: managersByRosterId.get(pk.roster_id)?.owner ?? null,
            sleeper_player_id: String(pk.player_id),
            player_name: cat?.name || fallbackName || `Player ${pk.player_id}`,
            position:
              (typeof meta.position === 'string' ? meta.position : null) ?? cat?.position ?? null,
            nfl_team: (typeof meta.team === 'string' ? meta.team : null) ?? cat?.nfl_team ?? null,
            is_keeper: Boolean(pk.is_keeper),
            metadata: meta,
          });
        }
      }
    }

    // Weekly matchups + actual stats + weekly projections
    for (let week = 1; week <= maxWeek; week++) {
      onProgress?.(`[sleeper] Season ${season} Week ${week}/${maxWeek}: matchups + projections + stats...`);
      const rawMatchups = await client.getJson<RawSleeperMatchup[]>(
        `/league/${rawLeague.league_id}/matchups/${week}`
      );

      // Skip weeks that have no matchup entries yet
      if (!rawMatchups || rawMatchups.length === 0) continue;

      const weekProjections = await client.getJson<Record<string, Record<string, number>>>(
        `/projections/nfl/regular/${season}/${week}`
      );
      const weekStats = await client.getJson<Record<string, Record<string, number>>>(
        `/stats/nfl/regular/${season}/${week}`
      );

      const built = buildWeekMatchups({
        leagueId: dbLeagueId,
        season,
        week,
        isPlayoff: week >= playoffWeekStart,
        isWeekScored: week <= lastScoredWeek,
        rosterPositions,
        scoringSettings,
        managersByRosterId,
        playerCatalog,
        rawMatchups,
        weekStats: weekStats ?? {},
        weekProjections: weekProjections ?? {},
      });

      archive.matchups.push(...built.matchups);
      archive.matchupPlayers.push(...built.matchupPlayers);
    }

    // All transactions across weeks 1..18 (deduped by transaction_id)
    const seenTx = new Set<string>();
    onProgress?.(`[sleeper] Season ${season}: fetching transactions (weeks 1-18)...`);
    for (let week = 1; week <= 18; week++) {
      const txs = await client.getJson<RawSleeperTransaction[]>(
        `/league/${rawLeague.league_id}/transactions/${week}`
      );
      for (const tx of txs ?? []) {
        if (seenTx.has(tx.transaction_id)) continue;
        seenTx.add(tx.transaction_id);
        archive.transactions.push({
          transaction_id: tx.transaction_id,
          league_id: dbLeagueId,
          season,
          week: Number(tx.leg ?? week),
          type: tx.type,
          status: tx.status,
          creator: tx.creator ?? null,
          created_at: new Date(tx.created).toISOString(),
          status_updated_at: tx.status_updated ? new Date(tx.status_updated).toISOString() : null,
          roster_ids: (tx.roster_ids ?? []).map(Number),
          consenter_ids: (tx.consenter_ids ?? []).map(Number),
          adds: tx.adds ?? {},
          drops: tx.drops ?? {},
          draft_picks: tx.draft_picks ?? [],
          waiver_budget: tx.waiver_budget ?? [],
          settings: tx.settings ?? {},
          metadata: tx.metadata ?? {},
        });
      }
    }
  }

  archive.requestCount = client.requestCount;
  archive.retryCount = client.retryCount;
  return archive;
}

/**
 * Persist a complete `SleeperHistoryArchive` into Supabase using batched idempotent upserts.
 */
export async function upsertSleeperHistoryArchive(
  archive: SleeperHistoryArchive,
  onProgress?: (msg: string) => void
): Promise<void> {
  const supabase = getSupabaseAdminClient();
  const nowIso = new Date().toISOString();

  async function batchUpsert(
    table: string,
    rows: object[],
    onConflict: string,
    batchSize = 500
  ) {
    if (rows.length === 0) return;
    for (let i = 0; i < rows.length; i += batchSize) {
      const slice = rows.slice(i, i + batchSize) as Record<string, unknown>[];
      const { error } = await supabase.from(table).upsert(slice, { onConflict });
      if (error) {
        throw new Error(`Upsert failed on ${table} (offset ${i}): ${error.message}`);
      }
    }
    onProgress?.(`[supabase] Upserted ${rows.length} rows into ${table}`);
  }

  await batchUpsert(
    'sleeper_league_seasons',
    archive.leagueSeasons.map((r) => ({ ...r, updated_at: nowIso })),
    'league_id'
  );
  await batchUpsert(
    'sleeper_league_managers',
    archive.managers.map((r) => ({ ...r, updated_at: nowIso })),
    'league_id,roster_id'
  );
  await batchUpsert(
    'sleeper_playoff_brackets',
    archive.playoffBrackets.map((r) => ({ ...r, updated_at: nowIso })),
    'league_id,bracket_type,match_id'
  );
  await batchUpsert(
    'sleeper_drafts',
    archive.drafts.map((r) => ({ ...r, updated_at: nowIso })),
    'draft_id'
  );
  await batchUpsert('sleeper_draft_picks', archive.draftPicks, 'draft_id,pick_no');
  await batchUpsert(
    'sleeper_traded_picks',
    archive.tradedPicks.map((r) => ({ ...r, updated_at: nowIso })),
    'league_id,pick_season,round,original_roster_id'
  );
  await batchUpsert('sleeper_transactions', archive.transactions, 'transaction_id');
  await batchUpsert(
    'sleeper_matchups',
    archive.matchups.map((r) => ({ ...r, updated_at: nowIso })),
    'league_id,week,roster_id'
  );
  await batchUpsert(
    'sleeper_matchup_players',
    archive.matchupPlayers.map((r) => ({ ...r, updated_at: nowIso })),
    'league_id,week,roster_id,sleeper_player_id',
    500
  );
}

// --- Weekly Automated Pre-Game Projection & Post-Matchup Score Harvesters ---

export interface ExistingPlayerProjection {
  roster_id: number;
  sleeper_player_id: string;
  projected_points: number | null;
  projected_stats: Record<string, number> | null;
  projection_captured_at: string | null;
  projection_source?: 'sleeper' | 'espn_fallback' | null;
}

/**
 * Recompute team-level projected totals on `matchups` from player-level rows.
 */
function recomputeMatchupProjectionTotals(
  matchups: SleeperMatchupRow[],
  players: SleeperMatchupPlayerRow[]
): SleeperMatchupRow[] {
  const projSumsByRoster = new Map<number, { starterProj: number; benchProj: number }>();
  for (const p of players) {
    const agg = projSumsByRoster.get(p.roster_id) ?? { starterProj: 0, benchProj: 0 };
    if (p.is_starter) agg.starterProj += p.projected_points ?? 0;
    else agg.benchProj += p.projected_points ?? 0;
    projSumsByRoster.set(p.roster_id, agg);
  }

  return matchups.map((m) => {
    const sums = projSumsByRoster.get(m.roster_id);
    const oppSums =
      m.opponent_roster_id !== null ? projSumsByRoster.get(m.opponent_roster_id) : undefined;
    const projectedPoints = round2(sums?.starterProj ?? m.projected_points);
    const benchProjectedPoints = round2(sums?.benchProj ?? m.bench_projected_points);
    const opponentProjectedPoints =
      m.opponent_roster_id !== null
        ? round2(oppSums?.starterProj ?? m.opponent_projected_points ?? 0)
        : null;

    return {
      ...m,
      projected_points: projectedPoints,
      opponent_projected_points: opponentProjectedPoints,
      bench_projected_points: benchProjectedPoints,
      points_over_projected: round2(m.points - projectedPoints),
    };
  });
}

/**
 * Pure helper that enforces pre-game projection locking:
 * - In `projections` mode: if a player has already played (`gp > 0` or non-zero actual points)
 *   AND already has a saved projection, preserve that pre-game projection untouched; otherwise
 *   capture the fresh pre-game projection and stamp `projection_captured_at = nowIso`.
 * - In `scores` mode: always preserve any player's already-captured pre-game projection
 *   (`projection_captured_at !== null`) or previously patched `espn_fallback` projection,
 *   only filling in projections when previously missing.
 */
export function applyProjectionLockPolicy(params: {
  mode: 'projections' | 'scores';
  nowIso: string;
  builtMatchups: SleeperMatchupRow[];
  builtPlayers: SleeperMatchupPlayerRow[];
  existingByKey: Map<string, ExistingPlayerProjection>;
  weekStats: Record<string, Record<string, number>>;
}): { matchups: SleeperMatchupRow[]; matchupPlayers: SleeperMatchupPlayerRow[]; updatedProjections: number; lockedPreserved: number } {
  const { mode, nowIso, builtMatchups, builtPlayers, existingByKey, weekStats } = params;

  let updatedProjections = 0;
  let lockedPreserved = 0;

  const finalPlayers: SleeperMatchupPlayerRow[] = builtPlayers.map((row) => {
    const key = `${row.roster_id}:${row.sleeper_player_id}`;
    const prev = existingByKey.get(key);
    const statsForPlayer = weekStats[row.sleeper_player_id];
    const hasPlayed =
      Boolean(statsForPlayer && Number(statsForPlayer.gp ?? 0) > 0) ||
      Math.abs(row.actual_points) > 0;

    const prevIsEspnFallback = prev?.projection_source === 'espn_fallback';
    const shouldPreserveExisting =
      prev &&
      prev.projected_points !== null &&
      (prevIsEspnFallback ||
        (mode === 'scores'
          ? Boolean(prev.projection_captured_at)
          : hasPlayed));

    if (shouldPreserveExisting && prev) {
      lockedPreserved += 1;
      const lockedProj = Number(prev.projected_points);
      return {
        ...row,
        projected_points: lockedProj,
        projected_stats: prev.projected_stats ?? row.projected_stats,
        points_diff: round2(row.actual_points - lockedProj),
        projection_captured_at: prev.projection_captured_at,
        projection_source: prev.projection_source ?? 'sleeper',
      };
    }

    // Fresh pre-game capture (in projections mode for unplayed player) or fallback fill
    if (mode === 'projections' && !hasPlayed && row.projected_points !== null) {
      updatedProjections += 1;
      return {
        ...row,
        projection_captured_at: nowIso,
        projection_source: 'sleeper',
      };
    }

    return {
      ...row,
      projection_captured_at: prev?.projection_captured_at ?? null,
      projection_source: prev?.projection_source ?? 'sleeper',
    };
  });

  const finalMatchups = recomputeMatchupProjectionTotals(builtMatchups, finalPlayers);

  return {
    matchups: finalMatchups,
    matchupPlayers: finalPlayers,
    updatedProjections,
    lockedPreserved,
  };
}

/**
 * Pure helper that patches rows where a player actually scored points (`actual_points != 0`)
 * but Sleeper returned a wiped `0.00` (or null) projection, using ESPN's pre-game projected
 * stat line scored under the league's exact `scoringSettings`.
 */
export function applyEspnFallbackToMatchupRows(params: {
  season: number;
  week: number;
  matchups: SleeperMatchupRow[];
  matchupPlayers: SleeperMatchupPlayerRow[];
  scoringSettings: Record<string, number>;
  espnIndex: EspnWeeklyProjectionIndex;
  espnIdBySleeperId: Map<string, number>;
}): {
  matchups: SleeperMatchupRow[];
  matchupPlayers: SleeperMatchupPlayerRow[];
  patchedCount: number;
} {
  const {
    season,
    week,
    matchups,
    matchupPlayers,
    scoringSettings,
    espnIndex,
    espnIdBySleeperId,
  } = params;

  let patchedCount = 0;

  const nextPlayers = matchupPlayers.map((row) => {
    const isWipedActive =
      Math.abs(row.actual_points) > 0 &&
      (row.projected_points === null || row.projected_points === 0);
    if (!isWipedActive) return row;

    const espnId = espnIdBySleeperId.get(row.sleeper_player_id);
    const normName = normalizePlayerName(row.player_name);
    const stats =
      (espnId !== undefined ? espnIndex.byEspnId.get(`${season}:${espnId}:${week}`) : undefined) ??
      espnIndex.byNormName.get(`${season}:${normName}:${week}`);

    const pts = stats ? computeLeagueFantasyPoints(stats, scoringSettings) : null;
    if (pts === null || pts <= 0) return row;

    patchedCount += 1;
    return {
      ...row,
      projected_points: pts,
      points_diff: round2(row.actual_points - pts),
      projected_stats: stats!,
      projection_source: 'espn_fallback' as const,
    };
  });

  if (patchedCount === 0) {
    return { matchups, matchupPlayers, patchedCount: 0 };
  }

  return {
    matchups: recomputeMatchupProjectionTotals(matchups, nextPlayers),
    matchupPlayers: nextPlayers,
    patchedCount,
  };
}

interface SleeperNflState {
  season: string;
  week: number;
  display_week?: number;
  season_type: string;
}

async function loadPlayerCatalogFromDbAndSleeper(
  client: RateLimitedSleeperClient
): Promise<Map<string, { name: string; position: string; nfl_team: string | null }>> {
  const supabase = getSupabaseAdminClient();
  const catalog = new Map<string, { name: string; position: string; nfl_team: string | null }>();

  const { data: dbPlayers } = await supabase
    .from('players')
    .select('sleeper_id, name, position, nfl_team')
    .not('sleeper_id', 'is', null);

  for (const p of dbPlayers ?? []) {
    if (p.sleeper_id) {
      catalog.set(String(p.sleeper_id), {
        name: p.name,
        position: p.position,
        nfl_team: p.nfl_team ?? null,
      });
    }
  }

  // Only fetch /players/nfl if DB catalog is sparse
  if (catalog.size < 200) {
    const rawPlayers = await client.getJson<Record<string, RawSleeperPlayerCatalogEntry>>('/players/nfl');
    for (const [pid, p] of Object.entries(rawPlayers ?? {})) {
      const name =
        p.full_name ||
        [p.first_name, p.last_name].filter(Boolean).join(' ').trim() ||
        `Player ${pid}`;
      catalog.set(pid, {
        name,
        position: resolveSleeperFantasyPosition(p),
        nfl_team: p.team || null,
      });
    }
  }

  return catalog;
}

export interface WeeklyHarvestResult {
  mode: 'projections' | 'scores';
  season: number;
  weeksProcessed: number[];
  skipped: boolean;
  skipReason?: string;
  matchupsUpserted: number;
  playersUpserted: number;
  updatedProjections: number;
  lockedPreserved: number;
  espnFallbacksPatched: number;
  requestCount: number;
  retryCount: number;
}

async function runWeeklyHarvest(params: {
  mode: 'projections' | 'scores';
  weekOverride?: number;
  delayMs?: number;
  onProgress?: (msg: string) => void;
}): Promise<WeeklyHarvestResult> {
  const { mode, weekOverride, delayMs = 350, onProgress } = params;
  const supabase = getSupabaseAdminClient();
  const client = new RateLimitedSleeperClient({ minIntervalMs: delayMs, onProgress });
  const nowIso = new Date().toISOString();

  const nflState = await client.getJson<SleeperNflState>('/state/nfl');
  const nflSeason = Number(nflState.season);
  const nflWeek = Number(weekOverride ?? nflState.week ?? nflState.display_week ?? 0);

  onProgress?.(
    `[harvest:${mode}] NFL state: season=${nflSeason} season_type=${nflState.season_type} week=${nflWeek}`
  );

  // Fantasy matchups (including fantasy playoffs Weeks 15-17) run during NFL regular season.
  // Allow weekOverride for manual backfills even outside regular season.
  if (!weekOverride && nflState.season_type !== 'regular') {
    return {
      mode,
      season: nflSeason,
      weeksProcessed: [],
      skipped: true,
      skipReason: `nfl_season_type=${nflState.season_type}`,
      matchupsUpserted: 0,
      playersUpserted: 0,
      updatedProjections: 0,
      lockedPreserved: 0,
      espnFallbacksPatched: 0,
      requestCount: client.requestCount,
      retryCount: client.retryCount,
    };
  }

  const { data: activeLeagues, error: leagueErr } = await supabase
    .from('leagues')
    .select('id, sleeper_league_id, season, name')
    .eq('is_active', true);

  if (leagueErr) throw new Error(`Failed loading active leagues: ${leagueErr.message}`);
  if (!activeLeagues || activeLeagues.length === 0) {
    return {
      mode,
      season: nflSeason,
      weeksProcessed: [],
      skipped: true,
      skipReason: 'no_active_leagues',
      matchupsUpserted: 0,
      playersUpserted: 0,
      updatedProjections: 0,
      lockedPreserved: 0,
      espnFallbacksPatched: 0,
      requestCount: client.requestCount,
      retryCount: client.retryCount,
    };
  }

  const playerCatalog = await loadPlayerCatalogFromDbAndSleeper(client);
  const weeksProcessed = new Set<number>();
  let matchupsUpserted = 0;
  let playersUpserted = 0;
  let updatedProjections = 0;
  let lockedPreserved = 0;
  let espnFallbacksPatched = 0;
  const espnIndexBySeason = new Map<number, EspnWeeklyProjectionIndex>();
  let espnIdBySleeperIdCache: Map<string, number> | null = null;

  for (const league of activeLeagues) {
    const dbLeagueId = Number(league.id);
    const sleeperLeagueId = String(league.sleeper_league_id);
    const rawLeague = await client.getJson<RawSleeperLeague>(`/league/${sleeperLeagueId}`);
    const season = Number(rawLeague.season || league.season);
    const settings = (rawLeague.settings ?? {}) as Record<string, unknown>;
    const scoringSettings = rawLeague.scoring_settings ?? {};
    const rosterPositions = rawLeague.roster_positions ?? [];
    const playoffWeekStart = Number(settings.playoff_week_start ?? 15);
    const lastScoredWeek = Number(settings.last_scored_leg ?? 0);

    // Determine which weeks to process
    const candidateWeeks = new Set<number>();
    if (weekOverride) {
      candidateWeeks.add(weekOverride);
    } else if (mode === 'projections') {
      if (nflWeek >= 1 && nflWeek <= 18) candidateWeeks.add(nflWeek);
    } else {
      // Scores mode: harvest both the just-completed week (nflWeek - 1) and current/last_scored_leg
      // because Sleeper advances state.week on Tuesday morning right after MNF!
      if (nflWeek > 1 && nflWeek <= 18) candidateWeeks.add(nflWeek - 1);
      if (nflWeek >= 1 && nflWeek <= 18) candidateWeeks.add(nflWeek);
      if (lastScoredWeek >= 1 && lastScoredWeek <= 18) candidateWeeks.add(lastScoredWeek);
    }

    const users = await client.getJson<RawSleeperUser[]>(`/league/${sleeperLeagueId}/users`);
    const rosters = await client.getJson<RawSleeperRoster[]>(`/league/${sleeperLeagueId}/rosters`);
    const usersById = new Map(users.map((u) => [u.user_id, u]));
    const managersByRosterId = new Map<number, { owner: string | null; team_name: string }>();
    for (const r of rosters) {
      const user = r.owner_id ? usersById.get(r.owner_id) : undefined;
      managersByRosterId.set(r.roster_id, {
        owner: user?.display_name || user?.username || null,
        team_name:
          user?.metadata?.team_name ||
          user?.display_name ||
          user?.username ||
          `Roster ${r.roster_id}`,
      });
    }

    for (const week of [...candidateWeeks].sort((a, b) => a - b)) {
      const rawMatchups = await client.getJson<RawSleeperMatchup[]>(
        `/league/${sleeperLeagueId}/matchups/${week}`
      );
      if (!rawMatchups || rawMatchups.length === 0) {
        onProgress?.(`[harvest:${mode}] Season ${season} Week ${week}: no matchups (skipping)`);
        continue;
      }

      // Skip weeks where every team has matchup_id === null and points === 0 (post-championship week 18)
      const hasAnyMatchup = rawMatchups.some(
        (m) => m.matchup_id !== null || Number(m.points ?? 0) > 0
      );
      if (!hasAnyMatchup) {
        onProgress?.(
          `[harvest:${mode}] Season ${season} Week ${week}: no active matchups (skipping)`
        );
        continue;
      }

      onProgress?.(
        `[harvest:${mode}] Season ${season} Week ${week}: fetching projections + stats...`
      );
      const weekProjections = await client.getJson<Record<string, Record<string, number>>>(
        `/projections/nfl/regular/${season}/${week}`
      );
      const weekStats = await client.getJson<Record<string, Record<string, number>>>(
        `/stats/nfl/regular/${season}/${week}`
      );

      // Load any existing player rows for (league_id, week) to preserve pre-game locked projections
      const { data: existingRows } = await supabase
        .from('sleeper_matchup_players')
        .select(
          'roster_id, sleeper_player_id, projected_points, projected_stats, projection_captured_at, projection_source'
        )
        .eq('league_id', dbLeagueId)
        .eq('week', week);

      const existingByKey = new Map<string, ExistingPlayerProjection>();
      for (const row of existingRows ?? []) {
        existingByKey.set(`${row.roster_id}:${row.sleeper_player_id}`, {
          roster_id: Number(row.roster_id),
          sleeper_player_id: String(row.sleeper_player_id),
          projected_points: row.projected_points != null ? Number(row.projected_points) : null,
          projected_stats: (row.projected_stats as Record<string, number> | null) ?? null,
          projection_captured_at: (row.projection_captured_at as string | null) ?? null,
          projection_source:
            (row.projection_source as 'sleeper' | 'espn_fallback' | null) ?? null,
        });
      }

      const built = buildWeekMatchups({
        leagueId: dbLeagueId,
        season,
        week,
        isPlayoff: week >= playoffWeekStart,
        isWeekScored: week <= lastScoredWeek,
        rosterPositions,
        scoringSettings,
        managersByRosterId,
        playerCatalog,
        rawMatchups,
        weekStats: weekStats ?? {},
        weekProjections: weekProjections ?? {},
      });

      const merged = applyProjectionLockPolicy({
        mode,
        nowIso,
        builtMatchups: built.matchups,
        builtPlayers: built.matchupPlayers,
        existingByKey,
        weekStats: weekStats ?? {},
      });

      let finalMatchups = merged.matchups;
      let finalPlayers = merged.matchupPlayers;

      // In scores mode, if any active player still has a wiped 0.00 projection, fall back to ESPN
      if (mode === 'scores') {
        const hasWipedActive = finalPlayers.some(
          (p) =>
            Math.abs(p.actual_points) > 0 &&
            (p.projected_points === null || p.projected_points === 0)
        );
        if (hasWipedActive) {
          try {
            let espnIndex = espnIndexBySeason.get(season);
            if (!espnIndex) {
              onProgress?.(
                `[harvest:scores] Detected wiped 0.00 projection(s) in ${season} Wk ${week}; fetching ESPN fallback...`
              );
              const catalog = await fetchEspnSeasonCatalog(season, { delayMs });
              espnIndex = indexEspnWeeklyProjections(catalog, season);
              espnIndexBySeason.set(season, espnIndex);
            }
            if (!espnIdBySleeperIdCache) {
              espnIdBySleeperIdCache = new Map<string, number>();
              const rawNfl = await client.getJson<Record<string, { espn_id?: number | null }>>(
                '/players/nfl'
              );
              for (const [sid, p] of Object.entries(rawNfl ?? {})) {
                if (p?.espn_id) espnIdBySleeperIdCache.set(sid, Number(p.espn_id));
              }
            }
            const fallbackResult = applyEspnFallbackToMatchupRows({
              season,
              week,
              matchups: finalMatchups,
              matchupPlayers: finalPlayers,
              scoringSettings,
              espnIndex,
              espnIdBySleeperId: espnIdBySleeperIdCache,
            });
            finalMatchups = fallbackResult.matchups;
            finalPlayers = fallbackResult.matchupPlayers;
            espnFallbacksPatched += fallbackResult.patchedCount;
            if (fallbackResult.patchedCount > 0) {
              onProgress?.(
                `[harvest:scores] Patched ${fallbackResult.patchedCount} wiped row(s) from ESPN in ${season} Wk ${week}.`
              );
            }
          } catch (espnErr) {
            console.error(
              `Non-fatal ESPN fallback error for ${season} Wk ${week}:`,
              espnErr
            );
          }
        }
      }

      const { error: mErr } = await supabase
        .from('sleeper_matchups')
        .upsert(
          finalMatchups.map((m) => ({ ...m, updated_at: nowIso })),
          { onConflict: 'league_id,week,roster_id' }
        );
      if (mErr) throw new Error(`Failed upserting sleeper_matchups week ${week}: ${mErr.message}`);

      for (let i = 0; i < finalPlayers.length; i += 500) {
        const slice = finalPlayers.slice(i, i + 500).map((p) => ({
          ...p,
          updated_at: nowIso,
        }));
        const { error: pErr } = await supabase
          .from('sleeper_matchup_players')
          .upsert(slice, { onConflict: 'league_id,week,roster_id,sleeper_player_id' });
        if (pErr) {
          throw new Error(`Failed upserting sleeper_matchup_players week ${week}: ${pErr.message}`);
        }
      }

      weeksProcessed.add(week);
      matchupsUpserted += finalMatchups.length;
      playersUpserted += finalPlayers.length;
      updatedProjections += merged.updatedProjections;
      lockedPreserved += merged.lockedPreserved;
    }

    // In post-matchup scores mode, also refresh season metadata, standings, brackets, and weekly transactions
    if (mode === 'scores' && weeksProcessed.size > 0) {
      const winnersBracket = await client.getJson<RawSleeperBracketMatch[]>(
        `/league/${sleeperLeagueId}/winners_bracket`
      );
      const losersBracket = await client.getJson<RawSleeperBracketMatch[]>(
        `/league/${sleeperLeagueId}/losers_bracket`
      );
      const finalRanks = deriveFinalRanksFromBrackets(
        winnersBracket ?? [],
        losersBracket ?? [],
        rawLeague.total_rosters,
        Number(settings.playoff_type ?? 0)
      );

      await supabase.from('sleeper_league_seasons').upsert(
        {
          league_id: dbLeagueId,
          sleeper_league_id: sleeperLeagueId,
          previous_league_id: rawLeague.previous_league_id ?? null,
          season,
          name: rawLeague.name,
          status: rawLeague.status,
          total_rosters: rawLeague.total_rosters,
          playoff_week_start: playoffWeekStart,
          last_scored_week: lastScoredWeek,
          current_leg: Number(settings.leg ?? lastScoredWeek),
          draft_id: rawLeague.draft_id ?? null,
          avatar: rawLeague.avatar ?? null,
          roster_positions: rosterPositions,
          scoring_settings: scoringSettings,
          settings,
          metadata: rawLeague.metadata ?? {},
          updated_at: nowIso,
        },
        { onConflict: 'league_id' }
      );

      const managerRows = rosters.map((r) => {
        const user = r.owner_id ? usersById.get(r.owner_id) : undefined;
        const rs = r.settings ?? {};
        return {
          league_id: dbLeagueId,
          season,
          roster_id: r.roster_id,
          owner_id: r.owner_id ?? null,
          co_owners: r.co_owners ?? [],
          username: user?.username ?? null,
          display_name: user?.display_name ?? null,
          team_name:
            user?.metadata?.team_name ||
            user?.display_name ||
            user?.username ||
            `Roster ${r.roster_id}`,
          avatar:
            (typeof user?.metadata?.avatar === 'string' && user.metadata.avatar.trim().length > 0
              ? user.metadata.avatar.trim()
              : null) ??
            user?.avatar ??
            null,
          is_commissioner: Boolean(user?.is_owner),
          wins: Number(rs.wins ?? 0),
          losses: Number(rs.losses ?? 0),
          ties: Number(rs.ties ?? 0),
          fpts: round2(Number(rs.fpts ?? 0) + Number(rs.fpts_decimal ?? 0) / 100),
          fpts_against: round2(
            Number(rs.fpts_against ?? 0) + Number(rs.fpts_against_decimal ?? 0) / 100
          ),
          ppts: round2(Number(rs.ppts ?? 0) + Number(rs.ppts_decimal ?? 0) / 100),
          total_moves: Number(rs.total_moves ?? 0),
          waiver_budget_used: Number(rs.waiver_budget_used ?? 0),
          waiver_position: rs.waiver_position != null ? Number(rs.waiver_position) : null,
          final_rank: finalRanks.get(r.roster_id) ?? null,
          record_string: typeof r.metadata?.record === 'string' ? r.metadata.record : null,
          roster_settings: rs,
          roster_players: (r.players ?? []).map(String),
          roster_taxi: (r.taxi ?? []).map(String),
          roster_reserve: (r.reserve ?? []).map(String),
          updated_at: nowIso,
        };
      });
      await supabase
        .from('sleeper_league_managers')
        .upsert(managerRows, { onConflict: 'league_id,roster_id' });

      const bracketRows = [
        ...(winnersBracket ?? []).map((m) => ({
          league_id: dbLeagueId,
          season,
          bracket_type: 'winners' as const,
          round: m.r,
          match_id: m.m,
          team1_roster_id: m.t1 ?? null,
          team2_roster_id: m.t2 ?? null,
          winner_roster_id: m.w ?? null,
          loser_roster_id: m.l ?? null,
          placement: m.p ?? null,
          team1_from: m.t1_from ?? null,
          team2_from: m.t2_from ?? null,
          raw: m,
          updated_at: nowIso,
        })),
        ...(losersBracket ?? []).map((m) => ({
          league_id: dbLeagueId,
          season,
          bracket_type: 'losers' as const,
          round: m.r,
          match_id: m.m,
          team1_roster_id: m.t1 ?? null,
          team2_roster_id: m.t2 ?? null,
          winner_roster_id: m.w ?? null,
          loser_roster_id: m.l ?? null,
          placement: m.p ?? null,
          team1_from: m.t1_from ?? null,
          team2_from: m.t2_from ?? null,
          raw: m,
          updated_at: nowIso,
        })),
      ];
      if (bracketRows.length > 0) {
        await supabase
          .from('sleeper_playoff_brackets')
          .upsert(bracketRows, { onConflict: 'league_id,bracket_type,match_id' });
      }
    }
  }

  return {
    mode,
    season: nflSeason,
    weeksProcessed: [...weeksProcessed].sort((a, b) => a - b),
    skipped: weeksProcessed.size === 0,
    skipReason: weeksProcessed.size === 0 ? 'no_matchups_for_week' : undefined,
    matchupsUpserted,
    playersUpserted,
    updatedProjections,
    lockedPreserved,
    espnFallbacksPatched,
    requestCount: client.requestCount,
    retryCount: client.retryCount,
  };
}

export async function harvestWeeklyProjections(options: {
  weekOverride?: number;
  delayMs?: number;
  onProgress?: (msg: string) => void;
} = {}): Promise<WeeklyHarvestResult> {
  return runWeeklyHarvest({ mode: 'projections', ...options });
}

export async function harvestWeeklyScores(options: {
  weekOverride?: number;
  delayMs?: number;
  onProgress?: (msg: string) => void;
} = {}): Promise<WeeklyHarvestResult> {
  return runWeeklyHarvest({ mode: 'scores', ...options });
}
