'use client';

import { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { PositionBadge } from './PositionBadge';
import { summarizeTradeAlpha } from '@/lib/analytics';
import { deltaColorClass, formatDelta, formatFullDate, formatValue } from '@/lib/format';
import type { PlayerTenureRow } from '@/lib/types';

interface TenuresTradeTabProps {
  playerTenures: PlayerTenureRow[];
  owners: string[];
}

export function TenuresTradeTab({ playerTenures, owners }: TenuresTradeTabProps) {
  const [ownerFilter, setOwnerFilter] = useState<string>('ALL');
  const [posFilter, setPosFilter] = useState<string>('ALL');

  const { leaderboard, bestSells, soldTooEarly } = useMemo(
    () => summarizeTradeAlpha(playerTenures),
    [playerTenures]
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
      {/* Trade Alpha Leaderboard */}
      <div className="grid gap-6 xl:grid-cols-2">
        <section className="rounded-2xl border border-slate-800/80 bg-slate-900/60 p-5 shadow-xl">
          <h2 className="text-lg font-semibold text-white">Trade Alpha Leaderboard</h2>
          <p className="mb-4 text-xs text-slate-400">
            Positive alpha = sold players whose value later declined; Negative = sold too early
          </p>
          <div className="h-[340px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={leaderboard}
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
                  formatter={(v: number) => [formatDelta(v), 'Total Trade Alpha']}
                />
                <Bar dataKey="totalAlpha" radius={[0, 4, 4, 0]}>
                  {leaderboard.map((row) => (
                    <Cell
                      key={row.owner}
                      fill={row.totalAlpha >= 0 ? '#34d399' : '#fb7185'}
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>

        <section className="rounded-2xl border border-slate-800/80 bg-slate-900/60 p-5 shadow-xl">
          <h2 className="text-lg font-semibold text-white">Manager Trade Timing Stats</h2>
          <p className="mb-4 text-xs text-slate-400">
            Direct player transfers detected across consecutive snapshots (All History)
          </p>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-800 text-[11px] uppercase text-slate-400">
                  <th className="py-2 pr-2 font-medium">Owner</th>
                  <th className="px-2 py-2 text-right font-medium">Trades Out</th>
                  <th className="px-2 py-2 text-right font-medium">Total Alpha</th>
                  <th className="px-2 py-2 text-right font-medium">Avg Alpha</th>
                  <th className="pl-2 py-2 text-right font-medium">Median Alpha</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60 font-mono">
                {leaderboard.map((row) => (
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

      {/* Best Sells & Sold Too Early */}
      <div className="grid gap-6 xl:grid-cols-2">
        <TradeListCard
          title="Best Sells (Peak Timing)"
          subtitle="Players traded away before their dynasty value dropped"
          trades={bestSells}
        />
        <TradeListCard
          title="Sold Too Early (Missed Upside)"
          subtitle="Players traded away who surged for their new owner"
          trades={soldTooEarly}
        />
      </div>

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

function TradeListCard({
  title,
  subtitle,
  trades,
}: {
  title: string;
  subtitle: string;
  trades: PlayerTenureRow[];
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
              <th className="px-2 py-2 font-medium">Move</th>
              <th className="px-2 py-2 text-right font-medium">At Trade → After</th>
              <th className="pl-2 py-2 text-right font-medium">Alpha</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/60">
            {trades.map((t) => (
              <tr key={`${t.player_id}-${t.tenure_index}`} className="hover:bg-slate-800/30">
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
                  <span className="font-medium text-slate-200">{t.owner}</span>
                  <span className="mx-1 text-slate-500">→</span>
                  <span className="text-slate-300">{t.next_owner}</span>
                </td>
                <td className="px-2 py-2.5 text-right font-mono text-slate-300">
                  {formatValue(t.end_value)} → {formatValue(t.next_end_value)}
                </td>
                <td
                  className={`pl-2 py-2.5 text-right font-mono font-semibold ${deltaColorClass(
                    t.trade_alpha
                  )}`}
                >
                  {formatDelta(t.trade_alpha)}
                </td>
              </tr>
            ))}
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
