import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  buildDailyTeamSeries,
  classifyAttributionArchetype,
  computeAttributionBenchmarks,
  computeAttributionStep,
  computeLinearRegression,
  computeScaledPieRadius,
  getTopRosterMoveDays,
  parseFantasyCalcPayload,
  summarizeAttribution,
  summarizeFullTrades,
  summarizePositionGroupProduction,
  summarizeTradeAlpha,
  transformTeamSeries,
  type SnapshotTeamAssets,
} from '@/lib/analytics';
import type {
  DailyAttributionRow,
  FantasyCalcApiResponse,
  PlayerTenureRow,
  SleeperPlayerProductionRow,
  SleeperTradeRecord,
  TeamSnapshot,
} from '@/lib/types';

function makeTeamSnapshot(overrides: Partial<TeamSnapshot>): TeamSnapshot {
  return {
    snapshot_id: 1,
    league_id: 1,
    snapshot_date: '2026-09-01',
    owner_id: 'o1',
    owner: 'alice',
    roster_id: 1,
    team_name: 'Team Alice',
    dynasty_overall_value: 70000,
    dynasty_overall_rank: 1,
    dynasty_qb_value: 15000,
    dynasty_qb_rank: 1,
    dynasty_rb_value: 15000,
    dynasty_rb_rank: 1,
    dynasty_wr_value: 20000,
    dynasty_wr_rank: 1,
    dynasty_te_value: 10000,
    dynasty_te_rank: 1,
    dynasty_pick_value: 10000,
    dynasty_pick_rank: 1,
    dynasty_trend_30_day: 500,
    adjusted_average_age: 25.4,
    redraft_overall_value: 40000,
    redraft_overall_rank: 1,
    redraft_qb_value: 10000,
    redraft_qb_rank: 1,
    redraft_rb_value: 10000,
    redraft_rb_rank: 1,
    redraft_wr_value: 15000,
    redraft_wr_rank: 1,
    redraft_te_value: 5000,
    redraft_te_rank: 1,
    redraft_trend_30_day: 200,
    wins: 8,
    losses: 4,
    ties: 0,
    points_scored: 1450,
    ppg_rank: 2,
    max_points_for_rank: 1,
    ...overrides,
  };
}

describe('buildDailyTeamSeries & transformTeamSeries', () => {
  const rows: TeamSnapshot[] = [
    // Two snapshots on 2026-09-01; snapshot_id 2 should win
    makeTeamSnapshot({ snapshot_id: 1, snapshot_date: '2026-09-01', owner: 'alice', dynasty_overall_value: 60000 }),
    makeTeamSnapshot({ snapshot_id: 1, snapshot_date: '2026-09-01', owner: 'bob', dynasty_overall_value: 40000 }),
    makeTeamSnapshot({ snapshot_id: 2, snapshot_date: '2026-09-01', owner: 'alice', dynasty_overall_value: 75000 }),
    makeTeamSnapshot({ snapshot_id: 2, snapshot_date: '2026-09-01', owner: 'bob', dynasty_overall_value: 25000 }),
    makeTeamSnapshot({ snapshot_id: 3, snapshot_date: '2026-09-02', owner: 'alice', dynasty_overall_value: 80000 }),
    makeTeamSnapshot({ snapshot_id: 3, snapshot_date: '2026-09-02', owner: 'bob', dynasty_overall_value: 40000 }),
  ];

  it('deduplicates to the latest snapshot per UTC day', () => {
    const series = buildDailyTeamSeries(rows, 'dynasty');
    expect(series).toHaveLength(2);
    expect(series[0].values).toEqual({ alice: 75000, bob: 25000 });
    expect(series[1].values).toEqual({ alice: 80000, bob: 40000 });
  });

  it('computes mean-normalized and relative_index values matching notebook formulas', () => {
    const series = buildDailyTeamSeries(rows, 'dynasty');
    const meanNorm = transformTeamSeries(series, 'mean');
    // Day 1 mean = 50000 => alice = 150, bob = 50
    expect(meanNorm[0]).toEqual({ date: '2026-09-01', alice: 150, bob: 50 });
    // Day 2 mean = 60000 => alice = 133.33, bob = 66.67
    expect(meanNorm[1]).toEqual({ date: '2026-09-02', alice: 133.33, bob: 66.67 });

    const relIdx = transformTeamSeries(series, 'relative_index');
    expect(relIdx[0]).toEqual({ date: '2026-09-01', alice: 100, bob: 100 });
    expect(relIdx[1].bob).toBeCloseTo(133.34, 1);
  });

  it('computes delta from start of window', () => {
    const series = buildDailyTeamSeries(rows, 'dynasty');
    const delta = transformTeamSeries(series, 'delta');
    expect(delta[0]).toEqual({ date: '2026-09-01', alice: 0, bob: 0 });
    expect(delta[1]).toEqual({ date: '2026-09-02', alice: 5000, bob: 15000 });
  });
});

