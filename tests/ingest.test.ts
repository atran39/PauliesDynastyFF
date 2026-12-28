import { describe, expect, it, vi } from 'vitest';
import {
  applySnapshotToPlayerTenures,
  type StoredPlayerTenure,
} from '../src/lib/analytics';
import {
  ALLOWED_REVALIDATE_TAGS,
  CACHE_TAGS,
  normalizeSeasonCacheKey,
} from '../src/lib/cache';
import {
  buildFetchHeaders,
  evaluateIngestionHealth,
  STALE_SNAPSHOT_THRESHOLD_HOURS,
} from '../src/lib/health';
import { sendIngestionFailureAlert } from '../src/lib/ingest';
import {
  buildSleeperTradeRecord,
  draftPickResolutionKey,
  repriceSleeperTradeSides,
  type ResolvedDraftPickInfo,
} from '../src/lib/sleeper-trades';
import type { IngestionRunSummary } from '../src/lib/types';

describe('buildFetchHeaders', () => {
  it('attaches User-Agent, Origin, and Referer for FantasyCalc API requests', () => {
    const headers = buildFetchHeaders(
      'https://api.fantasycalc.com/leagues/1312337490140475392?site=sleeper'
    );
    expect(headers['User-Agent']).toContain('Mozilla/5.0');
    expect(headers.Origin).toBe('https://fantasycalc.com');
    expect(headers.Referer).toBe('https://fantasycalc.com/');
    expect(headers.Accept).toContain('application/json');
  });

  it('omits FantasyCalc Origin/Referer for Sleeper API requests', () => {
    const headers = buildFetchHeaders('https://api.sleeper.app/v1/league/1312337490140475392');
    expect(headers['User-Agent']).toContain('Mozilla/5.0');
    expect(headers.Origin).toBeUndefined();
    expect(headers.Referer).toBeUndefined();
  });
});

describe('evaluateIngestionHealth', () => {
  const nowMs = Date.parse('2026-12-24T12:00:00Z');

  it('returns healthy when snapshot is fresh and latest run succeeded', () => {
    const snap = { snapshot_date: '2026-12-24', captured_at: '2026-12-24T07:05:00Z' };
    const run: IngestionRunSummary = {
      status: 'succeeded',
      source: 'schedule',
      started_at: '2026-12-24T07:01:00Z',
      finished_at: '2026-12-24T07:05:00Z',
      snapshots_inserted: 1,
      error_message: null,
    };

    const result = evaluateIngestionHealth(snap, run, nowMs);
    expect(result.status).toBe('healthy');
    expect(result.reason).toBeNull();
    expect(result.snapshotAgeHours).toBeCloseTo(4.9, 1);
  });

  it('returns failed when the most recent run after the last snapshot failed', () => {
    const snap = { snapshot_date: '2026-12-19', captured_at: '2026-12-19T12:54:08Z' };
    const run: IngestionRunSummary = {
      status: 'failed',
      source: 'schedule',
      started_at: '2026-12-23T07:01:12Z',
      finished_at: '2026-12-23T07:01:13Z',
      snapshots_inserted: 0,
      error_message: 'HTTP 403 fetching https://api.fantasycalc.com/leagues/1312337490140475392?site=sleeper',
    };

    const result = evaluateIngestionHealth(snap, run, nowMs);
    expect(result.status).toBe('failed');
    expect(result.reason).toContain('HTTP 403');
    expect(result.latestSnapshotDate).toBe('2026-12-19');
  });

  it('recovers to healthy when a newer snapshot was captured after an older failed run', () => {
    const snap = { snapshot_date: '2026-12-24', captured_at: '2026-12-24T10:00:00Z' };
    const oldFailedRun: IngestionRunSummary = {
      status: 'failed',
      source: 'schedule',
      started_at: '2026-12-23T07:01:12Z',
      finished_at: '2026-12-23T07:01:13Z',
      snapshots_inserted: 0,
      error_message: 'HTTP 403',
    };

    const result = evaluateIngestionHealth(snap, oldFailedRun, nowMs);
    expect(result.status).toBe('healthy');
  });

  it('surfaces a post-snapshot rollover failure when finished_at is newer than captured_at', () => {
    const snap = { snapshot_date: '2026-12-27', captured_at: '2026-12-27T07:01:05Z' };
    const rolloverFailedRun: IngestionRunSummary = {
      status: 'failed',
      source: 'schedule',
      started_at: '2026-12-27T07:01:00Z',
      finished_at: '2026-12-27T07:01:12Z',
      snapshots_inserted: 1,
      error_message:
        'League rollover discovery failed: Renewed 2027 Sleeper league 999 was detected, but FantasyCalc returned HTTP 404',
    };

    const result = evaluateIngestionHealth(snap, rolloverFailedRun, Date.parse('2026-12-27T08:00:00Z'));
    expect(result.status).toBe('failed');
    expect(result.reason).toContain('League rollover discovery failed');
  });

  it('returns stale when no failed run exists but snapshot exceeds threshold', () => {
    const snap = { snapshot_date: '2026-12-21', captured_at: '2026-12-21T07:00:00Z' };
    const result = evaluateIngestionHealth(snap, null, nowMs, STALE_SNAPSHOT_THRESHOLD_HOURS);
    expect(result.status).toBe('stale');
    expect(result.reason).toContain('2026-12-21');
  });

  it('returns stale when no snapshots exist at all', () => {
    const result = evaluateIngestionHealth(null, null, nowMs);
    expect(result.status).toBe('stale');
    expect(result.reason).toContain('No snapshots found');
  });
});

