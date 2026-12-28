import { describe, expect, it } from 'vitest';
import {
  convertEspnStatsToSleeper,
  indexEspnWeeklyProjections,
} from '@/lib/espn-fallback';
import {
  applyEspnFallbackToMatchupRows,
  applyProjectionLockPolicy,
  buildWeekMatchups,
  computeLeagueFantasyPoints,
  deriveFinalRanksFromBrackets,
  RateLimitedSleeperClient,
  type ExistingPlayerProjection,
  type RawSleeperMatchup,
} from '@/lib/sleeper-history';

describe('RateLimitedSleeperClient', () => {
  it('serializes concurrent calls and enforces minimum request spacing', async () => {
    const sleepCalls: number[] = [];
    const fetchOrder: string[] = [];

    const client = new RateLimitedSleeperClient({
      minIntervalMs: 350,
      sleepImpl: async (ms) => {
        sleepCalls.push(ms);
      },
      fetchImpl: async (input) => {
        fetchOrder.push(String(input));
        return new Response(JSON.stringify({ ok: true }), { status: 200 });
      },
    });

    await Promise.all([
      client.getJson('/league/1'),
      client.getJson('/league/2'),
      client.getJson('/league/3'),
    ]);

    expect(client.requestCount).toBe(3);
    expect(fetchOrder).toEqual([
      'https://api.sleeper.app/v1/league/1',
      'https://api.sleeper.app/v1/league/2',
      'https://api.sleeper.app/v1/league/3',
    ]);
    // Requests 2 and 3 must wait since mock fetch is instantaneous
    expect(sleepCalls.length).toBeGreaterThanOrEqual(2);
    expect(sleepCalls.every((ms) => ms > 0 && ms <= 350)).toBe(true);
  });

  it('backs off on HTTP 429 honoring Retry-After and retries cleanly', async () => {
    const sleepCalls: number[] = [];
    let attempt = 0;

    const client = new RateLimitedSleeperClient({
      minIntervalMs: 0,
      retryBaseMs: 500,
      sleepImpl: async (ms) => {
        sleepCalls.push(ms);
      },
      fetchImpl: async () => {
        attempt += 1;
        if (attempt === 1) {
          return new Response('Too Many Requests', {
            status: 429,
            headers: { 'Retry-After': '2' },
          });
        }
        return new Response(JSON.stringify({ recovered: true }), { status: 200 });
      },
    });

    const data = await client.getJson<{ recovered: boolean }>('/league/1');
    expect(data.recovered).toBe(true);
    expect(client.requestCount).toBe(2);
    expect(client.retryCount).toBe(1);
    expect(sleepCalls).toContain(2000);
  });
});

describe('computeLeagueFantasyPoints', () => {
  it('applies exact league scoring settings to projected/actual stats', () => {
    const scoring = {
      pass_yd: 0.04,
      pass_td: 4,
      pass_int: -2,
      rush_yd: 0.1,
      rush_td: 6,
      rec: 0.5,
      rec_yd: 0.1,
      rec_td: 6,
      fum_lost: -2,
    };

    // QB: 250 pass yds (10) + 2 pass TDs (8) + 1 INT (-2) + 35 rush yds (3.5) = 19.50
    const qbPts = computeLeagueFantasyPoints(
      { pass_yd: 250, pass_td: 2, pass_int: 1, rush_yd: 35, pts_half_ppr: 20.5 },
      scoring
    );
    expect(qbPts).toBe(19.5);

    // WR: 6 rec (3) + 84 rec yds (8.4) + 1 rec TD (6) = 17.4
    const wrPts = computeLeagueFantasyPoints({ rec: 6, rec_yd: 84, rec_td: 1 }, scoring);
    expect(wrPts).toBe(17.4);

    // Missing stats -> null
    expect(computeLeagueFantasyPoints(undefined, scoring)).toBeNull();
  });
});

