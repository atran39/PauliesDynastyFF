import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { resolveTrophyArtVariant, TROPHY_IMAGE_BY_VARIANT } from '@/components/TrophyArt';
import { PAULIES_AWARDS } from '@/lib/paulies-awards';
import {
  attachTopScoreLineups,
  buildLeagueHistoryPayload,
  resolveSleeperImageUrl,
  type HistoryBracketInput,
  type HistoryDraftInput,
  type HistoryDraftPickInput,
  type HistoryManagerInput,
  type HistoryMatchupInput,
  type HistorySeasonInput,
} from '@/lib/league-history';

function buildFixture() {
  const seasons: HistorySeasonInput[] = [
    {
      league_id: 1,
      season: 2025,
      name: "Paulie's Dynasty",
      status: 'complete',
      playoff_week_start: 15,
      last_scored_week: 17,
    },
    {
      league_id: 2,
      season: 2026,
      name: "Paulie's Dynasty",
      status: 'post_season',
      playoff_week_start: 15,
      last_scored_week: 15,
    },
  ];

  // 4-team mini league across 2025 (complete) and 2026 (in-progress playoffs)
  const managers: HistoryManagerInput[] = [
    // 2025 complete
    {
      league_id: 1,
      season: 2025,
      roster_id: 1,
      display_name: 'hunter',
      username: 'hunter',
      team_name: 'Hunter Squad',
      wins: 20,
      losses: 8,
      ties: 0,
      fpts: 1920.5,
      fpts_against: 1650.2,
      ppts: 2100.0,
      final_rank: 1,
    },
    {
      league_id: 1,
      season: 2025,
      roster_id: 2,
      display_name: 'ben',
      username: 'ben',
      team_name: 'Ben Slayers',
      wins: 18,
      losses: 10,
      ties: 0,
      fpts: 1995.0,
      fpts_against: 1700.0,
      ppts: 2200.0,
      final_rank: 2,
    },
    {
      league_id: 1,
      season: 2025,
      roster_id: 3,
      display_name: 'andre',
      username: 'andre',
      team_name: 'Andre Dynasty',
      wins: 14,
      losses: 14,
      ties: 0,
      fpts: 1750.0,
      fpts_against: 1780.0,
      ppts: 2000.0,
      final_rank: 3,
    },
    {
      league_id: 1,
      season: 2025,
      roster_id: 4,
      display_name: 'rick',
      username: 'rick',
      team_name: 'Rick Tanks',
      wins: 4,
      losses: 24,
      ties: 0,
      fpts: 1320.4,
      fpts_against: 1855.7,
      ppts: 1600.0,
      final_rank: 4,
    },
    // 2026 post_season (no final_rank yet)
    {
      league_id: 2,
      season: 2026,
      roster_id: 1,
      display_name: 'hunter',
      username: 'hunter',
      team_name: 'Hunter Repeat',
      wins: 16,
      losses: 12,
      ties: 0,
      fpts: 1810.0,
      fpts_against: 1720.0,
      ppts: 2010.0,
      final_rank: null,
    },
    {
      league_id: 2,
      season: 2026,
      roster_id: 2,
      display_name: 'ben',
      username: 'ben',
      team_name: 'Ben Slayers 26',
      wins: 22,
      losses: 6,
      ties: 0,
      fpts: 2050.25,
      fpts_against: 1610.0,
      ppts: 2250.0,
      final_rank: null,
    },
    {
      league_id: 2,
      season: 2026,
      roster_id: 3,
      display_name: 'andre',
      username: 'andre',
      team_name: 'Andre Dynasty',
      wins: 12,
      losses: 16,
      ties: 0,
      fpts: 1680.0,
      fpts_against: 1790.0,
      ppts: 1900.0,
      final_rank: null,
    },
    {
      league_id: 2,
      season: 2026,
      roster_id: 4,
      display_name: 'rick',
      username: 'rick',
      team_name: 'Rick Rebuilders',
      wins: 6,
      losses: 22,
      ties: 0,
      fpts: 1410.0,
      fpts_against: 1830.25,
      ppts: 1700.0,
      final_rank: null,
    },
  ];

  const pair = (
    league_id: number,
    season: number,
    week: number,
    is_playoff: boolean,
    matchup_id: number,
    a: { rid: number; owner: string; team: string; pts: number },
    b: { rid: number; owner: string; team: string; pts: number }
  ): HistoryMatchupInput[] => {
    const aRes: 'W' | 'L' | 'T' = a.pts > b.pts ? 'W' : a.pts < b.pts ? 'L' : 'T';
    const bRes: 'W' | 'L' | 'T' = b.pts > a.pts ? 'W' : b.pts < a.pts ? 'L' : 'T';
    return [
      {
        league_id,
        season,
        week,
        is_playoff,
        matchup_id,
        roster_id: a.rid,
        owner: a.owner,
        team_name: a.team,
        opponent_roster_id: b.rid,
        opponent_owner: b.owner,
        points: a.pts,
        opponent_points: b.pts,
        result: aRes,
      },
      {
        league_id,
        season,
        week,
        is_playoff,
        matchup_id,
        roster_id: b.rid,
        owner: b.owner,
        team_name: b.team,
        opponent_roster_id: a.rid,
        opponent_owner: a.owner,
        points: b.pts,
        opponent_points: a.pts,
        result: bRes,
      },
    ];
  };

  const matchups: HistoryMatchupInput[] = [
    // 2025 Wk 1: shootout (hunter 175.4 vs ben 168.2) & blowout (andre 140 vs rick 72.5)
    ...pair(
      1,
      2025,
      1,
      false,
      1,
      { rid: 1, owner: 'hunter', team: 'Hunter Squad', pts: 175.4 },
      { rid: 2, owner: 'ben', team: 'Ben Slayers', pts: 168.2 }
    ),
    ...pair(
      1,
      2025,
      1,
      false,
      2,
      { rid: 3, owner: 'andre', team: 'Andre Dynasty', pts: 140.0 },
      { rid: 4, owner: 'rick', team: 'Rick Tanks', pts: 72.5 }
    ),
    // 2025 Wk 2: nail-biter (hunter 121.35 vs andre 121.10) & ben 135 vs rick 95
    ...pair(
      1,
      2025,
      2,
      false,
      1,
      { rid: 1, owner: 'hunter', team: 'Hunter Squad', pts: 121.35 },
      { rid: 3, owner: 'andre', team: 'Andre Dynasty', pts: 121.1 }
    ),
    ...pair(
      1,
      2025,
      2,
      false,
      2,
      { rid: 2, owner: 'ben', team: 'Ben Slayers', pts: 135.0 },
      { rid: 4, owner: 'rick', team: 'Rick Tanks', pts: 95.0 }
    ),
    // 2025 Wk 15 (Playoffs Round 1): hunter beats andre, ben beats rick
    ...pair(
      1,
      2025,
      15,
      true,
      1,
      { rid: 1, owner: 'hunter', team: 'Hunter Squad', pts: 151.2 },
      { rid: 3, owner: 'andre', team: 'Andre Dynasty', pts: 118.6 }
    ),
    ...pair(
      1,
      2025,
      15,
      true,
      2,
      { rid: 2, owner: 'ben', team: 'Ben Slayers', pts: 144.8 },
      { rid: 4, owner: 'rick', team: 'Rick Tanks', pts: 88.0 }
    ),
    // 2025 Wk 16 (Playoffs Round 2 - Championship): hunter beats ben -> hunter 4-game win streak
    ...pair(
      1,
      2025,
      16,
      true,
      1,
      { rid: 1, owner: 'hunter', team: 'Hunter Squad', pts: 162.0 },
      { rid: 2, owner: 'ben', team: 'Ben Slayers', pts: 149.5 }
    ),
    // 2026 Wk 1: hunter beats rick (extends streak across seasons to 5!) & ben beats andre
    ...pair(
      2,
      2026,
      1,
      false,
      1,
      { rid: 1, owner: 'hunter', team: 'Hunter Repeat', pts: 138.0 },
      { rid: 4, owner: 'rick', team: 'Rick Rebuilders', pts: 81.0 }
    ),
    ...pair(
      2,
      2026,
      1,
      false,
      2,
      { rid: 2, owner: 'ben', team: 'Ben Slayers 26', pts: 158.0 },
      { rid: 3, owner: 'andre', team: 'Andre Dynasty', pts: 112.0 }
    ),
    // 2026 Wk 15 (finalized playoff week): ben beats hunter (ends hunter streak at 5)
    ...pair(
      2,
      2026,
      15,
      true,
      1,
      { rid: 2, owner: 'ben', team: 'Ben Slayers 26', pts: 142.0 },
      { rid: 1, owner: 'hunter', team: 'Hunter Repeat', pts: 130.0 }
    ),
    // 2026 Wk 16 (IN PROGRESS — week > last_scored_week=15): partial 14.2 score MUST be excluded from records & H2H
    ...pair(
      2,
      2026,
      16,
      true,
      1,
      { rid: 2, owner: 'ben', team: 'Ben Slayers 26', pts: 14.2 },
      { rid: 3, owner: 'andre', team: 'Andre Dynasty', pts: 9.8 }
    ),
    // 2026 Wk 17 (unplayed BYE 0.00)
    {
      league_id: 2,
      season: 2026,
      week: 17,
      is_playoff: true,
      matchup_id: null,
      roster_id: 1,
      owner: 'hunter',
      team_name: 'Hunter Repeat',
      opponent_roster_id: null,
      opponent_owner: null,
      points: 0,
      opponent_points: null,
      result: 'BYE',
    },
  ];

  const brackets: HistoryBracketInput[] = [
    // 2025 Winners Bracket
    {
      league_id: 1,
      season: 2025,
      bracket_type: 'winners',
      round: 1,
      match_id: 1,
      team1_roster_id: 1,
      team2_roster_id: 3,
      winner_roster_id: 1,
      loser_roster_id: 3,
      placement: null,
    },
    {
      league_id: 1,
      season: 2025,
      bracket_type: 'winners',
      round: 2,
      match_id: 2,
      team1_roster_id: 1,
      team2_roster_id: 2,
      winner_roster_id: 1,
      loser_roster_id: 2,
      placement: 1,
    },
    // 2025 Losers Bracket
    {
      league_id: 1,
      season: 2025,
      bracket_type: 'losers',
      round: 1,
      match_id: 1,
      team1_roster_id: 4,
      team2_roster_id: 3,
      winner_roster_id: 3,
      loser_roster_id: 4,
      placement: 4,
    },
  ];

  const drafts: HistoryDraftInput[] = [
    {
      draft_id: 'empty_pre_draft',
      league_id: 1,
      season: 2025,
      draft_type: 'snake',
      status: 'pre_draft',
      rounds: 26,
    },
    {
      draft_id: 'startup_2025',
      league_id: 1,
      season: 2025,
      draft_type: 'snake',
      status: 'complete',
      rounds: 26,
    },
    {
      draft_id: 'rookie_2026',
      league_id: 2,
      season: 2026,
      draft_type: 'linear',
      status: 'complete',
      rounds: 4,
    },
  ];

  const draftPicks: HistoryDraftPickInput[] = [
    {
      draft_id: 'startup_2025',
      season: 2025,
      pick_no: 2,
      round: 1,
      draft_slot: 2,
      owner: 'ben',
      player_name: 'Josh Allen',
      position: 'QB',
      nfl_team: 'BUF',
    },
    {
      draft_id: 'startup_2025',
      season: 2025,
      pick_no: 1,
      round: 1,
      draft_slot: 1,
      owner: 'hunter',
      player_name: "Ja'Marr Chase",
      position: 'WR',
      nfl_team: 'CIN',
    },
    {
      draft_id: 'rookie_2026',
      season: 2026,
      pick_no: 1,
      round: 1,
      draft_slot: 1,
      owner: 'rick',
      player_name: 'Ashton Jeanty',
      position: 'RB',
      nfl_team: 'LV',
    },
  ];

  return { seasons, managers, matchups, brackets, drafts, draftPicks };
}

