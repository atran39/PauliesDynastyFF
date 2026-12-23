'use client';

import { useMemo, useState } from 'react';
import {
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
  Cell,
} from 'recharts';
import {
  buildDailyTeamSeries,
  transformTeamSeries,
  type NormalizationMode,
  type ValueMetric,
} from '@/lib/analytics';
import { formatDelta, formatFullDate, formatShortDate, formatValue } from '@/lib/format';
import type { League, TeamHistoryPoint, TeamSnapshot } from '@/lib/types';

interface TrendsTabProps {
  teamHistory: TeamHistoryPoint[];
  latestTeamSnapshots: TeamSnapshot[];
  owners: string[];
  teamNameByOwner: Record<string, string>;
  colorMap: Record<string, string>;
  activeLeague: League | null;
  onSelectTeam: (owner: string) => void;
}

type DatePreset = '30d' | '90d' | 'season' | 'all';

const MODE_OPTIONS: Array<{ id: NormalizationMode; label: string; description: string }> = [
  { id: 'raw', label: 'Overall Value', description: 'Raw FantasyCalc team value over time' },
  {
    id: 'delta',
    label: 'Change from Start',
    description: 'Value gained or lost relative to the first date in the window',
  },
  {
    id: 'mean',
    label: 'vs. League Mean',
    description: 'Daily value indexed to league mean = 100',
  },
  {
    id: 'median',
    label: 'vs. League Median',
    description: 'Daily value indexed to league median = 100',
  },
  {
    id: 'relative_index',
    label: 'Relative Index',
    description: 'Mean-normalized value rebased to 100 on the first date in the window',
  },
];

