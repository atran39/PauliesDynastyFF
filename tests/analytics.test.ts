import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  buildAttributionMoveDetails,
  buildDailyTeamSeries,
  classifyAttributionArchetype,
  classifyShipArchetype,
  computeAttributionBenchmarks,
  computeAttributionStep,
  computeLinearRegression,
  computeScaledPieRadius,
  computeShipOfTheseusReport,
  getTopRosterMoveDays,
  parseFantasyCalcPayload,
  summarizeAttribution,
  summarizeFullTrades,
  summarizePositionGroupProduction,
  summarizeTradeAlpha,
  transformTeamSeries,
  type SnapshotTeamAssets,
  type TurnoverCheckpointAsset,
  type TurnoverPlayerMeta,
  type TurnoverSnapshotRef,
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

describe('Ship of Theseus roster turnover', () => {
  it('separates raw player turnover from production-weighted turnover and ignores PICK assets', () => {
    const playersById = new Map<number, TurnoverPlayerMeta>([
      [1, { id: 1, sleeper_id: 's1', name: 'Star QB', position: 'QB', nfl_team: 'BUF' }],
      [2, { id: 2, sleeper_id: 's2', name: 'Bench WR1', position: 'WR', nfl_team: 'MIA' }],
      [3, { id: 3, sleeper_id: 's3', name: 'Bench RB1', position: 'RB', nfl_team: 'NYJ' }],
      [4, { id: 4, sleeper_id: 's4', name: 'Bench TE1', position: 'TE', nfl_team: 'NE' }],
      [5, { id: 5, sleeper_id: 's5', name: 'New Star RB', position: 'RB', nfl_team: 'DET' }],
      [6, { id: 6, sleeper_id: 's6', name: 'Waiver WR', position: 'WR', nfl_team: 'KC' }],
      [9692, { id: 9692, sleeper_id: 'FP_2027_1', name: '2027 1st', position: 'PICK', nfl_team: null }],
    ]);

    const checkpoints: TurnoverSnapshotRef[] = [
      { id: 1, league_id: 1, snapshot_date: '2025-09-05' },
      { id: 2, league_id: 2, snapshot_date: '2026-12-26' },
    ];

    // benchChurner: keeps Star QB (300 pts) + 1 bench, replaces 2 bench players (0 pts) + pick ignored
    // engineSwapper: trades away Star QB (300 pts), keeps 3 bench players (50 pts total), acquires New Star RB (240 pts in 2026)
    const assets: TurnoverCheckpointAsset[] = [
      // Snapshot 1 (Day 1)
      { snapshot_id: 1, owner: 'churner', player_id: 1, dynasty_value: 8000, starter: true },
      { snapshot_id: 1, owner: 'churner', player_id: 2, dynasty_value: 1000, starter: false },
      { snapshot_id: 1, owner: 'churner', player_id: 3, dynasty_value: 500, starter: false },
      { snapshot_id: 1, owner: 'churner', player_id: 4, dynasty_value: 500, starter: false },
      { snapshot_id: 1, owner: 'churner', player_id: 9692, dynasty_value: 2500, starter: false },
      { snapshot_id: 1, owner: 'swapper', player_id: 1, dynasty_value: 8000, starter: true },
      { snapshot_id: 1, owner: 'swapper', player_id: 2, dynasty_value: 1000, starter: false },
      { snapshot_id: 1, owner: 'swapper', player_id: 3, dynasty_value: 500, starter: false },
      { snapshot_id: 1, owner: 'swapper', player_id: 4, dynasty_value: 500, starter: false },
      // Snapshot 2 (Today)
      { snapshot_id: 2, owner: 'churner', player_id: 1, dynasty_value: 8200, starter: true },
      { snapshot_id: 2, owner: 'churner', player_id: 6, dynasty_value: 600, starter: false },
      { snapshot_id: 2, owner: 'swapper', player_id: 5, dynasty_value: 7500, starter: true },
      { snapshot_id: 2, owner: 'swapper', player_id: 2, dynasty_value: 900, starter: false },
      { snapshot_id: 2, owner: 'swapper', player_id: 3, dynasty_value: 400, starter: false },
      { snapshot_id: 2, owner: 'swapper', player_id: 4, dynasty_value: 400, starter: false },
    ];

    const makeProd = (
      owner: string,
      sleeperId: string,
      pts: number,
      season: number
    ): SleeperPlayerProductionRow => ({
      league_id: season === 2025 ? 1 : 2,
      season,
      last_scored_week: 14,
      roster_id: 1,
      owner,
      team_name: owner,
      sleeper_player_id: sleeperId,
      player_name: sleeperId,
      position: 'QB',
      nfl_team: null,
      starts: 10,
      starter_points: pts,
      bench_points: 0,
      total_roster_points: pts,
      max_week_points: 30,
    });

    const baselineProd: SleeperPlayerProductionRow[] = [
      makeProd('churner', 's1', 300, 2025),
      makeProd('churner', 's2', 20, 2025),
      makeProd('swapper', 's1', 300, 2025),
      makeProd('swapper', 's2', 50, 2025),
    ];

    const currentProd: SleeperPlayerProductionRow[] = [
      makeProd('churner', 's1', 280, 2026),
      makeProd('churner', 's6', 20, 2026),
      makeProd('swapper', 's5', 240, 2026),
      makeProd('swapper', 's2', 60, 2026),
    ];

    const report = computeShipOfTheseusReport({
      checkpoints,
      assets,
      playersById,
      teamNameByOwner: { churner: 'Bench Churners', swapper: 'Core Swappers' },
      baselineSeasonProduction: baselineProd,
      currentSeasonProduction: currentProd,
      baselineSeason: 2025,
      currentSeason: 2026,
    });

    expect(report).not.toBeNull();
    expect(report!.checkpointCount).toBe(2);
    expect(report!.trajectory).toHaveLength(2);
    expect(report!.trajectory[0].rawReplaced.churner).toBe(0);

    const churner = report!.teams.find((t) => t.owner === 'churner')!;
    const swapper = report!.teams.find((t) => t.owner === 'swapper')!;

    // churner: 3 of 4 original players gone (75% raw), but kept Star QB (300/320 pts = only 6.3% prod replaced!)
    expect(churner.originalCount).toBe(4);
    expect(churner.survivingOriginalCount).toBe(1);
    expect(churner.rawReplacedPct).toBe(75);
    expect(churner.originalProductionReplacedPct).toBeCloseTo(6.3, 1);
    expect(churner.currentProductionNewSharePct).toBeCloseTo(6.7, 1);
    expect(classifyShipArchetype(churner.rawReplacedPct, churner.originalProductionReplacedPct).id).toBe(
      'deck_churn'
    );

    // swapper: only 1 of 4 original players gone (25% raw), but traded away Star QB (300/350 = 85.7% prod replaced!)
    expect(swapper.originalCount).toBe(4);
    expect(swapper.survivingOriginalCount).toBe(3);
    expect(swapper.rawReplacedPct).toBe(25);
    expect(swapper.originalProductionReplacedPct).toBeCloseTo(85.7, 1);
    expect(swapper.currentProductionNewSharePct).toBe(80);
    expect(classifyShipArchetype(swapper.rawReplacedPct, swapper.originalProductionReplacedPct).id).toBe(
      'engine_swap'
    );
  });

  it('skips incomplete checkpoint snapshots missing an owner to avoid fake 100% spikes', () => {
    const playersById = new Map<number, TurnoverPlayerMeta>([
      [1, { id: 1, sleeper_id: 's1', name: 'QB1', position: 'QB', nfl_team: 'BUF' }],
      [2, { id: 2, sleeper_id: 's2', name: 'WR1', position: 'WR', nfl_team: 'MIA' }],
    ]);

    const checkpoints: TurnoverSnapshotRef[] = [
      { id: 1, league_id: 1, snapshot_date: '2025-09-05' },
      { id: 2, league_id: 2, snapshot_date: '2026-02-23' }, // incomplete: missing bob
      { id: 3, league_id: 2, snapshot_date: '2026-03-30' },
    ];

    const assets: TurnoverCheckpointAsset[] = [
      { snapshot_id: 1, owner: 'alice', player_id: 1, dynasty_value: 5000, starter: true },
      { snapshot_id: 1, owner: 'bob', player_id: 2, dynasty_value: 5000, starter: true },
      // Snapshot 2 only has alice
      { snapshot_id: 2, owner: 'alice', player_id: 1, dynasty_value: 5000, starter: true },
      // Snapshot 3 has both
      { snapshot_id: 3, owner: 'alice', player_id: 1, dynasty_value: 5000, starter: true },
      { snapshot_id: 3, owner: 'bob', player_id: 2, dynasty_value: 5000, starter: true },
    ];

    const report = computeShipOfTheseusReport({
      checkpoints,
      assets,
      playersById,
      teamNameByOwner: { alice: 'Team Alice', bob: 'Team Bob' },
      baselineSeasonProduction: [],
      currentSeasonProduction: [],
      baselineSeason: 2025,
      currentSeason: 2026,
    });

    expect(report).not.toBeNull();
    expect(report!.trajectory.map((t) => t.date)).toEqual(['2025-09-05', '2026-03-30']);
    expect(report!.trajectory[1].rawReplaced.bob).toBe(0);
  });

  it('enforces strict continuous ownership when a Day-1 player leaves and is later re-acquired', () => {
    const playersById = new Map<number, TurnoverPlayerMeta>([
      [1, { id: 1, sleeper_id: 's1', name: 'Loyal QB', position: 'QB', nfl_team: 'BUF' }],
      [2, { id: 2, sleeper_id: 's2', name: 'Boomerang WR', position: 'WR', nfl_team: 'LAR' }],
      [3, { id: 3, sleeper_id: 's3', name: 'Temp RB', position: 'RB', nfl_team: 'DET' }],
    ]);

    const checkpoints: TurnoverSnapshotRef[] = [
      { id: 1, league_id: 1, snapshot_date: '2025-09-05' },
      { id: 2, league_id: 1, snapshot_date: '2025-11-30' },
      { id: 3, league_id: 2, snapshot_date: '2026-12-27' },
    ];

    const assets: TurnoverCheckpointAsset[] = [
      // Snap 1 (Day 1): alice has Loyal QB + Boomerang WR
      { snapshot_id: 1, owner: 'alice', player_id: 1, dynasty_value: 6000, starter: true },
      { snapshot_id: 1, owner: 'alice', player_id: 2, dynasty_value: 4000, starter: true },
      // Snap 2: Boomerang WR leaves, Temp RB added
      { snapshot_id: 2, owner: 'alice', player_id: 1, dynasty_value: 6000, starter: true },
      { snapshot_id: 2, owner: 'alice', player_id: 3, dynasty_value: 3000, starter: true },
      // Snap 3: Boomerang WR returns to alice!
      { snapshot_id: 3, owner: 'alice', player_id: 1, dynasty_value: 6200, starter: true },
      { snapshot_id: 3, owner: 'alice', player_id: 2, dynasty_value: 3800, starter: true },
    ];

    const report = computeShipOfTheseusReport({
      checkpoints,
      assets,
      playersById,
      teamNameByOwner: { alice: 'Team Alice' },
      baselineSeasonProduction: [],
      currentSeasonProduction: [],
      baselineSeason: 2025,
      currentSeason: 2026,
    });

    expect(report).not.toBeNull();
    // Trajectory stays monotonic: 0% -> 50% -> 50% (does NOT dip back to 0%)
    expect(report!.trajectory.map((t) => t.rawReplaced.alice)).toEqual([0, 50, 50]);
    expect(report!.trajectory.map((t) => t.valueReplaced.alice)).toEqual([0, 40, 40]);

    const alice = report!.teams[0];
    expect(alice.survivingOriginalCount).toBe(1);
    expect(alice.departedOriginalCount).toBe(1);
    expect(alice.newAdditionsCount).toBe(1);
    expect(alice.rawReplacedPct).toBe(50);
    expect(alice.survivingOriginals.map((p) => p.playerId)).toEqual([1]);
    expect(alice.departedOriginals[0]).toMatchObject({
      playerId: 2,
      reacquired: true,
      departedDate: '2025-11-30',
    });
    expect(alice.newAdditions[0]).toMatchObject({
      playerId: 2,
      reacquired: true,
      departedDate: '2025-11-30',
    });
  });
});

