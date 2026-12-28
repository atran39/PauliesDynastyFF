/**
 * CHESSIE's Alpha — Characterizing Heuristic Exercises in Start/Sit Individual Endeavors.
 * Conceived and defined by Rick.
 *
 * Measures start/sit alpha: each manager's actual weekly score minus the actual score
 * they WOULD have scored had they started the legal lineup that maximized Sleeper's
 * projected points.
 */
import type {
  ChessiesAlphaPayload,
  ChessiesAlphaReport,
  ChessiesPlayerSwap,
  ChessiesTrajectoryPoint,
  ProjectionSource,
  TeamChessiesSummary,
  TeamChessiesWeek,
} from './types';

export interface ChessiesMatchupInput {
  league_id: number;
  season: number;
  week: number;
  is_playoff: boolean;
  roster_id: number;
  owner: string | null;
  team_name: string;
  opponent_roster_id: number | null;
  opponent_owner: string | null;
  opponent_points: number | null;
  points: number;
  result: 'W' | 'L' | 'T' | 'BYE' | null;
  starters?: string[] | null;
}

export interface ChessiesPlayerInput {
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
  actual_points: number;
  projected_points: number | null;
  projection_source?: ProjectionSource | null;
}

const SLOT_ELIGIBILITY: Record<string, Set<string>> = {
  QB: new Set(['QB']),
  RB: new Set(['RB', 'FB']),
  WR: new Set(['WR']),
  TE: new Set(['TE']),
  K: new Set(['K']),
  DEF: new Set(['DEF']),
  REC_FLEX: new Set(['WR', 'TE']),
  WRRB_FLEX: new Set(['WR', 'RB', 'FB']),
  FLEX: new Set(['RB', 'FB', 'WR', 'TE']),
  SUPER_FLEX: new Set(['QB', 'RB', 'FB', 'WR', 'TE']),
  IDP_FLEX: new Set(['DL', 'LB', 'DB']),
};

const SLOT_PRIORITY: Record<string, number> = {
  QB: 1,
  RB: 1,
  WR: 1,
  TE: 1,
  K: 1,
  DEF: 1,
  REC_FLEX: 2,
  WRRB_FLEX: 2,
  FLEX: 3,
  SUPER_FLEX: 4,
  IDP_FLEX: 4,
};

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function isEligibleForSlot(position: string, slot: string): boolean {
  const allowed = SLOT_ELIGIBILITY[slot];
  if (!allowed) return position === slot;
  return allowed.has(position);
}

/**
 * Select the globally optimal legal starting lineup for a given roster according to
 * `scoreKey` ('projected' or 'actual').
 *
 * Filling slots in strictly increasing generality (dedicated -> REC_FLEX -> FLEX -> SUPER_FLEX)
 * solves the nested-eligibility matroid optimally. Projected points are compared rounded to
 * 2 decimal places (matching Sleeper's UI display), and ties prefer players the manager actually
 * started so identical projections never fabricate fake overrides.
 */
