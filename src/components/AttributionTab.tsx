'use client';

import { useCallback, useMemo, useState } from 'react';
import Link from 'next/link';
import { usePersistedState } from '@/lib/usePersistedState';
import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  ArrowRight,
  Calendar,
  ChevronDown,
  ChevronUp,
  HelpCircle,
  Repeat2,
  Sparkles,
  TrendingUp,
} from 'lucide-react';
import {
  AnimatedDivergingBarChart,
  type AnimatedBarSeriesDef,
  type AnimatedDivergingBarRow,
} from './AnimatedBarCharts';
import { PositionBadge } from './PositionBadge';
import { SortHeader, useTableSort } from './SortableTable';
import {
  classifyAttributionArchetype,
  computeAttributionBenchmarks,
  getTopRosterMoveDays,
  summarizeAttribution,
  type AttributionArchetype,
} from '@/lib/analytics';
import { buildOwnerColorMap } from '@/lib/colors';
import {
  deltaColorClass,
  formatDelta,
  formatFullDate,
  formatShortDate,
  formatValue,
} from '@/lib/format';
import { buildSeasonHref } from '@/lib/navigation';
import { useIsMobile } from '@/lib/useIsMobile';
import { useNavigateToTeam } from '@/lib/useTeamNavigation';
import type {
  AttributionMoveAsset,
  AttributionMoveDayDetail,
  DailyAttributionRow,
  TeamAttributionSummary,
} from '@/lib/types';

interface AttributionTabProps {
  attributionRows: DailyAttributionRow[];
  moveDetails?: Record<string, AttributionMoveDayDetail>;
  teamNameByOwner: Record<string, string>;
  owners?: string[];
  colorMap?: Record<string, string>;
  selectedSeason?: number | 'all';
  onSelectTeam?: (owner: string) => void;
}

type ViewBasis = 'relative' | 'raw';

const ARCHETYPE_BADGE_STYLES: Record<AttributionArchetype['id'], string> = {
  outperformer: 'border-emerald-300 bg-emerald-50 text-emerald-800',
  resilient_core: 'border-sky-300 bg-sky-50 text-sky-800',
  deal_maker: 'border-amber-300 bg-amber-50 text-amber-800',
  headwind: 'border-rose-300 bg-rose-50 text-rose-800',
};

const ATTRIBUTION_BAR_SERIES: AnimatedBarSeriesDef[] = [
  { key: 'repricing', label: 'Held Asset Repricing', color: '#0284c7' },
  { key: 'netRosterChange', label: 'Net Roster Moves', color: '#ea580c' },
];

