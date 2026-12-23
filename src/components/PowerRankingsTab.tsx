'use client';

import { useCallback, useMemo } from 'react';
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
import { SortHeader, useTableSort } from './SortableTable';
import { POSITION_COLORS } from '@/lib/colors';
import { deltaColorClass, formatDecimal, formatDelta, formatValue } from '@/lib/format';
import type { TeamSnapshot } from '@/lib/types';

interface PowerRankingsTabProps {
  latestTeamSnapshots: TeamSnapshot[];
  colorMap: Record<string, string>;
  onSelectTeam: (owner: string) => void;
}

type StandingsSortKey =
  | 'team_name'
  | 'dynasty_overall_value'
  | 'redraft_overall_value'
  | 'dynasty_trend_30_day'
  | 'wins'
  | 'points_scored'
  | 'ppg_rank'
  | 'max_points_for_rank'
  | 'adjusted_average_age';

type HeatmapSortKey =
  | 'owner'
  | 'dynasty_qb_value'
  | 'dynasty_rb_value'
  | 'dynasty_wr_value'
  | 'dynasty_te_value'
  | 'dynasty_pick_value';

function rankBadgeTone(rank: number | null): string {
  if (rank === null) return 'bg-[#122a1f] text-[#8fad9d]';
  if (rank <= 3) return 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30';
  if (rank <= 6) return 'bg-amber-500/15 text-sky-300 border border-sky-500/25';
  if (rank <= 9) return 'bg-amber-500/15 text-amber-300 border border-amber-500/25';
  return 'bg-rose-500/15 text-rose-300 border border-rose-500/25';
}

