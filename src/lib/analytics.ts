import type {
  AttributionMatchedTrade,
  AttributionMoveAsset,
  AttributionMoveDayDetail,
  CombinedTradeAlphaLeader,
  CumulativeAttributionPoint,
  DailyAttributionRow,
  DailySeriesPoint,
  FantasyCalcApiResponse,
  FullTradeLeader,
  LinearRegressionResult,
  PlayerInfo,
  PlayerTenureRow,
  ShipOfTheseusReport,
  SleeperPlayerProductionRow,
  SleeperTradeRecord,
  TeamAttributionSummary,
  TeamHistoryPoint,
  TeamPositionProductionSummary,
  TeamSnapshot,
  TeamTurnoverSummary,
  TradeAlphaLeader,
  TurnoverPlayerItem,
  TurnoverTrajectoryPoint,
  WaiverPlayer,
} from './types';

export type ValueMetric = 'dynasty' | 'redraft';
export type NormalizationMode = 'raw' | 'mean' | 'median' | 'relative_index' | 'delta';

/**
 * Deduplicate team snapshots to the latest complete snapshot per UTC date.
 */
export function buildDailyTeamSeries(
  rows: TeamHistoryPoint[],
  metric: ValueMetric = 'dynasty'
): DailySeriesPoint[] {
  // Group by snapshot_date, keeping the highest snapshot_id per date
  const latestSnapByDate = new Map<string, number>();
  for (const row of rows) {
    const prev = latestSnapByDate.get(row.snapshot_date);
    if (prev === undefined || row.snapshot_id > prev) {
      latestSnapByDate.set(row.snapshot_date, row.snapshot_id);
    }
  }

  const byDate = new Map<string, DailySeriesPoint>();
  for (const row of rows) {
    if (latestSnapByDate.get(row.snapshot_date) !== row.snapshot_id) continue;
    let point = byDate.get(row.snapshot_date);
    if (!point) {
      point = { date: row.snapshot_date, leagueId: row.league_id, values: {} };
      byDate.set(row.snapshot_date, point);
    }
    point.values[row.owner] =
      metric === 'dynasty' ? row.dynasty_overall_value : row.redraft_overall_value;
  }

  return [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date));
}

function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0
    ? (sorted[mid - 1] + sorted[mid]) / 2
    : sorted[mid];
}

/**
 * Transform daily value series into raw, mean-normalized (benchmark=100),
 * median-normalized (benchmark=100), rebased relative value index (start=100),
 * or value delta from the first date in the window.
 */
export function transformTeamSeries(
  series: DailySeriesPoint[],
  mode: NormalizationMode
): Array<Record<string, string | number>> {
  if (series.length === 0) return [];

  if (mode === 'raw') {
    return series.map((pt) => ({ date: pt.date, ...pt.values }));
  }

  if (mode === 'delta') {
    const baseline = series[0].values;
    return series.map((pt) => {
      const row: Record<string, string | number> = { date: pt.date };
      for (const [owner, val] of Object.entries(pt.values)) {
        const base = baseline[owner];
        if (base !== undefined) {
          row[owner] = Math.round(val - base);
        }
      }
      return row;
    });
  }

  // Compute daily mean or median normalized series first
  const normalized = series.map((pt) => {
    const vals = Object.values(pt.values);
    const benchmark =
      mode === 'median'
        ? median(vals)
        : vals.reduce((acc, v) => acc + v, 0) / Math.max(vals.length, 1);

    const out: Record<string, number> = {};
    for (const [owner, val] of Object.entries(pt.values)) {
      out[owner] = benchmark > 0 ? Number(((val / benchmark) * 100).toFixed(2)) : 100;
    }
    return { date: pt.date, values: out };
  });

  if (mode === 'mean' || mode === 'median') {
    return normalized.map((pt) => ({ date: pt.date, ...pt.values }));
  }

  // relative_index: rebase each team's mean-normalized value so first date = 100
  const firstNorm = normalized[0].values;
  return normalized.map((pt) => {
    const row: Record<string, string | number> = { date: pt.date };
    for (const [owner, val] of Object.entries(pt.values)) {
      const base = firstNorm[owner];
      row[owner] = base && base > 0 ? Number(((val / base) * 100).toFixed(2)) : 100;
    }
    return row;
  });
}

export interface SnapshotTeamAssets {
  owner: string;
  reportedValue: number;
  assets: Map<string, number>; // key: `${playerId}#${occurrence}` -> dynastyValue
}

/**
 * Exact reconciliation of dynasty value change between two consecutive snapshots
 * into retained asset repricing vs. net roster moves (additions + departures).
 */
export function computeAttributionStep(
  previousTeams: Map<string, SnapshotTeamAssets>,
  currentTeams: Map<string, SnapshotTeamAssets>
): Array<{
  owner: string;
  retained_asset_repricing: number;
  additions_value: number;
  departures_value: number;
  net_roster_change: number;
  reported_value_change: number;
}> {
  const owners = [...new Set([...previousTeams.keys(), ...currentTeams.keys()])].sort();
  return owners.map((owner) => {
    const prev = previousTeams.get(owner) ?? {
      owner,
      reportedValue: 0,
      assets: new Map<string, number>(),
    };
    const curr = currentTeams.get(owner) ?? {
      owner,
      reportedValue: 0,
      assets: new Map<string, number>(),
    };

    let retainedRepricing = 0;
    let additionsValue = 0;
    let departuresValue = 0;

    for (const [assetKey, currVal] of curr.assets.entries()) {
      const prevVal = prev.assets.get(assetKey);
      if (prevVal !== undefined) {
        retainedRepricing += currVal - prevVal;
      } else {
        additionsValue += currVal;
      }
    }

    for (const [assetKey, prevVal] of prev.assets.entries()) {
      if (!curr.assets.has(assetKey)) {
        departuresValue -= prevVal;
      }
    }

    const netRosterChange = additionsValue + departuresValue;
    const reportedValueChange = curr.reportedValue - prev.reportedValue;

    return {
      owner,
      retained_asset_repricing: Math.round(retainedRepricing),
      additions_value: Math.round(additionsValue),
      departures_value: Math.round(departuresValue),
      net_roster_change: Math.round(netRosterChange),
      reported_value_change: Math.round(reportedValueChange),
    };
  });
}

/**
 * Identify paired league-wide FantasyCalc pick-feed drop/restore glitch snapshot
 * pairs (where >= 10 teams simultaneously lose all upcoming picks and regain
 * them within 14 days with zero opposite-side movement).
 */
export function findSystemPickGlitchPairs(
  rows: DailyAttributionRow[]
): Array<{ dropSnapshotId: number; restoreSnapshotId: number }> {
  const bySnap = new Map<
    number,
    {
      snapshotId: number;
      date: string;
      onlyAddTeams: number;
      onlyDepTeams: number;
      sumAdd: number;
      sumDep: number;
    }
  >();

  for (const r of rows) {
    let entry = bySnap.get(r.snapshot_id);
    if (!entry) {
      entry = {
        snapshotId: r.snapshot_id,
        date: r.snapshot_date,
        onlyAddTeams: 0,
        onlyDepTeams: 0,
        sumAdd: 0,
        sumDep: 0,
      };
      bySnap.set(r.snapshot_id, entry);
    }
    if (r.additions_value > 0 && r.departures_value === 0) entry.onlyAddTeams += 1;
    if (r.departures_value < 0 && r.additions_value === 0) entry.onlyDepTeams += 1;
    entry.sumAdd += r.additions_value;
    entry.sumDep += r.departures_value;
  }

  const ordered = [...bySnap.values()].sort(
    (a, b) => a.date.localeCompare(b.date) || a.snapshotId - b.snapshotId
  );

  const pairs: Array<{ dropSnapshotId: number; restoreSnapshotId: number }> = [];
  let pendingDrop: { snapshotId: number; ms: number } | null = null;

  for (const s of ordered) {
    const ms = Date.parse(`${s.date}T00:00:00Z`);
    const isMassPickDrop = s.onlyDepTeams >= 10 && s.sumAdd === 0 && s.sumDep <= -30000;
    const isMassPickAdd = s.onlyAddTeams >= 10 && s.sumDep === 0 && s.sumAdd >= 30000;

    if (isMassPickDrop) {
      pendingDrop = { snapshotId: s.snapshotId, ms };
    } else if (
      isMassPickAdd &&
      pendingDrop !== null &&
      ms - pendingDrop.ms <= 14 * 86_400_000
    ) {
      pairs.push({
        dropSnapshotId: pendingDrop.snapshotId,
        restoreSnapshotId: s.snapshotId,
      });
      pendingDrop = null;
    } else if (pendingDrop !== null && ms - pendingDrop.ms > 14 * 86_400_000) {
      pendingDrop = null;
    }
  }

  return pairs;
}

/**
 * Neutralize paired league-wide FantasyCalc pick-feed glitches so phantom
 * pick drops/restores do not distort Assets Added/Departed, shift held-pick
 * appreciation into fake Net Roster Moves, or draw -15k cliffs on charts.
 * Preserves the exact identity `repricing + net_roster_change === reported_value_change`
 * and exact cumulative team value change across every glitch window.
 */
export function normalizeAttributionRows(
  rows: DailyAttributionRow[]
): DailyAttributionRow[] {
  const pairs = findSystemPickGlitchPairs(rows);
  if (pairs.length === 0) return rows;

  const dropToRestore = new Map<number, number>();
  const restoreToDrop = new Map<number, number>();
  for (const p of pairs) {
    dropToRestore.set(p.dropSnapshotId, p.restoreSnapshotId);
    restoreToDrop.set(p.restoreSnapshotId, p.dropSnapshotId);
  }

  const dropRowByOwnerSnap = new Map<string, DailyAttributionRow>();
  for (const r of rows) {
    if (dropToRestore.has(r.snapshot_id)) {
      dropRowByOwnerSnap.set(`${r.owner}:${r.snapshot_id}`, r);
    }
  }

  return rows.map((r) => {
    if (dropToRestore.has(r.snapshot_id)) {
      return {
        ...r,
        retained_asset_repricing: 0,
        additions_value: 0,
        departures_value: 0,
        net_roster_change: 0,
        reported_value_change: 0,
      };
    }
    const matchingDropId = restoreToDrop.get(r.snapshot_id);
    if (matchingDropId !== undefined) {
      const dropRow = dropRowByOwnerSnap.get(`${r.owner}:${matchingDropId}`);
      const netTwoStepDelta =
        (dropRow?.reported_value_change ?? 0) + r.reported_value_change;
      return {
        ...r,
        retained_asset_repricing: netTwoStepDelta,
        additions_value: 0,
        departures_value: 0,
        net_roster_change: 0,
        reported_value_change: netTwoStepDelta,
      };
    }
    return r;
  });
}

