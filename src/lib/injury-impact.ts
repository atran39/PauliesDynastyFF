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

const TRACKED_POSITIONS = new Set(['QB', 'RB', 'WR', 'TE']);
const MIN_PRE_INJURY_EXP_PPG = 4.0;
const FALLBACK_WAIVER_ADP = 240;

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
 * Conservative position-and-ADP baseline expected PPG used only when a top-150
 * player misses the entire season (0 active weeks, e.g. preseason ACL tear).
 */
function estimatePreseasonExpPpg(position: string, adpRank: number): number {
  if (adpRank > 150) return 0;
  const pos = position.toUpperCase();
  if (pos === 'QB') return round2(Math.max(8.5, 20.5 - adpRank * 0.055));
  if (pos === 'RB') return round2(Math.max(5.5, 16.5 - adpRank * 0.065));
  if (pos === 'WR') return round2(Math.max(5.5, 16.0 - adpRank * 0.062));
  if (pos === 'TE') return round2(Math.max(4.5, 13.0 - adpRank * 0.055));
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
  teamNameByOwner: Record<string, string>;
  allOwners: string[];
  maxWeek: number;
}): InjuryImpactReport {
  const { rows, byeBySeasonTeam, adpLookup, teamNameByOwner, allOwners, maxWeek } = params;

  const scopedRows = rows.filter(
    (r) =>
      r.week >= 1 &&
      r.week <= maxWeek &&
      TRACKED_POSITIONS.has(r.position.toUpperCase())
  );

  const seasonsSet = new Set<number>();
  let maxObservedWeek = 0;

  // Group ALL season rows (not just up to maxWeek, so pre-season return projections work if needed)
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
      expPtsSum: number;
      wasStarterBeforeInjury: boolean;
    }
  >();

  for (const [pk, playerScopedRows] of scopedByPlayer.entries()) {
    playerScopedRows.sort((a, b) => a.week - b.week);
    const fullRows = fullSeasonPlayerRows.get(pk) ?? playerScopedRows;
    const sample = playerScopedRows[0];
    const season = sample.season;
    const nflTeam = sample.nfl_team;

    const listedByeWeek = nflTeam
      ? byeBySeasonTeam.get(`${season}:${nflTeam}`) ?? null
      : null;

    // Detect if this player changed NFL teams after `season` (scored on listed team's bye week)
    const rowOnListedBye =
      listedByeWeek !== null
        ? fullRows.find((r) => r.week === listedByeWeek)
        : undefined;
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
      // Only count full missed games (projected <= 0.5 and actual === 0) outside NFL bye week
      if (row.projected_points > 0.5 || row.actual_points !== 0) continue;
      if (effectiveByeWeek !== null && row.week === effectiveByeWeek) continue;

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
        // Missed from Week 1 onward (preseason injury / PUP / suspension)
        const postActive = activeRows.filter((a) => a.week > row.week);
        if (postActive.length > 0) {
          const firstFew = postActive.slice(0, 4);
          expPpg =
            firstFew.reduce((s, a) => s + a.projected_points, 0) / firstFew.length;
          wasStarter = firstFew.some((a) => a.is_starter);
        } else {
          // Missed the entire season (0 active weeks): only include top-150 ADP players
          expPpg = estimatePreseasonExpPpg(row.position, adpEntry.rank);
          wasStarter = adpEntry.rank <= 120;
        }
      }

      if (expPpg < MIN_PRE_INJURY_EXP_PPG) continue;

      const ownerKey = `${row.owner}:${season}:${row.sleeper_player_id}`;
      let acc = itemMap.get(ownerKey);
      if (!acc) {
        acc = {
          season,
          sleeperPlayerId: row.sleeper_player_id,
          playerName: row.player_name,
          position: row.position.toUpperCase(),
          nflTeam: row.nfl_team,
          owner: row.owner,
          adpRank: adpEntry.rank,
          adpSource: adpEntry.source,
          adpMultiplier,
          missedWeeks: [],
          expPtsSum: 0,
          wasStarterBeforeInjury: wasStarter,
        };
        itemMap.set(ownerKey, acc);
      }
      if (!acc.missedWeeks.includes(row.week)) {
        acc.missedWeeks.push(row.week);
        acc.expPtsSum += expPpg;
        acc.wasStarterBeforeInjury = acc.wasStarterBeforeInjury || wasStarter;
      }
    }
  }

  // Finalize per-player items
  const allItems: PlayerInjuryImpactItem[] = [...itemMap.values()].map((acc) => {
    const missedGames = acc.missedWeeks.length;
    const preInjuryExpPpg = missedGames > 0 ? round2(acc.expPtsSum / missedGames) : 0;
    const expectedPointsLost = round1(acc.expPtsSum);
    const adpImpactScore = round1(missedGames * acc.adpMultiplier * 10);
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
      missedWeeks: acc.missedWeeks.sort((a, b) => a - b),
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
    team.totalMissedGames += item.missedGames;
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
 * Pre-Injury Expected PPG, and Blended (ADP × xPts).
 */
export function computeInjuryImpactPayload(params: {
  matchupPlayers: InjuryMatchupPlayerInput[];
  preseasonRanks: PreseasonPlayerRankInput[];
  startupPicks: StartupDraftPickInput[];
  teamNameByOwner: Record<string, string>;
  owners?: string[];
}): InjuryImpactPayload {
  const { matchupPlayers, preseasonRanks, startupPicks, teamNameByOwner, owners = [] } =
    params;

  const byeBySeasonTeam = detectNflByeWeeksBySeason(matchupPlayers);
  const adpLookup = buildAdpLookup(preseasonRanks, startupPicks, matchupPlayers);

  const regularSeason = computeInjuryImpactForWeekCap({
    rows: matchupPlayers,
    byeBySeasonTeam,
    adpLookup,
    teamNameByOwner,
    allOwners: owners,
    maxWeek: 14,
  });

  const fullSeason = computeInjuryImpactForWeekCap({
    rows: matchupPlayers,
    byeBySeasonTeam,
    adpLookup,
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
