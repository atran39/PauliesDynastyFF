'use client';

import { useCallback, useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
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
  ArrowRight,
  Calendar,
  ChevronDown,
  ChevronUp,
  HelpCircle,
  Repeat2,
  Sparkles,
  TrendingUp,
} from 'lucide-react';
import { SortHeader, useTableSort } from './SortableTable';
import {
  classifyAttributionArchetype,
  computeAttributionBenchmarks,
  getTopRosterMoveDays,
  summarizeAttribution,
  type AttributionArchetype,
} from '@/lib/analytics';
import {
  deltaColorClass,
  formatDelta,
  formatFullDate,
  formatShortDate,
} from '@/lib/format';
import type { DailyAttributionRow, TeamAttributionSummary } from '@/lib/types';

interface AttributionTabProps {
  attributionRows: DailyAttributionRow[];
  teamNameByOwner: Record<string, string>;
  colorMap: Record<string, string>;
  onSelectTeam: (owner: string) => void;
}

type ViewBasis = 'relative' | 'raw';

const ARCHETYPE_BADGE_STYLES: Record<AttributionArchetype['id'], string> = {
  outperformer: 'border-emerald-500/35 bg-emerald-500/15 text-emerald-300',
  resilient_core: 'border-sky-500/35 bg-amber-500/15 text-sky-300',
  deal_maker: 'border-amber-500/35 bg-amber-500/15 text-amber-300',
  headwind: 'border-rose-500/35 bg-rose-500/15 text-rose-300',
};

