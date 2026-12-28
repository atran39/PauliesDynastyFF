import { describe, expect, it } from 'vitest';
import {
  computeAdpMultiplier,
  computeInjuryImpactPayload,
  detectNflByeWeeksBySeason,
  formatMissedWeeksRanges,
  type InjuryMatchupPlayerInput,
  type OfficialInjuryInput,
} from '../src/lib/injury-impact';
import { buildSeasonNflInjuryRecords } from '../src/lib/nfl-injuries';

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

  it('gates missed games on official NFL injury reports (excluding healthy backups & suspensions), captures mid-game exits across bye weeks, and carries forward week 17', () => {
    const rows: InjuryMatchupPlayerInput[] = [];
    const officialInjuries: OfficialInjuryInput[] = [];

    for (let w = 1; w <= 17; w++) {
      const isNeBye = w === 11;
      // Two healthy NE teammates so Week 11 is detected as NE's bye week
      rows.push(
        makeWeekRow({
          season: 2026,
          week: w,
          sleeper_player_id: 'ne_wr1',
          player_name: 'Healthy NE WR',
          nfl_team: 'NE',
          owner: 'carol',
          projected_points: isNeBye ? 0 : 12,
          actual_points: isNeBye ? 0 : 13,
        }),
        makeWeekRow({
          season: 2026,
          week: w,
          sleeper_player_id: 'ne_rb1',
          player_name: 'Healthy NE RB',
          position: 'RB',
          nfl_team: 'NE',
          owner: 'carol',
          projected_points: isNeBye ? 0 : 11,
          actual_points: isNeBye ? 0 : 10,
        }),
        // Healthy backup QB (Quinn Ewers scenario): 0/0 in Wk 1-14, starts Wk 15-17 with 15 xPPG -> must have 0 injuries!
        makeWeekRow({
          season: 2026,
          week: w,
          sleeper_player_id: 'ewers',
          player_name: 'Quinn Ewers',
          position: 'QB',
          nfl_team: 'MIA',
          owner: 'dvdtequa',
          is_starter: w >= 15,
          projected_points: w >= 15 ? 15 : 0,
          actual_points: w >= 15 ? 14 : 0,
        }),
        // Suspended WR: 0/0 in Wk 1-4 (NO official injury), plays Wk 5-17 -> must have 0 injuries!
        makeWeekRow({
          season: 2026,
          week: w,
          sleeper_player_id: 'suspended_wr',
          player_name: 'Suspended WR',
          position: 'WR',
          nfl_team: 'KC',
          owner: 'dvdtequa',
          projected_points: w <= 4 ? 0 : 14,
          actual_points: w <= 4 ? 0 : 15,
        }),
        // Drake Maye scenario:
        // - Healthy Wk 1-9 on dvdtequa (22 xPPG)
        // - Mid-game Fibula injury Wk 10 on dvdtequa (proj 22.28, actual 3.02)
        // - Wk 11 NE Bye on dvdtequa (0/0)
        // - Traded to diddledum for Wk 12-17: officially Out (Fibula) Wk 12-16 (nflverse maxWk=16), still 0/0 in Wk 17
        makeWeekRow({
          season: 2026,
          week: w,
          sleeper_player_id: '11564',
          player_name: 'Drake Maye',
          position: 'QB',
          nfl_team: 'NE',
          owner: w <= 11 ? 'dvdtequa' : 'diddledum',
          is_starter: w <= 10,
          projected_points: w <= 9 ? 22 : w === 10 ? 22.28 : 0,
          actual_points: w <= 9 ? 24 : w === 10 ? 3.02 : 0,
        })
      );
    }

    // Official nflverse coverage through Week 16 only (Week 17 must carry forward from Week 16!)
    for (let w = 12; w <= 16; w++) {
      officialInjuries.push({
        season: 2026,
        week: w,
        sleeper_player_id: '11564',
        injury_status: 'Out',
        primary_injury: 'Fibula',
      });
    }

    const payload = computeInjuryImpactPayload({
      matchupPlayers: rows,
      preseasonRanks: [
        { season: 2026, sleeper_player_id: '11564', redraft_value: 7536, dynasty_value: 8340, overall_rank: 6 },
      ],
      startupPicks: [],
      officialInjuries,
      teamNameByOwner: {
        dvdtequa: 'Team Andrew',
        diddledum: 'Team Diddle',
        carol: 'Team Carol',
      },
      owners: ['dvdtequa', 'diddledum', 'carol'],
    });

    // Regular season (Wk 1-14):
    const dvdReg = payload.regularSeason.teams.find((t) => t.owner === 'dvdtequa')!;
    const diddleReg = payload.regularSeason.teams.find((t) => t.owner === 'diddledum')!;

    // Quinn Ewers & Suspended WR completely excluded; ONLY Drake Maye Wk 10 mid-game exit counted for dvdtequa!
    expect(dvdReg.injuries).toHaveLength(1);
    expect(dvdReg.injuries[0].playerName).toBe('Drake Maye');
    expect(dvdReg.injuries[0].fullMissedGames).toBe(0);
    expect(dvdReg.injuries[0].midGameExits).toBe(1);
    expect(dvdReg.injuries[0].midGameExitWeeks).toEqual([10]);
    expect(dvdReg.injuries[0].missedGames).toBe(0.9); // (22.28 - 3.02) / 22.28 = 0.864 -> 0.9
    expect(dvdReg.injuries[0].expectedPointsLost).toBe(19.3); // 22.28 - 3.02 = 19.26 -> 19.3
    expect(dvdReg.injuries[0].injuryStatus).toBe('Left Early');
    expect(dvdReg.injuries[0].primaryInjury).toBe('Fibula');
    expect(dvdReg.totalMidGameExits).toBe(1);

    // diddledum absorbed Wk 12-14 (3 full missed games) in Regular Season
    expect(diddleReg.injuries).toHaveLength(1);
    expect(diddleReg.injuries[0].fullMissedGames).toBe(3);
    expect(diddleReg.injuries[0].missedWeeks).toEqual([12, 13, 14]);
    expect(diddleReg.injuries[0].injuryStatus).toBe('Out');
    expect(diddleReg.injuries[0].primaryInjury).toBe('Fibula');

    // Full season (incl. Playoffs Wk 1-17): Wk 17 carried forward for Drake Maye on diddledum (6 full missed games),
    // while Quinn Ewers stays 0 for dvdtequa!
    const diddleFull = payload.fullSeason.teams.find((t) => t.owner === 'diddledum')!;
    const dvdFull = payload.fullSeason.teams.find((t) => t.owner === 'dvdtequa')!;
    expect(diddleFull.injuries[0].fullMissedGames).toBe(6);
    expect(diddleFull.injuries[0].missedWeeks).toEqual([12, 13, 14, 15, 16, 17]);
    expect(dvdFull.injuries).toHaveLength(1);
    expect(dvdFull.injuries[0].playerName).toBe('Drake Maye');

    // Unplayed future week (Week 18 with 0 actual points across the entire league) must NOT be counted
    const withUnplayedWk18 = [
      ...rows,
      makeWeekRow({
        season: 2026,
        week: 18,
        sleeper_player_id: '11564',
        player_name: 'Drake Maye',
        position: 'QB',
        nfl_team: 'NE',
        owner: 'diddledum',
        is_starter: false,
        projected_points: 0,
        actual_points: 0,
      }),
    ];
    const payloadWithWk18 = computeInjuryImpactPayload({
      matchupPlayers: withUnplayedWk18,
      preseasonRanks: [
        { season: 2026, sleeper_player_id: '11564', redraft_value: 7536, dynasty_value: 8340, overall_rank: 6 },
      ],
      startupPicks: [],
      officialInjuries,
      teamNameByOwner: { dvdtequa: 'Team Andrew', diddledum: 'Team Diddle', carol: 'Team Carol' },
      owners: ['dvdtequa', 'diddledum', 'carol'],
    });
    const diddleWk18 = payloadWithWk18.fullSeason.teams.find((t) => t.owner === 'diddledum')!;
    expect(diddleWk18.injuries[0].missedWeeks).toEqual([12, 13, 14, 15, 16, 17]);
    expect(payloadWithWk18.fullSeason.maxWeekIncluded).toBe(17);
  });

  it('parses official nflverse CSVs accurately: includes Out/Doubtful/IR/PUP/NFI/Inactive(Q) and excludes suspensions, exempt, resting, and healthy backups', () => {
    const rostersCsv = [
      'position,status,status_description_abbr,gsis_id,sleeper_id,full_name,team,week',
      'QB,INA,A01,G_EWERS,12500,Quinn Ewers,MIA,1',
      'WR,RES,R40,G_RICE,10229,Rashee Rice,KC,1',
      'RB,EXE,E02,G_JACOBS,5850,Josh Jacobs,GB,1',
      'WR,RES,R01,G_NABERS,11632,Malik Nabers,NYG,6',
      'WR,INA,A01,G_PUKA,9493,Puka Nacua,LA,2',
      'QB,ACT,A01,G_MAYE,11564,Drake Maye,NE,12',
      'TE,RES,R04,G_PUP,7000,PUP Tight End,SF,1',
      'RB,ACT,A01,G_REST,8000,Resting RB,BAL,18',
    ].join('\n');

    const injuriesCsv = [
      'week,gsis_id,position,full_name,team,report_status,report_primary_injury,report_secondary_injury,practice_primary_injury,practice_secondary_injury',
      '5,G_NABERS,WR,Malik Nabers,NYG,Out,Knee,,Knee,',
      '2,G_PUKA,WR,Puka Nacua,LA,Questionable,Hip,,Hip,',
      '12,G_MAYE,QB,Drake Maye,NE,Out,Fibula,,Fibula,',
      '18,G_REST,RB,Resting RB,BAL,Out,"Not injury related - resting player",,,',
    ].join('\n');

    const { rows, maxNflverseWeek } = buildSeasonNflInjuryRecords({
      season: 2026,
      injuriesCsv,
      rostersCsv,
    });

    expect(maxNflverseWeek).toBe(18);

    const byKey = new Map(rows.map((r) => [`${r.week}:${r.sleeper_player_id}`, r]));

    // Included:
    expect(byKey.get('5:11632')?.injury_status).toBe('Out');
    expect(byKey.get('5:11632')?.primary_injury).toBe('Knee');
    // IR week carries forward prior primary_injury ('Knee')
    expect(byKey.get('6:11632')?.injury_status).toBe('IR');
    expect(byKey.get('6:11632')?.primary_injury).toBe('Knee');
    // Questionable + gameday INA -> Inactive (Q)
    expect(byKey.get('2:9493')?.injury_status).toBe('Inactive (Q)');
    expect(byKey.get('2:9493')?.primary_injury).toBe('Hip');
    // Out with Fibula
    expect(byKey.get('12:11564')?.injury_status).toBe('Out');
    expect(byKey.get('12:11564')?.primary_injury).toBe('Fibula');
    // PUP
    expect(byKey.get('1:7000')?.injury_status).toBe('PUP');

    // Strictly Excluded:
    expect(byKey.has('1:12500')).toBe(false); // Healthy backup QB (Quinn Ewers)
    expect(byKey.has('1:10229')).toBe(false); // Suspended (R40)
    expect(byKey.has('1:5850')).toBe(false); // Exempt (E02)
    expect(byKey.has('18:8000')).toBe(false); // Not injury related - resting player
  });

  it('credits full-season IR stints for top-200 redraft-valued players with 0 active weeks (e.g. Ricky Pearsall)', () => {
    const rows: InjuryMatchupPlayerInput[] = [];
    const officialInjuries: OfficialInjuryInput[] = [];

    for (let w = 1; w <= 14; w++) {
      const isBye = w === 8;
      rows.push(
        makeWeekRow({
          season: 2026,
          week: w,
          sleeper_player_id: 'sf_healthy_1',
          player_name: 'Healthy SF WR',
          nfl_team: 'SF',
          owner: 'bob',
          projected_points: isBye ? 0 : 12,
          actual_points: isBye ? 0 : 11,
        }),
        makeWeekRow({
          season: 2026,
          week: w,
          sleeper_player_id: 'sf_healthy_2',
          player_name: 'Healthy SF RB',
          position: 'RB',
          nfl_team: 'SF',
          owner: 'bob',
          projected_points: isBye ? 0 : 14,
          actual_points: isBye ? 0 : 13,
        }),
        makeWeekRow({
          season: 2026,
          week: w,
          sleeper_player_id: '11638',
          player_name: 'Ricky Pearsall',
          position: 'WR',
          nfl_team: 'SF',
          owner: 'dvdtequa',
          is_starter: false,
          projected_points: 0,
          actual_points: 0,
        })
      );
      if (!isBye) {
        officialInjuries.push({
          season: 2026,
          week: w,
          sleeper_player_id: '11638',
          injury_status: 'IR',
          primary_injury: null,
        });
      }
    }

    // Build 150 higher-ranked redraft players so Pearsall lands at ADP #151
    const preseasonRanks = Array.from({ length: 150 }, (_, idx) => ({
      season: 2026,
      sleeper_player_id: `top_${idx + 1}`,
      redraft_value: 10000 - idx * 50,
      dynasty_value: 10000 - idx * 50,
      overall_rank: idx + 1,
    }));
    preseasonRanks.push({
      season: 2026,
      sleeper_player_id: '11638',
      redraft_value: 272,
      dynasty_value: 1704,
      overall_rank: 129,
    });

    const payload = computeInjuryImpactPayload({
      matchupPlayers: rows,
      preseasonRanks,
      startupPicks: [],
      officialInjuries,
      teamNameByOwner: { dvdtequa: 'Team Andrew', bob: 'Team Bob' },
      owners: ['dvdtequa', 'bob'],
    });

    const dvd = payload.regularSeason.teams.find((t) => t.owner === 'dvdtequa')!;
    expect(dvd.injuries).toHaveLength(1);
    expect(dvd.injuries[0].playerName).toBe('Ricky Pearsall');
    expect(dvd.injuries[0].adpRank).toBe(151);
    expect(dvd.injuries[0].fullMissedGames).toBe(13); // Wk 1-7, 9-14 (Wk 8 SF bye excluded)
    expect(dvd.injuries[0].injuryStatus).toBe('IR');
    expect(dvd.injuries[0].expectedPointsLost).toBeGreaterThan(80);
  });

  it('includes deep dynasty IR stashes (top-280 dynasty rank, e.g. Trey Benson) while excluding unranked waiver IR stashes', () => {
    const rows: InjuryMatchupPlayerInput[] = [];
    const officialInjuries: OfficialInjuryInput[] = [];

    for (let w = 1; w <= 6; w++) {
      rows.push(
        makeWeekRow({
          season: 2026,
          week: w,
          sleeper_player_id: 'healthy_ref',
          player_name: 'Healthy Ref',
          nfl_team: 'ARI',
          owner: 'bob',
          projected_points: 12,
          actual_points: 12,
        }),
        makeWeekRow({
          season: 2026,
          week: w,
          sleeper_player_id: 'benson',
          player_name: 'Trey Benson',
          position: 'RB',
          nfl_team: 'ARI',
          owner: 'dvdtequa',
          is_starter: false,
          projected_points: 0,
          actual_points: 0,
        }),
        makeWeekRow({
          season: 2026,
          week: w,
          sleeper_player_id: 'waiver_ir',
          player_name: 'Unranked Waiver RB',
          position: 'RB',
          nfl_team: 'ARI',
          owner: 'dvdtequa',
          is_starter: false,
          projected_points: 0,
          actual_points: 0,
        })
      );
      officialInjuries.push(
        { season: 2026, week: w, sleeper_player_id: 'benson', injury_status: 'IR', primary_injury: null },
        { season: 2026, week: w, sleeper_player_id: 'waiver_ir', injury_status: 'IR', primary_injury: null }
      );
    }

    // 200 redraft-valued players + 35 dynasty-only stashes so Trey Benson lands at dynasty rank #235
    const preseasonRanks = Array.from({ length: 200 }, (_, idx) => ({
      season: 2026,
      sleeper_player_id: `redraft_${idx + 1}`,
      redraft_value: 10000 - idx * 45,
      dynasty_value: 10000 - idx * 45,
      overall_rank: idx + 1,
    }));
    for (let i = 0; i < 34; i++) {
      preseasonRanks.push({
        season: 2026,
        sleeper_player_id: `dyn_stash_${i}`,
        redraft_value: 0,
        dynasty_value: 900 - i * 5,
        overall_rank: 201 + i,
      });
    }
    preseasonRanks.push({
      season: 2026,
      sleeper_player_id: 'benson',
      redraft_value: 0,
      dynasty_value: 569,
      overall_rank: 254,
    });

    const payload = computeInjuryImpactPayload({
      matchupPlayers: rows,
      preseasonRanks,
      startupPicks: [],
      officialInjuries,
      teamNameByOwner: { dvdtequa: 'Team Andrew', bob: 'Team Bob' },
      owners: ['dvdtequa', 'bob'],
    });

    const dvd = payload.regularSeason.teams.find((t) => t.owner === 'dvdtequa')!;
    expect(dvd.injuries).toHaveLength(1);
    expect(dvd.injuries[0].playerName).toBe('Trey Benson');
    expect(dvd.injuries[0].adpSource).toBe('dynasty');
    expect(dvd.injuries[0].adpRank).toBe(235);
    expect(dvd.injuries[0].fullMissedGames).toBe(6);
    expect(dvd.injuries[0].injuryStatus).toBe('IR');
  });
});
