'use client';

import { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ArrowUpDown } from 'lucide-react';
import { POSITION_COLORS } from '@/lib/colors';
import { deltaColorClass, formatDecimal, formatDelta, formatValue } from '@/lib/format';
import type { TeamSnapshot } from '@/lib/types';

interface PowerRankingsTabProps {
  latestTeamSnapshots: TeamSnapshot[];
  colorMap: Record<string, string>;
  onSelectTeam: (owner: string) => void;
}

type SortKey =
  | 'dynasty_overall_value'
  | 'redraft_overall_value'
  | 'dynasty_trend_30_day'
  | 'wins'
  | 'points_scored'
  | 'ppg_rank'
  | 'max_points_for_rank'
  | 'adjusted_average_age';

function rankBadgeTone(rank: number | null): string {
  if (rank === null) return 'bg-slate-800/60 text-slate-400';
  if (rank <= 3) return 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30';
  if (rank <= 6) return 'bg-sky-500/15 text-sky-300 border border-sky-500/25';
  if (rank <= 9) return 'bg-amber-500/15 text-amber-300 border border-amber-500/25';
  return 'bg-rose-500/15 text-rose-300 border border-rose-500/25';
}

export function PowerRankingsTab({
  latestTeamSnapshots,
  colorMap,
  onSelectTeam,
}: PowerRankingsTabProps) {
  const [sortKey, setSortKey] = useState<SortKey>('dynasty_overall_value');
  const [sortAsc, setSortAsc] = useState(false);

  const handleSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortAsc(!sortAsc);
    } else {
      setSortKey(key);
      setSortAsc(
        key === 'ppg_rank' || key === 'max_points_for_rank' || key === 'adjusted_average_age'
      );
    }
  };

  const sortedTeams = useMemo(() => {
    return [...latestTeamSnapshots].sort((a, b) => {
      const av = Number(a[sortKey] ?? (sortAsc ? 999999 : -999999));
      const bv = Number(b[sortKey] ?? (sortAsc ? 999999 : -999999));
      return sortAsc ? av - bv : bv - av;
    });
  }, [latestTeamSnapshots, sortKey, sortAsc]);

  const positionalChartData = useMemo(() => {
    return [...latestTeamSnapshots]
      .sort((a, b) => b.dynasty_overall_value - a.dynasty_overall_value)
      .map((t) => ({
        owner: t.owner,
        teamName: t.team_name,
        QB: t.dynasty_qb_value,
        RB: t.dynasty_rb_value,
        WR: t.dynasty_wr_value,
        TE: t.dynasty_te_value,
        PICK: t.dynasty_pick_value,
      }));
  }, [latestTeamSnapshots]);

  return (
    <div className="space-y-6">
      {/* Power Rankings & Standings Table */}
      <section className="rounded-2xl border border-slate-800/80 bg-slate-900/60 p-5 shadow-xl">
        <div className="mb-4 flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-lg font-semibold text-white">Power Rankings & Standings</h2>
            <p className="text-xs text-slate-400">
              Click column headers to sort · Click any team to open full roster breakdown
            </p>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[820px] text-left text-xs">
            <thead>
              <tr className="border-b border-slate-800 text-[11px] tracking-wider text-slate-400 uppercase">
                <th className="py-2.5 pr-3 font-medium">Team</th>
                <th className="px-3 py-2.5 text-right font-medium">
                  <button
                    type="button"
                    onClick={() => handleSort('dynasty_overall_value')}
                    className="inline-flex items-center gap-1 hover:text-white"
                  >
                    Dynasty <ArrowUpDown className="h-3 w-3" />
                  </button>
                </th>
                <th className="px-3 py-2.5 text-right font-medium">
                  <button
                    type="button"
                    onClick={() => handleSort('redraft_overall_value')}
                    className="inline-flex items-center gap-1 hover:text-white"
                  >
                    Redraft <ArrowUpDown className="h-3 w-3" />
                  </button>
                </th>
                <th className="px-3 py-2.5 text-right font-medium">
                  <button
                    type="button"
                    onClick={() => handleSort('dynasty_trend_30_day')}
                    className="inline-flex items-center gap-1 hover:text-white"
                  >
                    30D Trend <ArrowUpDown className="h-3 w-3" />
                  </button>
                </th>
                <th className="px-3 py-2.5 text-center font-medium">
                  <button
                    type="button"
                    onClick={() => handleSort('wins')}
                    className="inline-flex items-center gap-1 hover:text-white"
                  >
                    Record <ArrowUpDown className="h-3 w-3" />
                  </button>
                </th>
                <th className="px-3 py-2.5 text-right font-medium">
                  <button
                    type="button"
                    onClick={() => handleSort('points_scored')}
                    className="inline-flex items-center gap-1 hover:text-white"
                  >
                    Points <ArrowUpDown className="h-3 w-3" />
                  </button>
                </th>
                <th className="px-3 py-2.5 text-center font-medium">
                  <button
                    type="button"
                    onClick={() => handleSort('ppg_rank')}
                    className="inline-flex items-center gap-1 hover:text-white"
                  >
                    PPG Rk <ArrowUpDown className="h-3 w-3" />
                  </button>
                </th>
                <th className="px-3 py-2.5 text-center font-medium">
                  <button
                    type="button"
                    onClick={() => handleSort('max_points_for_rank')}
                    className="inline-flex items-center gap-1 hover:text-white"
                  >
                    Max PF Rk <ArrowUpDown className="h-3 w-3" />
                  </button>
                </th>
                <th className="pl-3 py-2.5 text-right font-medium">
                  <button
                    type="button"
                    onClick={() => handleSort('adjusted_average_age')}
                    className="inline-flex items-center gap-1 hover:text-white"
                  >
                    Adj. Age <ArrowUpDown className="h-3 w-3" />
                  </button>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {sortedTeams.map((team) => (
                <tr
                  key={team.owner}
                  onClick={() => onSelectTeam(team.owner)}
                  className="cursor-pointer transition hover:bg-slate-800/40"
                >
                  <td className="py-3 pr-3">
                    <div className="flex items-center gap-2.5">
                      <span
                        className="h-2.5 w-2.5 shrink-0 rounded-full"
                        style={{ backgroundColor: colorMap[team.owner] }}
                      />
                      <div>
                        <div className="font-semibold text-white">{team.team_name}</div>
                        <div className="text-[11px] text-slate-400">@{team.owner}</div>
                      </div>
                    </div>
                  </td>
                  <td className="px-3 py-3 text-right font-mono">
                    <span className="font-semibold text-white">
                      {formatValue(team.dynasty_overall_value)}
                    </span>
                    <span className="ml-1.5 text-[11px] text-slate-400">
                      #{team.dynasty_overall_rank}
                    </span>
                  </td>
                  <td className="px-3 py-3 text-right font-mono">
                    <span className="text-slate-200">
                      {formatValue(team.redraft_overall_value)}
                    </span>
                    {team.redraft_overall_rank ? (
                      <span className="ml-1.5 text-[11px] text-slate-400">
                        #{team.redraft_overall_rank}
                      </span>
                    ) : null}
                  </td>
                  <td
                    className={`px-3 py-3 text-right font-mono font-medium ${deltaColorClass(
                      team.dynasty_trend_30_day
                    )}`}
                  >
                    {formatDelta(team.dynasty_trend_30_day)}
                  </td>
                  <td className="px-3 py-3 text-center font-mono text-slate-200">
                    {team.wins}-{team.losses}
                    {team.ties > 0 ? `-${team.ties}` : ''}
                  </td>
                  <td className="px-3 py-3 text-right font-mono text-slate-200">
                    {formatValue(team.points_scored)}
                  </td>
                  <td className="px-3 py-3 text-center">
                    <span
                      className={`inline-block min-w-7 rounded px-1.5 py-0.5 font-mono text-[11px] ${rankBadgeTone(
                        team.ppg_rank
                      )}`}
                    >
                      {team.ppg_rank ?? '—'}
                    </span>
                  </td>
                  <td className="px-3 py-3 text-center">
                    <span
                      className={`inline-block min-w-7 rounded px-1.5 py-0.5 font-mono text-[11px] ${rankBadgeTone(
                        team.max_points_for_rank
                      )}`}
                    >
                      {team.max_points_for_rank ?? '—'}
                    </span>
                  </td>
                  <td className="pl-3 py-3 text-right font-mono text-slate-200">
                    {formatDecimal(team.adjusted_average_age, 1)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Positional Breakdown: Stacked Bar Chart + Positional Rank Matrix */}
      <div className="grid gap-6 xl:grid-cols-2">
        <section className="rounded-2xl border border-slate-800/80 bg-slate-900/60 p-5 shadow-xl">
          <h2 className="text-lg font-semibold text-white">Positional Value Composition</h2>
          <p className="mb-4 text-xs text-slate-400">
            Dynasty value split across QB, RB, WR, TE, and Draft Picks
          </p>
          <div className="h-[380px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={positionalChartData}
                layout="vertical"
                margin={{ top: 4, right: 16, left: 16, bottom: 4 }}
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
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#020617',
                    borderColor: '#334155',
                    borderRadius: '0.75rem',
                    fontSize: '12px',
                  }}
                  formatter={(value: number) => formatValue(value)}
                />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
                <Bar dataKey="QB" stackId="a" fill={POSITION_COLORS.QB} />
                <Bar dataKey="RB" stackId="a" fill={POSITION_COLORS.RB} />
                <Bar dataKey="WR" stackId="a" fill={POSITION_COLORS.WR} />
                <Bar dataKey="TE" stackId="a" fill={POSITION_COLORS.TE} />
                <Bar
                  dataKey="PICK"
                  name="Picks"
                  stackId="a"
                  fill={POSITION_COLORS.PICK}
                  radius={[0, 4, 4, 0]}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>

        <section className="rounded-2xl border border-slate-800/80 bg-slate-900/60 p-5 shadow-xl">
          <h2 className="text-lg font-semibold text-white">Positional Rank Heatmap</h2>
          <p className="mb-4 text-xs text-slate-400">
            Dynasty rank (1 = strongest) and value by position group
          </p>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-800 text-[11px] uppercase text-slate-400">
                  <th className="py-2 pr-2 font-medium">Owner</th>
                  <th className="px-2 py-2 text-center font-medium text-rose-300">QB</th>
                  <th className="px-2 py-2 text-center font-medium text-emerald-300">RB</th>
                  <th className="px-2 py-2 text-center font-medium text-sky-300">WR</th>
                  <th className="px-2 py-2 text-center font-medium text-amber-300">TE</th>
                  <th className="pl-2 py-2 text-center font-medium text-violet-300">Picks</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60">
                {[...latestTeamSnapshots]
                  .sort((a, b) => a.dynasty_overall_rank - b.dynasty_overall_rank)
                  .map((t) => (
                    <tr
                      key={t.owner}
                      onClick={() => onSelectTeam(t.owner)}
                      className="cursor-pointer transition hover:bg-slate-800/40"
                    >
                      <td className="py-2 pr-2 font-medium text-slate-200">{t.owner}</td>
                      {(
                        [
                          [t.dynasty_qb_rank, t.dynasty_qb_value],
                          [t.dynasty_rb_rank, t.dynasty_rb_value],
                          [t.dynasty_wr_rank, t.dynasty_wr_value],
                          [t.dynasty_te_rank, t.dynasty_te_value],
                          [t.dynasty_pick_rank, t.dynasty_pick_value],
                        ] as Array<[number | null, number]>
                      ).map(([rank, val], idx) => (
                        <td key={idx} className="px-1.5 py-2 text-center">
                          <div
                            className={`rounded-md px-1.5 py-1 font-mono ${rankBadgeTone(rank)}`}
                          >
                            <div className="text-[11px] font-bold">#{rank ?? '—'}</div>
                            <div className="text-[10px] opacity-80">
                              {(val / 1000).toFixed(1)}k
                            </div>
                          </div>
                        </td>
                      ))}
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </div>
  );
}
