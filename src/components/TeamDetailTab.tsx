'use client';

import { useCallback, useMemo, useState } from 'react';
import { usePersistedState } from '@/lib/usePersistedState';
import { useRouter, useSearchParams } from 'next/navigation';
import { Flame, TrendingDown, Search } from 'lucide-react';
import { PositionBadge } from './PositionBadge';
import { SortHeader, type SortDirection } from './SortableTable';
import { buildOwnerColorMap } from '@/lib/colors';
import { deltaColorClass, formatDecimal, formatDelta, formatValue } from '@/lib/format';
import type { RosterAssetWithPlayer, TeamSnapshot, WaiverPlayer } from '@/lib/types';

interface TeamDetailTabProps {
  initialOwner?: string;
  selectedOwner?: string;
  onSelectOwner?: (owner: string) => void;
  owners?: string[];
  latestTeamSnapshots: TeamSnapshot[];
  latestRosterAssets: RosterAssetWithPlayer[];
  topWaivers: WaiverPlayer[];
  colorMap?: Record<string, string>;
}

type AssetTableSortKey =
  | 'name'
  | 'age'
  | 'dynasty_value'
  | 'redraft_value'
  | 'trend_30_day'
  | 'position_rank';

const DEFAULT_ASC_ASSET_KEYS: ReadonlyArray<AssetTableSortKey> = [
  'name',
  'age',
  'position_rank',
];

function defaultDirForAssetKey(key: AssetTableSortKey): SortDirection {
  return DEFAULT_ASC_ASSET_KEYS.includes(key) ? 'asc' : 'desc';
}

function getAssetSortValue(
  a: RosterAssetWithPlayer,
  key: AssetTableSortKey
): string | number | null | undefined {
  if (key === 'name') return a.player?.name ?? '';
  if (key === 'age') return a.player?.age ?? null;
  return a[key];
}

function sortRosterAssets(
  rows: RosterAssetWithPlayer[],
  sortKey: AssetTableSortKey,
  sortDir: SortDirection
): RosterAssetWithPlayer[] {
  return [...rows].sort((a, b) => {
    const av = getAssetSortValue(a, sortKey);
    const bv = getAssetSortValue(b, sortKey);
    const aNull =
      av === null || av === undefined || (typeof av === 'number' && Number.isNaN(av));
    const bNull =
      bv === null || bv === undefined || (typeof bv === 'number' && Number.isNaN(bv));
    if (aNull && bNull) return 0;
    if (aNull) return 1;
    if (bNull) return -1;
    if (typeof av === 'string' && typeof bv === 'string') {
      const cmp = av.localeCompare(bv, undefined, { sensitivity: 'base' });
      return sortDir === 'asc' ? cmp : -cmp;
    }
    const diff = Number(av) - Number(bv);
    return sortDir === 'asc' ? diff : -diff;
  });
}

