'use client';

import { useCallback, useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  LabelList,
  Legend,
  Pie,
  PieChart,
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
import { SortHeader, useTableSort } from './SortableTable';
import {
  computeLinearRegression,
  computeScaledPieRadius,
  summarizePositionGroupProduction,
} from '@/lib/analytics';
import { POSITION_COLORS } from '@/lib/colors';
import { deltaColorClass, formatDecimal, formatDelta, formatValue } from '@/lib/format';
import type {
  SleeperPlayerProductionRow,
  SleeperProductionRow,
  TeamPositionProductionSummary,
} from '@/lib/types';

interface ProductionTabProps {
  sleeperProduction: SleeperProductionRow[];
  sleeperPlayerProduction: SleeperPlayerProductionRow[];
  colorMap: Record<string, string>;
  onSelectTeam: (owner: string) => void;
}

type OverviewViz = 'pies' | 'bars';
type PieSliceMode = 'position' | 'player';
type PosChartMode = 'points' | 'share';
type PlayerVizMode = 'pie' | 'bar';
type PlayerChartMode = 'starter' | 'stacked';

// Distinct shades per position so individual players in a pie chart remain visually grouped by position
const POSITION_SHADES: Record<string, string[]> = {
  QB: ['#fb7185', '#f43f5e', '#fda4af', '#e11d48', '#fecdd3'],
  RB: ['#34d399', '#10b981', '#6ee7b7', '#059669', '#a7f3d0'],
  WR: ['#38bdf8', '#0ea5e9', '#7dd3fc', '#0284c7', '#bae6fd'],
  TE: ['#fbbf24', '#f59e0b', '#fcd34d', '#d97706', '#fde68a'],
};

interface PieSliceDatum {
  name: string;
  value: number;
  pct: number;
  position: string;
  fill: string;
  starts?: number;
  ppg?: number;
  bestWeek?: number;
  benchPts?: number;
}

const MAX_MINI_PIE_RADIUS = 62;

export function ProductionTab({
  sleeperProduction,
  sleeperPlayerProduction,
  colorMap,
  onSelectTeam,
}: ProductionTabProps) {
  const [overviewViz, setOverviewViz] = useState<OverviewViz>('pies');
  const [miniPieMode, setMiniPieMode] = useState<PieSliceMode>('position');
  const [posChartMode, setPosChartMode] = useState<PosChartMode>('points');

  const { teams: posTeams, leagueAvg } = useMemo(
    () => summarizePositionGroupProduction(sleeperPlayerProduction),
    [sleeperPlayerProduction]
  );

  const [selectedOwner, setSelectedOwner] = useState<string>(
    () => posTeams[0]?.owner ?? 'ALL'
  );
  const [posFilter, setPosFilter] = useState<string>('ALL');
  const [playerVizMode, setPlayerVizMode] = useState<PlayerVizMode>('pie');
  const [playerChartMode, setPlayerChartMode] = useState<PlayerChartMode>('starter');

  // Ensure selectedOwner stays valid when switching seasons
  const activeOwner = useMemo(() => {
    if (selectedOwner === 'ALL') return 'ALL';
    if (posTeams.some((t) => t.owner === selectedOwner)) return selectedOwner;
    return posTeams[0]?.owner ?? 'ALL';
  }, [selectedOwner, posTeams]);

  const maxTeamTotal = useMemo(
    () => (posTeams.length > 0 ? Math.max(...posTeams.map((t) => t.total)) : 1),
    [posTeams]
  );

  const teamTotalByOwner = useMemo(() => {
    const map = new Map<string, number>();
    for (const t of posTeams) map.set(t.owner, t.total);
    return map;
  }, [posTeams]);

  // Build per-team player slices for the scaled mini-pies (Top 7 starters + Other)
  const playerSlicesByOwner = useMemo(() => {
    const grouped = new Map<string, SleeperPlayerProductionRow[]>();
    for (const row of sleeperPlayerProduction) {
      if (Number(row.starter_points || 0) <= 0) continue;
      const key = row.owner || row.team_name;
      const list = grouped.get(key) ?? [];
      list.push(row);
      grouped.set(key, list);
    }

    const result = new Map<string, PieSliceDatum[]>();
    for (const [owner, rows] of grouped.entries()) {
      const sorted = [...rows].sort(
        (a, b) => Number(b.starter_points) - Number(a.starter_points)
      );
      const teamTotal = teamTotalByOwner.get(owner) || 1;
      const posIndex: Record<string, number> = {};
      const top: PieSliceDatum[] = sorted.slice(0, 7).map((r) => {
        const idx = posIndex[r.position] ?? 0;
        posIndex[r.position] = idx + 1;
        const shades = POSITION_SHADES[r.position];
        const fill = shades ? shades[idx % shades.length] : '#94a3b8';
        const val = Number(Number(r.starter_points).toFixed(1));
        return {
          name: r.player_name,
          value: val,
          pct: Number(((val / teamTotal) * 100).toFixed(1)),
          position: r.position,
          fill,
          starts: Number(r.starts),
          ppg: Number(r.starts) > 0 ? val / Number(r.starts) : 0,
        };
      });
      const restVal = Number(
        sorted
          .slice(7)
          .reduce((s, r) => s + Number(r.starter_points || 0), 0)
          .toFixed(1)
      );
      if (restVal > 0) {
        top.push({
          name: `Other (${sorted.length - 7} players)`,
          value: restVal,
          pct: Number(((restVal / teamTotal) * 100).toFixed(1)),
          position: 'OTHER',
          fill: '#475569',
        });
      }
      result.set(owner, top);
    }
    return result;
  }, [sleeperPlayerProduction, teamTotalByOwner]);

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

  // 2. Player-Level Contributions (filtered)
  const filteredPlayers = useMemo(() => {
    return sleeperPlayerProduction
      .filter((r) => {
        if (activeOwner !== 'ALL' && r.owner !== activeOwner) return false;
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
            activeOwner === 'ALL' ? `${r.player_name} (${ownerKey})` : r.player_name,
        };
      })
      .sort((a, b) =>
        playerChartMode === 'stacked'
          ? b.total_roster_points - a.total_roster_points
          : b.starter_points - a.starter_points
      );
  }, [sleeperPlayerProduction, activeOwner, posFilter, playerChartMode, teamTotalByOwner]);

  const topPlayerChartData = useMemo(() => filteredPlayers.slice(0, 16), [filteredPlayers]);

  // Spotlight Donut/Pie slices for Section 2 (top 12 players + Other, colored by position shade)
  const spotlightPieData = useMemo(() => {
    const starterRows = filteredPlayers.filter((r) => r.starter_points > 0);
    const totalPts = starterRows.reduce((s, r) => s + r.starter_points, 0);
    if (totalPts <= 0) return { slices: [] as PieSliceDatum[], totalPts: 0 };

    const posIndex: Record<string, number> = {};
    const topN = activeOwner === 'ALL' ? 14 : 12;
    const slices: PieSliceDatum[] = starterRows.slice(0, topN).map((r) => {
      const idx = posIndex[r.position] ?? 0;
      posIndex[r.position] = idx + 1;
      const shades = POSITION_SHADES[r.position];
      const fill = shades ? shades[idx % shades.length] : '#94a3b8';
      return {
        name: activeOwner === 'ALL' ? `${r.player_name} (${r.owner})` : r.player_name,
        value: Number(r.starter_points.toFixed(1)),
        pct: Number(((r.starter_points / totalPts) * 100).toFixed(1)),
        position: r.position,
        fill,
        starts: r.starts,
        ppg: r.ppg,
        bestWeek: r.max_week_points,
        benchPts: r.bench_points,
      };
    });

    const restVal = Number(
      starterRows
        .slice(topN)
        .reduce((s, r) => s + r.starter_points, 0)
        .toFixed(1)
    );
    if (restVal > 0) {
      slices.push({
        name: `Other (${starterRows.length - topN} players)`,
        value: restVal,
        pct: Number(((restVal / totalPts) * 100).toFixed(1)),
        position: 'OTHER',
        fill: '#475569',
      });
    }

    return { slices, totalPts: Number(totalPts.toFixed(1)) };
  }, [filteredPlayers, activeOwner]);

  const selectedTeamPosSummary = useMemo(
    () => (activeOwner !== 'ALL' ? posTeams.find((t) => t.owner === activeOwner) ?? null : null),
    [posTeams, activeOwner]
  );

  // Table sort hooks for all 3 tables in ProductionTab
  type PosTableSortKey = 'owner' | 'QB' | 'RB' | 'WR' | 'TE' | 'total';
  const getPosTableVal = useCallback(
    (t: TeamPositionProductionSummary, key: PosTableSortKey) => t[key],
    []
  );
  const {
    sortedRows: sortedPosTeams,
    sortKey: posTableSortKey,
    sortDir: posTableSortDir,
    toggleSort: togglePosTableSort,
  } = useTableSort<TeamPositionProductionSummary, PosTableSortKey>(
    posTeams,
    'total',
    'desc',
    getPosTableVal,
    ['owner']
  );

  type PlayerTableRow = (typeof filteredPlayers)[number];
  type PlayerTableSortKey =
    | 'player_name'
    | 'owner'
    | 'starts'
    | 'starter_points'
    | 'ppg'
    | 'sharePct'
    | 'max_week_points'
    | 'bench_points';
  const getPlayerTableVal = useCallback(
    (r: PlayerTableRow, key: PlayerTableSortKey) => r[key],
    []
  );
  const {
    sortedRows: sortedPlayerTableRows,
    sortKey: playerTableSortKey,
    sortDir: playerTableSortDir,
    toggleSort: togglePlayerTableSort,
  } = useTableSort<PlayerTableRow, PlayerTableSortKey>(
    filteredPlayers,
    'starter_points',
    'desc',
    getPlayerTableVal,
    ['player_name', 'owner']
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
      <div className="rounded-2xl border border-amber-500/20 bg-[#0c2017]/85 p-10 text-center text-sm text-[#9ab5a7]">
        No regular-season Sleeper starter production data available for this season yet.
      </div>
    );
  }

  const season = sleeperPlayerProduction[0]?.season ?? sleeperProduction[0]?.season;
  const lastWeek =
    sleeperPlayerProduction[0]?.last_scored_week ?? sleeperProduction[0]?.last_scored_week;

  return (
    <div className="space-y-6">
      {/* SECTION 1: Scaled Pie Charts (or Stacked Bars) Across All 12 Teams */}
      {posTeams.length > 0 ? (
        <section className="rounded-2xl border border-amber-500/20 bg-[#0c2017]/85 p-5 shadow-xl">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div>
              <h2 className="font-serif text-lg font-semibold text-[#fbf5e8]">
                Season Scoring Pies — Scaled by Total Points ({season}, Wks 1–{lastWeek})
              </h2>
              <p className="text-xs text-[#9ab5a7]">
                Each pie&apos;s area is proportional to total season starter points (dashed ring =
                #1 scorer: {posTeams[0].owner} at {posTeams[0].total.toFixed(1)} pts) · Click any
                team to inspect their detailed player pie below
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 text-xs">
              {overviewViz === 'pies' ? (
                <div className="inline-flex rounded-lg border border-emerald-900/80 bg-[#07150f] p-0.5">
                  <button
                    type="button"
                    onClick={() => setMiniPieMode('position')}
                    className={`rounded-md px-2.5 py-1 font-medium transition ${
                      miniPieMode === 'position'
                        ? 'bg-amber-500/20 text-amber-200'
                        : 'text-[#9ab5a7] hover:text-[#f0e8da]'
                    }`}
                  >
                    By Position
                  </button>
                  <button
                    type="button"
                    onClick={() => setMiniPieMode('player')}
                    className={`rounded-md px-2.5 py-1 font-medium transition ${
                      miniPieMode === 'player'
                        ? 'bg-amber-500/20 text-amber-200'
                        : 'text-[#9ab5a7] hover:text-[#f0e8da]'
                    }`}
                  >
                    By Player
                  </button>
                </div>
              ) : (
                <div className="inline-flex rounded-lg border border-emerald-900/80 bg-[#07150f] p-0.5">
                  <button
                    type="button"
                    onClick={() => setPosChartMode('points')}
                    className={`rounded-md px-2.5 py-1 font-medium transition ${
                      posChartMode === 'points'
                        ? 'bg-amber-500/20 text-amber-200'
                        : 'text-[#9ab5a7] hover:text-[#f0e8da]'
                    }`}
                  >
                    Total Pts
                  </button>
                  <button
                    type="button"
                    onClick={() => setPosChartMode('share')}
                    className={`rounded-md px-2.5 py-1 font-medium transition ${
                      posChartMode === 'share'
                        ? 'bg-amber-500/20 text-amber-200'
                        : 'text-[#9ab5a7] hover:text-[#f0e8da]'
                    }`}
                  >
                    % Share
                  </button>
                </div>
              )}

              <div className="inline-flex rounded-lg border border-emerald-900/80 bg-[#07150f] p-0.5">
                <button
                  type="button"
                  onClick={() => setOverviewViz('pies')}
                  className={`rounded-md px-2.5 py-1 font-medium transition ${
                    overviewViz === 'pies'
                      ? 'bg-[#173829] text-[#fbf5e8]'
                      : 'text-[#9ab5a7] hover:text-[#f0e8da]'
                  }`}
                >
                  Scaled Pies
                </button>
                <button
                  type="button"
                  onClick={() => setOverviewViz('bars')}
                  className={`rounded-md px-2.5 py-1 font-medium transition ${
                    overviewViz === 'bars'
                      ? 'bg-[#173829] text-[#fbf5e8]'
                      : 'text-[#9ab5a7] hover:text-[#f0e8da]'
                  }`}
                >
                  Stacked Bars
                </button>
              </div>
            </div>
          </div>

          {/* Position Color Legend */}
          <div className="mt-3 flex flex-wrap items-center gap-4 text-xs text-[#d8d0c0]">
            {(['QB', 'RB', 'WR', 'TE'] as const).map((pos) => (
              <span key={pos} className="inline-flex items-center gap-1.5">
                <span
                  className="h-2.5 w-2.5 rounded-sm"
                  style={{ backgroundColor: POSITION_COLORS[pos] }}
                />
                <span>
                  {pos}{' '}
                  <span className="font-mono text-[11px] text-[#739282]">
                    (avg {leagueAvg[pos]})
                  </span>
                </span>
              </span>
            ))}
            {overviewViz === 'pies' ? (
              <span className="inline-flex items-center gap-1.5 text-[#9ab5a7]">
                <span className="h-3 w-3 rounded-full border border-dashed border-slate-500" />
                <span>#1 Scorer Scale ({posTeams[0].total.toFixed(0)} pts)</span>
              </span>
            ) : null}
          </div>

          {overviewViz === 'pies' ? (
            <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {posTeams.map((team, rankIdx) => {
                const outerRadius = computeScaledPieRadius(
                  team.total,
                  maxTeamTotal,
                  MAX_MINI_PIE_RADIUS,
                  28
                );
                const innerRadius = Math.round(outerRadius * 0.42);
                const isSelected = activeOwner === team.owner;

                const slices: PieSliceDatum[] =
                  miniPieMode === 'position'
                    ? [
                        {
                          name: 'QB',
                          value: team.QB,
                          pct: team.qbPct,
                          position: 'QB',
                          fill: POSITION_COLORS.QB,
                        },
                        {
                          name: 'RB',
                          value: team.RB,
                          pct: team.rbPct,
                          position: 'RB',
                          fill: POSITION_COLORS.RB,
                        },
                        {
                          name: 'WR',
                          value: team.WR,
                          pct: team.wrPct,
                          position: 'WR',
                          fill: POSITION_COLORS.WR,
                        },
                        {
                          name: 'TE',
                          value: team.TE,
                          pct: team.tePct,
                          position: 'TE',
                          fill: POSITION_COLORS.TE,
                        },
                      ].filter((s) => s.value > 0)
                    : playerSlicesByOwner.get(team.owner) ?? [];

                const pctOfLeader = Math.round((team.total / maxTeamTotal) * 100);

                return (
                  <div
                    key={team.roster_id}
                    onClick={() => setSelectedOwner(team.owner)}
                    className={`cursor-pointer rounded-xl border p-3.5 transition ${
                      isSelected
                        ? 'border-amber-400/70 bg-amber-950/25 shadow-lg shadow-black/40'
                        : 'border-emerald-900/70 bg-[#081711]/75 hover:border-amber-500/30'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="font-mono text-[10px] text-[#739282]">
                            #{rankIdx + 1}
                          </span>
                          <span className="truncate text-sm font-semibold text-[#fbf5e8]">
                            {team.owner}
                          </span>
                        </div>
                        <div className="truncate text-[11px] text-[#9ab5a7]">
                          {team.team_name}
                        </div>
                      </div>
                      <div className="shrink-0 text-right font-mono">
                        <div className="text-xs font-bold text-[#fbf5e8]">
                          {team.total.toFixed(1)}
                        </div>
                        <div className="text-[10px] text-[#9ab5a7]">{pctOfLeader}% of #1</div>
                      </div>
                    </div>

                    {/* Area-Scaled Pie inside a fixed-size reference ring */}
                    <div className="relative mx-auto mt-2 h-[146px] w-[146px]">
                      {/* Dashed reference ring matching #1 scoring team's outer radius */}
                      <div
                        className="pointer-events-none absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full border border-dashed border-amber-500/30"
                        style={{
                          width: MAX_MINI_PIE_RADIUS * 2,
                          height: MAX_MINI_PIE_RADIUS * 2,
                        }}
                      />
                      <ResponsiveContainer width="100%" height="100%">
                        <PieChart>
                          <Pie
                            data={slices}
                            dataKey="value"
                            nameKey="name"
                            cx="50%"
                            cy="50%"
                            innerRadius={innerRadius}
                            outerRadius={outerRadius}
                            paddingAngle={1.5}
                            stroke="#07140f"
                            strokeWidth={1.2}
                            isAnimationActive={false}
                          >
                            {slices.map((s, idx) => (
                              <Cell key={`${team.owner}-${s.name}-${idx}`} fill={s.fill} />
                            ))}
                          </Pie>
                          <Tooltip
                            content={({ active, payload }) => {
                              if (!active || !payload || payload.length === 0) return null;
                              const s = payload[0].payload as PieSliceDatum;
                              return (
                                <div className="z-50 rounded-lg border border-amber-500/40 bg-[#07150f]/95 px-2.5 py-2 text-[11px] shadow-2xl">
                                  <div className="font-semibold text-[#fbf5e8]">{s.name}</div>
                                  <div className="mt-0.5 font-mono text-[#d8d0c0]">
                                    {s.value.toFixed(1)} pts ({s.pct.toFixed(1)}%)
                                  </div>
                                  {s.starts ? (
                                    <div className="font-mono text-[10px] text-[#9ab5a7]">
                                      {s.starts} starts · {(s.ppg ?? 0).toFixed(1)} PPG
                                    </div>
                                  ) : null}
                                </div>
                              );
                            }}
                          />
                        </PieChart>
                      </ResponsiveContainer>
                    </div>

                    {/* Compact bottom position summary */}
                    <div className="mt-1 grid grid-cols-4 gap-1 border-t border-emerald-900/60 pt-2 text-center font-mono text-[10px]">
                      <div>
                        <div className="text-rose-300">QB</div>
                        <div className="text-[#d8d0c0]">{team.qbPct.toFixed(0)}%</div>
                      </div>
                      <div>
                        <div className="text-emerald-300">RB</div>
                        <div className="text-[#d8d0c0]">{team.rbPct.toFixed(0)}%</div>
                      </div>
                      <div>
                        <div className="text-sky-300">WR</div>
                        <div className="text-[#d8d0c0]">{team.wrPct.toFixed(0)}%</div>
                      </div>
                      <div>
                        <div className="text-amber-300">TE</div>
                        <div className="text-[#d8d0c0]">{team.tePct.toFixed(0)}%</div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="mt-4 grid gap-6 xl:grid-cols-2">
              <div className="h-[380px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={posBarData}
                    layout="vertical"
                    margin={{ top: 4, right: 16, left: 16, bottom: 4 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#1a392b" horizontal={false} />
                    <XAxis
                      type="number"
                      domain={posChartMode === 'share' ? [0, 100] : ['auto', 'auto']}
                      stroke="#5e8270"
                      tick={{ fill: '#9ab5a7', fontSize: 11 }}
                      tickFormatter={(v: number) =>
                        posChartMode === 'share' ? `${v.toFixed(0)}%` : formatValue(v)
                      }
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

              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-emerald-900/70 text-[11px] uppercase text-[#9ab5a7]">
                      <th className="py-2 pr-2 font-medium">
                        <SortHeader
                          label="Owner"
                          columnKey="owner"
                          activeKey={posTableSortKey}
                          direction={posTableSortDir}
                          onSort={togglePosTableSort}
                          align="left"
                        />
                      </th>
                      <th className="px-2 py-2 font-medium text-rose-300">
                        <SortHeader
                          label="QB"
                          columnKey="QB"
                          activeKey={posTableSortKey}
                          direction={posTableSortDir}
                          onSort={togglePosTableSort}
                        />
                      </th>
                      <th className="px-2 py-2 font-medium text-emerald-300">
                        <SortHeader
                          label="RB"
                          columnKey="RB"
                          activeKey={posTableSortKey}
                          direction={posTableSortDir}
                          onSort={togglePosTableSort}
                        />
                      </th>
                      <th className="px-2 py-2 font-medium text-sky-300">
                        <SortHeader
                          label="WR"
                          columnKey="WR"
                          activeKey={posTableSortKey}
                          direction={posTableSortDir}
                          onSort={togglePosTableSort}
                        />
                      </th>
                      <th className="px-2 py-2 font-medium text-amber-300">
                        <SortHeader
                          label="TE"
                          columnKey="TE"
                          activeKey={posTableSortKey}
                          direction={posTableSortDir}
                          onSort={togglePosTableSort}
                        />
                      </th>
                      <th className="pl-2 py-2 font-medium text-[#fbf5e8]">
                        <SortHeader
                          label="Total"
                          columnKey="total"
                          activeKey={posTableSortKey}
                          direction={posTableSortDir}
                          onSort={togglePosTableSort}
                        />
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-emerald-900/55 font-mono">
                    {sortedPosTeams.map((t) => {
                      const isSelected = activeOwner === t.owner;
                      return (
                        <tr
                          key={t.roster_id}
                          onClick={() => setSelectedOwner(t.owner)}
                          className={`cursor-pointer transition ${
                            isSelected ? 'bg-amber-500/15' : 'hover:bg-emerald-900/35'
                          }`}
                        >
                          <td className="py-2 pr-2 font-sans font-medium text-[#fbf5e8]">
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
                              <div className="text-[#f0e8da]">{pts.toFixed(0)}</div>
                              <div className={`text-[10px] ${deltaColorClass(diff)}`}>
                                {formatDelta(diff)}
                              </div>
                            </td>
                          ))}
                          <td className="pl-2 py-2 text-right">
                            <div className="font-semibold text-[#fbf5e8]">{t.total.toFixed(1)}</div>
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
            </div>
          )}
        </section>
      ) : null}

      {/* SECTION 2: Detailed Player Point Contributions (Pie or Bar + Table) */}
      {sleeperPlayerProduction.length > 0 ? (
        <section className="rounded-2xl border border-amber-500/20 bg-[#0c2017]/85 p-5 shadow-xl">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div>
              <h2 className="font-serif text-lg font-semibold text-[#fbf5e8]">
                Player Point Contributions —{' '}
                {activeOwner === 'ALL'
                  ? `League Top Scorers (${season})`
                  : `${activeOwner} (${selectedTeamPosSummary?.team_name ?? activeOwner})`}
              </h2>
              <p className="text-xs text-[#9ab5a7]">
                Breakdown of every player&apos;s share of season starter points
                {playerVizMode === 'bar' && playerChartMode === 'stacked'
                  ? ' vs. points scored on the bench'
                  : ''}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 text-xs">
              <select
                aria-label="Filter player production by team"
                value={activeOwner}
                onChange={(e) => setSelectedOwner(e.target.value)}
                className="rounded-lg border border-amber-500/30 bg-[#07150f] px-2.5 py-1.5 font-medium text-[#fbf5e8] focus:border-amber-400 focus:outline-none"
              >
                <option value="ALL">All League (Top Scorers)</option>
                {posTeams.map((t) => (
                  <option key={t.owner} value={t.owner}>
                    {t.owner} ({t.total.toFixed(0)} pts)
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

              <div className="inline-flex rounded-lg border border-emerald-900/80 bg-[#07150f] p-0.5">
                <button
                  type="button"
                  onClick={() => setPlayerVizMode('pie')}
                  className={`rounded-md px-2.5 py-1 font-medium transition ${
                    playerVizMode === 'pie'
                      ? 'bg-amber-500/20 text-amber-200'
                      : 'text-[#9ab5a7] hover:text-[#f0e8da]'
                  }`}
                >
                  Pie Chart
                </button>
                <button
                  type="button"
                  onClick={() => setPlayerVizMode('bar')}
                  className={`rounded-md px-2.5 py-1 font-medium transition ${
                    playerVizMode === 'bar'
                      ? 'bg-amber-500/20 text-amber-200'
                      : 'text-[#9ab5a7] hover:text-[#f0e8da]'
                  }`}
                >
                  Bar Chart
                </button>
              </div>

              {playerVizMode === 'bar' ? (
                <div className="inline-flex rounded-lg border border-emerald-900/80 bg-[#07150f] p-0.5">
                  <button
                    type="button"
                    onClick={() => setPlayerChartMode('starter')}
                    className={`rounded-md px-2.5 py-1 font-medium transition ${
                      playerChartMode === 'starter'
                        ? 'bg-[#173829] text-[#fbf5e8]'
                        : 'text-[#9ab5a7] hover:text-[#f0e8da]'
                    }`}
                  >
                    Starters
                  </button>
                  <button
                    type="button"
                    onClick={() => setPlayerChartMode('stacked')}
                    className={`rounded-md px-2.5 py-1 font-medium transition ${
                      playerChartMode === 'stacked'
                        ? 'bg-[#173829] text-[#fbf5e8]'
                        : 'text-[#9ab5a7] hover:text-[#f0e8da]'
                    }`}
                  >
                    + Bench
                  </button>
                </div>
              ) : null}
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
                      ? 'border-amber-400/60 bg-amber-500/15'
                      : 'border-emerald-900/70 bg-[#081711]/75 hover:border-amber-500/30'
                  }`}
                >
                  <PositionBadge position={pos} />
                  <div className="text-right font-mono">
                    <div className="font-semibold text-[#fbf5e8]">{pts.toFixed(1)}</div>
                    <div className="text-[10px] text-[#9ab5a7]">{pct.toFixed(1)}%</div>
                  </div>
                </button>
              ))}
              <div className="flex items-center justify-between rounded-xl border border-amber-500/30 bg-[#07150f]/85 px-3 py-2 text-xs">
                <span className="font-semibold text-[#d8d0c0]">TOTAL</span>
                <div className="text-right font-mono">
                  <div className="font-bold text-[#fbf5e8]">
                    {selectedTeamPosSummary.total.toFixed(1)}
                  </div>
                  <div className="text-[10px] text-[#9ab5a7]">Starter pts</div>
                </div>
              </div>
            </div>
          ) : null}

          {/* Pie Chart OR Bar Chart */}
          {playerVizMode === 'pie' ? (
            <div className="mt-5 grid items-center gap-6 lg:grid-cols-5">
              <div className="relative h-[360px] w-full lg:col-span-3">
                {spotlightPieData.slices.length === 0 ? (
                  <div className="flex h-full items-center justify-center text-sm text-[#739282]">
                    No matching player scoring data for this filter.
                  </div>
                ) : (
                  <>
                    <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
                      <div className="font-mono text-2xl font-bold text-[#fbf5e8]">
                        {spotlightPieData.totalPts.toFixed(0)}
                      </div>
                      <div className="text-[11px] text-[#9ab5a7]">
                        {posFilter === 'ALL' ? 'Starter Pts' : `${posFilter} Starter Pts`}
                      </div>
                    </div>
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie
                          data={spotlightPieData.slices}
                          dataKey="value"
                          nameKey="name"
                          cx="50%"
                          cy="50%"
                          innerRadius={82}
                          outerRadius={148}
                          paddingAngle={1.5}
                          stroke="#07140f"
                          strokeWidth={1.5}
                          isAnimationActive={false}
                        >
                          {spotlightPieData.slices.map((s, idx) => (
                            <Cell key={`spot-${s.name}-${idx}`} fill={s.fill} />
                          ))}
                        </Pie>
                        <Tooltip
                          content={({ active, payload }) => {
                            if (!active || !payload || payload.length === 0) return null;
                            const s = payload[0].payload as PieSliceDatum;
                            return (
                              <div className="rounded-xl border border-amber-500/40 bg-[#07150f]/95 p-3 text-xs shadow-2xl">
                                <div className="flex items-center gap-2">
                                  {s.position !== 'OTHER' ? (
                                    <PositionBadge position={s.position} />
                                  ) : null}
                                  <span className="font-semibold text-[#fbf5e8]">{s.name}</span>
                                </div>
                                <div className="mt-1.5 space-y-0.5 font-mono">
                                  <div className="text-[#fbf5e8]">
                                    <strong>{s.value.toFixed(1)} pts</strong> ({s.pct.toFixed(1)}%
                                    of slice total)
                                  </div>
                                  {s.starts ? (
                                    <div className="text-[#d8d0c0]">
                                      {s.starts} starts · {(s.ppg ?? 0).toFixed(1)} PPG · Best:{' '}
                                      {(s.bestWeek ?? 0).toFixed(1)}
                                    </div>
                                  ) : null}
                                  {s.benchPts !== undefined ? (
                                    <div className="text-[#9ab5a7]">
                                      Bench Pts: {s.benchPts.toFixed(1)}
                                    </div>
                                  ) : null}
                                </div>
                              </div>
                            );
                          }}
                        />
                      </PieChart>
                    </ResponsiveContainer>
                  </>
                )}
              </div>

              {/* Clean Legend List beside the Pie */}
              <div className="space-y-1.5 lg:col-span-2">
                {spotlightPieData.slices.map((s, idx) => (
                  <div
                    key={`leg-${s.name}-${idx}`}
                    className="flex items-center justify-between gap-2 rounded-lg border border-emerald-900/60 bg-[#081711]/75 px-3 py-1.5 text-xs"
                  >
                    <div className="flex min-w-0 items-center gap-2">
                      <span
                        className="h-2.5 w-2.5 shrink-0 rounded-sm"
                        style={{ backgroundColor: s.fill }}
                      />
                      <span className="truncate font-medium text-[#f0e8da]">{s.name}</span>
                    </div>
                    <div className="shrink-0 font-mono">
                      <span className="font-semibold text-[#fbf5e8]">{s.value.toFixed(1)}</span>
                      <span className="ml-1.5 text-[11px] text-[#9ab5a7]">
                        ({s.pct.toFixed(1)}%)
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <div className="mt-5 h-[420px] w-full">
              {topPlayerChartData.length === 0 ? (
                <div className="flex h-full items-center justify-center text-sm text-[#739282]">
                  No matching player scoring data for this filter.
                </div>
              ) : (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={topPlayerChartData}
                    layout="vertical"
                    margin={{ top: 4, right: 24, left: 12, bottom: 4 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#1a392b" horizontal={false} />
                    <XAxis
                      type="number"
                      stroke="#5e8270"
                      tick={{ fill: '#9ab5a7', fontSize: 11 }}
                    />
                    <YAxis
                      type="category"
                      dataKey="chartLabel"
                      width={activeOwner === 'ALL' ? 185 : 145}
                      stroke="#5e8270"
                      tick={{ fill: '#e8decb', fontSize: 11 }}
                    />
                    <Tooltip
                      content={({ active, payload }) => {
                        if (!active || !payload || payload.length === 0) return null;
                        const row = payload[0].payload as (typeof topPlayerChartData)[number];
                        return (
                          <div className="rounded-xl border border-amber-500/40 bg-[#07150f]/95 p-3 text-xs shadow-2xl">
                            <div className="flex items-center gap-2">
                              <PositionBadge position={row.position} />
                              <span className="font-semibold text-[#fbf5e8]">{row.player_name}</span>
                              {row.nfl_team ? (
                                <span className="text-[#9ab5a7]">{row.nfl_team}</span>
                              ) : null}
                            </div>
                            <div className="mt-1 text-[11px] text-[#9ab5a7]">
                              {row.team_name} (@{row.owner})
                            </div>
                            <div className="mt-2 space-y-0.5 font-mono">
                              <div className="text-[#fbf5e8]">
                                Starter Pts: <strong>{row.starter_points.toFixed(1)}</strong> (
                                {row.sharePct.toFixed(1)}% of team)
                              </div>
                              <div className="text-[#d8d0c0]">
                                Starts: {row.starts} · PPG: {row.ppg.toFixed(1)} · Best:{' '}
                                {row.max_week_points.toFixed(1)}
                              </div>
                              <div className="text-[#9ab5a7]">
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
                        fill="#244234"
                        radius={[0, 4, 4, 0]}
                        isAnimationActive={false}
                      />
                    ) : null}
                  </BarChart>
                </ResponsiveContainer>
              )}
            </div>
          )}

          {/* Detailed Player Scoring Table */}
          <div className="mt-5 overflow-x-auto rounded-xl border border-emerald-900/70 bg-[#081711]/70">
            <table className="w-full min-w-[700px] text-left text-xs">
              <thead>
                <tr className="border-b border-emerald-900/70 text-[11px] uppercase text-[#9ab5a7]">
                  <th className="px-3 py-2 font-medium">
                    <SortHeader
                      label="Player"
                      columnKey="player_name"
                      activeKey={playerTableSortKey}
                      direction={playerTableSortDir}
                      onSort={togglePlayerTableSort}
                      align="left"
                    />
                  </th>
                  {activeOwner === 'ALL' ? (
                    <th className="px-2 py-2 font-medium">
                      <SortHeader
                        label="Owner"
                        columnKey="owner"
                        activeKey={playerTableSortKey}
                        direction={playerTableSortDir}
                        onSort={togglePlayerTableSort}
                        align="left"
                      />
                    </th>
                  ) : null}
                  <th className="px-2 py-2 font-medium">
                    <SortHeader
                      label="Starts"
                      columnKey="starts"
                      activeKey={playerTableSortKey}
                      direction={playerTableSortDir}
                      onSort={togglePlayerTableSort}
                    />
                  </th>
                  <th className="px-2 py-2 font-medium text-[#fbf5e8]">
                    <SortHeader
                      label="Starter Pts"
                      columnKey="starter_points"
                      activeKey={playerTableSortKey}
                      direction={playerTableSortDir}
                      onSort={togglePlayerTableSort}
                    />
                  </th>
                  <th className="px-2 py-2 font-medium">
                    <SortHeader
                      label="PPG"
                      columnKey="ppg"
                      activeKey={playerTableSortKey}
                      direction={playerTableSortDir}
                      onSort={togglePlayerTableSort}
                    />
                  </th>
                  <th className="px-2 py-2 font-medium">
                    <SortHeader
                      label="% of Team"
                      columnKey="sharePct"
                      activeKey={playerTableSortKey}
                      direction={playerTableSortDir}
                      onSort={togglePlayerTableSort}
                    />
                  </th>
                  <th className="px-2 py-2 font-medium">
                    <SortHeader
                      label="Best Wk"
                      columnKey="max_week_points"
                      activeKey={playerTableSortKey}
                      direction={playerTableSortDir}
                      onSort={togglePlayerTableSort}
                    />
                  </th>
                  <th className="px-3 py-2 font-medium text-[#9ab5a7]">
                    <SortHeader
                      label="Bench Pts"
                      columnKey="bench_points"
                      activeKey={playerTableSortKey}
                      direction={playerTableSortDir}
                      onSort={togglePlayerTableSort}
                    />
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-emerald-900/55">
                {sortedPlayerTableRows.slice(0, 30).map((r) => (
                  <tr
                    key={`${r.roster_id}-${r.sleeper_player_id}`}
                    className="hover:bg-emerald-900/30"
                  >
                    <td className="px-3 py-2">
                      <div className="flex items-center gap-2">
                        <PositionBadge position={r.position} />
                        <span className="font-medium text-[#fbf5e8]">{r.player_name}</span>
                        {r.nfl_team ? (
                          <span className="text-[11px] text-[#739282]">{r.nfl_team}</span>
                        ) : null}
                      </div>
                    </td>
                    {activeOwner === 'ALL' ? (
                      <td className="px-2 py-2 text-[#d8d0c0]">{r.owner}</td>
                    ) : null}
                    <td className="px-2 py-2 text-right font-mono text-[#d8d0c0]">{r.starts}</td>
                    <td className="px-2 py-2 text-right font-mono font-semibold text-[#fbf5e8]">
                      {r.starter_points.toFixed(1)}
                    </td>
                    <td className="px-2 py-2 text-right font-mono text-[#d8d0c0]">
                      {r.starts > 0 ? r.ppg.toFixed(1) : '—'}
                    </td>
                    <td className="px-2 py-2 text-right font-mono text-sky-300">
                      {r.sharePct.toFixed(1)}%
                    </td>
                    <td className="px-2 py-2 text-right font-mono text-emerald-300">
                      {r.max_week_points > 0 ? r.max_week_points.toFixed(1) : '—'}
                    </td>
                    <td className="px-3 py-2 text-right font-mono text-[#9ab5a7]">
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
          <section className="rounded-2xl border border-amber-500/20 bg-[#0c2017]/85 p-5 shadow-xl">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="font-serif text-lg font-semibold text-[#fbf5e8]">
                  Starter Yards vs. Touchdowns — {season} Regular Season (Weeks 1–
                  {sleeperProduction[0].last_scored_week})
                </h2>
                <p className="text-xs text-[#9ab5a7]">
                  Passing + rushing + receiving stats from actual weekly starting lineups · Above
                  trendline = TD efficiency; below = positive TD regression candidate
                </p>
              </div>
              {regression ? (
                <div className="rounded-lg border border-emerald-900/80 bg-[#07150f] px-3 py-1.5 font-mono text-xs text-[#d8d0c0]">
                  R² = {regression.rSquared.toFixed(3)} · {(regression.slope * 1000).toFixed(2)} TDs
                  / 1,000 yds
                </div>
              ) : null}
            </div>

            <div className="mt-4 h-[400px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <ScatterChart margin={{ top: 24, right: 32, bottom: 24, left: 12 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1a392b" />
                  <XAxis
                    type="number"
                    dataKey="total_yards"
                    name="Total Yards"
                    domain={xDomain}
                    stroke="#5e8270"
                    tick={{ fill: '#9ab5a7', fontSize: 11 }}
                    tickFormatter={(v: number) => `${(v / 1000).toFixed(1)}k`}
                    label={{
                      value: 'Starter Total Yards (Pass + Rush + Rec)',
                      position: 'insideBottom',
                      offset: -12,
                      fill: '#9ab5a7',
                      fontSize: 11,
                    }}
                  />
                  <YAxis
                    type="number"
                    dataKey="total_tds"
                    name="Total TDs"
                    domain={yDomain}
                    stroke="#5e8270"
                    tick={{ fill: '#9ab5a7', fontSize: 11 }}
                    label={{
                      value: 'Starter Total Touchdowns',
                      angle: -90,
                      position: 'insideLeft',
                      fill: '#9ab5a7',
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
                        <div className="rounded-xl border border-amber-500/40 bg-[#07150f]/95 p-3 text-xs shadow-2xl">
                          <div className="font-semibold text-[#fbf5e8]">{row.team_name}</div>
                          {row.owner ? (
                            <div className="mb-1.5 text-[#9ab5a7]">@{row.owner}</div>
                          ) : null}
                          <div className="space-y-0.5 font-mono">
                            <div>Total Yards: {formatValue(row.total_yards)}</div>
                            <div>Total TDs: {formatDecimal(row.total_tds, 0)}</div>
                            {row.expectedTds !== null ? (
                              <div className="text-[#9ab5a7]">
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
                        stroke="#07140f"
                        strokeWidth={1.5}
                      />
                    ))}
                    <LabelList
                      dataKey="label"
                      position="top"
                      offset={8}
                      fill="#e8decb"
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
                  className="inline-flex items-center gap-1.5 text-[#d8d0c0] hover:text-[#fbf5e8]"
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
          <YardsBreakdownTable
            rows={enriched}
            season={season}
            lastWeek={sleeperProduction[0].last_scored_week}
            onSelectTeam={onSelectTeam}
          />
        </>
      ) : null}
    </div>
  );
}

type YardsSortKey =
  | 'team_name'
  | 'pass_yards'
  | 'rush_yards'
  | 'rec_yards'
  | 'total_yards'
  | 'pass_tds'
  | 'rush_tds'
  | 'rec_tds'
  | 'total_tds'
  | 'tdDiff';

function YardsBreakdownTable<
  T extends SleeperProductionRow & { expectedTds: number | null; tdDiff: number | null },
>({
  rows,
  season,
  lastWeek,
  onSelectTeam,
}: {
  rows: T[];
  season: number;
  lastWeek: number;
  onSelectTeam: (owner: string) => void;
}) {
  const getVal = useCallback((r: T, key: YardsSortKey) => r[key], []);
  const { sortedRows, sortKey, sortDir, toggleSort } = useTableSort<T, YardsSortKey>(
    rows,
    'total_yards',
    'desc',
    getVal,
    ['team_name']
  );

  return (
    <section className="rounded-2xl border border-amber-500/20 bg-[#0c2017]/85 p-5 shadow-xl">
      <h2 className="mb-3 font-serif text-lg font-semibold text-[#fbf5e8]">
        Starter Yards &amp; TDs Breakdown ({season}, Weeks 1–{lastWeek})
      </h2>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[760px] text-left text-xs">
          <thead>
            <tr className="border-b border-emerald-900/70 text-[11px] uppercase text-[#9ab5a7]">
              <th className="py-2 pr-3 font-medium">
                <SortHeader
                  label="Team"
                  columnKey="team_name"
                  activeKey={sortKey}
                  direction={sortDir}
                  onSort={toggleSort}
                  align="left"
                />
              </th>
              <th className="px-2 py-2 font-medium">
                <SortHeader
                  label="Pass Yds"
                  columnKey="pass_yards"
                  activeKey={sortKey}
                  direction={sortDir}
                  onSort={toggleSort}
                />
              </th>
              <th className="px-2 py-2 font-medium">
                <SortHeader
                  label="Rush Yds"
                  columnKey="rush_yards"
                  activeKey={sortKey}
                  direction={sortDir}
                  onSort={toggleSort}
                />
              </th>
              <th className="px-2 py-2 font-medium">
                <SortHeader
                  label="Rec Yds"
                  columnKey="rec_yards"
                  activeKey={sortKey}
                  direction={sortDir}
                  onSort={toggleSort}
                />
              </th>
              <th className="px-2 py-2 font-medium text-[#fbf5e8]">
                <SortHeader
                  label="Total Yds"
                  columnKey="total_yards"
                  activeKey={sortKey}
                  direction={sortDir}
                  onSort={toggleSort}
                />
              </th>
              <th className="px-2 py-2 font-medium">
                <SortHeader
                  label="Pass TDs"
                  columnKey="pass_tds"
                  activeKey={sortKey}
                  direction={sortDir}
                  onSort={toggleSort}
                />
              </th>
              <th className="px-2 py-2 font-medium">
                <SortHeader
                  label="Rush TDs"
                  columnKey="rush_tds"
                  activeKey={sortKey}
                  direction={sortDir}
                  onSort={toggleSort}
                />
              </th>
              <th className="px-2 py-2 font-medium">
                <SortHeader
                  label="Rec TDs"
                  columnKey="rec_tds"
                  activeKey={sortKey}
                  direction={sortDir}
                  onSort={toggleSort}
                />
              </th>
              <th className="px-2 py-2 font-medium text-[#fbf5e8]">
                <SortHeader
                  label="Total TDs"
                  columnKey="total_tds"
                  activeKey={sortKey}
                  direction={sortDir}
                  onSort={toggleSort}
                />
              </th>
              <th className="pl-2 py-2 font-medium">
                <SortHeader
                  label="TDs vs Exp"
                  columnKey="tdDiff"
                  activeKey={sortKey}
                  direction={sortDir}
                  onSort={toggleSort}
                />
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-emerald-900/55 font-mono">
            {sortedRows.map((r) => (
              <tr
                key={r.roster_id}
                onClick={() => r.owner && onSelectTeam(r.owner)}
                className="cursor-pointer transition hover:bg-emerald-900/35"
              >
                <td className="py-2.5 pr-3 font-sans">
                  <div className="font-medium text-[#fbf5e8]">{r.team_name}</div>
                  {r.owner ? <div className="text-[11px] text-[#9ab5a7]">@{r.owner}</div> : null}
                </td>
                <td className="px-2 py-2.5 text-right text-[#d8d0c0]">
                  {formatValue(r.pass_yards)}
                </td>
                <td className="px-2 py-2.5 text-right text-[#d8d0c0]">
                  {formatValue(r.rush_yards)}
                </td>
                <td className="px-2 py-2.5 text-right text-[#d8d0c0]">
                  {formatValue(r.rec_yards)}
                </td>
                <td className="px-2 py-2.5 text-right font-semibold text-[#fbf5e8]">
                  {formatValue(r.total_yards)}
                </td>
                <td className="px-2 py-2.5 text-right text-[#d8d0c0]">
                  {formatDecimal(r.pass_tds, 0)}
                </td>
                <td className="px-2 py-2.5 text-right text-[#d8d0c0]">
                  {formatDecimal(r.rush_tds, 0)}
                </td>
                <td className="px-2 py-2.5 text-right text-[#d8d0c0]">
                  {formatDecimal(r.rec_tds, 0)}
                </td>
                <td className="px-2 py-2.5 text-right font-semibold text-[#fbf5e8]">
                  {formatDecimal(r.total_tds, 0)}
                </td>
                <td
                  className={`pl-2 py-2.5 text-right font-semibold ${deltaColorClass(r.tdDiff)}`}
                >
                  {r.tdDiff !== null ? `${r.tdDiff >= 0 ? '+' : ''}${r.tdDiff.toFixed(1)}` : '—'}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