export function TrendsTab({
  teamHistory,
  latestTeamSnapshots,
  owners,
  teamNameByOwner,
  colorMap,
  activeLeague,
  onSelectTeam,
}: TrendsTabProps) {
  const [metric, setMetric] = useState<ValueMetric>('dynasty');
  const [mode, setMode] = useState<NormalizationMode>('raw');
  const [datePreset, setDatePreset] = useState<DatePreset>('all');
  const [selectedOwners, setSelectedOwners] = useState<Set<string>>(() => new Set(owners));

  const dailySeries = useMemo(
    () => buildDailyTeamSeries(teamHistory, metric),
    [teamHistory, metric]
  );

  const filteredSeries = useMemo(() => {
    if (dailySeries.length === 0) return [];
    const latestDateStr = dailySeries[dailySeries.length - 1].date;
    const latestMs = Date.parse(`${latestDateStr}T00:00:00Z`);

    if (datePreset === '30d') {
      const cutoff = new Date(latestMs - 30 * 86400000).toISOString().slice(0, 10);
      return dailySeries.filter((p) => p.date >= cutoff);
    }
    if (datePreset === '90d') {
      const cutoff = new Date(latestMs - 90 * 86400000).toISOString().slice(0, 10);
      return dailySeries.filter((p) => p.date >= cutoff);
    }
    if (datePreset === 'season' && activeLeague?.season_start_date) {
      const subset = dailySeries.filter((p) => p.date >= activeLeague.season_start_date!);
      return subset.length > 0 ? subset : dailySeries;
    }
    return dailySeries;
  }, [dailySeries, datePreset, activeLeague]);

  const chartData = useMemo(
    () => transformTeamSeries(filteredSeries, mode),
    [filteredSeries, mode]
  );

  const visibleOwners = useMemo(
    () => owners.filter((o) => selectedOwners.has(o)),
    [owners, selectedOwners]
  );

  const toggleOwner = (owner: string) => {
    setSelectedOwners((prev) => {
      const next = new Set(prev);
      if (next.has(owner)) {
        if (next.size > 1) next.delete(owner);
      } else {
        next.add(owner);
      }
      return next;
    });
  };

  const selectAllOwners = () => setSelectedOwners(new Set(owners));
  const selectTopSix = () => {
    const top = latestTeamSnapshots
      .slice()
      .sort((a, b) =>
        metric === 'dynasty'
          ? a.dynasty_overall_rank - b.dynasty_overall_rank
          : (a.redraft_overall_rank ?? 99) - (b.redraft_overall_rank ?? 99)
      )
      .slice(0, 6)
      .map((t) => t.owner);
    setSelectedOwners(new Set(top));
  };

  const soloOwner = (owner: string) => setSelectedOwners(new Set([owner]));

  // Contender vs Rebuilder quadrant data (Dynasty vs Redraft)
  const quadrantData = useMemo(() => {
    if (latestTeamSnapshots.length === 0) return { points: [], avgDynasty: 0, avgRedraft: 0 };
    const avgDynasty =
      latestTeamSnapshots.reduce((s, t) => s + t.dynasty_overall_value, 0) /
      latestTeamSnapshots.length;
    const avgRedraft =
      latestTeamSnapshots.reduce((s, t) => s + t.redraft_overall_value, 0) /
      latestTeamSnapshots.length;
    const points = latestTeamSnapshots.map((t) => ({
      owner: t.owner,
      teamName: t.team_name,
      dynasty: t.dynasty_overall_value,
      redraft: t.redraft_overall_value,
      age: t.adjusted_average_age ?? 26,
      rank: t.dynasty_overall_rank,
    }));
    return { points, avgDynasty, avgRedraft };
  }, [latestTeamSnapshots]);

  const activeModeInfo = MODE_OPTIONS.find((m) => m.id === mode);

  return (
    <div className="space-y-6">
      {/* Main Value Trend Card */}
      <section className="rounded-2xl border border-amber-500/20 bg-[#0c2017]/85 p-5 shadow-xl">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <h2 className="font-serif text-lg font-semibold text-[#fbf5e8]">
              {metric === 'dynasty' ? 'Dynasty' : 'Redraft'} Team Value — {activeModeInfo?.label}
            </h2>
            <p className="text-xs text-[#9ab5a7]">
              {activeModeInfo?.description}
              {filteredSeries.length > 0
                ? ` · ${filteredSeries.length} daily snapshots (${formatFullDate(
                    filteredSeries[0].date
                  )} → ${formatFullDate(filteredSeries[filteredSeries.length - 1].date)})`
                : ''}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Dynasty / Redraft Toggle */}
            <div className="inline-flex rounded-lg border border-emerald-900/80 bg-[#07150f] p-0.5 text-xs">
              {(['dynasty', 'redraft'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setMetric(m)}
                  className={`rounded-md px-3 py-1.5 font-medium capitalize transition ${
                    metric === m
                      ? 'bg-amber-500/20 text-amber-200 shadow-sm'
                      : 'text-[#9ab5a7] hover:text-[#f0e8da]'
                  }`}
                >
                  {m}
                </button>
              ))}
            </div>

            {/* Date Range Presets */}
            <div className="inline-flex rounded-lg border border-emerald-900/80 bg-[#07150f] p-0.5 text-xs">
              {(
                [
                  { id: '30d', label: '30D' },
                  { id: '90d', label: '90D' },
                  { id: 'season', label: 'Season' },
                  { id: 'all', label: 'All' },
                ] as const
              ).map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => setDatePreset(preset.id)}
                  className={`rounded-md px-2.5 py-1.5 font-medium transition ${
                    datePreset === preset.id
                      ? 'bg-[#173829] text-[#fbf5e8]'
                      : 'text-[#9ab5a7] hover:text-[#f0e8da]'
                  }`}
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Mode Selector Pills */}
        <div className="mt-4 flex flex-wrap gap-1.5">
          {MODE_OPTIONS.map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setMode(opt.id)}
              className={`rounded-full border px-3 py-1 text-xs font-medium transition ${
                mode === opt.id
                  ? 'border-amber-400/55 bg-amber-500/15 text-amber-200'
                  : 'border-emerald-900/70 bg-[#081711]/75 text-[#9ab5a7] hover:border-amber-500/30 hover:text-[#f0e8da]'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        {/* Chart */}
        <div className="mt-5 h-[400px] w-full">
          {chartData.length === 0 ? (
            <div className="flex h-full items-center justify-center text-sm text-[#739282]">
              No snapshot history available for this selection.
            </div>
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={chartData} margin={{ top: 10, right: 20, left: 6, bottom: 8 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1a392b" />
                <XAxis
                  dataKey="date"
                  tickFormatter={formatShortDate}
                  stroke="#5e8270"
                  tick={{ fill: '#9ab5a7', fontSize: 11 }}
                  minTickGap={32}
                />
                <YAxis
                  stroke="#5e8270"
                  tick={{ fill: '#9ab5a7', fontSize: 11 }}
                  domain={['auto', 'auto']}
                  tickFormatter={(v: number) =>
                    mode === 'raw' || mode === 'delta'
                      ? `${(v / 1000).toFixed(0)}k`
                      : `${v.toFixed(0)}`
                  }
                />
                {mode === 'delta' ? (
                  <ReferenceLine y={0} stroke="#5e8270" strokeDasharray="4 4" />
                ) : mode !== 'raw' ? (
                  <ReferenceLine y={100} stroke="#5e8270" strokeDasharray="4 4" />
                ) : null}
                <Tooltip
                  content={({ active, payload, label }) => {
                    if (!active || !payload || payload.length === 0) return null;
                    const sorted = [...payload].sort(
                      (a, b) => Number(b.value ?? 0) - Number(a.value ?? 0)
                    );
                    return (
                      <div className="rounded-xl border border-amber-500/40 bg-[#07150f]/95 p-3 shadow-2xl backdrop-blur">
                        <div className="mb-2 border-b border-emerald-900/70 pb-1.5 text-xs font-semibold text-[#f0e8da]">
                          {formatFullDate(String(label))}
                        </div>
                        <div className="space-y-1">
                          {sorted.map((entry) => {
                            const owner = String(entry.dataKey);
                            const val = Number(entry.value ?? 0);
                            return (
                              <div
                                key={owner}
                                className="flex items-center justify-between gap-5 text-xs"
                              >
                                <span className="flex items-center gap-2 text-[#d8d0c0]">
                                  <span
                                    className="h-2 w-2 rounded-full"
                                    style={{ backgroundColor: entry.color }}
                                  />
                                  <span className="font-medium">{owner}</span>
                                </span>
                                <span className="font-mono font-semibold text-[#fbf5e8]">
                                  {mode === 'delta'
                                    ? formatDelta(val)
                                    : mode === 'raw'
                                    ? formatValue(val)
                                    : val.toFixed(1)}
                                </span>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    );
                  }}
                />
                {visibleOwners.map((owner) => (
                  <Line
                    key={owner}
                    type="monotone"
                    dataKey={owner}
                    name={owner}
                    stroke={colorMap[owner]}
                    strokeWidth={2}
                    dot={false}
                    activeDot={{ r: 4, strokeWidth: 0 }}
                    isAnimationActive={false}
                  />
                ))}
              </LineChart>
            </ResponsiveContainer>
          )}
        </div>

        {/* Interactive Team Filter Bar */}
        <div className="mt-4 border-t border-emerald-900/70 pt-4">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="text-[#9ab5a7]">
              Click a team to toggle · Double-click to solo
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={selectAllOwners}
                className="rounded border border-emerald-900/80 bg-[#07150f] px-2.5 py-1 text-[#d8d0c0] hover:border-amber-500/30 hover:text-[#fbf5e8]"
              >
                All ({owners.length})
              </button>
              <button
                type="button"
                onClick={selectTopSix}
                className="rounded border border-emerald-900/80 bg-[#07150f] px-2.5 py-1 text-[#d8d0c0] hover:border-amber-500/30 hover:text-[#fbf5e8]"
              >
                Top 6
              </button>
            </div>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {owners.map((owner) => {
              const active = selectedOwners.has(owner);
              return (
                <button
                  key={owner}
                  type="button"
                  onClick={() => toggleOwner(owner)}
                  onDoubleClick={() => soloOwner(owner)}
                  title={`${teamNameByOwner[owner] ?? owner} (double-click to solo)`}
                  className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs transition ${
                    active
                      ? 'border-amber-500/35 bg-[#122e22] text-[#fbf5e8]'
                      : 'border-emerald-900/50 bg-[#081711]/45 text-[#739282] opacity-60 hover:opacity-100'
                  }`}
                >
                  <span
                    className="h-2 w-2 rounded-full"
                    style={{ backgroundColor: colorMap[owner] }}
                  />
                  <span>{owner}</span>
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* Dynasty vs Redraft Quadrant (Contenders vs Rebuilders) */}
      <section className="rounded-2xl border border-amber-500/20 bg-[#0c2017]/85 p-5 shadow-xl">
        <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="font-serif text-lg font-semibold text-[#fbf5e8]">
              League Competitive Window (Dynasty vs. Redraft Value)
            </h2>
            <p className="text-xs text-[#9ab5a7]">
              Top-right: Juggernauts · Top-left: Win-Now Contenders · Bottom-right: Rising Young
              Cores · Click a dot to inspect roster
            </p>
          </div>
          <div className="flex items-center gap-3 text-xs text-[#9ab5a7]">
            <span>Avg Dynasty: {formatValue(quadrantData.avgDynasty)}</span>
            <span>Avg Redraft: {formatValue(quadrantData.avgRedraft)}</span>
          </div>
        </div>

        <div className="mt-4 h-[340px] w-full">
          <ResponsiveContainer width="100%" height="100%">
            <ScatterChart margin={{ top: 16, right: 24, bottom: 16, left: 12 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#1a392b" />
              <XAxis
                type="number"
                dataKey="dynasty"
                name="Dynasty Value"
                domain={['auto', 'auto']}
                stroke="#5e8270"
                tick={{ fill: '#9ab5a7', fontSize: 11 }}
                tickFormatter={(v: number) => `${(v / 1000).toFixed(0)}k`}
                label={{
                  value: 'Dynasty Value',
                  position: 'insideBottom',
                  offset: -8,
                  fill: '#9ab5a7',
                  fontSize: 11,
                }}
              />
              <YAxis
                type="number"
                dataKey="redraft"
                name="Redraft Value"
                domain={['auto', 'auto']}
                stroke="#5e8270"
                tick={{ fill: '#9ab5a7', fontSize: 11 }}
                tickFormatter={(v: number) => `${(v / 1000).toFixed(0)}k`}
                label={{
                  value: 'Redraft Value',
                  angle: -90,
                  position: 'insideLeft',
                  fill: '#9ab5a7',
                  fontSize: 11,
                }}
              />
              <ZAxis range={[120, 120]} />
              <ReferenceLine
                x={quadrantData.avgDynasty}
                stroke="#4b6e5e"
                strokeDasharray="4 4"
              />
              <ReferenceLine
                y={quadrantData.avgRedraft}
                stroke="#4b6e5e"
                strokeDasharray="4 4"
              />
              <Tooltip
                cursor={{ strokeDasharray: '3 3', stroke: '#475569' }}
                content={({ active, payload }) => {
                  if (!active || !payload || payload.length === 0) return null;
                  const pt = payload[0].payload as (typeof quadrantData.points)[number];
                  return (
                    <div className="rounded-xl border border-amber-500/40 bg-[#07150f]/95 p-3 text-xs shadow-2xl">
                      <div className="font-semibold text-[#fbf5e8]">{pt.teamName}</div>
                      <div className="mb-1.5 text-[#9ab5a7]">@{pt.owner}</div>
                      <div className="space-y-0.5 font-mono">
                        <div>Dynasty: {formatValue(pt.dynasty)} (#{pt.rank})</div>
                        <div>Redraft: {formatValue(pt.redraft)}</div>
                        <div>Adj. Age: {pt.age.toFixed(1)}</div>
                      </div>
                    </div>
                  );
                }}
              />
              <Legend content={() => null} />
              <Scatter
                data={quadrantData.points}
                onClick={(entry) => {
                  if (entry?.owner) onSelectTeam(String(entry.owner));
                }}
                className="cursor-pointer"
              >
                {quadrantData.points.map((pt) => (
                  <Cell
                    key={pt.owner}
                    fill={colorMap[pt.owner]}
                    stroke="#07140f"
                    strokeWidth={1.5}
                  />
                ))}
              </Scatter>
            </ScatterChart>
          </ResponsiveContainer>
        </div>

        {/* Owner legend for scatter */}
        <div className="mt-2 flex flex-wrap gap-3 text-xs">
          {quadrantData.points.map((pt) => (
            <button
              key={pt.owner}
              type="button"
              onClick={() => onSelectTeam(pt.owner)}
              className="inline-flex items-center gap-1.5 text-[#d8d0c0] hover:text-[#fbf5e8]"
            >
              <span
                className="h-2.5 w-2.5 rounded-full"
                style={{ backgroundColor: colorMap[pt.owner] }}
              />
              <span>{pt.owner}</span>
            </button>
          ))}
        </div>
      </section>
    </div>
  );
}
