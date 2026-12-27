'use client';

import { useCallback, useMemo, useState } from 'react';
import { usePersistedOwnerSet, usePersistedState } from '@/lib/usePersistedState';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  Award,
  BookOpen,
  Cat,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Flame,
  Heart,
  HeartCrack,
  Scale,
  Sparkles,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import { PositionBadge } from './PositionBadge';
import { SortHeader, useTableSort } from './SortableTable';
import { TeamLineFilterBar } from './TeamLineFilterBar';
import {
  summarizeManagerOverrideBias,
  type ManagerOverrideBiasEntry,
} from '@/lib/chessies-alpha';
import { buildOwnerColorMap } from '@/lib/colors';
import { truncateChartLabel, useIsMobile } from '@/lib/useIsMobile';
import { useNavigateToTeam } from '@/lib/useTeamNavigation';
import type {
  ChessiesAlphaPayload,
  ChessiesAlphaReport,
  ChessiesPlayerSwap,
  TeamChessiesSummary,
  TeamChessiesWeek,
} from '@/lib/types';

interface ChessiesAlphaTabProps {
  chessiesAlpha: ChessiesAlphaPayload;
  owners: string[];
  colorMap?: Record<string, string>;
  selectedSeason?: number | 'all';
  onSelectTeam?: (owner: string) => void;
}

type SeasonScope = 'allTime' | number;
type WeekScope = 'all' | 'regular' | 'playoffs';
type ChartMode = 'cumulative' | 'weekly';
type SortKey =
  | 'owner'
  | 'totalAlpha'
  | 'avgWeeklyAlpha'
  | 'regularSeasonAlpha'
  | 'playoffAlpha'
  | 'totalSwaps'
  | 'swapRatePct'
  | 'overrideWinRatePct'
  | 'netFlips'
  | 'bestWeek'
  | 'worstWeek';

function formatAlpha(val: number): string {
  const sign = val > 0 ? '+' : '';
  return `${sign}${val.toFixed(2)}`;
}