describe('buildWeekMatchups', () => {
  it('pairs opponents, computes W/L/BYE, and totals starter vs bench projections', () => {
    const scoring = { pass_yd: 0.04, pass_td: 4, rec: 0.5, rec_yd: 0.1 };
    const managers = new Map([
      [1, { owner: 'alice', team_name: 'Team Alice' }],
      [2, { owner: 'bob', team_name: 'Team Bob' }],
      [3, { owner: 'carol', team_name: 'Team Carol' }],
    ]);
    const catalog = new Map([
      ['p1', { name: 'Star QB', position: 'QB', nfl_team: 'BUF' }],
      ['p2', { name: 'Bench WR', position: 'WR', nfl_team: 'MIA' }],
      ['p3', { name: 'Opp QB', position: 'QB', nfl_team: 'KC' }],
      ['p4', { name: 'Bye QB', position: 'QB', nfl_team: 'BAL' }],
    ]);

    const rawMatchups: RawSleeperMatchup[] = [
      {
        roster_id: 1,
        matchup_id: 1,
        points: 24,
        starters: ['p1'],
        starters_points: [24],
        players: ['p1', 'p2'],
        players_points: { p1: 24, p2: 11 },
      },
      {
        roster_id: 2,
        matchup_id: 1,
        points: 18,
        starters: ['p3'],
        starters_points: [18],
        players: ['p3'],
        players_points: { p3: 18 },
      },
      {
        roster_id: 3,
        matchup_id: null,
        points: 20,
        starters: ['p4'],
        starters_points: [20],
        players: ['p4'],
        players_points: { p4: 20 },
      },
    ];

    const weekProjections = {
      p1: { pass_yd: 250, pass_td: 2 }, // 18.0
      p2: { rec: 4, rec_yd: 60 }, // 8.0
      p3: { pass_yd: 300, pass_td: 2 }, // 20.0
      p4: { pass_yd: 200, pass_td: 2 }, // 16.0
    };

    const { matchups, matchupPlayers } = buildWeekMatchups({
      leagueId: 1,
      season: 2025,
      week: 15,
      isPlayoff: true,
      isWeekScored: true,
      rosterPositions: ['QB', 'BN'],
      scoringSettings: scoring,
      managersByRosterId: managers,
      playerCatalog: catalog,
      rawMatchups,
      weekStats: {},
      weekProjections,
    });

    const alice = matchups.find((m) => m.roster_id === 1)!;
    const bob = matchups.find((m) => m.roster_id === 2)!;
    const carol = matchups.find((m) => m.roster_id === 3)!;

    expect(alice.result).toBe('W');
    expect(alice.margin).toBe(6);
    expect(alice.projected_points).toBe(18);
    expect(alice.bench_points).toBe(11);
    expect(alice.bench_projected_points).toBe(8);
    expect(alice.points_over_projected).toBe(6);
    expect(alice.opponent_owner).toBe('bob');
    expect(alice.opponent_projected_points).toBe(20);

    expect(bob.result).toBe('L');
    expect(bob.margin).toBe(-6);
    expect(carol.result).toBe('BYE');

    const p1Row = matchupPlayers.find((p) => p.sleeper_player_id === 'p1')!;
    expect(p1Row.is_starter).toBe(true);
    expect(p1Row.starter_slot).toBe('QB');
    expect(p1Row.projected_points).toBe(18);
    expect(p1Row.points_diff).toBe(6);

    const p2Row = matchupPlayers.find((p) => p.sleeper_player_id === 'p2')!;
    expect(p2Row.is_starter).toBe(false);
    expect(p2Row.starter_slot).toBe('BN');
    expect(p2Row.projected_points).toBe(8);
  });
});

describe('deriveFinalRanksFromBrackets', () => {
  it('inverts Toilet Bowl (playoff_type = 0) placements so p=1 m.w is 12th (Poop King) and p=5 m.l is 7th', () => {
    const ranks = deriveFinalRanksFromBrackets(
      [
        { r: 3, m: 5, t1: 9, t2: 1, w: 9, l: 1, p: 1 },
        { r: 3, m: 6, t1: 11, t2: 6, w: 11, l: 6, p: 3 },
        { r: 2, m: 4, t1: 7, t2: 4, w: 7, l: 4, p: 5 },
      ],
      [
        // Toilet Bowl Final (p=1): roster 8 lost the matchup -> m.w = 8 -> 12th place (Poop King)
        { r: 3, m: 6, t1: 8, t2: 12, w: 8, l: 12, p: 1 },
        // 9th/10th place (p=3): roster 5 lost -> 10th, roster 10 won -> 9th
        { r: 3, m: 7, t1: 10, t2: 5, w: 5, l: 10, p: 3 },
        // 7th/8th place (p=5): roster 3 lost -> 8th, roster 2 won -> 7th
        { r: 2, m: 5, t1: 3, t2: 2, w: 3, l: 2, p: 5 },
      ],
      12,
      0
    );

    expect(ranks.get(9)).toBe(1);
    expect(ranks.get(1)).toBe(2);
    expect(ranks.get(11)).toBe(3);
    expect(ranks.get(6)).toBe(4);
    expect(ranks.get(7)).toBe(5);
    expect(ranks.get(4)).toBe(6);
    expect(ranks.get(2)).toBe(7);
    expect(ranks.get(3)).toBe(8);
    expect(ranks.get(10)).toBe(9);
    expect(ranks.get(5)).toBe(10);
    expect(ranks.get(12)).toBe(11);
    expect(ranks.get(8)).toBe(12);
  });

  it('assigns forward placements for standard Consolation brackets (playoff_type = 1)', () => {
    const ranks = deriveFinalRanksFromBrackets(
      [
        { r: 3, m: 5, t1: 4, t2: 7, w: 4, l: 7, p: 1 },
        { r: 3, m: 6, t1: 2, t2: 9, w: 9, l: 2, p: 3 },
      ],
      [{ r: 3, m: 5, t1: 1, t2: 3, w: 1, l: 3, p: 1 }],
      12,
      1
    );

    expect(ranks.get(4)).toBe(1);
    expect(ranks.get(7)).toBe(2);
    expect(ranks.get(9)).toBe(3);
    expect(ranks.get(2)).toBe(4);
    expect(ranks.get(1)).toBe(5);
    expect(ranks.get(3)).toBe(6);
  });
});