export function AttributionTab({
  attributionRows,
  teamNameByOwner,
  colorMap,
  onSelectTeam,
}: AttributionTabProps) {
  const [showExplainer, setShowExplainer] = useState(false);
  const [basis, setBasis] = useState<ViewBasis>('relative');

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

  const [spotlightOwner, setSpotlightOwner] = useState<string>(
    () => summaries[0]?.owner ?? ''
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
    () => (activeOwner ? getTopRosterMoveDays(attributionRows, activeOwner, 6) : []),
    [attributionRows, activeOwner]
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

  const barData = useMemo(
    () =>
      summaries.map((s) => ({
        owner: s.owner,
        'Held Asset Repricing':
          basis === 'relative' ? s.repricing - benchmarks.avgRepricing : s.repricing,
        'Net Roster Moves':
          basis === 'relative'
            ? s.netRosterChange - benchmarks.avgNetRosterChange
            : s.netRosterChange,
        Total:
          basis === 'relative'
            ? s.totalValueChange - benchmarks.avgTotalValueChange
            : s.totalValueChange,
      })),
    [summaries, basis, benchmarks]
  );

  if (summaries.length === 0) {
    return (
      <div className="rounded-2xl border border-amber-500/20 bg-[#0c2017]/85 p-10 text-center text-sm text-[#9ab5a7]">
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
      <section className="rounded-2xl border border-amber-400/30 bg-gradient-to-br from-[#122c20]/95 via-[#0c2017]/90 to-[#36141d]/50 p-5 shadow-xl">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2 text-sm font-semibold text-[#fbf5e8]">
              <HelpCircle className="h-4 w-4 text-sky-400" />
              <span>How to Read Value Attribution</span>
            </div>
            <p className="max-w-3xl text-xs leading-relaxed text-[#d8d0c0]">
              Every day a team&apos;s dynasty value changes for exactly two reasons:{' '}
              <span className="font-semibold text-sky-300">Held Asset Repricing</span> (players
              already on your roster going up or down in market value) and{' '}
              <span className="font-semibold text-orange-300">Net Roster Moves</span> (trades,
              waivers, and draft picks entering minus leaving your roster). Because aging drags
              everyone&apos;s held assets down (league avg{' '}
              <span className="font-mono text-sky-300">
                {formatDelta(benchmarks.avgRepricing)}
              </span>
              ) while new draft picks lift everyone&apos;s net moves (league avg{' '}
              <span className="font-mono text-orange-300">
                {formatDelta(benchmarks.avgNetRosterChange)}
              </span>
              ), profiles are scored <strong className="text-[#fbf5e8]">vs. League Average</strong> so
              you can see who actually beat the field.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowExplainer((v) => !v)}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-amber-500/30 bg-[#07150f]/80 px-3 py-1.5 text-xs font-medium text-[#f0e8da] transition hover:border-amber-400/50 hover:text-[#fbf5e8]"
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
              className="rounded-xl border border-emerald-900/70 bg-[#081711]/75 px-3 py-2.5 text-xs"
            >
              <span
                className={`inline-block rounded-full border px-2 py-0.5 text-[10px] font-semibold ${ARCHETYPE_BADGE_STYLES[id]}`}
              >
                {label}
              </span>
              <p className="mt-1.5 text-[11px] text-[#9ab5a7]">{desc}</p>
            </div>
          ))}
        </div>

        {/* Optional Collapsible Worked Example */}
        {showExplainer ? (
          <div className="mt-3 rounded-xl border border-emerald-900/70 bg-[#081711]/85 p-3.5 text-xs text-[#d8d0c0]">
            <div className="font-semibold text-[#fbf5e8]">Concrete 1-Day Example</div>
            <p className="mt-1 leading-relaxed text-[#9ab5a7]">
              Suppose your roster is worth <span className="font-mono text-[#fbf5e8]">15,000</span>{' '}
              (Player A: 10,000 + Player B: 5,000). The next day, Player A rises to{' '}
              <span className="font-mono text-[#fbf5e8]">11,500</span>, and you trade Player B for
              Player C worth <span className="font-mono text-[#fbf5e8]">7,000</span>. Your new team
              value is <span className="font-mono text-[#fbf5e8]">18,500</span> (
              <span className="font-mono text-emerald-400">+3,500</span> total):
            </p>
            <div className="mt-2 flex flex-wrap items-center gap-2 font-mono text-[11px]">
              <span className="rounded bg-amber-500/15 px-2 py-1 text-sky-300">
                Repricing: +1,500 (Player A)
              </span>
              <span className="text-[#739282]">+</span>
              <span className="rounded bg-orange-500/15 px-2 py-1 text-orange-300">
                Net Moves: +2,000 (+7,000 added − 5,000 departed)
              </span>
              <span className="text-[#739282]">=</span>
              <span className="rounded bg-emerald-500/15 px-2 py-1 font-semibold text-emerald-300">
                Total: +3,500
              </span>
            </div>
            <p className="mt-2 text-[11px] text-[#739282]">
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
            className="rounded-2xl border border-amber-500/20 bg-[#0c2017]/85 p-4 text-left shadow-lg transition hover:border-amber-400/45"
          >
            <div className="flex items-center justify-between text-xs text-[#9ab5a7]">
              <span>#1 Held-Asset Repricing</span>
              <TrendingUp className="h-4 w-4 text-sky-400" />
            </div>
            <div className="mt-1.5 flex items-baseline gap-2 font-mono">
              <span className="text-xl font-bold text-sky-300">
                {formatDelta(highlights.bestRepricing.repricing - benchmarks.avgRepricing)}
              </span>
              <span className="text-xs text-[#9ab5a7]">
                vs avg (raw {formatDelta(highlights.bestRepricing.repricing)})
              </span>
            </div>
            <div className="mt-0.5 text-sm font-semibold text-[#fbf5e8]">
              {highlights.bestRepricing.owner}{' '}
              <span className="text-xs font-normal text-[#9ab5a7]">
                ({teamNameByOwner[highlights.bestRepricing.owner]})
              </span>
            </div>
          </button>

          <button
            type="button"
            onClick={() => setSpotlightOwner(highlights.bestMoves.owner)}
            className="rounded-2xl border border-amber-500/20 bg-[#0c2017]/85 p-4 text-left shadow-lg transition hover:border-orange-500/40"
          >
            <div className="flex items-center justify-between text-xs text-[#9ab5a7]">
              <span>#1 Net Roster Moves</span>
              <Repeat2 className="h-4 w-4 text-orange-400" />
            </div>
            <div className="mt-1.5 flex items-baseline gap-2 font-mono">
              <span className="text-xl font-bold text-orange-300">
                {formatDelta(highlights.bestMoves.netRosterChange - benchmarks.avgNetRosterChange)}
              </span>
              <span className="text-xs text-[#9ab5a7]">
                vs avg (raw {formatDelta(highlights.bestMoves.netRosterChange)})
              </span>
            </div>
            <div className="mt-0.5 text-sm font-semibold text-[#fbf5e8]">
              {highlights.bestMoves.owner}{' '}
              <span className="text-xs font-normal text-[#9ab5a7]">
                ({teamNameByOwner[highlights.bestMoves.owner]})
              </span>
            </div>
          </button>

          <button
            type="button"
            onClick={() => setSpotlightOwner(highlights.biggestGainer.owner)}
            className="rounded-2xl border border-amber-500/20 bg-[#0c2017]/85 p-4 text-left shadow-lg transition hover:border-emerald-500/40"
          >
            <div className="flex items-center justify-between text-xs text-[#9ab5a7]">
              <span>#1 Overall Value Change</span>
              <Sparkles className="h-4 w-4 text-emerald-400" />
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
              <span className="text-xs text-[#9ab5a7]">
                vs avg (raw {formatDelta(highlights.biggestGainer.totalValueChange)})
              </span>
            </div>
            <div className="mt-0.5 text-sm font-semibold text-[#fbf5e8]">
              {highlights.biggestGainer.owner}{' '}
              <span className="text-xs font-normal text-[#9ab5a7]">
                ({teamNameByOwner[highlights.biggestGainer.owner]})
              </span>
            </div>
          </button>
        </section>
      ) : null}

      {/* Interactive Team Spotlight Explainer */}
      {activeSummary && activeArchetype ? (
        <section className="rounded-2xl border border-amber-500/20 bg-[#0c2017]/85 p-5 shadow-xl">
          <div className="flex flex-col gap-3 border-b border-emerald-900/70 pb-4 lg:flex-row lg:items-center lg:justify-between">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className="h-3 w-3 rounded-full"
                  style={{ backgroundColor: colorMap[activeSummary.owner] }}
                />
                <h2 className="font-serif text-lg font-semibold text-[#fbf5e8]">
                  Team Spotlight: {teamNameByOwner[activeSummary.owner] ?? activeSummary.owner}
                </h2>
                <span className="font-mono text-xs text-[#9ab5a7]">@{activeSummary.owner}</span>
                <span
                  className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
                    ARCHETYPE_BADGE_STYLES[activeArchetype.id]
                  }`}
                >
                  {activeArchetype.label}
                </span>
              </div>
              <p className="mt-1.5 max-w-3xl text-xs leading-relaxed text-[#d8d0c0]">
                {dateWindow
                  ? `From ${formatFullDate(dateWindow.start)} to ${formatFullDate(dateWindow.end)}, `
                  : ''}
                <strong className="text-[#fbf5e8]">{activeSummary.owner}</strong> finished{' '}
                <strong className={`font-mono ${deltaColorClass(activeRelTotal)}`}>
                  {formatDelta(activeRelTotal)}
                </strong>{' '}
                relative to the league average (raw change:{' '}
                <span className="font-mono text-[#f0e8da]">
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

            <div className="flex flex-wrap items-center gap-2">
              <select
                aria-label="Select team to spotlight"
                value={activeOwner}
                onChange={(e) => setSpotlightOwner(e.target.value)}
                className="rounded-lg border border-amber-500/30 bg-[#07150f] px-3 py-1.5 text-xs font-medium text-[#fbf5e8] focus:border-amber-400 focus:outline-none"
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
                className="inline-flex items-center gap-1 rounded-lg border border-amber-400/45 bg-amber-500/10 px-3 py-1.5 text-xs font-medium text-amber-200 transition hover:bg-amber-500/20"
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
              tone="text-sky-300"
              sub={`${formatDelta(activeRelRepricing)} vs league avg`}
            />
            <EquationTile
              label="Assets Added"
              value={formatDelta(activeSummary.additions)}
              tone="text-emerald-300"
              sub="Trades in, waivers, rookie picks"
            />
            <EquationTile
              label="Assets Departed"
              value={formatDelta(activeSummary.departures)}
              tone="text-rose-300"
              sub="Trades out, drops, spent picks"
            />
            <EquationTile
              label="Net Roster Moves"
              value={formatDelta(activeSummary.netRosterChange)}
              tone="text-orange-300"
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

          {/* Expanded Chart + Biggest Move Days */}
          <div className="mt-5 grid gap-6 lg:grid-cols-3">
            <div className="lg:col-span-2">
              <div className="mb-2 flex items-center justify-between text-xs">
                <span className="font-medium text-[#d8d0c0]">
                  Cumulative Attribution Over Time (Raw Dynasty Value)
                </span>
                <div className="flex items-center gap-3 text-[11px] text-[#9ab5a7]">
                  <span className="inline-flex items-center gap-1">
                    <span className="h-0.5 w-3 bg-sky-400" /> Repricing
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="h-0.5 w-3 bg-orange-400" /> Net Moves
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="h-0.5 w-3 border-t border-dashed border-slate-200" /> Total
                  </span>
                </div>
              </div>
              <div className="h-[260px] w-full rounded-xl border border-emerald-900/70 bg-[#081711]/75 p-2">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart
                    data={activeSeries}
                    margin={{ top: 10, right: 16, left: 0, bottom: 4 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#1a392b" />
                    <XAxis
                      dataKey="date"
                      tickFormatter={formatShortDate}
                      stroke="#5e8270"
                      tick={{ fill: '#9ab5a7', fontSize: 11 }}
                      minTickGap={28}
                    />
                    <YAxis
                      stroke="#5e8270"
                      tick={{ fill: '#9ab5a7', fontSize: 11 }}
                      tickFormatter={(v: number) => `${(v / 1000).toFixed(0)}k`}
                    />
                    <ReferenceLine y={0} stroke="#5e8270" />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#07150f',
                        borderColor: '#9c7d36',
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
                      stroke="#38bdf8"
                      strokeWidth={2.2}
                      dot={false}
                      isAnimationActive={false}
                    />
                    <Line
                      type="monotone"
                      dataKey="netRosterChange"
                      name="Net Roster Moves"
                      stroke="#f97316"
                      strokeWidth={2.2}
                      dot={false}
                      isAnimationActive={false}
                    />
                    <Line
                      type="monotone"
                      dataKey="totalValueChange"
                      name="Total Value Change"
                      stroke="#e2e8f0"
                      strokeWidth={1.8}
                      strokeDasharray="5 3"
                      dot={false}
                      isAnimationActive={false}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* Biggest Single-Day Move Events */}
            <div>
              <div className="mb-2 flex items-center gap-1.5 text-xs font-medium text-[#d8d0c0]">
                <Calendar className="h-3.5 w-3.5 text-orange-400" />
                <span>Biggest Single-Day Move Swings</span>
              </div>
              <div className="space-y-2 rounded-xl border border-emerald-900/70 bg-[#081711]/75 p-3">
                {topMoveDays.length === 0 ? (
                  <div className="py-8 text-center text-xs text-[#739282]">
                    No single-day roster moves recorded in this window.
                  </div>
                ) : (
                  topMoveDays.map((day) => (
                    <div
                      key={`${day.snapshot_id}-${day.snapshot_date}`}
                      className="rounded-lg border border-emerald-900/80 bg-[#0d2219]/80 px-3 py-2 text-xs"
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-medium text-[#f0e8da]">
                          {formatFullDate(day.snapshot_date)}
                        </span>
                        <span
                          className={`font-mono font-semibold ${deltaColorClass(
                            day.net_roster_change
                          )}`}
                        >
                          {formatDelta(day.net_roster_change)} net
                        </span>
                      </div>
                      <div className="mt-1 flex items-center justify-between font-mono text-[11px] text-[#9ab5a7]">
                        <span>
                          <span className="text-emerald-400">
                            {formatDelta(day.additions_value)}
                          </span>{' '}
                          in /{' '}
                          <span className="text-rose-400">
                            {formatDelta(day.departures_value)}
                          </span>{' '}
                          out
                        </span>
                        <span className="text-sky-300">
                          {formatDelta(day.retained_asset_repricing)} repricing
                        </span>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </section>
      ) : null}

      {/* League-Wide Grouped Bar + Summary Table */}
      <div className="grid gap-6 xl:grid-cols-2">
        <section className="rounded-2xl border border-amber-500/20 bg-[#0c2017]/85 p-5 shadow-xl">
          <div className="mb-4 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="font-serif text-lg font-semibold text-[#fbf5e8]">
                League-Wide: Repricing vs. Net Moves
              </h2>
              <p className="text-xs text-[#9ab5a7]">
                {basis === 'relative'
                  ? `Shown relative to league average (Repricing ${formatDelta(
                      benchmarks.avgRepricing
                    )}, Moves ${formatDelta(benchmarks.avgNetRosterChange)})`
                  : 'Shown as raw cumulative dynasty value change'}
              </p>
            </div>
            <div className="inline-flex shrink-0 rounded-lg border border-emerald-900/80 bg-[#07150f] p-0.5 text-xs">
              <button
                type="button"
                onClick={() => setBasis('relative')}
                className={`rounded-md px-2.5 py-1 font-medium transition ${
                  basis === 'relative'
                    ? 'bg-amber-500/20 text-amber-200'
                    : 'text-[#9ab5a7] hover:text-[#f0e8da]'
                }`}
              >
                vs. League Avg
              </button>
              <button
                type="button"
                onClick={() => setBasis('raw')}
                className={`rounded-md px-2.5 py-1 font-medium transition ${
                  basis === 'raw'
                    ? 'bg-amber-500/20 text-amber-200'
                    : 'text-[#9ab5a7] hover:text-[#f0e8da]'
                }`}
              >
                Raw Values
              </button>
            </div>
          </div>

          <div className="h-[380px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={barData}
                layout="vertical"
                margin={{ top: 4, right: 20, left: 16, bottom: 4 }}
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
                <ReferenceLine x={0} stroke="#5e8270" />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#07150f',
                    borderColor: '#9c7d36',
                    borderRadius: '0.75rem',
                    fontSize: '12px',
                  }}
                  formatter={(val: number) => formatDelta(val)}
                />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
                <Bar dataKey="Held Asset Repricing" fill="#38bdf8" radius={[0, 3, 3, 0]} />
                <Bar dataKey="Net Roster Moves" fill="#f97316" radius={[0, 3, 3, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>

        <section className="rounded-2xl border border-amber-500/20 bg-[#0c2017]/85 p-5 shadow-xl">
          <div className="mb-4 flex items-center justify-between gap-2">
            <div>
              <h2 className="font-serif text-lg font-semibold text-[#fbf5e8]">Attribution Breakdown Table</h2>
              <p className="text-xs text-[#9ab5a7]">
                {basis === 'relative'
                  ? 'Values shown vs. league average · Click any manager to spotlight'
                  : 'Raw cumulative values · Click any manager to spotlight'}
              </p>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-emerald-900/70 text-[11px] uppercase text-[#9ab5a7]">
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
                  <th className="px-2 py-2 font-medium text-sky-300">
                    <SortHeader
                      label="Repricing"
                      columnKey="repricing"
                      activeKey={attrSortKey}
                      direction={attrSortDir}
                      onSort={toggleAttrSort}
                    />
                  </th>
                  <th className="px-2 py-2 font-medium text-orange-300">
                    <SortHeader
                      label="Net Moves"
                      columnKey="netRosterChange"
                      activeKey={attrSortKey}
                      direction={attrSortDir}
                      onSort={toggleAttrSort}
                    />
                  </th>
                  <th className="pl-2 py-2 font-medium text-[#fbf5e8]">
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
              <tbody className="divide-y divide-emerald-900/55">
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
                        isSelected ? 'bg-amber-500/10' : 'hover:bg-emerald-900/35'
                      }`}
                    >
                      <td className="py-2.5 pr-2 font-medium text-[#f0e8da]">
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
      <section className="rounded-2xl border border-amber-500/20 bg-[#0c2017]/85 p-5 shadow-xl">
        <div className="mb-4 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="font-serif text-lg font-semibold text-[#fbf5e8]">
              All 12 Teams — Cumulative Attribution
            </h2>
            <p className="text-xs text-[#9ab5a7]">
              Click any card to spotlight that manager&apos;s detailed breakdown above
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-4 text-xs text-[#d8d0c0]">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-0.5 w-4 bg-sky-400" /> Held Repricing
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-0.5 w-4 bg-orange-400" /> Net Roster Moves
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-0.5 w-4 border-t border-dashed border-slate-200" /> Total Change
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
                className={`cursor-pointer rounded-xl border p-3.5 transition ${
                  isSelected
                    ? 'border-amber-400/60 bg-amber-950/20'
                    : 'border-emerald-900/70 bg-[#081711]/75 hover:border-amber-500/30'
                }`}
              >
                <div className="mb-1.5 flex items-baseline justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-semibold text-[#fbf5e8]">{s.owner}</span>
                      <span
                        className={`rounded-full border px-1.5 py-0.5 text-[9px] font-semibold ${
                          ARCHETYPE_BADGE_STYLES[arch.id]
                        }`}
                      >
                        {arch.label}
                      </span>
                    </div>
                    <div className="truncate text-[11px] text-[#9ab5a7]">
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
                <div className="h-[145px] w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={data} margin={{ top: 6, right: 8, left: -14, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#1a392b" />
                      <XAxis
                        dataKey="date"
                        tickFormatter={formatShortDate}
                        stroke="#4b6e5e"
                        tick={{ fill: '#789989', fontSize: 10 }}
                        minTickGap={28}
                      />
                      <YAxis
                        stroke="#4b6e5e"
                        tick={{ fill: '#789989', fontSize: 10 }}
                        tickFormatter={(v: number) => `${(v / 1000).toFixed(0)}k`}
                      />
                      <ReferenceLine y={0} stroke="#4b6e5e" />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: '#07150f',
                          borderColor: '#9c7d36',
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
                        stroke="#38bdf8"
                        strokeWidth={1.75}
                        dot={false}
                        isAnimationActive={false}
                      />
                      <Line
                        type="monotone"
                        dataKey="netRosterChange"
                        name="Net Moves"
                        stroke="#f97316"
                        strokeWidth={1.75}
                        dot={false}
                        isAnimationActive={false}
                      />
                      <Line
                        type="monotone"
                        dataKey="totalValueChange"
                        name="Total"
                        stroke="#e2e8f0"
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
          ? 'border-amber-400/35 bg-[#122c20]/95'
          : 'border-emerald-900/70 bg-[#081711]/75'
      }`}
    >
      <div className="text-[10px] font-medium uppercase tracking-wider text-[#9ab5a7]">
        {label}
      </div>
      <div className={`mt-0.5 font-mono text-base font-bold ${tone}`}>{value}</div>
      <div className="mt-0.5 text-[10px] text-[#739282]">{sub}</div>
    </div>
  );
}
