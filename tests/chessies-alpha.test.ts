import { describe, expect, it } from 'vitest';
import {
  buildChessiesAlphaPayload,
  computeChessiesSeasonReport,
  selectOptimalLineup,
  summarizeManagerOverrideBias,
  type ChessiesMatchupInput,
  type ChessiesPlayerInput,
} from '@/lib/chessies-alpha';

const SLOTS = ['QB', 'RB', 'WR', 'FLEX', 'SUPER_FLEX', 'BN'];

function makePlayer(overrides: Partial<ChessiesPlayerInput>): ChessiesPlayerInput {
  return {
    league_id: 1,
    season: 2025,
    week: 1,
    roster_id: 1,
    owner: 'alice',
    sleeper_player_id: 'p1',
    player_name: 'Player 1',
    position: 'WR',
    nfl_team: 'BUF',
    is_starter: false,
    starter_slot: 'BN',
    actual_points: 0,
    projected_points: 0,
    ...overrides,
  };
}

describe('selectOptimalLineup', () => {
  it('fills dedicated slots before FLEX and SUPER_FLEX for global optimality', () => {
    const roster: ChessiesPlayerInput[] = [
      makePlayer({ sleeper_player_id: 'qb1', position: 'QB', projected_points: 22, actual_points: 20 }),
      makePlayer({ sleeper_player_id: 'qb2', position: 'QB', projected_points: 18, actual_points: 15 }),
      makePlayer({ sleeper_player_id: 'rb1', position: 'RB', projected_points: 16, actual_points: 14 }),
      makePlayer({ sleeper_player_id: 'rb2', position: 'RB', projected_points: 12, actual_points: 10 }),
      makePlayer({ sleeper_player_id: 'wr1', position: 'WR', projected_points: 15, actual_points: 18 }),
      makePlayer({ sleeper_player_id: 'wr2', position: 'WR', projected_points: 11, actual_points: 5 }),
    ];

    const opt = selectOptimalLineup(roster, SLOTS, 'projected');
    expect(opt.map((x) => `${x.slot}:${x.player.sleeper_player_id}`)).toEqual([
      'QB:qb1',
      'RB:rb1',
      'WR:wr1',
      'FLEX:rb2',
      'SUPER_FLEX:qb2',
    ]);
  });

  it('prefers the manager actual starter on exact projection ties to avoid fake overrides', () => {
    const roster: ChessiesPlayerInput[] = [
      makePlayer({ sleeper_player_id: 'wrA', position: 'WR', projected_points: 10, actual_points: 5, is_starter: true }),
      makePlayer({ sleeper_player_id: 'wrB', position: 'WR', projected_points: 10, actual_points: 20, is_starter: false }),
    ];

    const opt = selectOptimalLineup(roster, ['WR', 'BN'], 'projected');
    expect(opt[0].player.sleeper_player_id).toBe('wrA');
  });
});