export function AttributionTab({
  attributionRows,
  moveDetails = {},
  teamNameByOwner,
  owners,
  colorMap: colorMapProp,
  selectedSeason,
  onSelectTeam: onSelectTeamProp,
}: AttributionTabProps) {
  const navigateToTeam = useNavigateToTeam(selectedSeason);
  const onSelectTeam = onSelectTeamProp ?? navigateToTeam;
  const isMobile = useIsMobile();
  const [expandedMoveKeys, setExpandedMoveKeys] = useState<Set<string>>(() => new Set());
  const toggleMoveExpanded = useCallback((key: string) => {
    setExpandedMoveKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }, []);
  const colorMap = useMemo(
    () =>
      colorMapProp ??
      buildOwnerColorMap(owners ?? Object.keys(teamNameByOwner)),
    [colorMapProp, owners, teamNameByOwner]
  );
  const [showExplainer, setShowExplainer] = usePersistedState<boolean>('attribution:showExplainer', false);
  const [basis, setBasis] = usePersistedState<ViewBasis>('attribution:basis', 'relative');

  const { summaries, cumulativeByOwner } = useMemo(
    () => summarizeAttribution(attributionRows),
    [attributionRows]
  );

  const benchmarks = useMemo(
    () => computeAttributionBenchmarks(summaries),
    [summaries]
  );

  type AttrSortKey = 'owner' | 'profile' | 'repricing' | 'netRosterChange' | 'totalValueChange';

  const getAttrSortValue = useCallback(
    (s: TeamAttributionSummary, key: AttrSortKey) => {
      if (key === 'owner') return s.owner;
      if (key === 'profile') {
        return classifyAttributionArchetype(s.repricing, s.netRosterChange, benchmarks).label;
      }
      if (key === 'repricing') {
        return basis === 'relative' ? s.repricing - benchmarks.avgRepricing : s.repricing;
      }
      if (key === 'netRosterChange') {
        return basis === 'relative'
          ? s.netRosterChange - benchmarks.avgNetRosterChange
          : s.netRosterChange;
      }
      return basis === 'relative'
        ? s.totalValueChange - benchmarks.avgTotalValueChange
        : s.totalValueChange;
    },
    [basis, benchmarks]
  );

  const {
    sortedRows: sortedSummaries,
    sortKey: attrSortKey,
    sortDir: attrSortDir,
    toggleSort: toggleAttrSort,
  } = useTableSort<TeamAttributionSummary, AttrSortKey>(
    summaries,
    'totalValueChange',
    'desc',
    getAttrSortValue,
    ['owner', 'profile']
  );

  const [spotlightOwner, setSpotlightOwner] = usePersistedState<string>(
    'attribution:spotlightOwner',
    summaries[0]?.owner ?? ''
  );

  const activeOwner = useMemo(() => {
    if (summaries.some((s) => s.owner === spotlightOwner)) return spotlightOwner;
    return summaries[0]?.owner ?? '';
  }, [summaries, spotlightOwner]);

  const activeSummary = useMemo(
    () => summaries.find((s) => s.owner === activeOwner) ?? null,
    [summaries, activeOwner]
  );

  const activeSeries = useMemo(
    () => (activeOwner ? cumulativeByOwner[activeOwner] ?? [] : []),
    [cumulativeByOwner, activeOwner]
  );

  const topMoveDays = useMemo(
    () => (activeOwner ? getTopRosterMoveDays(attributionRows, activeOwner, 6, moveDetails) : []),
    [attributionRows, activeOwner, moveDetails]
  );

  const dateWindow = useMemo(() => {
    if (attributionRows.length === 0) return null;
    const dates = attributionRows.map((r) => r.snapshot_date).sort();
    return { start: dates[0], end: dates[dates.length - 1] };
  }, [attributionRows]);

  const highlights = useMemo(() => {
    if (summaries.length === 0) return null;
    const bestRepricing = [...summaries].sort((a, b) => b.repricing - a.repricing)[0];
    const bestMoves = [...summaries].sort(
      (a, b) => b.netRosterChange - a.netRosterChange
    )[0];
    const biggestGainer = summaries[0];
    return { bestRepricing, bestMoves, biggestGainer };
  }, [summaries]);

  const attrBarRows = useMemo<AnimatedDivergingBarRow[]>(
    () =>
      sortedSummaries.map((s) => {
        const rep = basis === 'relative' ? s.repricing - benchmarks.avgRepricing : s.repricing;
        const mov =
          basis === 'relative'
            ? s.netRosterChange - benchmarks.avgNetRosterChange
            : s.netRosterChange;
        const tot =
          basis === 'relative'
            ? s.totalValueChange - benchmarks.avgTotalValueChange
            : s.totalValueChange;
        return {
          id: s.owner,
          label: s.owner,
          sublabel: classifyAttributionArchetype(s.repricing, s.netRosterChange, benchmarks).label,
          values: {
            repricing: rep,
            netRosterChange: mov,
          },
          tooltipFooter: [
            {
              label: 'Total',
              value: formatDelta(tot),
              toneClass: deltaColorClass(tot),
            },
          ],
        };
      }),
    [sortedSummaries, basis, benchmarks]
  );

  if (summaries.length === 0) {
    return (
      <div className="rounded-2xl border border-[#dfd2b8] bg-[#fffdf9] p-10 text-center shadow-sm shadow-[#3d2e17]/5 text-sm text-[#645b4e]">
        Not enough multi-day snapshots to compute asset repricing vs. roster move attribution yet.
      </div>
    );
  }

  const activeArchetype = activeSummary
    ? classifyAttributionArchetype(
        activeSummary.repricing,
        activeSummary.netRosterChange,
        benchmarks
      )
    : null;

  const activeRelRepricing = activeSummary
    ? activeSummary.repricing - benchmarks.avgRepricing
    : 0;
  const activeRelMoves = activeSummary
    ? activeSummary.netRosterChange - benchmarks.avgNetRosterChange
    : 0;
  const activeRelTotal = activeSummary
    ? activeSummary.totalValueChange - benchmarks.avgTotalValueChange
    : 0;

  return (
    <div className="space-y-6">
      {/* Plain-English Explainer Banner */}
      <section className="rounded-2xl border border-[#d6be88] bg-gradient-to-br from-[#fffdf9] via-[#faf4e8] to-[#f8eaec] p-5 shadow-sm shadow-[#3d2e17]/5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2 text-sm font-semibold text-[#1c1915]">
              <HelpCircle className="h-4 w-4 text-sky-700" />
              <span>How to Read Value Attribution</span>
            </div>
            <p className="max-w-3xl text-xs leading-relaxed text-[#3b352c]">
              Every day a team&apos;s dynasty value changes for exactly two reasons:{' '}
              <span className="font-semibold text-sky-700">Held Asset Repricing</span> (players
              already on your roster going up or down in market value) and{' '}
              <span className="font-semibold text-orange-700">Net Roster Moves</span> (trades,
              waivers, and draft picks entering minus leaving your roster). Because aging drags
              everyone&apos;s held assets down (league avg{' '}
              <span className="font-mono text-sky-700">
                {formatDelta(benchmarks.avgRepricing)}
              </span>
              ) while new draft picks lift everyone&apos;s net moves (league avg{' '}
              <span className="font-mono text-orange-700">
                {formatDelta(benchmarks.avgNetRosterChange)}
              </span>
              ), profiles are scored <strong className="text-[#1c1915]">vs. League Average</strong> so
              you can see who actually beat the field.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowExplainer((v) => !v)}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-[#d7c9ae] bg-[#fffdf9] px-3 py-1.5 text-xs font-medium text-[#2c261f] transition hover:border-[#b89b67] hover:text-[#1c1915]"
          >
            <span>{showExplainer ? 'Hide' : 'Worked'} Example</span>
            {showExplainer ? (
              <ChevronUp className="h-3.5 w-3.5" />
            ) : (
              <ChevronDown className="h-3.5 w-3.5" />
            )}
          </button>
        </div>

        {/* Profile Legend Pills */}
        <div className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
          {(
            [
              ['outperformer', 'All-Around Winner', 'Beat avg in both Repricing & Moves'],
              ['resilient_core', 'Resilient Core', 'Beat avg in Held Repricing, trailed in Moves'],
              ['deal_maker', 'Deal Maker', 'Beat avg in Net Moves, trailed in Repricing'],
              ['headwind', 'Lagged Field', 'Trailed league avg in both Repricing & Moves'],
            ] as Array<[AttributionArchetype['id'], string, string]>
          ).map(([id, label, desc]) => (
            <div
              key={id}
              className="rounded-xl border border-[#e6dcc8] bg-[#faf6ee] px-3 py-2.5 text-xs"
            >
              <span
                className={`inline-block rounded-full border px-2 py-0.5 text-[10px] font-semibold ${ARCHETYPE_BADGE_STYLES[id]}`}
              >
                {label}
              </span>
              <p className="mt-1.5 text-[11px] text-[#645b4e]">{desc}</p>
            </div>
          ))}
        </div>

        {/* Optional Collapsible Worked Example */}
        {showExplainer ? (
          <div className="mt-3 rounded-xl border border-[#e2d6be] bg-[#faf6ee] p-3.5 text-xs text-[#3b352c]">
            <div className="font-semibold text-[#1c1915]">Concrete 1-Day Example</div>
            <p className="mt-1 leading-relaxed text-[#645b4e]">
              Suppose your roster is worth <span className="font-mono text-[#1c1915]">15,000</span>{' '}
              (Player A: 10,000 + Player B: 5,000). The next day, Player A rises to{' '}
              <span className="font-mono text-[#1c1915]">11,500</span>, and you trade Player B for
              Player C worth <span className="font-mono text-[#1c1915]">7,000</span>. Your new team
              value is <span className="font-mono text-[#1c1915]">18,500</span> (
              <span className="font-mono text-emerald-700">+3,500</span> total):
            </p>
            <div className="mt-2 flex flex-wrap items-center gap-2 font-mono text-[11px]">
              <span className="rounded border border-sky-200 bg-sky-50 px-2 py-1 text-sky-800">
                Repricing: +1,500 (Player A)
              </span>
              <span className="text-[#787062]">+</span>
              <span className="rounded border border-orange-200 bg-orange-50 px-2 py-1 text-orange-800">
                Net Moves: +2,000 (+7,000 added − 5,000 departed)
              </span>
              <span className="text-[#787062]">=</span>
              <span className="rounded border border-emerald-200 bg-emerald-50 px-2 py-1 font-semibold text-emerald-800">
                Total: +3,500
              </span>
            </div>
            <p className="mt-2 text-[11px] text-[#787062]">
              Why compare vs. League Avg? Over a full season, player aging naturally pushes
              everyone&apos;s raw repricing negative while annual rookie draft picks push
              everyone&apos;s raw net moves positive. Subtracting the league average removes that
              common drift so you can isolate real manager outperformance.
            </p>
          </div>
        ) : null}
      </section>

      {/* Highlight Leaders Ribbon */}
      {highlights ? (
        <section className="grid gap-4 md:grid-cols-3">
          <button
            type="button"
            onClick={() => setSpotlightOwner(highlights.bestRepricing.owner)}
            className="rounded-2xl border border-[#dfd2b8] bg-[#fffdf9] p-4 text-left shadow-sm shadow-[#3d2e17]/5 transition hover:border-[#b89b67]"
          >
            <div className="flex items-center justify-between text-xs text-[#645b4e]">
              <span>#1 Held-Asset Repricing</span>
              <TrendingUp className="h-4 w-4 text-sky-700" />
            </div>
            <div className="mt-1.5 flex items-baseline gap-2 font-mono">
              <span className="text-xl font-bold text-sky-700">
                {formatDelta(highlights.bestRepricing.repricing - benchmarks.avgRepricing)}
              </span>
              <span className="text-xs text-[#645b4e]">
                vs avg (raw {formatDelta(highlights.bestRepricing.repricing)})
              </span>
            </div>
            <div className="mt-0.5 text-sm font-semibold text-[#1c1915]">
              {highlights.bestRepricing.owner}{' '}
              <span className="text-xs font-normal text-[#645b4e]">
                ({teamNameByOwner[highlights.bestRepricing.owner]})
              </span>
            </div>
          </button>

          <button
            type="button"
            onClick={() => setSpotlightOwner(highlights.bestMoves.owner)}
            className="rounded-2xl border border-[#dfd2b8] bg-[#fffdf9] p-4 text-left shadow-sm shadow-[#3d2e17]/5 transition hover:border-orange-500/40"
          >
            <div className="flex items-center justify-between text-xs text-[#645b4e]">
              <span>#1 Net Roster Moves</span>
              <Repeat2 className="h-4 w-4 text-orange-700" />
            </div>
            <div className="mt-1.5 flex items-baseline gap-2 font-mono">
              <span className="text-xl font-bold text-orange-700">
                {formatDelta(highlights.bestMoves.netRosterChange - benchmarks.avgNetRosterChange)}
              </span>
              <span className="text-xs text-[#645b4e]">
                vs avg (raw {formatDelta(highlights.bestMoves.netRosterChange)})
              </span>
            </div>
            <div className="mt-0.5 text-sm font-semibold text-[#1c1915]">
              {highlights.bestMoves.owner}{' '}
              <span className="text-xs font-normal text-[#645b4e]">
                ({teamNameByOwner[highlights.bestMoves.owner]})
              </span>
            </div>
          </button>

          <button
            type="button"
            onClick={() => setSpotlightOwner(highlights.biggestGainer.owner)}
            className="rounded-2xl border border-[#dfd2b8] bg-[#fffdf9] p-4 text-left shadow-sm shadow-[#3d2e17]/5 transition hover:border-emerald-500/40"
          >
            <div className="flex items-center justify-between text-xs text-[#645b4e]">
              <span>#1 Overall Value Change</span>
              <Sparkles className="h-4 w-4 text-emerald-700" />
            </div>
            <div className="mt-1.5 flex items-baseline gap-2 font-mono">
              <span
                className={`text-xl font-bold ${deltaColorClass(
                  highlights.biggestGainer.totalValueChange - benchmarks.avgTotalValueChange
                )}`}
              >
                {formatDelta(
                  highlights.biggestGainer.totalValueChange - benchmarks.avgTotalValueChange
                )}
              </span>
              <span className="text-xs text-[#645b4e]">
                vs avg (raw {formatDelta(highlights.biggestGainer.totalValueChange)})
              </span>
            </div>
            <div className="mt-0.5 text-sm font-semibold text-[#1c1915]">
              {highlights.biggestGainer.owner}{' '}
              <span className="text-xs font-normal text-[#645b4e]">
                ({teamNameByOwner[highlights.biggestGainer.owner]})
              </span>
            </div>
          </button>
        </section>
      ) : null}

      {/* Interactive Team Spotlight Explainer */}
      {activeSummary && activeArchetype ? (
        <section className="rounded-2xl border border-[#dfd2b8] bg-[#fffdf9] p-5 shadow-sm shadow-[#3d2e17]/5">
          <div className="flex flex-col gap-3 border-b border-[#e6dcc8] pb-4 lg:flex-row lg:items-center lg:justify-between">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className="h-3 w-3 rounded-full"
                  style={{ backgroundColor: colorMap[activeSummary.owner] }}
                />
                <h2 className="font-serif text-lg font-semibold text-[#1c1915]">
                  Team Spotlight: {teamNameByOwner[activeSummary.owner] ?? activeSummary.owner}
                </h2>
                <span className="font-mono text-xs text-[#645b4e]">@{activeSummary.owner}</span>
                <span
                  className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
                    ARCHETYPE_BADGE_STYLES[activeArchetype.id]
                  }`}
                >
                  {activeArchetype.label}
                </span>
              </div>
              <p className="mt-1.5 max-w-3xl text-xs leading-relaxed text-[#3b352c]">
                {dateWindow
                  ? `From ${formatFullDate(dateWindow.start)} to ${formatFullDate(dateWindow.end)}, `
                  : ''}
                <strong className="text-[#1c1915]">{activeSummary.owner}</strong> finished{' '}
                <strong className={`font-mono ${deltaColorClass(activeRelTotal)}`}>
                  {formatDelta(activeRelTotal)}
                </strong>{' '}
                relative to the league average (raw change:{' '}
                <span className="font-mono text-[#2c261f]">
                  {formatDelta(activeSummary.totalValueChange)}
                </span>
                ):{' '}
                <strong className={`font-mono ${deltaColorClass(activeRelRepricing)}`}>
                  {formatDelta(activeRelRepricing)}
                </strong>{' '}
                vs. avg on held-asset repricing and{' '}
                <strong className={`font-mono ${deltaColorClass(activeRelMoves)}`}>
                  {formatDelta(activeRelMoves)}
                </strong>{' '}
                vs. avg on net roster moves. {activeArchetype.description}
              </p>
            </div>

            <div className="flex flex-wrap items-center justify-center gap-2 lg:justify-end">
              <select
                aria-label="Select team to spotlight"
                value={activeOwner}
                onChange={(e) => setSpotlightOwner(e.target.value)}
                className="max-w-full rounded-lg border border-[#d7c9ae] bg-[#fffdf9] px-3 py-1.5 text-xs font-medium text-[#1c1915] focus:border-[#9e1f2e] focus:outline-none"
              >
                {summaries.map((s) => (
                  <option key={s.owner} value={s.owner}>
                    {s.owner} ({formatDelta(s.totalValueChange - benchmarks.avgTotalValueChange)} vs
                    avg)
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => onSelectTeam(activeSummary.owner)}
                className="inline-flex items-center gap-1 rounded-lg border border-[#9e1f2e]/35 bg-[#9e1f2e]/10 px-3 py-1.5 text-xs font-medium text-[#9e1f2e] transition hover:bg-[#9e1f2e]/15"
              >
                <span>Open Roster</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          {/* Equation Breakdown Cards (showing both Raw & vs League Avg) */}
          <div className="mt-4 grid gap-3 sm:grid-cols-5">
            <EquationTile
              label="Held Repricing"
              value={formatDelta(activeSummary.repricing)}
              tone="text-sky-700"
              sub={`${formatDelta(activeRelRepricing)} vs league avg`}
            />
            <EquationTile
              label="Assets Added"
              value={formatDelta(activeSummary.additions)}
              tone="text-emerald-700"
              sub="Trades in, waivers, rookie picks"
            />
            <EquationTile
              label="Assets Departed"
              value={formatDelta(activeSummary.departures)}
              tone="text-rose-700"
              sub="Trades out, drops, spent picks"
            />
            <EquationTile
              label="Net Roster Moves"
              value={formatDelta(activeSummary.netRosterChange)}
              tone="text-orange-700"
              sub={`${formatDelta(activeRelMoves)} vs league avg`}
            />
            <EquationTile
              label="Total Value Change"
              value={formatDelta(activeSummary.totalValueChange)}
              tone={deltaColorClass(activeSummary.totalValueChange)}
              sub={`${formatDelta(activeRelTotal)} vs league avg`}
              highlight
            />
          </div>

          {/* Cumulative Attribution Over Time (Full-Width Chart) */}
          <div className="mt-5 min-w-0">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-medium text-[#3b352c]">
                Cumulative Attribution Over Time (Raw Dynasty Value)
              </span>
              <div className="flex flex-wrap items-center gap-3 text-[11px] text-[#645b4e]">
                <span className="inline-flex items-center gap-1">
                  <span className="h-0.5 w-3 bg-sky-600" /> Repricing
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="h-0.5 w-3 bg-orange-600" /> Net Moves
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="h-0.5 w-3 border-t border-dashed border-[#1c1915]" /> Total
                </span>
              </div>
            </div>
            <div className="h-[220px] w-full min-w-0 overflow-hidden rounded-xl border border-[#e6dcc8] bg-[#faf6ee] p-1.5 sm:h-[260px] sm:p-2">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart
                  data={activeSeries}
                  margin={
                    isMobile
                      ? { top: 8, right: 8, left: 0, bottom: 4 }
                      : { top: 10, right: 16, left: 0, bottom: 4 }
                  }
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#e6dcc8" />
                  <XAxis
                    dataKey="date"
                    tickFormatter={formatShortDate}
                    stroke="#8c806d"
                    tick={{ fill: '#645b4e', fontSize: isMobile ? 10 : 11 }}
                    minTickGap={isMobile ? 38 : 28}
                  />
                  <YAxis
                    width={isMobile ? 38 : 48}
                    stroke="#8c806d"
                    tick={{ fill: '#645b4e', fontSize: isMobile ? 10 : 11 }}
                    tickFormatter={(v: number) => `${(v / 1000).toFixed(0)}k`}
                  />
                  <ReferenceLine y={0} stroke="#8c806d" />
                  <Tooltip
                    allowEscapeViewBox={{ x: false, y: false }}
                    contentStyle={{
                      backgroundColor: '#fffdf9',
                      borderColor: '#d6be88',
                      color: '#1c1915',
                      borderRadius: '0.75rem',
                      fontSize: '12px',
                    }}
                    labelFormatter={(l) => formatFullDate(String(l))}
                    formatter={(v: number) => formatDelta(v)}
                  />
                  <Line
                    type="monotone"
                    dataKey="repricing"
                    name="Held Asset Repricing"
                    stroke="#0284c7"
                    strokeWidth={2.2}
                    dot={false}
                    isAnimationActive={false}
                  />
                  <Line
                    type="monotone"
                    dataKey="netRosterChange"
                    name="Net Roster Moves"
                    stroke="#ea580c"
                    strokeWidth={2.2}
                    dot={false}
                    isAnimationActive={false}
                  />
                  <Line
                    type="monotone"
                    dataKey="totalValueChange"
                    name="Total Value Change"
                    stroke="#1c1915"
                    strokeWidth={1.8}
                    strokeDasharray="5 3"
                    dot={false}
                    isAnimationActive={false}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Biggest Single-Day Move Swings (Full-Width 2-Column Breakdown Grid) */}
          <div className="mt-5 min-w-0">
            <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2 text-xs font-medium text-[#3b352c]">
              <span className="inline-flex items-center gap-1.5">
                <Calendar className="h-3.5 w-3.5 text-orange-700" />
                <span>Biggest Single-Day Move Swings</span>
              </span>
              <span className="text-[11px] text-[#787062]">
                Players &amp; draft picks received vs. sent on each move day
              </span>
            </div>

            {topMoveDays.length === 0 ? (
              <div className="rounded-xl border border-[#e6dcc8] bg-[#faf6ee] py-8 text-center text-xs text-[#787062]">
                No single-day roster moves recorded in this window.
              </div>
            ) : (
              <div className="grid gap-3 lg:grid-cols-2">
                {topMoveDays.map((day) => {
                  const detailKey = `${day.owner}:${day.snapshot_id}`;
                  const detail = moveDetails[detailKey] ?? null;
                  const isExpanded = expandedMoveKeys.has(detailKey);

                  const badge = detail
                    ? detail.kind === 'trade'
                      ? {
                          label:
                            detail.matchedTrades.length === 1 &&
                            detail.matchedTrades[0].partners.length > 0
                              ? `Trade w/ @${detail.matchedTrades[0].partners.join(', @')}`
                              : `${detail.matchedTrades.length} Trades`,
                          cls: 'border-violet-300 bg-violet-50 text-violet-800',
                        }
                      : detail.kind === 'rookie_draft'
                        ? {
                            label: 'Rookie Draft',
                            cls: 'border-amber-300 bg-amber-50 text-amber-900',
                          }
                        : detail.kind === 'pick_allocation'
                          ? {
                              label: 'Future Picks Issued',
                              cls: 'border-purple-300 bg-purple-50 text-purple-800',
                            }
                          : detail.kind === 'waiver_add'
                            ? {
                                label: 'Waiver Add',
                                cls: 'border-emerald-300 bg-emerald-50 text-emerald-800',
                              }
                            : detail.kind === 'drop'
                              ? {
                                  label: 'Roster Drop',
                                  cls: 'border-rose-300 bg-rose-50 text-rose-800',
                                }
                              : {
                                  label: 'Add / Drop',
                                  cls: 'border-sky-300 bg-sky-50 text-sky-800',
                                }
                    : null;

                  // Separate trade assets from any non-trade waiver/drop assets on the same day
                  const hasStructuredTrades =
                    detail !== null &&
                    detail.matchedTrades.some(
                      (mt) =>
                        (mt.receivedAssets?.length ?? 0) > 0 ||
                        (mt.sentAssets?.length ?? 0) > 0
                    );

                  const tradedAssetNameSet = new Set<string>();
                  const tradedPickKeys = new Set<string>();
                  const pickKeyOf = (name: string): string | null => {
                    const m = name.match(/\b(20\d{2})\s+(?:pick\s+)?(\d+\.\d{2}|\d+(?:st|nd|rd|th))\b/i);
                    return m ? `${m[1]}:${m[2].toLowerCase()}` : null;
                  };
                  let tradeRecTotal = 0;
                  let tradeSentTotal = 0;
                  if (hasStructuredTrades && detail) {
                    for (const mt of detail.matchedTrades) {
                      for (const a of mt.receivedAssets ?? []) {
                        tradeRecTotal += a.value;
                        tradedAssetNameSet.add(a.name.toLowerCase().replace(/[^a-z0-9]/g, ''));
                        const pk = pickKeyOf(a.name);
                        if (pk) tradedPickKeys.add(pk);
                      }
                      for (const a of mt.sentAssets ?? []) {
                        tradeSentTotal += a.value;
                        tradedAssetNameSet.add(a.name.toLowerCase().replace(/[^a-z0-9]/g, ''));
                        const pk = pickKeyOf(a.name);
                        if (pk) tradedPickKeys.add(pk);
                      }
                    }
                  }

                  const tradeCoversAdds =
                    hasStructuredTrades &&
                    day.additions_value > 0 &&
                    Math.abs(day.additions_value - tradeRecTotal) <= Math.max(120, day.additions_value * 0.08);
                  const tradeCoversDeps =
                    hasStructuredTrades &&
                    day.departures_value < 0 &&
                    Math.abs(Math.abs(day.departures_value) - tradeSentTotal) <=
                      Math.max(120, Math.abs(day.departures_value) * 0.08);

                  const isTradedDup = (a: AttributionMoveAsset) => {
                    if (tradedAssetNameSet.has(a.name.toLowerCase().replace(/[^a-z0-9]/g, ''))) {
                      return true;
                    }
                    const pk = pickKeyOf(a.name);
                    if (pk && tradedPickKeys.has(pk)) return true;
                    return false;
                  };

                  const extraAdded =
                    hasStructuredTrades && detail
                      ? tradeCoversAdds
                        ? []
                        : detail.added.filter((a) => !isTradedDup(a))
                      : detail?.added ?? [];

                  const extraDeparted =
                    hasStructuredTrades && detail
                      ? tradeCoversDeps
                        ? []
                        : detail.departed.filter((a) => !isTradedDup(a))
                      : detail?.departed ?? [];

                  const maxPreview = 6;
                  const visibleAdded = isExpanded
                    ? extraAdded
                    : extraAdded.slice(0, maxPreview);
                  const visibleDeparted = isExpanded
                    ? extraDeparted
                    : extraDeparted.slice(0, maxPreview);
                  const hiddenCount =
                    Math.max(0, extraAdded.length - visibleAdded.length) +
                    Math.max(0, extraDeparted.length - visibleDeparted.length);

                  const addedHeading =
                    detail?.kind === 'rookie_draft'
                      ? 'Drafted / Added'
                      : detail?.kind === 'pick_allocation'
                        ? 'Picks Issued'
                        : 'Added';
                  const departedHeading =
                    detail?.kind === 'rookie_draft' ? 'Draft Picks Spent' : 'Departed';

                  return (
                    <div
                      key={`${day.snapshot_id}-${day.snapshot_date}`}
                      className="flex flex-col justify-between rounded-xl border border-[#dfd2b8] bg-[#fffdf9] p-3.5 text-xs shadow-2xs"
                    >
                      <div>
                        {/* Card Header: Date + Move Type + Net Value Impact */}
                        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#efe6d2] pb-2">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-semibold text-[#1c1915]">
                              {formatFullDate(day.snapshot_date)}
                            </span>
                            {badge ? (
                              <span
                                className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-semibold ${badge.cls}`}
                              >
                                {badge.label}
                              </span>
                            ) : null}
                          </div>
                          <span
                            className={`rounded-md border px-2 py-0.5 font-mono text-[11px] font-bold ${
                              day.net_roster_change >= 0
                                ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                                : 'border-rose-200 bg-rose-50 text-rose-800'
                            }`}
                          >
                            {formatDelta(day.net_roster_change)} net
                          </span>
                        </div>

                        {detail?.summaryNote ? (
                          <div className="mt-2 text-[11px] text-[#645b4e]">
                            {detail.summaryNote}
                          </div>
                        ) : null}

                        {/* Structured Trade Breakdown(s): Clear Received vs. Sent Columns */}
                        {hasStructuredTrades && detail ? (
                          <div className="mt-2.5 space-y-2.5">
                            {detail.matchedTrades.map((mt) => {
                              const recAssets = mt.receivedAssets ?? [];
                              const sentAssets = mt.sentAssets ?? [];
                              const recSum = recAssets.reduce((s, a) => s + a.value, 0);
                              const sentSum = sentAssets.reduce((s, a) => s + a.value, 0);
                              return (
                                <div
                                  key={mt.transactionId}
                                  className="rounded-lg border border-violet-200/80 bg-violet-50/30 p-2.5"
                                >
                                  <div className="mb-2 flex flex-wrap items-center justify-between gap-1.5 text-[11px]">
                                    <span className="font-semibold text-violet-900">
                                      Deal w/{' '}
                                      {mt.partners.length > 0
                                        ? mt.partners.map((p) => `@${p}`).join(', ')
                                        : 'League Partner'}
                                    </span>
                                    <Link
                                      href={buildSeasonHref('/trades', selectedSeason)}
                                      className="inline-flex items-center gap-0.5 font-semibold text-violet-700 hover:text-violet-900 hover:underline"
                                    >
                                      <span>Open in Trades</span>
                                      <ArrowRight className="h-3 w-3" />
                                    </Link>
                                  </div>
                                  <div className="grid gap-2 sm:grid-cols-2">
                                    <MoveAssetColumn
                                      title="Received"
                                      totalLabel={recSum > 0 ? `+${formatValue(recSum)}` : null}
                                      tone="in"
                                      assets={recAssets}
                                    />
                                    <MoveAssetColumn
                                      title="Sent"
                                      totalLabel={sentSum > 0 ? `-${formatValue(sentSum)}` : null}
                                      tone="out"
                                      assets={sentAssets}
                                    />
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        ) : null}

                        {/* Non-Trade Assets (or Side Waivers/Drops on a Trade Day) */}
                        {visibleAdded.length > 0 || visibleDeparted.length > 0 ? (
                          <div className="mt-2.5">
                            {hasStructuredTrades ? (
                              <div className="mb-1.5 text-[10px] font-semibold tracking-wider text-[#787062] uppercase">
                                Other Moves That Day
                              </div>
                            ) : null}
                            <div
                              className={`grid gap-2 ${
                                visibleAdded.length > 0 && visibleDeparted.length > 0
                                  ? 'sm:grid-cols-2'
                                  : 'grid-cols-1'
                              }`}
                            >
                              {visibleAdded.length > 0 ? (
                                <MoveAssetColumn
                                  title={addedHeading}
                                  totalLabel={
                                    !hasStructuredTrades && day.additions_value > 0
                                      ? formatDelta(day.additions_value)
                                      : null
                                  }
                                  tone="in"
                                  assets={visibleAdded}
                                />
                              ) : null}
                              {visibleDeparted.length > 0 ? (
                                <MoveAssetColumn
                                  title={departedHeading}
                                  totalLabel={
                                    !hasStructuredTrades && day.departures_value < 0
                                      ? formatDelta(day.departures_value)
                                      : null
                                  }
                                  tone="out"
                                  assets={visibleDeparted}
                                />
                              ) : null}
                            </div>

                            {hiddenCount > 0 || isExpanded ? (
                              <div className="mt-2">
                                <button
                                  type="button"
                                  onClick={() => toggleMoveExpanded(detailKey)}
                                  className="text-[11px] font-semibold text-[#645b4e] underline decoration-[#d6be88] hover:text-[#1c1915]"
                                >
                                  {isExpanded
                                    ? 'Show fewer assets'
                                    : `Show +${hiddenCount} more asset${hiddenCount === 1 ? '' : 's'}`}
                                </button>
                              </div>
                            ) : null}
                          </div>
                        ) : !hasStructuredTrades ? (
                          <div className="mt-2.5 rounded-lg border border-dashed border-[#dfd2b8] bg-[#faf6ee] px-2.5 py-2 text-[11px] text-[#787062]">
                            Roster value adjusted ({formatDelta(day.additions_value)} in /{' '}
                            {formatDelta(day.departures_value)} out) — individual asset diff
                            unavailable for this historical snapshot.
                          </div>
                        ) : null}
                      </div>

                      {/* Footer Accounting Strip */}
                      <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-[#efe6d2] pt-2 font-mono text-[10.5px] text-[#645b4e]">
                        <span>
                          <span className="text-emerald-700">
                            {formatDelta(day.additions_value)}
                          </span>{' '}
                          in ·{' '}
                          <span className="text-rose-700">
                            {formatDelta(day.departures_value)}
                          </span>{' '}
                          out
                        </span>
                        <span className="text-sky-700">
                          {formatDelta(day.retained_asset_repricing)} repricing
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </section>
      ) : null}

      {/* League-Wide Grouped Bar + Summary Table */}
      <div className="grid gap-6 xl:grid-cols-2">
        <section className="min-w-0 rounded-2xl border border-[#dfd2b8] bg-[#fffdf9] p-3.5 shadow-sm shadow-[#3d2e17]/5 sm:p-5">
          <div className="mb-4 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="font-serif text-lg font-semibold text-[#1c1915]">
                League-Wide: Repricing vs. Net Moves
              </h2>
              <p className="text-xs text-[#645b4e]">
                {basis === 'relative'
                  ? `Shown relative to league average (Repricing ${formatDelta(
                      benchmarks.avgRepricing
                    )}, Moves ${formatDelta(benchmarks.avgNetRosterChange)})`
                  : 'Shown as raw cumulative dynasty value change'}
              </p>
            </div>
            <div className="inline-flex shrink-0 self-center rounded-lg border border-[#dfd2b8] bg-[#f4ede0] p-0.5 text-xs sm:self-auto">
              <button
                type="button"
                onClick={() => setBasis('relative')}
                className={`rounded-md px-2.5 py-1 font-medium transition ${
                  basis === 'relative'
                    ? 'bg-[#9e1f2e] text-[#fffdf9]'
                    : 'text-[#645b4e] hover:text-[#2c261f]'
                }`}
              >
                vs. League Avg
              </button>
              <button
                type="button"
                onClick={() => setBasis('raw')}
                className={`rounded-md px-2.5 py-1 font-medium transition ${
                  basis === 'raw'
                    ? 'bg-[#9e1f2e] text-[#fffdf9]'
                    : 'text-[#645b4e] hover:text-[#2c261f]'
                }`}
              >
                Raw Values
              </button>
            </div>
          </div>

          <AnimatedDivergingBarChart
            rows={attrBarRows}
            series={ATTRIBUTION_BAR_SERIES}
            activeSeriesKey={
              attrSortKey === 'repricing' || attrSortKey === 'netRosterChange'
                ? attrSortKey
                : null
            }
            activeRowId={activeOwner}
            formatAxisTick={(v) => `${(v / 1000).toFixed(0)}k`}
            formatTooltipValue={(v) => formatDelta(v)}
            onSelectRow={setSpotlightOwner}
            onSelectSeries={(key) => toggleAttrSort(key as AttrSortKey)}
            isMobile={isMobile}
          />
        </section>

        <section className="min-w-0 rounded-2xl border border-[#dfd2b8] bg-[#fffdf9] p-3.5 shadow-sm shadow-[#3d2e17]/5 sm:p-5">
          <div className="mb-4 flex items-center justify-between gap-2">
            <div>
              <h2 className="font-serif text-lg font-semibold text-[#1c1915]">Attribution Breakdown Table</h2>
              <p className="text-xs text-[#645b4e]">
                {basis === 'relative'
                  ? 'Values shown vs. league average · Click any manager to spotlight'
                  : 'Raw cumulative values · Click any manager to spotlight'}
              </p>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#e6dcc8] text-[11px] uppercase text-[#645b4e]">
                  <th className="py-2 pr-2 font-medium">
                    <SortHeader
                      label="Owner"
                      columnKey="owner"
                      activeKey={attrSortKey}
                      direction={attrSortDir}
                      onSort={toggleAttrSort}
                      align="left"
                    />
                  </th>
                  <th className="px-2 py-2 font-medium">
                    <SortHeader
                      label="Profile (vs Avg)"
                      columnKey="profile"
                      activeKey={attrSortKey}
                      direction={attrSortDir}
                      onSort={toggleAttrSort}
                      align="left"
                    />
                  </th>
                  <th className="px-2 py-2 font-medium text-sky-700">
                    <SortHeader
                      label="Repricing"
                      columnKey="repricing"
                      activeKey={attrSortKey}
                      direction={attrSortDir}
                      onSort={toggleAttrSort}
                    />
                  </th>
                  <th className="px-2 py-2 font-medium text-orange-700">
                    <SortHeader
                      label="Net Moves"
                      columnKey="netRosterChange"
                      activeKey={attrSortKey}
                      direction={attrSortDir}
                      onSort={toggleAttrSort}
                    />
                  </th>
                  <th className="pl-2 py-2 font-medium text-[#1c1915]">
                    <SortHeader
                      label="Total"
                      columnKey="totalValueChange"
                      activeKey={attrSortKey}
                      direction={attrSortDir}
                      onSort={toggleAttrSort}
                    />
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#ece3d1]">
                {sortedSummaries.map((s) => {
                  const arch = classifyAttributionArchetype(
                    s.repricing,
                    s.netRosterChange,
                    benchmarks
                  );
                  const isSelected = s.owner === activeOwner;
                  const repVal =
                    basis === 'relative' ? s.repricing - benchmarks.avgRepricing : s.repricing;
                  const movVal =
                    basis === 'relative'
                      ? s.netRosterChange - benchmarks.avgNetRosterChange
                      : s.netRosterChange;
                  const totVal =
                    basis === 'relative'
                      ? s.totalValueChange - benchmarks.avgTotalValueChange
                      : s.totalValueChange;
                  return (
                    <tr
                      key={s.owner}
                      onClick={() => setSpotlightOwner(s.owner)}
                      className={`cursor-pointer transition ${
                        isSelected ? 'bg-amber-50/90' : 'hover:bg-[#f5efe2]'
                      }`}
                    >
                      <td className="py-2.5 pr-2 font-medium text-[#2c261f]">
                        <span className="inline-flex items-center gap-2">
                          <span
                            className="h-2 w-2 rounded-full"
                            style={{ backgroundColor: colorMap[s.owner] }}
                          />
                          {s.owner}
                        </span>
                      </td>
                      <td className="px-2 py-2.5">
                        <span
                          className={`inline-block rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                            ARCHETYPE_BADGE_STYLES[arch.id]
                          }`}
                        >
                          {arch.label}
                        </span>
                      </td>
                      <td
                        className={`px-2 py-2.5 text-right font-mono ${deltaColorClass(repVal)}`}
                      >
                        {formatDelta(repVal)}
                      </td>
                      <td
                        className={`px-2 py-2.5 text-right font-mono ${deltaColorClass(movVal)}`}
                      >
                        {formatDelta(movVal)}
                      </td>
                      <td
                        className={`pl-2 py-2.5 text-right font-mono font-semibold ${deltaColorClass(
                          totVal
                        )}`}
                      >
                        {formatDelta(totVal)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      </div>

      {/* 12-Team Small Multiples Grid */}
      <section className="rounded-2xl border border-[#dfd2b8] bg-[#fffdf9] p-5 shadow-sm shadow-[#3d2e17]/5">
        <div className="mb-4 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="font-serif text-lg font-semibold text-[#1c1915]">
              All 12 Teams — Cumulative Attribution
            </h2>
            <p className="text-xs text-[#645b4e]">
              Click any card to spotlight that manager&apos;s detailed breakdown above
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-4 text-xs text-[#3b352c]">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-0.5 w-4 bg-sky-600" /> Held Repricing
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-0.5 w-4 bg-orange-600" /> Net Roster Moves
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-0.5 w-4 border-t border-dashed border-[#1c1915]" /> Total Change
            </span>
          </div>
        </div>

        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {summaries.map((s) => {
            const data = cumulativeByOwner[s.owner] ?? [];
            const arch = classifyAttributionArchetype(
              s.repricing,
              s.netRosterChange,
              benchmarks
            );
            const isSelected = s.owner === activeOwner;
            return (
              <div
                key={s.owner}
                onClick={() => setSpotlightOwner(s.owner)}
                className={`min-w-0 cursor-pointer rounded-xl border p-3.5 transition ${
                  isSelected
                    ? 'border-[#c8a253] bg-amber-50/75'
                    : 'border-[#e6dcc8] bg-[#faf6ee] hover:border-[#c8b28a]'
                }`}
              >
                <div className="mb-1.5 flex items-baseline justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-semibold text-[#1c1915]">{s.owner}</span>
                      <span
                        className={`rounded-full border px-1.5 py-0.5 text-[9px] font-semibold ${
                          ARCHETYPE_BADGE_STYLES[arch.id]
                        }`}
                      >
                        {arch.label}
                      </span>
                    </div>
                    <div className="truncate text-[11px] text-[#645b4e]">
                      {teamNameByOwner[s.owner] ?? s.owner}
                    </div>
                  </div>
                  <div
                    className={`shrink-0 font-mono text-xs font-semibold ${deltaColorClass(
                      s.totalValueChange
                    )}`}
                  >
                    {formatDelta(s.totalValueChange)}
                  </div>
                </div>
                <div className="h-[145px] w-full min-w-0 overflow-hidden">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={data} margin={{ top: 6, right: 6, left: 0, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e6dcc8" />
                      <XAxis
                        dataKey="date"
                        tickFormatter={formatShortDate}
                        stroke="#8c806d"
                        tick={{ fill: '#787062', fontSize: 10 }}
                        minTickGap={28}
                      />
                      <YAxis
                        width={36}
                        stroke="#8c806d"
                        tick={{ fill: '#787062', fontSize: 10 }}
                        tickFormatter={(v: number) => `${(v / 1000).toFixed(0)}k`}
                      />
                      <ReferenceLine y={0} stroke="#8c806d" />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: '#fffdf9',
                          borderColor: '#d6be88',
                          color: '#1c1915',
                          borderRadius: '0.5rem',
                          fontSize: '11px',
                        }}
                        labelFormatter={(l) => formatFullDate(String(l))}
                        formatter={(v: number) => formatDelta(v)}
                      />
                      <Line
                        type="monotone"
                        dataKey="repricing"
                        name="Held Repricing"
                        stroke="#0284c7"
                        strokeWidth={1.75}
                        dot={false}
                        isAnimationActive={false}
                      />
                      <Line
                        type="monotone"
                        dataKey="netRosterChange"
                        name="Net Moves"
                        stroke="#ea580c"
                        strokeWidth={1.75}
                        dot={false}
                        isAnimationActive={false}
                      />
                      <Line
                        type="monotone"
                        dataKey="totalValueChange"
                        name="Total"
                        stroke="#1c1915"
                        strokeWidth={1.5}
                        strokeDasharray="4 3"
                        dot={false}
                        isAnimationActive={false}
                      />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}

function EquationTile({
  label,
  value,
  tone,
  sub,
  highlight = false,
}: {
  label: string;
  value: string;
  tone: string;
  sub: string;
  highlight?: boolean;
}) {
  return (
    <div
      className={`rounded-xl border px-3 py-2.5 ${
        highlight
          ? 'border-[#c8a253] bg-[#faf4e8]'
          : 'border-[#e6dcc8] bg-[#faf6ee]'
      }`}
    >
      <div className="text-[10px] font-medium uppercase tracking-wider text-[#645b4e]">
        {label}
      </div>
      <div className={`mt-0.5 font-mono text-base font-bold ${tone}`}>{value}</div>
      <div className="mt-0.5 text-[10px] text-[#787062]">{sub}</div>
    </div>
  );
}

function MoveAssetColumn({
  title,
  totalLabel,
  tone,
  assets,
}: {
  title: string;
  totalLabel: string | null;
  tone: 'in' | 'out';
  assets: AttributionMoveAsset[];
}) {
  const isIn = tone === 'in';
  return (
    <div
      className={`rounded-lg border p-2 ${
        isIn
          ? 'border-emerald-200/80 bg-emerald-50/45'
          : 'border-rose-200/80 bg-rose-50/45'
      }`}
    >
      <div className="mb-1.5 flex items-center justify-between gap-1.5 border-b border-black/5 pb-1">
        <span
          className={`text-[10px] font-bold tracking-wider uppercase ${
            isIn ? 'text-emerald-800' : 'text-rose-800'
          }`}
        >
          {isIn ? '+ ' : '− '}
          {title}
        </span>
        {totalLabel ? (
          <span
            className={`font-mono text-[10px] font-bold ${
              isIn ? 'text-emerald-700' : 'text-rose-700'
            }`}
          >
            {totalLabel}
          </span>
        ) : null}
      </div>
      {assets.length === 0 ? (
        <div className="py-1 text-[10.5px] italic text-[#787062]">None</div>
      ) : (
        <ul className="space-y-1.5">
          {assets.map((a, idx) => (
            <li
              key={`${tone}-${a.name}-${idx}`}
              className="flex items-start justify-between gap-2 text-[11px] leading-snug"
            >
              <div className="flex min-w-0 items-start gap-1.5">
                <span className="mt-0.5 shrink-0">
                  <PositionBadge position={a.isPick ? 'PICK' : a.position} />
                </span>
                <div className="min-w-0">
                  <div className="break-words font-medium text-[#1c1915]">{a.name}</div>
                  {a.note ? (
                    <div className="text-[10px] text-[#645b4e]">{a.note}</div>
                  ) : null}
                </div>
              </div>
              {a.value > 0 ? (
                <span
                  className={`mt-0.5 shrink-0 font-mono text-[10.5px] font-semibold ${
                    isIn ? 'text-emerald-700' : 'text-rose-700'
                  }`}
                >
                  {isIn ? '+' : '−'}
                  {formatValue(a.value)}
                </span>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
