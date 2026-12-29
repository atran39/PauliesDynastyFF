'use client';

import { useCallback, useEffect, useMemo } from 'react';
import { Activity, HeartPulse, ShieldCheck } from 'lucide-react';
import {
  AnimatedStackedBarChart,
  type AnimatedBarSeriesDef,
  type AnimatedStackedBarRow,
} from './AnimatedBarCharts';
import { PositionBadge } from './PositionBadge';
import { SortHeader, useTableSort } from './SortableTable';
import { POSITION_COLORS } from '@/lib/colors';
import { formatDecimal } from '@/lib/format';
import { formatMissedWeeksRanges } from '@/lib/injury-impact';
import { usePersistedState } from '@/lib/usePersistedState';
import type {
  InjuryImpactPayload,
  InjuryWeightMode,
  PlayerInjuryImpactItem,
  TeamInjuryImpactSummary,
} from '@/lib/types';

interface InjuryImpactSectionProps {
  injuryImpact: InjuryImpactPayload;
  colorMap: Record<string, string>;
  selectedSeason?: number | 'all';
  isMobile: boolean;
  onSelectTeam: (owner: string) => void;
}

type WeekScope = 'regular' | 'full';
type TeamSortKey =
  | 'owner'
  | 'totalMissedGames'
  | 'playersImpacted'
  | 'expectedPointsLost'
  | 'adpImpactScore'
  | 'blendedImpactScore';
type PlayerSortKey =
  | 'playerName'
  | 'adpRank'
  | 'preInjuryExpPpg'
  | 'missedGames'
  | 'expectedPointsLost'
  | 'adpImpactScore'
  | 'blendedImpactScore';

const INJURY_POS_SERIES: AnimatedBarSeriesDef[] = [
  { key: 'QB', label: 'QB', color: POSITION_COLORS.QB },
  { key: 'RB', label: 'RB', color: POSITION_COLORS.RB },
  { key: 'WR', label: 'WR', color: POSITION_COLORS.WR },
  { key: 'TE', label: 'TE', color: POSITION_COLORS.TE },
];

const WEIGHT_MODE_META: Record<
  InjuryWeightMode,
  { label: string; shortLabel: string; unit: string; description: string }
> = {
  blended: {
    label: 'Blended (ADP × xPts)',
    shortLabel: 'Blended',
    unit: 'impact',
    description:
      'Weights every lost pre-injury expected point (official missed games + mid-game exits) by the player’s pre-season Superflex ADP tier (100 / (ADP + 24)). Star injuries hit hardest.',
  },
  expected_points: {
    label: 'Pre-Injury xPts Lost',
    shortLabel: 'xPts Lost',
    unit: 'xPts',
    description:
      'Total expected fantasy points lost across official NFL injury absences and mid-game injury exits using each player’s pre-injury projected PPG.',
  },
  adp: {
    label: 'ADP-Weighted',
    shortLabel: 'ADP Score',
    unit: 'pts',
    description:
      'Weights official missed games (plus fractional mid-game exits) strictly by pre-season Superflex Redraft ADP (10 × 100 / (ADP + 24) per missed game).',
  },
};

function formatGamesCount(n: number): string {
  return Number.isInteger(n) ? String(n) : formatDecimal(n, 1);
}

function formatInjuryWeeksDetail(item: PlayerInjuryImpactItem): string {
  const parts: string[] = [];
  if (item.missedWeeks.length > 0) {
    parts.push(formatMissedWeeksRanges(item.missedWeeks));
  }
  if (item.midGameExitWeeks.length > 0) {
    const exitRange = formatMissedWeeksRanges(item.midGameExitWeeks);
    parts.push(`${exitRange} (${item.missedWeeks.length > 0 ? 'exit' : 'left early'})`);
  }
  return parts.join(' · ') || '—';
}

function formatInjuryTag(item: PlayerInjuryImpactItem): string | null {
  if (item.primaryInjury && item.injuryStatus) {
    return `${item.primaryInjury} · ${item.injuryStatus}`;
  }
  return item.primaryInjury ?? item.injuryStatus ?? null;
}

type MetricSortKey = 'expectedPointsLost' | 'adpImpactScore' | 'blendedImpactScore';

