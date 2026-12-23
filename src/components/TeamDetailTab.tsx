'use client';

import { useCallback, useMemo, useState } from 'react';
import { Flame, TrendingDown, Search } from 'lucide-react';
import { PositionBadge } from './PositionBadge';
import { SortHeader, useTableSort } from './SortableTable';
import { deltaColorClass, formatDecimal, formatDelta, formatValue } from '@/lib/format';
import type { RosterAssetWithPlayer, TeamSnapshot, WaiverPlayer } from '@/lib/types';

interface TeamDetailTabProps {
  selectedOwner: string;
  onSelectOwner: (owner: string) => void;
  latestTeamSnapshots: TeamSnapshot[];
  latestRosterAssets: RosterAssetWithPlayer[];
  topWaivers: WaiverPlayer[];
  colorMap: Record<string, string>;
}

type AssetSort = 'dynasty_value' | 'redraft_value' | 'trend_30_day' | 'age';

export function TeamDetailTab({
  selectedOwner,
  onSelectOwner,
  latestTeamSnapshots,
  latestRosterAssets,
  topWaivers,
  colorMap,
}: TeamDetailTabProps) {
  const [posFilter, setPosFilter] = useState<string>('ALL');
  const [waiverPos, setWaiverPos] = useState<string>('ALL');
  const [search, setSearch] = useState('');
  const [sortBy, setSortBy] = useState<AssetSort>('dynasty_value');

  const team = useMemo(
    () =>
      latestTeamSnapshots.find((t) => t.owner === selectedOwner) ??
      latestTeamSnapshots[0] ??
      null,
    [latestTeamSnapshots, selectedOwner]
  );

  const teamAssets = useMemo(() => {
    if (!team) return [];
    return latestRosterAssets.filter((a) => a.owner === team.owner);
  }, [latestRosterAssets, team]);

  const filteredAssets = useMemo(() => {
    const q = search.trim().toLowerCase();
    return teamAssets
      .filter((a) => {
        if (posFilter !== 'ALL' && a.player?.position !== posFilter) return false;
        if (q && !(a.player?.name ?? '').toLowerCase().includes(q)) return false;
        return true;
      })
      .sort((a, b) => {
        if (sortBy === 'age') {
          return (a.player?.age ?? 99) - (b.player?.age ?? 99);
        }
        return Number(b[sortBy] ?? 0) - Number(a[sortBy] ?? 0);
      });
  }, [teamAssets, posFilter, search, sortBy]);

  const starters = useMemo(
    () => filteredAssets.filter((a) => a.starter),
    [filteredAssets]
  );
  const benchAndPicks = useMemo(
    () => filteredAssets.filter((a) => !a.starter),
    [filteredAssets]
  );

  const { risers, fallers } = useMemo(() => {
    const nonPicks = teamAssets.filter((a) => a.player?.position !== 'PICK');
    const r = [...nonPicks].sort((a, b) => b.trend_30_day - a.trend_30_day).slice(0, 5);
    const f = [...nonPicks].sort((a, b) => a.trend_30_day - b.trend_30_day).slice(0, 5);
    return { risers: r, fallers: f };
  }, [teamAssets]);

  const filteredWaivers = useMemo(() => {
    return topWaivers.filter((w) => waiverPos === 'ALL' || w.position === waiverPos);
  }, [topWaivers, waiverPos]);

  if (!team) {
    return (
      <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-10 text-center text-sm text-slate-400">
        No roster data available.
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Team Selector Pills */}
      <div className="flex flex-wrap gap-1.5">
        {[...latestTeamSnapshots]
          .sort((a, b) => a.dynasty_overall_rank - b.dynasty_overall_rank)
          .map((t) => {
            const active = t.owner === team.owner;
            return (
              <button
                key={t.owner}
                type="button"
                onClick={() => onSelectOwner(t.owner)}
                className={`inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-medium transition ${
                  active
                    ? 'border-sky-500/60 bg-sky-500/15 text-white shadow'
                    : 'border-slate-800 bg-slate-900/60 text-slate-400 hover:border-slate-700 hover:text-slate-200'
                }`}
              >
                <span
                  className="h-2 w-2 rounded-full"
                  style={{ backgroundColor: colorMap[t.owner] }}
                />
                <span>{t.owner}</span>
                <span className="font-mono text-[10px] opacity-70">
                  #{t.dynasty_overall_rank}
                </span>
              </button>
            );
          })}
      </div>

      {/* Team Summary Header Card */}
      <section className="rounded-2xl border border-slate-800/80 bg-slate-900/60 p-5 shadow-xl">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <div className="flex items-center gap-2.5">
              <span
                className="h-3.5 w-3.5 rounded-full"
                style={{ backgroundColor: colorMap[team.owner] }}
              />
              <h2 className="text-xl font-bold text-white">{team.team_name}</h2>
              <span className="rounded-md border border-slate-700 bg-slate-950 px-2 py-0.5 font-mono text-xs text-slate-300">
                @{team.owner}
              </span>
            </div>
            <p className="mt-1 text-xs text-slate-400">
              Record {team.wins}-{team.losses}
              {team.ties > 0 ? `-${team.ties}` : ''} · {formatValue(team.points_scored)} PF · PPG
              Rank #{team.ppg_rank ?? '—'} · Max PF Rank #{team.max_points_for_rank ?? '—'} · Adj.
              Age {formatDecimal(team.adjusted_average_age, 1)}
            </p>
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <StatMini
              label="Dynasty"
              value={formatValue(team.dynasty_overall_value)}
              sub={`Rank #${team.dynasty_overall_rank}`}
            />
            <StatMini
              label="Redraft"
              value={formatValue(team.redraft_overall_value)}
              sub={`Rank #${team.redraft_overall_rank ?? '—'}`}
            />
            <StatMini
              label="30D Trend"
              value={formatDelta(team.dynasty_trend_30_day)}
              valueClass={deltaColorClass(team.dynasty_trend_30_day)}
              sub="Dynasty value"
            />
            <StatMini
              label="Draft Capital"
              value={formatValue(team.dynasty_pick_value)}
              sub={`Rank #${team.dynasty_pick_rank ?? '—'}`}
            />
          </div>
        </div>

        {/* Positional Rank Pills */}
        <div className="mt-4 grid grid-cols-2 gap-2 border-t border-slate-800/80 pt-4 sm:grid-cols-5">
          {(
            [
              ['QB', team.dynasty_qb_value, team.dynasty_qb_rank],
              ['RB', team.dynasty_rb_value, team.dynasty_rb_rank],
              ['WR', team.dynasty_wr_value, team.dynasty_wr_rank],
              ['TE', team.dynasty_te_value, team.dynasty_te_rank],
              ['PICK', team.dynasty_pick_value, team.dynasty_pick_rank],
            ] as Array<[string, number, number | null]>
          ).map(([pos, val, rank]) => (
            <div
              key={pos}
              className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-950/70 px-3 py-2 text-xs"
            >
              <PositionBadge position={pos} />
              <div className="text-right font-mono">
                <div className="font-semibold text-white">{formatValue(val)}</div>
                <div className="text-[10px] text-slate-400">#{rank ?? '—'}</div>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Risers & Fallers on this Roster */}
      <div className="grid gap-6 md:grid-cols-2">
        <section className="rounded-2xl border border-slate-800/80 bg-slate-900/60 p-4 shadow-xl">
          <div className="mb-3 flex items-center gap-2 text-sm font-semibold text-emerald-300">
            <Flame className="h-4 w-4" /> Top 30-Day Risers
          </div>
          <div className="space-y-2">
            {risers.map((a) => (
              <div
                key={`${a.player_id}-${a.occurrence}`}
                className="flex items-center justify-between rounded-lg border border-slate-800/60 bg-slate-950/60 px-3 py-2 text-xs"
              >
                <div className="flex items-center gap-2">
                  <PositionBadge position={a.player?.position ?? '—'} />
                  <span className="font-medium text-white">{a.player?.name}</span>
                  <span className="text-slate-500">{a.player?.nfl_team ?? ''}</span>
                </div>
                <div className="flex items-center gap-3 font-mono">
                  <span className="text-slate-400">{formatValue(a.dynasty_value)}</span>
                  <span className="font-semibold text-emerald-400">
                    {formatDelta(a.trend_30_day)}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </section>

        <section className="rounded-2xl border border-slate-800/80 bg-slate-900/60 p-4 shadow-xl">
          <div className="mb-3 flex items-center gap-2 text-sm font-semibold text-rose-300">
            <TrendingDown className="h-4 w-4" /> Biggest 30-Day Fallers
          </div>
          <div className="space-y-2">
            {fallers.map((a) => (
              <div
                key={`${a.player_id}-${a.occurrence}`}
                className="flex items-center justify-between rounded-lg border border-slate-800/60 bg-slate-950/60 px-3 py-2 text-xs"
              >
                <div className="flex items-center gap-2">
                  <PositionBadge position={a.player?.position ?? '—'} />
                  <span className="font-medium text-white">{a.player?.name}</span>
                  <span className="text-slate-500">{a.player?.nfl_team ?? ''}</span>
                </div>
                <div className="flex items-center gap-3 font-mono">
                  <span className="text-slate-400">{formatValue(a.dynasty_value)}</span>
                  <span className="font-semibold text-rose-400">
                    {formatDelta(a.trend_30_day)}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </section>
      </div>

      {/* Full Roster + Top Waivers */}
      <div className="grid gap-6 xl:grid-cols-3">
        <section className="rounded-2xl border border-slate-800/80 bg-slate-900/60 p-5 shadow-xl xl:col-span-2">
          <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h3 className="text-base font-semibold text-white">
                Full Roster ({teamAssets.length} Assets)
              </h3>
              <p className="text-xs text-slate-400">
                Starters ({starters.length}) & Bench / Draft Picks ({benchAndPicks.length})
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <div className="relative">
                <Search className="pointer-events-none absolute top-2 left-2.5 h-3.5 w-3.5 text-slate-500" />
                <input
                  type="text"
                  placeholder="Search player..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  className="w-36 rounded-lg border border-slate-700 bg-slate-950 py-1.5 pr-2.5 pl-8 text-xs text-slate-200 placeholder:text-slate-500 focus:border-sky-500 focus:outline-none"
                />
              </div>
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as AssetSort)}
                className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-slate-200 focus:border-sky-500 focus:outline-none"
              >
                <option value="dynasty_value">Sort: Dynasty</option>
                <option value="redraft_value">Sort: Redraft</option>
                <option value="trend_30_day">Sort: 30D Trend</option>
                <option value="age">Sort: Youngest</option>
              </select>
            </div>
          </div>

          <div className="mb-4 flex flex-wrap gap-1">
            {['ALL', 'QB', 'RB', 'WR', 'TE', 'PICK'].map((pos) => (
              <button
                key={pos}
                type="button"
                onClick={() => setPosFilter(pos)}
                className={`rounded-md px-2.5 py-1 text-xs font-medium transition ${
                  posFilter === pos
                    ? 'bg-sky-500/20 text-sky-300'
                    : 'bg-slate-950 text-slate-400 hover:text-slate-200'
                }`}
              >
                {pos}
              </button>
            ))}
          </div>

          <div className="space-y-4">
            {starters.length > 0 ? (
              <AssetTable label="Projected Starters" assets={starters} />
            ) : null}
            {benchAndPicks.length > 0 ? (
              <AssetTable label="Bench & Draft Picks" assets={benchAndPicks} />
            ) : null}
          </div>
        </section>

        {/* Top Available Waivers */}
        <section className="rounded-2xl border border-slate-800/80 bg-slate-900/60 p-5 shadow-xl">
          <div className="mb-3 flex items-center justify-between">
            <div>
              <h3 className="text-base font-semibold text-white">Top Available Waivers</h3>
              <p className="text-xs text-slate-400">Highest-valued unrostered players</p>
            </div>
          </div>
          <div className="mb-3 flex flex-wrap gap-1">
            {['ALL', 'QB', 'RB', 'WR', 'TE'].map((pos) => (
              <button
                key={pos}
                type="button"
                onClick={() => setWaiverPos(pos)}
                className={`rounded-md px-2 py-1 text-[11px] font-medium transition ${
                  waiverPos === pos
                    ? 'bg-sky-500/20 text-sky-300'
                    : 'bg-slate-950 text-slate-400 hover:text-slate-200'
                }`}
              >
                {pos}
              </button>
            ))}
          </div>
          <div className="space-y-1.5">
            {filteredWaivers.length === 0 ? (
              <p className="py-6 text-center text-xs text-slate-500">
                No waiver wire players for this filter.
              </p>
            ) : (
              filteredWaivers.map((w, idx) => (
                <div
                  key={`${w.playerId ?? w.name}-${idx}`}
                  className="flex items-center justify-between rounded-lg border border-slate-800/60 bg-slate-950/60 px-3 py-2 text-xs"
                >
                  <div className="flex items-center gap-2 overflow-hidden">
                    <PositionBadge position={w.position} />
                    <div className="truncate">
                      <div className="truncate font-medium text-white">{w.name}</div>
                      <div className="text-[10px] text-slate-500">
                        {w.nflTeam ?? 'FA'}
                        {w.age ? ` · ${w.age.toFixed(1)}y` : ''}
                      </div>
                    </div>
                  </div>
                  <div className="shrink-0 text-right font-mono">
                    <div className="font-semibold text-white">{formatValue(w.value)}</div>
                    <div className={`text-[10px] ${deltaColorClass(w.trend30Day)}`}>
                      {formatDelta(w.trend30Day)}
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
        </section>
      </div>
    </div>
  );
}

function StatMini({
  label,
  value,
  sub,
  valueClass = 'text-white',
}: {
  label: string;
  value: string;
  sub: string;
  valueClass?: string;
}) {
  return (
    <div className="rounded-xl border border-slate-800 bg-slate-950/70 px-3 py-2">
      <div className="text-[10px] uppercase tracking-wider text-slate-400">{label}</div>
      <div className={`mt-0.5 font-mono text-base font-bold ${valueClass}`}>{value}</div>
      <div className="text-[10px] text-slate-500">{sub}</div>
    </div>
  );
}

type AssetTableSortKey =
  | 'name'
  | 'age'
  | 'dynasty_value'
  | 'redraft_value'
  | 'trend_30_day'
  | 'position_rank';

function AssetTable({
  label,
  assets,
}: {
  label: string;
  assets: RosterAssetWithPlayer[];
}) {
  const getValue = useCallback(
    (a: RosterAssetWithPlayer, key: AssetTableSortKey) => {
      if (key === 'name') return a.player?.name ?? '';
      if (key === 'age') return a.player?.age ?? null;
      return a[key];
    },
    []
  );

  const { sortedRows, sortKey, sortDir, toggleSort } = useTableSort<
    RosterAssetWithPlayer,
    AssetTableSortKey
  >(assets, 'dynasty_value', 'desc', getValue, ['name', 'age', 'position_rank']);

  return (
    <div>
      <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
        {label}
      </div>
      <div className="overflow-x-auto rounded-xl border border-slate-800/80 bg-slate-950/50">
        <table className="w-full text-left text-xs">
          <thead>
            <tr className="border-b border-slate-800 text-[10px] uppercase text-slate-500">
              <th className="px-3 py-2 font-medium">
                <SortHeader
                  label="Asset"
                  columnKey="name"
                  activeKey={sortKey}
                  direction={sortDir}
                  onSort={toggleSort}
                  align="left"
                />
              </th>
              <th className="px-2 py-2 font-medium">
                <SortHeader
                  label="Age"
                  columnKey="age"
                  activeKey={sortKey}
                  direction={sortDir}
                  onSort={toggleSort}
                />
              </th>
              <th className="px-2 py-2 font-medium">
                <SortHeader
                  label="Dynasty"
                  columnKey="dynasty_value"
                  activeKey={sortKey}
                  direction={sortDir}
                  onSort={toggleSort}
                />
              </th>
              <th className="px-2 py-2 font-medium">
                <SortHeader
                  label="Redraft"
                  columnKey="redraft_value"
                  activeKey={sortKey}
                  direction={sortDir}
                  onSort={toggleSort}
                />
              </th>
              <th className="px-2 py-2 font-medium">
                <SortHeader
                  label="30D"
                  columnKey="trend_30_day"
                  activeKey={sortKey}
                  direction={sortDir}
                  onSort={toggleSort}
                />
              </th>
              <th className="px-3 py-2 font-medium">
                <SortHeader
                  label="Pos Rk"
                  columnKey="position_rank"
                  activeKey={sortKey}
                  direction={sortDir}
                  onSort={toggleSort}
                />
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/50">
            {sortedRows.map((a) => (
              <tr
                key={`${a.player_id}-${a.occurrence}`}
                className="transition hover:bg-slate-800/30"
              >
                <td className="px-3 py-2">
                  <div className="flex items-center gap-2">
                    <PositionBadge position={a.player?.position ?? '—'} />
                    <div>
                      <span className="font-medium text-white">
                        {a.player?.name ?? `#${a.player_id}`}
                      </span>
                      {a.player?.nfl_team ? (
                        <span className="ml-1.5 text-[11px] text-slate-500">
                          {a.player.nfl_team}
                        </span>
                      ) : null}
                    </div>
                  </div>
                </td>
                <td className="px-2 py-2 text-right font-mono text-slate-400">
                  {a.player?.age ? a.player.age.toFixed(1) : '—'}
                </td>
                <td className="px-2 py-2 text-right font-mono font-semibold text-white">
                  {formatValue(a.dynasty_value)}
                </td>
                <td className="px-2 py-2 text-right font-mono text-slate-300">
                  {a.redraft_value > 0 ? formatValue(a.redraft_value) : '—'}
                </td>
                <td
                  className={`px-2 py-2 text-right font-mono ${deltaColorClass(a.trend_30_day)}`}
                >
                  {formatDelta(a.trend_30_day)}
                </td>
                <td className="px-3 py-2 text-right font-mono text-slate-400">
                  {a.position_rank ? `${a.player?.position ?? ''}${a.position_rank}` : '—'}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