/**
 * Summarize daily attribution rows per team and build cumulative series per team.
 * Automatically normalizes paired league-wide FantasyCalc pick-feed glitches.
 */
export function summarizeAttribution(rows: DailyAttributionRow[]): {
  summaries: TeamAttributionSummary[];
  cumulativeByOwner: Record<string, CumulativeAttributionPoint[]>;
} {
  const normalized = normalizeAttributionRows(rows);
  const sorted = [...normalized].sort(
    (a, b) => a.snapshot_date.localeCompare(b.snapshot_date) || a.snapshot_id - b.snapshot_id
  );
  const totals = new Map<string, TeamAttributionSummary>();
  const cumulativeByOwner: Record<string, CumulativeAttributionPoint[]> = {};

  for (const row of sorted) {
    let acc = totals.get(row.owner);
    if (!acc) {
      acc = {
        owner: row.owner,
        repricing: 0,
        additions: 0,
        departures: 0,
        netRosterChange: 0,
        totalValueChange: 0,
      };
      totals.set(row.owner, acc);
    }

    acc.repricing += row.retained_asset_repricing;
    acc.additions += row.additions_value;
    acc.departures += row.departures_value;
    acc.netRosterChange += row.net_roster_change;
    acc.totalValueChange += row.reported_value_change;

    if (!cumulativeByOwner[row.owner]) {
      cumulativeByOwner[row.owner] = [];
    }
    cumulativeByOwner[row.owner].push({
      date: row.snapshot_date,
      repricing: acc.repricing,
      netRosterChange: acc.netRosterChange,
      totalValueChange: acc.totalValueChange,
    });
  }

  const summaries = [...totals.values()].sort(
    (a, b) => b.totalValueChange - a.totalValueChange
  );

  return { summaries, cumulativeByOwner };
}

export interface AttributionArchetype {
  id: 'outperformer' | 'resilient_core' | 'deal_maker' | 'headwind';
  label: string;
  description: string;
}

export interface AttributionBenchmarks {
  avgRepricing: number;
  avgNetRosterChange: number;
  avgTotalValueChange: number;
}

/**
 * Compute league-average attribution benchmarks so managers can be evaluated
 * relative to league-wide aging decay and annual draft-pick injections.
 */
export function computeAttributionBenchmarks(
  summaries: TeamAttributionSummary[]
): AttributionBenchmarks {
  if (summaries.length === 0) {
    return { avgRepricing: 0, avgNetRosterChange: 0, avgTotalValueChange: 0 };
  }
  const n = summaries.length;
  return {
    avgRepricing: Math.round(
      summaries.reduce((acc, s) => acc + s.repricing, 0) / n
    ),
    avgNetRosterChange: Math.round(
      summaries.reduce((acc, s) => acc + s.netRosterChange, 0) / n
    ),
    avgTotalValueChange: Math.round(
      summaries.reduce((acc, s) => acc + s.totalValueChange, 0) / n
    ),
  };
}

/**
 * Classify how a manager performed relative to the league average on
 * held-asset repricing vs. net roster moves.
 */
export function classifyAttributionArchetype(
  repricing: number,
  netRosterChange: number,
  benchmarks: AttributionBenchmarks = {
    avgRepricing: 0,
    avgNetRosterChange: 0,
    avgTotalValueChange: 0,
  }
): AttributionArchetype {
  const relRepricing = repricing - benchmarks.avgRepricing;
  const relMoves = netRosterChange - benchmarks.avgNetRosterChange;

  if (relRepricing >= 0 && relMoves >= 0) {
    return {
      id: 'outperformer',
      label: 'All-Around Winner',
      description:
        'Beat the league average on both held-player appreciation and net roster moves.',
    };
  }
  if (relRepricing >= 0 && relMoves < 0) {
    return {
      id: 'resilient_core',
      label: 'Resilient Core',
      description:
        'Held players outperformed the league market, carrying value despite quieter or lighter move gains.',
    };
  }
  if (relRepricing < 0 && relMoves >= 0) {
    return {
      id: 'deal_maker',
      label: 'Deal Maker',
      description:
        'Beat the league average through trades, waivers, and draft capital to offset heavier roster depreciation.',
    };
  }
  return {
    id: 'headwind',
    label: 'Lagged Field',
    description:
      'Trailed the league average on both held-asset repricing and net roster moves over this window.',
  };
}

/**
 * Identify league-wide FantasyCalc pick-feed drop/restore glitch snapshot IDs
 * (where >= 10 teams simultaneously lose all upcoming picks and regain them
 * within 14 days with zero opposite-side movement). Standalone league-wide
 * annual pick grants (with no preceding drop glitch) are NOT marked as glitches.
 */
export function findSystemPickGlitchSnapshotIds(
  rows: DailyAttributionRow[]
): Set<number> {
  const glitchIds = new Set<number>();
  for (const p of findSystemPickGlitchPairs(rows)) {
    glitchIds.add(p.dropSnapshotId);
    glitchIds.add(p.restoreSnapshotId);
  }
  return glitchIds;
}

/**
 * Identify standalone league-wide annual future pick allocation snapshot IDs
 * (where >= 10 teams simultaneously receive new future draft picks without a
 * preceding pick-feed drop glitch).
 */
export function findPickAllocationSnapshotIds(
  rows: DailyAttributionRow[]
): Set<number> {
  const glitchIds = findSystemPickGlitchSnapshotIds(rows);
  const bySnap = new Map<
    number,
    { onlyAddTeams: number; sumAdd: number; sumDep: number }
  >();

  for (const r of rows) {
    if (glitchIds.has(r.snapshot_id)) continue;
    let entry = bySnap.get(r.snapshot_id);
    if (!entry) {
      entry = { onlyAddTeams: 0, sumAdd: 0, sumDep: 0 };
      bySnap.set(r.snapshot_id, entry);
    }
    if (r.additions_value > 0 && r.departures_value === 0) entry.onlyAddTeams += 1;
    entry.sumAdd += r.additions_value;
    entry.sumDep += r.departures_value;
  }

  const allocIds = new Set<number>();
  for (const [snapId, s] of bySnap.entries()) {
    if (s.onlyAddTeams >= 10 && s.sumDep === 0 && s.sumAdd >= 30000) {
      allocIds.add(snapId);
    }
  }
  return allocIds;
}

/**
 * Return the largest single-day roster move events (by absolute net roster change)
 * for a given owner, filtering out quiet days, league-wide pick-feed glitches,
 * and verified single-team 1-day feed blips.
 */
export function getTopRosterMoveDays(
  rows: DailyAttributionRow[],
  owner: string,
  limit = 6,
  moveDetails?: Record<string, AttributionMoveDayDetail>
): DailyAttributionRow[] {
  const glitchIds = findSystemPickGlitchSnapshotIds(rows);
  return rows
    .filter(
      (r) =>
        r.owner === owner &&
        !glitchIds.has(r.snapshot_id) &&
        !moveDetails?.[`${r.owner}:${r.snapshot_id}`]?.isFeedBlip &&
        (r.additions_value !== 0 || r.departures_value !== 0 || r.net_roster_change !== 0)
    )
    .sort((a, b) => Math.abs(b.net_roster_change) - Math.abs(a.net_roster_change))
    .slice(0, limit);
}

export interface AttributionSnapshotAssetInput {
  snapshot_id: number;
  owner: string;
  player_id: number;
  occurrence: number;
  dynasty_value: number;
  name: string;
  position: string;
  nfl_team: string | null;
}

export interface AttributionTenureInput {
  owner: string;
  start_snapshot_id: number;
  end_snapshot_id: number;
  start_value: number;
  end_value: number;
  name: string;
  position: string;
  nfl_team: string | null;
}

export interface AttributionDraftInput {
  draft_id: string;
  season: number;
  rounds: number;
  start_date: string | null;
  picks: Array<{
    owner: string;
    round: number;
    draft_slot: number;
    player_name: string;
    position: string;
  }>;
}

export interface AttributionSleeperTxInput {
  transaction_id: string;
  type: 'waiver' | 'free_agent' | 'commissioner' | string;
  tx_date: string;
  owner: string;
  added: Array<{ name: string; position: string; nflTeam: string | null }>;
  dropped: Array<{ name: string; position: string; nflTeam: string | null }>;
}

function normalizeAssetName(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]/g, '');
}

function formatTradeAssetLabel(asset: SleeperTradeRecord['sides'][number]['acquired'][number], owner: string): string {
  if (asset.kind === 'pick' && asset.originalOwner && asset.originalOwner.toLowerCase() !== owner.toLowerCase()) {
    // Only append "(via @...)" if the pick name doesn't already mention the owner or resolved player
    if (!asset.name.includes('(')) {
      return `${asset.name} (via @${asset.originalOwner})`;
    }
  }
  return asset.name;
}

/**
 * Diff snapshot asset lists (and fall back cleanly to `player_tenures`,
 * `sleeper_trades`, and `sleeper_draft_picks` when older snapshots were compacted)
 * so the Attribution tab explains the exact players and draft picks behind every
 * big single-day move swing.
 */
