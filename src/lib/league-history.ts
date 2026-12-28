/**
 * Pure computation engine for the Sleeper-style League History tab:
 * - Season-by-season Trophy Room, final standings, and Playoff / Toilet Bowl brackets
 * - All-Time Franchise Leaderboard (championships, podiums, records, PF/PA, finishes)
 * - 12x12 Head-to-Head Rivalry Matrix (regular season + playoff breakdown)
 * - League Record Book (weekly highs/lows, blowouts, nail-biters, shootouts, win streaks)
 * - Startup & Annual Rookie Draft Boards
 */
import {
  KEEPER_CHAMPIONSHIPS,
  PAULIES_AWARDS,
  type KeeperChampionshipEntry,
  type PauliesAwardEntry,
} from './paulies-awards';
import type {
  BracketMatchupCard,
  DraftHistoryBoard,
  DraftPickEntry,
  FranchiseAllTimeRow,
  H2HRecordCell,
  KeeperChampionBanner,
  LeagueHistoryPayload,
  LeagueRecordBook,
  LeagueRecordEntry,
  ManagerTrophyCabinet,
  RecordLineupPlayer,
  SeasonDivisionWinner,
  SeasonHistorySummary,
  SeasonStandingRow,
  TrophyAwardItem,
  WinStreakRecord,
} from './types';

export interface HistorySeasonInput {
  league_id: number;
  season: number;
  name: string;
  status: string;
  playoff_week_start: number | null;
  last_scored_week: number | null;
  metadata?: Record<string, unknown> | null;
}

export interface HistoryManagerInput {
  league_id: number;
  season: number;
  roster_id: number;
  display_name: string | null;
  username: string | null;
  team_name: string;
  avatar?: string | null;
  wins: number;
  losses: number;
  ties: number;
  fpts: number;
  fpts_against: number;
  ppts: number;
  final_rank: number | null;
  roster_settings?: Record<string, unknown> | null;
}

export interface HistoryMatchupInput {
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
  points: number;
  opponent_points: number | null;
  result: 'W' | 'L' | 'T' | 'BYE' | null;
}

export interface HistoryBracketInput {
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
}

export interface HistoryDraftInput {
  draft_id: string;
  league_id: number;
  season: number;
  draft_type: string;
  status: string;
  rounds: number;
}

export interface HistoryDraftPickInput {
  draft_id: string;
  season: number;
  pick_no: number;
  round: number;
  draft_slot: number;
  owner: string | null;
  player_name: string;
  position: string | null;
  nfl_team: string | null;
}

export interface HistoryMatchupStarterInput {
  league_id: number;
  season: number;
  week: number;
  roster_id: number;
  player_name: string;
  position: string | null;
  nfl_team: string | null;
  starter_slot: number | null;
  actual_points: number;
  projected_points: number | null;
}