describe('buildAttributionMoveDetails', () => {
  it('diffs added/departed assets and classifies trades, rookie drafts, and waivers accurately', () => {
    const moveDays: DailyAttributionRow[] = [
      // Snap 2: Trade day (alice acquires Chase, sends Pick + WR)
      {
        league_id: 1,
        snapshot_id: 2,
        snapshot_date: '2026-10-15',
        owner: 'alice',
        retained_asset_repricing: 200,
        additions_value: 9500,
        departures_value: -5000,
        net_roster_change: 4500,
        reported_value_change: 4700,
      },
      // Snap 3: Waiver add only on next day (must NOT falsely match Oct 15 trade!)
      {
        league_id: 1,
        snapshot_id: 3,
        snapshot_date: '2026-10-16',
        owner: 'alice',
        retained_asset_repricing: 0,
        additions_value: 1200,
        departures_value: 0,
        net_roster_change: 1200,
        reported_value_change: 1200,
      },
      // Snap 4: Rookie draft day (departed PICK + added rookie player, no trade)
      {
        league_id: 1,
        snapshot_id: 4,
        snapshot_date: '2026-05-10',
        owner: 'bob',
        retained_asset_repricing: 0,
        additions_value: 6200,
        departures_value: -5800,
        net_roster_change: 400,
        reported_value_change: 400,
      },
    ];

    const prevSnapshotByCurrId = new Map<number, { id: number; snapshot_date: string }>([
      [2, { id: 1, snapshot_date: '2026-10-14' }],
      [3, { id: 2, snapshot_date: '2026-10-15' }],
      [4, { id: 10, snapshot_date: '2026-05-09' }],
    ]);

    const snapshotAssets = [
      // Snap 1 (alice before trade)
      { snapshot_id: 1, owner: 'alice', player_id: 10, occurrence: 1, dynasty_value: 5000, name: '2026 1st', position: 'PICK', nfl_team: null },
      // Snap 2 (alice after trade)
      { snapshot_id: 2, owner: 'alice', player_id: 20, occurrence: 1, dynasty_value: 9500, name: "Ja'Marr Chase", position: 'WR', nfl_team: 'CIN' },
      // Snap 3 (alice adds waiver RB)
      { snapshot_id: 3, owner: 'alice', player_id: 20, occurrence: 1, dynasty_value: 9500, name: "Ja'Marr Chase", position: 'WR', nfl_team: 'CIN' },
      { snapshot_id: 3, owner: 'alice', player_id: 30, occurrence: 1, dynasty_value: 1200, name: 'Waiver RB', position: 'RB', nfl_team: 'PHI' },
      // Snap 10 -> 4 (bob spends 1st round pick on rookie)
      { snapshot_id: 10, owner: 'bob', player_id: 40, occurrence: 1, dynasty_value: 5800, name: '2026 1st', position: 'PICK', nfl_team: null },
      { snapshot_id: 4, owner: 'bob', player_id: 41, occurrence: 1, dynasty_value: 6200, name: 'Ashton Jeanty', position: 'RB', nfl_team: 'LV' },
    ];

    const trades: SleeperTradeRecord[] = [
      {
        id: 1,
        transaction_id: 'tx_100',
        league_id: 1,
        season: 2026,
        week: 6,
        traded_at: '2026-10-15T02:00:00Z',
        trade_date: '2026-10-15',
        roster_ids: [1, 2],
        has_picks: true,
        sides: [
          {
            roster_id: 1,
            owner: 'alice',
            team_name: 'Team Alice',
            acquired: [{ kind: 'player', name: "Ja'Marr Chase", position: 'WR', valueAtTrade: 9500, valueNow: 9500, delta: 0 }],
            sent: [{ kind: 'pick', name: '2026 1st', position: 'PICK', valueAtTrade: 5000, valueNow: 5000, delta: 0 }],
            acquiredAtTrade: 9500,
            sentAtTrade: 5000,
            acquiredNow: 9500,
            sentNow: 5000,
            netAtTrade: 4500,
            netNow: 4500,
            sellAlpha: 0,
            buyAlpha: 0,
            netAlpha: 0,
          },
          {
            roster_id: 2,
            owner: 'bob',
            team_name: 'Team Bob',
            acquired: [{ kind: 'pick', name: '2026 1st', position: 'PICK', valueAtTrade: 5000, valueNow: 5000, delta: 0 }],
            sent: [{ kind: 'player', name: "Ja'Marr Chase", position: 'WR', valueAtTrade: 9500, valueNow: 9500, delta: 0 }],
            acquiredAtTrade: 5000,
            sentAtTrade: 9500,
            acquiredNow: 5000,
            sentNow: 9500,
            netAtTrade: -4500,
            netNow: -4500,
            sellAlpha: 0,
            buyAlpha: 0,
            netAlpha: 0,
          },
        ],
      },
    ];

    const details = buildAttributionMoveDetails({
      moveDays,
      prevSnapshotByCurrId,
      snapshotAssets,
      trades,
    });

    // Trade day matched cleanly with partner & exact assets
    expect(details['alice:2'].kind).toBe('trade');
    expect(details['alice:2'].matchedTrades).toHaveLength(1);
    expect(details['alice:2'].matchedTrades[0].partners).toEqual(['bob']);
    expect(details['alice:2'].added.map((a) => a.name)).toEqual(["Ja'Marr Chase"]);
    expect(details['alice:2'].departed.map((a) => a.name)).toEqual(['2026 1st']);

    // Next-day waiver add does NOT falsely attach Oct 15 trade
    expect(details['alice:3'].kind).toBe('waiver_add');
    expect(details['alice:3'].matchedTrades).toHaveLength(0);
    expect(details['alice:3'].added.map((a) => a.name)).toEqual(['Waiver RB']);

    // Rookie draft pick conversion classified as rookie_draft
    expect(details['bob:4'].kind).toBe('rookie_draft');
    expect(details['bob:4'].added.map((a) => a.name)).toEqual(['Ashton Jeanty']);
    expect(details['bob:4'].departed.map((a) => a.name)).toEqual(['2026 1st']);
  });

  it('reconstructs trades, rookie drafts, and pick allocations even when roster_assets is compacted and skips pick-feed glitches', () => {
    const owners = Array.from({ length: 12 }, (_, i) => `team${i + 1}`);
    const glitchRows: DailyAttributionRow[] = [
      // Mass pick-feed drop on Jan 12 + restore on Jan 19 (must be filtered out of top move days)
      ...owners.map((o) => ({
        league_id: 2,
        snapshot_id: 113,
        snapshot_date: '2026-01-12',
        owner: o,
        retained_asset_repricing: 0,
        additions_value: 0,
        departures_value: -6500,
        net_roster_change: -6500,
        reported_value_change: -6500,
      })),
      ...owners.map((o) => ({
        league_id: 2,
        snapshot_id: 114,
        snapshot_date: '2026-01-19',
        owner: o,
        retained_asset_repricing: 0,
        additions_value: 6500,
        departures_value: 0,
        net_roster_change: 6500,
        reported_value_change: 6500,
      })),
      // Real trade day on May 11 (compacted: no roster_assets rows!)
      {
        league_id: 2,
        snapshot_id: 131,
        snapshot_date: '2026-05-11',
        owner: 'team1',
        retained_asset_repricing: 40,
        additions_value: 5935,
        departures_value: -7040,
        net_roster_change: -1105,
        reported_value_change: -1065,
      },
      // Real rookie draft day on Jun 1 (compacted curr snapshot)
      {
        league_id: 2,
        snapshot_id: 134,
        snapshot_date: '2026-06-01',
        owner: 'team1',
        retained_asset_repricing: 0,
        additions_value: 2574,
        departures_value: -3100,
        net_roster_change: -526,
        reported_value_change: -526,
      },
    ];

    const topForTeam1 = getTopRosterMoveDays(glitchRows, 'team1', 6);
    expect(topForTeam1.map((r) => r.snapshot_id)).toEqual([131, 134]);

    const details = buildAttributionMoveDetails({
      moveDays: topForTeam1,
      prevSnapshotByCurrId: new Map([
        [131, { id: 130, snapshot_date: '2026-05-04' }],
        [134, { id: 133, snapshot_date: '2026-05-25' }],
      ]),
      snapshotAssets: [
        // Only prevSnapshot 133 has roster_assets (snap 134 & 131 are compacted!)
        {
          snapshot_id: 133,
          owner: 'team1',
          player_id: 99,
          occurrence: 1,
          dynasty_value: 3100,
          name: '2026 Pick 1.08',
          position: 'PICK',
          nfl_team: null,
        },
      ],
      trades: [
        {
          id: 10,
          transaction_id: 'tx_trade_compacted',
          league_id: 2,
          season: 2026,
          week: 1,
          traded_at: '2026-05-10T18:00:00Z',
          trade_date: '2026-05-10',
          roster_ids: [1, 2],
          has_picks: true,
          sides: [
            {
              roster_id: 1,
              owner: 'team1',
              team_name: 'Team 1',
              acquired: [
                { kind: 'player', name: 'Travis Hunter', position: 'WR', valueAtTrade: 1987, valueNow: 1987, delta: 0 },
                { kind: 'pick', name: '2027 1st', position: 'PICK', originalOwner: 'team3', valueAtTrade: 3948, valueNow: 3948, delta: 0 },
              ],
              sent: [
                { kind: 'pick', name: '2026 1.01 (Jeremiyah Love)', position: 'RB', originalOwner: 'team1', valueAtTrade: 7040, valueNow: 7040, delta: 0 },
              ],
              acquiredAtTrade: 5935,
              sentAtTrade: 7040,
              acquiredNow: 5935,
              sentNow: 7040,
              netAtTrade: -1105,
              netNow: -1105,
              sellAlpha: 0,
              buyAlpha: 0,
              netAlpha: 0,
            },
            {
              roster_id: 2,
              owner: 'team2',
              team_name: 'Team 2',
              acquired: [
                { kind: 'pick', name: '2026 1.01 (Jeremiyah Love)', position: 'RB', originalOwner: 'team1', valueAtTrade: 7040, valueNow: 7040, delta: 0 },
              ],
              sent: [
                { kind: 'player', name: 'Travis Hunter', position: 'WR', valueAtTrade: 1987, valueNow: 1987, delta: 0 },
                { kind: 'pick', name: '2027 1st', position: 'PICK', originalOwner: 'team3', valueAtTrade: 3948, valueNow: 3948, delta: 0 },
              ],
              acquiredAtTrade: 7040,
              sentAtTrade: 5935,
              acquiredNow: 7040,
              sentNow: 5935,
              netAtTrade: 1105,
              netNow: 1105,
              sellAlpha: 0,
              buyAlpha: 0,
              netAlpha: 0,
            },
          ],
        },
      ],
      tenures: [
        {
          owner: 'team1',
          start_snapshot_id: 134,
          end_snapshot_id: 289,
          start_value: 2574,
          end_value: 1992,
          name: 'Ty Simpson',
          position: 'QB',
          nfl_team: 'NFL',
        },
      ],
      drafts: [
        {
          draft_id: 'd2026',
          season: 2026,
          rounds: 4,
          start_date: '2026-05-25',
          picks: [
            { owner: 'team1', round: 1, draft_slot: 8, player_name: 'Ty Simpson', position: 'QB' },
          ],
        },
      ],
    });

    // Trade day reconstructed from sleeper_trades with structured players + picks
    expect(details['team1:131'].kind).toBe('trade');
    expect(details['team1:131'].matchedTrades[0].receivedAssets?.map((a) => a.name)).toEqual([
      '2027 1st (via @team3)',
      'Travis Hunter',
    ]);
    expect(details['team1:131'].matchedTrades[0].sentAssets?.[0].isPick).toBe(true);
    expect(details['team1:131'].matchedTrades[0].sentAssets?.[0].position).toBe('PICK');

    // Rookie draft reconstructed from player_tenures + sleeper_draft_picks + pre-draft pick value
    expect(details['team1:134'].kind).toBe('rookie_draft');
    expect(details['team1:134'].added[0].name).toBe('Ty Simpson');
    expect(details['team1:134'].added[0].note).toBe('Drafted 1.08');
    expect(details['team1:134'].departed[0].name).toBe('2026 Pick 1.08');
    expect(details['team1:134'].departed[0].value).toBe(3100);

    // Compacted waiver add/drop day with 24h Sleeper->FantasyCalc lag (Nov 11 waiver -> Nov 12 snap)
    const waiverDetails = buildAttributionMoveDetails({
      moveDays: [
        {
          league_id: 2,
          snapshot_id: 249,
          snapshot_date: '2026-11-12',
          owner: 'dvdtequa',
          retained_asset_repricing: 242,
          additions_value: 678,
          departures_value: -113,
          net_roster_change: 565,
          reported_value_change: 807,
        },
      ],
      prevSnapshotByCurrId: new Map([[249, { id: 248, snapshot_date: '2026-11-11' }]]),
      snapshotAssets: [],
      trades: [],
      tenures: [
        {
          owner: 'dvdtequa',
          start_snapshot_id: 1,
          end_snapshot_id: 248,
          start_value: 973,
          end_value: 0,
          name: 'Ben Sinnott',
          position: 'TE',
          nfl_team: 'WAS',
        },
      ],
      waiverTransactions: [
        {
          transaction_id: 'w1',
          type: 'waiver',
          tx_date: '2026-11-11',
          owner: 'dvdtequa',
          added: [{ name: 'Reggie Virgil', position: 'WR', nflTeam: 'ARI' }],
          dropped: [{ name: 'Ben Sinnott', position: 'TE', nflTeam: 'WAS' }],
        },
        {
          transaction_id: 'w2',
          type: 'waiver',
          tx_date: '2026-11-11',
          owner: 'dvdtequa',
          added: [{ name: 'Lan Larison', position: 'RB', nflTeam: 'NE' }],
          dropped: [{ name: 'Riley Leonard', position: 'QB', nflTeam: 'IND' }],
        },
      ],
    });

    expect(waiverDetails['dvdtequa:249'].kind).toBe('roster_move');
    expect(waiverDetails['dvdtequa:249'].added.map((a) => a.name)).toEqual([
      'Lan Larison',
      'Reggie Virgil',
    ]);
    expect(waiverDetails['dvdtequa:249'].departed.map((a) => a.name)).toEqual([
      'Ben Sinnott',
      'Riley Leonard',
    ]);

    // Paired league-wide pick-feed glitches are neutralized in summarizeAttribution
    // so held-pick appreciation stays in Repricing (0 fake Net Moves, exact Total preserved)
    const glitchSum = summarizeAttribution([
      ...owners.map((o) => ({
        league_id: 2,
        snapshot_id: 113,
        snapshot_date: '2026-01-12',
        owner: o,
        retained_asset_repricing: 2000,
        additions_value: 0,
        departures_value: -12000,
        net_roster_change: -12000,
        reported_value_change: -10000,
      })),
      ...owners.map((o) => ({
        league_id: 2,
        snapshot_id: 114,
        snapshot_date: '2026-01-19',
        owner: o,
        retained_asset_repricing: -100,
        additions_value: 16100,
        departures_value: 0,
        net_roster_change: 16100,
        reported_value_change: 16000,
      })),
    ]);
    const t1 = glitchSum.summaries.find((s) => s.owner === 'team1')!;
    expect(t1.additions).toBe(0);
    expect(t1.departures).toBe(0);
    expect(t1.netRosterChange).toBe(0);
    expect(t1.repricing).toBe(6000);
    expect(t1.totalValueChange).toBe(6000);
    expect(glitchSum.cumulativeByOwner['team1'].map((p) => p.netRosterChange)).toEqual([0, 0]);
  });
});
