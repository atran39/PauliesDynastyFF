import type {
  InjuryImpactPayload,
  InjuryImpactReport,
  InjuryPositionBreakdown,
  PlayerInjuryImpactItem,
  TeamInjuryImpactSummary,
} from './types';

export interface InjuryMatchupPlayerInput {
  season: number;
  week: number;
  owner: string;
  sleeper_player_id: string;
  player_name: string;
  position: string;
  nfl_team: string | null;
  is_starter: boolean;
  actual_points: number;
  projected_points: number;
  adp_dd_ppr?: number | null;
}

export interface PreseasonPlayerRankInput {
  season: number;
  sleeper_player_id: string;
  redraft_value: number;
  dynasty_value: number;
  overall_rank: number | null;
}

export interface StartupDraftPickInput {
  season: number;
  sleeper_player_id: string;
  pick_no: number;
}

export interface OfficialInjuryInput {
  season: number;
  week: number;
  sleeper_player_id: string;
  injury_status: string;
  primary_injury: string | null;
}

const TRACKED_POSITIONS = new Set(['QB', 'RB', 'WR', 'TE']);
const MIN_PRE_INJURY_EXP_PPG = 4.0;
const MIN_MID_GAME_EXIT_PROJ = 6.0;
const MAX_MID_GAME_EXIT_ACTUAL_RATIO = 0.5;
const FALLBACK_WAIVER_ADP = 240;

const INJURY_STATUS_PRIORITY: Record<string, number> = {
  IR: 6,
  PUP: 5,
  NFI: 5,
  Out: 4,
  Doubtful: 3,
  'Inactive (Q)': 2,
  'Left Early': 1,
};