export function buildAttributionMoveDetails(params: {
  moveDays: DailyAttributionRow[];
  prevSnapshotByCurrId: Map<number, { id: number; snapshot_date: string }>;
  snapshotAssets: AttributionSnapshotAssetInput[];
  trades: SleeperTradeRecord[];
  tenures?: AttributionTenureInput[];
  drafts?: AttributionDraftInput[];
  waiverTransactions?: AttributionSleeperTxInput[];
  pickAllocationSnapshotIds?: Set<number>;
}): Record<string, AttributionMoveDayDetail> {
  const {
    moveDays,
    prevSnapshotByCurrId,
    snapshotAssets,
    trades,
    tenures = [],
    drafts = [],
    waiverTransactions = [],
    pickAllocationSnapshotIds = new Set<number>(),
  } = params;

  // Index assets by `${snapshot_id}:${owner}` -> Map<`${player_id}#${occurrence}`, AttributionMoveAsset>
  const assetsBySnapOwner = new Map<string, Map<string, AttributionMoveAsset>>();
  for (const a of snapshotAssets) {
    const bucketKey = `${a.snapshot_id}:${a.owner}`;
    let map = assetsBySnapOwner.get(bucketKey);
    if (!map) {
      map = new Map<string, AttributionMoveAsset>();
      assetsBySnapOwner.set(bucketKey, map);
    }
    const pos = a.position || '—';
    map.set(`${a.player_id}#${a.occurrence}`, {
      name: a.name,
      position: pos,
      nflTeam: a.nfl_team ?? null,
      value: Math.round(Number(a.dynasty_value ?? 0)),
      isPick: pos.toUpperCase() === 'PICK',
    });
  }

  // Index player tenures by start_snapshot_id and end_snapshot_id for compacted snapshots
  const tenureStartsByKey = new Map<string, AttributionMoveAsset[]>();
  const tenureEndsByKey = new Map<string, AttributionMoveAsset[]>();
  for (const t of tenures) {
    const startKey = `${t.start_snapshot_id}:${t.owner}`;
    const startList = tenureStartsByKey.get(startKey) ?? [];
    const pos = t.position || '—';
    startList.push({
      name: t.name,
      position: pos,
      nflTeam: t.nfl_team ?? null,
      value: Math.round(Number(t.start_value ?? 0)),
      isPick: pos.toUpperCase() === 'PICK',
    });
    tenureStartsByKey.set(startKey, startList);

    const endKey = `${t.end_snapshot_id}:${t.owner}`;
    const endList = tenureEndsByKey.get(endKey) ?? [];
    endList.push({
      name: t.name,
      position: pos,
      nflTeam: t.nfl_team ?? null,
      value: Math.round(Number(t.end_value ?? 0)),
      isPick: pos.toUpperCase() === 'PICK',
    });
    tenureEndsByKey.set(endKey, endList);
  }

  // Sort moveDays chronologically so consumed trades/waivers attribute cleanly to the first matching snapshot
  const orderedMoveDays = [...moveDays].sort(
    (a, b) => a.snapshot_date.localeCompare(b.snapshot_date) || a.snapshot_id - b.snapshot_id
  );

  // Group completed Sleeper waiver / free-agent transactions by owner (chronological)
  const waiversByOwner = new Map<string, AttributionSleeperTxInput[]>();
  for (const tx of [...waiverTransactions].sort((a, b) => a.tx_date.localeCompare(b.tx_date))) {
    const list = waiversByOwner.get(tx.owner) ?? [];
    list.push(tx);
    waiversByOwner.set(tx.owner, list);
  }

  // Sort trades chronologically for deterministic consumption
  const orderedTrades = [...trades].sort((a, b) => a.trade_date.localeCompare(b.trade_date));

  const consumedTradesByOwner = new Map<string, Set<string>>();
  const consumedWaiversByOwner = new Map<string, Set<string>>();

  const result: Record<string, AttributionMoveDayDetail> = {};

  for (const day of orderedMoveDays) {
    const key = `${day.owner}:${day.snapshot_id}`;
    if (result[key]) continue;

    let consumedTrades = consumedTradesByOwner.get(day.owner);
    if (!consumedTrades) {
      consumedTrades = new Set<string>();
      consumedTradesByOwner.set(day.owner, consumedTrades);
    }
    let consumedWaivers = consumedWaiversByOwner.get(day.owner);
    if (!consumedWaivers) {
      consumedWaivers = new Set<string>();
      consumedWaiversByOwner.set(day.owner, consumedWaivers);
    }

    const prevSnap = prevSnapshotByCurrId.get(day.snapshot_id) ?? null;
    const prevDate = prevSnap?.snapshot_date ?? null;
    const snapMs = Date.parse(`${day.snapshot_date}T00:00:00Z`);
    const currAssets = assetsBySnapOwner.get(`${day.snapshot_id}:${day.owner}`);
    const prevAssets = prevSnap
      ? assetsBySnapOwner.get(`${prevSnap.id}:${day.owner}`)
      : undefined;

    // 1. Reconstruct raw roster added/departed from snapshot diff (preferred) or player_tenures fallback
    let added: AttributionMoveAsset[] = [];
    let departed: AttributionMoveAsset[] = [];

    if (currAssets && prevAssets) {
      for (const [assetKey, asset] of currAssets.entries()) {
        if (!prevAssets.has(assetKey)) {
          added.push(asset);
        }
      }
      for (const [assetKey, asset] of prevAssets.entries()) {
        if (!currAssets.has(assetKey)) {
          departed.push(asset);
        }
      }
    } else {
      added = [...(tenureStartsByKey.get(`${day.snapshot_id}:${day.owner}`) ?? [])];
      if (prevSnap) {
        departed = [...(tenureEndsByKey.get(`${prevSnap.id}:${day.owner}`) ?? [])];
      }
    }

    added.sort((a, b) => b.value - a.value || a.name.localeCompare(b.name));
    departed.sort((a, b) => b.value - a.value || a.name.localeCompare(b.name));

    const addedNames = new Set(added.map((a) => normalizeAssetName(a.name)));
    const departedNames = new Set(departed.map((a) => normalizeAssetName(a.name)));

    const isPickAllocationCandidate =
      pickAllocationSnapshotIds.has(day.snapshot_id) &&
      day.additions_value > 0 &&
      day.departures_value === 0;

    // 2. Match Sleeper trades involving this owner (handles up to 3-day FantasyCalc roster-cache lag)
    const matchedTrades: AttributionMatchedTrade[] = [];
    for (const tr of orderedTrades) {
      if (consumedTrades.has(tr.transaction_id)) continue;
      const ownerSide = tr.sides.find((s) => s.owner === day.owner);
      if (!ownerSide) continue;

      const trDate = tr.trade_date;
      const trMs = Date.parse(`${trDate}T00:00:00Z`);
      const daysSinceTrade = (snapMs - trMs) / 86_400_000;
      if (daysSinceTrade < 0) continue;

      const strictlyInWindow =
        prevDate !== null
          ? trDate > prevDate && trDate <= day.snapshot_date
          : trDate === day.snapshot_date;
      const laggedInWindow = !strictlyInWindow && daysSinceTrade <= 3;
      if (!strictlyInWindow && !laggedInWindow) continue;

      const receivedAssets: AttributionMoveAsset[] = ownerSide.acquired
        .map((a) => ({
          name: formatTradeAssetLabel(a, day.owner),
          position: a.kind === 'pick' ? 'PICK' : a.position || '—',
          nflTeam: null,
          value: Math.round(Number(a.valueAtTrade ?? 0)),
          isPick: a.kind === 'pick',
        }))
        .sort((a, b) => b.value - a.value || a.name.localeCompare(b.name));

      const sentAssets: AttributionMoveAsset[] = ownerSide.sent
        .map((a) => ({
          name: formatTradeAssetLabel(a, day.owner),
          position: a.kind === 'pick' ? 'PICK' : a.position || '—',
          nflTeam: null,
          value: Math.round(Number(a.valueAtTrade ?? 0)),
          isPick: a.kind === 'pick',
        }))
        .sort((a, b) => b.value - a.value || a.name.localeCompare(b.name));

      const receivedNames = receivedAssets.map((a) => a.name);
      const sentNames = sentAssets.map((a) => a.name);

      const hasAssetOverlap =
        ownerSide.acquired.some((a) => addedNames.has(normalizeAssetName(a.name))) ||
        ownerSide.sent.some((a) => departedNames.has(normalizeAssetName(a.name)));

      // Check whether this unconsumed lagged trade's values explain this compacted move day
      const recVal = ownerSide.acquiredAtTrade || receivedAssets.reduce((s, a) => s + a.value, 0);
      const sentVal = ownerSide.sentAtTrade || sentAssets.reduce((s, a) => s + a.value, 0);
      const absDep = Math.abs(day.departures_value);
      const hasStrongValueMatch =
        (!currAssets || !prevAssets) &&
        !isPickAllocationCandidate &&
        day.additions_value > 0 &&
        absDep > 0 &&
        recVal > 0 &&
        sentVal > 0 &&
        Math.abs(day.additions_value - recVal) <= Math.max(350, recVal * 0.2) &&
        Math.abs(absDep - sentVal) <= Math.max(350, sentVal * 0.2);

      if (laggedInWindow && !hasAssetOverlap && !hasStrongValueMatch) continue;

      consumedTrades.add(tr.transaction_id);
      matchedTrades.push({
        transactionId: tr.transaction_id,
        tradeDate: tr.trade_date,
        partners: tr.sides
          .filter((s) => s.owner !== day.owner)
          .map((s) => s.owner),
        received: receivedNames,
        sent: sentNames,
        receivedAssets,
        sentAssets,
      });
    }

    // Ensure trade picks & players are represented in `added`/`departed` even when roster_assets was compacted
    if (matchedTrades.length > 0) {
      for (const mt of matchedTrades) {
        for (const ra of mt.receivedAssets ?? []) {
          const norm = normalizeAssetName(ra.name);
          if (!addedNames.has(norm)) {
            added.push(ra);
            addedNames.add(norm);
          }
        }
        for (const sa of mt.sentAssets ?? []) {
          const norm = normalizeAssetName(sa.name);
          if (!departedNames.has(norm)) {
            departed.push(sa);
            departedNames.add(norm);
          }
        }
      }
      added.sort((a, b) => b.value - a.value || a.name.localeCompare(b.name));
      departed.sort((a, b) => b.value - a.value || a.name.localeCompare(b.name));
    }

    // 2b. Enrich compacted snapshots with ground-truth Sleeper waiver & free-agent transactions
    // Only consume waivers when the day has unexplained additions/departures beyond matched trades
    if (!currAssets || !prevAssets) {
      const tradeRecSum = matchedTrades.reduce(
        (sum, mt) => sum + (mt.receivedAssets ?? []).reduce((s, a) => s + a.value, 0),
        0
      );
      const tradeSentSum = matchedTrades.reduce(
        (sum, mt) => sum + (mt.sentAssets ?? []).reduce((s, a) => s + a.value, 0),
        0
      );
      const needMoreAdds =
        day.additions_value > 0 &&
        (matchedTrades.length === 0 || day.additions_value - tradeRecSum > 75);
      const needMoreDeps =
        day.departures_value < 0 &&
        (matchedTrades.length === 0 || Math.abs(day.departures_value) - tradeSentSum > 75);

      if (needMoreAdds || needMoreDeps) {
        const ownerWaivers = waiversByOwner.get(day.owner) ?? [];
        for (const tx of ownerWaivers) {
          if (consumedWaivers.has(tx.transaction_id)) continue;
          const txMs = Date.parse(`${tx.tx_date}T00:00:00Z`);
          const daysSinceTx = (snapMs - txMs) / 86_400_000;
          if (daysSinceTx < 0) continue;
          const txStrict =
            prevDate !== null
              ? tx.tx_date > prevDate && tx.tx_date <= day.snapshot_date
              : tx.tx_date === day.snapshot_date;
          if (!txStrict && daysSinceTx > 2) continue;

          const dirMatches =
            (needMoreAdds && tx.added.length > 0) ||
            (needMoreDeps && tx.dropped.length > 0);
          if (!dirMatches) continue;

          consumedWaivers.add(tx.transaction_id);

          const addNote =
            tx.type === 'waiver'
              ? 'Waiver claim'
              : tx.type === 'commissioner'
                ? 'Commish move'
                : 'Free agent add';

          for (const a of tx.added) {
            const norm = normalizeAssetName(a.name);
            if (!addedNames.has(norm)) {
              added.push({
                name: a.name,
                position: a.position || '—',
                nflTeam: a.nflTeam ?? null,
                value: 0,
                isPick: false,
                note: addNote,
              });
              addedNames.add(norm);
            }
          }
          for (const d of tx.dropped) {
            const norm = normalizeAssetName(d.name);
            if (!departedNames.has(norm)) {
              departed.push({
                name: d.name,
                position: d.position || '—',
                nflTeam: d.nflTeam ?? null,
                value: 0,
                isPick: false,
                note: 'Dropped',
              });
              departedNames.add(norm);
            }
          }
        }
      }

      // If exactly one non-trade asset was added/departed with value 0, infer its value from the day total
      if (matchedTrades.length === 0) {
        if (added.length === 1 && added[0].value === 0 && day.additions_value > 0) {
          added[0] = { ...added[0], value: Math.round(day.additions_value) };
        }
        if (departed.length === 1 && departed[0].value === 0 && day.departures_value < 0) {
          departed[0] = { ...departed[0], value: Math.round(Math.abs(day.departures_value)) };
        }
      }

      added.sort((a, b) => b.value - a.value || a.name.localeCompare(b.name));
      departed.sort((a, b) => b.value - a.value || a.name.localeCompare(b.name));
    }

    // 3. Detect & enrich Rookie Draft days (attach pick slots to drafted rookies & list spent picks)
    let matchedDraft: AttributionDraftInput | null = null;
    if (day.additions_value > 0 && day.departures_value < 0 && drafts.length > 0) {
      const snapMs = Date.parse(`${day.snapshot_date}T00:00:00Z`);
      const prevMs = prevDate ? Date.parse(`${prevDate}T00:00:00Z`) : snapMs - 14 * 86_400_000;
      matchedDraft =
        drafts.find((d) => {
          if (!d.start_date || d.rounds > 6) return false;
          const dMs = Date.parse(`${d.start_date}T00:00:00Z`);
          return dMs >= prevMs - 7 * 86_400_000 && dMs <= snapMs;
        }) ?? null;
    }

    let summaryNote: string | null = null;
    const isPickAllocation =
      pickAllocationSnapshotIds.has(day.snapshot_id) &&
      matchedTrades.length === 0 &&
      day.additions_value > 0 &&
      day.departures_value === 0;

    if (isPickAllocation) {
      summaryNote = 'League-wide annual future rookie draft picks issued to every roster';
      if (added.length === 0) {
        const nextPickYear = Number(day.snapshot_date.slice(0, 4)) + 3;
        added.push({
          name: `${nextPickYear} Rookie Picks (1st–4th Rd)`,
          position: 'PICK',
          nflTeam: null,
          value: Math.round(day.additions_value),
          isPick: true,
          note: 'Annual league pick grant',
        });
      }
    } else if (matchedDraft) {
      const ownerPicks = matchedDraft.picks.filter(
        (p) => p.owner.toLowerCase() === day.owner.toLowerCase()
      );
      if (ownerPicks.length > 0) {
        summaryNote = `${matchedDraft.season} Rookie Draft (${ownerPicks.length} pick${
          ownerPicks.length === 1 ? '' : 's'
        } made)`;
        // Annotate drafted players in `added` with their exact draft slot (e.g. "Drafted 1.08")
        const slotByNormName = new Map<string, string>();
        for (const p of ownerPicks) {
          const slot = `${p.round}.${String(p.draft_slot).padStart(2, '0')}`;
          slotByNormName.set(normalizeAssetName(p.player_name), slot);
        }
        added = added.map((a) => {
          const slot = slotByNormName.get(normalizeAssetName(a.name));
          return slot ? { ...a, note: `Drafted ${slot}` } : a;
        });

        // If departed picks weren't captured due to compacted snapshot, reconstruct spent draft picks
        const hasDepartedPicks = departed.some((d) => d.isPick || d.position.toUpperCase() === 'PICK');
        if (!hasDepartedPicks) {
          const prevPickLookup = new Map<string, number>();
          if (prevAssets) {
            for (const pa of prevAssets.values()) {
              if (pa.isPick || pa.position.toUpperCase() === 'PICK') {
                prevPickLookup.set(normalizeAssetName(pa.name), pa.value);
              }
            }
          }
          for (const p of ownerPicks) {
            const slot = `${p.round}.${String(p.draft_slot).padStart(2, '0')}`;
            const pickLabel = `${matchedDraft.season} Pick ${slot}`;
            const val = prevPickLookup.get(normalizeAssetName(pickLabel)) ?? 0;
            departed.push({
              name: pickLabel,
              position: 'PICK',
              nflTeam: null,
              value: val,
              isPick: true,
              note: `Used on ${p.player_name}`,
            });
          }
          departed.sort((a, b) => b.value - a.value || a.name.localeCompare(b.name));
        }
      }
    }

    const hasDepartedPick = departed.some(
      (a) => a.isPick || a.position.toUpperCase() === 'PICK'
    );
    const hasAddedPlayer = added.some(
      (a) => !a.isPick && a.position.toUpperCase() !== 'PICK'
    );

    const hasAdditions = added.length > 0 || day.additions_value > 0;
    const hasDepartures = departed.length > 0 || day.departures_value < 0;

    const kind: AttributionMoveDayDetail['kind'] = isPickAllocation
      ? 'pick_allocation'
      : matchedTrades.length > 0
        ? 'trade'
        : matchedDraft !== null || (hasDepartedPick && hasAddedPlayer)
          ? 'rookie_draft'
          : hasAdditions && !hasDepartures
            ? 'waiver_add'
            : hasDepartures && !hasAdditions
              ? 'drop'
              : 'roster_move';

    result[key] = {
      snapshotId: day.snapshot_id,
      snapshotDate: day.snapshot_date,
      prevSnapshotDate: prevDate,
      owner: day.owner,
      kind,
      summaryNote,
      added,
      departed,
      matchedTrades,
    };
  }

  // 4. Flag verified 1-day single-team FantasyCalc feed blips (unexplained drop >= 400 with 0 matching moves
  // followed immediately within 2 days by a matching unexplained add within ±15% and 0 matching adds)
  const daysByOwner = new Map<string, DailyAttributionRow[]>();
  for (const d of orderedMoveDays) {
    const list = daysByOwner.get(d.owner) ?? [];
    list.push(d);
    daysByOwner.set(d.owner, list);
  }
  for (const [owner, ownerDays] of daysByOwner.entries()) {
    for (let i = 0; i < ownerDays.length - 1; i++) {
      const a = ownerDays[i];
      const b = ownerDays[i + 1];
      const gapDays =
        (Date.parse(`${b.snapshot_date}T00:00:00Z`) - Date.parse(`${a.snapshot_date}T00:00:00Z`)) /
        86_400_000;
      if (gapDays > 2) continue;
      if (a.additions_value !== 0 || a.departures_value > -400) continue;
      if (b.additions_value < 400) continue;
      if (Math.abs(b.additions_value + a.departures_value) > Math.abs(a.departures_value) * 0.15) {
        continue;
      }
      const detA = result[`${owner}:${a.snapshot_id}`];
      const detB = result[`${owner}:${b.snapshot_id}`];
      if (!detA || !detB) continue;
      const aDepExplainedVal = detA.departed.reduce((s, x) => s + x.value, 0);
      const aUnexplained =
        detA.matchedTrades.length === 0 &&
        detA.added.length === 0 &&
        aDepExplainedVal < Math.abs(a.departures_value) * 0.2;
      const bAddUnexplained =
        detB.matchedTrades.length === 0 && detB.added.length === 0;
      if (aUnexplained && bAddUnexplained) {
        detA.isFeedBlip = true;
        detB.isFeedBlip = true;
      }
    }
  }

  return result;
}