describe('buildLeagueHistoryPayload', () => {
  it('computes Trophy Room placements for complete seasons and handles in-progress post_season', () => {
    const payload = buildLeagueHistoryPayload(buildFixture());

    expect(payload.seasons.map((s) => s.season)).toEqual([2026, 2025]);

    const s2025 = payload.seasons.find((s) => s.season === 2025)!;
    expect(s2025.isComplete).toBe(true);
    expect(s2025.champion?.owner).toBe('hunter');
    expect(s2025.runnerUp?.owner).toBe('ben');
    expect(s2025.thirdPlace?.owner).toBe('andre');
    expect(s2025.toiletBowl?.owner).toBe('rick');
    expect(s2025.pointsLeader?.owner).toBe('ben');

    const s2026 = payload.seasons.find((s) => s.season === 2026)!;
    expect(s2026.isComplete).toBe(false);
    expect(s2026.champion).toBeNull();
    expect(s2026.toiletBowl).toBeNull();
    expect(s2026.pointsLeader?.owner).toBe('ben');
  });

  it('aggregates All-Time Franchise Standings with separate Overall, H2H, and Playoff records', () => {
    const payload = buildLeagueHistoryPayload(buildFixture());

    // Hunter leads all-time due to 1 championship
    expect(payload.allTimeStandings[0].owner).toBe('hunter');
    const hunter = payload.allTimeStandings.find((r) => r.owner === 'hunter')!;
    expect(hunter.championships).toBe(1);
    expect(hunter.podiums).toBe(1);
    expect(hunter.seasonsPlayed).toBe(2);
    expect(hunter.wins).toBe(36);
    expect(hunter.losses).toBe(20);
    expect(hunter.h2hWins).toBe(3); // 2025 Wk1, 2025 Wk2, 2026 Wk1
    expect(hunter.h2hLosses).toBe(0);
    expect(hunter.playoffWins).toBe(2); // 2025 Wk15, 2025 Wk16
    expect(hunter.playoffLosses).toBe(1); // 2026 Wk15
    expect(hunter.totalPointsFor).toBe(3730.5);
    expect(hunter.avgFinish).toBe(1);
    expect(hunter.currentTeamName).toBe('Hunter Repeat');

    const rick = payload.allTimeStandings.find((r) => r.owner === 'rick')!;
    expect(rick.toiletBowls).toBe(1);
    expect(rick.championships).toBe(0);
    expect(rick.avgFinish).toBe(4);
  });

  it('builds a symmetric H2H matrix and excludes unfinalized playoff weeks', () => {
    const payload = buildLeagueHistoryPayload(buildFixture());

    // Hunter vs Ben: 2025 Wk1 (H wins), 2025 Wk16 PO (H wins), 2026 Wk15 PO (B wins)
    const hb = payload.h2hMatrix.hunter.ben;
    const bh = payload.h2hMatrix.ben.hunter;
    expect(hb.wins).toBe(2);
    expect(hb.losses).toBe(1);
    expect(hb.playoffWins).toBe(1);
    expect(hb.playoffLosses).toBe(1);
    expect(bh.wins).toBe(hb.losses);
    expect(bh.losses).toBe(hb.wins);
    expect(bh.pointsFor).toBe(hb.pointsAgainst);
    expect(bh.pointsAgainst).toBe(hb.pointsFor);

    // 2026 Wk 16 (week > last_scored_week=15) ben vs andre MUST NOT be counted
    const ba = payload.h2hMatrix.ben.andre;
    expect(ba.wins).toBe(1); // Only 2026 Wk 1
    expect(ba.playoffWins).toBe(0);
  });

  it('computes League Record Book accurately and ignores partial unfinalized scores', () => {
    const { records } = buildLeagueHistoryPayload(buildFixture());

    expect(records.highestWeeks[0]).toMatchObject({
      owner: 'hunter',
      season: 2025,
      week: 1,
      points: 175.4,
    });

    // Partial 2026 Wk 16 scores (9.8 / 14.2) and 0.00 BYE must NOT appear in lowestWeeks
    expect(records.lowestWeeks[0]).toMatchObject({
      owner: 'rick',
      season: 2025,
      week: 1,
      points: 72.5,
    });

    // Biggest blowout: andre 140 vs rick 72.5 (+67.5)
    expect(records.biggestBlowouts[0]).toMatchObject({
      owner: 'andre',
      opponentOwner: 'rick',
      margin: 67.5,
    });

    // Closest nail-biter: hunter 121.35 vs andre 121.10 (+0.25)
    expect(records.closestGames[0]).toMatchObject({
      owner: 'hunter',
      opponentOwner: 'andre',
      margin: 0.25,
    });

    // Highest shootout: hunter 175.4 + ben 168.2 = 343.6
    expect(records.highestShootouts[0]).toMatchObject({
      owner: 'hunter',
      opponentOwner: 'ben',
      combinedPoints: 343.6,
    });

    // Longest win streak spans seasons: hunter won 2025 Wk1, Wk2, Wk15, Wk16, 2026 Wk1 (5 straight)
    expect(records.longestWinStreaks[0]).toMatchObject({
      owner: 'hunter',
      streak: 5,
      startLabel: '2025 Wk 1',
      endLabel: '2026 Wk 1',
    });

    // Highest season PF: ben 2026 (2050.25)
    expect(records.highestSeasonPf[0]).toMatchObject({
      owner: 'ben',
      season: 2026,
      fpts: 2050.25,
    });
  });

  it('attaches actual matchup scores to Playoff Bracket cards by playoffWeekStart + round - 1', () => {
    const payload = buildLeagueHistoryPayload(buildFixture());
    const s2025 = payload.seasons.find((s) => s.season === 2025)!;

    expect(s2025.winnersBracket).toHaveLength(2);
    const titleGame = s2025.winnersBracket.find((m) => m.placement === 1)!;
    expect(titleGame.round).toBe(2);
    expect(titleGame.week).toBe(16);
    expect(titleGame.team1Owner).toBe('hunter');
    expect(titleGame.team1Points).toBe(162.0);
    expect(titleGame.team2Owner).toBe('ben');
    expect(titleGame.team2Points).toBe(149.5);
    expect(titleGame.winnerRosterId).toBe(1);
  });

  it('builds Draft History Boards sorted newest first, skips empty pre_drafts, and formats pick labels', () => {
    const payload = buildLeagueHistoryPayload(buildFixture());

    expect(payload.drafts.map((d) => d.draftId)).toEqual(['rookie_2026', 'startup_2025']);
    const startup = payload.drafts.find((d) => d.draftId === 'startup_2025')!;
    expect(startup.totalPicks).toBe(2);
    expect(startup.picks[0]).toMatchObject({
      pickNo: 1,
      pickLabel: '1.01',
      owner: 'hunter',
      playerName: "Ja'Marr Chase",
    });
    expect(startup.picks[1]).toMatchObject({
      pickNo: 2,
      pickLabel: '1.02',
      owner: 'ben',
      playerName: 'Josh Allen',
    });
  });

  it('returns up to 10 highest and 10 lowest single-week scores and attaches matching starting lineups ordered by slot', () => {
    const payload = buildLeagueHistoryPayload(buildFixture());
    // Fixture has 20 finalized team-weeks, so highestWeeks & lowestWeeks must each return Top/Bottom 10
    expect(payload.records.highestWeeks).toHaveLength(10);
    expect(payload.records.lowestWeeks).toHaveLength(10);
    expect(payload.records.lowestSeasonPf[0]).toMatchObject({
      owner: 'rick',
      season: 2025,
      fpts: 1320.4,
    });
    expect(payload.records.highestWeeks[0]).toMatchObject({
      leagueId: 1,
      rosterId: 1,
      season: 2025,
      week: 1,
      owner: 'hunter',
      teamName: 'Hunter Squad',
      points: 175.4,
    });
    expect(payload.records.lowestWeeks[0]).toMatchObject({
      leagueId: 1,
      rosterId: 4,
      season: 2025,
      week: 1,
      owner: 'rick',
      teamName: 'Rick Tanks',
      points: 72.5,
    });

    const enriched = attachTopScoreLineups(payload.records.highestWeeks, [
      {
        league_id: 1,
        season: 2025,
        week: 1,
        roster_id: 1,
        player_name: "Ja'Marr Chase",
        position: 'WR',
        nfl_team: 'CIN',
        starter_slot: 3,
        actual_points: 41.2,
        projected_points: 19.4,
      },
      {
        league_id: 1,
        season: 2025,
        week: 1,
        roster_id: 1,
        player_name: 'Josh Allen',
        position: 'QB',
        nfl_team: 'BUF',
        starter_slot: 0,
        actual_points: 35.8,
        projected_points: 22.1,
      },
      // Non-matching roster should be ignored for hunter's entry
      {
        league_id: 1,
        season: 2025,
        week: 1,
        roster_id: 99,
        player_name: 'Other Player',
        position: 'RB',
        nfl_team: 'NYG',
        starter_slot: 1,
        actual_points: 50.0,
        projected_points: 10.0,
      },
    ]);

    expect(enriched[0].starters).toEqual([
      {
        playerName: 'Josh Allen',
        position: 'QB',
        nflTeam: 'BUF',
        starterSlot: 0,
        points: 35.8,
        projectedPoints: 22.1,
      },
      {
        playerName: "Ja'Marr Chase",
        position: 'WR',
        nflTeam: 'CIN',
        starterSlot: 3,
        points: 41.2,
        projectedPoints: 19.4,
      },
    ]);
    expect(enriched[1].starters).toBeUndefined();
  });

  it('computes division titles and per-manager trophy cabinets including Wall of Shame', () => {
    const fixture = buildFixture();
    // Add Sleeper division names, division avatars & trophy banner metadata
    fixture.seasons[0].metadata = {
      division_1: 'North Division',
      division_2: 'South Division',
      division_1_avatar: 'https://sleepercdn.com/uploads/north-div.jpg',
      division_2_avatar: 'https://sleepercdn.com/uploads/south-div.jpg',
      trophy_winner_banner_text: "PAULIE'S CHAMPION",
      trophy_loser_banner_text: 'THE 💩 KING',
    };
    fixture.seasons[1].metadata = {
      division_1: 'North Division',
      division_2: 'South Division',
      division_1_avatar: 'https://sleepercdn.com/uploads/north-div.jpg',
      division_2_avatar: 'https://sleepercdn.com/uploads/south-div.jpg',
    };
    // Assign hunter & ben to Division 1, andre & rick to Division 2 in both seasons
    for (const m of fixture.managers) {
      m.roster_settings = {
        division: m.roster_id === 1 || m.roster_id === 2 ? 1 : 2,
      };
      if (m.display_name === 'hunter') {
        m.avatar = 'https://sleepercdn.com/uploads/hunter-logo.jpg';
      } else if (m.display_name === 'andre') {
        m.avatar = '2718dca70f66a610452263999d14c9b9';
      }
    }

    const payload = buildLeagueHistoryPayload(fixture);

    const s2025 = payload.seasons.find((s) => s.season === 2025)!;
    expect(s2025.divisionWinners).toEqual([
      expect.objectContaining({
        divisionId: 1,
        divisionName: 'North Division',
        divisionAvatarUrl: 'https://sleepercdn.com/uploads/north-div.jpg',
        owner: 'hunter',
      }),
      expect.objectContaining({
        divisionId: 2,
        divisionName: 'South Division',
        divisionAvatarUrl: 'https://sleepercdn.com/uploads/south-div.jpg',
        owner: 'andre',
      }),
    ]);

    const s2026 = payload.seasons.find((s) => s.season === 2026)!;
    // In 2026 post_season, ben (22-6) overtakes hunter (16-12) in North Division; andre repeats in South
    expect(s2026.divisionWinners).toEqual([
      expect.objectContaining({ divisionId: 1, divisionName: 'North Division', owner: 'ben' }),
      expect.objectContaining({ divisionId: 2, divisionName: 'South Division', owner: 'andre' }),
    ]);

    // Trophy cabinets
    const hunterCab = payload.trophyCabinets.find((c) => c.owner === 'hunter')!;
    expect(hunterCab.championships).toBe(1);
    expect(hunterCab.divisionTitles).toBe(1);
    expect(hunterCab.currentTeamAvatarUrl).toBe('https://sleepercdn.com/uploads/hunter-logo.jpg');
    expect(hunterCab.currentDivisionAvatarUrl).toBe('https://sleepercdn.com/uploads/north-div.jpg');
    expect(
      hunterCab.trophies.some(
        (t) =>
          t.type === 'championship' &&
          t.label === "PAULIE'S CHAMPION" &&
          t.imageUrl === 'https://sleepercdn.com/uploads/hunter-logo.jpg'
      )
    ).toBe(true);
    expect(
      hunterCab.trophies.some(
        (t) =>
          t.type === 'division_title' &&
          t.label === 'North Division Champ' &&
          t.season === 2025 &&
          t.imageUrl === 'https://sleepercdn.com/uploads/north-div.jpg'
      )
    ).toBe(true);

    const andreCab = payload.trophyCabinets.find((c) => c.owner === 'andre')!;
    expect(andreCab.divisionTitles).toBe(2);
    expect(andreCab.currentDivisionName).toBe('South Division');
    expect(andreCab.currentTeamAvatarUrl).toBe(
      'https://sleepercdn.com/avatars/thumbs/2718dca70f66a610452263999d14c9b9'
    );
    expect(resolveSleeperImageUrl('https://evil.example.com/a.png')).toBeNull();

    const rickCab = payload.trophyCabinets.find((c) => c.owner === 'rick')!;
    expect(rickCab.toiletBowls).toBe(1);
    expect(rickCab.shameAwards).toHaveLength(1);
    expect(rickCab.shameAwards[0]).toMatchObject({
      type: 'toilet_bowl',
      season: 2025,
      label: 'THE 💩 KING',
    });
  });

  it("attaches curated 2025 Paulie's Awards to the matching managers' cabinets and Wall of Shame", () => {
    const owners = [
      'benslayer68',
      'thinkfast86',
      'mmasison',
      'dlaffs',
      'diddledum',
      'mikulis',
      'schlaich',
      'izzyfromdwntwn',
      'hunterm19',
      'dbrickashawc',
      'dvdtequa',
      'pjwelling',
    ];
    const payload = buildLeagueHistoryPayload({
      seasons: [
        {
          league_id: 1,
          season: 2025,
          name: "Paulie's Dynasty",
          status: 'complete',
          playoff_week_start: 15,
          last_scored_week: 17,
        },
      ],
      managers: owners.map((owner, idx) => ({
        league_id: 1,
        season: 2025,
        roster_id: idx + 1,
        display_name: owner,
        username: owner,
        team_name: `Team ${owner}`,
        wins: 10,
        losses: 10,
        ties: 0,
        fpts: 1500 + idx,
        fpts_against: 1500,
        ppts: 1700,
        final_rank: idx + 1,
      })),
      matchups: [],
      brackets: [],
      drafts: [],
      draftPicks: [],
    });

    const getPaulies = (owner: string) =>
      payload.trophyCabinets
        .find((c) => c.owner === owner)!
        .trophies.filter((t) => t.source === 'paulies')
        .map((t) => t.label);

    const getPauliesShame = (owner: string) =>
      payload.trophyCabinets
        .find((c) => c.owner === owner)!
        .shameAwards.filter((t) => t.source === 'paulies')
        .map((t) => t.label);

    expect(getPaulies('schlaich')).toEqual([
      'The Wallace Loh Man of the Year',
      'Nickname of the Year',
    ]);
    expect(getPaulies('dvdtequa')).toEqual([
      'Executive of the Year',
      'Best Single Piece of Content',
      'Best Team Brand',
    ]);
    expect(getPaulies('benslayer68')).toEqual(['Coach of the Year', 'Most Efficient (VEI)']);
    expect(getPaulies('dbrickashawc')).toEqual([
      'Rookie Manager of the Year',
      'Taxi Squadder of the Year',
    ]);
    expect(getPaulies('hunterm19')).toEqual(['Content Creator of the Year']);
    expect(getPaulies('thinkfast86')).toEqual(['Ice Man']);
    expect(getPaulies('mikulis')).toEqual(['Owner of the Year', 'Fantasy MVP']);
    expect(getPaulies('dlaffs')).toEqual(['Best Power Ranking', 'Rookie of the Year']);

    // Wall of Shame Paulie's Awards
    expect(getPauliesShame('diddledum')).toEqual(['Cloen of the Year']);
    expect(getPauliesShame('mmasison')).toEqual(['Injury of the Year']);
    expect(getPaulies('diddledum')).toEqual([]);
    expect(getPaulies('mmasison')).toEqual([]);

    // Owner of the Year has no parenthetical
    const ownerAward = payload.trophyCabinets
      .find((c) => c.owner === 'mikulis')!
      .trophies.find((t) => t.label === 'Owner of the Year')!;
    expect(ownerAward.detail).toBe('Surprise Award · Ryan McCunney');

    // Pre-Dynasty Keeper Era Championships (2021–2024)
    expect(payload.keeperChampions.map((k) => [k.season, k.owner, k.eraHandle])).toEqual([
      [2024, 'benslayer68', null],
      [2023, 'dlaffs', null],
      [2022, 'izzyfromdwntwn', 'izzyfoshizzy8'],
      [2021, 'diddledum', 'TheVermanator'],
    ]);
    for (const [owner, year] of [
      ['benslayer68', 2024],
      ['dlaffs', 2023],
      ['izzyfromdwntwn', 2022],
      ['diddledum', 2021],
    ] as const) {
      const cab = payload.trophyCabinets.find((c) => c.owner === owner)!;
      expect(cab.keeperChampionships).toBe(1);
      expect(
        cab.trophies.some((t) => t.type === 'keeper_championship' && t.season === year)
      ).toBe(true);
    }

    // Personalized divisional champ trophies map to division-specific 3D figurines
    expect(
      resolveTrophyArtVariant({
        type: 'division_title',
        label: 'Straight White Male Division Champ',
      })
    ).toBe('division_swm');
    expect(
      resolveTrophyArtVariant({
        type: 'division_title',
        label: 'Flock of Distinguished Gentlemen Champ',
      })
    ).toBe('division_flock');
    expect(
      resolveTrophyArtVariant({
        type: 'division_title',
        label: 'Quad Kings Champ',
      })
    ).toBe('division_quad_kings');
    expect(
      resolveTrophyArtVariant({
        type: 'division_title',
        label: 'Division 4 Champ',
      })
    ).toBe('division_title');

    // Every curated Paulie's Award & trophy variant resolves to an existing 3D figurine PNG on disk
    for (const award of PAULIES_AWARDS) {
      const variant = resolveTrophyArtVariant(award);
      const imgPath = TROPHY_IMAGE_BY_VARIANT[variant];
      expect(existsSync(join(process.cwd(), 'public', imgPath))).toBe(true);
    }
    for (const imgPath of Object.values(TROPHY_IMAGE_BY_VARIANT)) {
      expect(existsSync(join(process.cwd(), 'public', imgPath))).toBe(true);
    }
    for (const bannerFile of [
      'banner_championship.png',
      'banner_keeper.png',
      'banner_division.png',
      'banner_playoffs.png',
      'banner_shame.png',
    ]) {
      expect(existsSync(join(process.cwd(), 'public', 'banners', bannerFile))).toBe(true);
    }
  });
});