describe('sendIngestionFailureAlert', () => {
  it('returns false without calling fetch when ALERT_WEBHOOK_URL is not configured', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    const sent = await sendIngestionFailureAlert('HTTP 403', 'exec-1', 'schedule', undefined);
    expect(sent).toBe(false);
    expect(fetchSpy).not.toHaveBeenCalled();
    fetchSpy.mockRestore();
  });

  it('posts a JSON alert payload when webhookUrl is configured', async () => {
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(new Response('ok', { status: 200 }));

    const sent = await sendIngestionFailureAlert(
      'HTTP 403 fetching FantasyCalc',
      'exec-2',
      'schedule',
      'https://hooks.example.test/alert'
    );
    expect(sent).toBe(true);
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    const [url, init] = fetchSpy.mock.calls[0];
    expect(url).toBe('https://hooks.example.test/alert');
    expect(init?.method).toBe('POST');
    expect(String(init?.body)).toContain('HTTP 403 fetching FantasyCalc');
    fetchSpy.mockRestore();
  });
});

describe('applySnapshotToPlayerTenures', () => {
  it('extends existing tenures, updates parent trade alpha, detects direct trades, and opens waiver pickups', () => {
    const parentTrade: StoredPlayerTenure = {
      player_id: 100,
      tenure_index: 1,
      owner: 'alice',
      team_name: 'Alice FC',
      tenure_start: '2026-09-01T00:00:00Z',
      tenure_end: '2026-10-01T00:00:00Z',
      start_snapshot_id: 1,
      end_snapshot_id: 10,
      start_value: 2000,
      end_value: 2500,
      start_rank: 50,
      end_rank: 40,
      value_change: 500,
      pct_change: 25,
      days: 30,
      snapshots_count: 10,
      is_direct_trade: true,
      next_owner: 'bob',
      next_end_value: 2600,
      trade_alpha: -100,
    };

    const bobOpen: StoredPlayerTenure = {
      player_id: 100,
      tenure_index: 2,
      owner: 'bob',
      team_name: 'Bob FC',
      tenure_start: '2026-10-02T00:00:00Z',
      tenure_end: '2026-10-12T00:00:00Z',
      start_snapshot_id: 11,
      end_snapshot_id: 20,
      start_value: 2550,
      end_value: 2600,
      start_rank: 39,
      end_rank: 38,
      value_change: 50,
      pct_change: 2,
      days: 10,
      snapshots_count: 10,
      is_direct_trade: false,
      next_owner: null,
      next_end_value: null,
      trade_alpha: null,
    };

    const tradedOpen: StoredPlayerTenure = {
      player_id: 200,
      tenure_index: 1,
      owner: 'carol',
      team_name: 'Carol FC',
      tenure_start: '2026-09-01T00:00:00Z',
      tenure_end: '2026-10-12T00:00:00Z',
      start_snapshot_id: 1,
      end_snapshot_id: 20,
      start_value: 3000,
      end_value: 3200,
      start_rank: 20,
      end_rank: 18,
      value_change: 200,
      pct_change: 6.7,
      days: 41,
      snapshots_count: 20,
      is_direct_trade: false,
      next_owner: null,
      next_end_value: null,
      trade_alpha: null,
    };

    const upserts = applySnapshotToPlayerTenures({
      snapshot: { id: 21, captured_at: '2026-10-13T00:00:00Z' },
      observations: [
        // Player 100 stays with bob -> extends tenure & updates alice's parent trade alpha
        { player_id: 100, owner: 'bob', team_name: 'Bob FC', dynasty_value: 3000, overall_rank: 30 },
        // Player 200 moves from carol -> dave on consecutive snapshot -> direct trade
        { player_id: 200, owner: 'dave', team_name: 'Dave FC', dynasty_value: 3100, overall_rank: 19 },
        // Player 300 newly picked up off waivers (previously had 1 tenure long ago)
        { player_id: 300, owner: 'alice', team_name: 'Alice FC', dynasty_value: 900, overall_rank: 150 },
      ],
      openTenuresByPlayerId: new Map([
        [100, bobOpen],
        [200, tradedOpen],
      ]),
      parentTradeTenuresByPlayerId: new Map([[100, parentTrade]]),
      maxTenureIndexByPlayerId: new Map([
        [100, 2],
        [200, 1],
        [300, 1],
      ]),
    });

    const bobUpdated = upserts.find((t) => t.player_id === 100 && t.tenure_index === 2)!;
    expect(bobUpdated.end_snapshot_id).toBe(21);
    expect(bobUpdated.end_value).toBe(3000);
    expect(bobUpdated.value_change).toBe(450);
    expect(bobUpdated.snapshots_count).toBe(11);
    expect(bobUpdated.days).toBe(11);

    const aliceParentUpdated = upserts.find((t) => t.player_id === 100 && t.tenure_index === 1)!;
    expect(aliceParentUpdated.next_end_value).toBe(3000);
    expect(aliceParentUpdated.trade_alpha).toBe(-500); // 2500 - 3000

    const carolClosed = upserts.find((t) => t.player_id === 200 && t.tenure_index === 1)!;
    expect(carolClosed.is_direct_trade).toBe(true);
    expect(carolClosed.next_owner).toBe('dave');
    expect(carolClosed.next_end_value).toBe(3100);
    expect(carolClosed.trade_alpha).toBe(100); // 3200 - 3100

    const daveOpened = upserts.find((t) => t.player_id === 200 && t.tenure_index === 2)!;
    expect(daveOpened.start_snapshot_id).toBe(21);
    expect(daveOpened.start_value).toBe(3100);
    expect(daveOpened.snapshots_count).toBe(1);

    const waiverOpened = upserts.find((t) => t.player_id === 300 && t.tenure_index === 2)!;
    expect(waiverOpened.owner).toBe('alice');
    expect(waiverOpened.is_direct_trade).toBe(false);
    expect(waiverOpened.start_value).toBe(900);
  });
});