/**
 * Aggregate Sell-side, Buy-side (acquired alpha = -trade_alpha), and Combined Net
 * Trade Alpha leaderboards from player tenures marked as direct trades.
 */
export function summarizeTradeAlpha(tenures: PlayerTenureRow[]): {
  leaderboard: TradeAlphaLeader[];
  buyLeaderboard: TradeAlphaLeader[];
  combinedLeaderboard: CombinedTradeAlphaLeader[];
  bestSells: PlayerTenureRow[];
  soldTooEarly: PlayerTenureRow[];
  bestBuys: PlayerTenureRow[];
  boughtHigh: PlayerTenureRow[];
} {
  const directTrades = tenures.filter(
    (t) => t.is_direct_trade && t.trade_alpha !== null && t.next_owner !== null
  );

  const sellsByOwner = new Map<string, number[]>();
  const buysByOwner = new Map<string, number[]>();

  for (const trade of directTrades) {
    const sellAlpha = trade.trade_alpha ?? 0;
    const buyAlpha = -sellAlpha;

    const sellList = sellsByOwner.get(trade.owner) ?? [];
    sellList.push(sellAlpha);
    sellsByOwner.set(trade.owner, sellList);

    if (trade.next_owner) {
      const buyList = buysByOwner.get(trade.next_owner) ?? [];
      buyList.push(buyAlpha);
      buysByOwner.set(trade.next_owner, buyList);
    }
  }

  const toLeaderboard = (map: Map<string, number[]>): TradeAlphaLeader[] =>
    [...map.entries()]
      .map(([owner, alphas]) => {
        const totalAlpha = alphas.reduce((sum, v) => sum + v, 0);
        return {
          owner,
          trades: alphas.length,
          totalAlpha: Math.round(totalAlpha),
          averageAlpha: Math.round(totalAlpha / alphas.length),
          medianAlpha: Math.round(median(alphas)),
        };
      })
      .sort((a, b) => b.totalAlpha - a.totalAlpha);

  const leaderboard = toLeaderboard(sellsByOwner);
  const buyLeaderboard = toLeaderboard(buysByOwner);

  const allOwners = new Set([...sellsByOwner.keys(), ...buysByOwner.keys()]);
  const combinedLeaderboard: CombinedTradeAlphaLeader[] = [...allOwners]
    .map((owner) => {
      const sells = sellsByOwner.get(owner) ?? [];
      const buys = buysByOwner.get(owner) ?? [];
      const sellAlpha = Math.round(sells.reduce((s, v) => s + v, 0));
      const buyAlpha = Math.round(buys.reduce((s, v) => s + v, 0));
      return {
        owner,
        sells: sells.length,
        sellAlpha,
        avgSellAlpha: sells.length > 0 ? Math.round(sellAlpha / sells.length) : 0,
        buys: buys.length,
        buyAlpha,
        avgBuyAlpha: buys.length > 0 ? Math.round(buyAlpha / buys.length) : 0,
        totalTrades: sells.length + buys.length,
        netAlpha: sellAlpha + buyAlpha,
      };
    })
    .sort((a, b) => b.netAlpha - a.netAlpha);

  const bestSells = [...directTrades]
    .sort((a, b) => (b.trade_alpha ?? 0) - (a.trade_alpha ?? 0))
    .slice(0, 12);

  const soldTooEarly = [...directTrades]
    .sort((a, b) => (a.trade_alpha ?? 0) - (b.trade_alpha ?? 0))
    .slice(0, 12);

  // Best Buys = largest positive acquired_alpha (= -trade_alpha)
  const bestBuys = [...directTrades]
    .sort((a, b) => -(b.trade_alpha ?? 0) - -(a.trade_alpha ?? 0))
    .slice(0, 12);

  // Bought High = most negative acquired_alpha (= largest positive trade_alpha)
  const boughtHigh = [...directTrades]
    .sort((a, b) => -(a.trade_alpha ?? 0) - -(b.trade_alpha ?? 0))
    .slice(0, 12);

  return {
    leaderboard,
    buyLeaderboard,
    combinedLeaderboard,
    bestSells,
    soldTooEarly,
    bestBuys,
    boughtHigh,
  };
}

