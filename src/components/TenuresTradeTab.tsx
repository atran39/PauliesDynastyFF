'use client';

import { useCallback, useMemo, useState } from 'react';
import { usePersistedState } from '@/lib/usePersistedState';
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
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  HelpCircle,
  Search,
  Sparkles,
} from 'lucide-react';
import { PositionBadge } from './PositionBadge';
import { SortHeader, useTableSort } from './SortableTable';
import { summarizeFullTrades, summarizeTradeAlpha } from '@/lib/analytics';
import { deltaColorClass, formatDelta, formatFullDate, formatValue } from '@/lib/format';
import { truncateChartLabel, useIsMobile } from '@/lib/useIsMobile';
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
  selectedSeason?: number | 'all';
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
type LedgerSortKey = 'newest' | 'oldest' | 'biggest_edge' | 'most_assets';

const LEDGER_PAGE_SIZE = 10;

export function TenuresTradeTab({
  playerTenures,
  sleeperTrades,
  owners,
  selectedSeason,
}: TenuresTradeTabProps) {
  void selectedSeason;
  const isMobile = useIsMobile();
  const [scope, setScope] = usePersistedState<TradeScope>(
    'trades:scope',
    sleeperTrades.length > 0 ? 'full' : 'players'
  );
  const [fullChartMetric, setFullChartMetric] = usePersistedState<FullChartMetric>(
    'trades:fullChartMetric',
    'sell_buy'
  );
  const [ledgerOwner, setLedgerOwner] = usePersistedState<string>('trades:ledgerOwner', 'ALL');
  const [picksOnly, setPicksOnly] = usePersistedState<boolean>('trades:picksOnly', false);
  const [ledgerSearch, setLedgerSearch] = useState('');
  const [ledgerSort, setLedgerSort] = usePersistedState<LedgerSortKey>(
    'trades:ledgerSort',
    'newest'
  );
  const [ledgerPage, setLedgerPage] = useState(1);
  const [showAllLedger, setShowAllLedger] = useState(false);
  const [expandedTrades, setExpandedTrades] = useState<Set<string>>(() => new Set());

  const [tradeView, setTradeView] = usePersistedState<TradeViewMode>('trades:tradeView', 'combined');
  const [ownerFilter, setOwnerFilter] = usePersistedState<string>('trades:ownerFilter', 'ALL');
  const [posFilter, setPosFilter] = usePersistedState<string>('trades:posFilter', 'ALL');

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
    const q = ledgerSearch.trim().toLowerCase();
    const filtered = sleeperTrades.filter((tr) => {
      if (picksOnly && !tr.has_picks) return false;
      if (ledgerOwner !== 'ALL' && !tr.sides.some((s) => s.owner === ledgerOwner)) return false;
      if (q) {
        const matchesSide = tr.sides.some(
          (s) =>
            s.owner.toLowerCase().includes(q) ||
            s.team_name.toLowerCase().includes(q) ||
            s.acquired.some((a) => a.name.toLowerCase().includes(q))
        );
        if (!matchesSide) return false;
      }
      return true;
    });

    const getMaxEdge = (tr: SleeperTradeRecord) =>
      Math.max(0, ...tr.sides.map((s) => Math.abs(s.netNow)));
    const getAssetCount = (tr: SleeperTradeRecord) =>
      tr.sides.reduce((sum, s) => sum + s.acquired.length, 0);

    return [...filtered].sort((a, b) => {
      if (ledgerSort === 'oldest') return a.trade_date.localeCompare(b.trade_date);
      if (ledgerSort === 'biggest_edge') return getMaxEdge(b) - getMaxEdge(a);
      if (ledgerSort === 'most_assets') return getAssetCount(b) - getAssetCount(a);
      return b.trade_date.localeCompare(a.trade_date);
    });
  }, [sleeperTrades, ledgerOwner, picksOnly, ledgerSearch, ledgerSort]);

  const totalLedgerPages = Math.max(1, Math.ceil(filteredLedger.length / LEDGER_PAGE_SIZE));
  const safeLedgerPage = Math.min(ledgerPage, totalLedgerPages);
  const visibleLedger = useMemo(() => {
    if (showAllLedger) return filteredLedger;
    const start = (safeLedgerPage - 1) * LEDGER_PAGE_SIZE;
    return filteredLedger.slice(start, start + LEDGER_PAGE_SIZE);
  }, [filteredLedger, safeLedgerPage, showAllLedger]);

  const allVisibleExpanded =
    visibleLedger.length > 0 &&
    visibleLedger.every((tr) => expandedTrades.has(tr.transaction_id));

  const toggleTradeExpanded = useCallback((txId: string) => {
    setExpandedTrades((prev) => {
      const next = new Set(prev);
      if (next.has(txId)) next.delete(txId);
      else next.add(txId);
      return next;
    });
  }, []);

  const toggleExpandAllVisible = useCallback(() => {
    setExpandedTrades((prev) => {
      const next = new Set(prev);
      if (allVisibleExpanded) {
        for (const tr of visibleLedger) next.delete(tr.transaction_id);
      } else {
        for (const tr of visibleLedger) next.add(tr.transaction_id);
      }
      return next;
    });
  }, [allVisibleExpanded, visibleLedger]);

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
      <section className="rounded-2xl border border-[#d6be88] bg-gradient-to-br from-[#fffdf9] via-[#faf4e8] to-[#f8eaec] p-5 shadow-sm shadow-[#3d2e17]/5">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-sm font-semibold text-[#1c1915]">
              <HelpCircle className="h-4 w-4 text-sky-700" />
              <span>
                {scope === 'full'
                  ? 'Full Trade Alpha (Players + Draft Picks + Resolved Rookies)'
                  : 'Player-Only Trade Alpha (Snapshot Ownership Transfers)'}
              </span>
            </div>
            {scope === 'full' ? (
              <p className="max-w-3xl text-xs leading-relaxed text-[#3b352c]">
                Powered by complete Sleeper trade transactions ({fullSummary.totalTrades} deals,{' '}
                {fullSummary.tradesWithPicks} including draft picks). Future picks are valued at
                FantasyCalc market value on trade day vs. today; already-drafted{' '}
                <strong className="text-[#1c1915]">2026 picks resolve to the exact rookie drafted</strong>
                . <span className="font-semibold text-sky-700">Sell Alpha</span> = value saved on
                assets sent away;{' '}
                <span className="font-semibold text-violet-700">Buy Alpha</span> = value gained on
                assets acquired;{' '}
                <strong className="text-[#1c1915]">Net Swing (Sell + Buy)</strong> = post-trade timing
                alpha (strictly zero-sum across the league).
              </p>
            ) : (
              <p className="max-w-3xl text-xs leading-relaxed text-[#3b352c]">
                Tracks individual player transfers across consecutive snapshots (excluding draft
                picks). <span className="font-semibold text-sky-700">Sell Alpha</span> = value at
                trade minus value after;{' '}
                <span className="font-semibold text-violet-700">Buy Alpha</span> = value after
                minus value at trade;{' '}
                <strong className="text-[#1c1915]">Combined Net Alpha</strong> is strictly zero-sum.
              </p>
            )}
          </div>

          <div className="inline-flex shrink-0 self-center rounded-xl border border-[#d7c9ae] bg-[#fffdf9] p-1 text-xs lg:self-auto">
            <button
              type="button"
              onClick={() => setScope('full')}
              className={`rounded-lg px-3 py-1.5 font-medium transition ${
                scope === 'full'
                  ? 'bg-[#9e1f2e] text-[#fffdf9] shadow-xs'
                  : 'text-[#645b4e] hover:text-[#2c261f]'
              }`}
            >
              Players + Picks ({fullSummary.totalTrades})
            </button>
            <button
              type="button"
              onClick={() => setScope('players')}
              className={`rounded-lg px-3 py-1.5 font-medium transition ${
                scope === 'players'
                  ? 'bg-[#9e1f2e] text-[#fffdf9] shadow-xs'
                  : 'text-[#645b4e] hover:text-[#2c261f]'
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
            <section className="min-w-0 rounded-2xl border border-[#dfd2b8] bg-[#fffdf9] p-3.5 shadow-sm shadow-[#3d2e17]/5 sm:p-5">
              <div className="mb-4 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <h2 className="font-serif text-lg font-semibold text-[#1c1915]">
                    {fullChartMetric === 'sell_buy'
                      ? 'Sell Alpha vs. Buy Alpha (Players + Picks)'
                      : fullChartMetric === 'net_alpha'
                      ? 'Post-Trade Timing Swing (Net Alpha)'
                      : 'Cumulative Hindsight Trade Value (Today)'}
                  </h2>
                  <p className="text-xs text-[#645b4e]">
                    {fullChartMetric === 'net_now'
                      ? 'Total value of assets acquired today minus assets sent away today'
                      : 'Includes players, future draft picks, and resolved 2026 rookies'}
                  </p>
                </div>
                <div className="inline-flex shrink-0 self-center rounded-lg border border-[#dfd2b8] bg-[#f4ede0] p-0.5 text-[11px] sm:self-auto">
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
                          ? 'bg-[#9e1f2e] text-[#fffdf9]'
                          : 'text-[#645b4e] hover:text-[#2c261f]'
                      }`}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="h-[320px] w-full min-w-0 overflow-hidden sm:h-[370px]">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={fullChartData}
                    layout="vertical"
                    margin={
                      isMobile
                        ? { top: 4, right: 10, left: 0, bottom: 4 }
                        : { top: 4, right: 20, left: 16, bottom: 4 }
                    }
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#e6dcc8" horizontal={false} />
                    <XAxis
                      type="number"
                      stroke="#8c806d"
                      tick={{ fill: '#645b4e', fontSize: isMobile ? 10 : 11 }}
                      tickFormatter={(v: number) => `${(v / 1000).toFixed(0)}k`}
                    />
                    <YAxis
                      type="category"
                      dataKey="owner"
                      width={isMobile ? 74 : 100}
                      stroke="#8c806d"
                      tick={{ fill: '#2c261f', fontSize: isMobile ? 10 : 11 }}
                      tickFormatter={(v) => (isMobile ? truncateChartLabel(String(v), 10) : String(v))}
                    />
                    <ReferenceLine x={0} stroke="#8c806d" />
                    <Tooltip
                      allowEscapeViewBox={{ x: false, y: false }}
                      contentStyle={{
                        backgroundColor: '#fffdf9',
                        borderColor: '#d6be88',
                        color: '#1c1915',
                        borderRadius: '0.75rem',
                        fontSize: '12px',
                      }}
                      formatter={(v: number) => formatDelta(v)}
                    />
                    {fullChartMetric === 'sell_buy' ? (
                      <Legend wrapperStyle={{ fontSize: isMobile ? '11px' : '12px' }} />
                    ) : null}
                    {fullChartMetric === 'sell_buy' ? (
                      <Bar dataKey="Sell Alpha" fill="#0284c7" radius={[0, 3, 3, 0]} />
                    ) : null}
                    {fullChartMetric === 'sell_buy' ? (
                      <Bar dataKey="Buy Alpha" fill="#7c3aed" radius={[0, 3, 3, 0]} />
                    ) : null}
                    {fullChartMetric === 'net_alpha' ? (
                      <Bar dataKey="Net Swing" radius={[0, 4, 4, 0]}>
                        {fullChartData.map((r) => (
                          <Cell
                            key={r.owner}
                            fill={r['Net Swing'] >= 0 ? '#15803d' : '#be123c'}
                          />
                        ))}
                      </Bar>
                    ) : null}
                    {fullChartMetric === 'net_now' ? (
                      <Bar dataKey="Hindsight Value (Today)" radius={[0, 4, 4, 0]}>
                        {fullChartData.map((r) => (
                          <Cell
                            key={r.owner}
                            fill={r['Hindsight Value (Today)'] >= 0 ? '#15803d' : '#be123c'}
                          />
                        ))}
                      </Bar>
                    ) : null}
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </section>

            <section className="min-w-0 rounded-2xl border border-[#dfd2b8] bg-[#fffdf9] p-3.5 shadow-sm shadow-[#3d2e17]/5 sm:p-5">
              <h2 className="font-serif text-lg font-semibold text-[#1c1915]">
                Full-Deal Trade Leaderboard (Players + Picks)
              </h2>
              <p className="mb-4 text-xs text-[#645b4e]">
                Click any manager to filter the trade ledger below · Click headers to sort
              </p>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-[#e6dcc8] text-[10px] uppercase text-[#645b4e]">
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
                      <th className="px-1.5 py-2 font-medium text-emerald-700">
                        <SortHeader
                          label="Today"
                          title="Acquired minus Sent value today (including resolved rookies)"
                          columnKey="netNow"
                          activeKey={fullSort}
                          direction={fullSortDir}
                          onSort={handleFullSort}
                        />
                      </th>
                      <th className="px-1.5 py-2 font-medium text-sky-700">
                        <SortHeader
                          label="Sell"
                          columnKey="sellAlpha"
                          activeKey={fullSort}
                          direction={fullSortDir}
                          onSort={handleFullSort}
                        />
                      </th>
                      <th className="px-1.5 py-2 font-medium text-violet-700">
                        <SortHeader
                          label="Buy"
                          columnKey="buyAlpha"
                          activeKey={fullSort}
                          direction={fullSortDir}
                          onSort={handleFullSort}
                        />
                      </th>
                      <th className="pl-1.5 py-2 font-medium text-[#1c1915]">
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
                  <tbody className="divide-y divide-[#ece3d1] font-mono">
                    {sortedFullLeaderboard.map((row: FullTradeLeader) => {
                      const isFiltered = ledgerOwner === row.owner;
                      return (
                        <tr
                          key={row.owner}
                          onClick={() =>
                            setLedgerOwner((prev) => (prev === row.owner ? 'ALL' : row.owner))
                          }
                          className={`cursor-pointer transition ${
                            isFiltered ? 'bg-amber-50/90' : 'hover:bg-[#f5efe2]'
                          }`}
                        >
                          <td className="py-2.5 pr-2 font-sans font-medium text-[#1c1915]">
                            {row.owner}
                          </td>
                          <td className="px-1.5 py-2.5 text-right text-[#645b4e]">{row.trades}</td>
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
        </>
      ) : (
        <>
          {/* Players-Only View Toggle */}
          <div className="flex justify-center sm:justify-end">
            <div className="inline-flex rounded-xl border border-[#d7c9ae] bg-[#fffdf9] p-1 text-xs">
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
                      ? 'bg-[#9e1f2e] text-[#fffdf9] shadow-xs'
                      : 'text-[#645b4e] hover:text-[#2c261f]'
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
                <section className="min-w-0 rounded-2xl border border-[#dfd2b8] bg-[#fffdf9] p-3.5 shadow-sm shadow-[#3d2e17]/5 sm:p-5">
                  <h2 className="font-serif text-lg font-semibold text-[#1c1915]">
                    Sell Alpha vs. Buy Alpha (Players Only)
                  </h2>
                  <p className="mb-4 text-xs text-[#645b4e]">
                    Ordered by Net Trade Alpha (Sell + Buy) · Zero-sum across all player transfers
                  </p>
                  <div className="h-[320px] w-full min-w-0 overflow-hidden sm:h-[370px]">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart
                        data={combinedChartData}
                        layout="vertical"
                        margin={
                          isMobile
                            ? { top: 4, right: 10, left: 0, bottom: 4 }
                            : { top: 4, right: 20, left: 16, bottom: 4 }
                        }
                      >
                        <CartesianGrid strokeDasharray="3 3" stroke="#e6dcc8" horizontal={false} />
                        <XAxis
                          type="number"
                          stroke="#8c806d"
                          tick={{ fill: '#645b4e', fontSize: isMobile ? 10 : 11 }}
                          tickFormatter={(v: number) => `${(v / 1000).toFixed(0)}k`}
                        />
                        <YAxis
                          type="category"
                          dataKey="owner"
                          width={isMobile ? 74 : 100}
                          stroke="#8c806d"
                          tick={{ fill: '#2c261f', fontSize: isMobile ? 10 : 11 }}
                          tickFormatter={(v) =>
                            isMobile ? truncateChartLabel(String(v), 10) : String(v)
                          }
                        />
                        <ReferenceLine x={0} stroke="#8c806d" />
                        <Tooltip
                          allowEscapeViewBox={{ x: false, y: false }}
                          contentStyle={{
                            backgroundColor: '#fffdf9',
                            borderColor: '#d6be88',
                            color: '#1c1915',
                            borderRadius: '0.75rem',
                            fontSize: '12px',
                          }}
                          formatter={(v: number) => formatDelta(v)}
                        />
                        <Legend wrapperStyle={{ fontSize: isMobile ? '11px' : '12px' }} />
                        <Bar dataKey="Sell Alpha" fill="#0284c7" radius={[0, 3, 3, 0]} />
                        <Bar dataKey="Buy Alpha" fill="#7c3aed" radius={[0, 3, 3, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </section>

                <section className="min-w-0 rounded-2xl border border-[#dfd2b8] bg-[#fffdf9] p-3.5 shadow-sm shadow-[#3d2e17]/5 sm:p-5">
                  <h2 className="font-serif text-lg font-semibold text-[#1c1915]">
                    Player-Only Trade Alpha Leaderboard
                  </h2>
                  <p className="mb-4 text-xs text-[#645b4e]">
                    Click column headers to sort by Net, Sell, Buy, or Volume
                  </p>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="border-b border-[#e6dcc8] text-[11px] uppercase text-[#645b4e]">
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
                          <th className="px-2 py-2 font-medium text-sky-700">
                            <SortHeader
                              label="Sell Alpha"
                              columnKey="sellAlpha"
                              activeKey={combinedSort}
                              direction={combinedSortDir}
                              onSort={handleCombinedSort}
                            />
                          </th>
                          <th className="px-2 py-2 font-medium text-violet-700">
                            <SortHeader
                              label="Buy Alpha"
                              columnKey="buyAlpha"
                              activeKey={combinedSort}
                              direction={combinedSortDir}
                              onSort={handleCombinedSort}
                            />
                          </th>
                          <th className="pl-2 py-2 font-medium text-[#1c1915]">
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
                      <tbody className="divide-y divide-[#ece3d1] font-mono">
                        {sortedCombined.map((row: CombinedTradeAlphaLeader) => (
                          <tr key={row.owner} className="hover:bg-[#f5efe2]">
                            <td className="py-2.5 pr-2 font-sans font-medium text-[#1c1915]">
                              {row.owner}
                            </td>
                            <td className="px-2 py-2.5 text-right text-[#645b4e]">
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
      <section className="rounded-2xl border border-[#dfd2b8] bg-[#fffdf9] p-5 shadow-sm shadow-[#3d2e17]/5">
        <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="font-serif text-lg font-semibold text-[#1c1915]">
              Player Tenures — Biggest Gainers & Losers
            </h2>
            <p className="text-xs text-[#645b4e]">
              Value created or lost while a player stayed continuously with one owner
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2 text-xs sm:justify-end">
            <select
              value={ownerFilter}
              onChange={(e) => setOwnerFilter(e.target.value)}
              className="rounded-lg border border-[#d7c9ae] bg-[#fffdf9] px-2.5 py-1.5 text-[#2c261f] focus:border-[#9e1f2e] focus:outline-none"
            >
              <option value="ALL">All Owners</option>
              {owners.map((o) => (
                <option key={o} value={o}>
                  {o}
                </option>
              ))}
            </select>
            <div className="inline-flex rounded-lg border border-[#dfd2b8] bg-[#f4ede0] p-0.5">
              {['ALL', 'QB', 'RB', 'WR', 'TE'].map((pos) => (
                <button
                  key={pos}
                  type="button"
                  onClick={() => setPosFilter(pos)}
                  className={`rounded-md px-2.5 py-1 font-medium transition ${
                    posFilter === pos
                      ? 'bg-[#146c43] text-[#fffdf9]'
                      : 'text-[#645b4e] hover:text-[#2c261f]'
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

      {/* Complete Trade Ledger (Compact, Searchable, Sortable, Collapsible, Paginated) */}
      {scope === 'full' ? (
        <section className="min-w-0 rounded-2xl border border-[#dfd2b8] bg-[#fffdf9] p-3.5 shadow-sm shadow-[#3d2e17]/5 sm:p-5">
          <div className="mb-4 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div>
              <h2 className="font-serif text-lg font-semibold text-[#1c1915]">
                Complete Trade Ledger ({filteredLedger.length}{' '}
                {filteredLedger.length === 1 ? 'Deal' : 'Deals'})
              </h2>
              <p className="text-xs text-[#645b4e]">
                Click any deal to expand full Day-0 vs. Today valuations for every player, future
                pick, and resolved 2026 rookie
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2 text-xs lg:justify-end">
              <div className="relative">
                <Search className="pointer-events-none absolute top-2 left-2.5 h-3.5 w-3.5 text-[#787062]" />
                <input
                  type="text"
                  placeholder="Search player, pick, owner..."
                  value={ledgerSearch}
                  onChange={(e) => {
                    setLedgerSearch(e.target.value);
                    setLedgerPage(1);
                  }}
                  className="w-44 rounded-lg border border-[#d7c9ae] bg-[#fffdf9] py-1.5 pr-2.5 pl-8 text-xs text-[#2c261f] placeholder:text-[#787062] focus:border-[#9e1f2e] focus:outline-none sm:w-48"
                />
              </div>

              <select
                aria-label="Filter trade ledger by manager"
                value={ledgerOwner}
                onChange={(e) => {
                  setLedgerOwner(e.target.value);
                  setLedgerPage(1);
                }}
                className="rounded-lg border border-[#d7c9ae] bg-[#fffdf9] px-2.5 py-1.5 text-[#2c261f] focus:border-[#9e1f2e] focus:outline-none"
              >
                <option value="ALL">All Managers</option>
                {owners.map((o) => (
                  <option key={o} value={o}>
                    {o}
                  </option>
                ))}
              </select>

              <select
                aria-label="Sort trade ledger"
                value={ledgerSort}
                onChange={(e) => {
                  setLedgerSort(e.target.value as LedgerSortKey);
                  setLedgerPage(1);
                }}
                className="rounded-lg border border-[#d7c9ae] bg-[#fffdf9] px-2.5 py-1.5 text-[#2c261f] focus:border-[#9e1f2e] focus:outline-none"
              >
                <option value="newest">Sort: Newest</option>
                <option value="oldest">Sort: Oldest</option>
                <option value="biggest_edge">Sort: Biggest Edge</option>
                <option value="most_assets">Sort: Most Assets</option>
              </select>

              <button
                type="button"
                onClick={() => {
                  setPicksOnly((v) => !v);
                  setLedgerPage(1);
                }}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 font-medium transition ${
                  picksOnly
                    ? 'border-violet-400 bg-violet-50 text-violet-800'
                    : 'border-[#d7c9ae] bg-[#fffdf9] text-[#645b4e] hover:text-[#2c261f]'
                }`}
              >
                <Sparkles className="h-3.5 w-3.5" />
                <span>Picks Only</span>
              </button>

              {visibleLedger.length > 0 ? (
                <button
                  type="button"
                  onClick={toggleExpandAllVisible}
                  className="inline-flex items-center gap-1 rounded-lg border border-[#d7c9ae] bg-[#f8f3e8] px-2.5 py-1.5 font-medium text-[#3b352c] transition hover:border-[#b89b67] hover:text-[#1c1915]"
                >
                  {allVisibleExpanded ? (
                    <>
                      <ChevronUp className="h-3.5 w-3.5" />
                      <span>Collapse All</span>
                    </>
                  ) : (
                    <>
                      <ChevronDown className="h-3.5 w-3.5" />
                      <span>Expand All</span>
                    </>
                  )}
                </button>
              ) : null}
            </div>
          </div>

          {visibleLedger.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[#dfd2b8] bg-[#faf6ee] py-8 text-center text-xs text-[#787062]">
              No trades match your current search or filters.
            </div>
          ) : (
            <div className="space-y-2">
              {visibleLedger.map((tr) => {
                const isExpanded = expandedTrades.has(tr.transaction_id);
                const winner = [...tr.sides].sort((a, b) => b.netNow - a.netNow)[0];
                return (
                  <div
                    key={tr.transaction_id}
                    className={`overflow-hidden rounded-xl border transition ${
                      isExpanded
                        ? 'border-[#c8b288] bg-[#faf6ee] shadow-xs'
                        : 'border-[#e6dcc8] bg-[#faf6ee]/75 hover:border-[#d4be90] hover:bg-[#faf6ee]'
                    }`}
                  >
                    {/* Compact Summary Header Button */}
                    <button
                      type="button"
                      onClick={() => toggleTradeExpanded(tr.transaction_id)}
                      aria-expanded={isExpanded}
                      className="flex w-full flex-col gap-2 px-3.5 py-2.5 text-left sm:px-4"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-semibold text-[#1c1915]">
                            {formatFullDate(tr.trade_date)}
                          </span>
                          <span className="rounded bg-[#efe7d6] px-1.5 py-0.5 font-mono text-[10px] text-[#3b352c]">
                            {tr.season} · Wk {tr.week}
                          </span>
                          {tr.has_picks ? (
                            <span className="rounded border border-violet-300 bg-violet-50 px-1.5 py-0.5 text-[10px] font-medium text-violet-800">
                              Picks
                            </span>
                          ) : null}
                        </div>

                        <div className="flex items-center gap-2">
                          {winner && winner.netNow > 0 ? (
                            <span className="font-mono text-[11px] text-emerald-700">
                              Edge: <strong>{winner.owner}</strong> ({formatDelta(winner.netNow)})
                            </span>
                          ) : null}
                          <span className="inline-flex h-5 w-5 items-center justify-center rounded-md border border-[#dfd2b8] bg-[#fffdf9] text-[#645b4e]">
                            {isExpanded ? (
                              <ChevronUp className="h-3.5 w-3.5" />
                            ) : (
                              <ChevronDown className="h-3.5 w-3.5" />
                            )}
                          </span>
                        </div>
                      </div>

                      {/* Scannable Compact Side-by-Side Asset Preview */}
                      <div className="grid gap-1.5 text-[11px] md:grid-cols-2">
                        {tr.sides.map((side) => {
                          const previewAssets = side.acquired.slice(0, 3);
                          const extraCount = Math.max(0, side.acquired.length - previewAssets.length);
                          return (
                            <div
                              key={`${tr.transaction_id}-preview-${side.roster_id}`}
                              className={`flex items-baseline justify-between gap-2 rounded-lg border px-2.5 py-1.5 ${
                                ledgerOwner === side.owner
                                  ? 'border-[#c8a253] bg-amber-50/70'
                                  : 'border-[#ece3d1] bg-[#fffdf9]/90'
                              }`}
                            >
                              <div className="min-w-0 truncate text-[#2c261f]">
                                <strong className="text-[#1c1915]">{side.owner}</strong>{' '}
                                <span className="text-[#787062]">got</span>{' '}
                                {previewAssets.length === 0 ? (
                                  <span className="text-[#787062] italic">FAAB / Cash</span>
                                ) : (
                                  <span>
                                    {previewAssets.map((a) => a.name).join(', ')}
                                    {extraCount > 0 ? ` +${extraCount} more` : ''}
                                  </span>
                                )}
                              </div>
                              <span
                                className={`shrink-0 font-mono text-[10.5px] font-semibold ${deltaColorClass(
                                  side.netNow
                                )}`}
                              >
                                {formatDelta(side.netNow)}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    </button>

                    {/* Expanded Full Asset-by-Asset Breakdown */}
                    {isExpanded ? (
                      <div className="border-t border-[#e6dcc8] px-3.5 pt-3 pb-3.5 sm:px-4">
                        <div className="grid gap-3 md:grid-cols-2">
                          {tr.sides.map((side) => (
                            <div
                              key={`${tr.transaction_id}-${side.roster_id}`}
                              className={`min-w-0 rounded-lg border p-3 ${
                                ledgerOwner === side.owner
                                  ? 'border-[#c8a253] bg-amber-50/70'
                                  : 'border-[#e6dcc8] bg-[#fffdf9]'
                              }`}
                            >
                              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                                <div>
                                  <span className="text-xs font-semibold text-[#1c1915]">
                                    {side.owner} received
                                  </span>
                                  <span className="ml-1.5 text-[11px] text-[#787062]">
                                    ({side.team_name})
                                  </span>
                                </div>
                                <div className="flex items-center gap-2 font-mono text-[11px]">
                                  <span className="text-[#645b4e]" title="Net value on trade day">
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
                                  <div className="text-[11px] text-[#787062] italic">
                                    FAAB / Cash
                                  </div>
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
                                        <span className="truncate text-[#2c261f]">
                                          {asset.name}
                                        </span>
                                        {asset.kind === 'pick' && asset.resolvedPosition ? (
                                          <span className="text-[10px] text-[#787062]">
                                            {asset.resolvedPosition}
                                          </span>
                                        ) : null}
                                      </div>
                                      <div className="shrink-0 font-mono text-[11px]">
                                        <span className="text-[#645b4e]">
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
                    ) : null}
                  </div>
                );
              })}
            </div>
          )}

          {/* Pagination & Show All Footer */}
          {filteredLedger.length > LEDGER_PAGE_SIZE ? (
            <div className="mt-4 flex flex-wrap items-center justify-center gap-3 border-t border-[#e6dcc8] pt-3 text-xs sm:justify-between">
              <div className="text-[#645b4e]">
                {showAllLedger ? (
                  <>
                    Showing all <strong className="text-[#1c1915]">{filteredLedger.length}</strong>{' '}
                    deals
                  </>
                ) : (
                  <>
                    Showing{' '}
                    <strong className="text-[#1c1915]">
                      {(safeLedgerPage - 1) * LEDGER_PAGE_SIZE + 1}–
                      {Math.min(safeLedgerPage * LEDGER_PAGE_SIZE, filteredLedger.length)}
                    </strong>{' '}
                    of <strong className="text-[#1c1915]">{filteredLedger.length}</strong> deals
                  </>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-center gap-1.5">
                {!showAllLedger ? (
                  <>
                    <button
                      type="button"
                      disabled={safeLedgerPage <= 1}
                      onClick={() => setLedgerPage((p) => Math.max(1, p - 1))}
                      className="inline-flex items-center gap-1 rounded-lg border border-[#d7c9ae] bg-[#fffdf9] px-2.5 py-1 font-medium text-[#2c261f] transition hover:border-[#9e1f2e] disabled:cursor-default disabled:opacity-40"
                    >
                      <ChevronLeft className="h-3.5 w-3.5" />
                      <span>Prev</span>
                    </button>
                    <span className="px-2 font-mono text-[11px] font-semibold text-[#3b352c]">
                      Page {safeLedgerPage} / {totalLedgerPages}
                    </span>
                    <button
                      type="button"
                      disabled={safeLedgerPage >= totalLedgerPages}
                      onClick={() => setLedgerPage((p) => Math.min(totalLedgerPages, p + 1))}
                      className="inline-flex items-center gap-1 rounded-lg border border-[#d7c9ae] bg-[#fffdf9] px-2.5 py-1 font-medium text-[#2c261f] transition hover:border-[#9e1f2e] disabled:cursor-default disabled:opacity-40"
                    >
                      <span>Next</span>
                      <ChevronRight className="h-3.5 w-3.5" />
                    </button>
                  </>
                ) : null}
                <button
                  type="button"
                  onClick={() => {
                    setShowAllLedger((v) => !v);
                    setLedgerPage(1);
                  }}
                  className="rounded-lg border border-[#d7c9ae] bg-[#f8f3e8] px-2.5 py-1 font-semibold text-[#3b352c] transition hover:border-[#9e1f2e] hover:text-[#1c1915]"
                >
                  {showAllLedger
                    ? `Paginate (${LEDGER_PAGE_SIZE}/page)`
                    : `Show All (${filteredLedger.length})`}
                </button>
              </div>
            </div>
          ) : null}
        </section>
      ) : null}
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
  const isMobile = useIsMobile();
  const getVal = useCallback((r: TradeAlphaLeader, key: SingleSideSortKey) => r[key], []);
  const { sortedRows, sortKey, sortDir, toggleSort } = useTableSort<
    TradeAlphaLeader,
    SingleSideSortKey
  >(rows, 'totalAlpha', 'desc', getVal, ['owner']);

  return (
    <div className="grid gap-6 xl:grid-cols-2">
      <section className="min-w-0 rounded-2xl border border-[#dfd2b8] bg-[#fffdf9] p-3.5 shadow-sm shadow-[#3d2e17]/5 sm:p-5">
        <h2 className="font-serif text-lg font-semibold text-[#1c1915]">{title}</h2>
        <p className="mb-4 text-xs text-[#645b4e]">{subtitle}</p>
        <div className="h-[300px] w-full min-w-0 overflow-hidden sm:h-[340px]">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart
              data={rows}
              layout="vertical"
              margin={
                isMobile
                  ? { top: 4, right: 10, left: 0, bottom: 4 }
                  : { top: 4, right: 20, left: 16, bottom: 4 }
              }
            >
              <CartesianGrid strokeDasharray="3 3" stroke="#e6dcc8" horizontal={false} />
              <XAxis
                type="number"
                stroke="#8c806d"
                tick={{ fill: '#645b4e', fontSize: isMobile ? 10 : 11 }}
                tickFormatter={(v: number) => `${(v / 1000).toFixed(0)}k`}
              />
              <YAxis
                type="category"
                dataKey="owner"
                width={isMobile ? 74 : 100}
                stroke="#8c806d"
                tick={{ fill: '#2c261f', fontSize: isMobile ? 10 : 11 }}
                tickFormatter={(v) => (isMobile ? truncateChartLabel(String(v), 10) : String(v))}
              />
              <ReferenceLine x={0} stroke="#8c806d" />
              <Tooltip
                allowEscapeViewBox={{ x: false, y: false }}
                contentStyle={{
                  backgroundColor: '#fffdf9',
                  borderColor: '#d6be88',
                  color: '#1c1915',
                  borderRadius: '0.75rem',
                  fontSize: '12px',
                }}
                formatter={(v: number) => [formatDelta(v), tooltipLabel]}
              />
              <Bar dataKey="totalAlpha" radius={[0, 4, 4, 0]}>
                {rows.map((row) => (
                  <Cell key={row.owner} fill={row.totalAlpha >= 0 ? '#15803d' : '#be123c'} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      </section>

      <section className="min-w-0 rounded-2xl border border-[#dfd2b8] bg-[#fffdf9] p-3.5 shadow-sm shadow-[#3d2e17]/5 sm:p-5">
        <h2 className="font-serif text-lg font-semibold text-[#1c1915]">{tableTitle}</h2>
        <p className="mb-4 text-xs text-[#645b4e]">
          Direct player transfers detected across consecutive snapshots (All History)
        </p>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-[#e6dcc8] text-[11px] uppercase text-[#645b4e]">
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
            <tbody className="divide-y divide-[#ece3d1] font-mono">
              {sortedRows.map((row) => (
                <tr key={row.owner} className="hover:bg-[#f5efe2]">
                  <td className="py-2.5 pr-2 font-sans font-medium text-[#1c1915]">{row.owner}</td>
                  <td className="px-2 py-2.5 text-right text-[#3b352c]">{row.trades}</td>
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
    <section className="min-w-0 rounded-2xl border border-[#dfd2b8] bg-[#fffdf9] p-3.5 shadow-sm shadow-[#3d2e17]/5 sm:p-5">
      <h3 className="font-serif text-base font-semibold text-[#1c1915]">{title}</h3>
      <p className="mb-3 text-xs text-[#645b4e]">{subtitle}</p>
      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead>
            <tr className="border-b border-[#e6dcc8] text-[11px] uppercase text-[#645b4e]">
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
          <tbody className="divide-y divide-[#ece3d1]">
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
                  className="hover:bg-[#f5efe2]"
                >
                  <td className="py-2.5 pr-2">
                    <div className="flex items-center gap-2">
                      <PositionBadge position={t.player?.position ?? '—'} />
                      <div>
                        <div className="font-medium text-[#1c1915]">
                          {t.player?.name ?? `#${t.player_id}`}
                        </div>
                        <div className="text-[10px] text-[#787062]">
                          {formatFullDate(t.tenure_end)}
                        </div>
                      </div>
                    </div>
                  </td>
                  <td className="px-2 py-2.5 text-[#3b352c]">
                    {perspective === 'sell' ? (
                      <>
                        <span className="font-medium text-[#1c1915]">{t.owner}</span>
                        <span className="mx-1 text-[#787062]">→</span>
                        <span className="text-[#645b4e]">{t.next_owner}</span>
                      </>
                    ) : (
                      <>
                        <span className="font-medium text-[#1c1915]">{t.next_owner}</span>
                        <span className="mx-1 text-[#787062]">←</span>
                        <span className="text-[#645b4e]">{t.owner}</span>
                      </>
                    )}
                  </td>
                  <td className="px-2 py-2.5 text-right font-mono text-[#3b352c]">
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
    <div className="min-w-0">
      <h3 className="mb-2 text-sm font-semibold text-[#2c261f]">{title}</h3>
      <div className="overflow-x-auto rounded-xl border border-[#e6dcc8] bg-[#faf6ee]/70">
        <table className="w-full text-left text-xs">
          <thead>
            <tr className="border-b border-[#e6dcc8] text-[11px] uppercase text-[#645b4e]">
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
          <tbody className="divide-y divide-[#ece3d1]">
            {sortedRows.map((t) => (
              <tr key={`${t.player_id}-${t.tenure_index}`} className="hover:bg-[#f5efe2]">
                <td className="px-3 py-2">
                  <div className="flex items-center gap-2">
                    <PositionBadge position={t.player?.position ?? '—'} />
                    <span className="font-medium text-[#1c1915]">
                      {t.player?.name ?? `#${t.player_id}`}
                    </span>
                  </div>
                </td>
                <td className="px-2 py-2 text-[#3b352c]">{t.owner}</td>
                <td className="px-2 py-2 text-right font-mono text-[#645b4e]">
                  {formatValue(t.start_value)} → {formatValue(t.end_value)}
                </td>
                <td className="px-2 py-2 text-right font-mono text-[#645b4e]">{t.days}d</td>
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
