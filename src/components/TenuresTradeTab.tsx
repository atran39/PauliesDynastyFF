'use client';

import { useMemo, useState } from 'react';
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
import { ArrowUpDown, HelpCircle } from 'lucide-react';
import { PositionBadge } from './PositionBadge';
import { summarizeTradeAlpha } from '@/lib/analytics';
import { deltaColorClass, formatDelta, formatFullDate, formatValue } from '@/lib/format';
import type { CombinedTradeAlphaLeader, PlayerTenureRow, TradeAlphaLeader } from '@/lib/types';

interface TenuresTradeTabProps {
  playerTenures: PlayerTenureRow[];
  owners: string[];
}

type TradeViewMode = 'combined' | 'sell' | 'buy';
type CombinedSortKey = 'netAlpha' | 'sellAlpha' | 'buyAlpha' | 'totalTrades';

export function TenuresTradeTab({ playerTenures, owners }: TenuresTradeTabProps) {
  const [tradeView, setTradeView] = useState<TradeViewMode>('combined');
  const [combinedSort, setCombinedSort] = useState<CombinedSortKey>('netAlpha');
  const [combinedAsc, setCombinedAsc] = useState(false);
  const [ownerFilter, setOwnerFilter] = useState<string>('ALL');
  const [posFilter, setPosFilter] = useState<string>('ALL');

  const {
    leaderboard: sellLeaderboard,
    buyLeaderboard,
    combinedLeaderboard,
    bestSells,
    soldTooEarly,
    bestBuys,
    boughtHigh,
  } = useMemo(() => summarizeTradeAlpha(playerTenures), [playerTenures]);

  const sortedCombined = useMemo(() => {
    return [...combinedLeaderboard].sort((a, b) => {
      const diff = a[combinedSort] - b[combinedSort];
      return combinedAsc ? diff : -diff;
    });
  }, [combinedLeaderboard, combinedSort, combinedAsc]);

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

  const handleCombinedSort = (key: CombinedSortKey) => {
    if (combinedSort === key) {
      setCombinedAsc(!combinedAsc);
    } else {
      setCombinedSort(key);
      setCombinedAsc(false);
    }
  };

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
      {/* Trade Alpha Header + View Mode Toggle */}
      <section className="rounded-2xl border border-sky-500/25 bg-gradient-to-br from-slate-900/90 via-slate-900/70 to-sky-950/30 p-5 shadow-xl">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-sm font-semibold text-white">
              <HelpCircle className="h-4 w-4 text-sky-400" />
              <span>Two-Sided Trade Alpha (Sell Timing vs. Buy Timing)</span>
            </div>
            <p className="max-w-3xl text-xs leading-relaxed text-slate-300">
              <span className="font-semibold text-sky-300">Sell Alpha</span> measures value saved
              when a player drops after you trade them away (
              <span className="font-mono text-slate-200">value at trade − value after</span>).{' '}
              <span className="font-semibold text-violet-300">Buy Alpha</span> measures value
              gained after you acquire a player (
              <span className="font-mono text-slate-200">value after − value at trade</span>).
              Because aging tilts raw sells positive and raw buys negative,{' '}
              <strong className="text-white">Combined Net Alpha</strong> (
              <span className="font-mono text-slate-200">Sell + Buy</span>) is strictly zero-sum
              across the league.
            </p>
          </div>

          <div className="inline-flex shrink-0 rounded-xl border border-slate-700/80 bg-slate-950 p-1 text-xs">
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
                    ? 'bg-sky-500/20 text-sky-200 shadow-sm'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* Trade Alpha Charts & Leaderboards */}
      {tradeView === 'combined' ? (
        <>
          <div className="grid gap-6 xl:grid-cols-2">
            <section className="rounded-2xl border border-slate-800/80 bg-slate-900/60 p-5 shadow-xl">
              <h2 className="text-lg font-semibold text-white">
                Sell Alpha vs. Buy Alpha by Manager
              </h2>
              <p className="mb-4 text-xs text-slate-400">
                Ordered by Net Trade Alpha (Sell + Buy) · Zero-sum across all league trades
              </p>
              <div className="h-[370px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={combinedChartData}
                    layout="vertical"
                    margin={{ top: 4, right: 20, left: 16, bottom: 4 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" horizontal={false} />
                    <XAxis
                      type="number"
                      stroke="#64748b"
                      tick={{ fill: '#94a3b8', fontSize: 11 }}
                      tickFormatter={(v: number) => `${(v / 1000).toFixed(0)}k`}
                    />
                    <YAxis
                      type="category"
                      dataKey="owner"
                      width={100}
                      stroke="#64748b"
                      tick={{ fill: '#cbd5e1', fontSize: 11 }}
                    />
                    <ReferenceLine x={0} stroke="#64748b" />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#020617',
                        borderColor: '#334155',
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

            <section className="rounded-2xl border border-slate-800/80 bg-slate-900/60 p-5 shadow-xl">
              <h2 className="text-lg font-semibold text-white">Combined Trade Alpha Leaderboard</h2>
              <p className="mb-4 text-xs text-slate-400">
                Click column headers to sort by Net, Sell, Buy, or Volume
              </p>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-800 text-[11px] uppercase text-slate-400">
                      <th className="py-2 pr-2 font-medium">Owner</th>
                      <th className="px-2 py-2 text-right font-medium">
                        <button
                          type="button"
                          onClick={() => handleCombinedSort('totalTrades')}
                          className="inline-flex items-center gap-1 hover:text-white"
                        >
                          S / B <ArrowUpDown className="h-3 w-3" />
                        </button>
                      </th>
                      <th className="px-2 py-2 text-right font-medium text-sky-300">
                        <button
                          type="button"
                          onClick={() => handleCombinedSort('sellAlpha')}
                          className="inline-flex items-center gap-1 hover:text-white"
                        >
                          Sell Alpha <ArrowUpDown className="h-3 w-3" />
                        </button>
                      </th>
                      <th className="px-2 py-2 text-right font-medium text-violet-300">
                        <button
                          type="button"
                          onClick={() => handleCombinedSort('buyAlpha')}
                          className="inline-flex items-center gap-1 hover:text-white"
                        >
                          Buy Alpha <ArrowUpDown className="h-3 w-3" />
                        </button>
                      </th>
                      <th className="pl-2 py-2 text-right font-medium text-white">
                        <button
                          type="button"
                          onClick={() => handleCombinedSort('netAlpha')}
                          className="inline-flex items-center gap-1 hover:text-white"
                        >
                          Net Alpha <ArrowUpDown className="h-3 w-3" />
                        </button>
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/60 font-mono">
                    {sortedCombined.map((row: CombinedTradeAlphaLeader) => (
                      <tr key={row.owner} className="hover:bg-slate-800/30">
                        <td className="py-2.5 pr-2 font-sans font-medium text-white">
                          {row.owner}
                        </td>
                        <td className="px-2 py-2.5 text-right text-slate-400">
                          {row.sells} / {row.buys}
                        </td>
                        <td className={`px-2 py-2.5 text-right ${deltaColorClass(row.sellAlpha)}`}>
                          {formatDelta(row.sellAlpha)}
                        </td>
                        <td className={`px-2 py-2.5 text-right ${deltaColorClass(row.buyAlpha)}`}>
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

          {/* Combined Highlights: Best Sells vs Best Buys */}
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

      {/* Player Tenures: Biggest Gainers & Losers */}
      <section className="rounded-2xl border border-slate-800/80 bg-slate-900/60 p-5 shadow-xl">
        <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-lg font-semibold text-white">
              Player Tenures — Biggest Gainers & Losers
            </h2>
            <p className="text-xs text-slate-400">
              Value created or lost while a player stayed continuously with one owner
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <select
              value={ownerFilter}
              onChange={(e) => setOwnerFilter(e.target.value)}
              className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-slate-200 focus:border-sky-500 focus:outline-none"
            >
              <option value="ALL">All Owners</option>
              {owners.map((o) => (
                <option key={o} value={o}>
                  {o}
                </option>
              ))}
            </select>
            <div className="inline-flex rounded-lg border border-slate-800 bg-slate-950 p-0.5">
              {['ALL', 'QB', 'RB', 'WR', 'TE'].map((pos) => (
                <button
                  key={pos}
                  type="button"
                  onClick={() => setPosFilter(pos)}
                  className={`rounded-md px-2.5 py-1 font-medium transition ${
                    posFilter === pos
                      ? 'bg-slate-800 text-white'
                      : 'text-slate-400 hover:text-slate-200'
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
  return (
    <div className="grid gap-6 xl:grid-cols-2">
      <section className="rounded-2xl border border-slate-800/80 bg-slate-900/60 p-5 shadow-xl">
        <h2 className="text-lg font-semibold text-white">{title}</h2>
        <p className="mb-4 text-xs text-slate-400">{subtitle}</p>
        <div className="h-[340px] w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart
              data={rows}
              layout="vertical"
              margin={{ top: 4, right: 20, left: 16, bottom: 4 }}
            >
              <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" horizontal={false} />
              <XAxis
                type="number"
                stroke="#64748b"
                tick={{ fill: '#94a3b8', fontSize: 11 }}
                tickFormatter={(v: number) => `${(v / 1000).toFixed(0)}k`}
              />
              <YAxis
                type="category"
                dataKey="owner"
                width={100}
                stroke="#64748b"
                tick={{ fill: '#cbd5e1', fontSize: 11 }}
              />
              <ReferenceLine x={0} stroke="#64748b" />
              <Tooltip
                contentStyle={{
                  backgroundColor: '#020617',
                  borderColor: '#334155',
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

      <section className="rounded-2xl border border-slate-800/80 bg-slate-900/60 p-5 shadow-xl">
        <h2 className="text-lg font-semibold text-white">{tableTitle}</h2>
        <p className="mb-4 text-xs text-slate-400">
          Direct player transfers detected across consecutive snapshots (All History)
        </p>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-800 text-[11px] uppercase text-slate-400">
                <th className="py-2 pr-2 font-medium">Owner</th>
                <th className="px-2 py-2 text-right font-medium">{countLabel}</th>
                <th className="px-2 py-2 text-right font-medium">Total Alpha</th>
                <th className="px-2 py-2 text-right font-medium">Avg Alpha</th>
                <th className="pl-2 py-2 text-right font-medium">Median Alpha</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60 font-mono">
              {rows.map((row) => (
                <tr key={row.owner} className="hover:bg-slate-800/30">
                  <td className="py-2.5 pr-2 font-sans font-medium text-white">{row.owner}</td>
                  <td className="px-2 py-2.5 text-right text-slate-300">{row.trades}</td>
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
  return (
    <section className="rounded-2xl border border-slate-800/80 bg-slate-900/60 p-5 shadow-xl">
      <h3 className="text-base font-semibold text-white">{title}</h3>
      <p className="mb-3 text-xs text-slate-400">{subtitle}</p>
      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead>
            <tr className="border-b border-slate-800 text-[11px] uppercase text-slate-400">
              <th className="py-2 pr-2 font-medium">Player</th>
              <th className="px-2 py-2 font-medium">
                {perspective === 'sell' ? 'Seller → Buyer' : 'Buyer ← Seller'}
              </th>
              <th className="px-2 py-2 text-right font-medium">At Trade → After</th>
              <th className="pl-2 py-2 text-right font-medium">
                {perspective === 'sell' ? 'Sell Alpha' : 'Buy Alpha'}
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/60">
            {trades.map((t) => {
              const alpha =
                perspective === 'sell' ? t.trade_alpha : t.trade_alpha !== null ? -t.trade_alpha : null;
              return (
                <tr key={`${perspective}-${t.player_id}-${t.tenure_index}`} className="hover:bg-slate-800/30">
                  <td className="py-2.5 pr-2">
                    <div className="flex items-center gap-2">
                      <PositionBadge position={t.player?.position ?? '—'} />
                      <div>
                        <div className="font-medium text-white">
                          {t.player?.name ?? `#${t.player_id}`}
                        </div>
                        <div className="text-[10px] text-slate-500">
                          {formatFullDate(t.tenure_end)}
                        </div>
                      </div>
                    </div>
                  </td>
                  <td className="px-2 py-2.5 text-slate-300">
                    {perspective === 'sell' ? (
                      <>
                        <span className="font-medium text-white">{t.owner}</span>
                        <span className="mx-1 text-slate-500">→</span>
                        <span className="text-slate-400">{t.next_owner}</span>
                      </>
                    ) : (
                      <>
                        <span className="font-medium text-white">{t.next_owner}</span>
                        <span className="mx-1 text-slate-500">←</span>
                        <span className="text-slate-400">{t.owner}</span>
                      </>
                    )}
                  </td>
                  <td className="px-2 py-2.5 text-right font-mono text-slate-300">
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

function TenureTable({ title, rows }: { title: string; rows: PlayerTenureRow[] }) {
  return (
    <div>
      <h3 className="mb-2 text-sm font-semibold text-slate-200">{title}</h3>
      <div className="overflow-x-auto rounded-xl border border-slate-800/80 bg-slate-950/50">
        <table className="w-full text-left text-xs">
          <thead>
            <tr className="border-b border-slate-800 text-[11px] uppercase text-slate-400">
              <th className="px-3 py-2 font-medium">Player</th>
              <th className="px-2 py-2 font-medium">Owner</th>
              <th className="px-2 py-2 text-right font-medium">Start → End</th>
              <th className="px-2 py-2 text-right font-medium">Days</th>
              <th className="px-3 py-2 text-right font-medium">Change</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/60">
            {rows.map((t) => (
              <tr key={`${t.player_id}-${t.tenure_index}`} className="hover:bg-slate-800/30">
                <td className="px-3 py-2">
                  <div className="flex items-center gap-2">
                    <PositionBadge position={t.player?.position ?? '—'} />
                    <span className="font-medium text-white">
                      {t.player?.name ?? `#${t.player_id}`}
                    </span>
                  </div>
                </td>
                <td className="px-2 py-2 text-slate-300">{t.owner}</td>
                <td className="px-2 py-2 text-right font-mono text-slate-400">
                  {formatValue(t.start_value)} → {formatValue(t.end_value)}
                </td>
                <td className="px-2 py-2 text-right font-mono text-slate-400">{t.days}d</td>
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