export function attachTopScoreLineups(
  entries: LeagueRecordEntry[],
  starterRows: HistoryMatchupStarterInput[]
): LeagueRecordEntry[] {
  const byKey = new Map<string, RecordLineupPlayer[]>();
  for (const row of starterRows) {
    const key = `${row.league_id}:${row.week}:${row.roster_id}`;
    const list = byKey.get(key) ?? [];
    list.push({
      playerName: row.player_name,
      position: row.position || '—',
      nflTeam: row.nfl_team ?? null,
      starterSlot: row.starter_slot != null ? Number(row.starter_slot) : null,
      points: round2(Number(row.actual_points ?? 0)),
      projectedPoints:
        row.projected_points != null ? round2(Number(row.projected_points)) : null,
    });
    byKey.set(key, list);
  }

  return entries.map((entry) => {
    const key = `${entry.leagueId}:${entry.week}:${entry.rosterId}`;
    const starters = byKey.get(key);
    if (!starters || starters.length === 0) return entry;
    const ordered = [...starters].sort((a, b) => {
      const aSlot = a.starterSlot ?? 99;
      const bSlot = b.starterSlot ?? 99;
      if (aSlot !== bSlot) return aSlot - bSlot;
      return b.points - a.points;
    });
    return { ...entry, starters: ordered };
  });
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

function resolveOwner(m: Pick<HistoryManagerInput, 'display_name' | 'username' | 'roster_id'>): string {
  return m.display_name || m.username || `Roster ${m.roster_id}`;
}

export function resolveSleeperImageUrl(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (/^https:\/\/sleepercdn\.com\//i.test(trimmed)) {
    return trimmed;
  }
  if (/^[a-zA-Z0-9_-]{8,128}$/.test(trimmed)) {
    return `https://sleepercdn.com/avatars/thumbs/${trimmed}`;
  }
  return null;
}

export function buildLeagueHistoryPayload(params: {
  seasons: HistorySeasonInput[];
  managers: HistoryManagerInput[];
  matchups: HistoryMatchupInput[];
  brackets: HistoryBracketInput[];
  drafts: HistoryDraftInput[];
  draftPicks: HistoryDraftPickInput[];
  pauliesAwards?: PauliesAwardEntry[];
  keeperChampionships?: KeeperChampionshipEntry[];
}): LeagueHistoryPayload {
  const {
    seasons,
    managers,
    matchups,
    brackets,
    drafts,
    draftPicks,
    pauliesAwards = PAULIES_AWARDS,
    keeperChampionships = KEEPER_CHAMPIONSHIPS,
  } = params;

  const sortedSeasons = [...seasons].sort((a, b) => b.season - a.season);
  const seasonMetaBySeason = new Map<number, HistorySeasonInput>(
    sortedSeasons.map((s) => [Number(s.season), s])
  );

  // Map (season, roster_id) -> manager info
  const managerBySeasonRoster = new Map<string, { owner: string; teamName: string }>();
  const currentTeamNameByOwner = new Map<string, string>();
  const teamAvatarBySeasonOwner = new Map<string, string>();
  const currentTeamAvatarByOwner = new Map<string, string>();
  const ownersChrono = new Set<string>();

  for (const m of [...managers].sort((a, b) => b.season - a.season || a.roster_id - b.roster_id)) {
    const owner = resolveOwner(m);
    ownersChrono.add(owner);
    managerBySeasonRoster.set(`${m.season}:${m.roster_id}`, {
      owner,
      teamName: m.team_name || owner,
    });
    if (!currentTeamNameByOwner.has(owner)) {
      currentTeamNameByOwner.set(owner, m.team_name || owner);
    }
    const avatarUrl = resolveSleeperImageUrl(m.avatar);
    if (avatarUrl) {
      teamAvatarBySeasonOwner.set(`${m.season}:${owner}`, avatarUrl);
      if (!currentTeamAvatarByOwner.has(owner)) {
        currentTeamAvatarByOwner.set(owner, avatarUrl);
      }
    }
  }

  const getTeamLogoForSeason = (season: number, owner: string): string | null =>
    teamAvatarBySeasonOwner.get(`${season}:${owner}`) ??
    currentTeamAvatarByOwner.get(owner) ??
    null;

  // Only treat matchups up through each season's last_scored_week (or completed seasons) as finalized
  const isFinalizedMatchup = (m: HistoryMatchupInput): boolean => {
    const meta = seasonMetaBySeason.get(Number(m.season));
    const pts = Number(m.points ?? 0);
    if (pts <= 0) return false;
    if (meta && meta.status !== 'complete' && meta.last_scored_week != null) {
      return Number(m.week) <= Number(meta.last_scored_week);
    }
    return true;
  };

  // Index matchup points by (season, week, roster_id) for attaching scores to playoff brackets
  const matchupPtsByKey = new Map<string, number>();
  for (const m of matchups) {
    const pts = Number(m.points ?? 0);
    if (pts > 0) {
      matchupPtsByKey.set(`${m.season}:${m.week}:${m.roster_id}`, round2(pts));
    }
  }

  // Pre-compute per-(season, owner) H2H regular-season & playoff records from finalized matchups
  const h2hBySeasonOwner = new Map<
    string,
    { w: number; l: number; t: number; poW: number; poL: number }
  >();
  for (const m of matchups) {
    if (!isFinalizedMatchup(m)) continue;
    if (!m.owner || !m.opponent_owner || m.result === 'BYE' || m.result === null) continue;
    const key = `${m.season}:${m.owner}`;
    const rec = h2hBySeasonOwner.get(key) ?? { w: 0, l: 0, t: 0, poW: 0, poL: 0 };
    if (m.is_playoff) {
      if (m.result === 'W') rec.poW += 1;
      else if (m.result === 'L') rec.poL += 1;
    } else {
      if (m.result === 'W') rec.w += 1;
      else if (m.result === 'L') rec.l += 1;
      else if (m.result === 'T') rec.t += 1;
    }
    h2hBySeasonOwner.set(key, rec);
  }

  // Track which roster_ids made the winners bracket each season
  const winnersBracketRostersBySeason = new Map<number, Set<number>>();
  for (const b of brackets) {
    if (b.bracket_type !== 'winners') continue;
    const set = winnersBracketRostersBySeason.get(Number(b.season)) ?? new Set<number>();
    if (b.team1_roster_id != null) set.add(Number(b.team1_roster_id));
    if (b.team2_roster_id != null) set.add(Number(b.team2_roster_id));
    winnersBracketRostersBySeason.set(Number(b.season), set);
  }

  // 1. Build per-season summaries + brackets + division winners
  const seasonSummaries: SeasonHistorySummary[] = sortedSeasons.map((s) => {
    const season = Number(s.season);
    const playoffWeekStart = Number(s.playoff_week_start ?? 15);
    const lastScoredWeek = Number(s.last_scored_week ?? 17);
    const isComplete = s.status === 'complete';
    const isRegularSeasonComplete =
      isComplete || s.status === 'post_season' || lastScoredWeek >= playoffWeekStart - 1;
    const seasonManagers = managers.filter((m) => Number(m.season) === season);
    const playoffRosterSet = winnersBracketRostersBySeason.get(season) ?? new Set<number>();

    const seasonMeta = s.metadata ?? {};
    const getDivisionName = (divId: number | null): string | null => {
      if (divId === null) return null;
      const raw = seasonMeta[`division_${divId}`];
      if (typeof raw === 'string' && raw.trim().length > 0) return raw.trim();
      return `Division ${divId}`;
    };

    const getDivisionAvatarUrl = (divId: number | null): string | null => {
      if (divId === null) return null;
      return resolveSleeperImageUrl(seasonMeta[`division_${divId}_avatar`]);
    };

    const getManagerDivisionId = (m: HistoryManagerInput): number | null => {
      const raw = m.roster_settings?.division;
      const num = Number(raw);
      return Number.isFinite(num) && num > 0 ? num : null;
    };

    // Determine regular-season seeding (wins desc, fpts desc)
    const seeded = [...seasonManagers].sort(
      (a, b) =>
        Number(b.wins) - Number(a.wins) ||
        Number(b.ties) - Number(a.ties) ||
        Number(b.fpts) - Number(a.fpts) ||
        a.roster_id - b.roster_id
    );
    const seedByRosterId = new Map<number, number>(
      seeded.map((m, idx) => [Number(m.roster_id), idx + 1])
    );

    // Determine division champions when regular season has concluded
    const divisionWinnerRosterByDiv = new Map<number, number>();
    const divisionWinners: SeasonDivisionWinner[] = [];
    if (isRegularSeasonComplete) {
      const byDiv = new Map<number, HistoryManagerInput[]>();
      for (const m of seasonManagers) {
        const divId = getManagerDivisionId(m);
        if (divId === null) continue;
        const list = byDiv.get(divId) ?? [];
        list.push(m);
        byDiv.set(divId, list);
      }
      for (const [divId, divTeams] of [...byDiv.entries()].sort((a, b) => a[0] - b[0])) {
        const sortedDiv = [...divTeams].sort(
          (a, b) =>
            Number(b.wins) - Number(a.wins) ||
            Number(b.ties) - Number(a.ties) ||
            Number(b.fpts) - Number(a.fpts) ||
            a.roster_id - b.roster_id
        );
        const top = sortedDiv[0];
        if (!top) continue;
        divisionWinnerRosterByDiv.set(divId, Number(top.roster_id));
        divisionWinners.push({
          divisionId: divId,
          divisionName: getDivisionName(divId) ?? `Division ${divId}`,
          divisionAvatarUrl: getDivisionAvatarUrl(divId),
          owner: resolveOwner(top),
          teamName: top.team_name || resolveOwner(top),
          wins: Number(top.wins ?? 0),
          losses: Number(top.losses ?? 0),
          fpts: round2(Number(top.fpts ?? 0)),
        });
      }
    }

    const standings: SeasonStandingRow[] = seasonManagers
      .map((m) => {
        const owner = resolveOwner(m);
        const fpts = round2(Number(m.fpts ?? 0));
        const fptsAgainst = round2(Number(m.fpts_against ?? 0));
        const ppts = round2(Number(m.ppts ?? 0));
        const h2h = h2hBySeasonOwner.get(`${season}:${owner}`) ?? {
          w: 0,
          l: 0,
          t: 0,
          poW: 0,
          poL: 0,
        };
        const seed = seedByRosterId.get(Number(m.roster_id)) ?? 12;
        const divisionId = getManagerDivisionId(m);
        const divisionName = getDivisionName(divisionId);
        const divisionAvatarUrl = getDivisionAvatarUrl(divisionId);
        const teamAvatarUrl = getTeamLogoForSeason(season, owner);
        const wonDivision =
          divisionId !== null && divisionWinnerRosterByDiv.get(divisionId) === Number(m.roster_id);
        const madePlayoffs =
          playoffRosterSet.size > 0
            ? playoffRosterSet.has(Number(m.roster_id))
            : m.final_rank != null
              ? Number(m.final_rank) <= 6
              : seed <= 6;

        return {
          season,
          rosterId: Number(m.roster_id),
          owner,
          teamName: m.team_name || owner,
          wins: Number(m.wins ?? 0),
          losses: Number(m.losses ?? 0),
          ties: Number(m.ties ?? 0),
          h2hWins: h2h.w,
          h2hLosses: h2h.l,
          h2hTies: h2h.t,
          playoffWins: h2h.poW,
          playoffLosses: h2h.poL,
          fpts,
          fptsAgainst,
          ppts,
          efficiencyPct: ppts > 0 ? round1((fpts / ppts) * 100) : null,
          finalRank: m.final_rank != null ? Number(m.final_rank) : null,
          madePlayoffs,
          seed,
          divisionId,
          divisionName,
          divisionAvatarUrl,
          teamAvatarUrl,
          wonDivision,
        };
      })
      .sort((a, b) => {
        const aRk = a.finalRank ?? 99;
        const bRk = b.finalRank ?? 99;
        if (aRk !== bRk) return aRk - bRk;
        return b.wins - a.wins || b.fpts - a.fpts;
      });

    const buildBracketCards = (type: 'winners' | 'losers'): BracketMatchupCard[] =>
      brackets
        .filter((b) => Number(b.season) === season && b.bracket_type === type)
        .sort((a, b) => a.round - b.round || a.match_id - b.match_id)
        .map((b) => {
          const week = playoffWeekStart + Number(b.round) - 1;
          const t1Info =
            b.team1_roster_id != null
              ? managerBySeasonRoster.get(`${season}:${b.team1_roster_id}`) ?? null
              : null;
          const t2Info =
            b.team2_roster_id != null
              ? managerBySeasonRoster.get(`${season}:${b.team2_roster_id}`) ?? null
              : null;
          const t1Pts =
            b.team1_roster_id != null
              ? matchupPtsByKey.get(`${season}:${week}:${b.team1_roster_id}`) ?? null
              : null;
          const t2Pts =
            b.team2_roster_id != null
              ? matchupPtsByKey.get(`${season}:${week}:${b.team2_roster_id}`) ?? null
              : null;

          return {
            bracketType: type,
            round: Number(b.round),
            week,
            matchId: Number(b.match_id),
            placement: b.placement != null ? Number(b.placement) : null,
            team1RosterId: b.team1_roster_id != null ? Number(b.team1_roster_id) : null,
            team1Owner: t1Info?.owner ?? null,
            team1TeamName: t1Info?.teamName ?? null,
            team1Points: t1Pts,
            team2RosterId: b.team2_roster_id != null ? Number(b.team2_roster_id) : null,
            team2Owner: t2Info?.owner ?? null,
            team2TeamName: t2Info?.teamName ?? null,
            team2Points: t2Pts,
            winnerRosterId: b.winner_roster_id != null ? Number(b.winner_roster_id) : null,
            loserRosterId: b.loser_roster_id != null ? Number(b.loser_roster_id) : null,
          };
        });

    const totalTeams = standings.length;
    const champion = standings.find((r) => r.finalRank === 1) ?? null;
    const runnerUp = standings.find((r) => r.finalRank === 2) ?? null;
    const thirdPlace = standings.find((r) => r.finalRank === 3) ?? null;
    const toiletBowl =
      totalTeams > 0 ? standings.find((r) => r.finalRank === totalTeams) ?? null : null;
    const pointsLeader =
      standings.length > 0
        ? [...standings].sort((a, b) => b.fpts - a.fpts)[0]
        : null;

    return {
      season,
      leagueId: Number(s.league_id),
      name: s.name,
      status: s.status,
      isComplete,
      playoffWeekStart,
      lastScoredWeek,
      champion,
      runnerUp,
      thirdPlace,
      toiletBowl,
      pointsLeader,
      divisionWinners,
      standings,
      winnersBracket: buildBracketCards('winners'),
      losersBracket: buildBracketCards('losers'),
    };
  });

  // 2. Build All-Time Franchise Standings
  const allTimeStandings: FranchiseAllTimeRow[] = [...ownersChrono]
    .map((owner) => {
      const rows = seasonSummaries
        .map((s) => ({
          season: s.season,
          totalTeams: s.standings.length,
          row: s.standings.find((r) => r.owner === owner) ?? null,
        }))
        .filter((x): x is { season: number; totalTeams: number; row: SeasonStandingRow } => x.row !== null);

      let championships = 0;
      let divisionTitles = 0;
      let runnerUps = 0;
      let thirdPlaces = 0;
      let toiletBowls = 0;
      let playoffAppearances = 0;
      let wins = 0;
      let losses = 0;
      let ties = 0;
      let h2hWins = 0;
      let h2hLosses = 0;
      let h2hTies = 0;
      let playoffWins = 0;
      let playoffLosses = 0;
      let totalPointsFor = 0;
      let totalPointsAgainst = 0;
      const finishes: number[] = [];

      for (const { totalTeams, row } of rows) {
        if (row.finalRank === 1) championships += 1;
        if (row.wonDivision) divisionTitles += 1;
        if (row.finalRank === 2) runnerUps += 1;
        if (row.finalRank === 3) thirdPlaces += 1;
        if (row.finalRank !== null && row.finalRank === totalTeams) toiletBowls += 1;
        if (row.finalRank !== null) finishes.push(row.finalRank);
        if (row.madePlayoffs) playoffAppearances += 1;
        wins += row.wins;
        losses += row.losses;
        ties += row.ties;
        h2hWins += row.h2hWins;
        h2hLosses += row.h2hLosses;
        h2hTies += row.h2hTies;
        playoffWins += row.playoffWins;
        playoffLosses += row.playoffLosses;
        totalPointsFor += row.fpts;
        totalPointsAgainst += row.fptsAgainst;
      }

      const ownerWeeks = matchups.filter(
        (m) => m.owner === owner && isFinalizedMatchup(m)
      );
      const scoredPts = ownerWeeks.map((m) => Number(m.points));
      const highestWeek = scoredPts.length > 0 ? round2(Math.max(...scoredPts)) : 0;
      const lowestWeek = scoredPts.length > 0 ? round2(Math.min(...scoredPts)) : null;

      // Average regular-season PPG across finalized regular-season weeks
      const regWeeks = ownerWeeks.filter((m) => !m.is_playoff);
      const regPtsSum = regWeeks.reduce((s, m) => s + Number(m.points), 0);
      const avgPpg = regWeeks.length > 0 ? round2(regPtsSum / regWeeks.length) : 0;

      const totalGames = wins + losses + ties;
      const h2hTotal = h2hWins + h2hLosses + h2hTies;
      const latestDivisionName = rows.find((x) => x.row.divisionName !== null)?.row.divisionName ?? null;

      return {
        owner,
        currentTeamName: currentTeamNameByOwner.get(owner) ?? owner,
        currentDivisionName: latestDivisionName,
        seasonsPlayed: rows.length,
        championships,
        divisionTitles,
        runnerUps,
        thirdPlaces,
        podiums: championships + runnerUps + thirdPlaces,
        toiletBowls,
        playoffAppearances,
        wins,
        losses,
        ties,
        winPct: totalGames > 0 ? round1(((wins + ties * 0.5) / totalGames) * 100) : 0,
        h2hWins,
        h2hLosses,
        h2hTies,
        h2hWinPct: h2hTotal > 0 ? round1(((h2hWins + h2hTies * 0.5) / h2hTotal) * 100) : 0,
        playoffWins,
        playoffLosses,
        totalPointsFor: round2(totalPointsFor),
        totalPointsAgainst: round2(totalPointsAgainst),
        avgPpg,
        bestFinish: finishes.length > 0 ? Math.min(...finishes) : null,
        avgFinish:
          finishes.length > 0
            ? round1(finishes.reduce((s, v) => s + v, 0) / finishes.length)
            : null,
        highestWeek,
        lowestWeek,
      };
    })
    .sort(
      (a, b) =>
        b.championships - a.championships ||
        b.winPct - a.winPct ||
        b.totalPointsFor - a.totalPointsFor
    );

  const h2hOwners = allTimeStandings.map((r) => r.owner);

  // 3. Build 12x12 Head-to-Head Matrix
  const h2hMatrix: Record<string, Record<string, H2HRecordCell>> = {};
  for (const o1 of h2hOwners) {
    h2hMatrix[o1] = {};
    for (const o2 of h2hOwners) {
      h2hMatrix[o1][o2] = {
        owner: o1,
        opponent: o2,
        wins: 0,
        losses: 0,
        ties: 0,
        pointsFor: 0,
        pointsAgainst: 0,
        playoffWins: 0,
        playoffLosses: 0,
      };
    }
  }

  for (const m of matchups) {
    if (!isFinalizedMatchup(m)) continue;
    if (!m.owner || !m.opponent_owner || m.result === 'BYE' || m.result === null) continue;
    const cell = h2hMatrix[m.owner]?.[m.opponent_owner];
    if (!cell) continue;
    cell.pointsFor = round2(cell.pointsFor + Number(m.points ?? 0));
    cell.pointsAgainst = round2(cell.pointsAgainst + Number(m.opponent_points ?? 0));
    if (m.result === 'W') {
      cell.wins += 1;
      if (m.is_playoff) cell.playoffWins += 1;
    } else if (m.result === 'L') {
      cell.losses += 1;
      if (m.is_playoff) cell.playoffLosses += 1;
    } else if (m.result === 'T') {
      cell.ties += 1;
    }
  }

  // 4. Build League Record Book
  const finalizedRows = matchups.filter((m) => m.owner && isFinalizedMatchup(m));

  const toRecordEntry = (m: HistoryMatchupInput): LeagueRecordEntry => {
    const pts = round2(Number(m.points ?? 0));
    const oppPts = m.opponent_points != null ? round2(Number(m.opponent_points)) : null;
    return {
      leagueId: Number(m.league_id),
      rosterId: Number(m.roster_id),
      season: Number(m.season),
      week: Number(m.week),
      isPlayoff: Boolean(m.is_playoff),
      owner: m.owner!,
      teamName: m.team_name || m.owner!,
      points: pts,
      opponentOwner: m.opponent_owner ?? null,
      opponentPoints: oppPts,
      margin: oppPts !== null ? round2(pts - oppPts) : null,
      combinedPoints: oppPts !== null ? round2(pts + oppPts) : null,
    };
  };

  const highestWeeks = [...finalizedRows]
    .sort((a, b) => Number(b.points) - Number(a.points))
    .slice(0, 10)
    .map(toRecordEntry);

  const lowestWeeks = [...finalizedRows]
    .sort((a, b) => Number(a.points) - Number(b.points))
    .slice(0, 10)
    .map(toRecordEntry);

  // Deduplicate head-to-head games (winner side only) for blowouts, nail-biters, and shootouts
  const winningGames = finalizedRows
    .filter(
      (m) =>
        m.result === 'W' &&
        m.opponent_owner &&
        m.opponent_points != null &&
        Number(m.opponent_points) > 0
    )
    .map(toRecordEntry);

  const biggestBlowouts = [...winningGames]
    .sort((a, b) => (b.margin ?? 0) - (a.margin ?? 0))
    .slice(0, 6);

  const closestGames = [...winningGames]
    .filter((g) => (g.margin ?? 0) > 0)
    .sort((a, b) => (a.margin ?? 999) - (b.margin ?? 999))
    .slice(0, 6);

  const highestShootouts = [...winningGames]
    .sort((a, b) => (b.combinedPoints ?? 0) - (a.combinedPoints ?? 0))
    .slice(0, 6);

  // Longest H2H Win Streaks (chronological across regular + playoff games)
  const streakRecords: WinStreakRecord[] = [];
  for (const owner of h2hOwners) {
    const games = finalizedRows
      .filter((m) => m.owner === owner && (m.result === 'W' || m.result === 'L' || m.result === 'T'))
      .sort((a, b) => a.season - b.season || a.week - b.week);

    let bestLen = 0;
    let bestStart = '';
    let bestEnd = '';
    let curLen = 0;
    let curStart = '';

    for (const g of games) {
      const label = `${g.season} Wk ${g.week}`;
      if (g.result === 'W') {
        if (curLen === 0) curStart = label;
        curLen += 1;
        if (curLen > bestLen) {
          bestLen = curLen;
          bestStart = curStart;
          bestEnd = label;
        }
      } else {
        curLen = 0;
      }
    }

    if (bestLen >= 2) {
      streakRecords.push({
        owner,
        teamName: currentTeamNameByOwner.get(owner) ?? owner,
        streak: bestLen,
        startLabel: bestStart,
        endLabel: bestEnd,
      });
    }
  }
  streakRecords.sort((a, b) => b.streak - a.streak || a.owner.localeCompare(b.owner));

  const seasonPfEntries = seasonSummaries.flatMap((s) =>
    s.standings
      .filter((r) => r.fpts > 0)
      .map((r) => ({
        season: s.season,
        owner: r.owner,
        teamName: r.teamName,
        fpts: r.fpts,
        wins: r.wins,
        losses: r.losses,
      }))
  );

  const highestSeasonPf = [...seasonPfEntries]
    .sort((a, b) => b.fpts - a.fpts)
    .slice(0, 6);

  const lowestSeasonPf = [...seasonPfEntries]
    .sort((a, b) => a.fpts - b.fpts)
    .slice(0, 6);

  const records: LeagueRecordBook = {
    highestWeeks,
    lowestWeeks,
    biggestBlowouts,
    closestGames,
    highestShootouts,
    longestWinStreaks: streakRecords.slice(0, 6),
    highestSeasonPf,
    lowestSeasonPf,
  };

  // 5. Build Draft History Boards (skip empty pre_draft drafts)
  const picksByDraftId = new Map<string, DraftPickEntry[]>();
  for (const p of [...draftPicks].sort((a, b) => a.pick_no - b.pick_no)) {
    const list = picksByDraftId.get(p.draft_id) ?? [];
    const slotStr = String(p.draft_slot).padStart(2, '0');
    list.push({
      pickNo: Number(p.pick_no),
      round: Number(p.round),
      draftSlot: Number(p.draft_slot),
      pickLabel: `${p.round}.${slotStr}`,
      owner: p.owner || 'Unknown',
      playerName: p.player_name,
      position: p.position || '—',
      nflTeam: p.nfl_team ?? null,
    });
    picksByDraftId.set(p.draft_id, list);
  }

  const draftBoards: DraftHistoryBoard[] = [...drafts]
    .filter((d) => (picksByDraftId.get(d.draft_id)?.length ?? 0) > 0)
    .sort((a, b) => b.season - a.season || b.draft_id.localeCompare(a.draft_id))
    .map((d) => {
      const picks = picksByDraftId.get(d.draft_id) ?? [];
      return {
        draftId: d.draft_id,
        season: Number(d.season),
        draftType: d.draft_type,
        status: d.status,
        rounds: Number(d.rounds),
        totalPicks: picks.length,
        picks,
      };
    });

  // 6. Build Per-Manager Trophy Cabinets (Championships, Division Titles, Podiums, Season Awards, Wall of Shame)
  const trophiesByOwner = new Map<string, TrophyAwardItem[]>();
  const shameByOwner = new Map<string, TrophyAwardItem[]>();
  const addTrophy = (owner: string, item: TrophyAwardItem) => {
    if (item.isShame) {
      const list = shameByOwner.get(owner) ?? [];
      list.push(item);
      shameByOwner.set(owner, list);
    } else {
      const list = trophiesByOwner.get(owner) ?? [];
      list.push(item);
      trophiesByOwner.set(owner, list);
    }
  };

  for (const s of seasonSummaries) {
    const rawSeasonMeta = seasonMetaBySeason.get(s.season)?.metadata ?? {};
    const champBannerText =
      typeof rawSeasonMeta.trophy_winner_banner_text === 'string' &&
      rawSeasonMeta.trophy_winner_banner_text.trim().length > 0
        ? rawSeasonMeta.trophy_winner_banner_text.trim()
        : 'League Champion';
    const loserBannerText =
      typeof rawSeasonMeta.trophy_loser_banner_text === 'string' &&
      rawSeasonMeta.trophy_loser_banner_text.trim().length > 0
        ? rawSeasonMeta.trophy_loser_banner_text.trim()
        : 'Last Place';

    const isRegDone =
      s.isComplete || s.status === 'post_season' || s.lastScoredWeek >= s.playoffWeekStart - 1;

    if (s.champion) {
      addTrophy(s.champion.owner, {
        type: 'championship',
        season: s.season,
        label: champBannerText,
        detail: `${s.champion.teamName} (${s.champion.wins}-${s.champion.losses})`,
        imageUrl: getTeamLogoForSeason(s.season, s.champion.owner),
      });
    }
    if (s.runnerUp) {
      addTrophy(s.runnerUp.owner, {
        type: 'runner_up',
        season: s.season,
        label: 'League Runner-Up',
        detail: `2nd Place · ${s.runnerUp.wins}-${s.runnerUp.losses}`,
        imageUrl: getTeamLogoForSeason(s.season, s.runnerUp.owner),
      });
    }
    if (s.thirdPlace) {
      addTrophy(s.thirdPlace.owner, {
        type: 'third_place',
        season: s.season,
        label: '3rd Place Podium',
        detail: `3rd Place · ${s.thirdPlace.wins}-${s.thirdPlace.losses}`,
        imageUrl: getTeamLogoForSeason(s.season, s.thirdPlace.owner),
      });
    }
    if (s.toiletBowl) {
      addTrophy(s.toiletBowl.owner, {
        type: 'toilet_bowl',
        season: s.season,
        label: loserBannerText,
        detail: `Toilet Bowl Loser (${s.standings.length}th) · ${s.toiletBowl.wins}-${s.toiletBowl.losses}`,
        imageUrl: getTeamLogoForSeason(s.season, s.toiletBowl.owner),
        isShame: true,
      });
    }

    if (isRegDone && s.standings.length > 0) {
      // Division Champions (use Sleeper division icon)
      for (const dw of s.divisionWinners) {
        addTrophy(dw.owner, {
          type: 'division_title',
          season: s.season,
          label: `${dw.divisionName} Champ`,
          detail: `${dw.wins}-${dw.losses} · ${dw.fpts.toFixed(1)} PF`,
          imageUrl: dw.divisionAvatarUrl,
        });
      }

      // #1 Overall Regular-Season Seed
      const topSeed = s.standings.find((r) => r.seed === 1) ?? null;
      if (topSeed) {
        addTrophy(topSeed.owner, {
          type: 'regular_season_champ',
          season: s.season,
          label: '#1 Overall Seed',
          detail: `Best Record · ${topSeed.wins}-${topSeed.losses}`,
          imageUrl: getTeamLogoForSeason(s.season, topSeed.owner),
        });
      }

      // Scoring King (Most Points For)
      if (s.pointsLeader) {
        addTrophy(s.pointsLeader.owner, {
          type: 'scoring_title',
          season: s.season,
          label: 'Scoring King',
          detail: `${s.pointsLeader.fpts.toFixed(1)} PF`,
          imageUrl: getTeamLogoForSeason(s.season, s.pointsLeader.owner),
        });
      }

      // Sharpest GM (Highest Lineup Efficiency %)
      const topEff = [...s.standings]
        .filter((r) => r.efficiencyPct !== null)
        .sort((a, b) => (b.efficiencyPct ?? 0) - (a.efficiencyPct ?? 0))[0];
      if (topEff && topEff.efficiencyPct !== null) {
        addTrophy(topEff.owner, {
          type: 'efficiency_title',
          season: s.season,
          label: 'Sharpest GM',
          detail: `${topEff.efficiencyPct.toFixed(1)}% Lineup Eff`,
          imageUrl: getTeamLogoForSeason(s.season, topEff.owner),
        });
      }

      // Season Single-Week High Score
      const seasonHighWeek = finalizedRows
        .filter((m) => Number(m.season) === s.season)
        .sort((a, b) => Number(b.points) - Number(a.points))[0];
      if (seasonHighWeek && seasonHighWeek.owner) {
        addTrophy(seasonHighWeek.owner, {
          type: 'weekly_high',
          season: s.season,
          label: 'Season High Week',
          detail: `${Number(seasonHighWeek.points).toFixed(2)} pts (Wk ${seasonHighWeek.week})`,
          imageUrl: getTeamLogoForSeason(s.season, seasonHighWeek.owner),
        });
      }
    }
  }

  // Attach pre-dynasty Keeper Era Championships (2021–2024) for matching league managers
  const canonicalOwnerByLower = new Map<string, string>(
    [...ownersChrono].map((o) => [o.toLowerCase(), o])
  );
  const keeperChampions: KeeperChampionBanner[] = [];
  for (const kc of [...keeperChampionships].sort((a, b) => b.season - a.season)) {
    const canonicalOwner = canonicalOwnerByLower.get(kc.owner.toLowerCase());
    if (!canonicalOwner) continue;
    const teamAvatarUrl = currentTeamAvatarByOwner.get(canonicalOwner) ?? null;
    keeperChampions.push({
      season: Number(kc.season),
      owner: canonicalOwner,
      eraHandle: kc.eraHandle ?? null,
      teamName: currentTeamNameByOwner.get(canonicalOwner) ?? canonicalOwner,
      teamAvatarUrl,
    });
    addTrophy(canonicalOwner, {
      type: 'keeper_championship',
      season: Number(kc.season),
      label: 'Keeper Era Champion',
      detail: kc.detail,
      icon: '🛡️',
      imageUrl: teamAvatarUrl,
      source: 'sleeper',
    });
  }

  // Attach curated annual Paulie's Awards for matching seasons & league managers
  for (const award of pauliesAwards) {
    if (!seasonMetaBySeason.has(Number(award.season))) continue;
    const canonicalOwner = canonicalOwnerByLower.get(award.owner.toLowerCase());
    if (!canonicalOwner) continue;
    addTrophy(canonicalOwner, {
      type: award.type,
      season: Number(award.season),
      label: award.label,
      detail: award.detail,
      icon: award.icon,
      imageUrl: getTeamLogoForSeason(Number(award.season), canonicalOwner),
      source: 'paulies',
      isShame: Boolean(award.isShame),
    });
  }

  const AWARD_PRIORITY: Record<TrophyAwardItem['type'], number> = {
    championship: 1,
    keeper_championship: 2,
    division_title: 3,
    paulies_highest: 4,
    runner_up: 5,
    third_place: 6,
    regular_season_champ: 7,
    scoring_title: 8,
    weekly_high: 9,
    efficiency_title: 10,
    paulies_manager: 11,
    paulies_individual: 12,
    paulies_player: 13,
    toilet_bowl: 14,
    paulies_shame: 15,
  };

  const trophyCabinets: ManagerTrophyCabinet[] = allTimeStandings
    .map((f) => {
      const trophies = [...(trophiesByOwner.get(f.owner) ?? [])].sort(
        (a, b) => AWARD_PRIORITY[a.type] - AWARD_PRIORITY[b.type] || b.season - a.season
      );
      const shameAwards = [...(shameByOwner.get(f.owner) ?? [])].sort(
        (a, b) => AWARD_PRIORITY[a.type] - AWARD_PRIORITY[b.type] || b.season - a.season
      );
      const playoffYears = seasonSummaries
        .filter((s) => s.standings.some((r) => r.owner === f.owner && r.madePlayoffs))
        .map((s) => s.season)
        .sort((a, b) => a - b);
      const latestDivisionAvatarUrl =
        seasonSummaries
          .map((s) => s.standings.find((r) => r.owner === f.owner)?.divisionAvatarUrl ?? null)
          .find((url): url is string => url !== null) ?? null;
      return {
        owner: f.owner,
        currentTeamName: f.currentTeamName,
        currentTeamAvatarUrl: currentTeamAvatarByOwner.get(f.owner) ?? null,
        currentDivisionName: f.currentDivisionName,
        currentDivisionAvatarUrl: latestDivisionAvatarUrl,
        championships: f.championships,
        keeperChampionships: trophies.filter((t) => t.type === 'keeper_championship').length,
        divisionTitles: f.divisionTitles,
        podiums: f.podiums,
        scoringTitles: trophies.filter((t) => t.type === 'scoring_title').length,
        regularSeasonTitles: trophies.filter((t) => t.type === 'regular_season_champ').length,
        toiletBowls: f.toiletBowls,
        totalHardware: trophies.length,
        playoffYears,
        trophies,
        shameAwards,
      };
    })
    .sort(
      (a, b) =>
        b.championships - a.championships ||
        b.keeperChampionships - a.keeperChampionships ||
        b.divisionTitles - a.divisionTitles ||
        b.totalHardware - a.totalHardware ||
        a.toiletBowls - b.toiletBowls ||
        a.owner.localeCompare(b.owner)
    );

  return {
    seasons: seasonSummaries,
    keeperChampions,
    allTimeStandings,
    trophyCabinets,
    h2hOwners,
    h2hMatrix,
    records,
    drafts: draftBoards,
  };
}
