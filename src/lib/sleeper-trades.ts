import type { SleeperTradeRecord, SleeperTradeSide, TradedAsset } from './types';

/**
 * Sleeper trade transaction IDs intentionally excluded from the trade database
 * and analytics (e.g., temporary full-roster-for-FAAB swaps between dvdtequa
 * and mikulis on 2026-03-02 and 2026-03-05).
 */
export const EXCLUDED_TRADE_TRANSACTION_IDS: ReadonlySet<string> = new Set([
  '1334336133080821760', // 2026-03-02: 34-player roster-for-FAAB swap (dvdtequa -> mikulis)
  '1334341540276862976', // 2026-03-05: 34-player roster-for-FAAB return (mikulis -> dvdtequa)
]);

export function isExcludedTradeTransactionId(transactionId: string | number | null | undefined): boolean {
  if (transactionId === null || transactionId === undefined) return false;
  return EXCLUDED_TRADE_TRANSACTION_IDS.has(String(transactionId));
}

export interface RawSleeperTradeDraftPick {
  season: string;
  round: number;
  roster_id: number;
  previous_owner_id: number;
  owner_id: number;
}

export interface RawSleeperTradeTransaction {
  transaction_id: string;
  type: string;
  status: string;
  roster_ids?: number[];
  adds?: Record<string, number> | null;
  drops?: Record<string, number> | null;
  draft_picks?: RawSleeperTradeDraftPick[] | null;
  created?: number;
  status_updated?: number;
  leg?: number;
}

export interface TradeRosterMeta {
  roster_id: number;
  owner: string;
  team_name: string;
}

export interface TradePlayerMeta {
  playerId: number | null;
  sleeperId: string;
  name: string;
  position: string;
}

export interface ResolvedDraftPickInfo {
  season: number;
  round: number;
  pickInRound: number;
  pickSlot: string;
  originalOwner: string;
  playerSleeperId: string | null;
  playerName: string;
  position: string;
}

export function ordinalRound(round: number): string {
  if (round === 1) return '1st';
  if (round === 2) return '2nd';
  if (round === 3) return '3rd';
  return `${round}th`;
}

export function formatPickSlot(round: number, pickInRound: number): string {
  return `${round}.${String(pickInRound).padStart(2, '0')}`;
}

/**
 * Key used to match a traded future pick to its eventual rookie draft pick.
 */
export function draftPickResolutionKey(
  season: number,
  round: number,
  originalOwner: string
): string {
  return `${season}:${round}:${originalOwner.toLowerCase()}`;
}

/**
 * Build a complete `SleeperTradeRecord` from a raw completed Sleeper trade transaction.
 */
