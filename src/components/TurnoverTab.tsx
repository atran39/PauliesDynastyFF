'use client';

import { useCallback, useMemo } from 'react';
import { usePersistedOwnerSet, usePersistedState } from '@/lib/usePersistedState';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
  ZAxis,
} from 'recharts';
import { Anchor, ArrowRight, Flame, RefreshCw, Shield, Ship } from 'lucide-react';
import { PositionBadge } from './PositionBadge';
import { SortHeader, useTableSort } from './SortableTable';
import { TeamLineFilterBar } from './TeamLineFilterBar';
import { classifyShipArchetype, type ShipArchetype } from '@/lib/analytics';
import { buildOwnerColorMap } from '@/lib/colors';
import {
  deltaColorClass,
  formatDelta,
  formatFullDate,
  formatShortDate,
  formatValue,
} from '@/lib/format';
import { truncateChartLabel, useIsMobile } from '@/lib/useIsMobile';
import { useNavigateToTeam } from '@/lib/useTeamNavigation';
import type {
  RosterTurnoverPayload,
  TeamTurnoverSummary,
  TurnoverPlayerItem,
} from '@/lib/types';

interface TurnoverTabProps {
  rosterTurnover: RosterTurnoverPayload;
  owners: string[];
  colorMap?: Record<string, string>;
  selectedSeason?: number | 'all';
  onSelectTeam?: (owner: string) => void;
}

type BaselineScope = 'allTime' | 'season';
type BarMetricMode = 'raw_vs_prod' | 'new_timber_prod' | 'value_replaced';
type TrajectoryMetric = 'rawReplaced' | 'prodReplaced' | 'valueReplaced';
type TurnoverSortKey =
  | 'owner'
  | 'archetype'
  | 'survivingOriginalCount'
  | 'rawReplacedPct'
  | 'startersReplacedPct'
  | 'originalProductionReplacedPct'
  | 'currentProductionNewSharePct'
  | 'originalValueReplacedPct';

const ARCHETYPE_STYLES: Record<ShipArchetype['id'], string> = {
  brand_new_ship: 'border-rose-300 bg-rose-50 text-rose-800',
  engine_swap: 'border-violet-300 bg-violet-50 text-violet-800',
  deck_churn: 'border-amber-300 bg-amber-50 text-amber-800',
  heavy_rebuild: 'border-orange-300 bg-orange-50 text-orange-800',
  original_crew: 'border-emerald-300 bg-emerald-50 text-emerald-800',
};

function renderTurnoverScatterPoint(props: unknown) {
  const { cx, cy, payload } = props as {
    cx?: number;
    cy?: number;
    payload?: { owner?: string; fillColor?: string; compact?: boolean };
  };
  if (typeof cx !== 'number' || typeof cy !== 'number' || !payload) return <g />;
  const compact = Boolean(payload.compact);
  const label = compact
    ? truncateChartLabel(payload.owner || '', 9)
    : payload.owner || '';
  return (
    <g className="cursor-pointer">
      <circle
        cx={cx}
        cy={cy}
        r={compact ? 5 : 6.5}
        fill={payload.fillColor || '#9e1f2e'}
        stroke="#fffdf9"
        strokeWidth={1.75}
      />
      <text
        x={cx}
        y={cy - (compact ? 9 : 11)}
        textAnchor="middle"
        fill="#1c1915"
        fontSize={compact ? 9 : 10.5}
        fontWeight={600}
        stroke="#fffdf9"
        strokeWidth={3.5}
        paintOrder="stroke"
      >
        {label}
      </text>
    </g>
  );
}