describe('Sleeper trade builder & pick resolution repricing', () => {
  it('builds a player+pick trade record and resolves the future pick once the rookie draft completes', () => {
    const rec = buildSleeperTradeRecord({
      tx: {
        transaction_id: 'tx-999',
        type: 'trade',
        status: 'complete',
        roster_ids: [1, 2],
        adds: { '4983': 2 },
        drops: { '4983': 1 },
        draft_picks: [
          { season: '2027', round: 1, roster_id: 2, previous_owner_id: 2, owner_id: 1 },
        ],
        status_updated: Date.parse('2026-12-10T18:00:00Z'),
        leg: 14,
      },
      leagueId: 2,
      season: 2026,
      week: 14,
      rosterMetaById: new Map([
        [1, { roster_id: 1, owner: 'alice', team_name: 'Alice FC' }],
        [2, { roster_id: 2, owner: 'bob', team_name: 'Bob FC' }],
      ]),
      playerMetaBySleeperId: new Map([
        ['4983', { playerId: 6110, sleeperId: '4983', name: 'DJ Moore', position: 'WR' }],
      ]),
      valueAtTradeBySleeperId: new Map([
        ['4983', 2000],
        ['FP_2027_1', 3500],
      ]),
      valueNowBySleeperId: new Map([
        ['4983', 2300],
        ['FP_2027_1', 3600],
      ]),
      valueNowByName: new Map([['DJ Moore', 2300]]),
    })!;

    expect(rec.has_picks).toBe(true);
    const alice = rec.sides.find((s) => s.owner === 'alice')!;
    expect(alice.acquired[0].name).toBe('2027 1st');
    expect(alice.acquired[0].valueAtTrade).toBe(3500);
    expect(alice.acquired[0].valueNow).toBe(3600);
    expect(alice.buyAlpha).toBe(100);
    expect(alice.sellAlpha).toBe(-300);
    expect(alice.netAlpha).toBe(-200);

    // After 2027 rookie draft completes, pick resolves automatically to drafted rookie!
    const resolvedPicks = new Map<string, ResolvedDraftPickInfo>([
      [
        draftPickResolutionKey(2027, 1, 'bob'),
        {
          season: 2027,
          round: 1,
          pickInRound: 3,
          pickSlot: '1.03',
          originalOwner: 'bob',
          playerSleeperId: '99999',
          playerName: 'Jeremiah Smith',
          position: 'WR',
        },
      ],
    ]);

    const repriced = repriceSleeperTradeSides({
      sides: rec.sides,
      valueNowBySleeperId: new Map([
        ['4983', 1900],
        ['99999', 6200],
      ]),
      valueNowByName: new Map([
        ['DJ Moore', 1900],
        ['Jeremiah Smith', 6200],
      ]),
      resolvedPicksByKey: resolvedPicks,
    });

    const aliceAfterDraft = repriced.find((s) => s.owner === 'alice')!;
    expect(aliceAfterDraft.acquired[0].name).toBe('2027 1.03 (Jeremiah Smith)');
    expect(aliceAfterDraft.acquired[0].resolvedPlayerName).toBe('Jeremiah Smith');
    expect(aliceAfterDraft.acquired[0].valueNow).toBe(6200);
    expect(aliceAfterDraft.buyAlpha).toBe(2700); // 6200 - 3500
    expect(aliceAfterDraft.sellAlpha).toBe(100); // 2000 - 1900
    expect(aliceAfterDraft.netAlpha).toBe(2800);
  });

  it('skips excluded full-roster-for-FAAB swap transaction IDs during trade ingestion', () => {
    const rosterMetaById = new Map([
      [1, { roster_id: 1, owner: 'dvdtequa', team_name: 'dvdtequa' }],
      [2, { roster_id: 2, owner: 'mikulis', team_name: 'mikulis' }],
    ]);

    for (const txId of ['1334336133080821760', '1334341540276862976']) {
      const rec = buildSleeperTradeRecord({
        tx: {
          transaction_id: txId,
          type: 'trade',
          status: 'complete',
          roster_ids: [1, 2],
          adds: { '4983': 2 },
          drops: { '4983': 1 },
          created: Date.UTC(2026, 2, 2, 23, 26, 42),
        },
        leagueId: 2,
        season: 2026,
        week: 1,
        rosterMetaById,
        playerMetaBySleeperId: new Map(),
        valueAtTradeBySleeperId: new Map([['4983', 2000]]),
        valueNowBySleeperId: new Map([['4983', 2000]]),
        valueNowByName: new Map(),
      });
      expect(rec).toBeNull();
    }
  });
});