/**
 * Summarize full multi-asset Sleeper trades (players + draft picks + resolved rookies)
 * into per-manager trade-day value, hindsight value today, and Sell/Buy/Net post-trade alpha.
 */
export function summarizeFullTrades(trades: SleeperTradeRecord[]): {
  leaderboard: FullTradeLeader[];
  totalTrades: number;
  tradesWithPicks: number;
} {
  const byOwner = new Map<
    string,
    {
      owner: string;
      trades: number;
      netAtTrade: number;
      netNow: number;
      sellAlpha: number;
      buyAlpha: number;
      netAlpha: number;
    }
  >();

  let tradesWithPicks = 0;

  for (const trade of trades) {
    if (trade.has_picks) tradesWithPicks += 1;
    for (const side of trade.sides || []) {
      const cur = byOwner.get(side.owner) ?? {
        owner: side.owner,
        trades: 0,
        netAtTrade: 0,
        netNow: 0,
        sellAlpha: 0,
        buyAlpha: 0,
        netAlpha: 0,
      };
      cur.trades += 1;
      cur.netAtTrade += side.netAtTrade;
      cur.netNow += side.netNow;
      cur.sellAlpha += side.sellAlpha;
      cur.buyAlpha += side.buyAlpha;
      cur.netAlpha += side.netAlpha;
      byOwner.set(side.owner, cur);
    }
  }

  const leaderboard: FullTradeLeader[] = [...byOwner.values()]
    .map((row) => ({
      ...row,
      avgNetNow: row.trades > 0 ? Math.round(row.netNow / row.trades) : 0,
      avgNetAlpha: row.trades > 0 ? Math.round(row.netAlpha / row.trades) : 0,
    }))
    .sort((a, b) => b.netAlpha - a.netAlpha);

  return {
    leaderboard,
    totalTrades: trades.length,
    tradesWithPicks,
  };
}

/**
 * Aggregate seasonal starter fantasy points by position group (QB, RB, WR, TE)
 * for every team, along with % shares and league averages per position.
 */
export function summarizePositionGroupProduction(
  rows: SleeperPlayerProductionRow[]
): {
  teams: TeamPositionProductionSummary[];
  leagueAvg: { QB: number; RB: number; WR: number; TE: number; total: number };
} {
  const byTeam = new Map<
    number,
    {
      roster_id: number;
      owner: string;
      team_name: string;
      QB: number;
      RB: number;
      WR: number;
      TE: number;
      OTHER: number;
    }
  >();

  for (const row of rows) {
    const pts = Number(row.starter_points || 0);
    let entry = byTeam.get(row.roster_id);
    if (!entry) {
      entry = {
        roster_id: row.roster_id,
        owner: row.owner || row.team_name,
        team_name: row.team_name,
        QB: 0,
        RB: 0,
        WR: 0,
        TE: 0,
        OTHER: 0,
      };
      byTeam.set(row.roster_id, entry);
    }

    if (row.position === 'QB') entry.QB += pts;
    else if (row.position === 'RB') entry.RB += pts;
    else if (row.position === 'WR') entry.WR += pts;
    else if (row.position === 'TE') entry.TE += pts;
    else entry.OTHER += pts;
  }

  const teams: TeamPositionProductionSummary[] = [...byTeam.values()]
    .map((t) => {
      const QB = Number(t.QB.toFixed(1));
      const RB = Number(t.RB.toFixed(1));
      const WR = Number(t.WR.toFixed(1));
      const TE = Number(t.TE.toFixed(1));
      const OTHER = Number(t.OTHER.toFixed(1));
      const total = Number((QB + RB + WR + TE + OTHER).toFixed(1));
      const denom = total > 0 ? total : 1;
      return {
        roster_id: t.roster_id,
        owner: t.owner,
        team_name: t.team_name,
        QB,
        RB,
        WR,
        TE,
        OTHER,
        total,
        qbPct: Number(((QB / denom) * 100).toFixed(1)),
        rbPct: Number(((RB / denom) * 100).toFixed(1)),
        wrPct: Number(((WR / denom) * 100).toFixed(1)),
        tePct: Number(((TE / denom) * 100).toFixed(1)),
      };
    })
    .sort((a, b) => b.total - a.total);

  const n = Math.max(teams.length, 1);
  const leagueAvg = {
    QB: Number((teams.reduce((s, t) => s + t.QB, 0) / n).toFixed(1)),
    RB: Number((teams.reduce((s, t) => s + t.RB, 0) / n).toFixed(1)),
    WR: Number((teams.reduce((s, t) => s + t.WR, 0) / n).toFixed(1)),
    TE: Number((teams.reduce((s, t) => s + t.TE, 0) / n).toFixed(1)),
    total: Number((teams.reduce((s, t) => s + t.total, 0) / n).toFixed(1)),
  };

  return { teams, leagueAvg };
}

/**
 * Compute an area-proportional pie radius so circle area (pi * r^2) scales
 * linearly with a team's total season points relative to the league leader.
 */
export function computeScaledPieRadius(
  teamTotalPoints: number,
  maxTotalPoints: number,
  maxRadius = 64,
  minRadius = 24
): number {
  if (maxTotalPoints <= 0 || teamTotalPoints <= 0) return minRadius;
  const ratio = Math.min(1, Math.max(0, teamTotalPoints / maxTotalPoints));
  return Math.max(minRadius, Math.round(maxRadius * Math.sqrt(ratio)));
}

/**
 * Ordinary least-squares linear regression for Yards vs. Touchdowns scatter plot.
 */
export function computeLinearRegression(
  points: Array<{ x: number; y: number }>
): LinearRegressionResult | null {
  if (points.length < 2) return null;

  const n = points.length;
  let sumX = 0;
  let sumY = 0;
  let minX = Infinity;
  let maxX = -Infinity;

  for (const p of points) {
    sumX += p.x;
    sumY += p.y;
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
  }

  const meanX = sumX / n;
  const meanY = sumY / n;

  let numerator = 0;
  let denomX = 0;
  let denomY = 0;

  for (const p of points) {
    const dx = p.x - meanX;
    const dy = p.y - meanY;
    numerator += dx * dy;
    denomX += dx * dx;
    denomY += dy * dy;
  }

  if (denomX === 0) return null;

  const slope = numerator / denomX;
  const intercept = meanY - slope * meanX;
  const rSquared = denomY === 0 ? 1 : (numerator * numerator) / (denomX * denomY);

  return { slope, intercept, rSquared, minX, maxX };
}