export function selectOptimalLineup(
  roster: ChessiesPlayerInput[],
  rosterPositions: string[],
  mode: 'projected' | 'actual'
): Array<{ slot: string; player: ChessiesPlayerInput }> {
  const starterSlots = rosterPositions
    .filter((pos) => pos !== 'BN' && pos !== 'IR' && pos !== 'TAXI')
    .map((slot, originalIdx) => ({
      slot,
      originalIdx,
      priority: SLOT_PRIORITY[slot] ?? 5,
    }))
    .sort((a, b) => a.priority - b.priority || a.originalIdx - b.originalIdx);

  const used = new Set<string>();
  const picked: Array<{ slot: string; originalIdx: number; player: ChessiesPlayerInput }> = [];

  for (const { slot, originalIdx } of starterSlots) {
    let best: ChessiesPlayerInput | null = null;
    let bestScore = -Infinity;

    for (const p of roster) {
      if (used.has(p.sleeper_player_id)) continue;
      if (!isEligibleForSlot(p.position, slot)) continue;

      const score =
        mode === 'projected'
          ? round2(Number(p.projected_points ?? 0))
          : Number(p.actual_points ?? 0);

      if (best === null) {
        best = p;
        bestScore = score;
        continue;
      }

      if (score > bestScore + 1e-9) {
        best = p;
        bestScore = score;
      } else if (Math.abs(score - bestScore) <= 1e-9) {
        // Tie-breaker: prefer player manager actually started, then higher actual points, then ID
        if (p.is_starter !== best.is_starter) {
          if (p.is_starter) best = p;
        } else if (p.actual_points !== best.actual_points) {
          if (p.actual_points > best.actual_points) best = p;
        } else if (p.sleeper_player_id < best.sleeper_player_id) {
          best = p;
        }
      }
    }

    if (best) {
      used.add(best.sleeper_player_id);
      picked.push({ slot, originalIdx, player: best });
    }
  }

  picked.sort((a, b) => a.originalIdx - b.originalIdx);
  return picked.map(({ slot, player }) => ({ slot, player }));
}

/**
 * Compute a complete CHESSIE's Alpha report for a single season.
 */
