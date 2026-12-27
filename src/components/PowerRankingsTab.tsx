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
import { buildOwnerColorMap, POSITION_COLORS } from '@/lib/colors';
import { deltaColorClass, formatDecimal, formatDelta, formatValue } from '@/lib/format';
import { truncateChartLabel, useIsMobile } from '@/lib/useIsMobile';
import { useNavigateToTeam } from '@/lib/useTeamNavigation';
import type { TeamSnapshot } from '@/lib/types';

interface PowerRankingsTabProps {
  latestTeamSnapshots: TeamSnapshot[];
  owners?: string[];
  colorMap?: Record<string, string>;
  selectedSeason?: number | 'all';
  onSelectTeam?: (owner: string) => void;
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
  if (rank === null) return 'bg-[#f4ede0] text-[#787062]';
  if (rank <= 3) return 'bg-emerald-50 text-emerald-800 border border-emerald-200';
  if (rank <= 6) return 'bg-sky-50 text-sky-800 border border-sky-200';
  if (rank <= 9) return 'bg-amber-50 text-amber-800 border border-amber-200';
  return 'bg-rose-50 text-rose-800 border border-rose-200';
}

export function PowerRankingsTab({
  latestTeamSnapshots,
  owners,
  colorMap: colorMapProp,
  selectedSeason,
  onSelectTeam: onSelectTeamProp,
}: PowerRankingsTabProps) {
  const navigateToTeam = useNavigateToTeam(selectedSeason);
  const onSelectTeam = onSelectTeamProp ?? navigateToTeam;
  const isMobile = useIsMobile();
  const colorMap = useMemo(
    () =>
      colorMapProp ??
      buildOwnerColorMap(owners ?? latestTeamSnapshots.map((t) => t.owner)),
    [colorMapProp, owners, latestTeamSnapshots]
  );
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
      <section className="rounded-2xl border border-[#dfd2b8] bg-[#fffdf9] p-5 shadow-sm shadow-[#3d2e17]/5">
        <div className="mb-4 flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="font-serif text-lg font-semibold text-[#1c1915]">Power Rankings & Standings</h2>
            <p className="text-xs text-[#645b4e]">
              Click any column header to sort · Click any team to open full roster breakdown
            </p>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[820px] text-left text-xs">
            <thead>
              <tr className="border-b border-[#e6dcc8] text-[11px] tracking-wider text-[#645b4e] uppercase">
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
            <tbody className="divide-y divide-[#ece3d1]">
              {sortedTeams.map((team) => (
                <tr
                  key={team.owner}
                  onClick={() => onSelectTeam(team.owner)}
                  className="cursor-pointer transition hover:bg-[#f5efe2]"
                >
                  <td className="py-3 pr-3">
                    <div className="flex items-center gap-2.5">
                      <span
                        className="h-2.5 w-2.5 shrink-0 rounded-full"
                        style={{ backgroundColor: colorMap[team.owner] }}
                      />
                      <div>
                        <div className="font-semibold text-[#1c1915]">{team.team_name}</div>
                        <div className="text-[11px] text-[#645b4e]">@{team.owner}</div>
                      </div>
                    </div>
                  </td>
                  <td className="px-3 py-3 text-right font-mono">
                    <span className="font-semibold text-[#1c1915]">
                      {formatValue(team.dynasty_overall_value)}
                    </span>
                    <span className="ml-1.5 text-[11px] text-[#645b4e]">
                      #{team.dynasty_overall_rank}
                    </span>
                  </td>
                  <td className="px-3 py-3 text-right font-mono">
                    <span className="text-[#2c261f]">
                      {formatValue(team.redraft_overall_value)}
                    </span>
                    {team.redraft_overall_rank ? (
                      <span className="ml-1.5 text-[11px] text-[#645b4e]">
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
                  <td className="px-3 py-3 text-center font-mono text-[#2c261f]">
                    {team.wins}-{team.losses}
                    {team.ties > 0 ? `-${team.ties}` : ''}
                  </td>
                  <td className="px-3 py-3 text-right font-mono text-[#2c261f]">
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
                  <td className="pl-3 py-3 text-right font-mono text-[#2c261f]">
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
        <section className="flex min-w-0 flex-col rounded-2xl border border-[#dfd2b8] bg-[#fffdf9] p-3.5 shadow-sm shadow-[#3d2e17]/5 sm:p-5">
          <h2 className="font-serif text-lg font-semibold text-[#1c1915]">Positional Value Composition</h2>
          <p className="mb-4 text-xs text-[#645b4e]">
            Dynasty value split across QB, RB, WR, TE, and Draft Picks
          </p>
          <div className="relative min-h-[340px] w-full min-w-0 flex-1 overflow-hidden">
            <div className="absolute inset-0">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={positionalChartData}
                  layout="vertical"
                  barCategoryGap="24%"
                  margin={
                    isMobile
                      ? { top: 4, right: 8, left: 0, bottom: 4 }
                      : { top: 4, right: 16, left: 16, bottom: 4 }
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
                  <Tooltip
                    allowEscapeViewBox={{ x: false, y: false }}
                    contentStyle={{
                      backgroundColor: '#fffdf9',
                      borderColor: '#d6be88',
                      color: '#1c1915',
                      borderRadius: '0.75rem',
                      fontSize: '12px',
                    }}
                    formatter={(value: number) => formatValue(value)}
                  />
                  <Legend wrapperStyle={{ fontSize: isMobile ? '11px' : '12px' }} />
                  <Bar dataKey="QB" stackId="a" maxBarSize={24} fill={POSITION_COLORS.QB} />
                  <Bar dataKey="RB" stackId="a" maxBarSize={24} fill={POSITION_COLORS.RB} />
                  <Bar dataKey="WR" stackId="a" maxBarSize={24} fill={POSITION_COLORS.WR} />
                  <Bar dataKey="TE" stackId="a" maxBarSize={24} fill={POSITION_COLORS.TE} />
                  <Bar
                    dataKey="PICK"
                    name="Picks"
                    stackId="a"
                    maxBarSize={24}
                    fill={POSITION_COLORS.PICK}
                    radius={[0, 4, 4, 0]}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </section>

        <section className="min-w-0 rounded-2xl border border-[#dfd2b8] bg-[#fffdf9] p-3.5 shadow-sm shadow-[#3d2e17]/5 sm:p-5">
          <h2 className="font-serif text-lg font-semibold text-[#1c1915]">Positional Rank Heatmap</h2>
          <p className="mb-4 text-xs text-[#645b4e]">
            Click any position header to rank teams by that position group
          </p>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#e6dcc8] text-[11px] uppercase text-[#645b4e]">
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
                  <th className="px-2 py-2 font-medium text-rose-700">
                    <SortHeader
                      label="QB"
                      columnKey="dynasty_qb_value"
                      activeKey={heatmapSortKey}
                      direction={heatmapSortDir}
                      onSort={toggleHeatmapSort}
                      align="center"
                    />
                  </th>
                  <th className="px-2 py-2 font-medium text-emerald-700">
                    <SortHeader
                      label="RB"
                      columnKey="dynasty_rb_value"
                      activeKey={heatmapSortKey}
                      direction={heatmapSortDir}
                      onSort={toggleHeatmapSort}
                      align="center"
                    />
                  </th>
                  <th className="px-2 py-2 font-medium text-sky-700">
                    <SortHeader
                      label="WR"
                      columnKey="dynasty_wr_value"
                      activeKey={heatmapSortKey}
                      direction={heatmapSortDir}
                      onSort={toggleHeatmapSort}
                      align="center"
                    />
                  </th>
                  <th className="px-2 py-2 font-medium text-amber-700">
                    <SortHeader
                      label="TE"
                      columnKey="dynasty_te_value"
                      activeKey={heatmapSortKey}
                      direction={heatmapSortDir}
                      onSort={toggleHeatmapSort}
                      align="center"
                    />
                  </th>
                  <th className="pl-2 py-2 font-medium text-violet-700">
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
              <tbody className="divide-y divide-[#ece3d1]">
                {sortedHeatmapTeams.map((t) => (
                  <tr
                    key={t.owner}
                    onClick={() => onSelectTeam(t.owner)}
                    className="cursor-pointer transition hover:bg-[#f5efe2]"
                  >
                    <td className="py-2 pr-2 font-medium text-[#2c261f]">{t.owner}</td>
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
