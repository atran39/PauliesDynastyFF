'use client';

import { useMemo } from 'react';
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
import { summarizeAttribution } from '@/lib/analytics';
import { deltaColorClass, formatDelta, formatFullDate, formatShortDate } from '@/lib/format';
import type { DailyAttributionRow } from '@/lib/types';

interface AttributionTabProps {
  attributionRows: DailyAttributionRow[];
  teamNameByOwner: Record<string, string>;
  colorMap: Record<string, string>;
  onSelectTeam: (owner: string) => void;
}

export function AttributionTab({
  attributionRows,
  teamNameByOwner,
  colorMap,
  onSelectTeam,
}: AttributionTabProps) {
  const { summaries, cumulativeByOwner } = useMemo(
    () => summarizeAttribution(attributionRows),
    [attributionRows]
  );

  const barData = useMemo(
    () =>
      summaries.map((s) => ({
        owner: s.owner,
        Repricing: s.repricing,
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

  return (
    <div className="space-y-6">
      {/* Grouped Bar Overview + Summary Table */}
      <div className="grid gap-6 xl:grid-cols-2">
        <section className="rounded-2xl border border-slate-800/80 bg-slate-900/60 p-5 shadow-xl">
          <h2 className="text-lg font-semibold text-white">
            Asset Repricing vs. Net Roster Moves
          </h2>
          <p className="mb-4 text-xs text-slate-400">
            100% reconciled breakdown of dynasty value change: market appreciation of held players
            vs. trades, waivers, and draft picks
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
                <Bar dataKey="Repricing" fill="#38bdf8" radius={[0, 3, 3, 0]} />
                <Bar dataKey="Net Roster Moves" fill="#f97316" radius={[0, 3, 3, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>

        <section className="rounded-2xl border border-slate-800/80 bg-slate-900/60 p-5 shadow-xl">
          <h2 className="text-lg font-semibold text-white">Attribution Summary Table</h2>
          <p className="mb-4 text-xs text-slate-400">
            Repricing + Net Roster Moves = Total Reported Dynasty Value Change
          </p>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-800 text-[11px] uppercase text-slate-400">
                  <th className="py-2 pr-2 font-medium">Owner</th>
                  <th className="px-2 py-2 text-right font-medium text-sky-300">Repricing</th>
                  <th className="px-2 py-2 text-right font-medium text-emerald-300">Additions</th>
                  <th className="px-2 py-2 text-right font-medium text-rose-300">Departures</th>
                  <th className="px-2 py-2 text-right font-medium text-orange-300">Net Moves</th>
                  <th className="pl-2 py-2 text-right font-medium text-white">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60 font-mono">
                {summaries.map((s) => (
                  <tr
                    key={s.owner}
                    onClick={() => onSelectTeam(s.owner)}
                    className="cursor-pointer transition hover:bg-slate-800/40"
                  >
                    <td className="py-2.5 pr-2 font-sans font-medium text-slate-200">
                      <span className="inline-flex items-center gap-2">
                        <span
                          className="h-2 w-2 rounded-full"
                          style={{ backgroundColor: colorMap[s.owner] }}
                        />
                        {s.owner}
                      </span>
                    </td>
                    <td className={`px-2 py-2.5 text-right ${deltaColorClass(s.repricing)}`}>
                      {formatDelta(s.repricing)}
                    </td>
                    <td className="px-2 py-2.5 text-right text-slate-300">
                      {formatDelta(s.additions)}
                    </td>
                    <td className="px-2 py-2.5 text-right text-slate-400">
                      {formatDelta(s.departures)}
                    </td>
                    <td className={`px-2 py-2.5 text-right ${deltaColorClass(s.netRosterChange)}`}>
                      {formatDelta(s.netRosterChange)}
                    </td>
                    <td
                      className={`pl-2 py-2.5 text-right font-semibold ${deltaColorClass(
                        s.totalValueChange
                      )}`}
                    >
                      {formatDelta(s.totalValueChange)}
                    </td>
                  </tr>
                ))}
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
              Cumulative Attribution by Team
            </h2>
            <p className="text-xs text-slate-400">
              How each manager built (or lost) value over time
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-4 text-xs text-slate-300">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-0.5 w-4 bg-sky-400" /> Asset Repricing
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
            return (
              <div
                key={s.owner}
                onClick={() => onSelectTeam(s.owner)}
                className="cursor-pointer rounded-xl border border-slate-800/80 bg-slate-950/60 p-3.5 transition hover:border-slate-700"
              >
                <div className="mb-2 flex items-baseline justify-between gap-2">
                  <div>
                    <div className="text-sm font-semibold text-white">{s.owner}</div>
                    <div className="truncate text-[11px] text-slate-400">
                      {teamNameByOwner[s.owner] ?? s.owner}
                    </div>
                  </div>
                  <div
                    className={`font-mono text-xs font-semibold ${deltaColorClass(
                      s.totalValueChange
                    )}`}
                  >
                    {formatDelta(s.totalValueChange)}
                  </div>
                </div>
                <div className="h-[150px] w-full">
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
                        name="Repricing"
                        stroke="#38bdf8"
                        strokeWidth={1.75}
                        dot={false}
                        isAnimationActive={false}
                      />
                      <Line
                        type="monotone"
                        dataKey="netRosterChange"
                        name="Roster Moves"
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