function pickHigherSeverityStatus(
  current: string | null,
  candidate: string | null
): string | null {
  if (!candidate) return current;
  if (!current) return candidate;
  const curScore = INJURY_STATUS_PRIORITY[current] ?? 0;
  const candScore = INJURY_STATUS_PRIORITY[candidate] ?? 0;
  return candScore > curScore ? candidate : current;
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

/**
 * Smooth draft-capital / ADP multiplier centered around 1.0x at ADP #76:
 * - ADP #1   -> 4.00x
 * - ADP #12  -> 2.78x
 * - ADP #24  -> 2.08x
 * - ADP #48  -> 1.39x
 * - ADP #76  -> 1.00x
 * - ADP #120 -> 0.69x
 * - ADP #200 -> 0.45x
 */
export function computeAdpMultiplier(adpRank: number): number {
  const clamped = Math.max(1, Math.min(360, adpRank));
  return round2(100 / (clamped + 24));
}

/**
 * Conservative position-and-ADP baseline expected PPG used only when a valued
 * pre-season player (top-280 dynasty/redraft, excluding unranked waiver pickups)
 * misses the entire season on IR/PUP/NFI (0 active weeks).
 */
function estimatePreseasonExpPpg(
  position: string,
  adpRank: number,
  adpSource: PlayerInjuryImpactItem['adpSource']
): number {
  if (adpSource === 'waiver' || adpRank > 280) return 0;
  const pos = position.toUpperCase();
  if (pos === 'QB') return round2(Math.max(6.5, 20.5 - adpRank * 0.055));
  if (pos === 'RB') return round2(Math.max(4.5, 16.5 - adpRank * 0.05));
  if (pos === 'WR') return round2(Math.max(4.5, 16.0 - adpRank * 0.048));
  if (pos === 'TE') return round2(Math.max(4.2, 13.0 - adpRank * 0.038));
  return 0;
}

/**
 * Dynamically detect each NFL team's bye week per season (Weeks 5–14) from
 * active-caliber rostered players sitting simultaneously with 0 proj & 0 actual.
 */
export function detectNflByeWeeksBySeason(
  rows: InjuryMatchupPlayerInput[]
): Map<string, number> {
  // Identify players who are active in >= 4 weeks during that season
  const activeCountBySeasonPlayer = new Map<string, number>();
  for (const r of rows) {
    if (!r.nfl_team) continue;
    if (r.projected_points > 1 || r.actual_points > 0) {
      const k = `${r.season}:${r.sleeper_player_id}`;
      activeCountBySeasonPlayer.set(k, (activeCountBySeasonPlayer.get(k) ?? 0) + 1);
    }
  }

  // Track inactive rate per (season, nfl_team, week) in weeks 5..14
  const stats = new Map<string, { season: number; nflTeam: string; week: number; total: number; zeros: number }>();
  for (const r of rows) {
    if (!r.nfl_team || r.week < 5 || r.week > 14) continue;
    const pk = `${r.season}:${r.sleeper_player_id}`;
    if ((activeCountBySeasonPlayer.get(pk) ?? 0) < 4) continue;
    const key = `${r.season}:${r.nfl_team}:${r.week}`;
    let entry = stats.get(key);
    if (!entry) {
      entry = { season: r.season, nflTeam: r.nfl_team, week: r.week, total: 0, zeros: 0 };
      stats.set(key, entry);
    }
    entry.total += 1;
    if (r.projected_points <= 0.5 && r.actual_points === 0) {
      entry.zeros += 1;
    }
  }

  // Pick single best bye week per (season, nfl_team)
  const bestByTeam = new Map<string, { week: number; rate: number; zeros: number }>();
  for (const s of stats.values()) {
    const rate = s.total > 0 ? s.zeros / s.total : 0;
    if (rate < 0.55 || s.zeros < 2) continue;
    const tk = `${s.season}:${s.nflTeam}`;
    const prev = bestByTeam.get(tk);
    if (!prev || rate > prev.rate || (rate === prev.rate && s.zeros > prev.zeros)) {
      bestByTeam.set(tk, { week: s.week, rate, zeros: s.zeros });
    }
  }

  const byeMap = new Map<string, number>();
  for (const [tk, best] of bestByTeam.entries()) {
    byeMap.set(tk, best.week);
  }
  return byeMap;
}

/**
 * Build per-(season, sleeper_player_id) pre-season ADP / market rank lookup.
 */
function buildAdpLookup(
  preseasonRanks: PreseasonPlayerRankInput[],
  startupPicks: StartupDraftPickInput[],
  matchupRows: InjuryMatchupPlayerInput[]
): Map<string, { rank: number; source: PlayerInjuryImpactItem['adpSource'] }> {
  const lookup = new Map<string, { rank: number; source: PlayerInjuryImpactItem['adpSource'] }>();

  // 1. Pre-season FantasyCalc Redraft Rank per season (highest fidelity for single-season production)
  const bySeason = new Map<number, PreseasonPlayerRankInput[]>();
  for (const r of preseasonRanks) {
    const list = bySeason.get(r.season) ?? [];
    list.push(r);
    bySeason.set(r.season, list);
  }

  for (const [season, list] of bySeason.entries()) {
    const withRedraft = list
      .filter((r) => r.redraft_value > 0)
      .sort((a, b) => b.redraft_value - a.redraft_value || (a.overall_rank ?? 999) - (b.overall_rank ?? 999));

    withRedraft.forEach((r, idx) => {
      lookup.set(`${season}:${r.sleeper_player_id}`, {
        rank: idx + 1,
        source: 'redraft',
      });
    });

    // Players without redraft_value: assign rank below the redraft pool using dynasty overall_rank
    const withoutRedraft = list
      .filter((r) => r.redraft_value <= 0)
      .sort((a, b) => (a.overall_rank ?? 999) - (b.overall_rank ?? 999) || b.dynasty_value - a.dynasty_value);

    const baseOffset = withRedraft.length;
    withoutRedraft.forEach((r, idx) => {
      const key = `${season}:${r.sleeper_player_id}`;
      if (!lookup.has(key)) {
        lookup.set(key, {
          rank: Math.min(320, baseOffset + idx + 1),
          source: 'dynasty',
        });
      }
    });
  }

  // 2. Startup draft pick fallback (for players drafted in startup who weren't in redraft pool)
  for (const dp of startupPicks) {
    const key = `${dp.season}:${dp.sleeper_player_id}`;
    const existing = lookup.get(key);
    if (!existing || existing.source === 'dynasty') {
      lookup.set(key, { rank: dp.pick_no, source: 'startup' });
    }
  }

  // 3. Sleeper projected_stats.adp_dd_ppr fallback (if present on any weekly row)
  for (const m of matchupRows) {
    if (m.adp_dd_ppr && m.adp_dd_ppr > 0) {
      const key = `${m.season}:${m.sleeper_player_id}`;
      if (!lookup.has(key)) {
        lookup.set(key, { rank: Math.round(m.adp_dd_ppr), source: 'sleeper_adp' });
      }
    }
  }

  return lookup;
}

function emptyPosBreakdown(): InjuryPositionBreakdown {
  return { QB: 0, RB: 0, WR: 0, TE: 0 };
}

function addPosValue(
  bucket: InjuryPositionBreakdown,
  position: string,
  val: number
): void {
  const pos = position.toUpperCase();
  if (pos === 'QB' || pos === 'RB' || pos === 'WR' || pos === 'TE') {
    bucket[pos] = round1(bucket[pos] + val);
  }
}

function computeInjuryImpactForWeekCap(params: {
  rows: InjuryMatchupPlayerInput[];
  byeBySeasonTeam: Map<string, number>;
  adpLookup: Map<string, { rank: number; source: PlayerInjuryImpactItem['adpSource'] }>;
  officialByKey: Map<string, OfficialInjuryInput>;
  maxOfficialWeekBySeason: Map<number, number>;
  teamNameByOwner: Record<string, string>;
  allOwners: string[];
  maxWeek: number;
}): InjuryImpactReport {
  const {
    rows,
    byeBySeasonTeam,
    adpLookup,
    officialByKey,
    maxOfficialWeekBySeason,
    teamNameByOwner,
    allOwners,
    maxWeek,
  } = params;

  // Exclude unplayed future weeks beyond the latest week with actual scored points in each season
  const maxPlayedWeekBySeason = new Map<number, number>();
  for (const r of rows) {
    if (r.actual_points > 0) {
      const prev = maxPlayedWeekBySeason.get(r.season) ?? 0;
      if (r.week > prev) maxPlayedWeekBySeason.set(r.season, r.week);
    }
  }

  const scopedRows = rows.filter((r) => {
    if (r.week < 1 || r.week > maxWeek) return false;
    if (!TRACKED_POSITIONS.has(r.position.toUpperCase())) return false;
    const maxPlayed = maxPlayedWeekBySeason.get(r.season);
    if (maxPlayed !== undefined && r.week > maxPlayed) return false;
    return true;
  });

  const seasonsSet = new Set<number>();
  let maxObservedWeek = 0;

  // Group ALL season rows (not just up to maxWeek, so pre-season return projections & next-week injury checks work)
  const fullSeasonPlayerRows = new Map<string, InjuryMatchupPlayerInput[]>();
  for (const r of rows) {
    if (!TRACKED_POSITIONS.has(r.position.toUpperCase())) continue;
    const pk = `${r.season}:${r.sleeper_player_id}`;
    const list = fullSeasonPlayerRows.get(pk) ?? [];
    list.push(r);
    fullSeasonPlayerRows.set(pk, list);
  }
  for (const list of fullSeasonPlayerRows.values()) {
    list.sort((a, b) => a.week - b.week);
  }

  // Group scoped rows by (season, sleeper_player_id)
  const scopedByPlayer = new Map<string, InjuryMatchupPlayerInput[]>();
  for (const r of scopedRows) {
    seasonsSet.add(r.season);
    if (r.week > maxObservedWeek) maxObservedWeek = r.week;
    const pk = `${r.season}:${r.sleeper_player_id}`;
    const list = scopedByPlayer.get(pk) ?? [];
    list.push(r);
    scopedByPlayer.set(pk, list);
  }

  // Helper: resolve official NFL injury for (season, week, sleeperPlayerId),
  // carrying forward from the latest official week only when `week > maxOfficialWeek`
  // and the player missed every non-bye game in between.
  const resolveOfficialInjury = (
    season: number,
    week: number,
    sleeperPlayerId: string,
    effectiveByeWeek: number | null,
    fullRowsByWeek: Map<number, InjuryMatchupPlayerInput>
  ): OfficialInjuryInput | null => {
    const direct = officialByKey.get(`${season}:${week}:${sleeperPlayerId}`);
    if (direct) return direct;
    const maxOff = maxOfficialWeekBySeason.get(season) ?? 0;
    if (maxOff === 0 || week <= maxOff) return null;

    let checkWk = week - 1;
    while (checkWk > maxOff) {
      if (effectiveByeWeek !== null && checkWk === effectiveByeWeek) {
        checkWk -= 1;
        continue;
      }
      const midRow = fullRowsByWeek.get(checkWk);
      if (!midRow || midRow.projected_points > 0.5 || midRow.actual_points !== 0) {
        return null;
      }
      checkWk -= 1;
    }
    if (effectiveByeWeek !== null && checkWk === effectiveByeWeek) {
      checkWk -= 1;
    }
    return officialByKey.get(`${season}:${checkWk}:${sleeperPlayerId}`) ?? null;
  };

  // Accumulate per-(owner, season, sleeper_player_id) injury events
  const itemMap = new Map<
    string,
    {
      season: number;
      sleeperPlayerId: string;
      playerName: string;
      position: string;
      nflTeam: string | null;
      owner: string;
      adpRank: number;
      adpSource: PlayerInjuryImpactItem['adpSource'];
      adpMultiplier: number;
      missedWeeks: number[];
      midGameExitWeeks: number[];
      missedGameEquivSum: number;
      expPtsSum: number;
      expBaselineSum: number;
      expBaselineCount: number;
      injuryStatus: string | null;
      primaryInjury: string | null;
      wasStarterBeforeInjury: boolean;
    }
  >();

  const getOrCreateAcc = (
    row: InjuryMatchupPlayerInput,
    adpEntry: { rank: number; source: PlayerInjuryImpactItem['adpSource'] },
    adpMultiplier: number,
    wasStarter: boolean
  ) => {
    const ownerKey = `${row.owner}:${row.season}:${row.sleeper_player_id}`;
    let acc = itemMap.get(ownerKey);
    if (!acc) {
      acc = {
        season: row.season,
        sleeperPlayerId: row.sleeper_player_id,
        playerName: row.player_name,
        position: row.position.toUpperCase(),
        nflTeam: row.nfl_team,
        owner: row.owner,
        adpRank: adpEntry.rank,
        adpSource: adpEntry.source,
        adpMultiplier,
        missedWeeks: [],
        midGameExitWeeks: [],
        missedGameEquivSum: 0,
        expPtsSum: 0,
        expBaselineSum: 0,
        expBaselineCount: 0,
        injuryStatus: null,
        primaryInjury: null,
        wasStarterBeforeInjury: wasStarter,
      };
      itemMap.set(ownerKey, acc);
    }
    return acc;
  };

  for (const [pk, playerScopedRows] of scopedByPlayer.entries()) {
    playerScopedRows.sort((a, b) => a.week - b.week);
    const fullRows = fullSeasonPlayerRows.get(pk) ?? playerScopedRows;
    const fullRowsByWeek = new Map<number, InjuryMatchupPlayerInput>();
    for (const fr of fullRows) {
      if (!fullRowsByWeek.has(fr.week)) fullRowsByWeek.set(fr.week, fr);
    }

    const sample = playerScopedRows[0];
    const season = sample.season;
    const nflTeam = sample.nfl_team;
    const hasOfficialSeasonData = (maxOfficialWeekBySeason.get(season) ?? 0) > 0;

    const listedByeWeek = nflTeam
      ? byeBySeasonTeam.get(`${season}:${nflTeam}`) ?? null
      : null;

    // Detect if this player changed NFL teams after `season` (scored on listed team's bye week)
    const rowOnListedBye =
      listedByeWeek !== null ? fullRowsByWeek.get(listedByeWeek) : undefined;
    const playedOnListedBye =
      rowOnListedBye !== undefined &&
      (rowOnListedBye.projected_points > 0.5 || rowOnListedBye.actual_points > 0);

    const zeroWeeksInByeWindow = fullRows
      .filter(
        (r) =>
          r.week >= 5 &&
          r.week <= 14 &&
          r.projected_points <= 0.5 &&
          r.actual_points === 0
      )
      .map((r) => r.week);

    // If player switched NFL teams and has exactly one isolated 0/0 week in Wk 5–14,
    // treat that single week as their actual NFL bye week for that season
    const inferredTradedByeWeek =
      playedOnListedBye && zeroWeeksInByeWindow.length === 1
        ? zeroWeeksInByeWindow[0]
        : null;

    const effectiveByeWeek = inferredTradedByeWeek ?? listedByeWeek;

    const adpEntry = adpLookup.get(pk) ?? {
      rank: FALLBACK_WAIVER_ADP,
      source: 'waiver' as const,
    };
    const adpMultiplier = computeAdpMultiplier(adpEntry.rank);

    // Active weeks across the season for pre-injury (or return) expected PPG calculation
    const activeRows = fullRows.filter((r) => r.projected_points > 0.5);

    for (const row of playerScopedRows) {
      if (effectiveByeWeek !== null && row.week === effectiveByeWeek) continue;

      // Case 1: Full missed game (projected <= 0.5 and actual === 0)
      if (row.projected_points <= 0.5 && row.actual_points === 0) {
        let officialEntry: OfficialInjuryInput | null = null;
        if (hasOfficialSeasonData) {
          officialEntry = resolveOfficialInjury(
            season,
            row.week,
            row.sleeper_player_id,
            effectiveByeWeek,
            fullRowsByWeek
          );
          // Strict gate: exclude healthy backups (e.g. Quinn Ewers), suspensions, exempt list, healthy scratches
          if (!officialEntry) continue;
        }

        // Compute pre-injury expected PPG from up to 4 most recent active weeks BEFORE this missed week
        const priorActive = activeRows.filter((a) => a.week < row.week);
        let expPpg = 0;
        let wasStarter = false;

        if (priorActive.length > 0) {
          const recent = priorActive.slice(-4);
          expPpg =
            recent.reduce((s, a) => s + a.projected_points, 0) / recent.length;
          wasStarter = recent.some((a) => a.is_starter);
        } else {
          // Missed from Week 1 onward (preseason injury / PUP / IR)
          const postActive = activeRows.filter((a) => a.week > row.week);
          if (postActive.length > 0) {
            const firstFew = postActive.slice(0, 4);
            expPpg =
              firstFew.reduce((s, a) => s + a.projected_points, 0) / firstFew.length;
            wasStarter = firstFew.some((a) => a.is_starter);
          } else {
            // Missed the entire season (0 active weeks): include top-280 pre-season dynasty/redraft stashes
            expPpg = estimatePreseasonExpPpg(row.position, adpEntry.rank, adpEntry.source);
            wasStarter = adpEntry.rank <= 120;
          }
        }

        if (expPpg < MIN_PRE_INJURY_EXP_PPG) continue;

        const acc = getOrCreateAcc(row, adpEntry, adpMultiplier, wasStarter);
        if (!acc.missedWeeks.includes(row.week)) {
          acc.missedWeeks.push(row.week);
          acc.missedGameEquivSum += 1;
          acc.expPtsSum += expPpg;
          acc.expBaselineSum += expPpg;
          acc.expBaselineCount += 1;
          acc.wasStarterBeforeInjury = acc.wasStarterBeforeInjury || wasStarter;
          if (officialEntry) {
            acc.injuryStatus = pickHigherSeverityStatus(
              acc.injuryStatus,
              officialEntry.injury_status
            );
            if (!acc.primaryInjury && officialEntry.primary_injury) {
              acc.primaryInjury = officialEntry.primary_injury;
            }
          }
        }
        continue;
      }

      // Case 2: Mid-Game Injury Exit
      // Player suited up (projected >= 6.0, not officially Out/IR that week), left early with
      // actual < 50% of projected, and was officially injured & out for their very next NFL game
      // (skipping an intervening NFL bye week, e.g. Drake Maye Wk 10 Fibula -> Wk 11 Bye -> Wk 12 Out).
      if (
        hasOfficialSeasonData &&
        row.projected_points >= MIN_MID_GAME_EXIT_PROJ &&
        row.actual_points < row.projected_points * MAX_MID_GAME_EXIT_ACTUAL_RATIO
      ) {
        const injuredThisWeek = officialByKey.has(
          `${season}:${row.week}:${row.sleeper_player_id}`
        );
        if (injuredThisWeek) continue;

        const nextGameWeek =
          effectiveByeWeek !== null && row.week + 1 === effectiveByeWeek
            ? row.week + 2
            : row.week + 1;

        const nextOfficial = resolveOfficialInjury(
          season,
          nextGameWeek,
          row.sleeper_player_id,
          effectiveByeWeek,
          fullRowsByWeek
        );
        if (!nextOfficial) continue;

        // If the player was rostered on `nextGameWeek`, verify they actually missed that game
        const nextRow = fullRowsByWeek.get(nextGameWeek);
        if (nextRow && (nextRow.projected_points > 0.5 || nextRow.actual_points !== 0)) {
          continue;
        }

        const lostExpPts = Math.max(
          0,
          row.projected_points - Math.max(0, row.actual_points)
        );
        if (lostExpPts < MIN_PRE_INJURY_EXP_PPG) continue;

        const lostFraction = Math.min(1, lostExpPts / row.projected_points);
        const acc = getOrCreateAcc(row, adpEntry, adpMultiplier, row.is_starter);
        if (!acc.midGameExitWeeks.includes(row.week)) {
          acc.midGameExitWeeks.push(row.week);
          acc.missedGameEquivSum += lostFraction;
          acc.expPtsSum += lostExpPts;
          acc.expBaselineSum += row.projected_points;
          acc.expBaselineCount += 1;
          acc.wasStarterBeforeInjury = acc.wasStarterBeforeInjury || row.is_starter;
          acc.injuryStatus = pickHigherSeverityStatus(acc.injuryStatus, 'Left Early');
          if (!acc.primaryInjury && nextOfficial.primary_injury) {
            acc.primaryInjury = nextOfficial.primary_injury;
          }
        }
      }
    }
  }

  // Finalize per-player items
  const allItems: PlayerInjuryImpactItem[] = [...itemMap.values()].map((acc) => {
    const fullMissedGames = acc.missedWeeks.length;
    const midGameExits = acc.midGameExitWeeks.length;
    const missedGames =
      midGameExits === 0 ? fullMissedGames : round1(acc.missedGameEquivSum);
    const preInjuryExpPpg =
      acc.expBaselineCount > 0 ? round2(acc.expBaselineSum / acc.expBaselineCount) : 0;
    const expectedPointsLost = round1(acc.expPtsSum);
    const adpImpactScore = round1(acc.missedGameEquivSum * acc.adpMultiplier * 10);
    const blendedImpactScore = round1(acc.expPtsSum * acc.adpMultiplier);
    return {
      season: acc.season,
      sleeperPlayerId: acc.sleeperPlayerId,
      playerName: acc.playerName,
      position: acc.position,
      nflTeam: acc.nflTeam,
      owner: acc.owner,
      teamName: teamNameByOwner[acc.owner] ?? acc.owner,
      adpRank: acc.adpRank,
      adpSource: acc.adpSource,
      adpMultiplier: acc.adpMultiplier,
      preInjuryExpPpg,
      missedGames,
      fullMissedGames,
      midGameExits,
      missedWeeks: acc.missedWeeks.sort((a, b) => a - b),
      midGameExitWeeks: acc.midGameExitWeeks.sort((a, b) => a - b),
      injuryStatus: acc.injuryStatus,
      primaryInjury: acc.primaryInjury,
      expectedPointsLost,
      adpImpactScore,
      blendedImpactScore,
      wasStarterBeforeInjury: acc.wasStarterBeforeInjury,
    };
  });

  // Aggregate per manager (include all known owners even if 0 missed games)
  const ownersUnion = new Set<string>(allOwners);
  for (const r of scopedRows) {
    if (r.owner) ownersUnion.add(r.owner);
  }

  const teamMap = new Map<string, TeamInjuryImpactSummary>();
  for (const owner of ownersUnion) {
    teamMap.set(owner, {
      owner,
      teamName: teamNameByOwner[owner] ?? owner,
      totalMissedGames: 0,
      totalMidGameExits: 0,
      playersImpacted: 0,
      expectedPointsLost: 0,
      adpImpactScore: 0,
      blendedImpactScore: 0,
      expPtsByPosition: emptyPosBreakdown(),
      adpByPosition: emptyPosBreakdown(),
      blendedByPosition: emptyPosBreakdown(),
      injuries: [],
    });
  }

  for (const item of allItems) {
    const team = teamMap.get(item.owner);
    if (!team) continue;
    team.totalMissedGames = round1(team.totalMissedGames + item.missedGames);
    team.totalMidGameExits += item.midGameExits;
    team.playersImpacted += 1;
    team.expectedPointsLost = round1(team.expectedPointsLost + item.expectedPointsLost);
    team.adpImpactScore = round1(team.adpImpactScore + item.adpImpactScore);
    team.blendedImpactScore = round1(team.blendedImpactScore + item.blendedImpactScore);
    addPosValue(team.expPtsByPosition, item.position, item.expectedPointsLost);
    addPosValue(team.adpByPosition, item.position, item.adpImpactScore);
    addPosValue(team.blendedByPosition, item.position, item.blendedImpactScore);
    team.injuries.push(item);
  }

  const teams = [...teamMap.values()].map((t) => ({
    ...t,
    injuries: t.injuries.sort(
      (a, b) =>
        b.blendedImpactScore - a.blendedImpactScore ||
        b.expectedPointsLost - a.expectedPointsLost
    ),
  }));
  teams.sort(
    (a, b) =>
      b.blendedImpactScore - a.blendedImpactScore ||
      b.expectedPointsLost - a.expectedPointsLost
  );

  const n = teams.length || 1;
  const leagueAvg = {
    missedGames: round1(teams.reduce((s, t) => s + t.totalMissedGames, 0) / n),
    expectedPointsLost: round1(teams.reduce((s, t) => s + t.expectedPointsLost, 0) / n),
    adpImpactScore: round1(teams.reduce((s, t) => s + t.adpImpactScore, 0) / n),
    blendedImpactScore: round1(teams.reduce((s, t) => s + t.blendedImpactScore, 0) / n),
  };

  const topPlayerInjuries = [...allItems].sort(
    (a, b) =>
      b.blendedImpactScore - a.blendedImpactScore ||
      b.expectedPointsLost - a.expectedPointsLost
  );

  return {
    seasons: [...seasonsSet].sort((a, b) => b - a),
    maxWeekIncluded: maxObservedWeek,
    teams,
    topPlayerInjuries,
    leagueAvg,
  };
}

/**
 * Compute full Injury Impact Analysis (both Regular Season Wk 1–14 and
 * Full Season incl. Playoffs Wk 1–17) weighted by Pre-Season ADP,
 * Pre-Injury Expected PPG, and Blended (ADP × xPts), backed by official
 * NFL injury reports & medical reserve designations (IR/PUP/NFI) plus
 * mid-game injury exits.
 */
export function computeInjuryImpactPayload(params: {
  matchupPlayers: InjuryMatchupPlayerInput[];
  preseasonRanks: PreseasonPlayerRankInput[];
  startupPicks: StartupDraftPickInput[];
  officialInjuries?: OfficialInjuryInput[];
  teamNameByOwner: Record<string, string>;
  owners?: string[];
}): InjuryImpactPayload {
  const {
    matchupPlayers,
    preseasonRanks,
    startupPicks,
    officialInjuries = [],
    teamNameByOwner,
    owners = [],
  } = params;

  const byeBySeasonTeam = detectNflByeWeeksBySeason(matchupPlayers);
  const adpLookup = buildAdpLookup(preseasonRanks, startupPicks, matchupPlayers);

  const officialByKey = new Map<string, OfficialInjuryInput>();
  const maxOfficialWeekBySeason = new Map<number, number>();
  for (const oi of officialInjuries) {
    const key = `${oi.season}:${oi.week}:${oi.sleeper_player_id}`;
    officialByKey.set(key, oi);
    const prevMax = maxOfficialWeekBySeason.get(oi.season) ?? 0;
    if (oi.week > prevMax) maxOfficialWeekBySeason.set(oi.season, oi.week);
  }

  const regularSeason = computeInjuryImpactForWeekCap({
    rows: matchupPlayers,
    byeBySeasonTeam,
    adpLookup,
    officialByKey,
    maxOfficialWeekBySeason,
    teamNameByOwner,
    allOwners: owners,
    maxWeek: 14,
  });

  const fullSeason = computeInjuryImpactForWeekCap({
    rows: matchupPlayers,
    byeBySeasonTeam,
    adpLookup,
    officialByKey,
    maxOfficialWeekBySeason,
    teamNameByOwner,
    allOwners: owners,
    maxWeek: 18,
  });

  return { regularSeason, fullSeason };
}

/**
 * Format an array of missed week numbers into compact ranges (e.g. [5,6,7,9,10] -> "Wk 5–7, 9–10").
 */
export function formatMissedWeeksRanges(weeks: number[]): string {
  if (weeks.length === 0) return '—';
  const sorted = [...weeks].sort((a, b) => a - b);
  const ranges: string[] = [];
  let start = sorted[0];
  let end = sorted[0];
  for (let i = 1; i < sorted.length; i++) {
    if (sorted[i] === end + 1) {
      end = sorted[i];
    } else {
      ranges.push(start === end ? `${start}` : `${start}–${end}`);
      start = sorted[i];
      end = sorted[i];
    }
  }
  ranges.push(start === end ? `${start}` : `${start}–${end}`);
  return `Wk ${ranges.join(', ')}`;
}