describe('applyProjectionLockPolicy', () => {
  it('preserves pre-game projections for players who already played while updating unplayed players', () => {
    const built = buildWeekMatchups({
      leagueId: 2,
      season: 2026,
      week: 16,
      isPlayoff: true,
      isWeekScored: false,
      rosterPositions: ['QB', 'WR', 'BN'],
      scoringSettings: { pass_yd: 0.04, pass_td: 4, rec: 0.5, rec_yd: 0.1 },
      managersByRosterId: new Map([[1, { owner: 'alice', team_name: 'Team Alice' }]]),
      playerCatalog: new Map([
        ['tnf_qb', { name: 'TNF QB', position: 'QB', nfl_team: 'BUF' }],
        ['sun_wr', { name: 'Sunday WR', position: 'WR', nfl_team: 'KC' }],
      ]),
      rawMatchups: [
        {
          roster_id: 1,
          matchup_id: 1,
          points: 22,
          starters: ['tnf_qb', 'sun_wr'],
          starters_points: [22, 0],
          players: ['tnf_qb', 'sun_wr'],
          players_points: { tnf_qb: 22, sun_wr: 0 },
        },
      ],
      weekStats: { tnf_qb: { gp: 1, pass_yd: 300, pass_td: 2 } },
      // Sleeper changed TNF QB's projection post-game to 0, while Sunday WR got updated to 14.5
      weekProjections: {
        tnf_qb: { pass_yd: 0, pass_td: 0 },
        sun_wr: { rec: 5, rec_yd: 120 }, // 2.5 + 12.0 = 14.5
      },
    });

    const existing = new Map<string, ExistingPlayerProjection>([
      [
        '1:tnf_qb',
        {
          roster_id: 1,
          sleeper_player_id: 'tnf_qb',
          projected_points: 19.5,
          projected_stats: { pass_yd: 287.5, pass_td: 2 },
          projection_captured_at: '2026-12-24T23:00:00Z',
        },
      ],
    ]);

    const projRun = applyProjectionLockPolicy({
      mode: 'projections',
      nowIso: '2026-12-27T16:45:00Z',
      builtMatchups: built.matchups,
      builtPlayers: built.matchupPlayers,
      existingByKey: existing,
      weekStats: { tnf_qb: { gp: 1 } },
    });

    const tnfRow = projRun.matchupPlayers.find((p) => p.sleeper_player_id === 'tnf_qb')!;
    const sunRow = projRun.matchupPlayers.find((p) => p.sleeper_player_id === 'sun_wr')!;

    // TNF QB kept pre-game 19.5 locked!
    expect(tnfRow.projected_points).toBe(19.5);
    expect(tnfRow.projection_captured_at).toBe('2026-12-24T23:00:00Z');
    // Sunday WR updated to fresh pre-game 14.5!
    expect(sunRow.projected_points).toBe(14.5);
    expect(sunRow.projection_captured_at).toBe('2026-12-27T16:45:00Z');
    // Team starter projection sums locked + fresh: 19.5 + 14.5 = 34.0
    expect(projRun.matchups[0].projected_points).toBe(34);
    expect(projRun.lockedPreserved).toBe(1);
    expect(projRun.updatedProjections).toBe(1);

    // Post-matchup scores mode ALSO preserves both locked pre-game projections!
    const existingAfterProj = new Map<string, ExistingPlayerProjection>(
      projRun.matchupPlayers.map((p) => [
        `${p.roster_id}:${p.sleeper_player_id}`,
        {
          roster_id: p.roster_id,
          sleeper_player_id: p.sleeper_player_id,
          projected_points: p.projected_points,
          projected_stats: p.projected_stats,
          projection_captured_at: p.projection_captured_at ?? null,
        },
      ])
    );

    const scoresRun = applyProjectionLockPolicy({
      mode: 'scores',
      nowIso: '2026-12-29T10:00:00Z',
      builtMatchups: built.matchups,
      builtPlayers: built.matchupPlayers.map((p) => ({ ...p, projected_points: 0 })),
      existingByKey: existingAfterProj,
      weekStats: { tnf_qb: { gp: 1 }, sun_wr: { gp: 1 } },
    });

    expect(scoresRun.lockedPreserved).toBe(2);
    expect(scoresRun.matchups[0].projected_points).toBe(34);
  });

  it('automatically patches wiped 0.00 Sleeper projections from ESPN and preserves them on subsequent runs', () => {
    const scoring = { rec: 0.5, rec_yd: 0.1, rec_td: 6, rush_yd: 0.1, rush_td: 6 };
    const built = buildWeekMatchups({
      leagueId: 2,
      season: 2026,
      week: 6,
      isPlayoff: false,
      isWeekScored: true,
      rosterPositions: ['WR', 'BN'],
      scoringSettings: scoring,
      managersByRosterId: new Map([[1, { owner: 'dvdtequa', team_name: 'Eager Entelodonts' }]]),
      playerCatalog: new Map([
        ['2133', { name: 'Davante Adams', position: 'WR', nfl_team: 'LAR' }],
        ['10229', { name: 'Tre Tucker', position: 'WR', nfl_team: 'LV' }],
      ]),
      rawMatchups: [
        {
          roster_id: 1,
          matchup_id: 1,
          points: 5.4,
          starters: ['2133'],
          starters_points: [5.4],
          players: ['2133', '10229'],
          players_points: { '2133': 5.4, '10229': 24.2 },
        },
      ],
      weekStats: { '2133': { gp: 1, rec: 3, rec_yd: 39 } },
      // Sleeper wiped Davante Adams's projection to 0 while Tre Tucker kept 7.6
      weekProjections: {
        '2133': { rec: 0, rec_yd: 0 },
        '10229': { rec: 4, rec_yd: 56 }, // 2.0 + 5.6 = 7.6
      },
    });

    const converted = convertEspnStatsToSleeper({ '53': 5.2, '42': 71.0, '43': 0.7 });
    expect(converted).toEqual({ rec: 5.2, rec_yd: 71, rec_td: 0.7 });

    const espnIndex = indexEspnWeeklyProjections(
      [
        {
          id: 16800,
          player: {
            fullName: 'Davante Adams',
            stats: [
              {
                seasonId: 2026,
                scoringPeriodId: 6,
                statSourceId: 1,
                stats: { '53': 5.2, '42': 71.0, '43': 0.7 }, // 2.6 + 7.1 + 4.2 = 13.9
              },
            ],
          },
        },
      ],
      2026,
      6
    );

    const patched = applyEspnFallbackToMatchupRows({
      season: 2026,
      week: 6,
      matchups: built.matchups,
      matchupPlayers: built.matchupPlayers,
      scoringSettings: scoring,
      espnIndex,
      espnIdBySleeperId: new Map([['2133', 16800]]),
    });

    expect(patched.patchedCount).toBe(1);
    const adams = patched.matchupPlayers.find((p) => p.sleeper_player_id === '2133')!;
    expect(adams.projected_points).toBe(13.9);
    expect(adams.projection_source).toBe('espn_fallback');
    expect(patched.matchups[0].projected_points).toBe(13.9);

    // Subsequent Thursday stat-correction score run preserves the ESPN fallback!
    const rerun = applyProjectionLockPolicy({
      mode: 'scores',
      nowIso: '2026-10-15T10:00:00Z',
      builtMatchups: built.matchups,
      builtPlayers: built.matchupPlayers,
      existingByKey: new Map([
        [
          '1:2133',
          {
            roster_id: 1,
            sleeper_player_id: '2133',
            projected_points: adams.projected_points,
            projected_stats: adams.projected_stats,
            projection_captured_at: null,
            projection_source: 'espn_fallback',
          },
        ],
      ]),
      weekStats: { '2133': { gp: 1 } },
    });

    const adamsAfterRerun = rerun.matchupPlayers.find((p) => p.sleeper_player_id === '2133')!;
    expect(adamsAfterRerun.projected_points).toBe(13.9);
    expect(adamsAfterRerun.projection_source).toBe('espn_fallback');
    expect(rerun.matchups[0].projected_points).toBe(13.9);
  });
});