export function TurnoverTab({
  rosterTurnover,
  owners,
  colorMap: colorMapProp,
  selectedSeason,
  onSelectTeam: onSelectTeamProp,
}: TurnoverTabProps) {
  const navigateToTeam = useNavigateToTeam(selectedSeason);
  const onSelectTeam = onSelectTeamProp ?? navigateToTeam;
  const isMobile = useIsMobile();
  const colorMap = useMemo(
    () => colorMapProp ?? buildOwnerColorMap(owners),
    [colorMapProp, owners]
  );
  const baselineScope: BaselineScope =
    selectedSeason === 'all'
      ? rosterTurnover.allTime
        ? 'allTime'
        : 'season'
      : rosterTurnover.season
        ? 'season'
        : 'allTime';
  const [barMetric, setBarMetric] = usePersistedState<BarMetricMode>(
    'turnover:barMetric',
    'raw_vs_prod'
  );
  const [trajMetric, setTrajMetric] = usePersistedState<TrajectoryMetric>(
    'turnover:trajMetric',
    'rawReplaced'
  );
  const [selectedTrajOwners, setSelectedTrajOwners] = usePersistedOwnerSet(
    'turnover:selectedTrajOwners',
    owners
  );

  const report =
    baselineScope === 'allTime'
      ? rosterTurnover.allTime ?? rosterTurnover.season
      : rosterTurnover.season ?? rosterTurnover.allTime;

  const teams = useMemo(() => report?.teams ?? [], [report]);

  const [spotlightOwner, setSpotlightOwner] = usePersistedState<string>(
    'turnover:spotlightOwner',
    teams[0]?.owner ?? ''
  );
  const activeOwner = useMemo(() => {
    if (teams.some((t) => t.owner === spotlightOwner)) return spotlightOwner;
    return teams[0]?.owner ?? '';
  }, [teams, spotlightOwner]);

  const activeTeam = useMemo(
    () => teams.find((t) => t.owner === activeOwner) ?? null,
    [teams, activeOwner]
  );

  const getSortVal = useCallback((t: TeamTurnoverSummary, key: TurnoverSortKey) => {
    if (key === 'archetype') {
      return classifyShipArchetype(t.rawReplacedPct, t.originalProductionReplacedPct).label;
    }
    return t[key];
  }, []);

  const {
    sortedRows: sortedTeams,
    sortKey,
    sortDir,
    toggleSort,
  } = useTableSort<TeamTurnoverSummary, TurnoverSortKey>(
    teams,
    'rawReplacedPct',
    'desc',
    getSortVal,
    ['owner', 'archetype']
  );

  const highlights = useMemo(() => {
    if (teams.length === 0) return null;
    const mostReplacedRaw = [...teams].sort((a, b) => b.rawReplacedPct - a.rawReplacedPct)[0];
    const mostReplacedProd = [...teams].sort(
      (a, b) => b.originalProductionReplacedPct - a.originalProductionReplacedPct
    )[0];
    const mostLoyal = [...teams].sort((a, b) => a.rawReplacedPct - b.rawReplacedPct)[0];
    const avgRaw = teams.reduce((s, t) => s + t.rawReplacedPct, 0) / teams.length;
    const avgProd =
      teams.reduce((s, t) => s + t.originalProductionReplacedPct, 0) / teams.length;
    return { mostReplacedRaw, mostReplacedProd, mostLoyal, avgRaw, avgProd };
  }, [teams]);

  const barData = useMemo(() => {
    const ordered = [...teams].sort((a, b) => {
      if (barMetric === 'new_timber_prod') {
        return b.currentProductionNewSharePct - a.currentProductionNewSharePct;
      }
      if (barMetric === 'value_replaced') {
        return b.originalValueReplacedPct - a.originalValueReplacedPct;
      }
      return b.rawReplacedPct - a.rawReplacedPct;
    });

    return ordered.map((t) => ({
      owner: t.owner,
      'Raw Players Replaced %': t.rawReplacedPct,
      'Original Production Replaced %': t.originalProductionReplacedPct,
      'New-Timber Scoring Share %': t.currentProductionNewSharePct,
      'Original Value Replaced %': t.originalValueReplacedPct,
    }));
  }, [teams, barMetric]);

  const scatterData = useMemo(
    () =>
      teams.map((t) => ({
        ...t,
        fillColor: colorMap[t.owner] || '#9e1f2e',
        compact: isMobile,
      })),
    [teams, colorMap, isMobile]
  );

  const trajectoryChartData = useMemo(() => {
    if (!report) return [];
    return report.trajectory.map((pt) => ({
      date: pt.date,
      ...pt[trajMetric],
    }));
  }, [report, trajMetric]);

  const visibleTrajOwners = useMemo(
    () => owners.filter((o) => selectedTrajOwners.has(o)),
    [owners, selectedTrajOwners]
  );

  const teamNameByOwner = useMemo(
    () => Object.fromEntries(teams.map((t) => [t.owner, t.teamName])),
    [teams]
  );

  if (!report || teams.length === 0) {
    return (
      <div className="rounded-2xl border border-[#dfd2b8] bg-[#fffdf9] p-10 text-center text-sm text-[#645b4e] shadow-sm shadow-[#3d2e17]/5">
        Not enough multi-date roster snapshots to compute Ship of Theseus turnover yet.
      </div>
    );
  }

  const activeArchetype = activeTeam
    ? classifyShipArchetype(
        activeTeam.rawReplacedPct,
        activeTeam.originalProductionReplacedPct
      )
    : null;

  return (
    <div className="space-y-6">
      {/* Ship of Theseus Explainer Banner & Baseline Switcher */}
      <section className="rounded-2xl border border-[#d6be88] bg-gradient-to-br from-[#fffdf9] via-[#faf4e8] to-[#f8eaec] p-5 shadow-sm shadow-[#3d2e17]/5">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="space-y-1">
            <div className="flex items-center gap-2 font-serif text-base font-bold text-[#1c1915]">
              <Ship className="h-4 w-4 text-[#9e1f2e]" />
              <span>The Ship of Theseus — Roster Turnover Index</span>
            </div>
            <p className="max-w-3xl text-xs leading-relaxed text-[#3b352c]">
              If you replace every player on your original roster one by one, is it still the same
              team? Measuring from{' '}
              <strong className="text-[#1c1915]">{formatFullDate(report.baselineDate)}</strong> to{' '}
              <strong className="text-[#1c1915]">{formatFullDate(report.latestDate)}</strong>{' '}
              (players only, excluding draft picks):{' '}
              <span className="font-semibold text-[#9e1f2e]">Raw Players Replaced</span> tracks
              how many Day-1 roster spots have left (strict continuous ownership — once a plank
              leaves, it stays replaced even if re-acquired later), while{' '}
              <span className="font-semibold text-sky-700">Original Production Replaced</span>{' '}
              weights every player by their {report.baselineSeason} starter fantasy points so moving
              high-performing stars counts far more than churning bench depth.
            </p>
          </div>

          <div className="shrink-0 rounded-xl border border-[#d7c9ae] bg-[#fffdf9] px-3 py-1.5 text-xs font-semibold text-[#4f4638]">
            {baselineScope === 'allTime'
              ? `All Seasons · ${formatShortDate(report.baselineDate)} – ${formatShortDate(report.latestDate)}`
              : `${report.baselineSeason} Season · ${formatShortDate(report.baselineDate)} – ${formatShortDate(report.latestDate)}`}
          </div>
        </div>
      </section>

      {/* Highlight KPI Cards */}
      {highlights ? (
        <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <button
            type="button"
            onClick={() => setSpotlightOwner(highlights.mostReplacedRaw.owner)}
            className="rounded-2xl border border-[#dfd2b8] bg-[#fffdf9] p-4 text-left shadow-sm shadow-[#3d2e17]/5 transition hover:border-[#b89b67]"
          >
            <div className="flex items-center justify-between text-xs text-[#645b4e]">
              <span>Closest to New Ship</span>
              <Ship className="h-4 w-4 text-[#9e1f2e]" />
            </div>
            <div className="mt-1.5 font-mono text-2xl font-bold text-[#9e1f2e]">
              {highlights.mostReplacedRaw.rawReplacedPct.toFixed(1)}%
            </div>
            <div className="mt-0.5 text-sm font-semibold text-[#1c1915]">
              {highlights.mostReplacedRaw.owner}
            </div>
            <div className="text-[11px] text-[#787062]">
              Only {highlights.mostReplacedRaw.survivingOriginalCount} of{' '}
              {highlights.mostReplacedRaw.originalCount} original players left
            </div>
          </button>

          <button
            type="button"
            onClick={() => setSpotlightOwner(highlights.mostReplacedProd.owner)}
            className="rounded-2xl border border-[#dfd2b8] bg-[#fffdf9] p-4 text-left shadow-sm shadow-[#3d2e17]/5 transition hover:border-[#b89b67]"
          >
            <div className="flex items-center justify-between text-xs text-[#645b4e]">
              <span>Biggest Production Overhaul</span>
              <Flame className="h-4 w-4 text-sky-700" />
            </div>
            <div className="mt-1.5 font-mono text-2xl font-bold text-sky-700">
              {highlights.mostReplacedProd.originalProductionReplacedPct.toFixed(1)}%
            </div>
            <div className="mt-0.5 text-sm font-semibold text-[#1c1915]">
              {highlights.mostReplacedProd.owner}
            </div>
            <div className="text-[11px] text-[#787062]">
              {highlights.mostReplacedProd.departedOriginalPoints.toFixed(0)} of{' '}
              {highlights.mostReplacedProd.baselineSeasonTotalPoints.toFixed(0)}{' '}
              {report.baselineSeason} starter pts moved
            </div>
          </button>

          <button
            type="button"
            onClick={() => setSpotlightOwner(highlights.mostLoyal.owner)}
            className="rounded-2xl border border-[#dfd2b8] bg-[#fffdf9] p-4 text-left shadow-sm shadow-[#3d2e17]/5 transition hover:border-[#b89b67]"
          >
            <div className="flex items-center justify-between text-xs text-[#645b4e]">
              <span>Most Original Crew</span>
              <Anchor className="h-4 w-4 text-[#146c43]" />
            </div>
            <div className="mt-1.5 font-mono text-2xl font-bold text-[#146c43]">
              {(100 - highlights.mostLoyal.rawReplacedPct).toFixed(1)}%
            </div>
            <div className="mt-0.5 text-sm font-semibold text-[#1c1915]">
              {highlights.mostLoyal.owner}
            </div>
            <div className="text-[11px] text-[#787062]">
              Kept {highlights.mostLoyal.survivingOriginalCount} of{' '}
              {highlights.mostLoyal.originalCount} Day-1 players
            </div>
          </button>

          <div className="rounded-2xl border border-[#dfd2b8] bg-[#fffdf9] p-4 shadow-sm shadow-[#3d2e17]/5">
            <div className="flex items-center justify-between text-xs text-[#645b4e]">
              <span>League Average Replaced</span>
              <RefreshCw className="h-4 w-4 text-amber-700" />
            </div>
            <div className="mt-1.5 font-mono text-2xl font-bold text-[#1c1915]">
              {highlights.avgRaw.toFixed(1)}%
            </div>
            <div className="mt-0.5 text-sm font-semibold text-[#3b352c]">
              {highlights.avgProd.toFixed(1)}% Production
            </div>
            <div className="text-[11px] text-[#787062]">
              Across {report.checkpointCount} snapshots since {formatShortDate(report.baselineDate)}
            </div>
          </div>
        </section>
      ) : null}

      {/* Race Bars + Raw vs. Production Scatter Quadrant */}
      <div className="grid gap-6 xl:grid-cols-2">
        <section className="min-w-0 rounded-2xl border border-[#dfd2b8] bg-[#fffdf9] p-3.5 shadow-sm shadow-[#3d2e17]/5 sm:p-5">
          <div className="mb-4 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="font-serif text-lg font-semibold text-[#1c1915]">
                Race to 100% — Ship of Theseus Leaderboard
              </h2>
              <p className="text-xs text-[#645b4e]">
                {barMetric === 'raw_vs_prod'
                  ? `Raw Day-1 players replaced vs. ${report.baselineSeason} starter production replaced`
                  : barMetric === 'new_timber_prod'
                  ? `Share of ${report.currentSeason} starter fantasy points scored by non-original players`
                  : 'Share of Day-1 dynasty value belonging to players no longer on the roster'}
              </p>
            </div>
            <div className="inline-flex shrink-0 self-center rounded-lg border border-[#dfd2b8] bg-[#f4ede0] p-0.5 text-[11px] sm:self-auto">
              {(
                [
                  { id: 'raw_vs_prod', label: 'Raw vs Prod' },
                  { id: 'new_timber_prod', label: `${report.currentSeason} New Pts` },
                  { id: 'value_replaced', label: 'Orig Value' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setBarMetric(opt.id)}
                  className={`rounded-md px-2 py-1 font-medium transition ${
                    barMetric === opt.id
                      ? 'bg-[#9e1f2e] text-[#fffdf9]'
                      : 'text-[#645b4e] hover:text-[#1c1915]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="h-[320px] w-full min-w-0 overflow-hidden sm:h-[380px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={barData}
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
                  domain={[0, 100]}
                  stroke="#8c806d"
                  tick={{ fill: '#645b4e', fontSize: isMobile ? 10 : 11 }}
                  tickFormatter={(v: number) => `${v}%`}
                />
                <YAxis
                  type="category"
                  dataKey="owner"
                  width={isMobile ? 74 : 100}
                  stroke="#8c806d"
                  tick={{ fill: '#2c261f', fontSize: isMobile ? 10 : 11 }}
                  tickFormatter={(v) => (isMobile ? truncateChartLabel(String(v), 10) : String(v))}
                />
                <ReferenceLine x={50} stroke="#c8b28a" strokeDasharray="4 4" />
                <ReferenceLine x={100} stroke="#9e1f2e" strokeDasharray="3 3" />
                <Tooltip
                  allowEscapeViewBox={{ x: false, y: false }}
                  contentStyle={{
                    backgroundColor: '#fffdf9',
                    borderColor: '#d6be88',
                    color: '#1c1915',
                    borderRadius: '0.75rem',
                    fontSize: '12px',
                  }}
                  formatter={(v: number) => `${Number(v).toFixed(1)}%`}
                />
                {barMetric === 'raw_vs_prod' ? (
                  <Legend wrapperStyle={{ fontSize: isMobile ? '11px' : '12px' }} />
                ) : null}
                {barMetric === 'raw_vs_prod' ? (
                  <Bar
                    dataKey="Raw Players Replaced %"
                    fill="#9e1f2e"
                    radius={[0, 3, 3, 0]}
                    isAnimationActive={false}
                  />
                ) : null}
                {barMetric === 'raw_vs_prod' ? (
                  <Bar
                    dataKey="Original Production Replaced %"
                    fill="#0284c7"
                    radius={[0, 3, 3, 0]}
                    isAnimationActive={false}
                  />
                ) : null}
                {barMetric === 'new_timber_prod' ? (
                  <Bar
                    dataKey="New-Timber Scoring Share %"
                    fill="#0284c7"
                    radius={[0, 4, 4, 0]}
                    isAnimationActive={false}
                  />
                ) : null}
                {barMetric === 'value_replaced' ? (
                  <Bar
                    dataKey="Original Value Replaced %"
                    fill="#b45309"
                    radius={[0, 4, 4, 0]}
                    isAnimationActive={false}
                  />
                ) : null}
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>

        {/* Raw vs Production Turnover Scatter Quadrant */}
        <section className="min-w-0 rounded-2xl border border-[#dfd2b8] bg-[#fffdf9] p-3.5 shadow-sm shadow-[#3d2e17]/5 sm:p-5">
          <div className="mb-3">
            <h2 className="font-serif text-lg font-semibold text-[#1c1915]">
              Bench Churn vs. Core Engine Swap
            </h2>
            <p className="text-xs text-[#645b4e]">
              Above diagonal: replaced high-performing starters faster than roster count · Below
              diagonal: churned bench while keeping top scorers · Click any dot to inspect
            </p>
          </div>

          <div className="h-[300px] w-full min-w-0 overflow-hidden sm:h-[380px]">
            <ResponsiveContainer width="100%" height="100%">
              <ScatterChart
                margin={
                  isMobile
                    ? { top: 20, right: 18, bottom: 24, left: 4 }
                    : { top: 24, right: 44, bottom: 24, left: 20 }
                }
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#e6dcc8" />
                <XAxis
                  type="number"
                  dataKey="rawReplacedPct"
                  name="Raw Players Replaced"
                  domain={[0, 100]}
                  stroke="#8c806d"
                  tick={{ fill: '#645b4e', fontSize: isMobile ? 10 : 11 }}
                  tickFormatter={(v: number) => `${v}%`}
                  label={{
                    value: isMobile
                      ? 'Raw Players Replaced (%)'
                      : 'Raw Original Players Replaced (%)',
                    position: 'insideBottom',
                    offset: -12,
                    fill: '#645b4e',
                    fontSize: isMobile ? 10 : 11,
                  }}
                />
                <YAxis
                  type="number"
                  dataKey="originalProductionReplacedPct"
                  name="Production Replaced"
                  width={isMobile ? 38 : 52}
                  domain={[0, 100]}
                  stroke="#8c806d"
                  tick={{ fill: '#645b4e', fontSize: isMobile ? 10 : 11 }}
                  tickFormatter={(v: number) => `${v}%`}
                  label={
                    isMobile
                      ? undefined
                      : {
                          value: `${report.baselineSeason} Starter Production Replaced (%)`,
                          angle: -90,
                          position: 'insideLeft',
                          fill: '#645b4e',
                          fontSize: 11,
                        }
                  }
                />
                <ZAxis range={[130, 130]} />
                <ReferenceLine
                  segment={[
                    { x: 0, y: 0 },
                    { x: 100, y: 100 },
                  ]}
                  stroke="#8c806d"
                  strokeDasharray="5 4"
                />
                <ReferenceLine x={50} stroke="#dfd2b8" strokeDasharray="3 3" />
                <ReferenceLine y={50} stroke="#dfd2b8" strokeDasharray="3 3" />
                <Tooltip
                  allowEscapeViewBox={{ x: false, y: false }}
                  cursor={{ strokeDasharray: '3 3', stroke: '#8c806d' }}
                  content={({ active, payload }) => {
                    if (!active || !payload || payload.length === 0) return null;
                    const t = payload[0].payload as TeamTurnoverSummary;
                    const arch = classifyShipArchetype(
                      t.rawReplacedPct,
                      t.originalProductionReplacedPct
                    );
                    return (
                      <div className="rounded-xl border border-[#d6be88] bg-[#fffdf9]/95 p-3 text-xs text-[#1c1915] shadow-lg">
                        <div className="font-semibold">{t.teamName}</div>
                        <div className="mb-1.5 text-[#645b4e]">
                          @{t.owner} · {arch.label}
                        </div>
                        <div className="space-y-0.5 font-mono">
                          <div>
                            Raw Replaced: <strong>{t.rawReplacedPct.toFixed(1)}%</strong> (
                            {t.departedOriginalCount}/{t.originalCount})
                          </div>
                          <div>
                            {report.baselineSeason} Prod Replaced:{' '}
                            <strong>{t.originalProductionReplacedPct.toFixed(1)}%</strong>
                          </div>
                          <div>
                            {report.currentSeason} New-Timber Pts:{' '}
                            <strong>{t.currentProductionNewSharePct.toFixed(1)}%</strong>
                          </div>
                          <div>
                            Orig Value Replaced:{' '}
                            <strong>{t.originalValueReplacedPct.toFixed(1)}%</strong>
                          </div>
                        </div>
                      </div>
                    );
                  }}
                />
                <Scatter
                  data={scatterData}
                  shape={renderTurnoverScatterPoint}
                  onClick={(entry) => {
                    if (entry?.owner) setSpotlightOwner(String(entry.owner));
                  }}
                  isAnimationActive={false}
                />
              </ScatterChart>
            </ResponsiveContainer>
          </div>
        </section>
      </div>

      {/* Turnover Trajectory Over Time */}
      <section className="min-w-0 rounded-2xl border border-[#dfd2b8] bg-[#fffdf9] p-3.5 shadow-sm shadow-[#3d2e17]/5 sm:p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="font-serif text-lg font-semibold text-[#1c1915]">
              Turnover Trajectory Over Time (0% → 100% Ship Replacement)
            </h2>
            <p className="text-xs text-[#645b4e]">
              Watch each team replace planks from {formatFullDate(report.baselineDate)} through{' '}
              {formatFullDate(report.latestDate)}
            </p>
          </div>
          <div className="inline-flex self-center rounded-lg border border-[#dfd2b8] bg-[#f4ede0] p-0.5 text-xs sm:self-auto">
            {(
              [
                { id: 'rawReplaced', label: 'Raw Players %' },
                { id: 'prodReplaced', label: 'Production %' },
                { id: 'valueReplaced', label: 'Dynasty Value %' },
              ] as const
            ).map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => setTrajMetric(m.id)}
                className={`rounded-md px-2.5 py-1 font-medium transition ${
                  trajMetric === m.id
                    ? 'bg-[#9e1f2e] text-[#fffdf9]'
                    : 'text-[#645b4e] hover:text-[#1c1915]'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>
        </div>

        <div className="mt-4 h-[270px] w-full min-w-0 overflow-hidden sm:h-[340px]">
          {visibleTrajOwners.length === 0 ? (
            <div className="flex h-full items-center justify-center rounded-xl border border-dashed border-[#dfd2b8] bg-[#faf6ee]/60 text-xs text-[#645b4e]">
              No teams selected — pick one or more teams below, or click <strong className="mx-1">All</strong>.
            </div>
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <LineChart
                data={trajectoryChartData}
                margin={
                  isMobile
                    ? { top: 8, right: 8, left: 0, bottom: 4 }
                    : { top: 10, right: 20, left: 4, bottom: 8 }
                }
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#e6dcc8" />
                <XAxis
                  dataKey="date"
                  tickFormatter={formatShortDate}
                  stroke="#8c806d"
                  tick={{ fill: '#645b4e', fontSize: isMobile ? 10 : 11 }}
                  minTickGap={isMobile ? 40 : 28}
                />
                <YAxis
                  width={isMobile ? 38 : 48}
                  domain={[0, 100]}
                  stroke="#8c806d"
                  tick={{ fill: '#645b4e', fontSize: isMobile ? 10 : 11 }}
                  tickFormatter={(v: number) => `${v}%`}
                />
                <ReferenceLine y={50} stroke="#c8b28a" strokeDasharray="4 4" />
                <Tooltip
                  allowEscapeViewBox={{ x: false, y: false }}
                  wrapperStyle={{ maxWidth: '85vw', zIndex: 20 }}
                  content={({ active, payload, label }) => {
                    if (!active || !payload || payload.length === 0) return null;
                    const sorted = [...payload].sort(
                      (a, b) => Number(b.value ?? 0) - Number(a.value ?? 0)
                    );
                    return (
                      <div className="max-w-[240px] rounded-xl border border-[#d6be88] bg-[#fffdf9]/95 p-2.5 text-[#1c1915] shadow-lg backdrop-blur sm:max-w-none sm:p-3">
                        <div className="mb-2 border-b border-[#e6dcc8] pb-1.5 text-xs font-semibold text-[#2c261f]">
                          {formatFullDate(String(label))}
                        </div>
                        <div className="space-y-1">
                          {sorted.map((entry) => (
                            <div
                              key={String(entry.dataKey)}
                              className="flex items-center justify-between gap-3 text-xs sm:gap-5"
                            >
                              <span className="flex min-w-0 items-center gap-2 text-[#3b352c]">
                                <span
                                  className="h-2 w-2 shrink-0 rounded-full"
                                  style={{ backgroundColor: entry.color }}
                                />
                                <span className="truncate font-medium">
                                  {String(entry.dataKey)}
                                </span>
                              </span>
                              <span className="shrink-0 font-mono font-semibold text-[#1c1915]">
                                {Number(entry.value ?? 0).toFixed(1)}%
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    );
                  }}
                />
                {visibleTrajOwners.map((owner) => (
                  <Line
                    key={owner}
                    type="monotone"
                    dataKey={owner}
                    stroke={colorMap[owner]}
                    strokeWidth={visibleTrajOwners.length === 1 ? 3 : 2}
                    dot={isMobile ? false : { r: 2.5, strokeWidth: 0 }}
                    activeDot={{ r: 4.5, strokeWidth: 0 }}
                    isAnimationActive={false}
                  />
                ))}
              </LineChart>
            </ResponsiveContainer>
          )}
        </div>

        {/* Team toggle pills */}
        <TeamLineFilterBar
          owners={owners}
          selectedOwners={selectedTrajOwners}
          colorMap={colorMap}
          teamNameByOwner={teamNameByOwner}
          onChangeSelected={setSelectedTrajOwners}
          className="mt-4 border-t border-[#e6dcc8] pt-3"
        />
      </section>

      {/* Sortable Turnover Breakdown Table */}
      <section className="rounded-2xl border border-[#dfd2b8] bg-[#fffdf9] p-5 shadow-sm shadow-[#3d2e17]/5">
        <div className="mb-4">
          <h2 className="font-serif text-lg font-semibold text-[#1c1915]">
            Ship of Theseus Breakdown Table
          </h2>
          <p className="text-xs text-[#645b4e]">
            Click column headers to sort · Click any row to inspect that manager&apos;s surviving,
            departed, and newly acquired players below
          </p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[840px] text-left text-xs">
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
                    label="Ship Profile"
                    columnKey="archetype"
                    activeKey={sortKey}
                    direction={sortDir}
                    onSort={toggleSort}
                    align="left"
                  />
                </th>
                <th className="px-2 py-2 font-medium">
                  <SortHeader
                    label="Planks Left"
                    columnKey="survivingOriginalCount"
                    activeKey={sortKey}
                    direction={sortDir}
                    onSort={toggleSort}
                  />
                </th>
                <th className="px-2 py-2 font-medium text-[#9e1f2e]">
                  <SortHeader
                    label="Raw Replaced"
                    columnKey="rawReplacedPct"
                    activeKey={sortKey}
                    direction={sortDir}
                    onSort={toggleSort}
                  />
                </th>
                <th className="px-2 py-2 font-medium">
                  <SortHeader
                    label="Starters Repl."
                    columnKey="startersReplacedPct"
                    activeKey={sortKey}
                    direction={sortDir}
                    onSort={toggleSort}
                  />
                </th>
                <th className="px-2 py-2 font-medium text-sky-700">
                  <SortHeader
                    label={`${report.baselineSeason} Prod Repl.`}
                    title={`Percentage of ${report.baselineSeason} starter fantasy points from Day-1 players who are now gone`}
                    columnKey="originalProductionReplacedPct"
                    activeKey={sortKey}
                    direction={sortDir}
                    onSort={toggleSort}
                  />
                </th>
                <th className="px-2 py-2 font-medium text-violet-700">
                  <SortHeader
                    label={`${report.currentSeason} New Pts`}
                    title={`Share of ${report.currentSeason} starter fantasy points scored by players not on the Day-1 roster`}
                    columnKey="currentProductionNewSharePct"
                    activeKey={sortKey}
                    direction={sortDir}
                    onSort={toggleSort}
                  />
                </th>
                <th className="pl-2 py-2 font-medium text-amber-700">
                  <SortHeader
                    label="Orig Val Repl."
                    title="Share of Day-1 dynasty value belonging to players no longer on the roster"
                    columnKey="originalValueReplacedPct"
                    activeKey={sortKey}
                    direction={sortDir}
                    onSort={toggleSort}
                  />
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#ece3d1] font-mono">
              {sortedTeams.map((t) => {
                const arch = classifyShipArchetype(
                  t.rawReplacedPct,
                  t.originalProductionReplacedPct
                );
                const isSelected = t.owner === activeOwner;
                return (
                  <tr
                    key={t.owner}
                    onClick={() => setSpotlightOwner(t.owner)}
                    className={`cursor-pointer transition ${
                      isSelected ? 'bg-amber-50/90' : 'hover:bg-[#f5efe2]'
                    }`}
                  >
                    <td className="py-2.5 pr-2 font-sans">
                      <div className="flex items-center gap-2">
                        <span
                          className="h-2.5 w-2.5 shrink-0 rounded-full"
                          style={{ backgroundColor: colorMap[t.owner] }}
                        />
                        <div>
                          <div className="font-semibold text-[#1c1915]">{t.owner}</div>
                          <div className="text-[10px] text-[#787062]">{t.teamName}</div>
                        </div>
                      </div>
                    </td>
                    <td className="px-2 py-2.5 font-sans">
                      <span
                        className={`inline-block rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                          ARCHETYPE_STYLES[arch.id]
                        }`}
                      >
                        {arch.label}
                      </span>
                    </td>
                    <td className="px-2 py-2.5 text-right text-[#3b352c]">
                      <strong>{t.survivingOriginalCount}</strong> / {t.originalCount}
                    </td>
                    <td className="px-2 py-2.5 text-right font-semibold text-[#9e1f2e]">
                      {t.rawReplacedPct.toFixed(1)}%
                    </td>
                    <td className="px-2 py-2.5 text-right text-[#3b352c]">
                      {t.startersReplacedPct.toFixed(1)}%
                    </td>
                    <td className="px-2 py-2.5 text-right font-semibold text-sky-700">
                      {t.originalProductionReplacedPct.toFixed(1)}%
                    </td>
                    <td className="px-2 py-2.5 text-right font-semibold text-violet-700">
                      {t.currentProductionNewSharePct.toFixed(1)}%
                    </td>
                    <td className="pl-2 py-2.5 text-right text-amber-700">
                      {t.originalValueReplacedPct.toFixed(1)}%
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* Interactive Ship Inspector (Team Spotlight) */}
      {activeTeam && activeArchetype ? (
        <section className="rounded-2xl border border-[#dfd2b8] bg-[#fffdf9] p-5 shadow-sm shadow-[#3d2e17]/5">
          <div className="flex flex-col gap-3 border-b border-[#e6dcc8] pb-4 lg:flex-row lg:items-center lg:justify-between">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className="h-3 w-3 rounded-full"
                  style={{ backgroundColor: colorMap[activeTeam.owner] }}
                />
                <h2 className="font-serif text-lg font-semibold text-[#1c1915]">
                  Ship Inspector: {activeTeam.teamName}
                </h2>
                <span className="font-mono text-xs text-[#645b4e]">@{activeTeam.owner}</span>
                <span
                  className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
                    ARCHETYPE_STYLES[activeArchetype.id]
                  }`}
                >
                  {activeArchetype.label}
                </span>
              </div>
              <p className="mt-1 text-xs text-[#3b352c]">
                {activeArchetype.description} Replaced{' '}
                <strong className="font-mono text-[#9e1f2e]">
                  {activeTeam.departedOriginalCount} of {activeTeam.originalCount}
                </strong>{' '}
                Day-1 players ({activeTeam.rawReplacedPct.toFixed(1)}%) and{' '}
                <strong className="font-mono text-sky-700">
                  {activeTeam.departedOriginalPoints.toFixed(1)} of{' '}
                  {activeTeam.baselineSeasonTotalPoints.toFixed(1)}
                </strong>{' '}
                {report.baselineSeason} starter points (
                {activeTeam.originalProductionReplacedPct.toFixed(1)}%). In {report.currentSeason},{' '}
                <strong className="font-mono text-violet-700">
                  {activeTeam.currentProductionNewSharePct.toFixed(1)}%
                </strong>{' '}
                of starter points came from new acquisitions.
              </p>
            </div>

            <div className="flex flex-wrap items-center justify-center gap-2 lg:justify-end">
              <select
                aria-label="Inspect team ship"
                value={activeOwner}
                onChange={(e) => setSpotlightOwner(e.target.value)}
                className="max-w-full rounded-lg border border-[#d7c9ae] bg-[#fffdf9] px-3 py-1.5 text-xs font-medium text-[#1c1915] focus:border-[#9e1f2e] focus:outline-none"
              >
                {teams.map((t) => (
                  <option key={t.owner} value={t.owner}>
                    {t.owner} ({t.rawReplacedPct.toFixed(0)}% raw ·{' '}
                    {t.originalProductionReplacedPct.toFixed(0)}% prod)
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => onSelectTeam(activeTeam.owner)}
                className="inline-flex items-center gap-1 rounded-lg border border-[#9e1f2e]/35 bg-[#9e1f2e]/10 px-3 py-1.5 text-xs font-medium text-[#9e1f2e] transition hover:bg-[#9e1f2e]/15"
              >
                <span>Open Roster</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          {/* Visual Ship Hull Progress Bars */}
          <div className="mt-4 grid gap-4 md:grid-cols-3">
            <HullGauge
              label="Raw Players Replaced"
              pct={activeTeam.rawReplacedPct}
              detail={`${activeTeam.departedOriginalCount} replaced · ${activeTeam.survivingOriginalCount} original left`}
              barColor="bg-[#9e1f2e]"
            />
            <HullGauge
              label={`${report.baselineSeason} Original Production Replaced`}
              pct={activeTeam.originalProductionReplacedPct}
              detail={`${activeTeam.departedOriginalPoints.toFixed(0)} of ${activeTeam.baselineSeasonTotalPoints.toFixed(0)} starter pts moved`}
              barColor="bg-sky-600"
            />
            <HullGauge
              label={`${report.currentSeason} Production from New Timber`}
              pct={activeTeam.currentProductionNewSharePct}
              detail={`${activeTeam.newTimberCurrentPoints.toFixed(0)} of ${activeTeam.currentSeasonTotalPoints.toFixed(0)} starter pts`}
              barColor="bg-violet-600"
            />
          </div>

          {/* 3-Column Player Ledger: Surviving Originals | Departed Originals | New Timber */}
          <div className="mt-5 grid gap-4 lg:grid-cols-3">
            <PlayerColumn
              title={`Original Planks Remaining (${activeTeam.survivingOriginals.length})`}
              subtitle="Day-1 players continuously rostered without leaving"
              icon={<Shield className="h-3.5 w-3.5 text-[#146c43]" />}
              players={activeTeam.survivingOriginals}
              mode="surviving"
              baselineSeason={report.baselineSeason}
              currentSeason={report.currentSeason}
            />
            <PlayerColumn
              title={`Replaced Planks (${activeTeam.departedOriginals.length})`}
              subtitle={`Sorted by ${report.baselineSeason} starter points lost`}
              icon={<Flame className="h-3.5 w-3.5 text-[#9e1f2e]" />}
              players={activeTeam.departedOriginals}
              mode="departed"
              baselineSeason={report.baselineSeason}
              currentSeason={report.currentSeason}
            />
            <PlayerColumn
              title={`New Timber Acquired (${activeTeam.newAdditions.length})`}
              subtitle={`Sorted by ${report.currentSeason} starter points contributed`}
              icon={<Ship className="h-3.5 w-3.5 text-sky-700" />}
              players={activeTeam.newAdditions}
              mode="added"
              baselineSeason={report.baselineSeason}
              currentSeason={report.currentSeason}
            />
          </div>
        </section>
      ) : null}
    </div>
  );
}

function HullGauge({
  label,
  pct,
  detail,
  barColor,
}: {
  label: string;
  pct: number;
  detail: string;
  barColor: string;
}) {
  const clamped = Math.max(0, Math.min(100, pct));
  return (
    <div className="rounded-xl border border-[#e6dcc8] bg-[#faf6ee] p-3">
      <div className="flex items-baseline justify-between gap-2 text-xs">
        <span className="font-medium text-[#3b352c]">{label}</span>
        <span className="font-mono font-bold text-[#1c1915]">{pct.toFixed(1)}%</span>
      </div>
      <div className="mt-2 h-2.5 w-full overflow-hidden rounded-full bg-[#e6dcc8]">
        <div
          className={`h-full rounded-full transition-all ${barColor}`}
          style={{ width: `${clamped}%` }}
        />
      </div>
      <div className="mt-1.5 font-mono text-[10px] text-[#787062]">{detail}</div>
    </div>
  );
}

function PlayerColumn({
  title,
  subtitle,
  icon,
  players,
  mode,
  baselineSeason,
  currentSeason,
}: {
  title: string;
  subtitle: string;
  icon: React.ReactNode;
  players: TurnoverPlayerItem[];
  mode: 'surviving' | 'departed' | 'added';
  baselineSeason: number;
  currentSeason: number;
}) {
  return (
    <div className="flex min-w-0 flex-col rounded-xl border border-[#e6dcc8] bg-[#faf6ee] p-3.5">
      <div className="mb-2.5 border-b border-[#e6dcc8] pb-2">
        <div className="flex items-center gap-1.5 text-xs font-semibold text-[#1c1915]">
          {icon}
          <span>{title}</span>
        </div>
        <p className="mt-0.5 text-[11px] text-[#787062]">{subtitle}</p>
      </div>

      <div className="max-h-[360px] space-y-1.5 overflow-y-auto pr-1">
        {players.length === 0 ? (
          <div className="py-6 text-center text-xs text-[#787062]">None</div>
        ) : (
          players.map((p) => {
            const valDiff = p.currentValue - p.baselineValue;
            return (
              <div
                key={p.playerId}
                className="flex items-center justify-between gap-2 rounded-lg border border-[#e6dcc8] bg-[#fffdf9] px-2.5 py-1.5 text-xs"
              >
                <div className="flex min-w-0 items-center gap-1.5">
                  <PositionBadge position={p.position} />
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="truncate font-medium text-[#1c1915]">{p.name}</span>
                      {p.reacquired ? (
                        <span
                          title={
                            p.departedDate
                              ? `Originally on Day-1 roster, departed by ${formatFullDate(p.departedDate)}, later re-acquired`
                              : 'Originally on Day-1 roster, departed, and later re-acquired'
                          }
                          className="shrink-0 rounded border border-amber-300 bg-amber-50 px-1 py-0 text-[9px] font-semibold text-amber-800"
                        >
                          Re-acquired
                        </span>
                      ) : null}
                    </div>
                    <div className="text-[10px] text-[#787062]">
                      {p.nflTeam ?? 'FA'}
                      {mode === 'surviving' && p.baselineStarter ? ' · Day-1 Starter' : ''}
                      {mode === 'departed' && p.baselineStarter ? ' · Was Starter' : ''}
                      {mode === 'added' && p.currentStarter ? ' · Current Starter' : ''}
                    </div>
                  </div>
                </div>

                <div className="shrink-0 text-right font-mono">
                  {mode === 'surviving' ? (
                    <>
                      <div className="text-[11px] font-semibold text-[#1c1915]">
                        {p.currentSeasonPoints > 0
                          ? `${p.currentSeasonPoints.toFixed(1)} pts`
                          : formatValue(p.currentValue)}
                      </div>
                      <div className={`text-[10px] ${deltaColorClass(valDiff)}`}>
                        {formatDelta(valDiff)} val
                      </div>
                    </>
                  ) : mode === 'departed' ? (
                    <>
                      <div className="text-[11px] font-semibold text-[#9e1f2e]">
                        {p.baselineSeasonPoints > 0
                          ? `${p.baselineSeasonPoints.toFixed(1)} pts`
                          : '0.0 pts'}
                      </div>
                      <div className="text-[10px] text-[#787062]">
                        {baselineSeason} · Day-1 {formatValue(p.baselineValue)}
                      </div>
                    </>
                  ) : (
                    <>
                      <div className="text-[11px] font-semibold text-sky-700">
                        {p.currentSeasonPoints > 0
                          ? `${p.currentSeasonPoints.toFixed(1)} pts`
                          : '0.0 pts'}
                      </div>
                      <div className="text-[10px] text-[#787062]">
                        {currentSeason} · Now {formatValue(p.currentValue)}
                      </div>
                    </>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
