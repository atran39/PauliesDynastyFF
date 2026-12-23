'use client';

import { useMemo } from 'react';
import {
  CartesianGrid,
  Cell,
  LabelList,
  ReferenceLine,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
  ZAxis,
} from 'recharts';
import { computeLinearRegression } from '@/lib/analytics';
import { deltaColorClass, formatDecimal, formatValue } from '@/lib/format';
import type { SleeperProductionRow } from '@/lib/types';

interface ProductionTabProps {
  sleeperProduction: SleeperProductionRow[];
  colorMap: Record<string, string>;
  onSelectTeam: (owner: string) => void;
}

export function ProductionTab({
  sleeperProduction,
  colorMap,
  onSelectTeam,
}: ProductionTabProps) {
  const { enriched, regression, trendSegment, xDomain, yDomain } = useMemo(() => {
    const pts = sleeperProduction.map((r) => ({
      x: Number(r.total_yards),
      y: Number(r.total_tds),
    }));
    const reg = computeLinearRegression(pts);

    const withExpected = sleeperProduction.map((r) => {
      const expectedTds = reg ? reg.slope * Number(r.total_yards) + reg.intercept : null;
      const tdDiff = expectedTds !== null ? Number(r.total_tds) - expectedTds : null;
      return {
        ...r,
        total_yards: Number(r.total_yards),
        total_tds: Number(r.total_tds),
        label: r.owner || r.team_name,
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
  }, [sleeperProduction]);

  if (sleeperProduction.length === 0) {
    return (
      <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-10 text-center text-sm text-slate-400">
        No regular-season Sleeper starter production data available for this season yet.
      </div>
    );
  }

  const season = sleeperProduction[0].season;
  const lastWeek = sleeperProduction[0].last_scored_week;

  return (
    <div className="space-y-6">
      {/* Scatter Plot + Linear Regression */}
      <section className="rounded-2xl border border-slate-800/80 bg-slate-900/60 p-5 shadow-xl">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-lg font-semibold text-white">
              Starter Yards vs. Touchdowns — {season} Regular Season (Weeks 1–{lastWeek})
            </h2>
            <p className="text-xs text-slate-400">
              Passing + rushing + receiving stats from actual weekly starting lineups · Above
              trendline = TD efficiency; below = positive TD regression candidate
            </p>
          </div>
          {regression ? (
            <div className="rounded-lg border border-slate-800 bg-slate-950 px-3 py-1.5 font-mono text-xs text-slate-300">
              R² = {regression.rSquared.toFixed(3)} · {(regression.slope * 1000).toFixed(2)} TDs /
              1,000 yds
            </div>
          ) : null}
        </div>

        <div className="mt-4 h-[400px] w-full">
          <ResponsiveContainer width="100%" height="100%">
            <ScatterChart margin={{ top: 24, right: 32, bottom: 24, left: 12 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
              <XAxis
                type="number"
                dataKey="total_yards"
                name="Total Yards"
                domain={xDomain}
                stroke="#64748b"
                tick={{ fill: '#94a3b8', fontSize: 11 }}
                tickFormatter={(v: number) => `${(v / 1000).toFixed(1)}k`}
                label={{
                  value: 'Starter Total Yards (Pass + Rush + Rec)',
                  position: 'insideBottom',
                  offset: -12,
                  fill: '#94a3b8',
                  fontSize: 11,
                }}
              />
              <YAxis
                type="number"
                dataKey="total_tds"
                name="Total TDs"
                domain={yDomain}
                stroke="#64748b"
                tick={{ fill: '#94a3b8', fontSize: 11 }}
                label={{
                  value: 'Starter Total Touchdowns',
                  angle: -90,
                  position: 'insideLeft',
                  fill: '#94a3b8',
                  fontSize: 11,
                }}
              />
              <ZAxis range={[130, 130]} />
              {trendSegment ? (
                <ReferenceLine
                  segment={trendSegment}
                  stroke="#94a3b8"
                  strokeWidth={2}
                  strokeDasharray="6 4"
                  ifOverflow="extendDomain"
                />
              ) : null}
              <Tooltip
                cursor={{ strokeDasharray: '3 3', stroke: '#475569' }}
                content={({ active, payload }) => {
                  if (!active || !payload || payload.length === 0) return null;
                  const row = payload[0].payload as (typeof enriched)[number];
                  if (!row || !('team_name' in row)) return null;
                  return (
                    <div className="rounded-xl border border-slate-700 bg-slate-950/95 p-3 text-xs shadow-2xl">
                      <div className="font-semibold text-white">{row.team_name}</div>
                      {row.owner ? (
                        <div className="mb-1.5 text-slate-400">@{row.owner}</div>
                      ) : null}
                      <div className="space-y-0.5 font-mono">
                        <div>Total Yards: {formatValue(row.total_yards)}</div>
                        <div>Total TDs: {formatDecimal(row.total_tds, 0)}</div>
                        {row.expectedTds !== null ? (
                          <div className="text-slate-400">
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
                onClick={(entry) => {
                  if (entry?.owner) onSelectTeam(String(entry.owner));
                }}
                className="cursor-pointer"
                isAnimationActive={false}
              >
                {enriched.map((row) => (
                  <Cell
                    key={row.roster_id}
                    fill={(row.owner && colorMap[row.owner]) || '#38bdf8'}
                    stroke="#0f172a"
                    strokeWidth={1.5}
                  />
                ))}
                <LabelList
                  dataKey="label"
                  position="top"
                  offset={8}
                  fill="#cbd5e1"
                  fontSize={10}
                />
              </Scatter>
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
              className="inline-flex items-center gap-1.5 text-slate-300 hover:text-white"
            >
              <span
                className="h-2.5 w-2.5 rounded-full"
                style={{ backgroundColor: (row.owner && colorMap[row.owner]) || '#38bdf8' }}
              />
              <span>{row.team_name}</span>
            </button>
          ))}
        </div>
      </section>

      {/* Breakdown Table */}
      <section className="rounded-2xl border border-slate-800/80 bg-slate-900/60 p-5 shadow-xl">
        <h2 className="mb-3 text-lg font-semibold text-white">
          Starter Production Breakdown ({season}, Weeks 1–{lastWeek})
        </h2>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] text-left text-xs">
            <thead>
              <tr className="border-b border-slate-800 text-[11px] uppercase text-slate-400">
                <th className="py-2 pr-3 font-medium">Team</th>
                <th className="px-2 py-2 text-right font-medium">Pass Yds</th>
                <th className="px-2 py-2 text-right font-medium">Rush Yds</th>
                <th className="px-2 py-2 text-right font-medium">Rec Yds</th>
                <th className="px-2 py-2 text-right font-medium text-white">Total Yds</th>
                <th className="px-2 py-2 text-right font-medium">Pass TDs</th>
                <th className="px-2 py-2 text-right font-medium">Rush TDs</th>
                <th className="px-2 py-2 text-right font-medium">Rec TDs</th>
                <th className="px-2 py-2 text-right font-medium text-white">Total TDs</th>
                <th className="pl-2 py-2 text-right font-medium">TDs vs Exp</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60 font-mono">
              {enriched.map((r) => (
                <tr
                  key={r.roster_id}
                  onClick={() => r.owner && onSelectTeam(r.owner)}
                  className="cursor-pointer transition hover:bg-slate-800/40"
                >
                  <td className="py-2.5 pr-3 font-sans">
                    <div className="font-medium text-white">{r.team_name}</div>
                    {r.owner ? <div className="text-[11px] text-slate-400">@{r.owner}</div> : null}
                  </td>
                  <td className="px-2 py-2.5 text-right text-slate-300">
                    {formatValue(r.pass_yards)}
                  </td>
                  <td className="px-2 py-2.5 text-right text-slate-300">
                    {formatValue(r.rush_yards)}
                  </td>
                  <td className="px-2 py-2.5 text-right text-slate-300">
                    {formatValue(r.rec_yards)}
                  </td>
                  <td className="px-2 py-2.5 text-right font-semibold text-white">
                    {formatValue(r.total_yards)}
                  </td>
                  <td className="px-2 py-2.5 text-right text-slate-300">
                    {formatDecimal(r.pass_tds, 0)}
                  </td>
                  <td className="px-2 py-2.5 text-right text-slate-300">
                    {formatDecimal(r.rush_tds, 0)}
                  </td>
                  <td className="px-2 py-2.5 text-right text-slate-300">
                    {formatDecimal(r.rec_tds, 0)}
                  </td>
                  <td className="px-2 py-2.5 text-right font-semibold text-white">
                    {formatDecimal(r.total_tds, 0)}
                  </td>
                  <td
                    className={`pl-2 py-2.5 text-right font-semibold ${deltaColorClass(
                      r.tdDiff
                    )}`}
                  >
                    {r.tdDiff !== null
                      ? `${r.tdDiff >= 0 ? '+' : ''}${r.tdDiff.toFixed(1)}`
                      : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