export function computeChessiesSeasonReport(params: {
  season: number;
  rosterPositions: string[];
  lastScoredWeek: number;
  matchups: ChessiesMatchupInput[];
  players: ChessiesPlayerInput[];
  teamNameByOwner?: Record<string, string>;
}): ChessiesAlphaReport | null {
  const { season, rosterPositions, lastScoredWeek, matchups, players, teamNameByOwner = {} } = params;

  const scoredMatchups = matchups.filter(
    (m) =>
      m.week <= lastScoredWeek &&
      (m.points > 0 || m.result !== null) &&
      // Exclude teams not involved in a real matchup that week (e.g. playoff BYEs / eliminated teams)
      m.result !== 'BYE' &&
      m.opponent_roster_id !== null
  );
  if (scoredMatchups.length === 0) return null;

  // Index player rows by `${week}:${roster_id}`
  const playersByWeekRoster = new Map<string, ChessiesPlayerInput[]>();
  for (const p of players) {
    if (p.week > lastScoredWeek) continue;
    const key = `${p.week}:${p.roster_id}`;
    const list = playersByWeekRoster.get(key);
    if (list) list.push(p);
    else playersByWeekRoster.set(key, [p]);
  }

  const weeksSet = new Set<number>();
  const playoffWeeksSet = new Set<number>();
  const weeksByOwner = new Map<string, { teamName: string; weeks: TeamChessiesWeek[] }>();

  for (const m of scoredMatchups) {
    const owner = m.owner || `roster_${m.roster_id}`;
    const teamName = teamNameByOwner[owner] || m.team_name || owner;
    const roster = playersByWeekRoster.get(`${m.week}:${m.roster_id}`) ?? [];
    if (roster.length === 0) continue;

    weeksSet.add(m.week);
    if (m.is_playoff) playoffWeeksSet.add(m.week);

    const actualStarters = roster.filter((p) => p.is_starter);
    const actualScore = round2(m.points);
    const actualStarterProjSum = round2(
      actualStarters.reduce((s, p) => s + Number(p.projected_points ?? 0), 0)
    );

    const projOptimal = selectOptimalLineup(roster, rosterPositions, 'projected');
    const actualOptimal = selectOptimalLineup(roster, rosterPositions, 'actual');

    const projOptimalProjectedPoints = round2(
      projOptimal.reduce((s, x) => s + Number(x.player.projected_points ?? 0), 0)
    );
    const projOptimalActualPoints = round2(
      projOptimal.reduce((s, x) => s + Number(x.player.actual_points ?? 0), 0)
    );
    const maxPfActualPoints = round2(
      actualOptimal.reduce((s, x) => s + Number(x.player.actual_points ?? 0), 0)
    );

    const chessiesAlpha = round2(actualScore - projOptimalActualPoints);

    const actualStarterIds = new Set(actualStarters.map((p) => p.sleeper_player_id));
    const projOptimalIds = new Set(projOptimal.map((x) => x.player.sleeper_player_id));
    const projSlotByPid = new Map(projOptimal.map((x) => [x.player.sleeper_player_id, x.slot]));

    const swappedIn: ChessiesPlayerSwap[] = actualStarters
      .filter((p) => !projOptimalIds.has(p.sleeper_player_id))
      .map((p) => ({
        sleeperPlayerId: p.sleeper_player_id,
        name: p.player_name,
        position: p.position,
        nflTeam: p.nfl_team,
        slot: p.starter_slot,
        projectedPoints: round2(Number(p.projected_points ?? 0)),
        actualPoints: round2(Number(p.actual_points ?? 0)),
        projectionSource: p.projection_source ?? 'sleeper',
      }))
      .sort((a, b) => b.actualPoints - a.actualPoints);

    // If a manager left one or more starter slots empty ("0" in Sleeper's starters array)
    // while Sleeper's projected-optimal lineup had an eligible player to fill it, surface
    // the empty slot under its position type in `swappedIn`.
    const starterSlots = rosterPositions.filter(
      (pos) => pos !== 'BN' && pos !== 'IR' && pos !== 'TAXI'
    );
    const missingStarterCount = Math.max(0, projOptimal.length - actualStarters.length);
    if (missingStarterCount > 0) {
      const emptySlots: Array<{ idx: number; slot: string }> = [];
      if (Array.isArray(m.starters) && m.starters.length > 0) {
        starterSlots.forEach((slot, idx) => {
          const pid = m.starters?.[idx];
          if (!pid || pid === '0') {
            emptySlots.push({ idx, slot });
          }
        });
      }
      // Fallback if `m.starters` wasn't provided: infer missing slots from unmatched projOptimal slots
      if (emptySlots.length === 0) {
        for (let i = 0; i < missingStarterCount; i++) {
          const fallbackSlot = projOptimal[projOptimal.length - 1 - i]?.slot ?? 'FLEX';
          emptySlots.push({ idx: i, slot: fallbackSlot });
        }
      }
      for (const { idx, slot } of emptySlots.slice(0, missingStarterCount)) {
        swappedIn.push({
          sleeperPlayerId: `empty_${idx}_${slot}`,
          name: 'Empty Slot',
          position: slot === 'SUPER_FLEX' ? 'SF' : slot,
          nflTeam: null,
          slot,
          projectedPoints: 0,
          actualPoints: 0,
          isEmptySlot: true,
        });
      }
    }

    const swappedOut: ChessiesPlayerSwap[] = projOptimal
      .filter((x) => !actualStarterIds.has(x.player.sleeper_player_id))
      .map((x) => ({
        sleeperPlayerId: x.player.sleeper_player_id,
        name: x.player.player_name,
        position: x.player.position,
        nflTeam: x.player.nfl_team,
        slot: projSlotByPid.get(x.player.sleeper_player_id) ?? x.slot,
        projectedPoints: round2(Number(x.player.projected_points ?? 0)),
        actualPoints: round2(Number(x.player.actual_points ?? 0)),
        projectionSource: x.player.projection_source ?? 'sleeper',
      }))
      .sort((a, b) => b.actualPoints - a.actualPoints);

    const espnFallbackPlayers = roster
      .filter(
        (p) =>
          p.projection_source &&
          p.projection_source !== 'sleeper' &&
          (p.is_starter || projOptimalIds.has(p.sleeper_player_id))
      )
      .map((p) => `${p.player_name} (${round2(Number(p.projected_points ?? 0)).toFixed(1)})`);

    // Did CHESSIE's Alpha change the W/L outcome of the matchup against opponent's actual score?
    let outcomeImpact: 'won_by_alpha' | 'lost_by_alpha' | 'none' = 'none';
    if (m.opponent_points !== null && (m.result === 'W' || m.result === 'L')) {
      if (m.result === 'W' && projOptimalActualPoints < m.opponent_points) {
        outcomeImpact = 'won_by_alpha';
      } else if (m.result === 'L' && projOptimalActualPoints > m.opponent_points) {
        outcomeImpact = 'lost_by_alpha';
      }
    }

    const weekRow: TeamChessiesWeek = {
      season,
      week: m.week,
      isPlayoff: m.is_playoff,
      owner,
      teamName,
      opponentOwner: m.opponent_owner,
      opponentPoints: m.opponent_points,
      result: m.result,
      actualPoints: actualScore,
      actualProjectedPoints: actualStarterProjSum,
      projOptimalProjectedPoints,
      projOptimalActualPoints,
      maxPfActualPoints,
      chessiesAlpha,
      cumulativeAlpha: 0, // populated below after chronological sort
      swapCount: Math.max(swappedIn.length, swappedOut.length),
      swappedIn,
      swappedOut,
      espnFallbackPlayers,
      outcomeImpact,
    };

    const existing = weeksByOwner.get(owner);
    if (existing) existing.weeks.push(weekRow);
    else weeksByOwner.set(owner, { teamName, weeks: [weekRow] });
  }

  const orderedWeeks = [...weeksSet].sort((a, b) => a - b);
  if (orderedWeeks.length === 0) return null;

  const teams: TeamChessiesSummary[] = [];
  const allWeekCalls: TeamChessiesWeek[] = [];

  for (const [owner, entry] of weeksByOwner.entries()) {
    entry.weeks.sort((a, b) => a.week - b.week);

    let running = 0;
    let regAlpha = 0;
    let playoffAlpha = 0;
    let overrideWeeks = 0;
    let positiveOverrideWeeks = 0;
    let totalSwaps = 0;
    let winsGainedFromAlpha = 0;
    let lossesFromNegativeAlpha = 0;
    let totalActualPoints = 0;
    let totalProjOptimalActualPoints = 0;

    for (const w of entry.weeks) {
      running = round2(running + w.chessiesAlpha);
      w.cumulativeAlpha = running;
      totalActualPoints += w.actualPoints;
      totalProjOptimalActualPoints += w.projOptimalActualPoints;
      if (w.isPlayoff) playoffAlpha += w.chessiesAlpha;
      else regAlpha += w.chessiesAlpha;

      if (w.swapCount > 0) {
        overrideWeeks += 1;
        totalSwaps += w.swapCount;
        if (w.chessiesAlpha > 0) positiveOverrideWeeks += 1;
        allWeekCalls.push(w);
      }

      if (w.outcomeImpact === 'won_by_alpha') winsGainedFromAlpha += 1;
      if (w.outcomeImpact === 'lost_by_alpha') lossesFromNegativeAlpha += 1;
    }

    const totalAlpha = round2(regAlpha + playoffAlpha);
    const sortedByAlpha = [...entry.weeks].sort((a, b) => b.chessiesAlpha - a.chessiesAlpha);
    const bestWeek = sortedByAlpha[0] ?? null;
    const worstWeek = sortedByAlpha[sortedByAlpha.length - 1] ?? null;

    teams.push({
      owner,
      teamName: entry.teamName,
      weeksPlayed: entry.weeks.length,
      totalActualPoints: round2(totalActualPoints),
      totalProjOptimalActualPoints: round2(totalProjOptimalActualPoints),
      regularSeasonAlpha: round2(regAlpha),
      playoffAlpha: round2(playoffAlpha),
      totalAlpha,
      avgWeeklyAlpha: round2(totalAlpha / Math.max(entry.weeks.length, 1)),
      overrideWeeks,
      positiveOverrideWeeks,
      overrideWinRatePct:
        overrideWeeks > 0 ? round2((positiveOverrideWeeks / overrideWeeks) * 100) : 0,
      totalSwaps,
      winsGainedFromAlpha,
      lossesFromNegativeAlpha,
      bestWeek,
      worstWeek,
      weekly: entry.weeks,
    });
  }

  teams.sort((a, b) => b.totalAlpha - a.totalAlpha);

  // Build week-by-week cumulative trajectory for every manager
  const trajectory: ChessiesTrajectoryPoint[] = orderedWeeks.map((week) => {
    const cumulativeAlpha: Record<string, number> = {};
    const weeklyAlpha: Record<string, number> = {};
    for (const t of teams) {
      const wRow = t.weekly.find((w) => w.week === week);
      if (wRow) {
        cumulativeAlpha[t.owner] = wRow.cumulativeAlpha;
        weeklyAlpha[t.owner] = wRow.chessiesAlpha;
      } else {
        // Carry forward last known cumulative alpha if manager had no entry
        const prev = [...t.weekly].reverse().find((w) => w.week < week);
        cumulativeAlpha[t.owner] = prev?.cumulativeAlpha ?? 0;
        weeklyAlpha[t.owner] = 0;
      }
    }
    return {
      key: `${season}-W${week}`,
      season,
      week,
      label: `Wk ${week}`,
      isPlayoff: playoffWeeksSet.has(week),
      cumulativeAlpha,
      weeklyAlpha,
    };
  });

  const sortedCallsDesc = [...allWeekCalls].sort((a, b) => b.chessiesAlpha - a.chessiesAlpha);
  const bestCalls = sortedCallsDesc.filter((c) => c.chessiesAlpha > 0).slice(0, 8);
  const worstCalls = [...allWeekCalls]
    .sort((a, b) => a.chessiesAlpha - b.chessiesAlpha)
    .filter((c) => c.chessiesAlpha < 0)
    .slice(0, 8);

  const leagueAvgAlpha =
    teams.length > 0
      ? round2(teams.reduce((s, t) => s + t.totalAlpha, 0) / teams.length)
      : 0;

  const espnFallbackCount = teams.reduce(
    (sum, t) => sum + t.weekly.reduce((ws, w) => ws + w.espnFallbackPlayers.length, 0),
    0
  );

  return {
    season,
    weeksCount: orderedWeeks.length,
    maxWeek: orderedWeeks[orderedWeeks.length - 1],
    leagueAvgAlpha,
    espnFallbackCount,
    teams,
    trajectory,
    bestCalls,
    worstCalls,
  };
}

