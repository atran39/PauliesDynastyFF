'use client';

import { useCallback, useMemo, useState } from 'react';
import { usePersistedState } from '@/lib/usePersistedState';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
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
import { buildOwnerColorMap, POSITION_COLORS } from '@/lib/colors';
import { deltaColorClass, formatDecimal, formatDelta, formatValue } from '@/lib/format';
import { truncateChartLabel, useIsMobile } from '@/lib/useIsMobile';
import { useNavigateToTeam } from '@/lib/useTeamNavigation';
import type {
  SleeperPlayerProductionRow,
  SleeperProductionRow,
  TeamPositionProductionSummary,
} from '@/lib/types';

interface ProductionTabProps {
  sleeperProduction: SleeperProductionRow[];
  sleeperPlayerProduction: SleeperPlayerProductionRow[];
  owners?: string[];
  colorMap?: Record<string, string>;
  selectedSeason?: number | 'all';
  onSelectTeam?: (owner: string) => void;
}

type OverviewViz = 'pies' | 'bars';
type PieSliceMode = 'position' | 'player';
type PosChartMode = 'points' | 'share';
type PlayerVizMode = 'pie' | 'bar';
type PlayerChartMode = 'starter' | 'stacked';

// Distinct shades per position so individual players in a pie chart remain visually grouped by position
const POSITION_SHADES: Record<string, string[]> = {
  QB: ['#be123c', '#e11d48', '#f43f5e', '#9f1239', '#fb7185'],
  RB: ['#15803d', '#16a34a', '#22c55e', '#166534', '#4ade80'],
  WR: ['#0369a1', '#0284c7', '#0ea5e9', '#075985', '#38bdf8'],
  TE: ['#b45309', '#d97706', '#f59e0b', '#92400e', '#fbbf24'],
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

interface ScatterShapeProps {
  cx?: number;
  cy?: number;
  payload?: {
    label?: string;
    team_name?: string;
    fillColor?: string;
    compact?: boolean;
  };
}

function renderLabeledScatterPoint(props: unknown) {
  const { cx, cy, payload } = props as ScatterShapeProps;
  if (typeof cx !== 'number' || typeof cy !== 'number' || !payload) {
    return <g />;
  }
  const compact = Boolean(payload.compact);
  const color = payload.fillColor || '#9e1f2e';
  const rawLabel = payload.label || payload.team_name || '';
  const maxLen = compact ? 11 : 22;
  const displayLabel = truncateChartLabel(rawLabel, maxLen);

  return (
    <g className="cursor-pointer">
      <circle
        cx={cx}
        cy={cy}
        r={compact ? 5 : 6.5}
        fill={color}
        stroke="#fffdf9"
        strokeWidth={1.75}
      />
      <text
        x={cx}
        y={cy - (compact ? 9 : 11)}
        textAnchor="middle"
        fill="#1c1915"
        fontSize={compact ? 9 : 11}
        fontWeight={600}
        stroke="#fffdf9"
        strokeWidth={3.5}
        paintOrder="stroke"
      >
        {displayLabel}
      </text>
    </g>
  );
}

export function ProductionTab({
  sleeperProduction,
  sleeperPlayerProduction,
  owners,
  colorMap: colorMapProp,
  selectedSeason,
  onSelectTeam: onSelectTeamProp,
}: ProductionTabProps) {
  const navigateToTeam = useNavigateToTeam(selectedSeason);
  const onSelectTeam = onSelectTeamProp ?? navigateToTeam;
  const isMobile = useIsMobile();
  const colorMap = useMemo(
    () =>
      colorMapProp ??
      buildOwnerColorMap(
        owners ??
          sleeperProduction
            .map((r) => r.owner ?? r.team_name)
            .filter(Boolean)
      ),
    [colorMapProp, owners, sleeperProduction]
  );
  const [overviewViz, setOverviewViz] = usePersistedState<OverviewViz>('production:overviewViz', 'pies');
  const [miniPieMode, setMiniPieMode] = usePersistedState<PieSliceMode>('production:miniPieMode', 'position');
  const [posChartMode, setPosChartMode] = usePersistedState<PosChartMode>('production:posChartMode', 'points');

  const { teams: posTeams, leagueAvg } = useMemo(
    () => summarizePositionGroupProduction(sleeperPlayerProduction),
    [sleeperPlayerProduction]
  );

  const [selectedOwner, setSelectedOwner] = usePersistedState<string>(
    'production:selectedOwner',
    posTeams[0]?.owner ?? 'ALL'
  );
  const [posFilter, setPosFilter] = usePersistedState<string>('production:posFilter', 'ALL');
  const [playerVizMode, setPlayerVizMode] = usePersistedState<PlayerVizMode>('production:playerVizMode', 'pie');
  const [playerChartMode, setPlayerChartMode] = usePersistedState<PlayerChartMode>('production:playerChartMode', 'starter');
  const [scatterLabelMode, setScatterLabelMode] = usePersistedState<'team' | 'owner'>('production:scatterLabelMode', 'team');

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
          fill: '#94a3b8',
        });
      }
      result.set(owner, top);
    }
    return result;
  }, [sleeperPlayerProduction, teamTotalByOwner]);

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
        fill: '#94a3b8',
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
    (t: TeamPositionProductionSummary, key: PosTableSortKey) => {
      if (posChartMode === 'share') {
        if (key === 'QB') return t.qbPct;
        if (key === 'RB') return t.rbPct;
        if (key === 'WR') return t.wrPct;
        if (key === 'TE') return t.tePct;
      }
      return t[key];
    },
    [posChartMode]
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

  const stackedPosOrder = useMemo(() => {
    const base: Array<'QB' | 'RB' | 'WR' | 'TE'> = ['QB', 'RB', 'WR', 'TE'];
    if (
      posTableSortKey === 'QB' ||
      posTableSortKey === 'RB' ||
      posTableSortKey === 'WR' ||
      posTableSortKey === 'TE'
    ) {
      return [posTableSortKey, ...base.filter((p) => p !== posTableSortKey)];
    }
    return base;
  }, [posTableSortKey]);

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
      const fillColor = (r.owner && colorMap[r.owner]) || '#9e1f2e';
      return {
        ...r,
        total_yards: Number(r.total_yards),
        total_tds: Number(r.total_tds),
        label: scatterLabelMode === 'team' ? r.team_name : r.owner || r.team_name,
        fillColor,
        compact: isMobile,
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
  }, [sleeperProduction, colorMap, scatterLabelMode, isMobile]);

  if (sleeperProduction.length === 0 && sleeperPlayerProduction.length === 0) {
    return (
      <div className="rounded-2xl border border-[#dfd2b8] bg-[#fffdf9] p-10 text-center shadow-sm shadow-[#3d2e17]/5 text-sm text-[#645b4e]">
        No regular-season Sleeper starter production data available for this season yet.
      </div>
    );
  }

  const season = sleeperPlayerProduction[0]?.season ?? sleeperProduction[0]?.season;
  const lastWeek =
    sleeperPlayerProduction[0]?.last_scored_week ?? sleeperProduction[0]?.last_scored_week;
  const isAllSeasons = selectedSeason === 'all';
  const seasonLabel = isAllSeasons ? 'All Seasons' : String(season);
  const weeksLabel = isAllSeasons ? `${lastWeek} Total Wks` : `Wks 1–${lastWeek}`;

  return (
    <div className="space-y-6">
      {/* SECTION 1: Scaled Pie Charts (or Stacked Bars) Across All 12 Teams */}
      {posTeams.length > 0 ? (
        <section className="min-w-0 rounded-2xl border border-[#dfd2b8] bg-[#fffdf9] p-3.5 shadow-sm shadow-[#3d2e17]/5 sm:p-5">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div>
              <h2 className="font-serif text-lg font-semibold text-[#1c1915]">
                Season Scoring Pies — Scaled by Total Points ({seasonLabel}, {weeksLabel})
              </h2>
              <p className="text-xs text-[#645b4e]">
                Each pie&apos;s area is proportional to total season starter points (dashed ring =
                #1 scorer: {posTeams[0].owner} at {posTeams[0].total.toFixed(1)} pts) · Click any
                team to inspect their detailed player pie below
              </p>
            </div>

            <div className="flex flex-wrap items-center justify-center gap-2 text-xs lg:justify-end">
              {overviewViz === 'pies' ? (
                <div className="inline-flex rounded-lg border border-[#dfd2b8] bg-[#f4ede0] p-0.5">
                  <button
                    type="button"
                    onClick={() => setMiniPieMode('position')}
                    className={`rounded-md px-2.5 py-1 font-medium transition ${
                      miniPieMode === 'position'
                        ? 'bg-[#9e1f2e] text-[#fffdf9]'
                        : 'text-[#645b4e] hover:text-[#2c261f]'
                    }`}
                  >
                    By Position
                  </button>
                  <button
                    type="button"
                    onClick={() => setMiniPieMode('player')}
                    className={`rounded-md px-2.5 py-1 font-medium transition ${
                      miniPieMode === 'player'
                        ? 'bg-[#9e1f2e] text-[#fffdf9]'
                        : 'text-[#645b4e] hover:text-[#2c261f]'
                    }`}
                  >
                    By Player
                  </button>
                </div>
              ) : (
                <div className="inline-flex rounded-lg border border-[#dfd2b8] bg-[#f4ede0] p-0.5">
                  <button
                    type="button"
                    onClick={() => setPosChartMode('points')}
                    className={`rounded-md px-2.5 py-1 font-medium transition ${
                      posChartMode === 'points'
                        ? 'bg-[#9e1f2e] text-[#fffdf9]'
                        : 'text-[#645b4e] hover:text-[#2c261f]'
                    }`}
                  >
                    Total Pts
                  </button>
                  <button
                    type="button"
                    onClick={() => setPosChartMode('share')}
                    className={`rounded-md px-2.5 py-1 font-medium transition ${
                      posChartMode === 'share'
                        ? 'bg-[#9e1f2e] text-[#fffdf9]'
                        : 'text-[#645b4e] hover:text-[#2c261f]'
                    }`}
                  >
                    % Share
                  </button>
                </div>
              )}

              <div className="inline-flex rounded-lg border border-[#dfd2b8] bg-[#f4ede0] p-0.5">
                <button
                  type="button"
                  onClick={() => setOverviewViz('pies')}
                  className={`rounded-md px-2.5 py-1 font-medium transition ${
                    overviewViz === 'pies'
                      ? 'bg-[#146c43] text-[#fffdf9]'
                      : 'text-[#645b4e] hover:text-[#2c261f]'
                  }`}
                >
                  Scaled Pies
                </button>
                <button
                  type="button"
                  onClick={() => setOverviewViz('bars')}
                  className={`rounded-md px-2.5 py-1 font-medium transition ${
                    overviewViz === 'bars'
                      ? 'bg-[#146c43] text-[#fffdf9]'
                      : 'text-[#645b4e] hover:text-[#2c261f]'
                  }`}
                >
                  Stacked Bars
                </button>
              </div>
            </div>
          </div>

          {/* Position Color Legend */}
          <div className="mt-3 flex flex-wrap items-center gap-4 text-xs text-[#3b352c]">
            {(['QB', 'RB', 'WR', 'TE'] as const).map((pos) => (
              <span key={pos} className="inline-flex items-center gap-1.5">
                <span
                  className="h-2.5 w-2.5 rounded-sm"
                  style={{ backgroundColor: POSITION_COLORS[pos] }}
                />
                <span>
                  {pos}{' '}
                  <span className="font-mono text-[11px] text-[#787062]">
                    (avg {leagueAvg[pos]})
                  </span>
                </span>
              </span>
            ))}
            {overviewViz === 'pies' ? (
              <span className="inline-flex items-center gap-1.5 text-[#645b4e]">
                <span className="h-3 w-3 rounded-full border border-dashed border-[#b8a586]" />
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
                        ? 'border-[#9e1f2e]/65 bg-amber-50/75 shadow-md shadow-[#3d2e17]/10'
                        : 'border-[#e6dcc8] bg-[#faf6ee] hover:border-[#c8b28a]'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="font-mono text-[10px] text-[#787062]">
                            #{rankIdx + 1}
                          </span>
                          <span className="truncate text-sm font-semibold text-[#1c1915]">
                            {team.owner}
                          </span>
                        </div>
                        <div className="truncate text-[11px] text-[#645b4e]">
                          {team.team_name}
                        </div>
                      </div>
                      <div className="shrink-0 text-right font-mono">
                        <div className="text-xs font-bold text-[#1c1915]">
                          {team.total.toFixed(1)}
                        </div>
                        <div className="text-[10px] text-[#645b4e]">{pctOfLeader}% of #1</div>
                      </div>
                    </div>

                    {/* Area-Scaled Pie inside a fixed-size reference ring */}
                    <div className="relative mx-auto mt-2 h-[146px] w-[146px]">
                      {/* Dashed reference ring matching #1 scoring team's outer radius */}
                      <div
                        className="pointer-events-none absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full border border-dashed border-[#b8a586]"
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
                            stroke="#fffdf9"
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
                                <div className="z-50 rounded-lg border border-[#d6be88] bg-[#fffdf9]/95 text-[#1c1915] px-2.5 py-2 text-[11px] shadow-lg">
                                  <div className="font-semibold text-[#1c1915]">{s.name}</div>
                                  <div className="mt-0.5 font-mono text-[#3b352c]">
                                    {s.value.toFixed(1)} pts ({s.pct.toFixed(1)}%)
                                  </div>
                                  {s.starts ? (
                                    <div className="font-mono text-[10px] text-[#645b4e]">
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
                    <div className="mt-1 grid grid-cols-4 gap-1 border-t border-[#e6dcc8] pt-2 text-center font-mono text-[10px]">
                      <div>
                        <div className="text-rose-700">QB</div>
                        <div className="text-[#3b352c]">{team.qbPct.toFixed(0)}%</div>
                      </div>
                      <div>
                        <div className="text-emerald-700">RB</div>
                        <div className="text-[#3b352c]">{team.rbPct.toFixed(0)}%</div>
                      </div>
                      <div>
                        <div className="text-sky-700">WR</div>
                        <div className="text-[#3b352c]">{team.wrPct.toFixed(0)}%</div>
                      </div>
                      <div>
                        <div className="text-amber-700">TE</div>
                        <div className="text-[#3b352c]">{team.tePct.toFixed(0)}%</div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="mt-4 grid gap-6 xl:grid-cols-2">
              <AnimatedStackedPositionChart
                sortedTeams={sortedPosTeams}
                mode={posChartMode}
                stackedPosOrder={stackedPosOrder}
                activeSortKey={posTableSortKey}
                activeOwner={activeOwner}
                onSelectOwner={setSelectedOwner}
                onSortPosition={(pos) => togglePosTableSort(pos)}
                isMobile={isMobile}
              />

              <div className="min-w-0 overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-[#e6dcc8] text-[11px] uppercase text-[#645b4e]">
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
                      <th className="px-2 py-2 font-medium text-rose-700">
                        <SortHeader
                          label="QB"
                          columnKey="QB"
                          activeKey={posTableSortKey}
                          direction={posTableSortDir}
                          onSort={togglePosTableSort}
                        />
                      </th>
                      <th className="px-2 py-2 font-medium text-emerald-700">
                        <SortHeader
                          label="RB"
                          columnKey="RB"
                          activeKey={posTableSortKey}
                          direction={posTableSortDir}
                          onSort={togglePosTableSort}
                        />
                      </th>
                      <th className="px-2 py-2 font-medium text-sky-700">
                        <SortHeader
                          label="WR"
                          columnKey="WR"
                          activeKey={posTableSortKey}
                          direction={posTableSortDir}
                          onSort={togglePosTableSort}
                        />
                      </th>
                      <th className="px-2 py-2 font-medium text-amber-700">
                        <SortHeader
                          label="TE"
                          columnKey="TE"
                          activeKey={posTableSortKey}
                          direction={posTableSortDir}
                          onSort={togglePosTableSort}
                        />
                      </th>
                      <th className="pl-2 py-2 font-medium text-[#1c1915]">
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
                  <tbody className="divide-y divide-[#ece3d1] font-mono">
                    {sortedPosTeams.map((t) => {
                      const isSelected = activeOwner === t.owner;
                      return (
                        <tr
                          key={t.roster_id}
                          onClick={() => setSelectedOwner(t.owner)}
                          className={`cursor-pointer transition ${
                            isSelected ? 'bg-amber-50/90' : 'hover:bg-[#f5efe2]'
                          }`}
                        >
                          <td className="py-2 pr-2 font-sans font-medium text-[#1c1915]">
                            <span className="inline-flex items-center gap-1.5">
                              <span
                                className="h-2 w-2 rounded-full"
                                style={{ backgroundColor: colorMap[t.owner] || '#0284c7' }}
                              />
                              {t.owner}
                            </span>
                          </td>
                          {(
                            [
                              [t.QB, t.qbPct, t.QB - leagueAvg.QB],
                              [t.RB, t.rbPct, t.RB - leagueAvg.RB],
                              [t.WR, t.wrPct, t.WR - leagueAvg.WR],
                              [t.TE, t.tePct, t.TE - leagueAvg.TE],
                            ] as Array<[number, number, number]>
                          ).map(([pts, pct, diff], idx) => (
                            <td key={idx} className="px-2 py-2 text-right">
                              {posChartMode === 'share' ? (
                                <>
                                  <div className="text-[#2c261f]">{pct.toFixed(1)}%</div>
                                  <div className="text-[10px] text-[#787062]">
                                    {pts.toFixed(0)} pts
                                  </div>
                                </>
                              ) : (
                                <>
                                  <div className="text-[#2c261f]">{pts.toFixed(0)}</div>
                                  <div className={`text-[10px] ${deltaColorClass(diff)}`}>
                                    {formatDelta(diff)}
                                  </div>
                                </>
                              )}
                            </td>
                          ))}
                          <td className="pl-2 py-2 text-right">
                            <div className="font-semibold text-[#1c1915]">{t.total.toFixed(1)}</div>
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
        <section className="min-w-0 rounded-2xl border border-[#dfd2b8] bg-[#fffdf9] p-3.5 shadow-sm shadow-[#3d2e17]/5 sm:p-5">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div>
              <h2 className="font-serif text-lg font-semibold text-[#1c1915]">
                Player Point Contributions —{' '}
                {activeOwner === 'ALL'
                  ? `League Top Scorers (${seasonLabel})`
                  : `${activeOwner} (${selectedTeamPosSummary?.team_name ?? activeOwner})`}
              </h2>
              <p className="text-xs text-[#645b4e]">
                Breakdown of every player&apos;s share of season starter points
                {playerVizMode === 'bar' && playerChartMode === 'stacked'
                  ? ' vs. points scored on the bench'
                  : ''}
              </p>
            </div>

            <div className="flex flex-wrap items-center justify-center gap-2 text-xs lg:justify-end">
              <select
                aria-label="Filter player production by team"
                value={activeOwner}
                onChange={(e) => setSelectedOwner(e.target.value)}
                className="rounded-lg border border-[#d7c9ae] bg-[#fffdf9] px-2.5 py-1.5 font-medium text-[#1c1915] focus:border-[#9e1f2e] focus:outline-none"
              >
                <option value="ALL">All League (Top Scorers)</option>
                {posTeams.map((t) => (
                  <option key={t.owner} value={t.owner}>
                    {t.owner} ({t.total.toFixed(0)} pts)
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

              <div className="inline-flex rounded-lg border border-[#dfd2b8] bg-[#f4ede0] p-0.5">
                <button
                  type="button"
                  onClick={() => setPlayerVizMode('pie')}
                  className={`rounded-md px-2.5 py-1 font-medium transition ${
                    playerVizMode === 'pie'
                      ? 'bg-[#9e1f2e] text-[#fffdf9]'
                      : 'text-[#645b4e] hover:text-[#2c261f]'
                  }`}
                >
                  Pie Chart
                </button>
                <button
                  type="button"
                  onClick={() => setPlayerVizMode('bar')}
                  className={`rounded-md px-2.5 py-1 font-medium transition ${
                    playerVizMode === 'bar'
                      ? 'bg-[#9e1f2e] text-[#fffdf9]'
                      : 'text-[#645b4e] hover:text-[#2c261f]'
                  }`}
                >
                  Bar Chart
                </button>
              </div>

              {playerVizMode === 'bar' ? (
                <div className="inline-flex rounded-lg border border-[#dfd2b8] bg-[#f4ede0] p-0.5">
                  <button
                    type="button"
                    onClick={() => setPlayerChartMode('starter')}
                    className={`rounded-md px-2.5 py-1 font-medium transition ${
                      playerChartMode === 'starter'
                        ? 'bg-[#146c43] text-[#fffdf9]'
                        : 'text-[#645b4e] hover:text-[#2c261f]'
                    }`}
                  >
                    Starters
                  </button>
                  <button
                    type="button"
                    onClick={() => setPlayerChartMode('stacked')}
                    className={`rounded-md px-2.5 py-1 font-medium transition ${
                      playerChartMode === 'stacked'
                        ? 'bg-[#146c43] text-[#fffdf9]'
                        : 'text-[#645b4e] hover:text-[#2c261f]'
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
                      ? 'border-[#9e1f2e]/60 bg-amber-50/80'
                      : 'border-[#e6dcc8] bg-[#faf6ee] hover:border-[#c8b28a]'
                  }`}
                >
                  <PositionBadge position={pos} />
                  <div className="text-right font-mono">
                    <div className="font-semibold text-[#1c1915]">{pts.toFixed(1)}</div>
                    <div className="text-[10px] text-[#645b4e]">{pct.toFixed(1)}%</div>
                  </div>
                </button>
              ))}
              <div className="flex items-center justify-between rounded-xl border border-[#d6be88] bg-[#faf4e8] px-3 py-2 text-xs">
                <span className="font-semibold text-[#3b352c]">TOTAL</span>
                <div className="text-right font-mono">
                  <div className="font-bold text-[#1c1915]">
                    {selectedTeamPosSummary.total.toFixed(1)}
                  </div>
                  <div className="text-[10px] text-[#645b4e]">Starter pts</div>
                </div>
              </div>
            </div>
          ) : null}

          {/* Pie Chart OR Bar Chart */}
          {playerVizMode === 'pie' ? (
            <div className="mt-5 grid items-center gap-6 lg:grid-cols-5">
              <div className="relative h-[270px] w-full min-w-0 overflow-hidden sm:h-[360px] lg:col-span-3">
                {spotlightPieData.slices.length === 0 ? (
                  <div className="flex h-full items-center justify-center text-sm text-[#787062]">
                    No matching player scoring data for this filter.
                  </div>
                ) : (
                  <>
                    <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
                      <div className="font-mono text-xl font-bold text-[#1c1915] sm:text-2xl">
                        {spotlightPieData.totalPts.toFixed(0)}
                      </div>
                      <div className="text-[11px] text-[#645b4e]">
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
                          innerRadius="46%"
                          outerRadius="82%"
                          paddingAngle={1.5}
                          stroke="#fffdf9"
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
                              <div className="rounded-xl border border-[#d6be88] bg-[#fffdf9]/95 text-[#1c1915] p-3 text-xs shadow-lg">
                                <div className="flex items-center gap-2">
                                  {s.position !== 'OTHER' ? (
                                    <PositionBadge position={s.position} />
                                  ) : null}
                                  <span className="font-semibold text-[#1c1915]">{s.name}</span>
                                </div>
                                <div className="mt-1.5 space-y-0.5 font-mono">
                                  <div className="text-[#1c1915]">
                                    <strong>{s.value.toFixed(1)} pts</strong> ({s.pct.toFixed(1)}%
                                    of slice total)
                                  </div>
                                  {s.starts ? (
                                    <div className="text-[#3b352c]">
                                      {s.starts} starts · {(s.ppg ?? 0).toFixed(1)} PPG · Best:{' '}
                                      {(s.bestWeek ?? 0).toFixed(1)}
                                    </div>
                                  ) : null}
                                  {s.benchPts !== undefined ? (
                                    <div className="text-[#645b4e]">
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
              <div className="min-w-0 space-y-1.5 lg:col-span-2">
                {spotlightPieData.slices.map((s, idx) => (
                  <div
                    key={`leg-${s.name}-${idx}`}
                    className="flex items-center justify-between gap-2 rounded-lg border border-[#e6dcc8] bg-[#faf6ee] px-3 py-1.5 text-xs"
                  >
                    <div className="flex min-w-0 items-center gap-2">
                      <span
                        className="h-2.5 w-2.5 shrink-0 rounded-sm"
                        style={{ backgroundColor: s.fill }}
                      />
                      <span className="truncate font-medium text-[#2c261f]">{s.name}</span>
                    </div>
                    <div className="shrink-0 font-mono">
                      <span className="font-semibold text-[#1c1915]">{s.value.toFixed(1)}</span>
                      <span className="ml-1.5 text-[11px] text-[#645b4e]">
                        ({s.pct.toFixed(1)}%)
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <div className="mt-5 h-[360px] w-full min-w-0 overflow-hidden sm:h-[420px]">
              {topPlayerChartData.length === 0 ? (
                <div className="flex h-full items-center justify-center text-sm text-[#787062]">
                  No matching player scoring data for this filter.
                </div>
              ) : (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={topPlayerChartData}
                    layout="vertical"
                    margin={
                      isMobile
                        ? { top: 4, right: 10, left: 0, bottom: 4 }
                        : { top: 4, right: 24, left: 12, bottom: 4 }
                    }
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#e6dcc8" horizontal={false} />
                    <XAxis
                      type="number"
                      stroke="#8c806d"
                      tick={{ fill: '#645b4e', fontSize: isMobile ? 10 : 11 }}
                    />
                    <YAxis
                      type="category"
                      dataKey="chartLabel"
                      width={isMobile ? 108 : activeOwner === 'ALL' ? 185 : 145}
                      stroke="#8c806d"
                      tick={{ fill: '#2c261f', fontSize: isMobile ? 10 : 11 }}
                      tickFormatter={(v) =>
                        isMobile ? truncateChartLabel(String(v), 15) : String(v)
                      }
                    />
                    <Tooltip
                      allowEscapeViewBox={{ x: false, y: false }}
                      content={({ active, payload }) => {
                        if (!active || !payload || payload.length === 0) return null;
                        const row = payload[0].payload as (typeof topPlayerChartData)[number];
                        return (
                          <div className="rounded-xl border border-[#d6be88] bg-[#fffdf9]/95 text-[#1c1915] p-3 text-xs shadow-lg">
                            <div className="flex items-center gap-2">
                              <PositionBadge position={row.position} />
                              <span className="font-semibold text-[#1c1915]">{row.player_name}</span>
                              {row.nfl_team ? (
                                <span className="text-[#645b4e]">{row.nfl_team}</span>
                              ) : null}
                            </div>
                            <div className="mt-1 text-[11px] text-[#645b4e]">
                              {row.team_name} (@{row.owner})
                            </div>
                            <div className="mt-2 space-y-0.5 font-mono">
                              <div className="text-[#1c1915]">
                                Starter Pts: <strong>{row.starter_points.toFixed(1)}</strong> (
                                {row.sharePct.toFixed(1)}% of team)
                              </div>
                              <div className="text-[#3b352c]">
                                Starts: {row.starts} · PPG: {row.ppg.toFixed(1)} · Best:{' '}
                                {row.max_week_points.toFixed(1)}
                              </div>
                              <div className="text-[#645b4e]">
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
                        fill="#d4c8b4"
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
          <div className="mt-5 overflow-x-auto rounded-xl border border-[#e6dcc8] bg-[#faf6ee]/70">
            <table className="w-full min-w-[700px] text-left text-xs">
              <thead>
                <tr className="border-b border-[#e6dcc8] text-[11px] uppercase text-[#645b4e]">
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
                  <th className="px-2 py-2 font-medium text-[#1c1915]">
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
                  <th className="px-3 py-2 font-medium text-[#645b4e]">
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
              <tbody className="divide-y divide-[#ece3d1]">
                {sortedPlayerTableRows.slice(0, 30).map((r) => (
                  <tr
                    key={`${r.roster_id}-${r.sleeper_player_id}`}
                    className="hover:bg-[#f5efe2]"
                  >
                    <td className="px-3 py-2">
                      <div className="flex items-center gap-2">
                        <PositionBadge position={r.position} />
                        <span className="font-medium text-[#1c1915]">{r.player_name}</span>
                        {r.nfl_team ? (
                          <span className="text-[11px] text-[#787062]">{r.nfl_team}</span>
                        ) : null}
                      </div>
                    </td>
                    {activeOwner === 'ALL' ? (
                      <td className="px-2 py-2 text-[#3b352c]">{r.owner}</td>
                    ) : null}
                    <td className="px-2 py-2 text-right font-mono text-[#3b352c]">{r.starts}</td>
                    <td className="px-2 py-2 text-right font-mono font-semibold text-[#1c1915]">
                      {r.starter_points.toFixed(1)}
                    </td>
                    <td className="px-2 py-2 text-right font-mono text-[#3b352c]">
                      {r.starts > 0 ? r.ppg.toFixed(1) : '—'}
                    </td>
                    <td className="px-2 py-2 text-right font-mono text-sky-700">
                      {r.sharePct.toFixed(1)}%
                    </td>
                    <td className="px-2 py-2 text-right font-mono text-emerald-700">
                      {r.max_week_points > 0 ? r.max_week_points.toFixed(1) : '—'}
                    </td>
                    <td className="px-3 py-2 text-right font-mono text-[#645b4e]">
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
          <section className="min-w-0 rounded-2xl border border-[#dfd2b8] bg-[#fffdf9] p-3.5 shadow-sm shadow-[#3d2e17]/5 sm:p-5">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="font-serif text-lg font-semibold text-[#1c1915]">
                  Starter Yards vs. Touchdowns — {seasonLabel} Regular Season (
                  {isAllSeasons
                    ? `${sleeperProduction[0].last_scored_week} Total Weeks`
                    : `Weeks 1–${sleeperProduction[0].last_scored_week}`}
                  )
                </h2>
                <p className="text-xs text-[#645b4e]">
                  Passing + rushing + receiving stats from actual weekly starting lineups · Above
                  trendline = TD efficiency; below = positive TD regression candidate
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-2 sm:justify-end">
                {regression ? (
                  <div className="rounded-lg border border-[#dfd2b8] bg-[#f4ede0] px-3 py-1.5 font-mono text-xs text-[#3b352c]">
                    R² = {regression.rSquared.toFixed(3)} · {(regression.slope * 1000).toFixed(2)}{' '}
                    TDs / 1,000 yds
                  </div>
                ) : null}
                <div className="inline-flex rounded-lg border border-[#dfd2b8] bg-[#f4ede0] p-0.5 text-xs">
                  <button
                    type="button"
                    onClick={() => setScatterLabelMode('team')}
                    className={`rounded-md px-2.5 py-1 font-medium transition ${
                      scatterLabelMode === 'team'
                        ? 'bg-[#9e1f2e] text-[#fffdf9]'
                        : 'text-[#645b4e] hover:text-[#2c261f]'
                    }`}
                  >
                    Team Names
                  </button>
                  <button
                    type="button"
                    onClick={() => setScatterLabelMode('owner')}
                    className={`rounded-md px-2.5 py-1 font-medium transition ${
                      scatterLabelMode === 'owner'
                        ? 'bg-[#9e1f2e] text-[#fffdf9]'
                        : 'text-[#645b4e] hover:text-[#2c261f]'
                    }`}
                  >
                    Owners
                  </button>
                </div>
              </div>
            </div>

            <div className="mt-4 h-[310px] w-full min-w-0 overflow-hidden sm:h-[430px]">
              <ResponsiveContainer width="100%" height="100%">
                <ScatterChart
                  margin={
                    isMobile
                      ? { top: 20, right: 18, bottom: 26, left: 6 }
                      : { top: 28, right: 64, bottom: 26, left: 32 }
                  }
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#e6dcc8" />
                  <XAxis
                    type="number"
                    dataKey="total_yards"
                    name="Total Yards"
                    domain={xDomain}
                    stroke="#8c806d"
                    tick={{ fill: '#645b4e', fontSize: isMobile ? 10 : 11 }}
                    tickFormatter={(v: number) => `${(v / 1000).toFixed(1)}k`}
                    label={{
                      value: isMobile
                        ? 'Starter Total Yards'
                        : 'Starter Total Yards (Pass + Rush + Rec)',
                      position: 'insideBottom',
                      offset: -12,
                      fill: '#645b4e',
                      fontSize: isMobile ? 10 : 11,
                    }}
                  />
                  <YAxis
                    type="number"
                    dataKey="total_tds"
                    name="Total TDs"
                    width={isMobile ? 36 : 52}
                    domain={yDomain}
                    stroke="#8c806d"
                    tick={{ fill: '#645b4e', fontSize: isMobile ? 10 : 11 }}
                    label={
                      isMobile
                        ? undefined
                        : {
                            value: 'Starter Total Touchdowns',
                            angle: -90,
                            position: 'insideLeft',
                            fill: '#645b4e',
                            fontSize: 11,
                          }
                    }
                  />
                  <ZAxis range={[130, 130]} />
                  {trendSegment ? (
                    <ReferenceLine
                      segment={trendSegment}
                      stroke="#645b4e"
                      strokeWidth={2}
                      strokeDasharray="6 4"
                      ifOverflow="extendDomain"
                    />
                  ) : null}
                  <Tooltip
                    allowEscapeViewBox={{ x: false, y: false }}
                    cursor={{ strokeDasharray: '3 3', stroke: '#8c806d' }}
                    content={({ active, payload }) => {
                      if (!active || !payload || payload.length === 0) return null;
                      const row = payload[0].payload as (typeof enriched)[number];
                      if (!row || !('team_name' in row)) return null;
                      return (
                        <div className="rounded-xl border border-[#d6be88] bg-[#fffdf9]/95 text-[#1c1915] p-3 text-xs shadow-lg">
                          <div className="font-semibold text-[#1c1915]">{row.team_name}</div>
                          {row.owner ? (
                            <div className="mb-1.5 text-[#645b4e]">@{row.owner}</div>
                          ) : null}
                          <div className="space-y-0.5 font-mono">
                            <div>Total Yards: {formatValue(row.total_yards)}</div>
                            <div>Total TDs: {formatDecimal(row.total_tds, 0)}</div>
                            {row.expectedTds !== null ? (
                              <div className="text-[#645b4e]">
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
                    shape={renderLabeledScatterPoint}
                    onClick={(entry) => {
                      if (entry?.owner) onSelectTeam(String(entry.owner));
                    }}
                    isAnimationActive={false}
                  />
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
                  className="inline-flex items-center gap-1.5 text-[#3b352c] hover:text-[#1c1915]"
                >
                  <span
                    className="h-2.5 w-2.5 rounded-full"
                    style={{ backgroundColor: (row.owner && colorMap[row.owner]) || '#0284c7' }}
                  />
                  <span>{row.team_name}</span>
                </button>
              ))}
            </div>
          </section>

          {/* Yards/TDs Breakdown Table */}
          <YardsBreakdownTable
            rows={enriched}
            seasonLabel={seasonLabel}
            weeksLongLabel={
              isAllSeasons
                ? `${sleeperProduction[0].last_scored_week} Total Weeks`
                : `Weeks 1–${sleeperProduction[0].last_scored_week}`
            }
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
  seasonLabel,
  weeksLongLabel,
  onSelectTeam,
}: {
  rows: T[];
  seasonLabel: string;
  weeksLongLabel: string;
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
    <section className="rounded-2xl border border-[#dfd2b8] bg-[#fffdf9] p-5 shadow-sm shadow-[#3d2e17]/5">
      <h2 className="mb-3 font-serif text-lg font-semibold text-[#1c1915]">
        Starter Yards &amp; TDs Breakdown ({seasonLabel}, {weeksLongLabel})
      </h2>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[760px] text-left text-xs">
          <thead>
            <tr className="border-b border-[#e6dcc8] text-[11px] uppercase text-[#645b4e]">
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
              <th className="px-2 py-2 font-medium text-[#1c1915]">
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
              <th className="px-2 py-2 font-medium text-[#1c1915]">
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
          <tbody className="divide-y divide-[#ece3d1] font-mono">
            {sortedRows.map((r) => (
              <tr
                key={r.roster_id}
                onClick={() => r.owner && onSelectTeam(r.owner)}
                className="cursor-pointer transition hover:bg-[#f5efe2]"
              >
                <td className="py-2.5 pr-3 font-sans">
                  <div className="font-medium text-[#1c1915]">{r.team_name}</div>
                  {r.owner ? <div className="text-[11px] text-[#645b4e]">@{r.owner}</div> : null}
                </td>
                <td className="px-2 py-2.5 text-right text-[#3b352c]">
                  {formatValue(r.pass_yards)}
                </td>
                <td className="px-2 py-2.5 text-right text-[#3b352c]">
                  {formatValue(r.rush_yards)}
                </td>
                <td className="px-2 py-2.5 text-right text-[#3b352c]">
                  {formatValue(r.rec_yards)}
                </td>
                <td className="px-2 py-2.5 text-right font-semibold text-[#1c1915]">
                  {formatValue(r.total_yards)}
                </td>
                <td className="px-2 py-2.5 text-right text-[#3b352c]">
                  {formatDecimal(r.pass_tds, 0)}
                </td>
                <td className="px-2 py-2.5 text-right text-[#3b352c]">
                  {formatDecimal(r.rush_tds, 0)}
                </td>
                <td className="px-2 py-2.5 text-right text-[#3b352c]">
                  {formatDecimal(r.rec_tds, 0)}
                </td>
                <td className="px-2 py-2.5 text-right font-semibold text-[#1c1915]">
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

const FIXED_POSITIONS: ReadonlyArray<'QB' | 'RB' | 'WR' | 'TE'> = ['QB', 'RB', 'WR', 'TE'];

function AnimatedStackedPositionChart({
  sortedTeams,
  mode,
  stackedPosOrder,
  activeSortKey,
  activeOwner,
  onSelectOwner,
  onSortPosition,
  isMobile,
}: {
  sortedTeams: TeamPositionProductionSummary[];
  mode: PosChartMode;
  stackedPosOrder: Array<'QB' | 'RB' | 'WR' | 'TE'>;
  activeSortKey: 'owner' | 'QB' | 'RB' | 'WR' | 'TE' | 'total';
  activeOwner: string;
  onSelectOwner: (owner: string) => void;
  onSortPosition: (pos: 'QB' | 'RB' | 'WR' | 'TE') => void;
  isMobile: boolean;
}) {
  const [hoveredOwner, setHoveredOwner] = useState<string | null>(null);

  // Keep DOM order stable by roster_id/owner so browsers smoothly transition translateY on every sort
  const stableTeams = useMemo(
    () =>
      [...sortedTeams].sort(
        (a, b) => a.roster_id - b.roster_id || a.owner.localeCompare(b.owner)
      ),
    [sortedTeams]
  );

  const rankByOwner = useMemo(() => {
    const map = new Map<string, number>();
    sortedTeams.forEach((t, idx) => map.set(t.owner, idx));
    return map;
  }, [sortedTeams]);

  const xMax = useMemo(() => {
    if (mode === 'share') return 100;
    const rawMax = sortedTeams.reduce((m, t) => Math.max(m, t.total), 0);
    if (rawMax <= 0) return 1000;
    const step = rawMax > 3000 ? 500 : 250;
    return Math.ceil(rawMax / step) * step;
  }, [sortedTeams, mode]);

  const ticks = useMemo(() => [0, 0.25, 0.5, 0.75, 1].map((f) => f * xMax), [xMax]);

  const rowHeight = isMobile ? 28 : 30;
  const chartHeight = Math.max(1, sortedTeams.length) * rowHeight;

  const hoveredTeam = hoveredOwner
    ? sortedTeams.find((t) => t.owner === hoveredOwner) ?? null
    : null;
  const hoveredRank = hoveredTeam ? rankByOwner.get(hoveredTeam.owner) ?? 0 : 0;

  return (
    <div className="flex min-w-0 flex-col justify-between select-none">
      <div className="relative pt-1">
        {/* Plot Area */}
        <div className="relative" style={{ height: `${chartHeight}px` }}>
          {/* Vertical Gridlines aligned to the bar track */}
          <div
            aria-hidden="true"
            className={`pointer-events-none absolute inset-y-0 right-2 ${
              isMobile ? 'left-[78px]' : 'left-[108px]'
            }`}
          >
            {ticks.map((tick, idx) => (
              <div
                key={idx}
                className="absolute inset-y-0 border-l border-dashed border-[#e6dcc8]"
                style={{ left: `${(tick / xMax) * 100}%` }}
              />
            ))}
          </div>

          {/* Smoothly Gliding Team Rows */}
          {stableTeams.map((team) => {
            const rankIdx = rankByOwner.get(team.owner) ?? 0;
            const isSelected = activeOwner === team.owner;
            const isHovered = hoveredOwner === team.owner;

            // Compute left & width percentage for each segment based on stackedPosOrder
            const segLayout = new Map<
              'QB' | 'RB' | 'WR' | 'TE',
              { left: number; width: number; orderIdx: number }
            >();
            let cursorPct = 0;
            stackedPosOrder.forEach((pos, orderIdx) => {
              const rawVal =
                mode === 'share'
                  ? pos === 'QB'
                    ? team.qbPct
                    : pos === 'RB'
                      ? team.rbPct
                      : pos === 'WR'
                        ? team.wrPct
                        : team.tePct
                  : team[pos];
              const wPct = xMax > 0 ? Math.max(0, (rawVal / xMax) * 100) : 0;
              segLayout.set(pos, { left: cursorPct, width: wPct, orderIdx });
              cursorPct += wPct;
            });

            return (
              <button
                key={team.owner}
                type="button"
                onClick={() => onSelectOwner(team.owner)}
                onMouseEnter={() => setHoveredOwner(team.owner)}
                onMouseLeave={() => setHoveredOwner((cur) => (cur === team.owner ? null : cur))}
                onFocus={() => setHoveredOwner(team.owner)}
                onBlur={() => setHoveredOwner((cur) => (cur === team.owner ? null : cur))}
                style={{
                  height: `${rowHeight}px`,
                  transform: `translateY(${rankIdx * rowHeight}px)`,
                  transition: 'transform 460ms cubic-bezier(0.22, 1, 0.36, 1)',
                }}
                className={`absolute inset-x-0 top-0 flex w-full items-center gap-2 rounded-md pr-2 text-left ${
                  isSelected
                    ? 'bg-amber-50/70'
                    : isHovered
                      ? 'bg-[#f6efe2]/70'
                      : 'hover:bg-[#f6efe2]/60'
                }`}
              >
                <span
                  className={`shrink-0 truncate text-right font-sans ${
                    isMobile ? 'w-[70px] text-[10px]' : 'w-[100px] text-[11px]'
                  } ${isSelected ? 'font-bold text-[#9e1f2e]' : 'font-medium text-[#2c261f]'}`}
                  title={team.owner}
                >
                  {isMobile ? truncateChartLabel(team.owner, 10) : team.owner}
                </span>

                {/* Stacked Bar Track */}
                <div className="relative h-5 flex-1">
                  {FIXED_POSITIONS.map((pos) => {
                    const box = segLayout.get(pos) ?? { left: 0, width: 0, orderIdx: 0 };
                    const isFirst = box.orderIdx === 0;
                    const isLast = box.orderIdx === stackedPosOrder.length - 1;
                    const isSortedPos = activeSortKey === pos;
                    return (
                      <div
                        key={pos}
                        style={{
                          left: `${box.left}%`,
                          width: `${box.width}%`,
                          backgroundColor: POSITION_COLORS[pos],
                          transition:
                            'left 440ms cubic-bezier(0.22, 1, 0.36, 1), width 440ms cubic-bezier(0.22, 1, 0.36, 1), opacity 250ms ease',
                        }}
                        className={`absolute inset-y-0 ${
                          isFirst && isLast
                            ? 'rounded'
                            : isFirst
                              ? 'rounded-l-[3px]'
                              : isLast
                                ? 'rounded-r-[4px]'
                                : ''
                        } ${
                          activeSortKey === 'QB' ||
                          activeSortKey === 'RB' ||
                          activeSortKey === 'WR' ||
                          activeSortKey === 'TE'
                            ? isSortedPos
                              ? 'opacity-100 ring-1 ring-inset ring-white/40'
                              : 'opacity-80'
                            : 'opacity-95'
                        }`}
                      />
                    );
                  })}
                </div>
              </button>
            );
          })}

          {/* Smooth Floating Parchment Tooltip */}
          {hoveredTeam ? (
            <div
              className="pointer-events-none absolute right-2 z-20 w-48 rounded-xl border border-[#d6be88] bg-[#fffdf9]/98 px-3 py-2 text-[11px] shadow-lg shadow-[#3d2e17]/15 backdrop-blur-xs"
              style={{
                top:
                  hoveredRank > sortedTeams.length / 2
                    ? Math.max(4, hoveredRank * rowHeight - 118)
                    : Math.min(chartHeight - 110, (hoveredRank + 1) * rowHeight + 4),
              }}
            >
              <div className="truncate font-semibold text-[#1c1915]">{hoveredTeam.owner}</div>
              <div className="mb-1.5 truncate text-[10px] text-[#787062]">
                {hoveredTeam.team_name}
              </div>
              <div className="space-y-0.5 font-mono">
                {stackedPosOrder.map((pos) => {
                  const pts = hoveredTeam[pos];
                  const pct =
                    pos === 'QB'
                      ? hoveredTeam.qbPct
                      : pos === 'RB'
                        ? hoveredTeam.rbPct
                        : pos === 'WR'
                          ? hoveredTeam.wrPct
                          : hoveredTeam.tePct;
                  return (
                    <div key={pos} className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-[#3b352c]">
                        <span
                          className="h-2 w-2 rounded-full"
                          style={{ backgroundColor: POSITION_COLORS[pos] }}
                        />
                        {pos}
                      </span>
                      <span className="font-semibold text-[#1c1915]">
                        {mode === 'share'
                          ? `${pct.toFixed(1)}%`
                          : `${pts.toFixed(1)} pts`}
                      </span>
                    </div>
                  );
                })}
                <div className="mt-1 flex items-center justify-between border-t border-[#ece3d1] pt-1 font-bold text-[#1c1915]">
                  <span>Total</span>
                  <span>{hoveredTeam.total.toFixed(1)} pts</span>
                </div>
              </div>
            </div>
          ) : null}
        </div>

        {/* X-Axis Tick Labels */}
        <div
          className={`relative mt-1.5 h-4 border-t border-[#d7c9ae] ${
            isMobile ? 'ml-[78px] mr-2' : 'ml-[108px] mr-2'
          }`}
        >
          {ticks.map((tick, idx) => (
            <span
              key={idx}
              style={{ left: `${(tick / xMax) * 100}%` }}
              className={`absolute top-1 font-mono text-[10px] text-[#645b4e] ${
                idx === 0
                  ? 'translate-x-0'
                  : idx === ticks.length - 1
                    ? '-translate-x-full'
                    : '-translate-x-1/2'
              }`}
            >
              {mode === 'share' ? `${tick.toFixed(0)}%` : formatValue(tick)}
            </span>
          ))}
        </div>
      </div>

      {/* Interactive Position Legend (click to sort & re-baseline!) */}
      <div className="mt-3 flex flex-wrap items-center justify-center gap-2 text-[11px]">
        {stackedPosOrder.map((pos) => {
          const isSorted = activeSortKey === pos;
          return (
            <button
              key={pos}
              type="button"
              onClick={() => onSortPosition(pos)}
              title={`Sort by ${pos}`}
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 font-semibold transition ${
                isSorted
                  ? 'border-[#1c1915] bg-[#1c1915] text-[#fffdf9] shadow-2xs'
                  : 'border-[#e6dcc8] bg-[#faf6ee] text-[#3b352c] hover:border-[#c8b288]'
              }`}
            >
              <span
                className="h-2.5 w-2.5 rounded-sm"
                style={{ backgroundColor: POSITION_COLORS[pos] }}
              />
              <span>{pos}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
