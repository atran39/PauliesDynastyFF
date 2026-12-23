'use client';

import { useCallback, useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { HelpCircle, Sparkles } from 'lucide-react';
import { PositionBadge } from './PositionBadge';
import { SortHeader, useTableSort } from './SortableTable';
import { summarizeFullTrades, summarizeTradeAlpha } from '@/lib/analytics';
import { deltaColorClass, formatDelta, formatFullDate, formatValue } from '@/lib/format';
import type {
  CombinedTradeAlphaLeader,
  FullTradeLeader,
  PlayerTenureRow,
  SleeperTradeRecord,
  TradeAlphaLeader,
} from '@/lib/types';

interface TenuresTradeTabProps {
  playerTenures: PlayerTenureRow[];
  sleeperTrades: SleeperTradeRecord[];
  owners: string[];
}

type TradeScope = 'full' | 'players';
type FullChartMetric = 'sell_buy' | 'net_now' | 'net_alpha';
type FullSortKey =
  | 'owner'
  | 'trades'
  | 'netAtTrade'
  | 'netNow'
  | 'sellAlpha'
  | 'buyAlpha'
  | 'netAlpha';
type TradeViewMode = 'combined' | 'sell' | 'buy';
type CombinedSortKey = 'owner' | 'totalTrades' | 'sellAlpha' | 'buyAlpha' | 'netAlpha';

export function TenuresTradeTab({
  playerTenures,
  sleeperTrades,
  owners,
}: TenuresTradeTabProps) {
  const [scope, setScope] = useState<TradeScope>(
    sleeperTrades.length > 0 ? 'full' : 'players'
  );
  const [fullChartMetric, setFullChartMetric] = useState<FullChartMetric>('sell_buy');
  const [ledgerOwner, setLedgerOwner] = useState<string>('ALL');
  const [picksOnly, setPicksOnly] = useState(false);

  const [tradeView, setTradeView] = useState<TradeViewMode>('combined');
  const [ownerFilter, setOwnerFilter] = useState<string>('ALL');
  const [posFilter, setPosFilter] = useState<string>('ALL');

  const fullSummary = useMemo(() => summarizeFullTrades(sleeperTrades), [sleeperTrades]);

  const getFullSortVal = useCallback(
    (row: FullTradeLeader, key: FullSortKey) => row[key],
    []
  );
  const {
    sortedRows: sortedFullLeaderboard,
    sortKey: fullSort,
    sortDir: fullSortDir,
    toggleSort: handleFullSort,
  } = useTableSort<FullTradeLeader, FullSortKey>(
    fullSummary.leaderboard,
    'netAlpha',
    'desc',
    getFullSortVal,
    ['owner']
  );

  const fullChartData = useMemo(() => {
    const base = [...fullSummary.leaderboard].sort((a, b) => {
      if (fullChartMetric === 'net_now') return b.netNow - a.netNow;
      return b.netAlpha - a.netAlpha;
    });
    return base.map((r) => ({
      owner: r.owner,
      'Sell Alpha': r.sellAlpha,
      'Buy Alpha': r.buyAlpha,
      'Net Swing': r.netAlpha,
      'Hindsight Value (Today)': r.netNow,
      'Value at Trade': r.netAtTrade,
    }));
  }, [fullSummary.leaderboard, fullChartMetric]);

  const filteredLedger = useMemo(() => {
    return sleeperTrades.filter((tr) => {
      if (picksOnly && !tr.has_picks) return false;
      if (ledgerOwner !== 'ALL' && !tr.sides.some((s) => s.owner === ledgerOwner)) return false;
      return true;
    });
  }, [sleeperTrades, ledgerOwner, picksOnly]);

  const {
    leaderboard: sellLeaderboard,
    buyLeaderboard,
    combinedLeaderboard,
    bestSells,
    soldTooEarly,
    bestBuys,
    boughtHigh,
  } = useMemo(() => summarizeTradeAlpha(playerTenures), [playerTenures]);

  const getCombinedSortVal = useCallback(
    (row: CombinedTradeAlphaLeader, key: CombinedSortKey) => row[key],
    []
  );
  const {
    sortedRows: sortedCombined,
    sortKey: combinedSort,
    sortDir: combinedSortDir,
    toggleSort: handleCombinedSort,
  } = useTableSort<CombinedTradeAlphaLeader, CombinedSortKey>(
    combinedLeaderboard,
    'netAlpha',
    'desc',
    getCombinedSortVal,
    ['owner']
  );

  const combinedChartData = useMemo(
    () =>
      combinedLeaderboard.map((row) => ({
        owner: row.owner,
        'Sell Alpha': row.sellAlpha,
        'Buy Alpha': row.buyAlpha,
        'Net Alpha': row.netAlpha,
      })),
    [combinedLeaderboard]
  );

  const filteredTenures = useMemo(() => {
    return playerTenures.filter((t) => {
      if (ownerFilter !== 'ALL' && t.owner !== ownerFilter) return false;
      if (posFilter !== 'ALL' && t.player?.position !== posFilter) return false;
      return true;
    });
  }, [playerTenures, ownerFilter, posFilter]);

  const biggestGainers = useMemo(
    () => [...filteredTenures].sort((a, b) => b.value_change - a.value_change).slice(0, 12),
    [filteredTenures]
  );

  const biggestLosers = useMemo(
    () => [...filteredTenures].sort((a, b) => a.value_change - b.value_change).slice(0, 12),
    [filteredTenures]
  );

  return (
    <div className="space-y-6">
      {/* Scope Switcher + Explainer */}
      <section className="rounded-2xl border border-amber-400/30 bg-gradient-to-br from-[#122c20]/95 via-[#0c2017]/90 to-[#36141d]/50 p-5 shadow-xl">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-sm font-semibold text-[#fbf5e8]">
              <HelpCircle className="h-4 w-4 text-sky-400" />
              <span>
                {scope === 'full'
                  ? 'Full Trade Alpha (Players + Draft Picks + Resolved Rookies)'
                  : 'Player-Only Trade Alpha (Snapshot Ownership Transfers)'}
              </span>
            </div>
            {scope === 'full' ? (
              <p className="max-w-3xl text-xs leading-relaxed text-[#d8d0c0]">
                Powered by complete Sleeper trade transactions ({fullSummary.totalTrades} deals,{' '}
                {fullSummary.tradesWithPicks} including draft picks). Future picks are valued at
                FantasyCalc market value on trade day vs. today; already-drafted{' '}
                <strong className="text-[#fbf5e8]">2026 picks resolve to the exact rookie drafted</strong>
                . <span className="font-semibold text-sky-300">Sell Alpha</span> = value saved on
                assets sent away;{' '}
                <span className="font-semibold text-violet-300">Buy Alpha</span> = value gained on
                assets acquired;{' '}
                <strong className="text-[#fbf5e8]">Net Swing (Sell + Buy)</strong> = post-trade timing
                alpha (strictly zero-sum across the league).
              </p>
            ) : (
              <p className="max-w-3xl text-xs leading-relaxed text-[#d8d0c0]">
                Tracks individual player transfers across consecutive snapshots (excluding draft
                picks). <span className="font-semibold text-sky-300">Sell Alpha</span> = value at
                trade minus value after;{' '}
                <span className="font-semibold text-violet-300">Buy Alpha</span> = value after
                minus value at trade;{' '}
                <strong className="text-[#fbf5e8]">Combined Net Alpha</strong> is strictly zero-sum.
              </p>
            )}
          </div>

          <div className="inline-flex shrink-0 rounded-xl border border-amber-500/30 bg-[#07150f] p-1 text-xs">
            <button
              type="button"
              onClick={() => setScope('full')}
              className={`rounded-lg px-3 py-1.5 font-medium transition ${
                scope === 'full'
                  ? 'bg-amber-500/20 text-amber-100 shadow-sm'
                  : 'text-[#9ab5a7] hover:text-[#f0e8da]'
              }`}
            >
              Players + Picks ({fullSummary.totalTrades})
            </button>
            <button
              type="button"
              onClick={() => setScope('players')}
              className={`rounded-lg px-3 py-1.5 font-medium transition ${
                scope === 'players'
                  ? 'bg-amber-500/20 text-amber-100 shadow-sm'
                  : 'text-[#9ab5a7] hover:text-[#f0e8da]'
              }`}
            >
              Players Only
            </button>
          </div>
        </div>
      </section>

      {scope === 'full' ? (
        <>
          {/* Pick-Inclusive Trade Leaderboard & Chart */}
          <div className="grid gap-6 xl:grid-cols-2">
            <section className="rounded-2xl border border-amber-500/20 bg-[#0c2017]/85 p-5 shadow-xl">
              <div className="mb-4 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <h2 className="font-serif text-lg font-semibold text-[#fbf5e8]">
                    {fullChartMetric === 'sell_buy'
                      ? 'Sell Alpha vs. Buy Alpha (Players + Picks)'
                      : fullChartMetric === 'net_alpha'
                      ? 'Post-Trade Timing Swing (Net Alpha)'
                      : 'Cumulative Hindsight Trade Value (Today)'}
                  </h2>
                  <p className="text-xs text-[#9ab5a7]">
                    {fullChartMetric === 'net_now'
                      ? 'Total value of assets acquired today minus assets sent away today'
                      : 'Includes players, future draft picks, and resolved 2026 rookies'}
                  </p>
                </div>
                <div className="inline-flex shrink-0 rounded-lg border border-emerald-900/80 bg-[#07150f] p-0.5 text-[11px]">
                  {(
                    [
                      { id: 'sell_buy', label: 'Sell vs Buy' },
                      { id: 'net_alpha', label: 'Net Swing' },
                      { id: 'net_now', label: 'Value Today' },
                    ] as const
                  ).map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setFullChartMetric(m.id)}
                      className={`rounded-md px-2 py-1 font-medium transition ${
                        fullChartMetric === m.id
                          ? 'bg-amber-500/20 text-amber-200'
                          : 'text-[#9ab5a7] hover:text-[#f0e8da]'
                      }`}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="h-[370px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={fullChartData}
                    layout="vertical"
                    margin={{ top: 4, right: 20, left: 16, bottom: 4 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#1a392b" horizontal={false} />
                    <XAxis
                      type="number"
                      stroke="#5e8270"
                      tick={{ fill: '#9ab5a7', fontSize: 11 }}
                      tickFormatter={(v: number) => `${(v / 1000).toFixed(0)}k`}
                    />
                    <YAxis
                      type="category"
                      dataKey="owner"
                      width={100}
                      stroke="#5e8270"
                      tick={{ fill: '#e8decb', fontSize: 11 }}
                    />
                    <ReferenceLine x={0} stroke="#5e8270" />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#07150f',
                        borderColor: '#9c7d36',
                        borderRadius: '0.75rem',
                        fontSize: '12px',
                      }}
                      formatter={(v: number) => formatDelta(v)}
                    />
                    {fullChartMetric === 'sell_buy' ? (
                      <Legend wrapperStyle={{ fontSize: '12px' }} />
                    ) : null}
                    {fullChartMetric === 'sell_buy' ? (
                      <Bar dataKey="Sell Alpha" fill="#38bdf8" radius={[0, 3, 3, 0]} />
                    ) : null}
                    {fullChartMetric === 'sell_buy' ? (
                      <Bar dataKey="Buy Alpha" fill="#a78bfa" radius={[0, 3, 3, 0]} />
                    ) : null}
                    {fullChartMetric === 'net_alpha' ? (
                      <Bar dataKey="Net Swing" radius={[0, 4, 4, 0]}>
                        {fullChartData.map((r) => (
                          <Cell
                            key={r.owner}
                            fill={r['Net Swing'] >= 0 ? '#34d399' : '#fb7185'}
                          />
                        ))}
                      </Bar>
                    ) : null}
                    {fullChartMetric === 'net_now' ? (
                      <Bar dataKey="Hindsight Value (Today)" radius={[0, 4, 4, 0]}>
                        {fullChartData.map((r) => (
                          <Cell
                            key={r.owner}
                            fill={r['Hindsight Value (Today)'] >= 0 ? '#34d399' : '#fb7185'}
                          />
                        ))}
                      </Bar>
                    ) : null}
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </section>

            <section className="rounded-2xl border border-amber-500/20 bg-[#0c2017]/85 p-5 shadow-xl">
              <h2 className="font-serif text-lg font-semibold text-[#fbf5e8]">
                Full-Deal Trade Leaderboard (Players + Picks)
              </h2>
              <p className="mb-4 text-xs text-[#9ab5a7]">
                Click any manager to filter the trade ledger below · Click headers to sort
              </p>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-emerald-900/70 text-[10px] uppercase text-[#9ab5a7]">
                      <th className="py-2 pr-2 font-medium">
                        <SortHeader
                          label="Owner"
                          columnKey="owner"
                          activeKey={fullSort}
                          direction={fullSortDir}
                          onSort={handleFullSort}
                          align="left"
                        />
                      </th>
                      <th className="px-1.5 py-2 font-medium">
                        <SortHeader
                          label="Deals"
                          columnKey="trades"
                          activeKey={fullSort}
                          direction={fullSortDir}
                          onSort={handleFullSort}
                        />
                      </th>
                      <th className="px-1.5 py-2 font-medium">
                        <SortHeader
                          label="At Trade"
                          title="Acquired minus Sent value on the day of the trade"
                          columnKey="netAtTrade"
                          activeKey={fullSort}
                          direction={fullSortDir}
                          onSort={handleFullSort}
                        />
                      </th>
                      <th className="px-1.5 py-2 font-medium text-emerald-300">
                        <SortHeader
                          label="Today"
                          title="Acquired minus Sent value today (including resolved rookies)"
                          columnKey="netNow"
                          activeKey={fullSort}
                          direction={fullSortDir}
                          onSort={handleFullSort}
                        />
                      </th>
                      <th className="px-1.5 py-2 font-medium text-sky-300">
                        <SortHeader
                          label="Sell"
                          columnKey="sellAlpha"
                          activeKey={fullSort}
                          direction={fullSortDir}
                          onSort={handleFullSort}
                        />
                      </th>
                      <th className="px-1.5 py-2 font-medium text-violet-300">
                        <SortHeader
                          label="Buy"
                          columnKey="buyAlpha"
                          activeKey={fullSort}
                          direction={fullSortDir}
                          onSort={handleFullSort}
                        />
                      </th>
                      <th className="pl-1.5 py-2 font-medium text-[#fbf5e8]">
                        <SortHeader
                          label="Net Swing"
                          title="Post-trade timing swing: Today - At Trade = Sell Alpha + Buy Alpha"
                          columnKey="netAlpha"
                          activeKey={fullSort}
                          direction={fullSortDir}
                          onSort={handleFullSort}
                        />
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-emerald-900/55 font-mono">
                    {sortedFullLeaderboard.map((row: FullTradeLeader) => {
                      const isFiltered = ledgerOwner === row.owner;
                      return (
                        <tr
                          key={row.owner}
                          onClick={() =>
                            setLedgerOwner((prev) => (prev === row.owner ? 'ALL' : row.owner))
                          }
                          className={`cursor-pointer transition ${
                            isFiltered ? 'bg-amber-500/15' : 'hover:bg-emerald-900/35'
                          }`}
                        >
                          <td className="py-2.5 pr-2 font-sans font-medium text-[#fbf5e8]">
                            {row.owner}
                          </td>
                          <td className="px-1.5 py-2.5 text-right text-[#9ab5a7]">{row.trades}</td>
                          <td
                            className={`px-1.5 py-2.5 text-right ${deltaColorClass(
                              row.netAtTrade
                            )}`}
                          >
                            {formatDelta(row.netAtTrade)}
                          </td>
                          <td
                            className={`px-1.5 py-2.5 text-right font-semibold ${deltaColorClass(
                              row.netNow
                            )}`}
                          >
                            {formatDelta(row.netNow)}
                          </td>
                          <td
                            className={`px-1.5 py-2.5 text-right ${deltaColorClass(row.sellAlpha)}`}
                          >
                            {formatDelta(row.sellAlpha)}
                          </td>
                          <td
                            className={`px-1.5 py-2.5 text-right ${deltaColorClass(row.buyAlpha)}`}
                          >
                            {formatDelta(row.buyAlpha)}
                          </td>
                          <td
                            className={`pl-1.5 py-2.5 text-right font-semibold ${deltaColorClass(
                              row.netAlpha
                            )}`}
                          >
                            {formatDelta(row.netAlpha)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </section>
          </div>

          {/* Full Trade Ledger (Players + Picks) */}
          <section className="rounded-2xl border border-amber-500/20 bg-[#0c2017]/85 p-5 shadow-xl">
            <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="font-serif text-lg font-semibold text-[#fbf5e8]">
                  Complete Trade Ledger ({filteredLedger.length} Deals)
                </h2>
                <p className="text-xs text-[#9ab5a7]">
                  Side-by-side breakdown of every player, future pick, and resolved 2026 rookie
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <select
                  aria-label="Filter trade ledger by manager"
                  value={ledgerOwner}
                  onChange={(e) => setLedgerOwner(e.target.value)}
                  className="rounded-lg border border-amber-500/30 bg-[#07150f] px-2.5 py-1.5 text-[#f0e8da] focus:border-amber-400 focus:outline-none"
                >
                  <option value="ALL">All Managers</option>
                  {owners.map((o) => (
                    <option key={o} value={o}>
                      {o}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => setPicksOnly((v) => !v)}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 font-medium transition ${
                    picksOnly
                      ? 'border-violet-500/50 bg-violet-500/15 text-violet-200'
                      : 'border-amber-500/30 bg-[#07150f] text-[#9ab5a7] hover:text-[#f0e8da]'
                  }`}
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  <span>Picks Included Only</span>
                </button>
              </div>
            </div>

            <div className="space-y-3">
              {filteredLedger.map((tr) => {
                const winner = [...tr.sides].sort((a, b) => b.netNow - a.netNow)[0];
                return (
                  <div
                    key={tr.transaction_id}
                    className="rounded-xl border border-emerald-900/70 bg-[#081711]/75 p-4"
                  >
                    <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-emerald-900/60 pb-2 text-xs">
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-[#fbf5e8]">
                          {formatFullDate(tr.trade_date)}
                        </span>
                        <span className="rounded bg-[#153325] px-1.5 py-0.5 font-mono text-[10px] text-[#d8d0c0]">
                          {tr.season} · Wk {tr.week}
                        </span>
                        {tr.has_picks ? (
                          <span className="rounded border border-violet-500/30 bg-violet-500/10 px-1.5 py-0.5 text-[10px] font-medium text-violet-300">
                            Includes Picks
                          </span>
                        ) : null}
                      </div>
                      {winner && winner.netNow > 0 ? (
                        <div className="font-mono text-[11px] text-emerald-400">
                          Today&apos;s edge: <strong>{winner.owner}</strong> (
                          {formatDelta(winner.netNow)})
                        </div>
                      ) : null}
                    </div>

                    <div className="grid gap-4 md:grid-cols-2">
                      {tr.sides.map((side) => (
                        <div
                          key={`${tr.transaction_id}-${side.roster_id}`}
                          className={`rounded-lg border p-3 ${
                            ledgerOwner === side.owner
                              ? 'border-amber-400/45 bg-amber-950/20'
                              : 'border-emerald-900/80 bg-[#0d2219]/75'
                          }`}
                        >
                          <div className="mb-2 flex items-center justify-between gap-2">
                            <div>
                              <span className="text-xs font-semibold text-[#fbf5e8]">
                                {side.owner} received
                              </span>
                              <span className="ml-1.5 text-[11px] text-[#739282]">
                                ({side.team_name})
                              </span>
                            </div>
                            <div className="flex items-center gap-2 font-mono text-[11px]">
                              <span className="text-[#9ab5a7]" title="Net value on trade day">
                                Day 0: {formatDelta(side.netAtTrade)}
                              </span>
                              <span
                                className={`font-semibold ${deltaColorClass(side.netNow)}`}
                                title="Net value today"
                              >
                                Now: {formatDelta(side.netNow)}
                              </span>
                            </div>
                          </div>

                          <div className="space-y-1.5">
                            {side.acquired.length === 0 ? (
                              <div className="text-[11px] text-[#739282] italic">FAAB / Cash</div>
                            ) : (
                              side.acquired.map((asset, idx) => (
                                <div
                                  key={`${side.roster_id}-${asset.name}-${idx}`}
                                  className="flex items-center justify-between gap-2 text-xs"
                                >
                                  <div className="flex min-w-0 items-center gap-1.5">
                                    <PositionBadge
                                      position={asset.kind === 'pick' ? 'PICK' : asset.position}
                                    />
                                    <span className="truncate text-[#f0e8da]">{asset.name}</span>
                                    {asset.kind === 'pick' && asset.resolvedPosition ? (
                                      <span className="text-[10px] text-[#739282]">
                                        {asset.resolvedPosition}
                                      </span>
                                    ) : null}
                                  </div>
                                  <div className="shrink-0 font-mono text-[11px]">
                                    <span className="text-[#9ab5a7]">
                                      {formatValue(asset.valueAtTrade)} →{' '}
                                      {formatValue(asset.valueNow)}
                                    </span>
                                    <span
                                      className={`ml-1.5 font-semibold ${deltaColorClass(
                                        asset.delta
                                      )}`}
                                    >
                                      ({formatDelta(asset.delta)})
                                    </span>
                                  </div>
                                </div>
                              ))
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        </>
      ) : (
        <>
          {/* Players-Only View Toggle */}
          <div className="flex justify-end">
            <div className="inline-flex rounded-xl border border-amber-500/30 bg-[#07150f] p-1 text-xs">
              {(
                [
                  { id: 'combined', label: 'Combined (Net)' },
                  { id: 'sell', label: 'Sell Side' },
                  { id: 'buy', label: 'Buy Side' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setTradeView(opt.id)}
                  className={`rounded-lg px-3 py-1.5 font-medium transition ${
                    tradeView === opt.id
                      ? 'bg-amber-500/20 text-amber-100 shadow-sm'
                      : 'text-[#9ab5a7] hover:text-[#f0e8da]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {tradeView === 'combined' ? (
            <>
              <div className="grid gap-6 xl:grid-cols-2">
                <section className="rounded-2xl border border-amber-500/20 bg-[#0c2017]/85 p-5 shadow-xl">
                  <h2 className="font-serif text-lg font-semibold text-[#fbf5e8]">
                    Sell Alpha vs. Buy Alpha (Players Only)
                  </h2>
                  <p className="mb-4 text-xs text-[#9ab5a7]">
                    Ordered by Net Trade Alpha (Sell + Buy) · Zero-sum across all player transfers
                  </p>
                  <div className="h-[370px] w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart
                        data={combinedChartData}
                        layout="vertical"
                        margin={{ top: 4, right: 20, left: 16, bottom: 4 }}
                      >
                        <CartesianGrid strokeDasharray="3 3" stroke="#1a392b" horizontal={false} />
                        <XAxis
                          type="number"
                          stroke="#5e8270"
                          tick={{ fill: '#9ab5a7', fontSize: 11 }}
                          tickFormatter={(v: number) => `${(v / 1000).toFixed(0)}k`}
                        />
                        <YAxis
                          type="category"
                          dataKey="owner"
                          width={100}
                          stroke="#5e8270"
                          tick={{ fill: '#e8decb', fontSize: 11 }}
                        />
                        <ReferenceLine x={0} stroke="#5e8270" />
                        <Tooltip
                          contentStyle={{
                            backgroundColor: '#07150f',
                            borderColor: '#9c7d36',
                            borderRadius: '0.75rem',
                            fontSize: '12px',
                          }}
                          formatter={(v: number) => formatDelta(v)}
                        />
                        <Legend wrapperStyle={{ fontSize: '12px' }} />
                        <Bar dataKey="Sell Alpha" fill="#38bdf8" radius={[0, 3, 3, 0]} />
                        <Bar dataKey="Buy Alpha" fill="#a78bfa" radius={[0, 3, 3, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </section>

                <section className="rounded-2xl border border-amber-500/20 bg-[#0c2017]/85 p-5 shadow-xl">
                  <h2 className="font-serif text-lg font-semibold text-[#fbf5e8]">
                    Player-Only Trade Alpha Leaderboard
                  </h2>
                  <p className="mb-4 text-xs text-[#9ab5a7]">
                    Click column headers to sort by Net, Sell, Buy, or Volume
                  </p>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="border-b border-emerald-900/70 text-[11px] uppercase text-[#9ab5a7]">
                          <th className="py-2 pr-2 font-medium">
                            <SortHeader
                              label="Owner"
                              columnKey="owner"
                              activeKey={combinedSort}
                              direction={combinedSortDir}
                              onSort={handleCombinedSort}
                              align="left"
                            />
                          </th>
                          <th className="px-2 py-2 font-medium">
                            <SortHeader
                              label="S / B"
                              columnKey="totalTrades"
                              activeKey={combinedSort}
                              direction={combinedSortDir}
                              onSort={handleCombinedSort}
                            />
                          </th>
                          <th className="px-2 py-2 font-medium text-sky-300">
                            <SortHeader
                              label="Sell Alpha"
                              columnKey="sellAlpha"
                              activeKey={combinedSort}
                              direction={combinedSortDir}
                              onSort={handleCombinedSort}
                            />
                          </th>
                          <th className="px-2 py-2 font-medium text-violet-300">
                            <SortHeader
                              label="Buy Alpha"
                              columnKey="buyAlpha"
                              activeKey={combinedSort}
                              direction={combinedSortDir}
                              onSort={handleCombinedSort}
                            />
                          </th>
                          <th className="pl-2 py-2 font-medium text-[#fbf5e8]">
                            <SortHeader
                              label="Net Alpha"
                              columnKey="netAlpha"
                              activeKey={combinedSort}
                              direction={combinedSortDir}
                              onSort={handleCombinedSort}
                            />
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-emerald-900/55 font-mono">
                        {sortedCombined.map((row: CombinedTradeAlphaLeader) => (
                          <tr key={row.owner} className="hover:bg-emerald-900/30">
                            <td className="py-2.5 pr-2 font-sans font-medium text-[#fbf5e8]">
                              {row.owner}
                            </td>
                            <td className="px-2 py-2.5 text-right text-[#9ab5a7]">
                              {row.sells} / {row.buys}
                            </td>
                            <td
                              className={`px-2 py-2.5 text-right ${deltaColorClass(
                                row.sellAlpha
                              )}`}
                            >
                              {formatDelta(row.sellAlpha)}
                            </td>
                            <td
                              className={`px-2 py-2.5 text-right ${deltaColorClass(row.buyAlpha)}`}
                            >
                              {formatDelta(row.buyAlpha)}
                            </td>
                            <td
                              className={`pl-2 py-2.5 text-right font-semibold ${deltaColorClass(
                                row.netAlpha
                              )}`}
                            >
                              {formatDelta(row.netAlpha)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </section>
              </div>

              <div className="grid gap-6 xl:grid-cols-2">
                <TradeListCard
                  title="Best Sells (Sold at the Peak)"
                  subtitle="Players traded away before their dynasty value dropped"
                  trades={bestSells}
                  perspective="sell"
                />
                <TradeListCard
                  title="Best Buys (Buy-Low Wins)"
                  subtitle="Players acquired via trade who surged for their new owner"
                  trades={bestBuys}
                  perspective="buy"
                />
              </div>
            </>
          ) : tradeView === 'sell' ? (
            <>
              <SingleSideSection
                title="Sell-Side Trade Alpha Leaderboard"
                subtitle="Positive = sold players whose value later declined · Negative = sold too early"
                tableTitle="Manager Sell Timing Stats"
                countLabel="Trades Out"
                tooltipLabel="Total Sell Alpha"
                rows={sellLeaderboard}
              />
              <div className="grid gap-6 xl:grid-cols-2">
                <TradeListCard
                  title="Best Sells (Peak Timing)"
                  subtitle="Players traded away before their dynasty value dropped"
                  trades={bestSells}
                  perspective="sell"
                />
                <TradeListCard
                  title="Sold Too Early (Missed Upside)"
                  subtitle="Players traded away who surged for their new owner"
                  trades={soldTooEarly}
                  perspective="sell"
                />
              </div>
            </>
          ) : (
            <>
              <SingleSideSection
                title="Buy-Side Trade Alpha Leaderboard"
                subtitle="Positive = acquired players who gained value after the trade · Negative = bought high"
                tableTitle="Manager Buy Timing Stats"
                countLabel="Trades In"
                tooltipLabel="Total Buy Alpha"
                rows={buyLeaderboard}
              />
              <div className="grid gap-6 xl:grid-cols-2">
                <TradeListCard
                  title="Best Buys (Buy-Low Wins)"
                  subtitle="Players acquired via trade who surged for their new owner"
                  trades={bestBuys}
                  perspective="buy"
                />
                <TradeListCard
                  title="Bought High (Post-Trade Drops)"
                  subtitle="Players acquired via trade whose dynasty value fell afterward"
                  trades={boughtHigh}
                  perspective="buy"
                />
              </div>
            </>
          )}
        </>
      )}

      {/* Player Tenures: Biggest Gainers & Losers */}
      <section className="rounded-2xl border border-amber-500/20 bg-[#0c2017]/85 p-5 shadow-xl">
        <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="font-serif text-lg font-semibold text-[#fbf5e8]">
              Player Tenures — Biggest Gainers & Losers
            </h2>
            <p className="text-xs text-[#9ab5a7]">
              Value created or lost while a player stayed continuously with one owner
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <select
              value={ownerFilter}
              onChange={(e) => setOwnerFilter(e.target.value)}
              className="rounded-lg border border-amber-500/30 bg-[#07150f] px-2.5 py-1.5 text-[#f0e8da] focus:border-amber-400 focus:outline-none"
            >
              <option value="ALL">All Owners</option>
              {owners.map((o) => (
                <option key={o} value={o}>
                  {o}
                </option>
              ))}
            </select>
            <div className="inline-flex rounded-lg border border-emerald-900/80 bg-[#07150f] p-0.5">
              {['ALL', 'QB', 'RB', 'WR', 'TE'].map((pos) => (
                <button
                  key={pos}
                  type="button"
                  onClick={() => setPosFilter(pos)}
                  className={`rounded-md px-2.5 py-1 font-medium transition ${
                    posFilter === pos
                      ? 'bg-[#173829] text-[#fbf5e8]'
                      : 'text-[#9ab5a7] hover:text-[#f0e8da]'
                  }`}
                >
                  {pos}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="grid gap-6 xl:grid-cols-2">
          <TenureTable title="Top Value Gainers" rows={biggestGainers} />
          <TenureTable title="Biggest Value Losers" rows={biggestLosers} />
        </div>
      </section>
    </div>
  );
}

type SingleSideSortKey = 'owner' | 'trades' | 'totalAlpha' | 'averageAlpha' | 'medianAlpha';

function SingleSideSection({
  title,
  subtitle,
  tableTitle,
  countLabel,
  tooltipLabel,
  rows,
}: {
  title: string;
  subtitle: string;
  tableTitle: string;
  countLabel: string;
  tooltipLabel: string;
  rows: TradeAlphaLeader[];
}) {
  const getVal = useCallback((r: TradeAlphaLeader, key: SingleSideSortKey) => r[key], []);
  const { sortedRows, sortKey, sortDir, toggleSort } = useTableSort<
    TradeAlphaLeader,
    SingleSideSortKey
  >(rows, 'totalAlpha', 'desc', getVal, ['owner']);

  return (
    <div className="grid gap-6 xl:grid-cols-2">
      <section className="rounded-2xl border border-amber-500/20 bg-[#0c2017]/85 p-5 shadow-xl">
        <h2 className="font-serif text-lg font-semibold text-[#fbf5e8]">{title}</h2>
        <p className="mb-4 text-xs text-[#9ab5a7]">{subtitle}</p>
        <div className="h-[340px] w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart
              data={rows}
              layout="vertical"
              margin={{ top: 4, right: 20, left: 16, bottom: 4 }}
            >
              <CartesianGrid strokeDasharray="3 3" stroke="#1a392b" horizontal={false} />
              <XAxis
                type="number"
                stroke="#5e8270"
                tick={{ fill: '#9ab5a7', fontSize: 11 }}
                tickFormatter={(v: number) => `${(v / 1000).toFixed(0)}k`}
              />
              <YAxis
                type="category"
                dataKey="owner"
                width={100}
                stroke="#5e8270"
                tick={{ fill: '#e8decb', fontSize: 11 }}
              />
              <ReferenceLine x={0} stroke="#5e8270" />
              <Tooltip
                contentStyle={{
                  backgroundColor: '#07150f',
                  borderColor: '#9c7d36',
                  borderRadius: '0.75rem',
                  fontSize: '12px',
                }}
                formatter={(v: number) => [formatDelta(v), tooltipLabel]}
              />
              <Bar dataKey="totalAlpha" radius={[0, 4, 4, 0]}>
                {rows.map((row) => (
                  <Cell key={row.owner} fill={row.totalAlpha >= 0 ? '#34d399' : '#fb7185'} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      </section>

      <section className="rounded-2xl border border-amber-500/20 bg-[#0c2017]/85 p-5 shadow-xl">
        <h2 className="font-serif text-lg font-semibold text-[#fbf5e8]">{tableTitle}</h2>
        <p className="mb-4 text-xs text-[#9ab5a7]">
          Direct player transfers detected across consecutive snapshots (All History)
        </p>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-emerald-900/70 text-[11px] uppercase text-[#9ab5a7]">
                <th className="py-2 pr-2 font-medium">
                  <SortHeader
                    label="Owner"
                    columnKey="owner"
                    activeKey={sortKey}
                    direction={sortDir}
                    onSort={toggleSort}
                    align="left"
                  />
                </th>
                <th className="px-2 py-2 font-medium">
                  <SortHeader
                    label={countLabel}
                    columnKey="trades"
                    activeKey={sortKey}
                    direction={sortDir}
                    onSort={toggleSort}
                  />
                </th>
                <th className="px-2 py-2 font-medium">
                  <SortHeader
                    label="Total Alpha"
                    columnKey="totalAlpha"
                    activeKey={sortKey}
                    direction={sortDir}
                    onSort={toggleSort}
                  />
                </th>
                <th className="px-2 py-2 font-medium">
                  <SortHeader
                    label="Avg Alpha"
                    columnKey="averageAlpha"
                    activeKey={sortKey}
                    direction={sortDir}
                    onSort={toggleSort}
                  />
                </th>
                <th className="pl-2 py-2 font-medium">
                  <SortHeader
                    label="Median Alpha"
                    columnKey="medianAlpha"
                    activeKey={sortKey}
                    direction={sortDir}
                    onSort={toggleSort}
                  />
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-emerald-900/55 font-mono">
              {sortedRows.map((row) => (
                <tr key={row.owner} className="hover:bg-emerald-900/30">
                  <td className="py-2.5 pr-2 font-sans font-medium text-[#fbf5e8]">{row.owner}</td>
                  <td className="px-2 py-2.5 text-right text-[#d8d0c0]">{row.trades}</td>
                  <td
                    className={`px-2 py-2.5 text-right font-semibold ${deltaColorClass(
                      row.totalAlpha
                    )}`}
                  >
                    {formatDelta(row.totalAlpha)}
                  </td>
                  <td className={`px-2 py-2.5 text-right ${deltaColorClass(row.averageAlpha)}`}>
                    {formatDelta(row.averageAlpha)}
                  </td>
                  <td className={`pl-2 py-2.5 text-right ${deltaColorClass(row.medianAlpha)}`}>
                    {formatDelta(row.medianAlpha)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

type TradeListSortKey = 'player' | 'actor' | 'end_value' | 'alpha';

function TradeListCard({
  title,
  subtitle,
  trades,
  perspective,
}: {
  title: string;
  subtitle: string;
  trades: PlayerTenureRow[];
  perspective: 'sell' | 'buy';
}) {
  const getVal = useCallback(
    (t: PlayerTenureRow, key: TradeListSortKey) => {
      if (key === 'player') return t.player?.name ?? '';
      if (key === 'actor') return perspective === 'sell' ? t.owner : t.next_owner ?? '';
      if (key === 'end_value') return t.end_value;
      return perspective === 'sell'
        ? t.trade_alpha
        : t.trade_alpha !== null
        ? -t.trade_alpha
        : null;
    },
    [perspective]
  );

  const defaultDir = title.includes('Early') || title.includes('High') ? 'asc' : 'desc';
  const { sortedRows, sortKey, sortDir, toggleSort } = useTableSort<
    PlayerTenureRow,
    TradeListSortKey
  >(trades, 'alpha', defaultDir, getVal, ['player', 'actor']);

  return (
    <section className="rounded-2xl border border-amber-500/20 bg-[#0c2017]/85 p-5 shadow-xl">
      <h3 className="font-serif text-base font-semibold text-[#fbf5e8]">{title}</h3>
      <p className="mb-3 text-xs text-[#9ab5a7]">{subtitle}</p>
      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead>
            <tr className="border-b border-emerald-900/70 text-[11px] uppercase text-[#9ab5a7]">
              <th className="py-2 pr-2 font-medium">
                <SortHeader
                  label="Player"
                  columnKey="player"
                  activeKey={sortKey}
                  direction={sortDir}
                  onSort={toggleSort}
                  align="left"
                />
              </th>
              <th className="px-2 py-2 font-medium">
                <SortHeader
                  label={perspective === 'sell' ? 'Seller → Buyer' : 'Buyer ← Seller'}
                  columnKey="actor"
                  activeKey={sortKey}
                  direction={sortDir}
                  onSort={toggleSort}
                  align="left"
                />
              </th>
              <th className="px-2 py-2 font-medium">
                <SortHeader
                  label="At Trade → After"
                  columnKey="end_value"
                  activeKey={sortKey}
                  direction={sortDir}
                  onSort={toggleSort}
                />
              </th>
              <th className="pl-2 py-2 font-medium">
                <SortHeader
                  label={perspective === 'sell' ? 'Sell Alpha' : 'Buy Alpha'}
                  columnKey="alpha"
                  activeKey={sortKey}
                  direction={sortDir}
                  onSort={toggleSort}
                />
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-emerald-900/55">
            {sortedRows.map((t) => {
              const alpha =
                perspective === 'sell'
                  ? t.trade_alpha
                  : t.trade_alpha !== null
                  ? -t.trade_alpha
                  : null;
              return (
                <tr
                  key={`${perspective}-${t.player_id}-${t.tenure_index}`}
                  className="hover:bg-emerald-900/30"
                >
                  <td className="py-2.5 pr-2">
                    <div className="flex items-center gap-2">
                      <PositionBadge position={t.player?.position ?? '—'} />
                      <div>
                        <div className="font-medium text-[#fbf5e8]">
                          {t.player?.name ?? `#${t.player_id}`}
                        </div>
                        <div className="text-[10px] text-[#739282]">
                          {formatFullDate(t.tenure_end)}
                        </div>
                      </div>
                    </div>
                  </td>
                  <td className="px-2 py-2.5 text-[#d8d0c0]">
                    {perspective === 'sell' ? (
                      <>
                        <span className="font-medium text-[#fbf5e8]">{t.owner}</span>
                        <span className="mx-1 text-[#739282]">→</span>
                        <span className="text-[#9ab5a7]">{t.next_owner}</span>
                      </>
                    ) : (
                      <>
                        <span className="font-medium text-[#fbf5e8]">{t.next_owner}</span>
                        <span className="mx-1 text-[#739282]">←</span>
                        <span className="text-[#9ab5a7]">{t.owner}</span>
                      </>
                    )}
                  </td>
                  <td className="px-2 py-2.5 text-right font-mono text-[#d8d0c0]">
                    {formatValue(t.end_value)} → {formatValue(t.next_end_value)}
                  </td>
                  <td
                    className={`pl-2 py-2.5 text-right font-mono font-semibold ${deltaColorClass(
                      alpha
                    )}`}
                  >
                    {formatDelta(alpha)}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}

type TenureSortKey = 'player' | 'owner' | 'end_value' | 'days' | 'value_change';

function TenureTable({ title, rows }: { title: string; rows: PlayerTenureRow[] }) {
  const getVal = useCallback((t: PlayerTenureRow, key: TenureSortKey) => {
    if (key === 'player') return t.player?.name ?? '';
    return t[key];
  }, []);

  const defaultDir = title.includes('Loser') ? 'asc' : 'desc';
  const { sortedRows, sortKey, sortDir, toggleSort } = useTableSort<
    PlayerTenureRow,
    TenureSortKey
  >(rows, 'value_change', defaultDir, getVal, ['player', 'owner']);

  return (
    <div>
      <h3 className="mb-2 text-sm font-semibold text-[#f0e8da]">{title}</h3>
      <div className="overflow-x-auto rounded-xl border border-emerald-900/70 bg-[#081711]/70">
        <table className="w-full text-left text-xs">
          <thead>
            <tr className="border-b border-emerald-900/70 text-[11px] uppercase text-[#9ab5a7]">
              <th className="px-3 py-2 font-medium">
                <SortHeader
                  label="Player"
                  columnKey="player"
                  activeKey={sortKey}
                  direction={sortDir}
                  onSort={toggleSort}
                  align="left"
                />
              </th>
              <th className="px-2 py-2 font-medium">
                <SortHeader
                  label="Owner"
                  columnKey="owner"
                  activeKey={sortKey}
                  direction={sortDir}
                  onSort={toggleSort}
                  align="left"
                />
              </th>
              <th className="px-2 py-2 font-medium">
                <SortHeader
                  label="Start → End"
                  columnKey="end_value"
                  activeKey={sortKey}
                  direction={sortDir}
                  onSort={toggleSort}
                />
              </th>
              <th className="px-2 py-2 font-medium">
                <SortHeader
                  label="Days"
                  columnKey="days"
                  activeKey={sortKey}
                  direction={sortDir}
                  onSort={toggleSort}
                />
              </th>
              <th className="px-3 py-2 font-medium">
                <SortHeader
                  label="Change"
                  columnKey="value_change"
                  activeKey={sortKey}
                  direction={sortDir}
                  onSort={toggleSort}
                />
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-emerald-900/55">
            {sortedRows.map((t) => (
              <tr key={`${t.player_id}-${t.tenure_index}`} className="hover:bg-emerald-900/30">
                <td className="px-3 py-2">
                  <div className="flex items-center gap-2">
                    <PositionBadge position={t.player?.position ?? '—'} />
                    <span className="font-medium text-[#fbf5e8]">
                      {t.player?.name ?? `#${t.player_id}`}
                    </span>
                  </div>
                </td>
                <td className="px-2 py-2 text-[#d8d0c0]">{t.owner}</td>
                <td className="px-2 py-2 text-right font-mono text-[#9ab5a7]">
                  {formatValue(t.start_value)} → {formatValue(t.end_value)}
                </td>
                <td className="px-2 py-2 text-right font-mono text-[#9ab5a7]">{t.days}d</td>
                <td
                  className={`px-3 py-2 text-right font-mono font-semibold ${deltaColorClass(
                    t.value_change
                  )}`}
                >
                  {formatDelta(t.value_change)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