export function TeamDetailTab({
  initialOwner,
  selectedOwner: controlledOwner,
  onSelectOwner: onSelectOwnerProp,
  owners,
  latestTeamSnapshots,
  latestRosterAssets,
  topWaivers,
  colorMap: colorMapProp,
}: TeamDetailTabProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const hasExplicitOwnerParam = Boolean(searchParams.get('owner'));
  const [savedOwner, setSavedOwner] = usePersistedState<string>(
    'team:selectedOwner',
    initialOwner ?? latestTeamSnapshots[0]?.owner ?? ''
  );

  const selectedOwner =
    controlledOwner ?? (hasExplicitOwnerParam ? (initialOwner ?? savedOwner) : savedOwner);
  const onSelectOwner = useCallback(
    (owner: string) => {
      if (onSelectOwnerProp) {
        onSelectOwnerProp(owner);
        return;
      }
      setSavedOwner(owner);
      const next = new URLSearchParams(searchParams.toString());
      next.set('owner', owner);
      router.replace(`/team?${next.toString()}`, { scroll: false });
    },
    [onSelectOwnerProp, router, searchParams, setSavedOwner]
  );

  const colorMap = useMemo(
    () =>
      colorMapProp ??
      buildOwnerColorMap(owners ?? latestTeamSnapshots.map((t) => t.owner)),
    [colorMapProp, owners, latestTeamSnapshots]
  );
  const [posFilter, setPosFilter] = usePersistedState<string>('team:posFilter', 'ALL');
  const [waiverPos, setWaiverPos] = usePersistedState<string>('team:waiverPos', 'ALL');
  const [search, setSearch] = useState('');
  const [sortBy, setSortBy] = usePersistedState<AssetTableSortKey>('team:sortBy', 'dynasty_value');
  const [sortDir, setSortDir] = useState<SortDirection>(() => defaultDirForAssetKey('dynasty_value'));
  const [hasCustomDir, setHasCustomDir] = useState(false);

  const effectiveSortDir: SortDirection = hasCustomDir ? sortDir : defaultDirForAssetKey(sortBy);

  const handleSelectSort = useCallback(
    (nextKey: AssetTableSortKey) => {
      setSortBy(nextKey);
      setSortDir(defaultDirForAssetKey(nextKey));
      setHasCustomDir(false);
    },
    [setSortBy]
  );

  const handleToggleSort = useCallback(
    (nextKey: AssetTableSortKey) => {
      if (sortBy === nextKey) {
        setSortDir(effectiveSortDir === 'asc' ? 'desc' : 'asc');
        setHasCustomDir(true);
      } else {
        setSortBy(nextKey);
        setSortDir(defaultDirForAssetKey(nextKey));
        setHasCustomDir(false);
      }
    },
    [sortBy, effectiveSortDir, setSortBy]
  );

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
    const filtered = teamAssets.filter((a) => {
      if (posFilter !== 'ALL' && a.player?.position !== posFilter) return false;
      if (q && !(a.player?.name ?? '').toLowerCase().includes(q)) return false;
      return true;
    });
    return sortRosterAssets(filtered, sortBy, effectiveSortDir);
  }, [teamAssets, posFilter, search, sortBy, effectiveSortDir]);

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
      <div className="rounded-2xl border border-[#dfd2b8] bg-[#fffdf9] p-10 text-center shadow-sm shadow-[#3d2e17]/5 text-sm text-[#645b4e]">
        No roster data available.
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Team Selector Pills */}
      <div className="flex flex-wrap justify-center gap-1.5 sm:justify-start">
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
                    ? 'border-[#9e1f2e] bg-[#9e1f2e] text-[#fffdf9] shadow-xs'
                    : 'border-[#dfd2b8] bg-[#fffdf9] text-[#645b4e] hover:border-[#c8b28a] hover:text-[#2c261f]'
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
      <section className="rounded-2xl border border-[#dfd2b8] bg-[#fffdf9] p-5 shadow-sm shadow-[#3d2e17]/5">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <div className="flex items-center gap-2.5">
              <span
                className="h-3.5 w-3.5 rounded-full"
                style={{ backgroundColor: colorMap[team.owner] }}
              />
              <h2 className="font-serif text-xl font-bold text-[#1c1915]">{team.team_name}</h2>
              <span className="rounded-md border border-[#d7c9ae] bg-[#fffdf9] px-2 py-0.5 font-mono text-xs text-[#3b352c]">
                @{team.owner}
              </span>
            </div>
            <p className="mt-1 text-xs text-[#645b4e]">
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
        <div className="mt-4 grid grid-cols-2 gap-2 border-t border-[#e6dcc8] pt-4 sm:grid-cols-5">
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
              className="flex items-center justify-between rounded-xl border border-[#e6dcc8] bg-[#faf6ee] px-3 py-2 text-xs"
            >
              <PositionBadge position={pos} />
              <div className="text-right font-mono">
                <div className="font-semibold text-[#1c1915]">{formatValue(val)}</div>
                <div className="text-[10px] text-[#645b4e]">#{rank ?? '—'}</div>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Risers & Fallers on this Roster */}
      <div className="grid gap-6 md:grid-cols-2">
        <section className="min-w-0 rounded-2xl border border-[#dfd2b8] bg-[#fffdf9] p-4 shadow-sm shadow-[#3d2e17]/5">
          <div className="mb-3 flex items-center gap-2 text-sm font-semibold text-emerald-700">
            <Flame className="h-4 w-4" /> Top 30-Day Risers
          </div>
          <div className="space-y-2">
            {risers.map((a) => (
              <div
                key={`${a.player_id}-${a.occurrence}`}
                className="flex items-center justify-between rounded-lg border border-[#e6dcc8] bg-[#faf6ee] px-3 py-2 text-xs"
              >
                <div className="flex items-center gap-2">
                  <PositionBadge position={a.player?.position ?? '—'} />
                  <span className="font-medium text-[#1c1915]">{a.player?.name}</span>
                  <span className="text-[#787062]">{a.player?.nfl_team ?? ''}</span>
                </div>
                <div className="flex items-center gap-3 font-mono">
                  <span className="text-[#645b4e]">{formatValue(a.dynasty_value)}</span>
                  <span className="font-semibold text-emerald-700">
                    {formatDelta(a.trend_30_day)}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </section>

        <section className="min-w-0 rounded-2xl border border-[#dfd2b8] bg-[#fffdf9] p-4 shadow-sm shadow-[#3d2e17]/5">
          <div className="mb-3 flex items-center gap-2 text-sm font-semibold text-rose-700">
            <TrendingDown className="h-4 w-4" /> Biggest 30-Day Fallers
          </div>
          <div className="space-y-2">
            {fallers.map((a) => (
              <div
                key={`${a.player_id}-${a.occurrence}`}
                className="flex items-center justify-between rounded-lg border border-[#e6dcc8] bg-[#faf6ee] px-3 py-2 text-xs"
              >
                <div className="flex items-center gap-2">
                  <PositionBadge position={a.player?.position ?? '—'} />
                  <span className="font-medium text-[#1c1915]">{a.player?.name}</span>
                  <span className="text-[#787062]">{a.player?.nfl_team ?? ''}</span>
                </div>
                <div className="flex items-center gap-3 font-mono">
                  <span className="text-[#645b4e]">{formatValue(a.dynasty_value)}</span>
                  <span className="font-semibold text-rose-700">
                    {formatDelta(a.trend_30_day)}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </section>
      </div>

      {/* Full Roster + Top Waivers */}
      <div className="grid items-start gap-6 xl:grid-cols-3">
        <section className="min-w-0 rounded-2xl border border-[#dfd2b8] bg-[#fffdf9] p-3.5 shadow-sm shadow-[#3d2e17]/5 sm:p-5 xl:col-span-2">
          <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h3 className="font-serif text-base font-semibold text-[#1c1915]">
                Full Roster ({teamAssets.length} Assets)
              </h3>
              <p className="text-xs text-[#645b4e]">
                Starters ({starters.length}) & Bench / Draft Picks ({benchAndPicks.length})
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2 text-xs sm:justify-end">
              <div className="relative">
                <Search className="pointer-events-none absolute top-2 left-2.5 h-3.5 w-3.5 text-[#787062]" />
                <input
                  type="text"
                  placeholder="Search player..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  className="w-36 rounded-lg border border-[#d7c9ae] bg-[#fffdf9] py-1.5 pr-2.5 pl-8 text-xs text-[#2c261f] placeholder:text-[#787062] focus:border-[#9e1f2e] focus:outline-none"
                />
              </div>
              <select
                aria-label="Sort full roster"
                value={sortBy}
                onChange={(e) => handleSelectSort(e.target.value as AssetTableSortKey)}
                className="rounded-lg border border-[#d7c9ae] bg-[#fffdf9] px-2.5 py-1.5 text-[#2c261f] focus:border-[#9e1f2e] focus:outline-none"
              >
                <option value="dynasty_value">Sort: Dynasty</option>
                <option value="redraft_value">Sort: Redraft</option>
                <option value="trend_30_day">Sort: 30D Trend</option>
                <option value="age">Sort: Youngest</option>
                <option value="position_rank">Sort: Pos Rank</option>
                <option value="name">Sort: Name (A–Z)</option>
              </select>
            </div>
          </div>

          <div className="mb-4 flex flex-wrap justify-center gap-1 sm:justify-start">
            {['ALL', 'QB', 'RB', 'WR', 'TE', 'PICK'].map((pos) => (
              <button
                key={pos}
                type="button"
                onClick={() => setPosFilter(pos)}
                className={`rounded-md px-2.5 py-1 text-xs font-medium transition ${
                  posFilter === pos
                    ? 'bg-[#9e1f2e] text-[#fffdf9]'
                    : 'bg-[#f4ede0] text-[#645b4e] hover:text-[#1c1915]'
                }`}
              >
                {pos}
              </button>
            ))}
          </div>

          <div className="space-y-4">
            {starters.length > 0 ? (
              <AssetTable
                label="Projected Starters"
                assets={starters}
                sortKey={sortBy}
                sortDir={effectiveSortDir}
                onSort={handleToggleSort}
              />
            ) : null}
            {benchAndPicks.length > 0 ? (
              <AssetTable
                label="Bench & Draft Picks"
                assets={benchAndPicks}
                sortKey={sortBy}
                sortDir={effectiveSortDir}
                onSort={handleToggleSort}
              />
            ) : null}
          </div>
        </section>

        {/* Top Available Waivers */}
        <section className="min-w-0 rounded-2xl border border-[#dfd2b8] bg-[#fffdf9] p-3.5 shadow-sm shadow-[#3d2e17]/5 sm:p-5 xl:sticky xl:top-28">
          <div className="mb-3 flex items-center justify-between">
            <div>
              <h3 className="font-serif text-base font-semibold text-[#1c1915]">Top Available Waivers</h3>
              <p className="text-xs text-[#645b4e]">Highest-valued unrostered players</p>
            </div>
          </div>
          <div className="mb-3 flex flex-wrap justify-center gap-1 sm:justify-start">
            {['ALL', 'QB', 'RB', 'WR', 'TE'].map((pos) => (
              <button
                key={pos}
                type="button"
                onClick={() => setWaiverPos(pos)}
                className={`rounded-md px-2 py-1 text-[11px] font-medium transition ${
                  waiverPos === pos
                    ? 'bg-[#9e1f2e] text-[#fffdf9]'
                    : 'bg-[#f4ede0] text-[#645b4e] hover:text-[#1c1915]'
                }`}
              >
                {pos}
              </button>
            ))}
          </div>
          <div className="space-y-1.5">
            {filteredWaivers.length === 0 ? (
              <p className="py-6 text-center text-xs text-[#787062]">
                No waiver wire players for this filter.
              </p>
            ) : (
              filteredWaivers.map((w, idx) => (
                <div
                  key={`${w.playerId ?? w.name}-${idx}`}
                  className="flex items-center justify-between gap-2 rounded-lg border border-[#e6dcc8] bg-[#faf6ee] px-3 py-2 text-xs"
                >
                  <div className="flex min-w-0 items-center gap-2 overflow-hidden">
                    <PositionBadge position={w.position} />
                    <div className="truncate">
                      <div className="truncate font-medium text-[#1c1915]">{w.name}</div>
                      <div className="text-[10px] text-[#787062]">
                        {w.nflTeam ?? 'FA'}
                        {w.age ? ` · ${w.age.toFixed(1)}y` : ''}
                      </div>
                    </div>
                  </div>
                  <div className="shrink-0 text-right font-mono">
                    <div className="font-semibold text-[#1c1915]">{formatValue(w.value)}</div>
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
  valueClass = 'text-[#1c1915]',
}: {
  label: string;
  value: string;
  sub: string;
  valueClass?: string;
}) {
  return (
    <div className="rounded-xl border border-[#e6dcc8] bg-[#faf6ee] px-3 py-2">
      <div className="text-[10px] uppercase tracking-wider text-[#645b4e]">{label}</div>
      <div className={`mt-0.5 font-mono text-base font-bold ${valueClass}`}>{value}</div>
      <div className="text-[10px] text-[#787062]">{sub}</div>
    </div>
  );
}

function AssetTable({
  label,
  assets,
  sortKey,
  sortDir,
  onSort,
}: {
  label: string;
  assets: RosterAssetWithPlayer[];
  sortKey: AssetTableSortKey;
  sortDir: SortDirection;
  onSort: (key: AssetTableSortKey) => void;
}) {
  return (
    <div>
      <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#645b4e]">
        {label}
      </div>
      <div className="overflow-x-auto rounded-xl border border-[#e6dcc8] bg-[#faf6ee]/70">
        <table className="w-full text-left text-xs">
          <thead>
            <tr className="border-b border-[#e6dcc8] text-[10px] uppercase text-[#787062]">
              <th className="px-3 py-2 font-medium">
                <SortHeader
                  label="Asset"
                  columnKey="name"
                  activeKey={sortKey}
                  direction={sortDir}
                  onSort={onSort}
                  align="left"
                />
              </th>
              <th className="px-2 py-2 font-medium">
                <SortHeader
                  label="Age"
                  columnKey="age"
                  activeKey={sortKey}
                  direction={sortDir}
                  onSort={onSort}
                />
              </th>
              <th className="px-2 py-2 font-medium">
                <SortHeader
                  label="Dynasty"
                  columnKey="dynasty_value"
                  activeKey={sortKey}
                  direction={sortDir}
                  onSort={onSort}
                />
              </th>
              <th className="px-2 py-2 font-medium">
                <SortHeader
                  label="Redraft"
                  columnKey="redraft_value"
                  activeKey={sortKey}
                  direction={sortDir}
                  onSort={onSort}
                />
              </th>
              <th className="px-2 py-2 font-medium">
                <SortHeader
                  label="30D"
                  columnKey="trend_30_day"
                  activeKey={sortKey}
                  direction={sortDir}
                  onSort={onSort}
                />
              </th>
              <th className="px-3 py-2 font-medium">
                <SortHeader
                  label="Pos Rk"
                  columnKey="position_rank"
                  activeKey={sortKey}
                  direction={sortDir}
                  onSort={onSort}
                />
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#ece3d1]">
            {assets.map((a) => (
              <tr
                key={`${a.player_id}-${a.occurrence}`}
                className="transition hover:bg-[#f5efe2]"
              >
                <td className="px-3 py-2">
                  <div className="flex items-center gap-2">
                    <PositionBadge position={a.player?.position ?? '—'} />
                    <div>
                      <span className="font-medium text-[#1c1915]">
                        {a.player?.name ?? `#${a.player_id}`}
                      </span>
                      {a.player?.nfl_team ? (
                        <span className="ml-1.5 text-[11px] text-[#787062]">
                          {a.player.nfl_team}
                        </span>
                      ) : null}
                    </div>
                  </div>
                </td>
                <td className="px-2 py-2 text-right font-mono text-[#645b4e]">
                  {a.player?.age ? a.player.age.toFixed(1) : '—'}
                </td>
                <td className="px-2 py-2 text-right font-mono font-semibold text-[#1c1915]">
                  {formatValue(a.dynasty_value)}
                </td>
                <td className="px-2 py-2 text-right font-mono text-[#3b352c]">
                  {a.redraft_value > 0 ? formatValue(a.redraft_value) : '—'}
                </td>
                <td
                  className={`px-2 py-2 text-right font-mono ${deltaColorClass(a.trend_30_day)}`}
                >
                  {formatDelta(a.trend_30_day)}
                </td>
                <td className="px-3 py-2 text-right font-mono text-[#645b4e]">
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