describe('computeAttributionStep & summarizeAttribution', () => {
  it('reconciles retained asset repricing + net roster moves to reported value change', () => {
    const prev = new Map<string, SnapshotTeamAssets>([
      [
        'alice',
        {
          owner: 'alice',
          reportedValue: 15000,
          assets: new Map([
            ['101#0', 10000],
            ['102#0', 5000],
          ]),
        },
      ],
    ]);

    const curr = new Map<string, SnapshotTeamAssets>([
      [
        'alice',
        {
          owner: 'alice',
          reportedValue: 18500,
          assets: new Map([
            ['101#0', 11500], // +1500 repricing
            ['103#0', 7000], // +7000 added, -5000 departed => +2000 net move
          ]),
        },
      ],
    ]);

    const step = computeAttributionStep(prev, curr);
    expect(step).toHaveLength(1);
    expect(step[0]).toEqual({
      owner: 'alice',
      retained_asset_repricing: 1500,
      additions_value: 7000,
      departures_value: -5000,
      net_roster_change: 2000,
      reported_value_change: 3500,
    });
    expect(step[0].retained_asset_repricing + step[0].net_roster_change).toBe(
      step[0].reported_value_change
    );
  });

  it('accumulates daily attribution into cumulative team series', () => {
    const rows: DailyAttributionRow[] = [
      {
        league_id: 1,
        snapshot_id: 2,
        snapshot_date: '2026-09-02',
        owner: 'alice',
        retained_asset_repricing: 1000,
        additions_value: 2000,
        departures_value: -1500,
        net_roster_change: 500,
        reported_value_change: 1500,
      },
      {
        league_id: 1,
        snapshot_id: 3,
        snapshot_date: '2026-09-03',
        owner: 'alice',
        retained_asset_repricing: -400,
        additions_value: 0,
        departures_value: 0,
        net_roster_change: 0,
        reported_value_change: -400,
      },
    ];

    const { summaries, cumulativeByOwner } = summarizeAttribution(rows);
    expect(summaries[0]).toEqual({
      owner: 'alice',
      repricing: 600,
      additions: 2000,
      departures: -1500,
      netRosterChange: 500,
      totalValueChange: 1100,
    });
    expect(cumulativeByOwner.alice[1]).toEqual({
      date: '2026-09-03',
      repricing: 600,
      netRosterChange: 500,
      totalValueChange: 1100,
    });

    const benchmarks = computeAttributionBenchmarks([
      { owner: 'a', repricing: -3000, additions: 0, departures: 0, netRosterChange: 8000, totalValueChange: 5000 },
      { owner: 'b', repricing: -13000, additions: 0, departures: 0, netRosterChange: 6000, totalValueChange: -7000 },
    ]);
    expect(benchmarks).toEqual({
      avgRepricing: -8000,
      avgNetRosterChange: 7000,
      avgTotalValueChange: -1000,
    });

    expect(classifyAttributionArchetype(-3000, 8000, benchmarks).id).toBe('outperformer');
    expect(classifyAttributionArchetype(-3000, 5000, benchmarks).id).toBe('resilient_core');
    expect(classifyAttributionArchetype(-12000, 12000, benchmarks).id).toBe('deal_maker');
    expect(classifyAttributionArchetype(-12000, 5000, benchmarks).id).toBe('headwind');

    const topMoves = getTopRosterMoveDays(rows, 'alice', 5);
    expect(topMoves).toHaveLength(1);
    expect(topMoves[0].snapshot_date).toBe('2026-09-02');
  });
});