/**
 * Combine multiple seasons into a multi-season All-Time CHESSIE's Alpha report.
 */
export function buildChessiesAlphaPayload(
  seasonReports: ChessiesAlphaReport[]
): ChessiesAlphaPayload {
  const ordered = [...seasonReports].sort((a, b) => a.season - b.season);
  const bySeason: Record<number, ChessiesAlphaReport> = {};
  for (const r of ordered) {
    bySeason[r.season] = r;
  }

  if (ordered.length === 0) {
    return { seasons: [], bySeason, allTime: null };
  }

  if (ordered.length === 1) {
    return {
      seasons: ordered.map((r) => r.season),
      bySeason,
      allTime: ordered[0],
    };
  }

  // Merge all seasons chronologically for All-Time trajectory & totals
  const ownerMap = new Map<string, { teamName: string; weeks: TeamChessiesWeek[] }>();
  for (const rep of ordered) {
    for (const t of rep.teams) {
      const existing = ownerMap.get(t.owner);
      const copiedWeeks = t.weekly.map((w) => ({ ...w }));
      if (existing) {
        existing.teamName = t.teamName; // latest season team name
        existing.weeks.push(...copiedWeeks);
      } else {
        ownerMap.set(t.owner, { teamName: t.teamName, weeks: copiedWeeks });
      }
    }
  }

  const allTeams: TeamChessiesSummary[] = [];
  const allCalls: TeamChessiesWeek[] = [];

  for (const [owner, entry] of ownerMap.entries()) {
    entry.weeks.sort((a, b) => a.season - b.season || a.week - b.week);
    let running = 0;
    let regAlpha = 0;
    let playoffAlpha = 0;
    let overrideWeeks = 0;
    let positiveOverrideWeeks = 0;
    let totalSwaps = 0;
    let winsGainedFromAlpha = 0;
    let lossesFromNegativeAlpha = 0;
    let totalActualPoints = 0;
    let totalProjOptimalActualPoints = 0;

    for (const w of entry.weeks) {
      running = round2(running + w.chessiesAlpha);
      w.cumulativeAlpha = running;
      totalActualPoints += w.actualPoints;
      totalProjOptimalActualPoints += w.projOptimalActualPoints;
      if (w.isPlayoff) playoffAlpha += w.chessiesAlpha;
      else regAlpha += w.chessiesAlpha;
      if (w.swapCount > 0) {
        overrideWeeks += 1;
        totalSwaps += w.swapCount;
        if (w.chessiesAlpha > 0) positiveOverrideWeeks += 1;
        allCalls.push(w);
      }
      if (w.outcomeImpact === 'won_by_alpha') winsGainedFromAlpha += 1;
      if (w.outcomeImpact === 'lost_by_alpha') lossesFromNegativeAlpha += 1;
    }

    const totalAlpha = round2(regAlpha + playoffAlpha);
    const byAlpha = [...entry.weeks].sort((a, b) => b.chessiesAlpha - a.chessiesAlpha);

    allTeams.push({
      owner,
      teamName: entry.teamName,
      weeksPlayed: entry.weeks.length,
      totalActualPoints: round2(totalActualPoints),
      totalProjOptimalActualPoints: round2(totalProjOptimalActualPoints),
      regularSeasonAlpha: round2(regAlpha),
      playoffAlpha: round2(playoffAlpha),
      totalAlpha,
      avgWeeklyAlpha: round2(totalAlpha / Math.max(entry.weeks.length, 1)),
      overrideWeeks,
      positiveOverrideWeeks,
      overrideWinRatePct:
        overrideWeeks > 0 ? round2((positiveOverrideWeeks / overrideWeeks) * 100) : 0,
      totalSwaps,
      winsGainedFromAlpha,
      lossesFromNegativeAlpha,
      bestWeek: byAlpha[0] ?? null,
      worstWeek: byAlpha[byAlpha.length - 1] ?? null,
      weekly: entry.weeks,
    });
  }

  allTeams.sort((a, b) => b.totalAlpha - a.totalAlpha);

  const trajectory: ChessiesTrajectoryPoint[] = [];
  for (const rep of ordered) {
    for (const pt of rep.trajectory) {
      const cumulativeAlpha: Record<string, number> = {};
      const weeklyAlpha: Record<string, number> = {};
      for (const t of allTeams) {
        const wRow = t.weekly.find((w) => w.season === pt.season && w.week === pt.week);
        if (wRow) {
          cumulativeAlpha[t.owner] = wRow.cumulativeAlpha;
          weeklyAlpha[t.owner] = wRow.chessiesAlpha;
        } else {
          const prev = [...t.weekly]
            .reverse()
            .find((w) => w.season < pt.season || (w.season === pt.season && w.week < pt.week));
          cumulativeAlpha[t.owner] = prev?.cumulativeAlpha ?? 0;
          weeklyAlpha[t.owner] = 0;
        }
      }
      trajectory.push({
        key: `${pt.season}-W${pt.week}`,
        season: pt.season,
        week: pt.week,
        label: `'${String(pt.season).slice(-2)} W${pt.week}`,
        isPlayoff: pt.isPlayoff,
        cumulativeAlpha,
        weeklyAlpha,
      });
    }
  }

  const allTime: ChessiesAlphaReport = {
    season: 0,
    weeksCount: trajectory.length,
    maxWeek: trajectory.length,
    leagueAvgAlpha:
      allTeams.length > 0
        ? round2(allTeams.reduce((s, t) => s + t.totalAlpha, 0) / allTeams.length)
        : 0,
    espnFallbackCount: allTeams.reduce(
      (sum, t) => sum + t.weekly.reduce((ws, w) => ws + w.espnFallbackPlayers.length, 0),
      0
    ),
    teams: allTeams,
    trajectory,
    bestCalls: [...allCalls]
      .sort((a, b) => b.chessiesAlpha - a.chessiesAlpha)
      .filter((c) => c.chessiesAlpha > 0)
      .slice(0, 8),
    worstCalls: [...allCalls]
      .sort((a, b) => a.chessiesAlpha - b.chessiesAlpha)
      .filter((c) => c.chessiesAlpha < 0)
      .slice(0, 8),
  };

  return {
    seasons: [...ordered.map((r) => r.season)].reverse(),
    bySeason,
    allTime,
  };
}