function weightModeToSortKey(mode: InjuryWeightMode): MetricSortKey {
  if (mode === 'expected_points') return 'expectedPointsLost';
  if (mode === 'adp') return 'adpImpactScore';
  return 'blendedImpactScore';
}

function teamSortKeyToWeightMode(key: TeamSortKey): InjuryWeightMode | null {
  if (key === 'expectedPointsLost') return 'expected_points';
  if (key === 'adpImpactScore') return 'adp';
  if (key === 'blendedImpactScore') return 'blended';
  return null;
}

const TEAM_ASC_KEYS: ReadonlyArray<TeamSortKey> = ['owner'];
const PLAYER_ASC_KEYS: ReadonlyArray<PlayerSortKey> = ['playerName', 'adpRank'];

function getTeamMetric(team: TeamInjuryImpactSummary, mode: InjuryWeightMode): number {
  if (mode === 'expected_points') return team.expectedPointsLost;
  if (mode === 'adp') return team.adpImpactScore;
  return team.blendedImpactScore;
}

function getPlayerMetric(item: PlayerInjuryImpactItem, mode: InjuryWeightMode): number {
  if (mode === 'expected_points') return item.expectedPointsLost;
  if (mode === 'adp') return item.adpImpactScore;
  return item.blendedImpactScore;
}

function getTeamPosBreakdown(team: TeamInjuryImpactSummary, mode: InjuryWeightMode) {
  if (mode === 'expected_points') return team.expPtsByPosition;
  if (mode === 'adp') return team.adpByPosition;
  return team.blendedByPosition;
}

function getLeagueAvgMetric(
  avg: InjuryImpactPayload['regularSeason']['leagueAvg'],
  mode: InjuryWeightMode
): number {
  if (mode === 'expected_points') return avg.expectedPointsLost;
  if (mode === 'adp') return avg.adpImpactScore;
  return avg.blendedImpactScore;
}