describe('summarizeTradeAlpha', () => {
  it('ranks managers by total trade alpha and separates best sells from sold-too-early', () => {
    const tenures: PlayerTenureRow[] = [
      {
        player_id: 1,
        tenure_index: 1,
        owner: 'alice',
        team_name: 'Team Alice',
        tenure_start: '2026-09-01T00:00:00Z',
        tenure_end: '2026-10-01T00:00:00Z',
        start_snapshot_id: 1,
        end_snapshot_id: 10,
        start_value: 4000,
        end_value: 6000,
        start_rank: 30,
        end_rank: 20,
        value_change: 2000,
        pct_change: 50,
        days: 30,
        snapshots_count: 10,
        is_direct_trade: true,
        next_owner: 'bob',
        next_end_value: 3500,
        trade_alpha: 2500,
      },
      {
        player_id: 2,
        tenure_index: 1,
        owner: 'bob',
        team_name: 'Team Bob',
        tenure_start: '2026-09-01T00:00:00Z',
        tenure_end: '2026-10-01T00:00:00Z',
        start_snapshot_id: 1,
        end_snapshot_id: 10,
        start_value: 3000,
        end_value: 3200,
        start_rank: 50,
        end_rank: 45,
        value_change: 200,
        pct_change: 6.7,
        days: 30,
        snapshots_count: 10,
        is_direct_trade: true,
        next_owner: 'alice',
        next_end_value: 6200,
        trade_alpha: -3000,
      },
    ];

    const {
      leaderboard,
      buyLeaderboard,
      combinedLeaderboard,
      bestSells,
      soldTooEarly,
      bestBuys,
      boughtHigh,
    } = summarizeTradeAlpha(tenures);
    expect(leaderboard[0].owner).toBe('alice');
    expect(leaderboard[0].totalAlpha).toBe(2500);
    expect(bestSells[0].player_id).toBe(1);
    expect(soldTooEarly[0].player_id).toBe(2);

    // Buy side: alice acquired player 2 (+3000 buy alpha), bob acquired player 1 (-2500 buy alpha)
    expect(buyLeaderboard[0]).toMatchObject({ owner: 'alice', trades: 1, totalAlpha: 3000 });
    expect(buyLeaderboard[1]).toMatchObject({ owner: 'bob', trades: 1, totalAlpha: -2500 });
    expect(bestBuys[0].player_id).toBe(2);
    expect(boughtHigh[0].player_id).toBe(1);

    // Combined net trade alpha is strictly zero-sum across the league
    const netSum = combinedLeaderboard.reduce((s, r) => s + r.netAlpha, 0);
    expect(netSum).toBe(0);
    expect(combinedLeaderboard[0]).toMatchObject({
      owner: 'alice',
      sellAlpha: 2500,
      buyAlpha: 3000,
      netAlpha: 5500,
    });
  });

  it('summarizes full pick-inclusive Sleeper trades with zero-sum net alpha', () => {
    const trades: SleeperTradeRecord[] = [
      {
        transaction_id: 'tx1',
        league_id: 1,
        season: 2026,
        week: 6,
        traded_at: '2026-10-18T12:00:00Z',
        trade_date: '2026-10-18',
        roster_ids: [1, 2],
        has_picks: true,
        sides: [
          {
            roster_id: 1,
            owner: 'alice',
            team_name: 'Team Alice',
            acquired: [
              { kind: 'player', name: 'CMC', position: 'RB', valueAtTrade: 4700, valueNow: 4200, delta: -500 },
            ],
            sent: [
              { kind: 'pick', name: '2027 1st', position: 'PICK', valueAtTrade: 2700, valueNow: 3000, delta: 300 },
              { kind: 'pick', name: '2026 2.10', position: 'WR', valueAtTrade: 1600, valueNow: 700, delta: -900 },
            ],
            acquiredAtTrade: 4700,
            acquiredNow: 4200,
            sentAtTrade: 4300,
            sentNow: 3700,
            netAtTrade: 400,
            netNow: 500,
            buyAlpha: -500,
            sellAlpha: 600,
            netAlpha: 100,
          },
          {
            roster_id: 2,
            owner: 'bob',
            team_name: 'Team Bob',
            acquired: [
              { kind: 'pick', name: '2027 1st', position: 'PICK', valueAtTrade: 2700, valueNow: 3000, delta: 300 },
              { kind: 'pick', name: '2026 2.10', position: 'WR', valueAtTrade: 1600, valueNow: 700, delta: -900 },
            ],
            sent: [
              { kind: 'player', name: 'CMC', position: 'RB', valueAtTrade: 4700, valueNow: 4200, delta: -500 },
            ],
            acquiredAtTrade: 4300,
            acquiredNow: 3700,
            sentAtTrade: 4700,
            sentNow: 4200,
            netAtTrade: -400,
            netNow: -500,
            buyAlpha: -600,
            sellAlpha: 500,
            netAlpha: -100,
          },
        ],
      },
    ];

    const summary = summarizeFullTrades(trades);
    expect(summary.totalTrades).toBe(1);
    expect(summary.tradesWithPicks).toBe(1);
    expect(summary.leaderboard[0]).toMatchObject({
      owner: 'alice',
      netAtTrade: 400,
      netNow: 500,
      netAlpha: 100,
    });
    expect(summary.leaderboard.reduce((s, r) => s + r.netAlpha, 0)).toBe(0);
    expect(summary.leaderboard.reduce((s, r) => s + r.netNow, 0)).toBe(0);
  });
});

