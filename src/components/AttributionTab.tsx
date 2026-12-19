'use client';

import { useMemo, useState } from 'react';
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
  ChevronDown,
  ChevronUp,
  HelpCircle,
  Sparkles,
  Repeat2,
  TrendingUp,
  Calendar,
} from 'lucide-react';
import {
  classifyAttributionArchetype,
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
import type { DailyAttributionRow } from '@/lib/types';

interface AttributionTabProps {
  attributionRows: DailyAttributionRow[];
  teamNameByOwner: Record<string, string>;
  colorMap: Record<string, string>;
  onSelectTeam: (owner: string) => void;
}

const ARCHETYPE_BADGE_STYLES: Record<AttributionArchetype['id'], string> = {
  masterclass: 'border-emerald-500/35 bg-emerald-500/15 text-emerald-300',
  held_winners: 'border-sky-500/35 bg-sky-500/15 text-sky-300',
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

  const { summaries, cumulativeByOwner } = useMemo(
    () => summarizeAttribution(attributionRows),
    [attributionRows]
  );

  const [spotlightOwner, setSpotlightOwner] = useState<string>(
    () => summaries[0]?.owner ?? ''
  );

  // Keep spotlightOwner valid if season changes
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
        'Held Asset Repricing': s.repricing,
        'Net Roster Moves': s.netRosterChange,
        Total: s.totalValueChange,
      })),
    [summaries]
  );

  if (summaries.length === 0) {
    return (
      <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-10 text-center text-sm text-slate-400">
        Not enough multi-day snapshots to compute asset repricing vs. roster move attribution yet.
      </div>
    );
  }

  const activeArchetype = activeSummary
    ? classifyAttributionArchetype(activeSummary.repricing, activeSummary.netRosterChange)
    : null;

  return (
    <div className="space-y-6">
      {/* Plain-English Explainer Banner */}
      <section className="rounded-2xl border border-sky-500/25 bg-gradient-to-br from-slate-900/90 via-slate-900/70 to-sky-950/30 p-5 shadow-xl">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2 text-sm font-semibold text-white">
              <HelpCircle className="h-4 w-4 text-sky-400" />
              <span>How to Read Value Attribution</span>
            </div>
            <p className="max-w-3xl text-xs leading-relaxed text-slate-300">
              Every day a team&apos;s dynasty value changes for exactly two reasons:{' '}
              <span className="font-semibold text-sky-300">Held Asset Repricing</span> (the
              players &amp; picks already on your roster went up or down in FantasyCalc value)
              and{' '}
              <span className="font-semibold text-orange-300">Net Roster Moves</span> (value
              added from trades, waivers, and draft picks minus value that left your roster).
              Together they reconcile{' '}
              <span className="font-semibold text-white">100%</span> of each team&apos;s total
              dynasty value change.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowExplainer((v) => !v)}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-slate-700/80 bg-slate-950/70 px-3 py-1.5 text-xs font-medium text-slate-200 transition hover:border-sky-500/50 hover:text-white"
          >
            <span>{showExplainer ? 'Hide' : 'Worked'} Example</span>
            {showExplainer ? (
              <ChevronUp className="h-3.5 w-3.5" />
            ) : (
              <ChevronDown className="h-3.5 w-3.5" />
            )}
          </button>
        </div>

        {/* Formula Pills */}
        <div className="mt-4 grid gap-2.5 sm:grid-cols-3">
          <div className="rounded-xl border border-sky-500/20 bg-slate-950/60 p-3 text-xs">
            <div className="font-semibold text-sky-300">1. Held Asset Repricing</div>
            <p className="mt-1 text-[11px] leading-relaxed text-slate-400">
              Day-over-day market value change on players &amp; picks you kept from yesterday.
              Measures <span className="text-slate-200">player development &amp; market luck</span>.
            </p>
          </div>
          <div className="rounded-xl border border-orange-500/20 bg-slate-950/60 p-3 text-xs">
            <div className="font-semibold text-orange-300">2. Net Roster Moves</div>
            <p className="mt-1 text-[11px] leading-relaxed text-slate-400">
              <span className="text-emerald-300">Additions</span> (value of new assets acquired)
              minus <span className="text-rose-300">Departures</span> (value of assets traded or
              dropped). Measures <span className="text-slate-200">transaction impact</span>.
            </p>
          </div>
          <div className="rounded-xl border border-slate-700/60 bg-slate-950/60 p-3 text-xs">
            <div className="font-semibold text-white">= Total Value Change</div>
            <p className="mt-1 text-[11px] leading-relaxed text-slate-400">
              <span className="font-mono text-sky-300">Repricing</span> +{' '}
              <span className="font-mono text-orange-300">Net Moves</span> = exact change in
              team dynasty value
              {dateWindow
                ? ` (${formatShortDate(dateWindow.start)} → ${formatShortDate(dateWindow.end)})`
                : ''}
              .
            </p>
          </div>
        </div>

        {/* Optional Collapsible Worked Example */}
        {showExplainer ? (
          <div className="mt-3 rounded-xl border border-slate-800 bg-slate-950/80 p-3.5 text-xs text-slate-300">
            <div className="font-semibold text-white">Concrete 1-Day Example</div>
            <p className="mt-1 leading-relaxed text-slate-400">
              Suppose your roster is worth <span className="font-mono text-white">15,000</span>{' '}
              (Player A: 10,000 + Player B: 5,000). The next day, Player A rises to{' '}
              <span className="font-mono text-white">11,500</span>, and you trade Player B for
              Player C worth <span className="font-mono text-white">7,000</span>. Your new team
              value is <span className="font-mono text-white">18,500</span> (
              <span className="font-mono text-emerald-400">+3,500</span> total):
            </p>
            <div className="mt-2 flex flex-wrap items-center gap-2 font-mono text-[11px]">
              <span className="rounded bg-sky-500/15 px-2 py-1 text-sky-300">
                Repricing: +1,500 (Player A)
              </span>
              <span className="text-slate-500">+</span>
              <span className="rounded bg-orange-500/15 px-2 py-1 text-orange-300">
                Net Moves: +2,000 (+7,000 added − 5,000 departed)
              </span>
              <span className="text-slate-500">=</span>
              <span className="rounded bg-emerald-500/15 px-2 py-1 font-semibold text-emerald-300">
                Total: +3,500
              </span>
            </div>
            <p className="mt-2 text-[11px] text-slate-500">
              Note: Additions and Departures look large for active traders/waiver churners because
              every incoming and outgoing asset is summed — focus on{' '}
              <strong className="text-slate-300">Net Moves</strong> for the true net value
              gained or lost from transactions.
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
            className="rounded-2xl border border-slate-800/80 bg-slate-900/60 p-4 text-left shadow-lg transition hover:border-sky-500/40"
          >
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span>Top Held-Asset Appreciation</span>
              <TrendingUp className="h-4 w-4 text-sky-400" />
            </div>
            <div
              className={`mt-1.5 font-mono text-xl font-bold ${deltaColorClass(
                highlights.bestRepricing.repricing
              )}`}
            >
              {formatDelta(highlights.bestRepricing.repricing)}
            </div>
            <div className="mt-0.5 text-sm font-semibold text-white">
              {highlights.bestRepricing.owner}{' '}
              <span className="text-xs font-normal text-slate-400">
                ({teamNameByOwner[highlights.bestRepricing.owner]})
              </span>
            </div>
            <div className="mt-1 text-[11px] text-slate-500">
              Biggest boost from players already on their roster rising in value
            </div>
          </button>

          <button
            type="button"
            onClick={() => setSpotlightOwner(highlights.bestMoves.owner)}
            className="rounded-2xl border border-slate-800/80 bg-slate-900/60 p-4 text-left shadow-lg transition hover:border-orange-500/40"
          >
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span>Top Net Roster Move Gain</span>
              <Repeat2 className="h-4 w-4 text-orange-400" />
            </div>
            <div
              className={`mt-1.5 font-mono text-xl font-bold ${deltaColorClass(
                highlights.bestMoves.netRosterChange
              )}`}
            >
              {formatDelta(highlights.bestMoves.netRosterChange)}
            </div>
            <div className="mt-0.5 text-sm font-semibold text-white">
              {highlights.bestMoves.owner}{' '}
              <span className="text-xs font-normal text-slate-400">
                ({teamNameByOwner[highlights.bestMoves.owner]})
              </span>
            </div>
            <div className="mt-1 text-[11px] text-slate-500">
              Most value created via trades, waivers, and draft picks
            </div>
          </button>

          <button
            type="button"
            onClick={() => setSpotlightOwner(highlights.biggestGainer.owner)}
            className="rounded-2xl border border-slate-800/80 bg-slate-900/60 p-4 text-left shadow-lg transition hover:border-emerald-500/40"
          >
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span>Biggest Overall Value Gain</span>
              <Sparkles className="h-4 w-4 text-emerald-400" />
            </div>
            <div
              className={`mt-1.5 font-mono text-xl font-bold ${deltaColorClass(
                highlights.biggestGainer.totalValueChange
              )}`}
            >
              {formatDelta(highlights.biggestGainer.totalValueChange)}
            </div>
            <div className="mt-0.5 text-sm font-semibold text-white">
              {highlights.biggestGainer.owner}{' '}
              <span className="text-xs font-normal text-slate-400">
                ({teamNameByOwner[highlights.biggestGainer.owner]})
              </span>
            </div>
            <div className="mt-1 font-mono text-[11px] text-slate-400">
              {formatDelta(highlights.biggestGainer.repricing)} repricing ·{' '}
              {formatDelta(highlights.biggestGainer.netRosterChange)} moves
            </div>
          </button>
        </section>
      ) : null}

      {/* Interactive Team Spotlight Explainer */}
      {activeSummary && activeArchetype ? (
        <section className="rounded-2xl border border-slate-800/80 bg-slate-900/60 p-5 shadow-xl">
          <div className="flex flex-col gap-3 border-b border-slate-800/80 pb-4 lg:flex-row lg:items-center lg:justify-between">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className="h-3 w-3 rounded-full"
                  style={{ backgroundColor: colorMap[activeSummary.owner] }}
                />
                <h2 className="text-lg font-semibold text-white">
                  Team Spotlight: {teamNameByOwner[activeSummary.owner] ?? activeSummary.owner}
                </h2>
                <span className="font-mono text-xs text-slate-400">@{activeSummary.owner}</span>
                <span
                  className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
                    ARCHETYPE_BADGE_STYLES[activeArchetype.id]
                  }`}
                >
                  {activeArchetype.label}
                </span>
              </div>
              <p className="mt-1.5 max-w-3xl text-xs leading-relaxed text-slate-300">
                {dateWindow ? `From ${formatFullDate(dateWindow.start)} to ${formatFullDate(dateWindow.end)}, ` : ''}
                <strong className="text-white">{activeSummary.owner}</strong>&apos;s dynasty value
                changed by{' '}
                <strong
                  className={`font-mono ${deltaColorClass(activeSummary.totalValueChange)}`}
                >
                  {formatDelta(activeSummary.totalValueChange)}
                </strong>{' '}
                — driven by{' '}
                <strong className="font-mono text-sky-300">
                  {formatDelta(activeSummary.repricing)}
                </strong>{' '}
                from held-asset market repricing and{' '}
                <strong className="font-mono text-orange-300">
                  {formatDelta(activeSummary.netRosterChange)}
                </strong>{' '}
                net from roster moves ({formatDelta(activeSummary.additions)} added vs.{' '}
                {formatDelta(activeSummary.departures)} departed). {activeArchetype.description}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                aria-label="Select team to spotlight"
                value={activeOwner}
                onChange={(e) => setSpotlightOwner(e.target.value)}
                className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs font-medium text-white focus:border-sky-500 focus:outline-none"
              >
                {summaries.map((s) => (
                  <option key={s.owner} value={s.owner}>
                    {s.owner} ({formatDelta(s.totalValueChange)})
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => onSelectTeam(activeSummary.owner)}
                className="inline-flex items-center gap-1 rounded-lg border border-sky-500/40 bg-sky-500/10 px-3 py-1.5 text-xs font-medium text-sky-300 transition hover:bg-sky-500/20"
              >
                <span>Open Roster</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          {/* Equation Breakdown Cards */}
          <div className="mt-4 grid gap-3 sm:grid-cols-5">
            <EquationTile
              label="Held Repricing"
              value={formatDelta(activeSummary.repricing)}
              tone="text-sky-300"
              sub="Market movement on kept assets"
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
              sub="Additions + Departures"
            />
            <EquationTile
              label="Total Value Change"
              value={formatDelta(activeSummary.totalValueChange)}
              tone={deltaColorClass(activeSummary.totalValueChange)}
              sub="Repricing + Net Moves"
              highlight
            />
          </div>

          {/* Expanded Chart + Biggest Move Days */}
          <div className="mt-5 grid gap-6 lg:grid-cols-3">
            <div className="lg:col-span-2">
              <div className="mb-2 flex items-center justify-between text-xs">
                <span className="font-medium text-slate-300">
                  Cumulative Attribution Over Time
                </span>
                <div className="flex items-center gap-3 text-[11px] text-slate-400">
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
              <div className="h-[260px] w-full rounded-xl border border-slate-800/80 bg-slate-950/60 p-2">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart
                    data={activeSeries}
                    margin={{ top: 10, right: 16, left: 0, bottom: 4 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                    <XAxis
                      dataKey="date"
                      tickFormatter={formatShortDate}
                      stroke="#64748b"
                      tick={{ fill: '#94a3b8', fontSize: 11 }}
                      minTickGap={28}
                    />
                    <YAxis
                      stroke="#64748b"
                      tick={{ fill: '#94a3b8', fontSize: 11 }}
                      tickFormatter={(v: number) => `${(v / 1000).toFixed(0)}k`}
                    />
                    <ReferenceLine y={0} stroke="#64748b" />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#020617',
                        borderColor: '#334155',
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
              <div className="mb-2 flex items-center gap-1.5 text-xs font-medium text-slate-300">
                <Calendar className="h-3.5 w-3.5 text-orange-400" />
                <span>Biggest Single-Day Move Swings</span>
              </div>
              <div className="space-y-2 rounded-xl border border-slate-800/80 bg-slate-950/60 p-3">
                {topMoveDays.length === 0 ? (
                  <div className="py-8 text-center text-xs text-slate-500">
                    No single-day roster moves recorded in this window.
                  </div>
                ) : (
                  topMoveDays.map((day) => (
                    <div
                      key={`${day.snapshot_id}-${day.snapshot_date}`}
                      className="rounded-lg border border-slate-800/70 bg-slate-900/60 px-3 py-2 text-xs"
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-medium text-slate-200">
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
                      <div className="mt-1 flex items-center justify-between font-mono text-[11px] text-slate-400">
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
        <section className="rounded-2xl border border-slate-800/80 bg-slate-900/60 p-5 shadow-xl">
          <h2 className="text-lg font-semibold text-white">
            League-Wide: Held Repricing vs. Net Roster Moves
          </h2>
          <p className="mb-4 text-xs text-slate-400">
            Teams ordered by total dynasty value change · Click any team in the table to spotlight
          </p>
          <div className="h-[380px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={barData}
                layout="vertical"
                margin={{ top: 4, right: 20, left: 16, bottom: 4 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" horizontal={false} />
                <XAxis
                  type="number"
                  stroke="#64748b"
                  tick={{ fill: '#94a3b8', fontSize: 11 }}
                  tickFormatter={(v: number) => `${(v / 1000).toFixed(0)}k`}
                />
                <YAxis
                  type="category"
                  dataKey="owner"
                  width={100}
                  stroke="#64748b"
                  tick={{ fill: '#cbd5e1', fontSize: 11 }}
                />
                <ReferenceLine x={0} stroke="#64748b" />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#020617',
                    borderColor: '#334155',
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

        <section className="rounded-2xl border border-slate-800/80 bg-slate-900/60 p-5 shadow-xl">
          <h2 className="text-lg font-semibold text-white">Attribution Breakdown Table</h2>
          <p className="mb-4 text-xs text-slate-400">
            Click any manager to inspect their full story and move days above
          </p>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-800 text-[11px] uppercase text-slate-400">
                  <th className="py-2 pr-2 font-medium">Owner</th>
                  <th className="px-2 py-2 font-medium">Profile</th>
                  <th
                    className="px-2 py-2 text-right font-medium text-sky-300"
                    title="Market value change on assets retained from the prior day"
                  >
                    Repricing
                  </th>
                  <th
                    className="px-2 py-2 text-right font-medium text-orange-300"
                    title="Additions minus departures from trades, waivers, and picks"
                  >
                    Net Moves
                  </th>
                  <th
                    className="pl-2 py-2 text-right font-medium text-white"
                    title="Repricing + Net Moves = exact total dynasty value change"
                  >
                    Total
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60">
                {summaries.map((s) => {
                  const arch = classifyAttributionArchetype(s.repricing, s.netRosterChange);
                  const isSelected = s.owner === activeOwner;
                  return (
                    <tr
                      key={s.owner}
                      onClick={() => setSpotlightOwner(s.owner)}
                      className={`cursor-pointer transition ${
                        isSelected ? 'bg-sky-500/10' : 'hover:bg-slate-800/40'
                      }`}
                    >
                      <td className="py-2.5 pr-2 font-medium text-slate-200">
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
                        className={`px-2 py-2.5 text-right font-mono ${deltaColorClass(
                          s.repricing
                        )}`}
                      >
                        {formatDelta(s.repricing)}
                      </td>
                      <td
                        className={`px-2 py-2.5 text-right font-mono ${deltaColorClass(
                          s.netRosterChange
                        )}`}
                      >
                        {formatDelta(s.netRosterChange)}
                      </td>
                      <td
                        className={`pl-2 py-2.5 text-right font-mono font-semibold ${deltaColorClass(
                          s.totalValueChange
                        )}`}
                      >
                        {formatDelta(s.totalValueChange)}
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
      <section className="rounded-2xl border border-slate-800/80 bg-slate-900/60 p-5 shadow-xl">
        <div className="mb-4 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-lg font-semibold text-white">
              All 12 Teams — Cumulative Attribution
            </h2>
            <p className="text-xs text-slate-400">
              Click any card to spotlight that manager&apos;s detailed breakdown above
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-4 text-xs text-slate-300">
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
            const arch = classifyAttributionArchetype(s.repricing, s.netRosterChange);
            const isSelected = s.owner === activeOwner;
            return (
              <div
                key={s.owner}
                onClick={() => setSpotlightOwner(s.owner)}
                className={`cursor-pointer rounded-xl border p-3.5 transition ${
                  isSelected
                    ? 'border-sky-500/60 bg-sky-950/20'
                    : 'border-slate-800/80 bg-slate-950/60 hover:border-slate-700'
                }`}
              >
                <div className="mb-1.5 flex items-baseline justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-semibold text-white">{s.owner}</span>
                      <span
                        className={`rounded-full border px-1.5 py-0.5 text-[9px] font-semibold ${
                          ARCHETYPE_BADGE_STYLES[arch.id]
                        }`}
                      >
                        {arch.label}
                      </span>
                    </div>
                    <div className="truncate text-[11px] text-slate-400">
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
                      <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                      <XAxis
                        dataKey="date"
                        tickFormatter={formatShortDate}
                        stroke="#475569"
                        tick={{ fill: '#64748b', fontSize: 10 }}
                        minTickGap={28}
                      />
                      <YAxis
                        stroke="#475569"
                        tick={{ fill: '#64748b', fontSize: 10 }}
                        tickFormatter={(v: number) => `${(v / 1000).toFixed(0)}k`}
                      />
                      <ReferenceLine y={0} stroke="#475569" />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: '#020617',
                          borderColor: '#334155',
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
          ? 'border-slate-700 bg-slate-900/90'
          : 'border-slate-800/80 bg-slate-950/60'
      }`}
    >
      <div className="text-[10px] font-medium uppercase tracking-wider text-slate-400">
        {label}
      </div>
      <div className={`mt-0.5 font-mono text-base font-bold ${tone}`}>{value}</div>
      <div className="mt-0.5 text-[10px] text-slate-500">{sub}</div>
    </div>
  );
}