/**
 * Parse a raw FantasyCalc API league payload into normalized records ready for Postgres upsert.
 */
export function parseFantasyCalcPayload(
  data: FantasyCalcApiResponse,
  capturedAtIso: string,
  sourceFilename: string | null = null
) {
  const sleeperLeagueId = String(
    data.externalLeagueId || data.settings?.siteLeagueId?.SleeperLeagueId || ''
  );
  if (!sleeperLeagueId) {
    throw new Error('FantasyCalc payload missing Sleeper league ID');
  }

  const season = Number(data.settings?.leagueYear || capturedAtIso.slice(0, 4));
  const leagueName = data.name || data.settings?.name || "Paulie's on 4th and 14";
  const sourceUpdatedAt = data.lastUpdated
    ? new Date(data.lastUpdated).toISOString()
    : capturedAtIso;
  const snapshotDate = capturedAtIso.slice(0, 10);

  const topWaivers: WaiverPlayer[] = (data.topWaivers || []).slice(0, 25).map((w) => ({
    playerId: w.player?.id ?? null,
    sleeperId: w.player?.sleeperId ?? null,
    name: w.player?.name ?? 'Unknown',
    position: w.player?.position ?? '',
    nflTeam: w.player?.maybeTeam ?? null,
    age: w.player?.maybeAge ?? null,
    value: Math.round(Number(w.value ?? 0)),
    redraftValue: Math.round(Number(w.redraftValue ?? 0)),
    overallRank: w.overallRank ?? null,
    positionRank: w.positionRank ?? null,
    trend30Day: Math.round(Number(w.trend30Day ?? 0)),
    tier: w.maybeTier ?? null,
  }));

  const dynTeams = data.rankedByDynasty?.teams || [];
  const redTeams = data.rankedByRedraft?.teams || [];
  const redByOwner = new Map(redTeams.map((t) => [t.owner || '', t]));

  const playersMap = new Map<number, PlayerInfo>();
  const teamSnapshots: Array<Omit<TeamSnapshot, 'id' | 'snapshot_id' | 'league_id'>> = [];
  const rosterAssets: Array<{
    owner_id: string;
    owner: string;
    player_id: number;
    occurrence: number;
    dynasty_value: number;
    redraft_value: number;
    overall_rank: number | null;
    position_rank: number | null;
    trend_30_day: number;
    starter: boolean;
    tier: number | null;
  }> = [];

  for (const dyn of dynTeams) {
    const owner = dyn.owner;
    if (!owner) continue;
    const red = redByOwner.get(owner);
    const rec = dyn.record || {};

    teamSnapshots.push({
      snapshot_date: snapshotDate,
      owner_id: String(dyn.ownerId || ''),
      owner,
      roster_id: Number(dyn.rosterId || 0),
      team_name: dyn.name || owner,
      dynasty_overall_value: Math.round(Number(dyn.overallValue ?? 0)),
      dynasty_overall_rank: Number(dyn.overallRank ?? 0),
      dynasty_qb_value: Math.round(Number(dyn.qbValue ?? 0)),
      dynasty_qb_rank: dyn.qbRank ?? null,
      dynasty_rb_value: Math.round(Number(dyn.rbValue ?? 0)),
      dynasty_rb_rank: dyn.rbRank ?? null,
      dynasty_wr_value: Math.round(Number(dyn.wrValue ?? 0)),
      dynasty_wr_rank: dyn.wrRank ?? null,
      dynasty_te_value: Math.round(Number(dyn.teValue ?? 0)),
      dynasty_te_rank: dyn.teRank ?? null,
      dynasty_pick_value: Math.round(Number(dyn.pickValue ?? 0)),
      dynasty_pick_rank: dyn.pickRank ?? null,
      dynasty_trend_30_day: Math.round(Number(dyn.trend30Day ?? 0)),
      adjusted_average_age:
        dyn.adjustedAverageAge != null
          ? Number(Number(dyn.adjustedAverageAge).toFixed(2))
          : null,
      redraft_overall_value: Math.round(Number(red?.overallValue ?? 0)),
      redraft_overall_rank: red?.overallRank ?? null,
      redraft_qb_value: Math.round(Number(red?.qbValue ?? 0)),
      redraft_qb_rank: red?.qbRank ?? null,
      redraft_rb_value: Math.round(Number(red?.rbValue ?? 0)),
      redraft_rb_rank: red?.rbRank ?? null,
      redraft_wr_value: Math.round(Number(red?.wrValue ?? 0)),
      redraft_wr_rank: red?.wrRank ?? null,
      redraft_te_value: Math.round(Number(red?.teValue ?? 0)),
      redraft_te_rank: red?.teRank ?? null,
      redraft_trend_30_day: Math.round(Number(red?.trend30Day ?? 0)),
      wins: Number(rec.wins ?? 0),
      losses: Number(rec.losses ?? 0),
      ties: Number(rec.ties ?? 0),
      points_scored: Number(rec.pointsScored ?? 0),
      ppg_rank: rec.ppgRank ?? null,
      max_points_for_rank: rec.maxPointsForRank ?? null,
    });

    const occCounts = new Map<number, number>();
    for (const rp of dyn.players || []) {
      const p = rp.player;
      if (!p || p.id == null) continue;
      const pid = Number(p.id);
      const occ = occCounts.get(pid) ?? 0;
      occCounts.set(pid, occ + 1);

      playersMap.set(pid, {
        id: pid,
        sleeper_id: p.sleeperId ?? null,
        name: p.name || `Player ${pid}`,
        position: p.position || 'UNKNOWN',
        nfl_team: p.maybeTeam ?? null,
        age: p.maybeAge != null ? Number(Number(p.maybeAge).toFixed(1)) : null,
        birthday:
          p.maybeBirthday && /^\d{4}-\d{2}-\d{2}$/.test(p.maybeBirthday)
            ? p.maybeBirthday
            : null,
        college: p.maybeCollege ?? null,
        yoe: p.maybeYoe != null ? Number(p.maybeYoe) : null,
      });

      rosterAssets.push({
        owner_id: String(dyn.ownerId || ''),
        owner,
        player_id: pid,
        occurrence: occ,
        dynasty_value: Math.round(Number(rp.value ?? 0)),
        redraft_value: Math.round(Number(rp.redraftValue ?? 0)),
        overall_rank: rp.overallRank ?? null,
        position_rank: rp.positionRank ?? null,
        trend_30_day: Math.round(Number(rp.trend30Day ?? 0)),
        starter: Boolean(rp.starter),
        tier: rp.maybeTier ?? null,
      });
    }
  }

  return {
    league: {
      sleeper_league_id: sleeperLeagueId,
      season,
      name: leagueName,
      settings: data.settings || {},
    },
    snapshot: {
      captured_at: capturedAtIso,
      source_updated_at: sourceUpdatedAt,
      snapshot_date: snapshotDate,
      source_filename: sourceFilename,
      max_qb_value: data.maxQbValue != null ? Math.round(Number(data.maxQbValue)) : null,
      max_rb_value: data.maxRbValue != null ? Math.round(Number(data.maxRbValue)) : null,
      max_wr_value: data.maxWrValue != null ? Math.round(Number(data.maxWrValue)) : null,
      max_te_value: data.maxTeValue != null ? Math.round(Number(data.maxTeValue)) : null,
      max_pick_value: data.maxPickValue != null ? Math.round(Number(data.maxPickValue)) : null,
      top_waivers: topWaivers,
    },
    players: [...playersMap.values()],
    teamSnapshots,
    rosterAssets,
  };
}

export interface ShipArchetype {
  id: 'brand_new_ship' | 'engine_swap' | 'deck_churn' | 'heavy_rebuild' | 'original_crew';
  label: string;
  description: string;
}

/**
 * Classify a manager's Ship of Theseus profile by comparing raw roster turnover
 * against high-performing production turnover.
 */
export function classifyShipArchetype(
  rawReplacedPct: number,
  prodReplacedPct: number
): ShipArchetype {
  if (rawReplacedPct >= 70 && prodReplacedPct >= 55) {
    return {
      id: 'brand_new_ship',
      label: 'New Ship of Theseus',
      description: 'Replaced both the hull and the engine — almost unrecognizable from Day 1.',
    };
  }
  if (prodReplacedPct >= 50 && rawReplacedPct < 55) {
    return {
      id: 'engine_swap',
      label: 'Core Engine Swap',
      description: 'Kept much of the depth chart intact while turning over top-scoring starters.',
    };
  }
  if (rawReplacedPct >= 50 && prodReplacedPct < 45) {
    return {
      id: 'deck_churn',
      label: 'Bench Churn',
      description: 'Cycled heavily through bench/waiver spots while riding the original core scorers.',
    };
  }
  if (rawReplacedPct >= 50 || prodReplacedPct >= 50) {
    return {
      id: 'heavy_rebuild',
      label: 'Overhauled Hull',
      description: 'Significant turnover across both roster spots and weekly scoring production.',
    };
  }
  return {
    id: 'original_crew',
    label: 'Original Crew',
    description: 'Stayed loyal to the Day-1 roster and core weekly producers.',
  };
}

export interface TurnoverCheckpointAsset {
  snapshot_id: number;
  owner: string;
  player_id: number;
  dynasty_value: number;
  starter: boolean;
}

export interface TurnoverSnapshotRef {
  id: number;
  league_id: number;
  snapshot_date: string;
}

export interface TurnoverPlayerMeta {
  id: number;
  sleeper_id: string | null;
  name: string;
  position: string;
  nfl_team: string | null;
}

/**
 * Compute a "Ship of Theseus" Roster Turnover report from a sequence of
 * checkpoint roster snapshots (excluding PICK assets) and seasonal Sleeper
 * player starter production.
 */
