import { describe, expect, it } from 'vitest';
import {
  computeAdpMultiplier,
  computeInjuryImpactPayload,
  detectNflByeWeeksBySeason,
  formatMissedWeeksRanges,
  type InjuryMatchupPlayerInput,
} from '../src/lib/injury-impact';

function makeWeekRow(
  overrides: Partial<InjuryMatchupPlayerInput> & {
    week: number;
    sleeper_player_id: string;
    player_name: string;
  }
): InjuryMatchupPlayerInput {
  return {
    season: 2025,
    owner: 'alice',
    position: 'WR',
    nfl_team: 'NYG',
    is_starter: true,
    actual_points: 12,
    projected_points: 13,
    ...overrides,
  };
}

describe('Injury Impact Analysis', () => {
  it('detects NFL bye weeks and excludes them from missed-game counts while capturing true injuries', () => {
    const rows: InjuryMatchupPlayerInput[] = [];
    // Create 3 NYG teammates all sitting out Week 10 (NYG bye week)
    for (let w = 1; w <= 14; w++) {
      const isBye = w === 10;
      rows.push(
        makeWeekRow({
          week: w,
          sleeper_player_id: 'nyg_healthy_1',
          player_name: 'Healthy NYG WR',
          owner: 'bob',
          projected_points: isBye ? 0 : 10,
          actual_points: isBye ? 0 : 11,
        }),
        makeWeekRow({
          week: w,
          sleeper_player_id: 'nyg_healthy_2',
          player_name: 'Healthy NYG RB',
          position: 'RB',
          owner: 'bob',
          projected_points: isBye ? 0 : 12,
          actual_points: isBye ? 0 : 10,
        }),
        // Star WR (alice) plays Wk 1-4 (avg 14 xPPG), then injured Wk 5-14 (excl. Wk 10 bye = 9 missed games!)
        makeWeekRow({
          week: w,
          sleeper_player_id: 'nabers',
          player_name: 'Malik Nabers',
          owner: 'alice',
          projected_points: w <= 4 ? 14 : 0,
          actual_points: w <= 4 ? 15 : 0,
        }),
        // Bench scrub with 0 projections all year (must NOT count as an injury)
        makeWeekRow({
          week: w,
          sleeper_player_id: 'scrub',
          player_name: 'Practice Squad WR',
          owner: 'bob',
          is_starter: false,
          projected_points: 0,
          actual_points: 0,
        })
      );
    }

    const byes = detectNflByeWeeksBySeason(rows);
    expect(byes.get('2025:NYG')).toBe(10);

    const payload = computeInjuryImpactPayload({
      matchupPlayers: rows,
      preseasonRanks: [
        { season: 2025, sleeper_player_id: 'nabers', redraft_value: 9000, dynasty_value: 9500, overall_rank: 5 },
        { season: 2025, sleeper_player_id: 'nyg_healthy_1', redraft_value: 4000, dynasty_value: 4000, overall_rank: 60 },
        { season: 2025, sleeper_player_id: 'nyg_healthy_2', redraft_value: 3500, dynasty_value: 3500, overall_rank: 75 },
      ],
      startupPicks: [],
      teamNameByOwner: { alice: 'Team Alice', bob: 'Team Bob' },
      owners: ['alice', 'bob'],
    });

    const alice = payload.regularSeason.teams.find((t) => t.owner === 'alice')!;
    const bob = payload.regularSeason.teams.find((t) => t.owner === 'bob')!;

    expect(bob.totalMissedGames).toBe(0);
    expect(bob.expectedPointsLost).toBe(0);

    // Wk 5-9 + Wk 11-14 = 9 missed games (Wk 10 bye excluded!)
    expect(alice.totalMissedGames).toBe(9);
    expect(alice.injuries).toHaveLength(1);
    expect(alice.injuries[0].playerName).toBe('Malik Nabers');
    expect(alice.injuries[0].adpRank).toBe(1);
    expect(alice.injuries[0].adpMultiplier).toBe(computeAdpMultiplier(1)); // 4.0
    expect(alice.injuries[0].preInjuryExpPpg).toBe(14);
    expect(alice.injuries[0].expectedPointsLost).toBe(126); // 9 * 14
    expect(alice.injuries[0].adpImpactScore).toBe(360); // 9 * 4.0 * 10
    expect(alice.injuries[0].blendedImpactScore).toBe(504); // 126 * 4.0
    expect(formatMissedWeeksRanges(alice.injuries[0].missedWeeks)).toBe('Wk 5–9, 11–14');
  });

  it('weights higher-ADP stars more heavily under ADP and Blended modes and credits exact weekly owners', () => {
    const rows: InjuryMatchupPlayerInput[] = [];
    for (let w = 1; w <= 6; w++) {
      // Star RB (ADP #1, 15 xPPG) misses Wk 3-4 on alice, then traded to bob and misses Wk 5-6 on bob
      rows.push(
        makeWeekRow({
          week: w,
          sleeper_player_id: 'star_rb',
          player_name: 'Star RB',
          position: 'RB',
          nfl_team: 'PHI',
          owner: w <= 4 ? 'alice' : 'bob',
          projected_points: w <= 2 ? 15 : 0,
          actual_points: w <= 2 ? 16 : 0,
        }),
        // Late-round WR (ADP #120, 15 xPPG) misses Wk 3-4 on carol, returns Wk 5-6
        makeWeekRow({
          week: w,
          sleeper_player_id: 'late_wr',
          player_name: 'Late WR',
          position: 'WR',
          nfl_team: 'KC',
          owner: 'carol',
          projected_points: w <= 2 || w >= 5 ? 15 : 0,
          actual_points: w <= 2 || w >= 5 ? 14 : 0,
        })
      );
    }

    const payload = computeInjuryImpactPayload({
      matchupPlayers: rows,
      preseasonRanks: [
        { season: 2025, sleeper_player_id: 'star_rb', redraft_value: 9500, dynasty_value: 9500, overall_rank: 1 },
      ],
      startupPicks: [
        { season: 2025, sleeper_player_id: 'late_wr', pick_no: 120 },
      ],
      teamNameByOwner: { alice: 'Alice', bob: 'Bob', carol: 'Carol' },
      owners: ['alice', 'bob', 'carol'],
    });

    const alice = payload.regularSeason.teams.find((t) => t.owner === 'alice')!;
    const bob = payload.regularSeason.teams.find((t) => t.owner === 'bob')!;
    const carol = payload.regularSeason.teams.find((t) => t.owner === 'carol')!;

    // Ownership split accurately: 2 missed games each for alice (Wk 3-4) and bob (Wk 5-6)
    expect(alice.totalMissedGames).toBe(2);
    expect(bob.totalMissedGames).toBe(2);
    expect(carol.totalMissedGames).toBe(2);

    // Same pre-injury xPts lost (30), but alice's ADP #1 star has much higher ADP & Blended impact than carol's ADP #120 WR
    expect(alice.expectedPointsLost).toBe(30);
    expect(carol.expectedPointsLost).toBe(30);
    expect(alice.adpImpactScore).toBeGreaterThan(carol.adpImpactScore * 4);
    expect(alice.blendedImpactScore).toBeGreaterThan(carol.blendedImpactScore * 4);
  });
});
