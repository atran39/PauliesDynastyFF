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
} from 'recharts';
import {
  buildDailyTeamSeries,
  transformTeamSeries,
  type NormalizationMode,
  type ValueMetric,
} from '@/lib/analytics';
import { buildOwnerColorMap } from '@/lib/colors';
import { formatDelta, formatFullDate, formatShortDate, formatValue } from '@/lib/format';
import { useNavigateToTeam } from '@/lib/useTeamNavigation';
import type { League, TeamHistoryPoint, TeamSnapshot } from '@/lib/types';

interface TrendsTabProps {
  teamHistory: TeamHistoryPoint[];
  latestTeamSnapshots: TeamSnapshot[];
  owners: string[];
  teamNameByOwner: Record<string, string>;
  colorMap?: Record<string, string>;
  activeLeague: League | null;
  selectedSeason?: number | 'all';
  onSelectTeam?: (owner: string) => void;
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
  colorMap: colorMapProp,
  activeLeague,
  selectedSeason,
  onSelectTeam: onSelectTeamProp,
}: TrendsTabProps) {
  const navigateToTeam = useNavigateToTeam(selectedSeason);
  const onSelectTeam = onSelectTeamProp ?? navigateToTeam;
  const colorMap = useMemo(
    () => colorMapProp ?? buildOwnerColorMap(owners),
    [colorMapProp, owners]
  );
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
      fillColor: colorMap[t.owner] || '#9e1f2e',
      dynasty: t.dynasty_overall_value,
      redraft: t.redraft_overall_value,
      age: t.adjusted_average_age ?? 26,
      rank: t.dynasty_overall_rank,
    }));
    return { points, avgDynasty, avgRedraft };
  }, [latestTeamSnapshots, colorMap]);

  const activeModeInfo = MODE_OPTIONS.find((m) => m.id === mode);

  return (
    <div className="space-y-6">
      {/* Main Value Trend Card */}
      <section className="rounded-2xl border border-[#dfd2b8] bg-[#fffdf9] p-5 shadow-sm shadow-[#3d2e17]/5">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <h2 className="font-serif text-lg font-semibold text-[#1c1915]">
              {metric === 'dynasty' ? 'Dynasty' : 'Redraft'} Team Value — {activeModeInfo?.label}
            </h2>
            <p className="text-xs text-[#645b4e]">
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
            <div className="inline-flex rounded-lg border border-[#dfd2b8] bg-[#f4ede0] p-0.5 text-xs">
              {(['dynasty', 'redraft'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setMetric(m)}
                  className={`rounded-md px-3 py-1.5 font-medium capitalize transition ${
                    metric === m
                      ? 'bg-[#9e1f2e] text-[#fffdf9] shadow-xs'
                      : 'text-[#645b4e] hover:text-[#2c261f]'
                  }`}
                >
                  {m}
                </button>
              ))}
            </div>

            {/* Date Range Presets */}
            <div className="inline-flex rounded-lg border border-[#dfd2b8] bg-[#f4ede0] p-0.5 text-xs">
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
                      ? 'bg-[#146c43] text-[#fffdf9]'
                      : 'text-[#645b4e] hover:text-[#2c261f]'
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
                  ? 'border-[#9e1f2e] bg-[#9e1f2e] text-[#fffdf9]'
                  : 'border-[#e6dcc8] bg-[#faf6ee] text-[#645b4e] hover:border-[#c8b28a] hover:text-[#2c261f]'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        {/* Chart */}
        <div className="mt-5 h-[400px] w-full">
          {chartData.length === 0 ? (
            <div className="flex h-full items-center justify-center text-sm text-[#787062]">
              No snapshot history available for this selection.
            </div>
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={chartData} margin={{ top: 10, right: 20, left: 6, bottom: 8 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e6dcc8" />
                <XAxis
                  dataKey="date"
                  tickFormatter={formatShortDate}
                  stroke="#8c806d"
                  tick={{ fill: '#645b4e', fontSize: 11 }}
                  minTickGap={32}
                />
                <YAxis
                  stroke="#8c806d"
                  tick={{ fill: '#645b4e', fontSize: 11 }}
                  domain={['auto', 'auto']}
                  tickFormatter={(v: number) =>
                    mode === 'raw' || mode === 'delta'
                      ? `${(v / 1000).toFixed(0)}k`
                      : `${v.toFixed(0)}`
                  }
                />
                {mode === 'delta' ? (
                  <ReferenceLine y={0} stroke="#8c806d" strokeDasharray="4 4" />
                ) : mode !== 'raw' ? (
                  <ReferenceLine y={100} stroke="#8c806d" strokeDasharray="4 4" />
                ) : null}
                <Tooltip
                  content={({ active, payload, label }) => {
                    if (!active || !payload || payload.length === 0) return null;
                    const sorted = [...payload].sort(
                      (a, b) => Number(b.value ?? 0) - Number(a.value ?? 0)
                    );
                    return (
                      <div className="rounded-xl border border-[#d6be88] bg-[#fffdf9]/95 text-[#1c1915] p-3 shadow-lg backdrop-blur">
                        <div className="mb-2 border-b border-[#e6dcc8] pb-1.5 text-xs font-semibold text-[#2c261f]">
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
                                <span className="flex items-center gap-2 text-[#3b352c]">
                                  <span
                                    className="h-2 w-2 rounded-full"
                                    style={{ backgroundColor: entry.color }}
                                  />
                                  <span className="font-medium">{owner}</span>
                                </span>
                                <span className="font-mono font-semibold text-[#1c1915]">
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
        <div className="mt-4 border-t border-[#e6dcc8] pt-4">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="text-[#645b4e]">
              Click a team to toggle · Double-click to solo
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={selectAllOwners}
                className="rounded border border-[#dfd2b8] bg-[#f4ede0] px-2.5 py-1 text-[#3b352c] hover:border-[#c8b28a] hover:text-[#1c1915]"
              >
                All ({owners.length})
              </button>
              <button
                type="button"
                onClick={selectTopSix}
                className="rounded border border-[#dfd2b8] bg-[#f4ede0] px-2.5 py-1 text-[#3b352c] hover:border-[#c8b28a] hover:text-[#1c1915]"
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
                      ? 'border-[#c8b28a] bg-[#faf4e8] text-[#1c1915]'
                      : 'border-[#e6dcc8] bg-[#f8f3e9] text-[#787062] opacity-65 hover:opacity-100'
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
      <section className="rounded-2xl border border-[#dfd2b8] bg-[#fffdf9] p-5 shadow-sm shadow-[#3d2e17]/5">
        <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="font-serif text-lg font-semibold text-[#1c1915]">
              League Competitive Window (Dynasty vs. Redraft Value)
            </h2>
            <p className="text-xs text-[#645b4e]">
              Top-right: Juggernauts · Top-left: Win-Now Contenders · Bottom-right: Rising Young
              Cores · Click a dot to inspect roster
            </p>
          </div>
          <div className="flex items-center gap-3 text-xs text-[#645b4e]">
            <span>Avg Dynasty: {formatValue(quadrantData.avgDynasty)}</span>
            <span>Avg Redraft: {formatValue(quadrantData.avgRedraft)}</span>
          </div>
        </div>

        <div className="mt-4 h-[380px] w-full">
          <ResponsiveContainer width="100%" height="100%">
            <ScatterChart margin={{ top: 24, right: 48, bottom: 20, left: 24 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e6dcc8" />
              <XAxis
                type="number"
                dataKey="dynasty"
                name="Dynasty Value"
                domain={['auto', 'auto']}
                stroke="#8c806d"
                tick={{ fill: '#645b4e', fontSize: 11 }}
                tickFormatter={(v: number) => `${(v / 1000).toFixed(0)}k`}
                label={{
                  value: 'Dynasty Value',
                  position: 'insideBottom',
                  offset: -8,
                  fill: '#645b4e',
                  fontSize: 11,
                }}
              />
              <YAxis
                type="number"
                dataKey="redraft"
                name="Redraft Value"
                domain={['auto', 'auto']}
                stroke="#8c806d"
                tick={{ fill: '#645b4e', fontSize: 11 }}
                tickFormatter={(v: number) => `${(v / 1000).toFixed(0)}k`}
                label={{
                  value: 'Redraft Value',
                  angle: -90,
                  position: 'insideLeft',
                  fill: '#645b4e',
                  fontSize: 11,
                }}
              />
              <ZAxis range={[120, 120]} />
              <ReferenceLine
                x={quadrantData.avgDynasty}
                stroke="#8c806d"
                strokeDasharray="4 4"
              />
              <ReferenceLine
                y={quadrantData.avgRedraft}
                stroke="#8c806d"
                strokeDasharray="4 4"
              />
              <Tooltip
                cursor={{ strokeDasharray: '3 3', stroke: '#8c806d' }}
                content={({ active, payload }) => {
                  if (!active || !payload || payload.length === 0) return null;
                  const pt = payload[0].payload as (typeof quadrantData.points)[number];
                  return (
                    <div className="rounded-xl border border-[#d6be88] bg-[#fffdf9]/95 text-[#1c1915] p-3 text-xs shadow-lg">
                      <div className="font-semibold text-[#1c1915]">{pt.teamName}</div>
                      <div className="mb-1.5 text-[#645b4e]">@{pt.owner}</div>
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
                shape={renderQuadrantPoint}
                onClick={(entry) => {
                  if (entry?.owner) onSelectTeam(String(entry.owner));
                }}
                isAnimationActive={false}
              />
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
              className="inline-flex items-center gap-1.5 text-[#3b352c] hover:text-[#1c1915]"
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

function renderQuadrantPoint(props: unknown) {
  const { cx, cy, payload } = props as {
    cx?: number;
    cy?: number;
    payload?: { owner?: string; fillColor?: string };
  };
  if (typeof cx !== 'number' || typeof cy !== 'number' || !payload) return <g />;
  return (
    <g className="cursor-pointer">
      <circle
        cx={cx}
        cy={cy}
        r={6.5}
        fill={payload.fillColor || '#9e1f2e'}
        stroke="#fffdf9"
        strokeWidth={1.75}
      />
      <text
        x={cx}
        y={cy - 11}
        textAnchor="middle"
        fill="#1c1915"
        fontSize={10.5}
        fontWeight={600}
        stroke="#fffdf9"
        strokeWidth={3.5}
        paintOrder="stroke"
      >
        {payload.owner || ''}
      </text>
    </g>
  );
}
