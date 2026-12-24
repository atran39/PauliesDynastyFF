import { describe, expect, it, vi } from 'vitest';
import {
  buildFetchHeaders,
  evaluateIngestionHealth,
  STALE_SNAPSHOT_THRESHOLD_HOURS,
} from '../src/lib/health';
import { sendIngestionFailureAlert } from '../src/lib/ingest';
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