export function PowerRankingsTab({
  latestTeamSnapshots,
  colorMap,
  onSelectTeam,
}: PowerRankingsTabProps) {
  const getStandingsValue = useCallback(
    (team: TeamSnapshot, key: StandingsSortKey) => team[key],
    []
  );

  const {
    sortedRows: sortedTeams,
    sortKey,
    sortDir,
    toggleSort,
  } = useTableSort<TeamSnapshot, StandingsSortKey>(
    latestTeamSnapshots,
    'dynasty_overall_value',
    'desc',
    getStandingsValue,
    ['team_name', 'ppg_rank', 'max_points_for_rank', 'adjusted_average_age']
  );

  const getHeatmapValue = useCallback(
    (team: TeamSnapshot, key: HeatmapSortKey) => team[key],
    []
  );

  const {
    sortedRows: sortedHeatmapTeams,
    sortKey: heatmapSortKey,
    sortDir: heatmapSortDir,
    toggleSort: toggleHeatmapSort,
  } = useTableSort<TeamSnapshot, HeatmapSortKey>(
    latestTeamSnapshots,
    'dynasty_qb_value',
    'desc',
    getHeatmapValue,
    ['owner']
  );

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
      <section className="rounded-2xl border border-amber-500/20 bg-[#0c2017]/85 p-5 shadow-xl">
        <div className="mb-4 flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="font-serif text-lg font-semibold text-[#fbf5e8]">Power Rankings & Standings</h2>
            <p className="text-xs text-[#9ab5a7]">
              Click any column header to sort · Click any team to open full roster breakdown
            </p>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[820px] text-left text-xs">
            <thead>
              <tr className="border-b border-emerald-900/70 text-[11px] tracking-wider text-[#9ab5a7] uppercase">
                <th className="py-2.5 pr-3 font-medium">
                  <SortHeader
                    label="Team"
                    columnKey="team_name"
                    activeKey={sortKey}
                    direction={sortDir}
                    onSort={toggleSort}
                    align="left"
                  />
                </th>
                <th className="px-3 py-2.5 font-medium">
                  <SortHeader
                    label="Dynasty"
                    columnKey="dynasty_overall_value"
                    activeKey={sortKey}
                    direction={sortDir}
                    onSort={toggleSort}
                  />
                </th>
                <th className="px-3 py-2.5 font-medium">
                  <SortHeader
                    label="Redraft"
                    columnKey="redraft_overall_value"
                    activeKey={sortKey}
                    direction={sortDir}
                    onSort={toggleSort}
                  />
                </th>
                <th className="px-3 py-2.5 font-medium">
                  <SortHeader
                    label="30D Trend"
                    columnKey="dynasty_trend_30_day"
                    activeKey={sortKey}
                    direction={sortDir}
                    onSort={toggleSort}
                  />
                </th>
                <th className="px-3 py-2.5 font-medium">
                  <SortHeader
                    label="Record"
                    columnKey="wins"
                    activeKey={sortKey}
                    direction={sortDir}
                    onSort={toggleSort}
                    align="center"
                  />
                </th>
                <th className="px-3 py-2.5 font-medium">
                  <SortHeader
                    label="Points"
                    columnKey="points_scored"
                    activeKey={sortKey}
                    direction={sortDir}
                    onSort={toggleSort}
                  />
                </th>
                <th className="px-3 py-2.5 font-medium">
                  <SortHeader
                    label="PPG Rk"
                    columnKey="ppg_rank"
                    activeKey={sortKey}
                    direction={sortDir}
                    onSort={toggleSort}
                    align="center"
                  />
                </th>
                <th className="px-3 py-2.5 font-medium">
                  <SortHeader
                    label="Max PF Rk"
                    columnKey="max_points_for_rank"
                    activeKey={sortKey}
                    direction={sortDir}
                    onSort={toggleSort}
                    align="center"
                  />
                </th>
                <th className="pl-3 py-2.5 font-medium">
                  <SortHeader
                    label="Adj. Age"
                    columnKey="adjusted_average_age"
                    activeKey={sortKey}
                    direction={sortDir}
                    onSort={toggleSort}
                  />
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-emerald-900/55">
              {sortedTeams.map((team) => (
                <tr
                  key={team.owner}
                  onClick={() => onSelectTeam(team.owner)}
                  className="cursor-pointer transition hover:bg-emerald-900/35"
                >
                  <td className="py-3 pr-3">
                    <div className="flex items-center gap-2.5">
                      <span
                        className="h-2.5 w-2.5 shrink-0 rounded-full"
                        style={{ backgroundColor: colorMap[team.owner] }}
                      />
                      <div>
                        <div className="font-semibold text-[#fbf5e8]">{team.team_name}</div>
                        <div className="text-[11px] text-[#9ab5a7]">@{team.owner}</div>
                      </div>
                    </div>
                  </td>
                  <td className="px-3 py-3 text-right font-mono">
                    <span className="font-semibold text-[#fbf5e8]">
                      {formatValue(team.dynasty_overall_value)}
                    </span>
                    <span className="ml-1.5 text-[11px] text-[#9ab5a7]">
                      #{team.dynasty_overall_rank}
                    </span>
                  </td>
                  <td className="px-3 py-3 text-right font-mono">
                    <span className="text-[#f0e8da]">
                      {formatValue(team.redraft_overall_value)}
                    </span>
                    {team.redraft_overall_rank ? (
                      <span className="ml-1.5 text-[11px] text-[#9ab5a7]">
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
                  <td className="px-3 py-3 text-center font-mono text-[#f0e8da]">
                    {team.wins}-{team.losses}
                    {team.ties > 0 ? `-${team.ties}` : ''}
                  </td>
                  <td className="px-3 py-3 text-right font-mono text-[#f0e8da]">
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
                  <td className="pl-3 py-3 text-right font-mono text-[#f0e8da]">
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
        <section className="rounded-2xl border border-amber-500/20 bg-[#0c2017]/85 p-5 shadow-xl">
          <h2 className="font-serif text-lg font-semibold text-[#fbf5e8]">Positional Value Composition</h2>
          <p className="mb-4 text-xs text-[#9ab5a7]">
            Dynasty value split across QB, RB, WR, TE, and Draft Picks
          </p>
          <div className="h-[380px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={positionalChartData}
                layout="vertical"
                margin={{ top: 4, right: 16, left: 16, bottom: 4 }}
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
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#07150f',
                    borderColor: '#9c7d36',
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

        <section className="rounded-2xl border border-amber-500/20 bg-[#0c2017]/85 p-5 shadow-xl">
          <h2 className="font-serif text-lg font-semibold text-[#fbf5e8]">Positional Rank Heatmap</h2>
          <p className="mb-4 text-xs text-[#9ab5a7]">
            Click any position header to rank teams by that position group
          </p>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-emerald-900/70 text-[11px] uppercase text-[#9ab5a7]">
                  <th className="py-2 pr-2 font-medium">
                    <SortHeader
                      label="Owner"
                      columnKey="owner"
                      activeKey={heatmapSortKey}
                      direction={heatmapSortDir}
                      onSort={toggleHeatmapSort}
                      align="left"
                    />
                  </th>
                  <th className="px-2 py-2 font-medium text-rose-300">
                    <SortHeader
                      label="QB"
                      columnKey="dynasty_qb_value"
                      activeKey={heatmapSortKey}
                      direction={heatmapSortDir}
                      onSort={toggleHeatmapSort}
                      align="center"
                    />
                  </th>
                  <th className="px-2 py-2 font-medium text-emerald-300">
                    <SortHeader
                      label="RB"
                      columnKey="dynasty_rb_value"
                      activeKey={heatmapSortKey}
                      direction={heatmapSortDir}
                      onSort={toggleHeatmapSort}
                      align="center"
                    />
                  </th>
                  <th className="px-2 py-2 font-medium text-sky-300">
                    <SortHeader
                      label="WR"
                      columnKey="dynasty_wr_value"
                      activeKey={heatmapSortKey}
                      direction={heatmapSortDir}
                      onSort={toggleHeatmapSort}
                      align="center"
                    />
                  </th>
                  <th className="px-2 py-2 font-medium text-amber-300">
                    <SortHeader
                      label="TE"
                      columnKey="dynasty_te_value"
                      activeKey={heatmapSortKey}
                      direction={heatmapSortDir}
                      onSort={toggleHeatmapSort}
                      align="center"
                    />
                  </th>
                  <th className="pl-2 py-2 font-medium text-violet-300">
                    <SortHeader
                      label="Picks"
                      columnKey="dynasty_pick_value"
                      activeKey={heatmapSortKey}
                      direction={heatmapSortDir}
                      onSort={toggleHeatmapSort}
                      align="center"
                    />
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-emerald-900/55">
                {sortedHeatmapTeams.map((t) => (
                  <tr
                    key={t.owner}
                    onClick={() => onSelectTeam(t.owner)}
                    className="cursor-pointer transition hover:bg-emerald-900/35"
                  >
                    <td className="py-2 pr-2 font-medium text-[#f0e8da]">{t.owner}</td>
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