describe('summarizePositionGroupProduction', () => {
  it('aggregates starter points and percentage shares by position group and league average', () => {
    const rows: SleeperPlayerProductionRow[] = [
      {
        league_id: 1,
        season: 2026,
        last_scored_week: 15,
        roster_id: 1,
        owner: 'alice',
        team_name: 'Team Alice',
        sleeper_player_id: '4984',
        player_name: 'Josh Allen',
        position: 'QB',
        nfl_team: 'BUF',
        starts: 14,
        starter_points: 350,
        bench_points: 0,
        total_roster_points: 350,
        max_week_points: 42,
      },
      {
        league_id: 1,
        season: 2026,
        last_scored_week: 15,
        roster_id: 1,
        owner: 'alice',
        team_name: 'Team Alice',
        sleeper_player_id: '4034',
        player_name: 'Christian McCaffrey',
        position: 'RB',
        nfl_team: 'SF',
        starts: 14,
        starter_points: 250,
        bench_points: 0,
        total_roster_points: 250,
        max_week_points: 31,
      },
      {
        league_id: 1,
        season: 2026,
        last_scored_week: 15,
        roster_id: 2,
        owner: 'bob',
        team_name: 'Team Bob',
        sleeper_player_id: '6797',
        player_name: 'Justin Herbert',
        position: 'QB',
        nfl_team: 'LAC',
        starts: 14,
        starter_points: 250,
        bench_points: 10,
        total_roster_points: 260,
        max_week_points: 29,
      },
      {
        league_id: 1,
        season: 2026,
        last_scored_week: 15,
        roster_id: 2,
        owner: 'bob',
        team_name: 'Team Bob',
        sleeper_player_id: '6794',
        player_name: 'Justin Jefferson',
        position: 'WR',
        nfl_team: 'MIN',
        starts: 14,
        starter_points: 250,
        bench_points: 0,
        total_roster_points: 250,
        max_week_points: 30,
      },
    ];

    const { teams, leagueAvg } = summarizePositionGroupProduction(rows);
    expect(teams).toHaveLength(2);
    expect(teams[0]).toMatchObject({
      owner: 'alice',
      QB: 350,
      RB: 250,
      total: 600,
      qbPct: 58.3,
      rbPct: 41.7,
    });
    expect(leagueAvg).toEqual({ QB: 300, RB: 125, WR: 125, TE: 0, total: 550 });

    // Area-proportional radius scaling: half the points => sqrt(0.5) * maxRadius
    expect(computeScaledPieRadius(2000, 2000, 64)).toBe(64);
    expect(computeScaledPieRadius(1000, 2000, 64)).toBe(Math.round(64 * Math.SQRT1_2));
    expect(computeScaledPieRadius(0, 2000, 64, 24)).toBe(24);
  });
});