describe('Dashboard cache key normalization & tags', () => {
  it('normalizes valid season params and bounds invalid inputs to default', () => {
    expect(normalizeSeasonCacheKey(undefined)).toBe('default');
    expect(normalizeSeasonCacheKey('')).toBe('default');
    expect(normalizeSeasonCacheKey('all')).toBe('all');
    expect(normalizeSeasonCacheKey('ALL')).toBe('all');
    expect(normalizeSeasonCacheKey('2026')).toBe('2026');
    expect(normalizeSeasonCacheKey('2025')).toBe('2025');
    expect(normalizeSeasonCacheKey('invalid;drop')).toBe('default');
  });

  it('includes daily, weekly, and per-tab cache tags in the revalidation allowlist', () => {
    expect(ALLOWED_REVALIDATE_TAGS.has(CACHE_TAGS.ALL)).toBe(true);
    expect(ALLOWED_REVALIDATE_TAGS.has(CACHE_TAGS.DAILY)).toBe(true);
    expect(ALLOWED_REVALIDATE_TAGS.has(CACHE_TAGS.WEEKLY)).toBe(true);
    expect(ALLOWED_REVALIDATE_TAGS.has(CACHE_TAGS.CHESSIE)).toBe(true);
    expect(ALLOWED_REVALIDATE_TAGS.has('arbitrary-untrusted-tag')).toBe(false);
  });
});