export interface ManagerOverrideWeekRef {
  season: number;
  week: number;
  isPlayoff: boolean;
  actualPoints: number;
  projectedPoints: number;
  weekAlpha: number;
}

export interface ManagerOverrideBiasEntry {
  sleeperPlayerId: string;
  name: string;
  position: string;
  nflTeam: string | null;
  count: number;
  totalActualPoints: number;
  totalProjectedPoints: number;
  avgActualPoints: number;
  avgProjectedPoints: number;
  netWeekAlpha: number;
  weeks: ManagerOverrideWeekRef[];
}

export interface ManagerOverrideBiasSummary {
  lovers: ManagerOverrideBiasEntry[];
  haters: ManagerOverrideBiasEntry[];
}

/**
 * Aggregate a manager's most frequently overridden players in both directions:
 * - `lovers`: players repeatedly started over Sleeper's projected-optimal recommendation (`swappedIn`)
 * - `haters`: players repeatedly benched despite Sleeper recommending them (`swappedOut`)
 * Empty starter slots are excluded so blank lineups never appear as a loved/hated player.
 */
export function summarizeManagerOverrideBias(
  weekly: TeamChessiesWeek[]
): ManagerOverrideBiasSummary {
  const accumulate = (direction: 'in' | 'out'): ManagerOverrideBiasEntry[] => {
    const byPlayer = new Map<string, ManagerOverrideBiasEntry>();

    for (const w of weekly) {
      const list = direction === 'in' ? w.swappedIn : w.swappedOut;
      for (const p of list) {
        if (p.isEmptySlot) continue;
        const existing = byPlayer.get(p.sleeperPlayerId);
        const wkRef: ManagerOverrideWeekRef = {
          season: w.season,
          week: w.week,
          isPlayoff: w.isPlayoff,
          actualPoints: p.actualPoints,
          projectedPoints: p.projectedPoints,
          weekAlpha: w.chessiesAlpha,
        };
        if (existing) {
          existing.count += 1;
          existing.totalActualPoints = round2(existing.totalActualPoints + p.actualPoints);
          existing.totalProjectedPoints = round2(
            existing.totalProjectedPoints + p.projectedPoints
          );
          existing.netWeekAlpha = round2(existing.netWeekAlpha + w.chessiesAlpha);
          existing.weeks.push(wkRef);
        } else {
          byPlayer.set(p.sleeperPlayerId, {
            sleeperPlayerId: p.sleeperPlayerId,
            name: p.name,
            position: p.position,
            nflTeam: p.nflTeam,
            count: 1,
            totalActualPoints: round2(p.actualPoints),
            totalProjectedPoints: round2(p.projectedPoints),
            avgActualPoints: round2(p.actualPoints),
            avgProjectedPoints: round2(p.projectedPoints),
            netWeekAlpha: round2(w.chessiesAlpha),
            weeks: [wkRef],
          });
        }
      }
    }

    const entries = [...byPlayer.values()].map((e) => ({
      ...e,
      avgActualPoints: round2(e.totalActualPoints / e.count),
      avgProjectedPoints: round2(e.totalProjectedPoints / e.count),
    }));

    entries.sort(
      (a, b) =>
        b.count - a.count ||
        Math.abs(b.netWeekAlpha) - Math.abs(a.netWeekAlpha) ||
        b.totalActualPoints - a.totalActualPoints ||
        a.name.localeCompare(b.name)
    );

    return entries;
  };

  return {
    lovers: accumulate('in'),
    haters: accumulate('out'),
  };
}