export function computeShipOfTheseusReport(params: {
  checkpoints: TurnoverSnapshotRef[];
  assets: TurnoverCheckpointAsset[];
  playersById: Map<number, TurnoverPlayerMeta>;
  teamNameByOwner: Record<string, string>;
  baselineSeasonProduction: SleeperPlayerProductionRow[];
  currentSeasonProduction: SleeperPlayerProductionRow[];
  baselineSeason: number;
  currentSeason: number;
}): ShipOfTheseusReport | null {
  const {
    checkpoints,
    assets,
    playersById,
    teamNameByOwner,
    baselineSeasonProduction,
    currentSeasonProduction,
    baselineSeason,
    currentSeason,
  } = params;

  if (checkpoints.length === 0 || assets.length === 0) return null;

  // Group non-PICK player assets by snapshot_id -> owner -> Map<player_id, asset>
  const bySnap = new Map<number, Map<string, Map<number, TurnoverCheckpointAsset>>>();
  for (const a of assets) {
    const meta = playersById.get(a.player_id);
    if (meta?.position === 'PICK') continue;
    let ownerMap = bySnap.get(a.snapshot_id);
    if (!ownerMap) {
      ownerMap = new Map();
      bySnap.set(a.snapshot_id, ownerMap);
    }
    let playerMap = ownerMap.get(a.owner);
    if (!playerMap) {
      playerMap = new Map();
      ownerMap.set(a.owner, playerMap);
    }
    const existing = playerMap.get(a.player_id);
    if (!existing || a.dynasty_value > existing.dynasty_value) {
      playerMap.set(a.player_id, a);
    }
  }

  // Keep only checkpoints that actually have roster assets, sorted chronologically
  const rawOrderedSnaps = [...checkpoints]
    .filter((c) => bySnap.has(c.id))
    .sort((a, b) => a.snapshot_date.localeCompare(b.snapshot_date) || a.id - b.id);

  if (rawOrderedSnaps.length === 0) return null;

  const firstSnap = rawOrderedSnaps[0];
  const baselineOwners = bySnap.get(firstSnap.id)!;

  // Guard against incomplete/partial historical snapshots that are missing owners
  // or severely truncated (which would otherwise render as fake 100% turnover spikes).
  const orderedSnaps = rawOrderedSnaps.filter((snap, idx) => {
    if (idx === 0) return true;
    const snapOwners = bySnap.get(snap.id)!;
    for (const [owner, origPlayers] of baselineOwners.entries()) {
      const curr = snapOwners.get(owner);
      const minExpected = Math.max(1, Math.floor(origPlayers.size * 0.25));
      if (!curr || curr.size < minExpected) return false;
    }
    return true;
  });

  const latestSnap = orderedSnaps[orderedSnaps.length - 1];
  const latestOwners = bySnap.get(latestSnap.id)!;

  // Map sleeper_player_id -> fantasycalc player_id for joining Sleeper scoring
  const playerIdBySleeperId = new Map<string, number>();
  for (const meta of playersById.values()) {
    if (meta.sleeper_id && meta.position !== 'PICK') {
      playerIdBySleeperId.set(String(meta.sleeper_id), meta.id);
    }
  }

  // Index seasonal starter points by owner -> Map<playerId, starter_points>
  const indexPointsByOwnerPlayer = (rows: SleeperPlayerProductionRow[]) => {
    const map = new Map<string, Map<number, number>>();
    const totalByOwner = new Map<string, number>();
    for (const r of rows) {
      if (!r.owner) continue;
      const pts = Number(r.starter_points || 0);
      if (pts <= 0) continue;
      totalByOwner.set(r.owner, (totalByOwner.get(r.owner) ?? 0) + pts);
      const fcId = playerIdBySleeperId.get(String(r.sleeper_player_id));
      if (fcId === undefined) continue;
      let pMap = map.get(r.owner);
      if (!pMap) {
        pMap = new Map();
        map.set(r.owner, pMap);
      }
      pMap.set(fcId, (pMap.get(fcId) ?? 0) + pts);
    }
    return { byOwnerPlayer: map, totalByOwner };
  };

  const baseProd = indexPointsByOwnerPlayer(baselineSeasonProduction);
  const currProd = indexPointsByOwnerPlayer(currentSeasonProduction);

  const round1 = (n: number) => Number(n.toFixed(1));
  const pct = (part: number, whole: number) => (whole > 0 ? round1((part / whole) * 100) : 0);

  // Strict continuous ownership: once a Day-1 plank leaves a manager's roster
  // at any valid checkpoint, it stays permanently replaced even if re-acquired later.
  const survivingIdsByOwner = new Map<string, Set<number>>();
  const firstDepartedDateByOwner = new Map<string, Map<number, string>>();
  for (const [owner, origPlayers] of baselineOwners.entries()) {
    survivingIdsByOwner.set(owner, new Set(origPlayers.keys()));
    firstDepartedDateByOwner.set(owner, new Map());
  }

  // Build strictly monotonic trajectory across all checkpoints
  const trajectory: TurnoverTrajectoryPoint[] = orderedSnaps.map((snap, snapIdx) => {
    const snapOwners = bySnap.get(snap.id)!;
    const rawReplaced: Record<string, number> = {};
    const valueReplaced: Record<string, number> = {};
    const prodReplaced: Record<string, number> = {};

    for (const [owner, origPlayers] of baselineOwners.entries()) {
      const currPlayers = snapOwners.get(owner) ?? new Map<number, TurnoverCheckpointAsset>();
      const basePtsMap = baseProd.byOwnerPlayer.get(owner) ?? new Map<number, number>();
      const survivingIds = survivingIdsByOwner.get(owner)!;
      const departedDates = firstDepartedDateByOwner.get(owner)!;

      if (snapIdx > 0) {
        for (const pid of [...survivingIds]) {
          if (!currPlayers.has(pid)) {
            survivingIds.delete(pid);
            if (!departedDates.has(pid)) {
              departedDates.set(pid, snap.snapshot_date);
            }
          }
        }
      }

      let origCount = 0;
      let depCount = 0;
      let origVal = 0;
      let depVal = 0;
      let origPts = 0;
      let depPts = 0;

      for (const [pid, origAsset] of origPlayers.entries()) {
        origCount += 1;
        origVal += origAsset.dynasty_value;
        const pPts = basePtsMap.get(pid) ?? 0;
        origPts += pPts;
        if (!survivingIds.has(pid)) {
          depCount += 1;
          depVal += origAsset.dynasty_value;
          depPts += pPts;
        }
      }

      rawReplaced[owner] = pct(depCount, origCount);
      valueReplaced[owner] = pct(depVal, origVal);
      prodReplaced[owner] = pct(depPts, origPts);
    }

    return {
      date: snap.snapshot_date,
      rawReplaced,
      valueReplaced,
      prodReplaced,
    };
  });

  // Build detailed per-team summaries comparing Day 1 -> Latest (strict continuous ownership)
  const teams: TeamTurnoverSummary[] = [];
  for (const [owner, origPlayers] of baselineOwners.entries()) {
    const currPlayers = latestOwners.get(owner) ?? new Map<number, TurnoverCheckpointAsset>();
    const basePtsMap = baseProd.byOwnerPlayer.get(owner) ?? new Map<number, number>();
    const currPtsMap = currProd.byOwnerPlayer.get(owner) ?? new Map<number, number>();
    const survivingIds = survivingIdsByOwner.get(owner)!;
    const departedDates = firstDepartedDateByOwner.get(owner)!;

    const survivingOriginals: TurnoverPlayerItem[] = [];
    const departedOriginals: TurnoverPlayerItem[] = [];
    const newAdditions: TurnoverPlayerItem[] = [];

    let originalStartersCount = 0;
    let survivingOriginalStartersCount = 0;
    let originalDynastyValue = 0;
    let departedOriginalValue = 0;
    let baselineSeasonTotalPoints = 0;
    let departedOriginalPoints = 0;

    for (const [pid, origAsset] of origPlayers.entries()) {
      const meta = playersById.get(pid);
      const currAsset = currPlayers.get(pid);
      const basePts = round1(basePtsMap.get(pid) ?? 0);
      const currPts = round1(currPtsMap.get(pid) ?? 0);
      const isContinuouslyOriginal = survivingIds.has(pid);
      const departedDate = departedDates.get(pid);
      const isReacquired = !isContinuouslyOriginal && Boolean(currAsset);

      originalDynastyValue += origAsset.dynasty_value;
      baselineSeasonTotalPoints += basePts;
      if (origAsset.starter) originalStartersCount += 1;

      const item: TurnoverPlayerItem = {
        playerId: pid,
        name: meta?.name ?? `Player #${pid}`,
        position: meta?.position ?? '—',
        nflTeam: meta?.nfl_team ?? null,
        baselineValue: origAsset.dynasty_value,
        currentValue: currAsset?.dynasty_value ?? 0,
        baselineStarter: origAsset.starter,
        currentStarter: currAsset?.starter ?? false,
        baselineSeasonPoints: basePts,
        currentSeasonPoints: currPts,
        ...(isReacquired ? { reacquired: true } : {}),
        ...(departedDate ? { departedDate } : {}),
      };

      if (isContinuouslyOriginal) {
        survivingOriginals.push(item);
        if (origAsset.starter) survivingOriginalStartersCount += 1;
      } else {
        departedOriginals.push(item);
        departedOriginalValue += origAsset.dynasty_value;
        departedOriginalPoints += basePts;
      }
    }

    let currentDynastyValue = 0;
    let newTimberCurrentValue = 0;
    let survivingCurrentSeasonPts = 0;

    for (const [pid, currAsset] of currPlayers.entries()) {
      currentDynastyValue += currAsset.dynasty_value;
      const currPts = round1(currPtsMap.get(pid) ?? 0);
      if (survivingIds.has(pid)) {
        survivingCurrentSeasonPts += currPts;
      } else {
        newTimberCurrentValue += currAsset.dynasty_value;
        const meta = playersById.get(pid);
        const origAsset = origPlayers.get(pid);
        const departedDate = departedDates.get(pid);
        newAdditions.push({
          playerId: pid,
          name: meta?.name ?? `Player #${pid}`,
          position: meta?.position ?? '—',
          nflTeam: meta?.nfl_team ?? null,
          baselineValue: origAsset?.dynasty_value ?? 0,
          currentValue: currAsset.dynasty_value,
          baselineStarter: origAsset?.starter ?? false,
          currentStarter: currAsset.starter,
          baselineSeasonPoints: round1(basePtsMap.get(pid) ?? 0),
          currentSeasonPoints: currPts,
          ...(origAsset ? { reacquired: true } : {}),
          ...(departedDate ? { departedDate } : {}),
        });
      }
    }

    // Current season production share from non-original players (includes mid-season rentals/new pickups).
    // Day-1 players who departed BEFORE currentSeason started (and were later re-acquired) count as
    // New Timber for currentSeason scoring; players continuously owned or traded mid-currentSeason do not.
    const currentSeasonTotalPoints = round1(currProd.totalByOwner.get(owner) ?? 0);
    const currentSeasonKickoff = `${currentSeason}-09-01`;
    let originalPlayersCurrentSeasonPts = 0;
    for (const pid of origPlayers.keys()) {
      const depDate = departedDates.get(pid);
      if (survivingIds.has(pid) || (depDate !== undefined && depDate >= currentSeasonKickoff)) {
        originalPlayersCurrentSeasonPts += currPtsMap.get(pid) ?? 0;
      }
    }
    const clampedOriginalPts = Math.min(currentSeasonTotalPoints, originalPlayersCurrentSeasonPts);
    const newTimberCurrentPoints = round1(
      Math.max(0, currentSeasonTotalPoints - clampedOriginalPts)
    );
    // Keep survivingCurrentSeasonPts available implicitly via survivingOriginals
    void survivingCurrentSeasonPts;

    survivingOriginals.sort(
      (a, b) => b.currentSeasonPoints - a.currentSeasonPoints || b.currentValue - a.currentValue
    );
    departedOriginals.sort(
      (a, b) => b.baselineSeasonPoints - a.baselineSeasonPoints || b.baselineValue - a.baselineValue
    );
    newAdditions.sort(
      (a, b) => b.currentSeasonPoints - a.currentSeasonPoints || b.currentValue - a.currentValue
    );

    const originalCount = origPlayers.size;
    const currentCount = currPlayers.size;
    const survivingOriginalCount = survivingOriginals.length;
    const departedOriginalCount = departedOriginals.length;
    const newAdditionsCount = newAdditions.length;

    teams.push({
      owner,
      teamName: teamNameByOwner[owner] ?? owner,
      originalCount,
      currentCount,
      survivingOriginalCount,
      departedOriginalCount,
      newAdditionsCount,
      rawReplacedPct: pct(departedOriginalCount, originalCount),
      currentNewSharePct: pct(newAdditionsCount, currentCount),
      originalStartersCount,
      survivingOriginalStartersCount,
      startersReplacedPct: pct(
        originalStartersCount - survivingOriginalStartersCount,
        originalStartersCount
      ),
      originalDynastyValue,
      departedOriginalValue,
      originalValueReplacedPct: pct(departedOriginalValue, originalDynastyValue),
      currentDynastyValue,
      newTimberCurrentValue,
      currentValueNewSharePct: pct(newTimberCurrentValue, currentDynastyValue),
      baselineSeasonTotalPoints: round1(baselineSeasonTotalPoints),
      departedOriginalPoints: round1(departedOriginalPoints),
      originalProductionReplacedPct: pct(departedOriginalPoints, baselineSeasonTotalPoints),
      currentSeasonTotalPoints,
      newTimberCurrentPoints,
      currentProductionNewSharePct: pct(newTimberCurrentPoints, currentSeasonTotalPoints),
      survivingOriginals,
      departedOriginals,
      newAdditions,
    });
  }

  teams.sort(
    (a, b) =>
      b.rawReplacedPct - a.rawReplacedPct ||
      b.originalProductionReplacedPct - a.originalProductionReplacedPct
  );

  return {
    baselineDate: firstSnap.snapshot_date,
    latestDate: latestSnap.snapshot_date,
    baselineSeason,
    currentSeason,
    checkpointCount: orderedSnaps.length,
    teams,
    trajectory,
  };
}

