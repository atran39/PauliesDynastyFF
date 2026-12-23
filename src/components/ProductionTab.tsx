'use client';

import { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  LabelList,
  Legend,
  ReferenceLine,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
  ZAxis,
} from 'recharts';
import { PositionBadge } from './PositionBadge';
import {
  computeLinearRegression,
  summarizePositionGroupProduction,
} from '@/lib/analytics';
import { POSITION_COLORS } from '@/lib/colors';
import { deltaColorClass, formatDecimal, formatDelta, formatValue } from '@/lib/format';
import type { SleeperPlayerProductionRow, SleeperProductionRow } from '@/lib/types';

interface ProductionTabProps {
  sleeperProduction: SleeperProductionRow[];
  sleeperPlayerProduction: SleeperPlayerProductionRow[];
  colorMap: Record<string, string>;
  onSelectTeam: (owner: string) => void;
}

type PosChartMode = 'points' | 'share';
type PlayerChartMode = 'starter' | 'stacked';

export function ProductionTab({
  sleeperProduction,
  sleeperPlayerProduction,
  colorMap,
  onSelectTeam,
}: ProductionTabProps) {
  const [posChartMode, setPosChartMode] = useState<PosChartMode>('points');
  const [selectedOwner, setSelectedOwner] = useState<string>('ALL');
  const [posFilter, setPosFilter] = useState<string>('ALL');
  const [playerChartMode, setPlayerChartMode] = useState<PlayerChartMode>('starter');

  // 1. Position Group Aggregation
  const { teams: posTeams, leagueAvg } = useMemo(
    () => summarizePositionGroupProduction(sleeperPlayerProduction),
    [sleeperPlayerProduction]
  );

  const teamTotalByOwner = useMemo(() => {
    const map = new Map<string, number>();
    for (const t of posTeams) map.set(t.owner, t.total);
    return map;
  }, [posTeams]);

  const posBarData = useMemo(() => {
    return posTeams.map((t) =>
      posChartMode === 'points'
        ? {
            owner: t.owner,
            team_name: t.team_name,
            QB: t.QB,
            RB: t.RB,
            WR: t.WR,
            TE: t.TE,
            total: t.total,
          }
        : {
            owner: t.owner,
            team_name: t.team_name,
            QB: t.qbPct,
            RB: t.rbPct,
            WR: t.wrPct,
            TE: t.tePct,
            total: t.total,
          }
    );
  }, [posTeams, posChartMode]);

  // 2. Player-Level Contributions
  const filteredPlayers = useMemo(() => {
    return sleeperPlayerProduction
      .filter((r) => {
        if (selectedOwner !== 'ALL' && r.owner !== selectedOwner) return false;
        if (posFilter !== 'ALL' && r.position !== posFilter) return false;
        if (playerChartMode === 'starter' && Number(r.starter_points) <= 0) return false;
        return true;
      })
      .map((r) => {
        const starterPts = Number(r.starter_points || 0);
        const benchPts = Number(r.bench_points || 0);
        const starts = Number(r.starts || 0);
        const ownerKey = r.owner || r.team_name;
        const teamTotal = teamTotalByOwner.get(ownerKey) || 0;
        return {
          ...r,
          starter_points: starterPts,
          bench_points: benchPts,
          total_roster_points: Number((starterPts + benchPts).toFixed(1)),
          max_week_points: Number(r.max_week_points || 0),
          starts,
          ppg: starts > 0 ? starterPts / starts : 0,
          sharePct: teamTotal > 0 ? (starterPts / teamTotal) * 100 : 0,
          chartLabel:
            selectedOwner === 'ALL'
              ? `${r.player_name} (${ownerKey})`
              : r.player_name,
        };
      })
      .sort((a, b) =>
        playerChartMode === 'stacked'
          ? b.total_roster_points - a.total_roster_points
          : b.starter_points - a.starter_points
      );
  }, [sleeperPlayerProduction, selectedOwner, posFilter, playerChartMode, teamTotalByOwner]);

  const topPlayerChartData = useMemo(() => filteredPlayers.slice(0, 16), [filteredPlayers]);

  const selectedTeamPosSummary = useMemo(
    () => (selectedOwner !== 'ALL' ? posTeams.find((t) => t.owner === selectedOwner) ?? null : null),
    [posTeams, selectedOwner]
  );

  // 3. Yards vs. TDs Scatter + OLS Regression
  const { enriched, regression, trendSegment, xDomain, yDomain } = useMemo(() => {
    const pts = sleeperProduction.map((r) => ({
      x: Number(r.total_yards),
      y: Number(r.total_tds),
    }));
    const reg = computeLinearRegression(pts);

    const withExpected = sleeperProduction.map((r) => {
      const expectedTds = reg ? reg.slope * Number(r.total_yards) + reg.intercept : null;
      const tdDiff = expectedTds !== null ? Number(r.total_tds) - expectedTds : null;
      return {
        ...r,
        total_yards: Number(r.total_yards),
        total_tds: Number(r.total_tds),
        label: r.owner || r.team_name,
        expectedTds,
        tdDiff,
      };
    });

    const segment: [{ x: number; y: number }, { x: number; y: number }] | null = reg
      ? [
          {
            x: reg.minX,
            y: Number((reg.slope * reg.minX + reg.intercept).toFixed(2)),
          },
          {
            x: reg.maxX,
            y: Number((reg.slope * reg.maxX + reg.intercept).toFixed(2)),
          },
        ]
      : null;

    if (pts.length === 0) {
      return {
        enriched: withExpected,
        regression: reg,
        trendSegment: segment,
        xDomain: [0, 10000] as [number, number],
        yDomain: [0, 100] as [number, number],
      };
    }

    const xs = pts.map((p) => p.x);
    const ys = pts.map((p) => p.y);
    const minX = Math.min(...xs);
    const maxX = Math.max(...xs);
    const minY = Math.min(...ys);
    const maxY = Math.max(...ys);
    const padX = Math.max(250, Math.round((maxX - minX) * 0.08));
    const padY = Math.max(4, Math.round((maxY - minY) * 0.12));

    return {
      enriched: withExpected,
      regression: reg,
      trendSegment: segment,
      xDomain: [Math.floor((minX - padX) / 100) * 100, Math.ceil((maxX + padX) / 100) * 100] as [
        number,
        number,
      ],
      yDomain: [Math.max(0, Math.floor(minY - padY)), Math.ceil(maxY + padY)] as [number, number],
    };
  }, [sleeperProduction]);

  if (sleeperProduction.length === 0 && sleeperPlayerProduction.length === 0) {
    return (
      <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-10 text-center text-sm text-slate-400">
        No regular-season Sleeper starter production data available for this season yet.
      </div>
    );
  }

  const season = sleeperPlayerProduction[0]?.season ?? sleeperProduction[0]?.season;
  const lastWeek =
    sleeperPlayerProduction[0]?.last_scored_week ?? sleeperProduction[0]?.last_scored_week;

  return (
    <div className="space-y-6">
      {/* SECTION 1: Points by Position Group */}
      {posTeams.length > 0 ? (
        <div className="grid gap-6 xl:grid-cols-2">
          <section className="rounded-2xl border border-slate-800/80 bg-slate-900/60 p-5 shadow-xl">
            <div className="mb-4 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="text-lg font-semibold text-white">
                  Season Starter Points by Position ({season}, Wks 1–{lastWeek})
                </h2>
                <p className="text-xs text-slate-400">
                  Exact league-scoring fantasy points contributed by each starting position group
                </p>
              </div>
              <div className="inline-flex shrink-0 rounded-lg border border-slate-800 bg-slate-950 p-0.5 text-xs">
                <button
                  type="button"
                  onClick={() => setPosChartMode('points')}
                  className={`rounded-md px-2.5 py-1 font-medium transition ${
                    posChartMode === 'points'
                      ? 'bg-sky-500/20 text-sky-300'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  Total Pts
                </button>
                <button
                  type="button"
                  onClick={() => setPosChartMode('share')}
                  className={`rounded-md px-2.5 py-1 font-medium transition ${
                    posChartMode === 'share'
                      ? 'bg-sky-500/20 text-sky-300'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  % Share
                </button>
              </div>
            </div>

            <div className="h-[380px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={posBarData}
                  layout="vertical"
                  margin={{ top: 4, right: 16, left: 16, bottom: 4 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" horizontal={false} />
                  <XAxis
                    type="number"
                    domain={posChartMode === 'share' ? [0, 100] : ['auto', 'auto']}
                    stroke="#64748b"
                    tick={{ fill: '#94a3b8', fontSize: 11 }}
                    tickFormatter={(v: number) =>
                      posChartMode === 'share' ? `${v.toFixed(0)}%` : formatValue(v)
                    }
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
                    formatter={(val: number, name: string) =>
                      posChartMode === 'share'
                        ? [`${Number(val).toFixed(1)}%`, name]
                        : [`${Number(val).toFixed(1)} pts`, name]
                    }
                  />
                  <Legend wrapperStyle={{ fontSize: '12px' }} />
                  <Bar dataKey="QB" stackId="pos" fill={POSITION_COLORS.QB} />
                  <Bar dataKey="RB" stackId="pos" fill={POSITION_COLORS.RB} />
                  <Bar dataKey="WR" stackId="pos" fill={POSITION_COLORS.WR} />
                  <Bar
                    dataKey="TE"
                    stackId="pos"
                    fill={POSITION_COLORS.TE}
                    radius={[0, 4, 4, 0]}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </section>

          <section className="rounded-2xl border border-slate-800/80 bg-slate-900/60 p-5 shadow-xl">
            <h2 className="text-lg font-semibold text-white">
              Position Group Points vs. League Avg
            </h2>
            <p className="mb-4 text-xs text-slate-400">
              League avg: QB {leagueAvg.QB} · RB {leagueAvg.RB} · WR {leagueAvg.WR} · TE{' '}
              {leagueAvg.TE} · Click a team to inspect their player breakdown below
            </p>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-800 text-[11px] uppercase text-slate-400">
                    <th className="py-2 pr-2 font-medium">Owner</th>
                    <th className="px-2 py-2 text-right font-medium text-rose-300">QB</th>
                    <th className="px-2 py-2 text-right font-medium text-emerald-300">RB</th>
                    <th className="px-2 py-2 text-right font-medium text-sky-300">WR</th>
                    <th className="px-2 py-2 text-right font-medium text-amber-300">TE</th>
                    <th className="pl-2 py-2 text-right font-medium text-white">Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60 font-mono">
                  {posTeams.map((t) => {
                    const isSelected = selectedOwner === t.owner;
                    return (
                      <tr
                        key={t.roster_id}
                        onClick={() =>
                          setSelectedOwner((prev) => (prev === t.owner ? 'ALL' : t.owner))
                        }
                        className={`cursor-pointer transition ${
                          isSelected ? 'bg-sky-500/15' : 'hover:bg-slate-800/40'
                        }`}
                      >
                        <td className="py-2 pr-2 font-sans font-medium text-white">
                          <span className="inline-flex items-center gap-1.5">
                            <span
                              className="h-2 w-2 rounded-full"
                              style={{ backgroundColor: colorMap[t.owner] || '#38bdf8' }}
                            />
                            {t.owner}
                          </span>
                        </td>
                        {(
                          [
                            [t.QB, t.QB - leagueAvg.QB],
                            [t.RB, t.RB - leagueAvg.RB],
                            [t.WR, t.WR - leagueAvg.WR],
                            [t.TE, t.TE - leagueAvg.TE],
                          ] as Array<[number, number]>
                        ).map(([pts, diff], idx) => (
                          <td key={idx} className="px-2 py-2 text-right">
                            <div className="text-slate-200">{pts.toFixed(0)}</div>
                            <div className={`text-[10px] ${deltaColorClass(diff)}`}>
                              {formatDelta(diff)}
                            </div>
                          </td>
                        ))}
                        <td className="pl-2 py-2 text-right">
                          <div className="font-semibold text-white">{t.total.toFixed(1)}</div>
                          <div
                            className={`text-[10px] ${deltaColorClass(
                              t.total - leagueAvg.total
                            )}`}
                          >
                            {formatDelta(t.total - leagueAvg.total)}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      ) : null}

      {/* SECTION 2: Individual Player Point Contributions */}
      {sleeperPlayerProduction.length > 0 ? (
        <section className="rounded-2xl border border-slate-800/80 bg-slate-900/60 p-5 shadow-xl">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div>
              <h2 className="text-lg font-semibold text-white">
                Player Point Contributions —{' '}
                {selectedOwner === 'ALL'
                  ? `League Top Scorers (${season})`
                  : `${selectedOwner} (${selectedTeamPosSummary?.team_name ?? selectedOwner})`}
              </h2>
              <p className="text-xs text-slate-400">
                How many in-season fantasy points came from each player in your starting lineup
                {playerChartMode === 'stacked' ? ' vs. scored on the bench' : ''}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 text-xs">
              <select
                aria-label="Filter player production by team"
                value={selectedOwner}
                onChange={(e) => setSelectedOwner(e.target.value)}
                className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 font-medium text-white focus:border-sky-500 focus:outline-none"
              >
                <option value="ALL">All League (Top Scorers)</option>
                {posTeams.map((t) => (
                  <option key={t.owner} value={t.owner}>
                    {t.owner} ({t.total.toFixed(0)} pts)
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

              <div className="inline-flex rounded-lg border border-slate-800 bg-slate-950 p-0.5">
                <button
                  type="button"
                  onClick={() => setPlayerChartMode('starter')}
                  className={`rounded-md px-2.5 py-1 font-medium transition ${
                    playerChartMode === 'starter'
                      ? 'bg-sky-500/20 text-sky-300'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  Starters Only
                </button>
                <button
                  type="button"
                  onClick={() => setPlayerChartMode('stacked')}
                  className={`rounded-md px-2.5 py-1 font-medium transition ${
                    playerChartMode === 'stacked'
                      ? 'bg-sky-500/20 text-sky-300'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  + Bench Pts
                </button>
              </div>
            </div>
          </div>

          {/* Selected Team Positional Summary Pills */}
          {selectedTeamPosSummary ? (
            <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-5">
              {(
                [
                  ['QB', selectedTeamPosSummary.QB, selectedTeamPosSummary.qbPct],
                  ['RB', selectedTeamPosSummary.RB, selectedTeamPosSummary.rbPct],
                  ['WR', selectedTeamPosSummary.WR, selectedTeamPosSummary.wrPct],
                  ['TE', selectedTeamPosSummary.TE, selectedTeamPosSummary.tePct],
                ] as Array<[string, number, number]>
              ).map(([pos, pts, pct]) => (
                <button
                  key={pos}
                  type="button"
                  onClick={() => setPosFilter((prev) => (prev === pos ? 'ALL' : pos))}
                  className={`flex items-center justify-between rounded-xl border px-3 py-2 text-xs transition ${
                    posFilter === pos
                      ? 'border-sky-500/60 bg-sky-500/15'
                      : 'border-slate-800 bg-slate-950/60 hover:border-slate-700'
                  }`}
                >
                  <PositionBadge position={pos} />
                  <div className="text-right font-mono">
                    <div className="font-semibold text-white">{pts.toFixed(1)}</div>
                    <div className="text-[10px] text-slate-400">{pct.toFixed(1)}%</div>
                  </div>
                </button>
              ))}
              <div className="flex items-center justify-between rounded-xl border border-slate-700 bg-slate-950/80 px-3 py-2 text-xs">
                <span className="font-semibold text-slate-300">TOTAL</span>
                <div className="text-right font-mono">
                  <div className="font-bold text-white">
                    {selectedTeamPosSummary.total.toFixed(1)}
                  </div>
                  <div className="text-[10px] text-slate-400">Starter pts</div>
                </div>
              </div>
            </div>
          ) : null}

          {/* Horizontal Bar Chart of Top Player Contributors */}
          <div className="mt-5 h-[420px] w-full">
            {topPlayerChartData.length === 0 ? (
              <div className="flex h-full items-center justify-center text-sm text-slate-500">
                No matching player scoring data for this filter.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={topPlayerChartData}
                  layout="vertical"
                  margin={{ top: 4, right: 24, left: 12, bottom: 4 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" horizontal={false} />
                  <XAxis
                    type="number"
                    stroke="#64748b"
                    tick={{ fill: '#94a3b8', fontSize: 11 }}
                  />
                  <YAxis
                    type="category"
                    dataKey="chartLabel"
                    width={selectedOwner === 'ALL' ? 185 : 145}
                    stroke="#64748b"
                    tick={{ fill: '#cbd5e1', fontSize: 11 }}
                  />
                  <Tooltip
                    content={({ active, payload }) => {
                      if (!active || !payload || payload.length === 0) return null;
                      const row = payload[0].payload as (typeof topPlayerChartData)[number];
                      return (
                        <div className="rounded-xl border border-slate-700 bg-slate-950/95 p-3 text-xs shadow-2xl">
                          <div className="flex items-center gap-2">
                            <PositionBadge position={row.position} />
                            <span className="font-semibold text-white">{row.player_name}</span>
                            {row.nfl_team ? (
                              <span className="text-slate-400">{row.nfl_team}</span>
                            ) : null}
                          </div>
                          <div className="mt-1 text-[11px] text-slate-400">
                            {row.team_name} (@{row.owner})
                          </div>
                          <div className="mt-2 space-y-0.5 font-mono">
                            <div className="text-white">
                              Starter Pts: <strong>{row.starter_points.toFixed(1)}</strong> (
                              {row.sharePct.toFixed(1)}% of team)
                            </div>
                            <div className="text-slate-300">
                              Starts: {row.starts} · PPG: {row.ppg.toFixed(1)} · Best:{' '}
                              {row.max_week_points.toFixed(1)}
                            </div>
                            <div className="text-slate-400">
                              Bench Pts: {row.bench_points.toFixed(1)}
                            </div>
                          </div>
                        </div>
                      );
                    }}
                  />
                  <Bar
                    dataKey="starter_points"
                    name="Starter Points"
                    stackId="pts"
                    radius={playerChartMode === 'stacked' ? [0, 0, 0, 0] : [0, 4, 4, 0]}
                    isAnimationActive={false}
                  >
                    {topPlayerChartData.map((row) => (
                      <Cell
                        key={`${row.roster_id}-${row.sleeper_player_id}`}
                        fill={POSITION_COLORS[row.position] || '#94a3b8'}
                      />
                    ))}
                  </Bar>
                  {playerChartMode === 'stacked' ? (
                    <Bar
                      dataKey="bench_points"
                      name="Bench Points"
                      stackId="pts"
                      fill="#334155"
                      radius={[0, 4, 4, 0]}
                      isAnimationActive={false}
                    />
                  ) : null}
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>

          {/* Detailed Player Scoring Table */}
          <div className="mt-5 overflow-x-auto rounded-xl border border-slate-800/80 bg-slate-950/50">
            <table className="w-full min-w-[700px] text-left text-xs">
              <thead>
                <tr className="border-b border-slate-800 text-[11px] uppercase text-slate-400">
                  <th className="px-3 py-2 font-medium">Player</th>
                  {selectedOwner === 'ALL' ? (
                    <th className="px-2 py-2 font-medium">Owner</th>
                  ) : null}
                  <th className="px-2 py-2 text-right font-medium">Starts</th>
                  <th className="px-2 py-2 text-right font-medium text-white">Starter Pts</th>
                  <th className="px-2 py-2 text-right font-medium">PPG</th>
                  <th className="px-2 py-2 text-right font-medium">% of Team</th>
                  <th className="px-2 py-2 text-right font-medium">Best Wk</th>
                  <th className="px-3 py-2 text-right font-medium text-slate-400">Bench Pts</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60">
                {filteredPlayers.slice(0, 30).map((r) => (
                  <tr
                    key={`${r.roster_id}-${r.sleeper_player_id}`}
                    className="hover:bg-slate-800/30"
                  >
                    <td className="px-3 py-2">
                      <div className="flex items-center gap-2">
                        <PositionBadge position={r.position} />
                        <span className="font-medium text-white">{r.player_name}</span>
                        {r.nfl_team ? (
                          <span className="text-[11px] text-slate-500">{r.nfl_team}</span>
                        ) : null}
                      </div>
                    </td>
                    {selectedOwner === 'ALL' ? (
                      <td className="px-2 py-2 text-slate-300">{r.owner}</td>
                    ) : null}
                    <td className="px-2 py-2 text-right font-mono text-slate-300">{r.starts}</td>
                    <td className="px-2 py-2 text-right font-mono font-semibold text-white">
                      {r.starter_points.toFixed(1)}
                    </td>
                    <td className="px-2 py-2 text-right font-mono text-slate-300">
                      {r.starts > 0 ? r.ppg.toFixed(1) : '—'}
                    </td>
                    <td className="px-2 py-2 text-right font-mono text-sky-300">
                      {r.sharePct.toFixed(1)}%
                    </td>
                    <td className="px-2 py-2 text-right font-mono text-emerald-300">
                      {r.max_week_points > 0 ? r.max_week_points.toFixed(1) : '—'}
                    </td>
                    <td className="px-3 py-2 text-right font-mono text-slate-400">
                      {r.bench_points.toFixed(1)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ) : null}

      {/* SECTION 3: Yards vs. Touchdowns Scatter + Linear Regression */}
      {sleeperProduction.length > 0 ? (
        <>
          <section className="rounded-2xl border border-slate-800/80 bg-slate-900/60 p-5 shadow-xl">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="text-lg font-semibold text-white">
                  Starter Yards vs. Touchdowns — {season} Regular Season (Weeks 1–
                  {sleeperProduction[0].last_scored_week})
                </h2>
                <p className="text-xs text-slate-400">
                  Passing + rushing + receiving stats from actual weekly starting lineups · Above
                  trendline = TD efficiency; below = positive TD regression candidate
                </p>
              </div>
              {regression ? (
                <div className="rounded-lg border border-slate-800 bg-slate-950 px-3 py-1.5 font-mono text-xs text-slate-300">
                  R² = {regression.rSquared.toFixed(3)} · {(regression.slope * 1000).toFixed(2)} TDs
                  / 1,000 yds
                </div>
              ) : null}
            </div>

            <div className="mt-4 h-[400px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <ScatterChart margin={{ top: 24, right: 32, bottom: 24, left: 12 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                  <XAxis
                    type="number"
                    dataKey="total_yards"
                    name="Total Yards"
                    domain={xDomain}
                    stroke="#64748b"
                    tick={{ fill: '#94a3b8', fontSize: 11 }}
                    tickFormatter={(v: number) => `${(v / 1000).toFixed(1)}k`}
                    label={{
                      value: 'Starter Total Yards (Pass + Rush + Rec)',
                      position: 'insideBottom',
                      offset: -12,
                      fill: '#94a3b8',
                      fontSize: 11,
                    }}
                  />
                  <YAxis
                    type="number"
                    dataKey="total_tds"
                    name="Total TDs"
                    domain={yDomain}
                    stroke="#64748b"
                    tick={{ fill: '#94a3b8', fontSize: 11 }}
                    label={{
                      value: 'Starter Total Touchdowns',
                      angle: -90,
                      position: 'insideLeft',
                      fill: '#94a3b8',
                      fontSize: 11,
                    }}
                  />
                  <ZAxis range={[130, 130]} />
                  {trendSegment ? (
                    <ReferenceLine
                      segment={trendSegment}
                      stroke="#94a3b8"
                      strokeWidth={2}
                      strokeDasharray="6 4"
                      ifOverflow="extendDomain"
                    />
                  ) : null}
                  <Tooltip
                    cursor={{ strokeDasharray: '3 3', stroke: '#475569' }}
                    content={({ active, payload }) => {
                      if (!active || !payload || payload.length === 0) return null;
                      const row = payload[0].payload as (typeof enriched)[number];
                      if (!row || !('team_name' in row)) return null;
                      return (
                        <div className="rounded-xl border border-slate-700 bg-slate-950/95 p-3 text-xs shadow-2xl">
                          <div className="font-semibold text-white">{row.team_name}</div>
                          {row.owner ? (
                            <div className="mb-1.5 text-slate-400">@{row.owner}</div>
                          ) : null}
                          <div className="space-y-0.5 font-mono">
                            <div>Total Yards: {formatValue(row.total_yards)}</div>
                            <div>Total TDs: {formatDecimal(row.total_tds, 0)}</div>
                            {row.expectedTds !== null ? (
                              <div className="text-slate-400">
                                Expected TDs: {row.expectedTds.toFixed(1)}
                              </div>
                            ) : null}
                            {row.tdDiff !== null ? (
                              <div className={deltaColorClass(row.tdDiff)}>
                                TDs vs. Expected: {row.tdDiff >= 0 ? '+' : ''}
                                {row.tdDiff.toFixed(1)}
                              </div>
                            ) : null}
                          </div>
                        </div>
                      );
                    }}
                  />
                  <Scatter
                    name="Teams"
                    data={enriched}
                    onClick={(entry) => {
                      if (entry?.owner) onSelectTeam(String(entry.owner));
                    }}
                    className="cursor-pointer"
                    isAnimationActive={false}
                  >
                    {enriched.map((row) => (
                      <Cell
                        key={row.roster_id}
                        fill={(row.owner && colorMap[row.owner]) || '#38bdf8'}
                        stroke="#0f172a"
                        strokeWidth={1.5}
                      />
                    ))}
                    <LabelList
                      dataKey="label"
                      position="top"
                      offset={8}
                      fill="#cbd5e1"
                      fontSize={10}
                    />
                  </Scatter>
                </ScatterChart>
              </ResponsiveContainer>
            </div>

            {/* Team labels legend */}
            <div className="mt-2 flex flex-wrap gap-3 text-xs">
              {enriched.map((row) => (
                <button
                  key={row.roster_id}
                  type="button"
                  onClick={() => row.owner && onSelectTeam(row.owner)}
                  className="inline-flex items-center gap-1.5 text-slate-300 hover:text-white"
                >
                  <span
                    className="h-2.5 w-2.5 rounded-full"
                    style={{ backgroundColor: (row.owner && colorMap[row.owner]) || '#38bdf8' }}
                  />
                  <span>{row.team_name}</span>
                </button>
              ))}
            </div>
          </section>

          {/* Yards/TDs Breakdown Table */}
          <section className="rounded-2xl border border-slate-800/80 bg-slate-900/60 p-5 shadow-xl">
            <h2 className="mb-3 text-lg font-semibold text-white">
              Starter Yards &amp; TDs Breakdown ({season}, Weeks 1–
              {sleeperProduction[0].last_scored_week})
            </h2>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[760px] text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-800 text-[11px] uppercase text-slate-400">
                    <th className="py-2 pr-3 font-medium">Team</th>
                    <th className="px-2 py-2 text-right font-medium">Pass Yds</th>
                    <th className="px-2 py-2 text-right font-medium">Rush Yds</th>
                    <th className="px-2 py-2 text-right font-medium">Rec Yds</th>
                    <th className="px-2 py-2 text-right font-medium text-white">Total Yds</th>
                    <th className="px-2 py-2 text-right font-medium">Pass TDs</th>
                    <th className="px-2 py-2 text-right font-medium">Rush TDs</th>
                    <th className="px-2 py-2 text-right font-medium">Rec TDs</th>
                    <th className="px-2 py-2 text-right font-medium text-white">Total TDs</th>
                    <th className="pl-2 py-2 text-right font-medium">TDs vs Exp</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60 font-mono">
                  {enriched.map((r) => (
                    <tr
                      key={r.roster_id}
                      onClick={() => r.owner && onSelectTeam(r.owner)}
                      className="cursor-pointer transition hover:bg-slate-800/40"
                    >
                      <td className="py-2.5 pr-3 font-sans">
                        <div className="font-medium text-white">{r.team_name}</div>
                        {r.owner ? (
                          <div className="text-[11px] text-slate-400">@{r.owner}</div>
                        ) : null}
                      </td>
                      <td className="px-2 py-2.5 text-right text-slate-300">
                        {formatValue(r.pass_yards)}
                      </td>
                      <td className="px-2 py-2.5 text-right text-slate-300">
                        {formatValue(r.rush_yards)}
                      </td>
                      <td className="px-2 py-2.5 text-right text-slate-300">
                        {formatValue(r.rec_yards)}
                      </td>
                      <td className="px-2 py-2.5 text-right font-semibold text-white">
                        {formatValue(r.total_yards)}
                      </td>
                      <td className="px-2 py-2.5 text-right text-slate-300">
                        {formatDecimal(r.pass_tds, 0)}
                      </td>
                      <td className="px-2 py-2.5 text-right text-slate-300">
                        {formatDecimal(r.rush_tds, 0)}
                      </td>
                      <td className="px-2 py-2.5 text-right text-slate-300">
                        {formatDecimal(r.rec_tds, 0)}
                      </td>
                      <td className="px-2 py-2.5 text-right font-semibold text-white">
                        {formatDecimal(r.total_tds, 0)}
                      </td>
                      <td
                        className={`pl-2 py-2.5 text-right font-semibold ${deltaColorClass(
                          r.tdDiff
                        )}`}
                      >
                        {r.tdDiff !== null
                          ? `${r.tdDiff >= 0 ? '+' : ''}${r.tdDiff.toFixed(1)}`
                          : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </>
      ) : null}
    </div>
  );
}