export function buildSleeperTradeRecord(params: {
  tx: RawSleeperTradeTransaction;
  leagueId: number;
  season: number;
  week: number;
  rosterMetaById: Map<number, TradeRosterMeta>;
  playerMetaBySleeperId: Map<string, TradePlayerMeta>;
  valueAtTradeBySleeperId: Map<string, number>;
  valueNowBySleeperId: Map<string, number>;
  valueNowByName: Map<string, number>;
  resolvedPicksByKey?: Map<string, ResolvedDraftPickInfo>;
}): SleeperTradeRecord | null {
  const {
    tx,
    leagueId,
    season,
    week,
    rosterMetaById,
    playerMetaBySleeperId,
    valueAtTradeBySleeperId,
    valueNowBySleeperId,
    valueNowByName,
    resolvedPicksByKey,
  } = params;

  if (tx.type !== 'trade' || tx.status !== 'complete') return null;
  if (isExcludedTradeTransactionId(tx.transaction_id)) return null;

  const rosterIds = [...new Set((tx.roster_ids ?? []).map(Number))].sort((a, b) => a - b);
  if (rosterIds.length < 2) return null;

  const timestampMs = Number(tx.status_updated || tx.created || Date.now());
  const tradedAt = new Date(timestampMs).toISOString();
  const tradeDate = tradedAt.slice(0, 10);

  const acquiredByRoster = new Map<number, TradedAsset[]>();
  const sentByRoster = new Map<number, TradedAsset[]>();
  for (const rid of rosterIds) {
    acquiredByRoster.set(rid, []);
    sentByRoster.set(rid, []);
  }

  // 1. Players exchanged
  const adds = tx.adds ?? {};
  const drops = tx.drops ?? {};
  const allPlayerIds = new Set([...Object.keys(adds), ...Object.keys(drops)]);

  for (const sleeperId of allPlayerIds) {
    const toRoster = adds[sleeperId];
    const fromRoster = drops[sleeperId];
    const meta = playerMetaBySleeperId.get(sleeperId);
    const name = meta?.name ?? `Player ${sleeperId}`;
    const position = meta?.position ?? 'UNK';
    const valueNow = Math.round(
      valueNowBySleeperId.get(sleeperId) ?? valueNowByName.get(name) ?? 0
    );
    const valueAtTrade = Math.round(
      valueAtTradeBySleeperId.get(sleeperId) ?? valueNow
    );

    const asset: TradedAsset = {
      kind: 'player',
      sleeperId,
      playerId: meta?.playerId ?? null,
      name,
      position,
      valueAtTrade,
      valueNow,
      delta: valueNow - valueAtTrade,
    };

    if (toRoster !== undefined && acquiredByRoster.has(toRoster)) {
      acquiredByRoster.get(toRoster)!.push({ ...asset });
    }
    if (fromRoster !== undefined && sentByRoster.has(fromRoster)) {
      sentByRoster.get(fromRoster)!.push({ ...asset });
    }
  }

  // 2. Draft picks exchanged
  const rawPicks = tx.draft_picks ?? [];
  let hasPicks = false;

  for (const dp of rawPicks) {
    const pickSeason = Number(dp.season);
    const pickRound = Number(dp.round);
    const origMeta = rosterMetaById.get(Number(dp.roster_id));
    const originalOwner = origMeta?.owner ?? `Roster ${dp.roster_id}`;
    const fpKey = `FP_${pickSeason}_${pickRound}`;

    const resolved = resolvedPicksByKey?.get(
      draftPickResolutionKey(pickSeason, pickRound, originalOwner)
    );

    const genericNow = Math.round(valueNowBySleeperId.get(fpKey) ?? 0);
    const valueAtTrade = Math.round(valueAtTradeBySleeperId.get(fpKey) ?? genericNow);

    let asset: TradedAsset;
    if (resolved) {
      const resolvedValNow = Math.round(
        (resolved.playerSleeperId
          ? valueNowBySleeperId.get(resolved.playerSleeperId)
          : undefined) ??
          valueNowByName.get(resolved.playerName) ??
          genericNow
      );
      asset = {
        kind: 'pick',
        season: pickSeason,
        round: pickRound,
        originalOwner,
        name: `${pickSeason} ${resolved.pickSlot} (${resolved.playerName})`,
        position: resolved.position,
        pickSlot: resolved.pickSlot,
        resolvedPlayerName: resolved.playerName,
        resolvedPosition: resolved.position,
        valueAtTrade,
        valueNow: resolvedValNow,
        delta: resolvedValNow - valueAtTrade,
      };
    } else {
      asset = {
        kind: 'pick',
        season: pickSeason,
        round: pickRound,
        originalOwner,
        name: `${pickSeason} ${ordinalRound(pickRound)}`,
        position: 'PICK',
        pickSlot: null,
        resolvedPlayerName: null,
        resolvedPosition: null,
        valueAtTrade,
        valueNow: genericNow,
        delta: genericNow - valueAtTrade,
      };
    }

    hasPicks = true;
    const toRoster = Number(dp.owner_id);
    const fromRoster = Number(dp.previous_owner_id);
    if (acquiredByRoster.has(toRoster)) {
      acquiredByRoster.get(toRoster)!.push({ ...asset });
    }
    if (sentByRoster.has(fromRoster)) {
      sentByRoster.get(fromRoster)!.push({ ...asset });
    }
  }

  const sides: SleeperTradeSide[] = rosterIds.map((rid) => {
    const meta = rosterMetaById.get(rid);
    const acquired = acquiredByRoster.get(rid) ?? [];
    const sent = sentByRoster.get(rid) ?? [];
    const acquiredAtTrade = acquired.reduce((s, a) => s + a.valueAtTrade, 0);
    const acquiredNow = acquired.reduce((s, a) => s + a.valueNow, 0);
    const sentAtTrade = sent.reduce((s, a) => s + a.valueAtTrade, 0);
    const sentNow = sent.reduce((s, a) => s + a.valueNow, 0);
    const buyAlpha = acquiredNow - acquiredAtTrade;
    const sellAlpha = sentAtTrade - sentNow;

    return {
      roster_id: rid,
      owner: meta?.owner ?? `Roster ${rid}`,
      team_name: meta?.team_name ?? meta?.owner ?? `Roster ${rid}`,
      acquired,
      sent,
      acquiredAtTrade,
      acquiredNow,
      sentAtTrade,
      sentNow,
      netAtTrade: acquiredAtTrade - sentAtTrade,
      netNow: acquiredNow - sentNow,
      buyAlpha,
      sellAlpha,
      netAlpha: buyAlpha + sellAlpha,
    };
  });

  return {
    transaction_id: String(tx.transaction_id),
    league_id: leagueId,
    season,
    week: Number(tx.leg ?? week ?? 1),
    traded_at: tradedAt,
    trade_date: tradeDate,
    roster_ids: rosterIds,
    has_picks: hasPicks,
    sides,
  };
}