describe('computeChessiesSeasonReport & buildChessiesAlphaPayload', () => {
  it('computes weekly & cumulative CHESSIE alpha, swaps, and matchup flips accurately', () => {
    const matchups: ChessiesMatchupInput[] = [
      {
        league_id: 1,
        season: 2025,
        week: 1,
        is_playoff: false,
        roster_id: 1,
        owner: 'alice',
        team_name: 'Team Alice',
        opponent_roster_id: 2,
        opponent_owner: 'bob',
        opponent_points: 35,
        points: 40, // Alice started gut-feel WR2 (20 actual) over proj-favorite WR1 (10 actual) -> +10 alpha & won game!
        result: 'W',
      },
      {
        league_id: 1,
        season: 2025,
        week: 2,
        is_playoff: false,
        roster_id: 1,
        owner: 'alice',
        team_name: 'Team Alice',
        opponent_roster_id: 2,
        opponent_owner: 'bob',
        opponent_points: 30,
        points: 26, // Alice benched proj-favorite WR1 (15 actual) for WR2 (8 actual) -> -7 alpha & lost game!
        result: 'L',
      },
    ];

    const players: ChessiesPlayerInput[] = [
      // Week 1: QB (20) + WR2 (20, proj 9) started; WR1 (10, proj 14) benched
      makePlayer({ week: 1, sleeper_player_id: 'qb1', player_name: 'Josh Allen', position: 'QB', is_starter: true, starter_slot: 'QB', projected_points: 22, actual_points: 20 }),
      makePlayer({ week: 1, sleeper_player_id: 'wr2', player_name: 'Sleeper Dart', position: 'WR', is_starter: true, starter_slot: 'WR', projected_points: 9, actual_points: 20 }),
      makePlayer({ week: 1, sleeper_player_id: 'wr1', player_name: 'Proj Favorite', position: 'WR', is_starter: false, starter_slot: 'BN', projected_points: 14, actual_points: 10 }),

      // Week 2: QB (18) + WR2 (8, proj 9) started; WR1 (15, proj 14) benched
      makePlayer({ week: 2, sleeper_player_id: 'qb1', player_name: 'Josh Allen', position: 'QB', is_starter: true, starter_slot: 'QB', projected_points: 21, actual_points: 18 }),
      makePlayer({ week: 2, sleeper_player_id: 'wr2', player_name: 'Sleeper Dart', position: 'WR', is_starter: true, starter_slot: 'WR', projected_points: 9, actual_points: 8 }),
      makePlayer({ week: 2, sleeper_player_id: 'wr1', player_name: 'Proj Favorite', position: 'WR', is_starter: false, starter_slot: 'BN', projected_points: 14, actual_points: 15 }),
    ];

    const report = computeChessiesSeasonReport({
      season: 2025,
      rosterPositions: ['QB', 'WR', 'BN'],
      lastScoredWeek: 2,
      matchups,
      players,
    });

    expect(report).not.toBeNull();
    const alice = report!.teams[0];

    // Week 1: actual 40 vs proj-optimal actual (20 + 10 = 30) => +10.00 alpha (won_by_alpha because 30 < 35!)
    expect(alice.weekly[0].projOptimalActualPoints).toBe(30);
    expect(alice.weekly[0].chessiesAlpha).toBe(10);
    expect(alice.weekly[0].cumulativeAlpha).toBe(10);
    expect(alice.weekly[0].outcomeImpact).toBe('won_by_alpha');
    expect(alice.weekly[0].swappedIn[0].name).toBe('Sleeper Dart');
    expect(alice.weekly[0].swappedOut[0].name).toBe('Proj Favorite');

    // Week 2: actual 26 vs proj-optimal actual (18 + 15 = 33) => -7.00 alpha (lost_by_alpha because 33 > 30!)
    expect(alice.weekly[1].projOptimalActualPoints).toBe(33);
    expect(alice.weekly[1].chessiesAlpha).toBe(-7);
    expect(alice.weekly[1].cumulativeAlpha).toBe(3);
    expect(alice.weekly[1].outcomeImpact).toBe('lost_by_alpha');

    // Season summary
    expect(alice.totalAlpha).toBe(3);
    expect(alice.overrideWeeks).toBe(2);
    expect(alice.positiveOverrideWeeks).toBe(1);
    expect(alice.overrideWinRatePct).toBe(50);
    expect(alice.winsGainedFromAlpha).toBe(1);
    expect(alice.lossesFromNegativeAlpha).toBe(1);

    const payload = buildChessiesAlphaPayload([report!]);
    expect(payload.seasons).toEqual([2025]);
    expect(payload.allTime?.teams[0].totalAlpha).toBe(3);
  });

  it('includes an Empty Slot entry under the position type when a starter slot is left blank ("0")', () => {
    const matchups: ChessiesMatchupInput[] = [
      {
        league_id: 2,
        season: 2026,
        week: 12,
        is_playoff: false,
        roster_id: 5,
        owner: 'diddledum',
        team_name: 'Feelings over Facts',
        opponent_roster_id: 1,
        opponent_owner: 'pjwelling',
        opponent_points: 130,
        points: 10,
        result: 'L',
        starters: ['0', 'wr1'],
      },
    ];

    const players: ChessiesPlayerInput[] = [
      makePlayer({
        league_id: 2,
        season: 2026,
        week: 12,
        roster_id: 5,
        owner: 'diddledum',
        sleeper_player_id: 'wr1',
        player_name: 'Starting WR',
        position: 'WR',
        is_starter: true,
        starter_slot: 'WR',
        projected_points: 11,
        actual_points: 10,
      }),
      makePlayer({
        league_id: 2,
        season: 2026,
        week: 12,
        roster_id: 5,
        owner: 'diddledum',
        sleeper_player_id: 'qb1',
        player_name: 'Tommy DeVito',
        position: 'QB',
        is_starter: false,
        starter_slot: 'BN',
        projected_points: 13.5,
        actual_points: 14.72,
      }),
    ];

    const report = computeChessiesSeasonReport({
      season: 2026,
      rosterPositions: ['QB', 'WR', 'BN'],
      lastScoredWeek: 12,
      matchups,
      players,
    });

    const wk = report!.teams[0].weekly[0];
    expect(wk.chessiesAlpha).toBe(-14.72);
    expect(wk.swappedIn).toHaveLength(1);
    expect(wk.swappedIn[0]).toMatchObject({
      name: 'Empty Slot',
      position: 'QB',
      slot: 'QB',
      actualPoints: 0,
      projectedPoints: 0,
      isEmptySlot: true,
    });
    expect(wk.swappedOut[0].name).toBe('Tommy DeVito');
  });

  it('summarizes each manager Lover (swappedIn) and Hater (swappedOut) override frequencies and excludes empty slots', () => {
    const matchups: ChessiesMatchupInput[] = [
      {
        league_id: 1,
        season: 2026,
        week: 1,
        is_playoff: false,
        roster_id: 1,
        owner: 'alice',
        team_name: 'Team Alice',
        opponent_roster_id: 2,
        opponent_owner: 'bob',
        opponent_points: 20,
        points: 18,
        result: 'L',
      },
      {
        league_id: 1,
        season: 2026,
        week: 2,
        is_playoff: false,
        roster_id: 1,
        owner: 'alice',
        team_name: 'Team Alice',
        opponent_roster_id: 2,
        opponent_owner: 'bob',
        opponent_points: 20,
        points: 22,
        result: 'W',
      },
      {
        league_id: 1,
        season: 2026,
        week: 3,
        is_playoff: false,
        roster_id: 1,
        owner: 'alice',
        team_name: 'Team Alice',
        opponent_roster_id: 2,
        opponent_owner: 'bob',
        opponent_points: 20,
        points: 0,
        result: 'L',
        starters: ['0'],
      },
    ];

    const players: ChessiesPlayerInput[] = [
      // Wk 1: started Pet WR (18 actual, 8 proj) over Benched Star (12 actual, 15 proj) => +6 alpha
      makePlayer({ season: 2026, week: 1, sleeper_player_id: 'pet', player_name: 'Pet WR', is_starter: true, starter_slot: 'WR', projected_points: 8, actual_points: 18 }),
      makePlayer({ season: 2026, week: 1, sleeper_player_id: 'star', player_name: 'Benched Star', is_starter: false, starter_slot: 'BN', projected_points: 15, actual_points: 12 }),
      // Wk 2: started Pet WR again (22 actual, 9 proj) over Benched Star (10 actual, 14 proj) => +12 alpha
      makePlayer({ season: 2026, week: 2, sleeper_player_id: 'pet', player_name: 'Pet WR', is_starter: true, starter_slot: 'WR', projected_points: 9, actual_points: 22 }),
      makePlayer({ season: 2026, week: 2, sleeper_player_id: 'star', player_name: 'Benched Star', is_starter: false, starter_slot: 'BN', projected_points: 14, actual_points: 10 }),
      // Wk 3: left empty slot while Other WR (11 actual, 10 proj) sat on bench => -11 alpha
      makePlayer({ season: 2026, week: 3, sleeper_player_id: 'other', player_name: 'Other WR', is_starter: false, starter_slot: 'BN', projected_points: 10, actual_points: 11 }),
    ];

    const report = computeChessiesSeasonReport({
      season: 2026,
      rosterPositions: ['WR', 'BN'],
      lastScoredWeek: 3,
      matchups,
      players,
    });

    const bias = summarizeManagerOverrideBias(report!.teams[0].weekly);
    // Lovers: Pet WR (2x), Empty Slot excluded!
    expect(bias.lovers).toHaveLength(1);
    expect(bias.lovers[0]).toMatchObject({
      name: 'Pet WR',
      count: 2,
      avgActualPoints: 20,
      avgProjectedPoints: 8.5,
      netWeekAlpha: 18,
    });

    // Haters: Benched Star (2x) first, then Other WR (1x)
    expect(bias.haters.map((h) => `${h.name}:${h.count}`)).toEqual([
      'Benched Star:2',
      'Other WR:1',
    ]);
    expect(bias.haters[0].avgActualPoints).toBe(11);
    expect(bias.haters[0].avgProjectedPoints).toBe(14.5);
  });

  it('rounds projected points to 2 decimal places (matching Sleeper UI) and defaults exact ties to starter', () => {
    const roster: ChessiesPlayerInput[] = [
      makePlayer({
        sleeper_player_id: 'starter_te',
        player_name: 'Theo Johnson',
        position: 'TE',
        is_starter: true,
        starter_slot: 'TE',
        projected_points: 4.524,
        actual_points: 1.5,
      }),
      makePlayer({
        sleeper_player_id: 'bench_te',
        player_name: 'Noah Gray',
        position: 'TE',
        is_starter: false,
        starter_slot: 'BN',
        projected_points: 4.521,
        actual_points: 3.2,
      }),
    ];

    const picked = selectOptimalLineup(roster, ['TE', 'BN'], 'projected');
    expect(picked).toHaveLength(1);
    // Both round to 4.52 in Sleeper's 2-decimal UI -> treated as tied -> starter wins
    expect(picked[0].player.sleeper_player_id).toBe('starter_te');
  });

  it('excludes playoff BYE and non-matchup weeks from CHESSIE alpha totals and calls', () => {
    const matchups: ChessiesMatchupInput[] = [
      // Week 14 regular season: alice plays bob (included)
      {
        league_id: 1,
        season: 2025,
        week: 14,
        is_playoff: false,
        roster_id: 1,
        owner: 'alice',
        team_name: 'Team Alice',
        opponent_roster_id: 2,
        opponent_owner: 'bob',
        opponent_points: 18,
        points: 20,
        result: 'W',
      },
      // Week 15 playoffs: alice has a first-round BYE (must be EXCLUDED even with points & a bench override!)
      {
        league_id: 1,
        season: 2025,
        week: 15,
        is_playoff: true,
        roster_id: 1,
        owner: 'alice',
        team_name: 'Team Alice',
        opponent_roster_id: null,
        opponent_owner: null,
        opponent_points: null,
        points: 5,
        result: 'BYE',
      },
      // Week 15 playoffs: bob actually plays a quarterfinal (included)
      {
        league_id: 1,
        season: 2025,
        week: 15,
        is_playoff: true,
        roster_id: 2,
        owner: 'bob',
        team_name: 'Team Bob',
        opponent_roster_id: 3,
        opponent_owner: 'charlie',
        opponent_points: 15,
        points: 22,
        result: 'W',
      },
    ];

    const players: ChessiesPlayerInput[] = [
      // Week 14 alice chalk
      makePlayer({ week: 14, roster_id: 1, owner: 'alice', sleeper_player_id: 'wr1', position: 'WR', is_starter: true, starter_slot: 'WR', projected_points: 15, actual_points: 20 }),
      // Week 15 alice BYE with huge -25 swing if mistakenly counted
      makePlayer({ week: 15, roster_id: 1, owner: 'alice', sleeper_player_id: 'wr_dud', position: 'WR', is_starter: true, starter_slot: 'WR', projected_points: 5, actual_points: 5 }),
      makePlayer({ week: 15, roster_id: 1, owner: 'alice', sleeper_player_id: 'wr_boom', position: 'WR', is_starter: false, starter_slot: 'BN', projected_points: 16, actual_points: 30 }),
      // Week 15 bob real playoff game (+10 alpha)
      makePlayer({ week: 15, roster_id: 2, owner: 'bob', sleeper_player_id: 'wr_b1', position: 'WR', is_starter: true, starter_slot: 'WR', projected_points: 8, actual_points: 22 }),
      makePlayer({ week: 15, roster_id: 2, owner: 'bob', sleeper_player_id: 'wr_b2', position: 'WR', is_starter: false, starter_slot: 'BN', projected_points: 14, actual_points: 12 }),
    ];

    const report = computeChessiesSeasonReport({
      season: 2025,
      rosterPositions: ['WR', 'BN'],
      lastScoredWeek: 15,
      matchups,
      players,
    });

    expect(report).not.toBeNull();
    const alice = report!.teams.find((t) => t.owner === 'alice')!;
    const bob = report!.teams.find((t) => t.owner === 'bob')!;

    // Alice's Week 15 BYE must NOT appear in her weeks, playoffAlpha, or worstCalls
    expect(alice.weeksPlayed).toBe(1);
    expect(alice.weekly.map((w) => w.week)).toEqual([14]);
    expect(alice.playoffAlpha).toBe(0);
    expect(alice.totalAlpha).toBe(0);
    expect(report!.worstCalls).toHaveLength(0);

    // Bob's real Week 15 playoff matchup IS counted
    expect(bob.weeksPlayed).toBe(1);
    expect(bob.playoffAlpha).toBe(10);
  });
});