function alphaColorClass(val: number): string {
  if (val > 0.005) return 'text-[#146c43]';
  if (val < -0.005) return 'text-[#a61c2b]';
  return 'text-[#645b4e]';
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

/**
 * Filter a ChessiesAlphaReport by week scope (all / regular season / playoffs)
 * so every chart, KPI, leaderboard row, and trajectory updates consistently.
 */
function filterReportByScope(
  report: ChessiesAlphaReport | null,
  scope: WeekScope
): ChessiesAlphaReport | null {
  if (!report) return null;
  if (scope === 'all') return report;

  const keepWeek = (isPlayoff: boolean) =>
    scope === 'playoffs' ? isPlayoff : !isPlayoff;

  const teams: TeamChessiesSummary[] = [];
  const allCalls: TeamChessiesWeek[] = [];

  for (const t of report.teams) {
    const filteredWeeks = t.weekly
      .filter((w) => keepWeek(w.isPlayoff))
      .map((w) => ({ ...w }));

    let running = 0;
    let regAlpha = 0;
    let playoffAlpha = 0;
    let overrideWeeks = 0;
    let positiveOverrideWeeks = 0;
    let totalSwaps = 0;
    let winsGained = 0;
    let lossesFromNeg = 0;
    let totalActual = 0;
    let totalProjOptActual = 0;

    for (const w of filteredWeeks) {
      running = round2(running + w.chessiesAlpha);
      w.cumulativeAlpha = running;
      totalActual += w.actualPoints;
      totalProjOptActual += w.projOptimalActualPoints;
      if (w.isPlayoff) playoffAlpha += w.chessiesAlpha;
      else regAlpha += w.chessiesAlpha;
      if (w.swapCount > 0) {
        overrideWeeks += 1;
        totalSwaps += w.swapCount;
        if (w.chessiesAlpha > 0) positiveOverrideWeeks += 1;
        allCalls.push(w);
      }
      if (w.outcomeImpact === 'won_by_alpha') winsGained += 1;
      if (w.outcomeImpact === 'lost_by_alpha') lossesFromNeg += 1;
    }

    const totalAlpha = round2(regAlpha + playoffAlpha);
    const byAlpha = [...filteredWeeks].sort((a, b) => b.chessiesAlpha - a.chessiesAlpha);

    teams.push({
      ...t,
      weeksPlayed: filteredWeeks.length,
      totalActualPoints: round2(totalActual),
      totalProjOptimalActualPoints: round2(totalProjOptActual),
      regularSeasonAlpha: round2(regAlpha),
      playoffAlpha: round2(playoffAlpha),
      totalAlpha,
      avgWeeklyAlpha:
        filteredWeeks.length > 0 ? round2(totalAlpha / filteredWeeks.length) : 0,
      overrideWeeks,
      positiveOverrideWeeks,
      overrideWinRatePct:
        overrideWeeks > 0 ? round2((positiveOverrideWeeks / overrideWeeks) * 100) : 0,
      totalSwaps,
      winsGainedFromAlpha: winsGained,
      lossesFromNegativeAlpha: lossesFromNeg,
      bestWeek: byAlpha[0] ?? null,
      worstWeek: byAlpha[byAlpha.length - 1] ?? null,
      weekly: filteredWeeks,
    });
  }

  teams.sort((a, b) => b.totalAlpha - a.totalAlpha);

  const trajectory = report.trajectory
    .filter((pt) => keepWeek(pt.isPlayoff))
    .map((pt) => {
      const cumulativeAlpha: Record<string, number> = {};
      const weeklyAlpha: Record<string, number> = {};
      for (const t of teams) {
        const wRow = t.weekly.find((w) => w.season === pt.season && w.week === pt.week);
        if (wRow) {
          cumulativeAlpha[t.owner] = wRow.cumulativeAlpha;
          weeklyAlpha[t.owner] = wRow.chessiesAlpha;
        } else {
          const prev = [...t.weekly]
            .reverse()
            .find((w) => w.season < pt.season || (w.season === pt.season && w.week < pt.week));
          cumulativeAlpha[t.owner] = prev?.cumulativeAlpha ?? 0;
          weeklyAlpha[t.owner] = 0;
        }
      }
      return { ...pt, cumulativeAlpha, weeklyAlpha };
    });

  return {
    ...report,
    weeksCount: trajectory.length,
    leagueAvgAlpha:
      teams.length > 0
        ? round2(teams.reduce((s, t) => s + t.totalAlpha, 0) / teams.length)
        : 0,
    espnFallbackCount: teams.reduce(
      (sum, t) => sum + t.weekly.reduce((ws, w) => ws + w.espnFallbackPlayers.length, 0),
      0
    ),
    teams,
    trajectory,
    bestCalls: [...allCalls]
      .sort((a, b) => b.chessiesAlpha - a.chessiesAlpha)
      .filter((c) => c.chessiesAlpha > 0)
      .slice(0, 8),
    worstCalls: [...allCalls]
      .sort((a, b) => a.chessiesAlpha - b.chessiesAlpha)
      .filter((c) => c.chessiesAlpha < 0)
      .slice(0, 8),
  };
}

export function ChessiesAlphaTab({
  chessiesAlpha,
  owners,
  colorMap: colorMapProp,
  selectedSeason,
  onSelectTeam: onSelectTeamProp,
}: ChessiesAlphaTabProps) {
  const navigateToTeam = useNavigateToTeam(selectedSeason);
  const onSelectTeam = onSelectTeamProp ?? navigateToTeam;
  const isMobile = useIsMobile();
  const colorMap = useMemo(
    () => colorMapProp ?? buildOwnerColorMap(owners),
    [colorMapProp, owners]
  );

  const seasonScope: SeasonScope =
    selectedSeason === 'all'
      ? 'allTime'
      : typeof selectedSeason === 'number' && selectedSeason in chessiesAlpha.bySeason
        ? selectedSeason
        : (chessiesAlpha.seasons[0] ?? 'allTime');
  const [weekScope, setWeekScope] = usePersistedState<WeekScope>(
    'chessie:weekScope:v2',
    'regular'
  );
  const [chartMode, setChartMode] = usePersistedState<ChartMode>('chessie:chartMode', 'cumulative');
  const [showRickIntro, setShowRickIntro] = usePersistedState<boolean>('chessie:showRickIntro', true);
  const [selectedOwners, setSelectedOwners] = usePersistedOwnerSet('chessie:selectedOwners', owners);

  const baseReport = useMemo(() => {
    if (seasonScope === 'allTime') return chessiesAlpha.allTime;
    return chessiesAlpha.bySeason[seasonScope] ?? chessiesAlpha.allTime;
  }, [chessiesAlpha, seasonScope]);

  const report = useMemo(
    () => filterReportByScope(baseReport, weekScope),
    [baseReport, weekScope]
  );

  const teams = useMemo(() => report?.teams ?? [], [report]);
  const [spotlightOwner, setSpotlightOwner] = usePersistedState<string>(
    'chessie:spotlightOwner',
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

  const overrideBias = useMemo(
    () =>
      activeTeam
        ? summarizeManagerOverrideBias(activeTeam.weekly)
        : { lovers: [], haters: [] },
    [activeTeam]
  );

  const teamOwners = useMemo(() => teams.map((t) => t.owner), [teams]);
  const teamNameByOwner = useMemo(
    () => Object.fromEntries(teams.map((t) => [t.owner, t.teamName])),
    [teams]
  );
  const visibleOwners = useMemo(
    () => teamOwners.filter((o) => selectedOwners.has(o)),
    [teamOwners, selectedOwners]
  );

  const trajectoryChartData = useMemo(() => {
    if (!report) return [];
    return report.trajectory.map((pt) => {
      const row: Record<string, string | number | boolean> = {
        label: pt.label,
        season: pt.season,
        week: pt.week,
        isPlayoff: pt.isPlayoff,
      };
      const source = chartMode === 'cumulative' ? pt.cumulativeAlpha : pt.weeklyAlpha;
      for (const owner of teamOwners) {
        if (owner in source) row[owner] = source[owner];
      }
      return row;
    });
  }, [report, chartMode, teamOwners]);

  const barData = useMemo(
    () =>
      teams.map((t) => ({
        owner: t.owner,
        teamName: t.teamName,
        totalAlpha: t.totalAlpha,
        avgWeeklyAlpha: t.avgWeeklyAlpha,
        overrideWinRatePct: t.overrideWinRatePct,
      })),
    [teams]
  );

  const getSortValue = useCallback((t: TeamChessiesSummary, key: SortKey) => {
    switch (key) {
      case 'owner':
        return t.owner;
      case 'totalAlpha':
        return t.totalAlpha;
      case 'avgWeeklyAlpha':
        return t.avgWeeklyAlpha;
      case 'regularSeasonAlpha':
        return t.regularSeasonAlpha;
      case 'playoffAlpha':
        return t.playoffAlpha;
      case 'totalSwaps':
        return t.totalSwaps;
      case 'swapRatePct':
        return t.weeksPlayed > 0 ? (t.overrideWeeks / t.weeksPlayed) * 100 : 0;
      case 'overrideWinRatePct':
        return t.overrideWinRatePct;
      case 'netFlips':
        return t.winsGainedFromAlpha - t.lossesFromNegativeAlpha;
      case 'bestWeek':
        return t.bestWeek?.chessiesAlpha ?? 0;
      case 'worstWeek':
        return t.worstWeek?.chessiesAlpha ?? 0;
    }
  }, []);

  const leaderboardSort = useTableSort<TeamChessiesSummary, SortKey>(
    teams,
    'totalAlpha',
    'desc',
    getSortValue,
    ['owner']
  );

  const headlines = useMemo(() => {
    if (!report || teams.length === 0) return null;
    const leader = teams[0];
    const mostOverrides = [...teams].sort((a, b) => b.totalSwaps - a.totalSwaps)[0];
    const topCall = report.bestCalls[0] ?? null;
    return {
      leader,
      mostOverrides,
      topCall,
      leagueAvg: report.leagueAvgAlpha,
    };
  }, [report, teams]);

  if (!report || teams.length === 0) {
    return (
      <div className="rounded-2xl border border-[#dfd2b8] bg-[#fffdf9] p-8 text-center shadow-sm">
        <Cat className="mx-auto h-8 w-8 text-[#9e1f2e]" />
        <h2 className="mt-3 font-serif text-lg font-bold text-[#1c1915]">
          CHESSIE&apos;s Alpha Unavailable
        </h2>
        <p className="mt-1 text-xs text-[#645b4e]">
          Historical Sleeper matchups and weekly projections have not been populated yet.
        </p>
      </div>
    );
  }

  const seasonLabel =
    seasonScope === 'allTime'
      ? `All-Time (${[...chessiesAlpha.seasons].reverse().join('–')})`
      : `${seasonScope} Season`;

  return (
    <div className="space-y-6">
      {/* Header & Controls */}
      <section className="rounded-2xl border border-[#dfd2b8] bg-[#fffdf9] p-5 shadow-sm shadow-[#3d2e17]/5">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-serif text-xl font-bold text-[#1c1915]">
                CHESSIE&apos;s Alpha
              </h2>
              <span className="inline-flex items-center gap-1 rounded-full border border-[#d6be88] bg-amber-50 px-2.5 py-0.5 text-[10px] font-semibold tracking-wider text-[#855a10] uppercase">
                <Award className="h-3 w-3 text-[#9e1f2e]" />
                Created by Rick
              </span>
            </div>
            <p className="mt-1 text-xs text-[#645b4e]">
              <span className="font-semibold text-[#3f382d]">
                Characterizing Heuristic Exercises in Start/Sit Individual Endeavors
              </span>{' '}
              — Actual weekly score minus what your lineup would have scored by maximizing
              Sleeper&apos;s projected points.
            </p>
            {report.espnFallbackCount > 0 ? (
              <p className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] text-[#645b4e]">
                <span className="inline-flex items-center rounded border border-sky-300 bg-sky-50 px-1.5 py-0.2 font-mono text-[10px] font-bold text-sky-800">
                  ESPN
                </span>
                <span>
                  {report.espnFallbackCount} active starter projection
                  {report.espnFallbackCount === 1 ? '' : 's'} backfilled from ESPN historical
                  pre-game data where Sleeper&apos;s archive returned 0.0.
                </span>
              </p>
            ) : null}
          </div>

          <div className="flex flex-wrap items-center justify-center gap-2 lg:justify-end">
            {/* Week Scope Toggle (Playoffs excluded by default) */}
            <div className="inline-flex rounded-xl border border-[#dfd2b8] bg-[#f8f3e8] p-0.5 text-xs">
              {(
                [
                  { id: 'regular', label: 'Regular Season' },
                  { id: 'all', label: 'Include Playoffs' },
                  { id: 'playoffs', label: 'Playoffs Only' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setWeekScope(opt.id)}
                  className={`rounded-lg px-2.5 py-1.5 font-semibold transition ${
                    weekScope === opt.id
                      ? 'bg-[#1c1915] text-white shadow-xs'
                      : 'text-[#645b4e] hover:text-[#1c1915]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Rick's Reproduced Introduction Callout */}
        <div className="mt-4 rounded-xl border border-[#e5d9bf] bg-[#fbf7ee]">
          <button
            type="button"
            onClick={() => setShowRickIntro((v) => !v)}
            className="flex w-full items-center justify-between px-4 py-2.5 text-left text-xs font-semibold text-[#473f33] transition hover:text-[#9e1f2e]"
          >
            <span className="inline-flex items-center gap-2">
              <BookOpen className="h-3.5 w-3.5 text-[#9e1f2e]" />
              <span>Rick&apos;s Introduction to CHESSIE&apos;s Alpha</span>
            </span>
            {showRickIntro ? (
              <ChevronUp className="h-4 w-4 text-[#787062]" />
            ) : (
              <ChevronDown className="h-4 w-4 text-[#787062]" />
            )}
          </button>

          {showRickIntro ? (
            <div className="border-t border-[#e8dec7] px-4 py-3 text-xs leading-relaxed text-[#4f4638]">
              <blockquote className="space-y-2.5 border-l-2 border-[#c9a256] pl-3.5 italic">
                <p>
                  Reproduced from last year&apos;s introduction to CHESSIE&apos;s Alpha: What is
                  &ldquo;alpha&rdquo; in finance? It&apos;s a measure of performance versus a
                  benchmark or default performance. In other words, it&apos;s a way to see if a
                  manager can beat the market in a sustained manner. Today, I am presenting an
                  application of alpha to fantasy football. But instead of{' '}
                  <a
                    href="https://www.investopedia.com/terms/j/jensensmeasure.asp"
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-0.5 font-semibold text-[#9e1f2e] not-italic underline decoration-[#d6be88] hover:text-[#7a1622]"
                  >
                    Jensen&apos;s Alpha
                    <ExternalLink className="h-2.5 w-2.5" />
                  </a>
                  , I am presenting CHESSIE&apos;s Alpha. CHESSIE&apos;s Alpha, of which
                  &ldquo;CHESSIE&rdquo; stands for Characterizing Heuristic Exercises in Start/Sit
                  Individual Endeavors, is a measure of start/sit alpha. It is not a measure of
                  start/sit accuracy (Sleeper already tracks that). But rather, did the lineup you
                  chose to start outperform a lineup based on optimizing the projected points from
                  Sleeper? CHESSIE&apos;s Alpha looks at your team&apos;s actual score each week,
                  and then compares that to what the actual score would have been if you&apos;d
                  started the lineup that would&apos;ve maximized projected points. If you have a
                  positive Alpha, you generated additional value for your team by making a choice
                  counter to what the computer recommended, and that choice turning out to be
                  right. If you have negative Alpha, you should&apos;ve started what Sleeper
                  suggested. Don&apos;t be too upset with yourselves if you&apos;re in the
                  negatives. There&apos;s some inherent downward drag that occurs because real life
                  tends to be more complicated. Timing of games and injuries for instance make it
                  difficult to know if someone will start, and more importantly what their
                  projections will end up being on gameday. Plus, Sleeper&apos;s record of
                  historical projected points sometimes gets wonky so there is a bit of noise in
                  the data.
                </p>
                <p>
                  To put this all another way, the amount of points your team scores is a function
                  of 1) the players you have and 2) which players you chose to start. CHESSIE&apos;s
                  Alpha shows how much value you gained or lost for your team by manipulating that
                  2nd part in a way contrary to how Sleeper would have set your lineup.
                </p>
              </blockquote>
              <div className="mt-2.5 text-right text-[11px] font-semibold text-[#787062]">
                — Rick, Creator of CHESSIE&apos;s Alpha
              </div>
            </div>
          ) : null}
        </div>
      </section>

      {/* Headline KPI Cards */}
      {headlines ? (
        <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-2xl border border-[#dfd2b8] bg-[#fffdf9] p-4 shadow-xs">
            <div className="flex items-center justify-between text-xs text-[#645b4e]">
              <span className="font-medium">Top Alpha Generator</span>
              <Sparkles className="h-4 w-4 text-[#146c43]" />
            </div>
            <div
              className={`mt-2 font-mono text-2xl font-bold ${alphaColorClass(
                headlines.leader.totalAlpha
              )}`}
            >
              {formatAlpha(headlines.leader.totalAlpha)} pts
            </div>
            <button
              type="button"
              onClick={() => setSpotlightOwner(headlines.leader.owner)}
              className="mt-1 truncate font-serif text-sm font-semibold text-[#1c1915] hover:text-[#9e1f2e]"
            >
              @{headlines.leader.owner}
            </button>
            <div className="text-[11px] text-[#787062]">
              {formatAlpha(headlines.leader.avgWeeklyAlpha)}/wk ·{' '}
              {headlines.leader.overrideWinRatePct.toFixed(0)}% hit rate on overrides
            </div>
          </div>

          <div className="rounded-2xl border border-[#dfd2b8] bg-[#fffdf9] p-4 shadow-xs">
            <div className="flex items-center justify-between text-xs text-[#645b4e]">
              <span className="font-medium">Biggest Butlerian</span>
              <Flame className="h-4 w-4 text-[#b45309]" />
            </div>
            <div className="mt-2 font-mono text-2xl font-bold text-[#1c1915]">
              {headlines.mostOverrides.totalSwaps} swaps
            </div>
            <button
              type="button"
              onClick={() => setSpotlightOwner(headlines.mostOverrides.owner)}
              className="mt-1 truncate font-serif text-sm font-semibold text-[#1c1915] hover:text-[#9e1f2e]"
            >
              @{headlines.mostOverrides.owner}
            </button>
            <div className="text-[11px] text-[#787062]">
              {headlines.mostOverrides.overrideWeeks}/{headlines.mostOverrides.weeksPlayed} weeks
              overrode Sleeper ({formatAlpha(headlines.mostOverrides.totalAlpha)} pts)
            </div>
          </div>

          <div className="rounded-2xl border border-[#dfd2b8] bg-[#fffdf9] p-4 shadow-xs">
            <div className="flex items-center justify-between text-xs text-[#645b4e]">
              <span className="font-medium">Best Single-Week Call</span>
              <TrendingUp className="h-4 w-4 text-[#146c43]" />
            </div>
            {headlines.topCall ? (
              <>
                <div className="mt-2 font-mono text-2xl font-bold text-[#146c43]">
                  {formatAlpha(headlines.topCall.chessiesAlpha)} pts
                </div>
                <button
                  type="button"
                  onClick={() => setSpotlightOwner(headlines.topCall!.owner)}
                  className="mt-1 truncate font-serif text-sm font-semibold text-[#1c1915] hover:text-[#9e1f2e]"
                >
                  @{headlines.topCall.owner} · {headlines.topCall.season} Wk{' '}
                  {headlines.topCall.week}
                </button>
                <div className="truncate text-[11px] text-[#787062]">
                  Started{' '}
                  {headlines.topCall.swappedIn.map((p) => p.name).slice(0, 2).join(', ') || '—'}
                </div>
              </>
            ) : (
              <div className="mt-2 text-sm text-[#787062]">No positive overrides yet</div>
            )}
          </div>

          <div className="rounded-2xl border border-[#dfd2b8] bg-[#fffdf9] p-4 shadow-xs">
            <div className="flex items-center justify-between text-xs text-[#645b4e]">
              <span className="font-medium">League Avg Alpha</span>
              <Scale className="h-4 w-4 text-[#855a10]" />
            </div>
            <div
              className={`mt-2 font-mono text-2xl font-bold ${alphaColorClass(
                headlines.leagueAvg
              )}`}
            >
              {formatAlpha(headlines.leagueAvg)} pts
            </div>
            <div className="mt-1 font-serif text-sm font-semibold text-[#1c1915]">
              {seasonLabel}
            </div>
            <div className="text-[11px] text-[#787062]">
              {report.weeksCount} scored week{report.weeksCount === 1 ? '' : 's'} · reflects
              gameday injury/noise drag
            </div>
          </div>
        </section>
      ) : null}

      {/* Cumulative CHESSIE's Alpha Over the Course of the Season */}
      <section className="min-w-0 rounded-2xl border border-[#dfd2b8] bg-[#fffdf9] p-3.5 shadow-sm shadow-[#3d2e17]/5 sm:p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h3 className="font-serif text-base font-bold text-[#1c1915]">
              {chartMode === 'cumulative'
                ? `Cumulative CHESSIE's Alpha Over the Season — ${seasonLabel}`
                : `Weekly CHESSIE's Alpha Swings — ${seasonLabel}`}
            </h3>
            <p className="mt-0.5 text-xs text-[#645b4e]">
              Above 0 = beating Sleeper&apos;s projected-optimal lineup · Below 0 = should have
              followed Sleeper&apos;s projection. Click manager chips to isolate lines.
            </p>
          </div>
          <div className="inline-flex self-center rounded-xl border border-[#dfd2b8] bg-[#f8f3e8] p-0.5 text-xs sm:self-auto">
            <button
              type="button"
              onClick={() => setChartMode('cumulative')}
              className={`rounded-lg px-3 py-1 font-semibold transition ${
                chartMode === 'cumulative'
                  ? 'bg-[#9e1f2e] text-white'
                  : 'text-[#645b4e] hover:text-[#1c1915]'
              }`}
            >
              Cumulative
            </button>
            <button
              type="button"
              onClick={() => setChartMode('weekly')}
              className={`rounded-lg px-3 py-1 font-semibold transition ${
                chartMode === 'weekly'
                  ? 'bg-[#9e1f2e] text-white'
                  : 'text-[#645b4e] hover:text-[#1c1915]'
              }`}
            >
              Weekly
            </button>
          </div>
        </div>

        {/* Manager Filter Pills */}
        <TeamLineFilterBar
          owners={teamOwners}
          selectedOwners={selectedOwners}
          colorMap={colorMap}
          teamNameByOwner={teamNameByOwner}
          onChangeSelected={setSelectedOwners}
          presets={[
            {
              label: 'Top 3 & Bottom 2',
              onClick: () =>
                setSelectedOwners(
                  new Set([
                    ...teams.slice(0, 3).map((t) => t.owner),
                    ...teams.slice(-2).map((t) => t.owner),
                  ])
                ),
            },
          ]}
          className="mt-4"
        />

        <div className="mt-4 h-[280px] w-full min-w-0 overflow-hidden sm:h-[360px]">
          {visibleOwners.length === 0 ? (
            <div className="flex h-full items-center justify-center rounded-xl border border-dashed border-[#dfd2b8] bg-[#faf6ee]/60 text-xs text-[#645b4e]">
              No teams selected — pick one or more teams above, or click <strong className="mx-1">All</strong>.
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
                <CartesianGrid strokeDasharray="3 3" stroke="#e8dec7" />
                <XAxis
                  dataKey="label"
                  tick={{ fontSize: isMobile ? 10 : 11, fill: '#645b4e' }}
                  stroke="#cbbba0"
                  minTickGap={isMobile ? 28 : 14}
                />
                <YAxis
                  width={isMobile ? 38 : 48}
                  tick={{ fontSize: isMobile ? 10 : 11, fill: '#645b4e' }}
                  stroke="#cbbba0"
                  tickFormatter={(v) => `${v > 0 ? '+' : ''}${v}`}
                />
                <ReferenceLine y={0} stroke="#1c1915" strokeWidth={1.25} strokeDasharray="4 4" />
                <Tooltip
                  allowEscapeViewBox={{ x: false, y: false }}
                  wrapperStyle={{ maxWidth: '85vw', zIndex: 20 }}
                  contentStyle={{
                    backgroundColor: '#fffdf9',
                    borderColor: '#d7c9ae',
                    borderRadius: 12,
                    fontSize: isMobile ? 11 : 12,
                  }}
                  formatter={(value: unknown, name: unknown) => [
                    `${formatAlpha(Number(value ?? 0))} pts`,
                    String(name),
                  ]}
                />
                {visibleOwners.map((owner) => (
                  <Line
                    key={owner}
                    type="monotone"
                    dataKey={owner}
                    name={owner}
                    stroke={colorMap[owner] ?? '#9e1f2e'}
                    strokeWidth={
                      visibleOwners.length === 1 || owner === activeOwner ? 3 : 1.9
                    }
                    dot={isMobile ? false : { r: 2.5 }}
                    activeDot={{ r: 5 }}
                  />
                ))}
              </LineChart>
            </ResponsiveContainer>
          )}
        </div>
      </section>

      {/* Season Totals Bar Chart + Leaderboard */}
      <section className="grid gap-6 lg:grid-cols-5">
        <div className="flex min-w-0 flex-col rounded-2xl border border-[#dfd2b8] bg-[#fffdf9] p-3.5 shadow-sm shadow-[#3d2e17]/5 sm:p-5 lg:col-span-2">
          <h3 className="font-serif text-base font-bold text-[#1c1915]">
            Total CHESSIE&apos;s Alpha by Manager
          </h3>
          <p className="mt-0.5 text-xs text-[#645b4e]">
            Net points gained (+) or lost (−) vs. Sleeper&apos;s projected-optimal lineup.
          </p>
          <div className="relative mt-4 min-h-[340px] w-full min-w-0 flex-1 overflow-hidden">
            <div className="absolute inset-0">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={barData}
                  layout="vertical"
                  barCategoryGap="24%"
                  margin={
                    isMobile
                      ? { top: 4, right: 10, left: 0, bottom: 4 }
                      : { top: 4, right: 16, left: 6, bottom: 4 }
                  }
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#e8dec7" horizontal={false} />
                  <XAxis
                    type="number"
                    tick={{ fontSize: isMobile ? 10 : 11, fill: '#645b4e' }}
                    stroke="#cbbba0"
                    tickFormatter={(v) => `${v > 0 ? '+' : ''}${v}`}
                  />
                  <YAxis
                    type="category"
                    dataKey="owner"
                    width={isMobile ? 76 : 104}
                    tick={{ fontSize: isMobile ? 10 : 11, fill: '#1c1915', fontWeight: 500 }}
                    tickFormatter={(v) => (isMobile ? truncateChartLabel(String(v), 10) : String(v))}
                    stroke="#cbbba0"
                  />
                  <ReferenceLine x={0} stroke="#1c1915" strokeWidth={1.25} />
                  <Tooltip
                    allowEscapeViewBox={{ x: false, y: false }}
                    contentStyle={{
                      backgroundColor: '#fffdf9',
                      borderColor: '#d7c9ae',
                      borderRadius: 12,
                      fontSize: 12,
                    }}
                    formatter={(value: unknown) => [
                      `${formatAlpha(Number(value ?? 0))} pts`,
                      "CHESSIE's Alpha",
                    ]}
                  />
                  <Bar dataKey="totalAlpha" maxBarSize={24} radius={[4, 4, 4, 4]}>
                    {barData.map((entry) => (
                      <Cell
                        key={entry.owner}
                        fill={entry.totalAlpha >= 0 ? '#146c43' : '#a61c2b'}
                        fillOpacity={entry.owner === activeOwner ? 1 : 0.8}
                        className="cursor-pointer"
                        onClick={() => setSpotlightOwner(entry.owner)}
                      />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>

        {/* Sortable Leaderboard Table */}
        <div className="min-w-0 rounded-2xl border border-[#dfd2b8] bg-[#fffdf9] p-3.5 shadow-sm shadow-[#3d2e17]/5 sm:p-5 lg:col-span-3">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="font-serif text-base font-bold text-[#1c1915]">
                CHESSIE&apos;s Alpha Standings — {seasonLabel}
              </h3>
              <p className="mt-0.5 text-xs text-[#645b4e]">
                Click any manager row to inspect their weekly start/sit overrides below.
              </p>
            </div>
          </div>

          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#e5d9bf] text-[11px] text-[#645b4e]">
                  <th className="px-2 py-2">
                    <SortHeader
                      label="Manager"
                      columnKey="owner"
                      activeKey={leaderboardSort.sortKey}
                      direction={leaderboardSort.sortDir}
                      onSort={leaderboardSort.toggleSort}
                      align="left"
                    />
                  </th>
                  <th className="px-2 py-2">
                    <SortHeader
                      label="Total Alpha"
                      columnKey="totalAlpha"
                      activeKey={leaderboardSort.sortKey}
                      direction={leaderboardSort.sortDir}
                      onSort={leaderboardSort.toggleSort}
                      align="right"
                    />
                  </th>
                  <th className="px-2 py-2">
                    <SortHeader
                      label="Avg / Wk"
                      columnKey="avgWeeklyAlpha"
                      activeKey={leaderboardSort.sortKey}
                      direction={leaderboardSort.sortDir}
                      onSort={leaderboardSort.toggleSort}
                      align="right"
                    />
                  </th>
                  {weekScope === 'all' ? (
                    <>
                      <th className="px-2 py-2">
                        <SortHeader
                          label="Reg"
                          columnKey="regularSeasonAlpha"
                          activeKey={leaderboardSort.sortKey}
                          direction={leaderboardSort.sortDir}
                          onSort={leaderboardSort.toggleSort}
                          align="right"
                        />
                      </th>
                      <th className="px-2 py-2">
                        <SortHeader
                          label="Playoffs"
                          columnKey="playoffAlpha"
                          activeKey={leaderboardSort.sortKey}
                          direction={leaderboardSort.sortDir}
                          onSort={leaderboardSort.toggleSort}
                          align="right"
                        />
                      </th>
                    </>
                  ) : null}
                  <th className="px-2 py-2">
                    <SortHeader
                      label="Swaps"
                      columnKey="totalSwaps"
                      activeKey={leaderboardSort.sortKey}
                      direction={leaderboardSort.sortDir}
                      onSort={leaderboardSort.toggleSort}
                      align="right"
                    />
                  </th>
                  <th className="px-2 py-2">
                    <SortHeader
                      label="Swap %"
                      title="Percent of matchups where manager made at least one start/sit swap"
                      columnKey="swapRatePct"
                      activeKey={leaderboardSort.sortKey}
                      direction={leaderboardSort.sortDir}
                      onSort={leaderboardSort.toggleSort}
                      align="right"
                    />
                  </th>
                  <th className="px-2 py-2">
                    <SortHeader
                      label="Hit %"
                      title="Percent of swap matchups that produced positive CHESSIE's Alpha"
                      columnKey="overrideWinRatePct"
                      activeKey={leaderboardSort.sortKey}
                      direction={leaderboardSort.sortDir}
                      onSort={leaderboardSort.toggleSort}
                      align="right"
                    />
                  </th>
                  <th className="px-2 py-2">
                    <SortHeader
                      label="W/L Flips"
                      columnKey="netFlips"
                      activeKey={leaderboardSort.sortKey}
                      direction={leaderboardSort.sortDir}
                      onSort={leaderboardSort.toggleSort}
                      align="right"
                    />
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#efe6d2]">
                {leaderboardSort.sortedRows.map((t) => {
                  const isSelected = t.owner === activeOwner;
                  const netFlips = t.winsGainedFromAlpha - t.lossesFromNegativeAlpha;
                  const swapRatePct =
                    t.weeksPlayed > 0 ? (t.overrideWeeks / t.weeksPlayed) * 100 : 0;
                  return (
                    <tr
                      key={t.owner}
                      onClick={() => setSpotlightOwner(t.owner)}
                      className={`cursor-pointer transition ${
                        isSelected ? 'bg-amber-50/80' : 'hover:bg-[#faf5ea]'
                      }`}
                    >
                      <td className="px-2 py-2.5">
                        <div className="flex items-center gap-2">
                          <span
                            className="h-2.5 w-2.5 shrink-0 rounded-full"
                            style={{ backgroundColor: colorMap[t.owner] ?? '#9e1f2e' }}
                          />
                          <div className="min-w-0">
                            <div className="truncate font-semibold text-[#1c1915]">
                              {t.owner}
                            </div>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onSelectTeam(t.owner);
                              }}
                              className="truncate text-[10px] text-[#787062] hover:text-[#9e1f2e] hover:underline"
                            >
                              {t.teamName}
                            </button>
                          </div>
                        </div>
                      </td>
                      <td
                        className={`px-2 py-2.5 text-right font-mono font-bold ${alphaColorClass(
                          t.totalAlpha
                        )}`}
                      >
                        {formatAlpha(t.totalAlpha)}
                      </td>
                      <td
                        className={`px-2 py-2.5 text-right font-mono ${alphaColorClass(
                          t.avgWeeklyAlpha
                        )}`}
                      >
                        {formatAlpha(t.avgWeeklyAlpha)}
                      </td>
                      {weekScope === 'all' ? (
                        <>
                          <td
                            className={`px-2 py-2.5 text-right font-mono ${alphaColorClass(
                              t.regularSeasonAlpha
                            )}`}
                          >
                            {formatAlpha(t.regularSeasonAlpha)}
                          </td>
                          <td
                            className={`px-2 py-2.5 text-right font-mono ${alphaColorClass(
                              t.playoffAlpha
                            )}`}
                          >
                            {formatAlpha(t.playoffAlpha)}
                          </td>
                        </>
                      ) : null}
                      <td className="px-2 py-2.5 text-right font-mono text-[#3f382d]">
                        {t.totalSwaps}
                      </td>
                      <td
                        title={`${t.overrideWeeks} of ${t.weeksPlayed} matchups with ≥1 swap`}
                        className="px-2 py-2.5 text-right font-mono text-[#3f382d]"
                      >
                        {swapRatePct.toFixed(0)}%
                      </td>
                      <td
                        title={`${t.positiveOverrideWeeks} of ${t.overrideWeeks} swap matchups with positive alpha`}
                        className="px-2 py-2.5 text-right font-mono text-[#3f382d]"
                      >
                        {t.overrideWinRatePct.toFixed(0)}%
                      </td>
                      <td className="px-2 py-2.5 text-right font-mono">
                        {t.winsGainedFromAlpha > 0 || t.lossesFromNegativeAlpha > 0 ? (
                          <span className={alphaColorClass(netFlips)}>
                            +{t.winsGainedFromAlpha} / −{t.lossesFromNegativeAlpha}
                          </span>
                        ) : (
                          <span className="text-[#9c9282]">0</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {/* Manager Weekly Spotlight & Start/Sit Audit */}
      {activeTeam ? (
        <section className="min-w-0 rounded-2xl border border-[#dfd2b8] bg-[#fffdf9] p-3.5 shadow-sm shadow-[#3d2e17]/5 sm:p-5">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h3 className="font-serif text-base font-bold text-[#1c1915]">
                Manager Start/Sit Audit — @{activeTeam.owner} ({activeTeam.teamName})
              </h3>
              <p className="mt-0.5 text-xs text-[#645b4e]">
                Week-by-week CHESSIE&apos;s Alpha and the exact players started over Sleeper&apos;s
                projected-optimal recommendations.
              </p>
            </div>
            <select
              value={activeOwner}
              onChange={(e) => setSpotlightOwner(e.target.value)}
              className="max-w-full self-center rounded-xl border border-[#d7c9ae] bg-[#fffdf9] px-3 py-1.5 text-xs font-semibold text-[#1c1915] focus:border-[#9e1f2e] focus:outline-none sm:self-auto"
            >
              {teams.map((t) => (
                <option key={t.owner} value={t.owner}>
                  @{t.owner} ({formatAlpha(t.totalAlpha)} pts)
                </option>
              ))}
            </select>
          </div>

          {/* Per-week bar chart for active manager */}
          <div className="mt-4 h-[190px] w-full min-w-0 overflow-hidden sm:h-[210px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={activeTeam.weekly.map((w) => ({
                  label: seasonScope === 'allTime' ? `'${String(w.season).slice(-2)} W${w.week}` : `Wk ${w.week}`,
                  alpha: w.chessiesAlpha,
                  cumulative: w.cumulativeAlpha,
                }))}
                margin={
                  isMobile
                    ? { top: 8, right: 6, left: 0, bottom: 4 }
                    : { top: 8, right: 16, left: 4, bottom: 4 }
                }
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#e8dec7" />
                <XAxis
                  dataKey="label"
                  tick={{ fontSize: isMobile ? 10 : 11, fill: '#645b4e' }}
                  stroke="#cbbba0"
                  minTickGap={isMobile ? 22 : 8}
                />
                <YAxis
                  width={isMobile ? 36 : 48}
                  tick={{ fontSize: isMobile ? 10 : 11, fill: '#645b4e' }}
                  stroke="#cbbba0"
                  tickFormatter={(v) => `${v > 0 ? '+' : ''}${v}`}
                />
                <ReferenceLine y={0} stroke="#1c1915" strokeWidth={1.2} />
                <Tooltip
                  allowEscapeViewBox={{ x: false, y: false }}
                  contentStyle={{
                    backgroundColor: '#fffdf9',
                    borderColor: '#d7c9ae',
                    borderRadius: 12,
                    fontSize: 12,
                  }}
                  formatter={(value: unknown, name: unknown) => [
                    `${formatAlpha(Number(value ?? 0))} pts`,
                    name === 'alpha' ? 'Weekly Alpha' : 'Cumulative Alpha',
                  ]}
                />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Bar dataKey="alpha" name="Weekly Alpha" radius={[3, 3, 0, 0]}>
                  {activeTeam.weekly.map((w) => (
                    <Cell
                      key={`${w.season}-${w.week}`}
                      fill={w.chessiesAlpha >= 0 ? '#146c43' : '#a61c2b'}
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>

          {/* Manager Stan & Not a Fan Most-Frequent Overrides */}
          <div className="mt-5 grid gap-4 md:grid-cols-2">
            <OverrideBiasCard
              key={`lover-${activeOwner}-${seasonScope}-${weekScope}`}
              title="Stan"
              subtitle="Most frequently started over Sleeper's recommendation"
              emptyText="No overrides starting a lower-projected player in this scope."
              entries={overrideBias.lovers}
              kind="lover"
              showSeasonPrefix={seasonScope === 'allTime'}
            />
            <OverrideBiasCard
              key={`hater-${activeOwner}-${seasonScope}-${weekScope}`}
              title="Not a Fan"
              subtitle="Most frequently benched despite Sleeper's recommendation"
              emptyText="No overrides benching a higher-projected player in this scope."
              entries={overrideBias.haters}
              kind="hater"
              showSeasonPrefix={seasonScope === 'allTime'}
            />
          </div>

          {/* Weekly Detail Table */}
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#e5d9bf] text-[11px] text-[#645b4e]">
                  <th className="px-2 py-2 font-semibold">Week</th>
                  <th className="px-2 py-2 font-semibold">Res</th>
                  <th className="px-2 py-2 text-right font-semibold">Actual</th>
                  <th className="px-2 py-2 text-right font-semibold">Sleeper Opt</th>
                  <th className="px-2 py-2 text-right font-semibold">Alpha</th>
                  <th className="px-2 py-2 text-right font-semibold">Cumul.</th>
                  <th className="px-2 py-2 font-semibold">Started</th>
                  <th className="px-2 py-2 font-semibold">Benched</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#efe6d2]">
                {activeTeam.weekly.map((w) => (
                  <tr key={`${w.season}-${w.week}`} className="align-top hover:bg-[#faf5ea]">
                    <td className="px-2 py-2 font-mono font-semibold whitespace-nowrap text-[#1c1915]">
                      {seasonScope === 'allTime' ? `${w.season} ` : ''}Wk {w.week}
                      {w.isPlayoff ? (
                        <span className="ml-1 rounded bg-amber-100 px-1 py-0.5 text-[9px] font-bold text-[#855a10] uppercase">
                          PO
                        </span>
                      ) : null}
                    </td>
                    <td className="px-2 py-2 whitespace-nowrap">
                      {w.result ? (
                        <span
                          className={`inline-block rounded px-1.5 py-0.5 font-mono text-[10px] font-bold ${
                            w.result === 'W'
                              ? 'bg-emerald-50 text-[#146c43]'
                              : w.result === 'L'
                                ? 'bg-rose-50 text-[#a61c2b]'
                                : 'bg-stone-100 text-[#645b4e]'
                          }`}
                        >
                          {w.result}
                        </span>
                      ) : (
                        '—'
                      )}
                      {w.outcomeImpact === 'won_by_alpha' ? (
                        <span
                          title="Your start/sit override won you this matchup!"
                          className="ml-1 rounded bg-emerald-100 px-1 py-0.5 text-[9px] font-bold text-[#146c43]"
                        >
                          +W
                        </span>
                      ) : w.outcomeImpact === 'lost_by_alpha' ? (
                        <span
                          title="Starting Sleeper's projected lineup would have won this matchup"
                          className="ml-1 rounded bg-rose-100 px-1 py-0.5 text-[9px] font-bold text-[#a61c2b]"
                        >
                          −W
                        </span>
                      ) : null}
                    </td>
                    <td className="px-2 py-2 text-right font-mono text-[#1c1915]">
                      {w.actualPoints.toFixed(2)}
                    </td>
                    <td className="px-2 py-2 text-right font-mono text-[#645b4e]">
                      {w.projOptimalActualPoints.toFixed(2)}
                    </td>
                    <td
                      className={`px-2 py-2 text-right font-mono font-bold ${alphaColorClass(
                        w.chessiesAlpha
                      )}`}
                    >
                      {formatAlpha(w.chessiesAlpha)}
                    </td>
                    <td
                      className={`px-2 py-2 text-right font-mono ${alphaColorClass(
                        w.cumulativeAlpha
                      )}`}
                    >
                      {formatAlpha(w.cumulativeAlpha)}
                    </td>
                    <td className="px-2 py-2">
                      {w.swappedIn.length > 0 ? (
                        <div className="flex flex-wrap gap-1">
                          {w.swappedIn.map((p) => (
                            <SwapChip key={p.sleeperPlayerId} player={p} kind="in" />
                          ))}
                        </div>
                      ) : (
                        <span className="text-[11px] text-[#9c9282]">Chalk picks</span>
                      )}
                    </td>
                    <td className="px-2 py-2">
                      {w.swappedOut.length > 0 ? (
                        <div className="flex flex-wrap gap-1">
                          {w.swappedOut.map((p) => (
                            <SwapChip key={p.sleeperPlayerId} player={p} kind="out" />
                          ))}
                        </div>
                      ) : (
                        <span className="text-[11px] text-[#9c9282]">—</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ) : null}

      {/* Hall of Fame vs Hall of Shame Single-Week Overrides */}
      <section className="grid gap-6 lg:grid-cols-2">
        <CallListCard
          title="Best Start/Sit Overrides (Top +Alpha Weeks)"
          icon={<TrendingUp className="h-4 w-4 text-[#146c43]" />}
          calls={report.bestCalls}
          onPickOwner={setSpotlightOwner}
          positive
        />
        <CallListCard
          title="Costliest Start/Sit Overrides (Worst −Alpha Weeks)"
          icon={<TrendingDown className="h-4 w-4 text-[#a61c2b]" />}
          calls={report.worstCalls}
          onPickOwner={setSpotlightOwner}
          positive={false}
        />
      </section>
    </div>
  );
}

function OverrideBiasCard({
  title,
  subtitle,
  emptyText,
  entries,
  kind,
  showSeasonPrefix,
}: {
  title: string;
  subtitle: string;
  emptyText: string;
  entries: ManagerOverrideBiasEntry[];
  kind: 'lover' | 'hater';
  showSeasonPrefix: boolean;
}) {
  const [expanded, setExpanded] = useState(false);
  const visible = expanded ? entries : entries.slice(0, 5);
  const isLover = kind === 'lover';

  return (
    <div
      className={`min-w-0 rounded-xl border p-3.5 sm:p-4 ${
        isLover
          ? 'border-emerald-200/80 bg-emerald-50/30'
          : 'border-rose-200/80 bg-rose-50/30'
      }`}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2">
          <div
            className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border ${
              isLover
                ? 'border-emerald-200 bg-emerald-100/70 text-[#146c43]'
                : 'border-rose-200 bg-rose-100/70 text-[#a61c2b]'
            }`}
          >
            {isLover ? <Heart className="h-3.5 w-3.5" /> : <HeartCrack className="h-3.5 w-3.5" />}
          </div>
          <div>
            <h4 className="font-serif text-sm font-bold text-[#1c1915]">{title}</h4>
            <p className="text-[11px] text-[#645b4e]">{subtitle}</p>
          </div>
        </div>
        {entries.length > 0 ? (
          <span className="rounded-full border border-[#dfd2b8] bg-[#fffdf9] px-2 py-0.5 font-mono text-[10px] font-semibold text-[#645b4e]">
            {entries.length} {entries.length === 1 ? 'player' : 'players'}
          </span>
        ) : null}
      </div>

      {entries.length === 0 ? (
        <p className="mt-3 text-xs text-[#787062]">{emptyText}</p>
      ) : (
        <div className="mt-3 space-y-2">
          <div className="flex items-center justify-between px-1 text-[10px] text-[#787062]">
            <span>Overrides · Player</span>
            <span>Avg pts (avg proj) · Net α</span>
          </div>
          {visible.map((entry) => (
            <div
              key={entry.sleeperPlayerId}
              className="rounded-lg border border-[#e6dac3] bg-[#fffdf9] px-3 py-2"
            >
              <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
                <div className="flex min-w-0 items-center gap-1.5">
                  <span
                    className={`inline-flex shrink-0 items-center justify-center rounded-md px-1.5 py-0.5 font-mono text-[10px] font-bold ${
                      isLover
                        ? 'bg-emerald-100 text-[#146c43]'
                        : 'bg-rose-100 text-[#a61c2b]'
                    }`}
                  >
                    {entry.count}×
                  </span>
                  <PositionBadge position={entry.position} />
                  <span className="truncate text-xs font-semibold text-[#1c1915]">
                    {entry.name}
                  </span>
                </div>
                <div className="flex shrink-0 items-center gap-2 text-[11px]">
                  <span
                    title={`Average actual (${entry.avgActualPoints.toFixed(1)} pts) vs. average projected (${entry.avgProjectedPoints.toFixed(1)} pts) across ${entry.count} override ${entry.count === 1 ? 'week' : 'weeks'}`}
                    className="font-mono text-[#645b4e]"
                  >
                    avg {entry.avgActualPoints.toFixed(1)}{' '}
                    <span className="opacity-75">
                      (proj {entry.avgProjectedPoints.toFixed(1)})
                    </span>
                  </span>
                  <span
                    title="Cumulative CHESSIE's Alpha across weeks this player was overridden"
                    className={`font-mono font-bold ${alphaColorClass(entry.netWeekAlpha)}`}
                  >
                    {formatAlpha(entry.netWeekAlpha)} α
                  </span>
                </div>
              </div>
              <div className="mt-1.5 flex flex-wrap gap-1">
                {entry.weeks.map((wk) => (
                  <span
                    key={`${wk.season}-${wk.week}`}
                    title={`${wk.season} Wk ${wk.week}: scored ${wk.actualPoints.toFixed(1)} (proj ${wk.projectedPoints.toFixed(1)}), week Alpha ${formatAlpha(wk.weekAlpha)}`}
                    className="rounded border border-[#e8dec7] bg-[#faf5ea] px-1.5 py-0.5 font-mono text-[9.5px] text-[#5e5548]"
                  >
                    {showSeasonPrefix ? `'${String(wk.season).slice(-2)} W${wk.week}` : `Wk ${wk.week}`}
                  </span>
                ))}
              </div>
            </div>
          ))}
          {entries.length > 5 ? (
            <button
              type="button"
              onClick={() => setExpanded((prev) => !prev)}
              className="w-full rounded-lg border border-[#dfd2b8] bg-[#fffdf9] py-1 text-[11px] font-semibold text-[#645b4e] transition hover:border-[#c8b288] hover:text-[#1c1915]"
            >
              {expanded ? 'Show top 5' : `Show all ${entries.length} players`}
            </button>
          ) : null}
        </div>
      )}
    </div>
  );
}

function SwapChip({ player, kind }: { player: ChessiesPlayerSwap; kind: 'in' | 'out' }) {
  const isEspnFallback = player.projectionSource === 'espn_fallback';
  const isEmpty = Boolean(player.isEmptySlot);
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-lg border px-1.5 py-0.5 text-[10px] ${
        isEmpty
          ? 'border-dashed border-rose-300 bg-rose-50/70 text-[#7f1d28]'
          : kind === 'in'
            ? 'border-emerald-200 bg-emerald-50/70 text-[#1c1915]'
            : 'border-rose-200 bg-rose-50/70 text-[#1c1915]'
      }`}
    >
      <PositionBadge position={player.position} />
      <span className={isEmpty ? 'font-semibold italic' : 'font-semibold'}>
        {player.name}
      </span>
      <span className="inline-flex items-center gap-1 font-mono text-[#645b4e]">
        <span>{player.actualPoints.toFixed(1)}</span>
        <span className="inline-flex items-center gap-0.5 opacity-80">
          (p:{player.projectedPoints.toFixed(2)}
          {isEspnFallback ? (
            <span
              title="Projection backfilled from ESPN historical pre-game data (Sleeper archive returned 0.0)"
              className="ml-0.5 rounded border border-sky-300 bg-sky-50 px-1 py-0 text-[8.5px] font-bold text-sky-800"
            >
              ESPN
            </span>
          ) : null}
          )
        </span>
      </span>
    </span>
  );
}

function CallListCard({
  title,
  icon,
  calls,
  onPickOwner,
  positive,
}: {
  title: string;
  icon: React.ReactNode;
  calls: TeamChessiesWeek[];
  onPickOwner: (owner: string) => void;
  positive: boolean;
}) {
  return (
    <div className="min-w-0 rounded-2xl border border-[#dfd2b8] bg-[#fffdf9] p-3.5 shadow-sm shadow-[#3d2e17]/5 sm:p-5">
      <div className="flex items-center gap-2">
        {icon}
        <h3 className="font-serif text-base font-bold text-[#1c1915]">{title}</h3>
      </div>
      {calls.length === 0 ? (
        <p className="mt-3 text-xs text-[#787062]">No qualifying weeks in this scope.</p>
      ) : (
        <div className="mt-3 space-y-2.5">
          {calls.map((c) => (
            <div
              key={`${c.season}-${c.week}-${c.owner}`}
              onClick={() => onPickOwner(c.owner)}
              className="cursor-pointer rounded-xl border border-[#ebe1cc] bg-[#fcf9f2] p-3 transition hover:border-[#c8b288]"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="text-xs font-semibold text-[#1c1915]">
                  @{c.owner}{' '}
                  <span className="font-normal text-[#787062]">
                    · {c.season} Week {c.week}
                    {c.isPlayoff ? ' (Playoffs)' : ''}
                  </span>
                </div>
                <span
                  className={`font-mono text-sm font-bold ${
                    positive ? 'text-[#146c43]' : 'text-[#a61c2b]'
                  }`}
                >
                  {formatAlpha(c.chessiesAlpha)} pts
                </span>
              </div>
              <div className="mt-1.5 flex flex-wrap items-center gap-1 text-[10px]">
                <span className="font-semibold text-[#645b4e]">Started:</span>
                {c.swappedIn.slice(0, 3).map((p) => (
                  <SwapChip key={p.sleeperPlayerId} player={p} kind="in" />
                ))}
              </div>
              <div className="mt-1 flex flex-wrap items-center gap-1 text-[10px]">
                <span className="font-semibold text-[#645b4e]">Over:</span>
                {c.swappedOut.slice(0, 3).map((p) => (
                  <SwapChip key={p.sleeperPlayerId} player={p} kind="out" />
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