describe('computeLinearRegression', () => {
  it('computes exact OLS slope, intercept, and R^2', () => {
    const reg = computeLinearRegression([
      { x: 1000, y: 10 },
      { x: 2000, y: 20 },
      { x: 3000, y: 30 },
    ]);
    expect(reg).not.toBeNull();
    expect(reg!.slope).toBeCloseTo(0.01, 6);
    expect(reg!.intercept).toBeCloseTo(0, 6);
    expect(reg!.rSquared).toBeCloseTo(1, 6);
  });
});

describe('parseFantasyCalcPayload', () => {
  it('parses duplicate pick occurrences and both dynasty & redraft team metrics', () => {
    const sample: FantasyCalcApiResponse = {
      externalLeagueId: '1312337490140475392',
      name: "Paulie's on 4th and 14",
      lastUpdated: '2026-12-19T12:00:00Z',
      settings: { leagueYear: 2026, numTeams: 12, ppr: 0.5 },
      rankedByDynasty: {
        teams: [
          {
            name: 'Team A',
            owner: 'alice',
            ownerId: '111',
            rosterId: 1,
            overallValue: 16000,
            overallRank: 1,
            qbValue: 10000,
            pickValue: 6000,
            players: [
              {
                player: { id: 6170, name: 'Josh Allen', position: 'QB', maybeTeam: 'BUF' },
                value: 10000,
                redraftValue: 9500,
                starter: true,
              },
              {
                player: { id: 9692, name: '2027 1st', position: 'PICK' },
                value: 3000,
                redraftValue: 0,
                starter: false,
              },
              {
                player: { id: 9692, name: '2027 1st', position: 'PICK' },
                value: 3000,
                redraftValue: 0,
                starter: false,
              },
            ],
          },
        ],
      },
      rankedByRedraft: {
        teams: [
          {
            name: 'Team A',
            owner: 'alice',
            overallValue: 9500,
            overallRank: 2,
          },
        ],
      },
    };

    const parsed = parseFantasyCalcPayload(sample, '2026-12-19T12:54:08Z');
    expect(parsed.league.season).toBe(2026);
    expect(parsed.teamSnapshots[0].dynasty_overall_value).toBe(16000);
    expect(parsed.teamSnapshots[0].redraft_overall_value).toBe(9500);
    expect(parsed.rosterAssets).toHaveLength(3);
    expect(parsed.rosterAssets.filter((a) => a.player_id === 9692).map((a) => a.occurrence)).toEqual([
      0, 1,
    ]);
  });

  it('parses real FantasyCalc league fixture payload cleanly', () => {
    const raw = fs.readFileSync(
      path.join(__dirname, 'fixtures', 'sample-snapshot.json'),
      'utf8'
    );
    const fixture = JSON.parse(raw) as FantasyCalcApiResponse;
    const parsed = parseFantasyCalcPayload(fixture, '2026-12-19T12:54:08Z', 'sample-snapshot.json');

    expect(parsed.league.sleeper_league_id).toBe('1312337490140475392');
    expect(parsed.league.season).toBe(2026);
    expect(parsed.teamSnapshots).toHaveLength(2);
    expect(parsed.rosterAssets).toHaveLength(8);
    expect(parsed.snapshot.top_waivers).toHaveLength(3);
  });
});