export interface StoredPlayerTenure {
  player_id: number;
  tenure_index: number;
  owner: string;
  team_name: string;
  tenure_start: string;
  tenure_end: string;
  start_snapshot_id: number;
  end_snapshot_id: number;
  start_value: number;
  end_value: number;
  start_rank: number | null;
  end_rank: number | null;
  value_change: number;
  pct_change: number | null;
  days: number;
  snapshots_count: number;
  is_direct_trade: boolean;
  next_owner: string | null;
  next_end_value: number | null;
  trade_alpha: number | null;
}

export interface SnapshotPlayerObservation {
  player_id: number;
  owner: string;
  team_name: string;
  dynasty_value: number;
  overall_rank: number | null;
}

/**
 * Pure incremental state transition for `player_tenures` when a new chronological
 * snapshot arrives.
 *
 * Rules match the historical backfill exactly:
 * - Same owner as previous snapshot: extends tenure end date/value/rank/days/snapshots_count
 *   and updates the immediately preceding direct-trade tenure's `next_end_value` & `trade_alpha`.
 * - Different owner on consecutive snapshot: marks the previous tenure `is_direct_trade = true`,
 *   records `next_owner`, `next_end_value`, `trade_alpha = prev.end_value - curr.dynasty_value`,
 *   and opens a brand-new tenure (`tenure_index = maxIndex + 1`) for the acquiring manager.
 * - Player not present in previous snapshot (rookie or waiver add): opens a brand-new tenure
 *   with `is_direct_trade = false` (`tenure_index = maxIndex + 1`).
 */
export function applySnapshotToPlayerTenures(params: {
  snapshot: { id: number; captured_at: string };
  observations: SnapshotPlayerObservation[];
  openTenuresByPlayerId: Map<number, StoredPlayerTenure>;
  parentTradeTenuresByPlayerId: Map<number, StoredPlayerTenure>;
  maxTenureIndexByPlayerId: Map<number, number>;
}): StoredPlayerTenure[] {
  const {
    snapshot,
    observations,
    openTenuresByPlayerId,
    parentTradeTenuresByPlayerId,
    maxTenureIndexByPlayerId,
  } = params;

  // Deduplicate by player_id just in case (keep highest dynasty_value observation)
  const deduped = new Map<number, SnapshotPlayerObservation>();
  for (const obs of observations) {
    const existing = deduped.get(obs.player_id);
    if (!existing || obs.dynasty_value > existing.dynasty_value) {
      deduped.set(obs.player_id, obs);
    }
  }

  const upserts: StoredPlayerTenure[] = [];
  const snapMs = Date.parse(snapshot.captured_at);

  for (const obs of deduped.values()) {
    const open = openTenuresByPlayerId.get(obs.player_id);

    if (open && open.owner === obs.owner) {
      const valueChange = obs.dynasty_value - open.start_value;
      const pctChange =
        open.start_value > 0
          ? Math.round((valueChange / open.start_value) * 1000) / 10
          : null;
      const days = Math.max(
        0,
        Math.floor((snapMs - Date.parse(open.tenure_start)) / 86_400_000)
      );

      upserts.push({
        ...open,
        team_name: obs.team_name || open.team_name,
        tenure_end: snapshot.captured_at,
        end_snapshot_id: snapshot.id,
        end_value: obs.dynasty_value,
        end_rank: obs.overall_rank,
        value_change: valueChange,
        pct_change: pctChange,
        days,
        snapshots_count: open.snapshots_count + 1,
      });

      const parent = parentTradeTenuresByPlayerId.get(obs.player_id);
      if (parent && parent.is_direct_trade && parent.next_owner === obs.owner) {
        upserts.push({
          ...parent,
          next_end_value: obs.dynasty_value,
          trade_alpha: parent.end_value - obs.dynasty_value,
        });
      }
    } else if (open && open.owner !== obs.owner) {
      // Consecutive-snapshot transfer -> direct trade
      upserts.push({
        ...open,
        is_direct_trade: true,
        next_owner: obs.owner,
        next_end_value: obs.dynasty_value,
        trade_alpha: open.end_value - obs.dynasty_value,
      });

      const nextIndex =
        Math.max(maxTenureIndexByPlayerId.get(obs.player_id) ?? 0, open.tenure_index) + 1;
      upserts.push({
        player_id: obs.player_id,
        tenure_index: nextIndex,
        owner: obs.owner,
        team_name: obs.team_name,
        tenure_start: snapshot.captured_at,
        tenure_end: snapshot.captured_at,
        start_snapshot_id: snapshot.id,
        end_snapshot_id: snapshot.id,
        start_value: obs.dynasty_value,
        end_value: obs.dynasty_value,
        start_rank: obs.overall_rank,
        end_rank: obs.overall_rank,
        value_change: 0,
        pct_change: obs.dynasty_value > 0 ? 0 : null,
        days: 0,
        snapshots_count: 1,
        is_direct_trade: false,
        next_owner: null,
        next_end_value: null,
        trade_alpha: null,
      });
    } else {
      // Newly rostered player (rookie draft pick or waiver pickup after gap)
      const nextIndex = (maxTenureIndexByPlayerId.get(obs.player_id) ?? 0) + 1;
      upserts.push({
        player_id: obs.player_id,
        tenure_index: nextIndex,
        owner: obs.owner,
        team_name: obs.team_name,
        tenure_start: snapshot.captured_at,
        tenure_end: snapshot.captured_at,
        start_snapshot_id: snapshot.id,
        end_snapshot_id: snapshot.id,
        start_value: obs.dynasty_value,
        end_value: obs.dynasty_value,
        start_rank: obs.overall_rank,
        end_rank: obs.overall_rank,
        value_change: 0,
        pct_change: obs.dynasty_value > 0 ? 0 : null,
        days: 0,
        snapshots_count: 1,
        is_direct_trade: false,
        next_owner: null,
        next_end_value: null,
        trade_alpha: null,
      });
    }
  }

  return upserts;
}