/**
 * Re-price an existing trade's sides against latest FantasyCalc values,
 * and automatically resolve any previously-unresolved future draft picks
 * once that season's rookie draft has completed.
 */
export function repriceSleeperTradeSides(params: {
  sides: SleeperTradeSide[];
  valueNowBySleeperId: Map<string, number>;
  valueNowByName: Map<string, number>;
  resolvedPicksByKey?: Map<string, ResolvedDraftPickInfo>;
}): SleeperTradeSide[] {
  const { sides, valueNowBySleeperId, valueNowByName, resolvedPicksByKey } = params;

  const updateAsset = (asset: TradedAsset): TradedAsset => {
    if (asset.kind === 'player') {
      const nextVal = asset.sleeperId
        ? (valueNowBySleeperId.get(asset.sleeperId) ?? valueNowByName.get(asset.name) ?? 0)
        : (valueNowByName.get(asset.name) ?? asset.valueNow);
      return {
        ...asset,
        valueNow: nextVal,
        delta: nextVal - asset.valueAtTrade,
      };
    }

    // Pick asset: if unresolved and draft has now happened, resolve it to the drafted rookie!
    if (
      !asset.resolvedPlayerName &&
      asset.season &&
      asset.round &&
      asset.originalOwner &&
      resolvedPicksByKey
    ) {
      const resolved = resolvedPicksByKey.get(
        draftPickResolutionKey(asset.season, asset.round, asset.originalOwner)
      );
      if (resolved) {
        const resolvedVal =
          (resolved.playerSleeperId
            ? valueNowBySleeperId.get(resolved.playerSleeperId)
            : undefined) ??
          valueNowByName.get(resolved.playerName) ??
          asset.valueNow;
        return {
          ...asset,
          name: `${asset.season} ${resolved.pickSlot} (${resolved.playerName})`,
          position: resolved.position,
          pickSlot: resolved.pickSlot,
          resolvedPlayerName: resolved.playerName,
          resolvedPosition: resolved.position,
          valueNow: resolvedVal,
          delta: resolvedVal - asset.valueAtTrade,
        };
      }
    }

    let nextVal = asset.valueNow;
    if (asset.resolvedPlayerName) {
      nextVal = valueNowByName.get(asset.resolvedPlayerName) ?? asset.valueNow;
    } else if (asset.season && asset.round && asset.round <= 4) {
      const fpKey = `FP_${asset.season}_${asset.round}`;
      nextVal = valueNowBySleeperId.get(fpKey) ?? asset.valueNow;
    }

    return {
      ...asset,
      valueNow: nextVal,
      delta: nextVal - asset.valueAtTrade,
    };
  };

  return (sides || []).map((side) => {
    const acquired = side.acquired.map(updateAsset);
    const sent = side.sent.map(updateAsset);
    const acquiredNow = acquired.reduce((s, a) => s + a.valueNow, 0);
    const sentNow = sent.reduce((s, a) => s + a.valueNow, 0);
    const buyAlpha = acquiredNow - side.acquiredAtTrade;
    const sellAlpha = side.sentAtTrade - sentNow;
    return {
      ...side,
      acquired,
      sent,
      acquiredNow,
      sentNow,
      netNow: acquiredNow - sentNow,
      buyAlpha,
      sellAlpha,
      netAlpha: buyAlpha + sellAlpha,
    };
  });
}