export function InjuryImpactSection({
  injuryImpact,
  colorMap,
  selectedSeason,
  isMobile,
  onSelectTeam,
}: InjuryImpactSectionProps) {
  const [weightMode, setWeightMode] = usePersistedState<InjuryWeightMode>(
    'production:injuryWeightMode',
    'blended'
  );
  const [weekScope, setWeekScope] = usePersistedState<WeekScope>(
    'production:injuryWeekScope',
    'regular'
  );
  const [wardOwner, setWardOwner] = usePersistedState<string>(
    'production:injuryWardOwner',
    'ALL'
  );
  const [wardPos, setWardPos] = usePersistedState<string>(
    'production:injuryWardPos',
    'ALL'
  );

  const report = weekScope === 'regular' ? injuryImpact.regularSeason : injuryImpact.fullSeason;
  const isAllSeasons = selectedSeason === 'all' || report.seasons.length > 1;
  const modeMeta = WEIGHT_MODE_META[weightMode];

  const activeWardOwner = useMemo(() => {
    if (wardOwner === 'ALL') return 'ALL';
    if (report.teams.some((t) => t.owner === wardOwner)) return wardOwner;
    return 'ALL';
  }, [wardOwner, report.teams]);

  // Sortable Manager Leaderboard
  const defaultMetricSortKey = weightModeToSortKey(weightMode);

  const getTeamSortVal = useCallback(
    (t: TeamInjuryImpactSummary, key: TeamSortKey) => t[key],
    []
  );

  const teamSort = useTableSort<TeamInjuryImpactSummary, TeamSortKey>(
    report.teams,
    defaultMetricSortKey,
    'desc',
    getTeamSortVal,
    TEAM_ASC_KEYS
  );

  // Injury Ward filtered player rows
  const filteredInjuries = useMemo(() => {
    const base =
      activeWardOwner === 'ALL'
        ? report.topPlayerInjuries
        : report.teams.find((t) => t.owner === activeWardOwner)?.injuries ?? [];
    return base.filter((item) => wardPos === 'ALL' || item.position === wardPos);
  }, [activeWardOwner, report.teams, report.topPlayerInjuries, wardPos]);

  const getPlayerSortVal = useCallback(
    (item: PlayerInjuryImpactItem, key: PlayerSortKey) => item[key],
    []
  );
  const playerSort = useTableSort<PlayerInjuryImpactItem, PlayerSortKey>(
    filteredInjuries,
    defaultMetricSortKey,
    'desc',
    getPlayerSortVal,
    PLAYER_ASC_KEYS
  );

  // Keep both tables synchronized whenever weightMode changes (including localStorage hydration)
  const { setSort: setTeamSort } = teamSort;
  const { setSort: setPlayerSort } = playerSort;
  useEffect(() => {
    const key = weightModeToSortKey(weightMode);
    setTeamSort(key, 'desc');
    setPlayerSort(key, 'desc');
  }, [weightMode, setTeamSort, setPlayerSort]);

  const handleWeightModeChange = (nextMode: InjuryWeightMode) => {
    setWeightMode(nextMode);
    const nextSortKey = weightModeToSortKey(nextMode);
    setTeamSort(nextSortKey, 'desc');
    setPlayerSort(nextSortKey, 'desc');
  };

  // Clicking xPts Lost / ADP Score / Blended on the Manager Leaderboard also aligns the chart's
  // active weighting mode so bar lengths and row order stay visually consistent.
  const handleTeamColumnSort = (key: TeamSortKey) => {
    const linkedMode = teamSortKeyToWeightMode(key);
    if (linkedMode && linkedMode !== weightMode) {
      const metricKey = weightModeToSortKey(linkedMode);
      setWeightMode(linkedMode);
      setTeamSort(metricKey, 'desc');
      setPlayerSort(metricKey, 'desc');
      return;
    }
    teamSort.toggleSort(key);
  };

  // Highlight Leaders under active weighting mode
  const highlights = useMemo(() => {
    if (report.teams.length === 0) return null;
    const byMode = [...report.teams].sort(
      (a, b) => getTeamMetric(b, weightMode) - getTeamMetric(a, weightMode)
    );
    const mostImpacted = byMode[0];
    const healthiest = byMode[byMode.length - 1];
    const costliestPlayer =
      [...report.topPlayerInjuries].sort(
        (a, b) => getPlayerMetric(b, weightMode) - getPlayerMetric(a, weightMode)
      )[0] ?? null;
    return { mostImpacted, healthiest, costliestPlayer };
  }, [report.teams, report.topPlayerInjuries, weightMode]);

  const avgMetric = getLeagueAvgMetric(report.leagueAvg, weightMode);

  // Animated Stacked Bar rows synchronized with table sort order
  const chartRows = useMemo<AnimatedStackedBarRow[]>(() => {
    return teamSort.sortedRows.map((team) => {
      const pos = getTeamPosBreakdown(team, weightMode);
      const total = getTeamMetric(team, weightMode);

      return {
        id: team.owner,
        label: team.owner,
        sublabel: `${formatGamesCount(team.totalMissedGames)} missed gm${team.totalMissedGames === 1 ? '' : 's'}`,
        values: {
          QB: pos.QB,
          RB: pos.RB,
          WR: pos.WR,
          TE: pos.TE,
        },
        totalValue: total,
        totalLabel: formatDecimal(total, 1),
      };
    });
  }, [teamSort.sortedRows, weightMode]);

  if (report.teams.length === 0) return null;

  return (
    <section className="space-y-4 rounded-2xl border border-[#dfd2b8] bg-[#fffdf9] p-4 shadow-sm shadow-[#3d2e17]/5 sm:p-5">
      {/* Header + Weighting & Week Scope Controls */}
      <div className="flex flex-col gap-3 border-b border-[#e6dcc8] pb-4 lg:flex-row lg:items-start lg:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <HeartPulse className="h-4 w-4 text-[#9e1f2e]" />
            <h2 className="font-serif text-lg font-semibold text-[#1c1915]">
              Injury Impact Analysis
            </h2>
            <span className="rounded-full border border-[#d6be88] bg-[#faf4e8] px-2 py-0.5 font-mono text-[10px] font-semibold text-[#855a10]">
              {weekScope === 'regular'
                ? 'Reg Season · Wk 1–14'
                : `Full Season · Wk 1–${report.maxWeekIncluded || 17}`}
            </span>
          </div>
          <p className="mt-1 max-w-3xl text-xs leading-relaxed text-[#645b4e]">
            {modeMeta.description}
          </p>
        </div>

        <div className="flex flex-wrap items-center justify-center gap-2 lg:justify-end">
          {/* Weighting Mode Segmented Control */}
          <div className="inline-flex flex-wrap rounded-lg border border-[#dfd2b8] bg-[#f4ede0] p-0.5 text-xs">
            {(
              [
                ['blended', 'Blended (ADP × xPts)'],
                ['expected_points', 'Pre-Injury xPts'],
                ['adp', 'ADP-Weighted'],
              ] as Array<[InjuryWeightMode, string]>
            ).map(([mode, label]) => (
              <button
                key={mode}
                type="button"
                onClick={() => handleWeightModeChange(mode)}
                className={`rounded-md px-2.5 py-1 font-medium transition ${
                  weightMode === mode
                    ? 'bg-[#9e1f2e] text-[#fffdf9]'
                    : 'text-[#645b4e] hover:text-[#2c261f]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {/* Regular Season vs Playoffs Scope */}
          <div className="inline-flex rounded-lg border border-[#dfd2b8] bg-[#f4ede0] p-0.5 text-xs">
            <button
              type="button"
              onClick={() => setWeekScope('regular')}
              className={`rounded-md px-2.5 py-1 font-medium transition ${
                weekScope === 'regular'
                  ? 'bg-[#1c1915] text-[#fffdf9]'
                  : 'text-[#645b4e] hover:text-[#2c261f]'
              }`}
            >
              Reg Season
            </button>
            <button
              type="button"
              onClick={() => setWeekScope('full')}
              className={`rounded-md px-2.5 py-1 font-medium transition ${
                weekScope === 'full'
                  ? 'bg-[#1c1915] text-[#fffdf9]'
                  : 'text-[#645b4e] hover:text-[#2c261f]'
              }`}
            >
              Incl. Playoffs
            </button>
          </div>
        </div>
      </div>

      {/* Top 3 Injury Impact Highlight Cards */}
      {highlights ? (
        <div className="grid gap-3.5 md:grid-cols-3">
          <button
            type="button"
            onClick={() => setWardOwner(highlights.mostImpacted.owner)}
            className="rounded-xl border border-rose-200/80 bg-rose-50/40 p-3.5 text-left transition hover:border-rose-300"
          >
            <div className="flex items-center justify-between text-[11px] font-semibold text-rose-900">
              <span>Hardest Hit by Injuries</span>
              <HeartPulse className="h-3.5 w-3.5 text-[#a61c2b]" />
            </div>
            <div className="mt-1 flex items-baseline gap-2">
              <span className="font-mono text-xl font-bold text-[#a61c2b]">
                {formatDecimal(getTeamMetric(highlights.mostImpacted, weightMode), 1)}
              </span>
              <span className="font-mono text-[11px] text-[#645b4e]">
                {modeMeta.unit}
                {avgMetric > 0
                  ? ` (+${Math.round(
                      ((getTeamMetric(highlights.mostImpacted, weightMode) - avgMetric) /
                        avgMetric) *
                        100
                    )}% vs avg)`
                  : ''}
              </span>
            </div>
            <div className="mt-0.5 text-xs font-semibold text-[#1c1915]">
              @{highlights.mostImpacted.owner}{' '}
              <span className="font-normal text-[#645b4e]">
                · {formatGamesCount(highlights.mostImpacted.totalMissedGames)} missed gms (
                {highlights.mostImpacted.playersImpacted} players)
              </span>
            </div>
          </button>

          <button
            type="button"
            onClick={() => setWardOwner(highlights.healthiest.owner)}
            className="rounded-xl border border-emerald-200/80 bg-emerald-50/40 p-3.5 text-left transition hover:border-emerald-300"
          >
            <div className="flex items-center justify-between text-[11px] font-semibold text-emerald-900">
              <span>Healthiest Roster</span>
              <ShieldCheck className="h-3.5 w-3.5 text-[#146c43]" />
            </div>
            <div className="mt-1 flex items-baseline gap-2">
              <span className="font-mono text-xl font-bold text-[#146c43]">
                {formatDecimal(getTeamMetric(highlights.healthiest, weightMode), 1)}
              </span>
              <span className="font-mono text-[11px] text-[#645b4e]">
                {modeMeta.unit}
                {avgMetric > 0
                  ? ` (${Math.round(
                      ((getTeamMetric(highlights.healthiest, weightMode) - avgMetric) /
                        avgMetric) *
                        100
                    )}% vs avg)`
                  : ''}
              </span>
            </div>
            <div className="mt-0.5 text-xs font-semibold text-[#1c1915]">
              @{highlights.healthiest.owner}{' '}
              <span className="font-normal text-[#645b4e]">
                · {formatGamesCount(highlights.healthiest.totalMissedGames)} missed gms (
                {highlights.healthiest.playersImpacted} players)
              </span>
            </div>
          </button>

          {highlights.costliestPlayer ? (
            <button
              type="button"
              onClick={() => setWardOwner(highlights.costliestPlayer!.owner)}
              className="rounded-xl border border-amber-200/90 bg-amber-50/50 p-3.5 text-left transition hover:border-amber-300"
            >
              <div className="flex items-center justify-between text-[11px] font-semibold text-amber-950">
                <span>Costliest Single Injury</span>
                <Activity className="h-3.5 w-3.5 text-[#a6761b]" />
              </div>
              <div className="mt-1 flex items-center gap-1.5">
                <PositionBadge position={highlights.costliestPlayer.position} />
                <span className="truncate font-serif text-base font-bold text-[#1c1915]">
                  {highlights.costliestPlayer.playerName}
                </span>
                {isAllSeasons ? (
                  <span className="shrink-0 rounded bg-amber-100 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-amber-900">
                    {highlights.costliestPlayer.season}
                  </span>
                ) : null}
              </div>
              <div className="mt-0.5 text-xs text-[#645b4e]">
                <strong className="text-[#1c1915]">@{highlights.costliestPlayer.owner}</strong> ·{' '}
                {formatGamesCount(highlights.costliestPlayer.missedGames)} gms · ADP #
                {highlights.costliestPlayer.adpRank}
                {formatInjuryTag(highlights.costliestPlayer)
                  ? ` · ${formatInjuryTag(highlights.costliestPlayer)}`
                  : ` · ${formatDecimal(highlights.costliestPlayer.preInjuryExpPpg, 1)} xPPG`}
              </div>
            </button>
          ) : null}
        </div>
      ) : null}

      {/* Stacked Position Bar Chart + Sortable Manager Leaderboard */}
      <div className="grid gap-6 xl:grid-cols-2">
        <div className="min-w-0">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-medium text-[#3b352c]">
              Injury Impact by Manager &amp; Position ({modeMeta.shortLabel})
            </span>
            <span className="font-mono text-[11px] text-[#787062]">
              League Avg: {formatDecimal(avgMetric, 1)} {modeMeta.unit}
            </span>
          </div>
          <AnimatedStackedBarChart
            rows={chartRows}
            series={INJURY_POS_SERIES}
            activeRowId={activeWardOwner === 'ALL' ? null : activeWardOwner}
            formatAxisTick={(v) => formatDecimal(v, 0)}
            formatTooltipValue={(v) => `${formatDecimal(v, 1)} ${modeMeta.unit}`}
            onSelectRow={(owner) =>
              setWardOwner((prev) => (prev === owner ? 'ALL' : owner))
            }
            isMobile={isMobile}
          />
        </div>

        <div className="min-w-0">
          <div className="mb-2 flex items-center justify-between text-xs">
            <span className="font-medium text-[#3b352c]">
              Manager Injury Leaderboard
            </span>
            <span className="text-[11px] text-[#787062]">
              Click a row to inspect injured players below
            </span>
          </div>
          <div className="overflow-x-auto rounded-xl border border-[#e6dcc8] bg-[#faf6ee]/70">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#e6dcc8] text-[10.5px] uppercase text-[#645b4e]">
                  <th className="py-2 pl-3 pr-2 font-medium">
                    <SortHeader
                      label="Manager"
                      columnKey="owner"
                      activeKey={teamSort.sortKey}
                      direction={teamSort.sortDir}
                      onSort={handleTeamColumnSort}
                      align="left"
                    />
                  </th>
                  <th className="px-2 py-2 font-medium">
                    <SortHeader
                      label="Gms"
                      columnKey="totalMissedGames"
                      activeKey={teamSort.sortKey}
                      direction={teamSort.sortDir}
                      onSort={handleTeamColumnSort}
                    />
                  </th>
                  <th className="px-2 py-2 font-medium">
                    <SortHeader
                      label="xPts Lost"
                      columnKey="expectedPointsLost"
                      activeKey={teamSort.sortKey}
                      direction={teamSort.sortDir}
                      onSort={handleTeamColumnSort}
                    />
                  </th>
                  <th className="px-2 py-2 font-medium">
                    <SortHeader
                      label="ADP Score"
                      columnKey="adpImpactScore"
                      activeKey={teamSort.sortKey}
                      direction={teamSort.sortDir}
                      onSort={handleTeamColumnSort}
                    />
                  </th>
                  <th className="px-2 py-2 font-medium">
                    <SortHeader
                      label="Blended"
                      columnKey="blendedImpactScore"
                      activeKey={teamSort.sortKey}
                      direction={teamSort.sortDir}
                      onSort={handleTeamColumnSort}
                    />
                  </th>
                  <th className="hidden py-2 pl-2 pr-3 font-medium sm:table-cell">
                    Biggest Hit
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#ece3d1]">
                {teamSort.sortedRows.map((team) => {
                  const isSelected = activeWardOwner === team.owner;
                  const topHit = [...team.injuries].sort(
                    (a, b) =>
                      getPlayerMetric(b, weightMode) - getPlayerMetric(a, weightMode)
                  )[0];

                  return (
                    <tr
                      key={team.owner}
                      onClick={() =>
                        setWardOwner((prev) =>
                          prev === team.owner ? 'ALL' : team.owner
                        )
                      }
                      className={`cursor-pointer transition ${
                        isSelected ? 'bg-amber-50/95' : 'hover:bg-[#f5efe2]'
                      }`}
                    >
                      <td className="py-2 pl-3 pr-2 font-medium text-[#1c1915]">
                        <span className="inline-flex items-center gap-1.5">
                          <span
                            className="h-2 w-2 shrink-0 rounded-full"
                            style={{ backgroundColor: colorMap[team.owner] ?? '#9e1f2e' }}
                          />
                          <span>{team.owner}</span>
                        </span>
                      </td>
                      <td className="px-2 py-2 text-right font-mono text-[#3b352c]">
                        {formatGamesCount(team.totalMissedGames)}
                      </td>
                      <td
                        className={`px-2 py-2 text-right font-mono ${
                          weightMode === 'expected_points'
                            ? 'font-bold text-[#9e1f2e]'
                            : 'text-[#3b352c]'
                        }`}
                      >
                        {formatDecimal(team.expectedPointsLost, 1)}
                      </td>
                      <td
                        className={`px-2 py-2 text-right font-mono ${
                          weightMode === 'adp'
                            ? 'font-bold text-[#9e1f2e]'
                            : 'text-[#3b352c]'
                        }`}
                      >
                        {formatDecimal(team.adpImpactScore, 1)}
                      </td>
                      <td
                        className={`px-2 py-2 text-right font-mono ${
                          weightMode === 'blended'
                            ? 'font-bold text-[#9e1f2e]'
                            : 'text-[#3b352c]'
                        }`}
                      >
                        {formatDecimal(team.blendedImpactScore, 1)}
                      </td>
                      <td className="hidden max-w-[165px] truncate py-2 pl-2 pr-3 text-[11px] text-[#645b4e] sm:table-cell">
                        {topHit ? (
                          <span>
                            <strong className="font-medium text-[#2c261f]">
                              {topHit.playerName}
                            </strong>{' '}
                            ({formatGamesCount(topHit.missedGames)}g)
                          </span>
                        ) : (
                          '—'
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Detailed Injury Ward Drilldown Table */}
      <div className="border-t border-[#e6dcc8] pt-4">
        <div className="mb-3 flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h3 className="font-serif text-base font-semibold text-[#1c1915]">
              {activeWardOwner === 'ALL'
                ? 'League-Wide Injury Ward (Top Impacted Players)'
                : `Injury Ward: @${activeWardOwner}`}
            </h3>
            <p className="text-xs text-[#645b4e]">
              Official NFL injury absences &amp; mid-game injury exits credited strictly to the manager who rostered the player that week
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2 sm:justify-end">
            <select
              aria-label="Filter injury ward by manager"
              value={activeWardOwner}
              onChange={(e) => setWardOwner(e.target.value)}
              className="max-w-full rounded-lg border border-[#d7c9ae] bg-[#fffdf9] px-2.5 py-1.5 text-xs font-medium text-[#1c1915] focus:border-[#9e1f2e] focus:outline-none"
            >
              <option value="ALL">All Managers (League-Wide)</option>
              {report.teams.map((t) => (
                <option key={t.owner} value={t.owner}>
                  @{t.owner} ({formatGamesCount(t.totalMissedGames)} missed gms)
                </option>
              ))}
            </select>

            <div className="inline-flex rounded-lg border border-[#dfd2b8] bg-[#f4ede0] p-0.5 text-xs">
              {['ALL', 'QB', 'RB', 'WR', 'TE'].map((pos) => (
                <button
                  key={pos}
                  type="button"
                  onClick={() => setWardPos(pos)}
                  className={`rounded-md px-2 py-1 font-medium transition ${
                    wardPos === pos
                      ? 'bg-[#9e1f2e] text-[#fffdf9]'
                      : 'text-[#645b4e] hover:text-[#2c261f]'
                  }`}
                >
                  {pos}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="max-h-[420px] overflow-auto rounded-xl border border-[#e6dcc8] bg-[#faf6ee]/60">
          <table className="w-full text-left text-xs">
            <thead className="sticky top-0 z-10 bg-[#f6efe2]">
              <tr className="border-b border-[#e6dcc8] text-[10.5px] uppercase text-[#645b4e]">
                <th className="py-2 pl-3 pr-2 font-medium">
                  <SortHeader
                    label="Player"
                    columnKey="playerName"
                    activeKey={playerSort.sortKey}
                    direction={playerSort.sortDir}
                    onSort={playerSort.toggleSort}
                    align="left"
                  />
                </th>
                {activeWardOwner === 'ALL' ? (
                  <th className="px-2 py-2 font-medium">Manager</th>
                ) : null}
                <th
                  className="px-2 py-2 font-medium"
                  title="Season-opening FantasyCalc Superflex Redraft rank (with Startup Draft / Sleeper ADP fallback)"
                >
                  <SortHeader
                    label="Pre-Szn SF ADP"
                    columnKey="adpRank"
                    activeKey={playerSort.sortKey}
                    direction={playerSort.sortDir}
                    onSort={playerSort.toggleSort}
                  />
                </th>
                <th className="px-2 py-2 font-medium">
                  <SortHeader
                    label="Pre-Inj xPPG"
                    columnKey="preInjuryExpPpg"
                    activeKey={playerSort.sortKey}
                    direction={playerSort.sortDir}
                    onSort={playerSort.toggleSort}
                  />
                </th>
                <th className="px-2 py-2 font-medium">
                  <SortHeader
                    label="Missed"
                    columnKey="missedGames"
                    activeKey={playerSort.sortKey}
                    direction={playerSort.sortDir}
                    onSort={playerSort.toggleSort}
                  />
                </th>
                <th className="px-2 py-2 font-medium">
                  <SortHeader
                    label="xPts Lost"
                    columnKey="expectedPointsLost"
                    activeKey={playerSort.sortKey}
                    direction={playerSort.sortDir}
                    onSort={playerSort.toggleSort}
                  />
                </th>
                <th className="px-2 py-2 font-medium">
                  <SortHeader
                    label="ADP Score"
                    columnKey="adpImpactScore"
                    activeKey={playerSort.sortKey}
                    direction={playerSort.sortDir}
                    onSort={playerSort.toggleSort}
                  />
                </th>
                <th className="py-2 pl-2 pr-3 font-medium">
                  <SortHeader
                    label="Blended"
                    columnKey="blendedImpactScore"
                    activeKey={playerSort.sortKey}
                    direction={playerSort.sortDir}
                    onSort={playerSort.toggleSort}
                  />
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#ece3d1]">
              {playerSort.sortedRows.length === 0 ? (
                <tr>
                  <td
                    colSpan={activeWardOwner === 'ALL' ? 8 : 7}
                    className="py-8 text-center text-xs text-[#787062]"
                  >
                    No qualifying missed games for this filter.
                  </td>
                </tr>
              ) : (
                playerSort.sortedRows.slice(0, activeWardOwner === 'ALL' ? 35 : 50).map((item) => {
                  const injuryTag = formatInjuryTag(item);
                  const isExitOnly = item.fullMissedGames === 0 && item.midGameExits > 0;
                  return (
                  <tr
                    key={`${item.owner}-${item.season}-${item.sleeperPlayerId}`}
                    className="transition hover:bg-[#f5efe2]"
                  >
                    <td className="py-2 pl-3 pr-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <PositionBadge position={item.position} />
                        <span className="font-medium text-[#1c1915]">{item.playerName}</span>
                        {item.nflTeam ? (
                          <span className="font-mono text-[10px] text-[#787062]">
                            {item.nflTeam}
                          </span>
                        ) : null}
                        {injuryTag ? (
                          <span
                            className={`rounded-full px-1.5 py-0.5 text-[9.5px] font-semibold ${
                              isExitOnly
                                ? 'border border-amber-200 bg-amber-50 text-amber-800'
                                : 'border border-rose-200/80 bg-rose-50/80 text-rose-800'
                            }`}
                          >
                            {injuryTag}
                          </span>
                        ) : null}
                        {isAllSeasons ? (
                          <span className="rounded bg-[#efe6d2] px-1 py-0.2 font-mono text-[9.5px] font-semibold text-[#5e523f]">
                            {item.season}
                          </span>
                        ) : null}
                      </div>
                    </td>
                    {activeWardOwner === 'ALL' ? (
                      <td className="px-2 py-2">
                        <button
                          type="button"
                          onClick={() => onSelectTeam(item.owner)}
                          className="font-medium text-[#3b352c] hover:text-[#9e1f2e] hover:underline"
                        >
                          @{item.owner}
                        </button>
                      </td>
                    ) : null}
                    <td className="px-2 py-2 text-right font-mono">
                      <span className="font-semibold text-[#1c1915]">#{item.adpRank}</span>
                      <span className="ml-1 text-[10px] text-[#787062]">
                        ({formatDecimal(item.adpMultiplier, 2)}×)
                      </span>
                    </td>
                    <td className="px-2 py-2 text-right font-mono text-[#3b352c]">
                      {formatDecimal(item.preInjuryExpPpg, 1)}
                    </td>
                    <td className="px-2 py-2 text-right">
                      <div className="font-mono font-semibold text-[#1c1915]">
                        {formatGamesCount(item.missedGames)}g
                      </div>
                      <div className="font-mono text-[10px] text-[#787062]">
                        {formatInjuryWeeksDetail(item)}
                      </div>
                    </td>
                    <td
                      className={`px-2 py-2 text-right font-mono ${
                        weightMode === 'expected_points'
                          ? 'font-bold text-[#9e1f2e]'
                          : 'text-[#3b352c]'
                      }`}
                    >
                      {formatDecimal(item.expectedPointsLost, 1)}
                    </td>
                    <td
                      className={`px-2 py-2 text-right font-mono ${
                        weightMode === 'adp'
                          ? 'font-bold text-[#9e1f2e]'
                          : 'text-[#3b352c]'
                      }`}
                    >
                      {formatDecimal(item.adpImpactScore, 1)}
                    </td>
                    <td
                      className={`py-2 pl-2 pr-3 text-right font-mono ${
                        weightMode === 'blended'
                          ? 'font-bold text-[#9e1f2e]'
                          : 'text-[#3b352c]'
                      }`}
                    >
                      {formatDecimal(item.blendedImpactScore, 1)}
                    </td>
                  </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        <p className="mt-2.5 text-[11px] leading-relaxed text-[#787062]">
          <strong className="text-[#473f33]">Methodology:</strong> Backed by official weekly NFL
          injury reports (<span className="font-mono">Out</span>,{' '}
          <span className="font-mono">Doubtful</span>, gameday{' '}
          <span className="font-mono">Inactive (Q)</span>) and medical reserve lists (
          <span className="font-mono">IR</span>, <span className="font-mono">PUP</span>,{' '}
          <span className="font-mono">NFI</span>) via <span className="font-mono">nflverse</span>
          —strictly excluding healthy backups, suspensions, and NFL bye weeks. Also captures{' '}
          <strong className="text-[#473f33]">mid-game injury exits</strong> (projected{' '}
          <span className="font-mono">≥ 6.0</span>, scored{' '}
          <span className="font-mono">&lt; 50%</span> of projection, then officially ruled out/IR
          for their very next NFL game) credited to the manager who rostered them that week.
          Pre-Season SF ADP uses season-opening FantasyCalc Superflex Redraft values (with Startup
          Draft / Sleeper ADP fallback) weighted via{' '}
          <span className="font-mono">100 / (ADP + 24)</span>.
        </p>
      </div>
    </section>
  );
}
