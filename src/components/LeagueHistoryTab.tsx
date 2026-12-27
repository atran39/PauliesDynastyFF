'use client';

import { useCallback, useMemo, useState } from 'react';
import {
  Award,
  Crown,
  Flame,
  Medal,
  Search,
  ShieldAlert,
  Sparkles,
  Swords,
  TrendingDown,
  Trophy,
  Zap,
} from 'lucide-react';
import { PositionBadge } from './PositionBadge';
import { SortHeader, useTableSort } from './SortableTable';
import { buildOwnerColorMap } from '@/lib/colors';
import { usePersistedState } from '@/lib/usePersistedState';
import { useNavigateToTeam } from '@/lib/useTeamNavigation';
import type {
  BracketMatchupCard,
  FranchiseAllTimeRow,
  LeagueHistoryPayload,
  LeagueRecordEntry,
  SeasonHistorySummary,
} from '@/lib/types';

interface LeagueHistoryTabProps {
  leagueHistory: LeagueHistoryPayload;
  owners: string[];
  colorMap?: Record<string, string>;
  selectedSeason?: number | 'all';
  onSelectTeam?: (owner: string) => void;
}

type AllTimeSortKey =
  | 'owner'
  | 'championships'
  | 'podiums'
  | 'playoffAppearances'
  | 'wins'
  | 'winPct'
  | 'playoffWins'
  | 'totalPointsFor'
  | 'avgPpg'
  | 'avgFinish'
  | 'highestWeek';

type RecordBasis = 'overall' | 'h2h';
type BracketTab = 'winners' | 'losers';
type H2HScope = 'all' | 'regular';

function formatRankBadge(rank: number | null, totalTeams: number): {
  label: string;
  className: string;
} {
  if (rank === null) {
    return {
      label: '—',
      className: 'border-[#e6dcc8] bg-[#f8f3e9] text-[#787062]',
    };
  }
  if (rank === 1) {
    return {
      label: '🏆 1st',
      className: 'border-amber-300 bg-amber-100/90 text-amber-900 font-bold',
    };
  }
  if (rank === 2) {
    return {
      label: '🥈 2nd',
      className: 'border-stone-300 bg-stone-100 text-stone-800 font-semibold',
    };
  }
  if (rank === 3) {
    return {
      label: '🥉 3rd',
      className: 'border-orange-300 bg-orange-50 text-orange-900 font-semibold',
    };
  }
  if (rank === totalTeams) {
    return {
      label: `🚽 ${rank}th`,
      className: 'border-rose-300 bg-rose-50 text-[#a61c2b] font-semibold',
    };
  }
  const suffix = rank === 11 || rank === 12 || rank === 13 ? 'th' : rank % 10 === 1 ? 'st' : rank % 10 === 2 ? 'nd' : rank % 10 === 3 ? 'rd' : 'th';
  return {
    label: `${rank}${suffix}`,
    className:
      rank <= 6
        ? 'border-emerald-200 bg-emerald-50/70 text-[#146c43]'
        : 'border-[#e6dcc8] bg-[#faf6ee] text-[#645b4e]',
  };
}

function getPlacementLabel(bracketType: 'winners' | 'losers', placement: number | null, round: number): string {
  if (bracketType === 'winners') {
    if (placement === 1) return 'Championship';
    if (placement === 3) return '3rd Place Game';
    if (placement === 5) return '5th Place Game';
    if (round === 1) return 'Quarterfinal';
    if (round === 2) return 'Semifinal';
    return `Round ${round}`;
  }
  if (placement === 1) return 'Toilet Bowl Final (7th/8th)';
  if (placement === 3) return '9th / 10th Place';
  if (placement === 5) return '11th / 12th Place';
  if (round === 1) return 'Consolation Rd 1';
  if (round === 2) return 'Consolation Semi';
  return `Round ${round}`;
}

export function LeagueHistoryTab({
  leagueHistory,
  owners,
  colorMap: colorMapProp,
  selectedSeason,
  onSelectTeam: onSelectTeamProp,
}: LeagueHistoryTabProps) {
  const navigateToTeam = useNavigateToTeam(selectedSeason);
  const onSelectTeam = onSelectTeamProp ?? navigateToTeam;
  const colorMap = useMemo(
    () => colorMapProp ?? buildOwnerColorMap(owners.length > 0 ? owners : leagueHistory.h2hOwners),
    [colorMapProp, owners, leagueHistory.h2hOwners]
  );

  const [recordBasis, setRecordBasis] = usePersistedState<RecordBasis>(
    'history:recordBasis',
    'overall'
  );
  const [bracketTab, setBracketTab] = usePersistedState<BracketTab>(
    'history:bracketTab',
    'winners'
  );
  const [h2hScope, setH2HScope] = usePersistedState<H2HScope>('history:h2hScope', 'all');
  const [rivalryOwner, setRivalryOwner] = usePersistedState<string>(
    'history:rivalryOwner',
    leagueHistory.h2hOwners[0] ?? ''
  );

  // Yearbook season: follow top-bar ?season= when a single season is picked, else allow switching
  const [pickedYearbookSeason, setPickedYearbookSeason] = useState<number>(
    leagueHistory.seasons[0]?.season ?? 2026
  );
  const activeYearbookSeason = useMemo(() => {
    if (
      typeof selectedSeason === 'number' &&
      leagueHistory.seasons.some((s) => s.season === selectedSeason)
    ) {
      return selectedSeason;
    }
    if (leagueHistory.seasons.some((s) => s.season === pickedYearbookSeason)) {
      return pickedYearbookSeason;
    }
    return leagueHistory.seasons[0]?.season ?? 0;
  }, [selectedSeason, pickedYearbookSeason, leagueHistory.seasons]);

  const activeSeasonSummary: SeasonHistorySummary | null = useMemo(
    () => leagueHistory.seasons.find((s) => s.season === activeYearbookSeason) ?? null,
    [leagueHistory.seasons, activeYearbookSeason]
  );

  // Draft board filters
  const [selectedDraftId, setSelectedDraftId] = useState<string>(
    leagueHistory.drafts[0]?.draftId ?? ''
  );
  const [draftRoundFilter, setDraftRoundFilter] = useState<string>('ALL');
  const [draftOwnerFilter, setDraftOwnerFilter] = useState<string>('ALL');
  const [draftSearch, setDraftSearch] = useState<string>('');

  const activeDraft = useMemo(() => {
    if (typeof selectedSeason === 'number') {
      const matchingSeason = leagueHistory.drafts.find((d) => d.season === selectedSeason);
      if (matchingSeason && !leagueHistory.drafts.some((d) => d.draftId === selectedDraftId)) {
        return matchingSeason;
      }
    }
    return (
      leagueHistory.drafts.find((d) => d.draftId === selectedDraftId) ??
      leagueHistory.drafts[0] ??
      null
    );
  }, [leagueHistory.drafts, selectedDraftId, selectedSeason]);

  const filteredDraftPicks = useMemo(() => {
    if (!activeDraft) return [];
    const q = draftSearch.trim().toLowerCase();
    return activeDraft.picks.filter((p) => {
      if (draftRoundFilter !== 'ALL' && String(p.round) !== draftRoundFilter) return false;
      if (draftOwnerFilter !== 'ALL' && p.owner !== draftOwnerFilter) return false;
      if (q && !p.playerName.toLowerCase().includes(q) && !p.owner.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [activeDraft, draftRoundFilter, draftOwnerFilter, draftSearch]);

  // All-time standings sort
  const getAllTimeSortVal = useCallback(
    (r: FranchiseAllTimeRow, key: AllTimeSortKey) => {
      if (key === 'wins') return recordBasis === 'overall' ? r.wins : r.h2hWins;
      if (key === 'winPct') return recordBasis === 'overall' ? r.winPct : r.h2hWinPct;
      return r[key];
    },
    [recordBasis]
  );

  const allTimeSort = useTableSort<FranchiseAllTimeRow, AllTimeSortKey>(
    leagueHistory.allTimeStandings,
    'championships',
    'desc',
    getAllTimeSortVal,
    ['owner', 'avgFinish']
  );

  // Rivalry spotlight (favorite target + nemesis) for selected owner
  const activeRivalryOwner = useMemo(() => {
    if (leagueHistory.h2hOwners.includes(rivalryOwner)) return rivalryOwner;
    return leagueHistory.h2hOwners[0] ?? '';
  }, [leagueHistory.h2hOwners, rivalryOwner]);

  const rivalryHighlights = useMemo(() => {
    if (!activeRivalryOwner) return null;
    const row = leagueHistory.h2hMatrix[activeRivalryOwner];
    if (!row) return null;

    const opponents = Object.values(row)
      .filter((c) => c.opponent !== activeRivalryOwner)
      .map((c) => {
        const w = h2hScope === 'all' ? c.wins : c.wins - c.playoffWins;
        const l = h2hScope === 'all' ? c.losses : c.losses - c.playoffLosses;
        const games = w + l + c.ties;
        const pct = games > 0 ? (w + c.ties * 0.5) / games : 0.5;
        return { ...c, w, l, games, pct, netWins: w - l };
      })
      .filter((c) => c.games > 0);

    if (opponents.length === 0) return null;

    const best = [...opponents].sort(
      (a, b) => b.netWins - a.netWins || b.pct - a.pct || b.pointsFor - a.pointsFor
    )[0];
    const worst = [...opponents].sort(
      (a, b) => a.netWins - b.netWins || a.pct - b.pct || a.pointsFor - b.pointsFor
    )[0];

    return { best, worst };
  }, [activeRivalryOwner, leagueHistory.h2hMatrix, h2hScope]);

  if (leagueHistory.seasons.length === 0) {
    return (
      <div className="rounded-2xl border border-[#dfd2b8] bg-[#fffdf9] p-10 text-center shadow-sm">
        <Trophy className="mx-auto h-8 w-8 text-[#9e1f2e]" />
        <h2 className="mt-3 font-serif text-lg font-bold text-[#1c1915]">
          League History Unavailable
        </h2>
        <p className="mt-1 text-xs text-[#645b4e]">
          Historical Sleeper seasons and brackets have not been synced yet.
        </p>
      </div>
    );
  }

  const activeBrackets =
    activeSeasonSummary
      ? bracketTab === 'winners'
        ? activeSeasonSummary.winnersBracket
        : activeSeasonSummary.losersBracket
      : [];

  const bracketRounds = [1, 2, 3].map((round) => ({
    round,
    week: (activeSeasonSummary?.playoffWeekStart ?? 15) + round - 1,
    matches: activeBrackets.filter((m) => m.round === round),
  })).filter((r) => r.matches.length > 0);

  return (
    <div className="space-y-6">
      {/* SECTION 1: Trophy Room — Past Champions & Season Cards */}
      <section className="min-w-0 rounded-2xl border border-[#d6be88] bg-gradient-to-br from-[#fffdf9] via-[#faf4e8] to-[#f8eaec] p-3.5 shadow-sm shadow-[#3d2e17]/5 sm:p-5">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="flex items-center gap-2">
              <Trophy className="h-5 w-5 text-[#a6761b]" />
              <h2 className="font-serif text-xl font-bold text-[#1c1915]">
                League History &amp; Trophy Room
              </h2>
            </div>
            <p className="mt-0.5 text-xs text-[#645b4e]">
              Champions, playoff brackets, all-time franchise records, head-to-head rivalries,
              record book, and draft boards across {leagueHistory.seasons.length} season
              {leagueHistory.seasons.length === 1 ? '' : 's'}.
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2 text-xs sm:justify-end">
            <span className="rounded-full border border-[#d6be88] bg-[#fffdf9] px-3 py-1 font-mono font-semibold text-[#645b4e]">
              {leagueHistory.seasons[leagueHistory.seasons.length - 1]?.season}–
              {leagueHistory.seasons[0]?.season} Archive
            </span>
          </div>
        </div>

        <div className="mt-4 grid gap-4 md:grid-cols-2">
          {leagueHistory.seasons.map((s) => {
            const isSelected = s.season === activeYearbookSeason;
            return (
              <div
                key={s.season}
                onClick={() => setPickedYearbookSeason(s.season)}
                className={`min-w-0 cursor-pointer rounded-2xl border p-4 transition ${
                  isSelected
                    ? 'border-[#9e1f2e]/60 bg-[#fffdf9] shadow-md shadow-[#3d2e17]/10 ring-1 ring-[#9e1f2e]/15'
                    : 'border-[#dfd2b8] bg-[#fffdf9]/90 hover:border-[#c8b288]'
                }`}
              >
                <div className="flex items-center justify-between gap-2 border-b border-[#ece3d1] pb-2.5">
                  <div className="flex items-center gap-2">
                    <span className="font-serif text-lg font-bold text-[#1c1915]">
                      {s.season} Season
                    </span>
                    <span
                      className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${
                        s.isComplete
                          ? 'border-emerald-200 bg-emerald-50 text-[#146c43]'
                          : 'border-amber-300 bg-amber-50 text-[#855a10]'
                      }`}
                    >
                      {s.isComplete
                        ? 'Final'
                        : s.status === 'post_season'
                          ? 'Playoffs Live'
                          : 'In Season'}
                    </span>
                  </div>
                  {s.pointsLeader ? (
                    <span className="text-[11px] text-[#645b4e]">
                      PF Leader:{' '}
                      <strong className="text-[#1c1915]">@{s.pointsLeader.owner}</strong>{' '}
                      <span className="font-mono">({s.pointsLeader.fpts.toFixed(1)})</span>
                    </span>
                  ) : null}
                </div>

                {s.champion ? (
                  <div className="mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                    <PodiumTile
                      badge="🏆 Champion"
                      tone="border-amber-300 bg-amber-50/80"
                      owner={s.champion.owner}
                      teamName={s.champion.teamName}
                      meta={`${s.champion.wins}-${s.champion.losses} · ${s.champion.fpts.toFixed(0)} PF`}
                    />
                    {s.runnerUp ? (
                      <PodiumTile
                        badge="🥈 Runner-Up"
                        tone="border-stone-300 bg-stone-50"
                        owner={s.runnerUp.owner}
                        teamName={s.runnerUp.teamName}
                        meta={`${s.runnerUp.wins}-${s.runnerUp.losses} · ${s.runnerUp.fpts.toFixed(0)} PF`}
                      />
                    ) : null}
                    {s.thirdPlace ? (
                      <PodiumTile
                        badge="🥉 3rd Place"
                        tone="border-orange-200 bg-orange-50/70"
                        owner={s.thirdPlace.owner}
                        teamName={s.thirdPlace.teamName}
                        meta={`${s.thirdPlace.wins}-${s.thirdPlace.losses} · ${s.thirdPlace.fpts.toFixed(0)} PF`}
                      />
                    ) : null}
                    {s.toiletBowl ? (
                      <PodiumTile
                        badge="🚽 Last Place"
                        tone="border-rose-200 bg-rose-50/70"
                        owner={s.toiletBowl.owner}
                        teamName={s.toiletBowl.teamName}
                        meta={`${s.toiletBowl.wins}-${s.toiletBowl.losses} · ${s.toiletBowl.fpts.toFixed(0)} PF`}
                      />
                    ) : null}
                  </div>
                ) : (
                  <div className="mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                    {s.standings.slice(0, 3).map((r, idx) => (
                      <PodiumTile
                        key={r.owner}
                        badge={`#${idx + 1} Seed`}
                        tone={
                          idx === 0
                            ? 'border-amber-300 bg-amber-50/70'
                            : 'border-[#e6dcc8] bg-[#faf6ee]'
                        }
                        owner={r.owner}
                        teamName={r.teamName}
                        meta={`${r.wins}-${r.losses} · ${r.fpts.toFixed(1)} PF`}
                      />
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* SECTION 2: All-Time Franchise Leaderboard */}
      <section className="min-w-0 rounded-2xl border border-[#dfd2b8] bg-[#fffdf9] p-3.5 shadow-sm shadow-[#3d2e17]/5 sm:p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="font-serif text-lg font-bold text-[#1c1915]">
              All-Time Franchise Standings
            </h2>
            <p className="text-xs text-[#645b4e]">
              Combined career totals across all archived seasons · Click any column to sort or any
              manager to open their roster
            </p>
          </div>
          <div className="inline-flex shrink-0 self-center rounded-xl border border-[#dfd2b8] bg-[#f8f3e8] p-0.5 text-xs sm:self-auto">
            <button
              type="button"
              onClick={() => setRecordBasis('overall')}
              className={`rounded-lg px-2.5 py-1 font-semibold transition ${
                recordBasis === 'overall'
                  ? 'bg-[#9e1f2e] text-white'
                  : 'text-[#645b4e] hover:text-[#1c1915]'
              }`}
            >
              Overall (w/ Median)
            </button>
            <button
              type="button"
              onClick={() => setRecordBasis('h2h')}
              className={`rounded-lg px-2.5 py-1 font-semibold transition ${
                recordBasis === 'h2h'
                  ? 'bg-[#9e1f2e] text-white'
                  : 'text-[#645b4e] hover:text-[#1c1915]'
              }`}
            >
              H2H Only
            </button>
          </div>
        </div>

        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[820px] text-left text-xs">
            <thead>
              <tr className="border-b border-[#e6dcc8] text-[11px] uppercase text-[#645b4e]">
                <th className="py-2 pr-2 font-medium">
                  <SortHeader
                    label="Manager"
                    columnKey="owner"
                    activeKey={allTimeSort.sortKey}
                    direction={allTimeSort.sortDir}
                    onSort={allTimeSort.toggleSort}
                    align="left"
                  />
                </th>
                <th className="px-2 py-2 font-medium">
                  <SortHeader
                    label="Titles"
                    columnKey="championships"
                    activeKey={allTimeSort.sortKey}
                    direction={allTimeSort.sortDir}
                    onSort={allTimeSort.toggleSort}
                    align="center"
                  />
                </th>
                <th className="px-2 py-2 font-medium">
                  <SortHeader
                    label="Podiums"
                    title="Top-3 finishes (1st, 2nd, or 3rd)"
                    columnKey="podiums"
                    activeKey={allTimeSort.sortKey}
                    direction={allTimeSort.sortDir}
                    onSort={allTimeSort.toggleSort}
                    align="center"
                  />
                </th>
                <th className="px-2 py-2 font-medium">
                  <SortHeader
                    label="Playoffs"
                    columnKey="playoffAppearances"
                    activeKey={allTimeSort.sortKey}
                    direction={allTimeSort.sortDir}
                    onSort={allTimeSort.toggleSort}
                    align="center"
                  />
                </th>
                <th className="px-2 py-2 font-medium">
                  <SortHeader
                    label={recordBasis === 'overall' ? 'Record' : 'H2H Rec'}
                    columnKey="wins"
                    activeKey={allTimeSort.sortKey}
                    direction={allTimeSort.sortDir}
                    onSort={allTimeSort.toggleSort}
                  />
                </th>
                <th className="px-2 py-2 font-medium">
                  <SortHeader
                    label="Win %"
                    columnKey="winPct"
                    activeKey={allTimeSort.sortKey}
                    direction={allTimeSort.sortDir}
                    onSort={allTimeSort.toggleSort}
                  />
                </th>
                <th className="px-2 py-2 font-medium">
                  <SortHeader
                    label="PO Rec"
                    columnKey="playoffWins"
                    activeKey={allTimeSort.sortKey}
                    direction={allTimeSort.sortDir}
                    onSort={allTimeSort.toggleSort}
                  />
                </th>
                <th className="px-2 py-2 font-medium">
                  <SortHeader
                    label="Total PF"
                    columnKey="totalPointsFor"
                    activeKey={allTimeSort.sortKey}
                    direction={allTimeSort.sortDir}
                    onSort={allTimeSort.toggleSort}
                  />
                </th>
                <th className="px-2 py-2 font-medium">
                  <SortHeader
                    label="PPG"
                    columnKey="avgPpg"
                    activeKey={allTimeSort.sortKey}
                    direction={allTimeSort.sortDir}
                    onSort={allTimeSort.toggleSort}
                  />
                </th>
                <th className="px-2 py-2 font-medium">
                  <SortHeader
                    label="Avg Fin"
                    columnKey="avgFinish"
                    activeKey={allTimeSort.sortKey}
                    direction={allTimeSort.sortDir}
                    onSort={allTimeSort.toggleSort}
                  />
                </th>
                <th className="pl-2 py-2 font-medium">
                  <SortHeader
                    label="Best Wk"
                    columnKey="highestWeek"
                    activeKey={allTimeSort.sortKey}
                    direction={allTimeSort.sortDir}
                    onSort={allTimeSort.toggleSort}
                  />
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#efe6d2]">
              {allTimeSort.sortedRows.map((row) => {
                const w = recordBasis === 'overall' ? row.wins : row.h2hWins;
                const l = recordBasis === 'overall' ? row.losses : row.h2hLosses;
                const t = recordBasis === 'overall' ? row.ties : row.h2hTies;
                const pct = recordBasis === 'overall' ? row.winPct : row.h2hWinPct;
                return (
                  <tr
                    key={row.owner}
                    onClick={() => onSelectTeam(row.owner)}
                    className="cursor-pointer transition hover:bg-[#faf5ea]"
                  >
                    <td className="py-2.5 pr-2">
                      <div className="flex items-center gap-2">
                        <span
                          className="h-2.5 w-2.5 shrink-0 rounded-full"
                          style={{ backgroundColor: colorMap[row.owner] ?? '#9e1f2e' }}
                        />
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 font-semibold text-[#1c1915]">
                            <span className="truncate">{row.owner}</span>
                            {row.championships > 0 ? (
                              <span title={`${row.championships}× Champion`} className="text-[11px]">
                                {'🏆'.repeat(row.championships)}
                              </span>
                            ) : null}
                            {row.toiletBowls > 0 ? (
                              <span title={`${row.toiletBowls}× Last Place`} className="text-[11px]">
                                {'🚽'.repeat(row.toiletBowls)}
                              </span>
                            ) : null}
                          </div>
                          <div className="truncate text-[10px] text-[#787062]">
                            {row.currentTeamName}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="px-2 py-2.5 text-center font-mono font-bold text-[#a6761b]">
                      {row.championships > 0 ? row.championships : <span className="text-[#b5aa98]">0</span>}
                    </td>
                    <td className="px-2 py-2.5 text-center font-mono text-[#3b352c]">
                      {row.podiums}
                    </td>
                    <td className="px-2 py-2.5 text-center font-mono text-[#3b352c]">
                      {row.playoffAppearances}/{row.seasonsPlayed}
                    </td>
                    <td className="px-2 py-2.5 text-right font-mono font-semibold text-[#1c1915]">
                      {w}-{l}
                      {t > 0 ? `-${t}` : ''}
                    </td>
                    <td
                      className={`px-2 py-2.5 text-right font-mono font-semibold ${
                        pct >= 55
                          ? 'text-[#146c43]'
                          : pct < 45
                            ? 'text-[#a61c2b]'
                            : 'text-[#3b352c]'
                      }`}
                    >
                      {pct.toFixed(1)}%
                    </td>
                    <td className="px-2 py-2.5 text-right font-mono text-[#3b352c]">
                      {row.playoffWins + row.playoffLosses > 0
                        ? `${row.playoffWins}-${row.playoffLosses}`
                        : '—'}
                    </td>
                    <td className="px-2 py-2.5 text-right font-mono font-semibold text-[#1c1915]">
                      {row.totalPointsFor.toFixed(1)}
                    </td>
                    <td className="px-2 py-2.5 text-right font-mono text-[#3b352c]">
                      {row.avgPpg.toFixed(1)}
                    </td>
                    <td className="px-2 py-2.5 text-right font-mono text-[#645b4e]">
                      {row.avgFinish !== null ? `#${row.avgFinish.toFixed(1)}` : '—'}
                    </td>
                    <td className="pl-2 py-2.5 text-right font-mono text-[#146c43]">
                      {row.highestWeek.toFixed(2)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* SECTION 3: Season Yearbook (Final Standings + Visual Playoff & Toilet Bowl Brackets) */}
      {activeSeasonSummary ? (
        <section className="min-w-0 rounded-2xl border border-[#dfd2b8] bg-[#fffdf9] p-3.5 shadow-sm shadow-[#3d2e17]/5 sm:p-5">
          <div className="flex flex-col gap-3 border-b border-[#ece3d1] pb-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="font-serif text-lg font-bold text-[#1c1915]">
                {activeSeasonSummary.season} Season Yearbook &amp; Playoff Bracket
              </h2>
              <p className="text-xs text-[#645b4e]">
                Final standings, team names from that season, lineup efficiency, and postseason
                brackets
              </p>
            </div>

            <div className="flex flex-wrap items-center justify-center gap-2 sm:justify-end">
              {selectedSeason === 'all' && leagueHistory.seasons.length > 1 ? (
                <div className="inline-flex rounded-xl border border-[#dfd2b8] bg-[#f8f3e8] p-0.5 text-xs">
                  {leagueHistory.seasons.map((s) => (
                    <button
                      key={s.season}
                      type="button"
                      onClick={() => setPickedYearbookSeason(s.season)}
                      className={`rounded-lg px-2.5 py-1 font-semibold transition ${
                        activeSeasonSummary.season === s.season
                          ? 'bg-[#1c1915] text-white'
                          : 'text-[#645b4e] hover:text-[#1c1915]'
                      }`}
                    >
                      {s.season}
                    </button>
                  ))}
                </div>
              ) : null}

              <div className="inline-flex rounded-xl border border-[#dfd2b8] bg-[#f8f3e8] p-0.5 text-xs">
                <button
                  type="button"
                  onClick={() => setBracketTab('winners')}
                  className={`rounded-lg px-2.5 py-1 font-semibold transition ${
                    bracketTab === 'winners'
                      ? 'bg-[#9e1f2e] text-white'
                      : 'text-[#645b4e] hover:text-[#1c1915]'
                  }`}
                >
                  Playoffs
                </button>
                <button
                  type="button"
                  onClick={() => setBracketTab('losers')}
                  className={`rounded-lg px-2.5 py-1 font-semibold transition ${
                    bracketTab === 'losers'
                      ? 'bg-[#9e1f2e] text-white'
                      : 'text-[#645b4e] hover:text-[#1c1915]'
                  }`}
                >
                  Toilet Bowl
                </button>
              </div>
            </div>
          </div>

          <div className="mt-4 grid gap-6 xl:grid-cols-12">
            {/* Season Final Standings Table */}
            <div className="min-w-0 xl:col-span-5">
              <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-[#645b4e]">
                {activeSeasonSummary.isComplete ? 'Final Standings' : 'Current Standings'}
              </h3>
              <div className="overflow-x-auto rounded-xl border border-[#e6dcc8] bg-[#faf6ee]/60">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-[#e6dcc8] text-[10px] uppercase text-[#645b4e]">
                      <th className="px-2.5 py-2 font-medium">Finish</th>
                      <th className="px-2 py-2 font-medium">Team</th>
                      <th className="px-2 py-2 text-right font-medium">Rec</th>
                      <th className="px-2 py-2 text-right font-medium">PF</th>
                      <th className="px-2.5 py-2 text-right font-medium" title="Actual PF / Max PF">
                        Eff %
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#ece3d1]">
                    {activeSeasonSummary.standings.map((r) => {
                      const badge = formatRankBadge(
                        r.finalRank ?? r.seed,
                        activeSeasonSummary.standings.length
                      );
                      return (
                        <tr
                          key={r.rosterId}
                          onClick={() => onSelectTeam(r.owner)}
                          className="cursor-pointer transition hover:bg-[#f5efe2]"
                        >
                          <td className="px-2.5 py-2 whitespace-nowrap">
                            <span
                              className={`inline-block rounded-md border px-1.5 py-0.5 font-mono text-[10px] ${badge.className}`}
                            >
                              {r.finalRank ? badge.label : `#${r.seed}`}
                            </span>
                          </td>
                          <td className="px-2 py-2">
                            <div className="font-semibold text-[#1c1915]">{r.teamName}</div>
                            <div className="text-[10px] text-[#787062]">
                              @{r.owner}
                              {r.h2hWins + r.h2hLosses > 0
                                ? ` · H2H ${r.h2hWins}-${r.h2hLosses}`
                                : ''}
                            </div>
                          </td>
                          <td className="px-2 py-2 text-right font-mono font-semibold whitespace-nowrap text-[#1c1915]">
                            {r.wins}-{r.losses}
                          </td>
                          <td className="px-2 py-2 text-right font-mono text-[#3b352c]">
                            {r.fpts.toFixed(1)}
                          </td>
                          <td className="px-2.5 py-2 text-right font-mono text-[#645b4e]">
                            {r.efficiencyPct !== null ? `${r.efficiencyPct.toFixed(1)}%` : '—'}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Visual 3-Round Playoff / Toilet Bowl Bracket */}
            <div className="min-w-0 xl:col-span-7">
              <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-[#645b4e]">
                {bracketTab === 'winners'
                  ? `${activeSeasonSummary.season} Championship Bracket`
                  : `${activeSeasonSummary.season} Consolation / Toilet Bowl Bracket`}
              </h3>
              {bracketRounds.length === 0 ? (
                <div className="rounded-xl border border-dashed border-[#dfd2b8] bg-[#faf6ee]/60 p-8 text-center text-xs text-[#787062]">
                  No bracket matchups recorded for this season yet.
                </div>
              ) : (
                <div className="grid gap-3 md:grid-cols-3">
                  {bracketRounds.map((rd) => (
                    <div key={rd.round} className="min-w-0 space-y-2.5">
                      <div className="rounded-lg border border-[#e6dcc8] bg-[#f4ede0] px-2.5 py-1.5 text-center text-[11px] font-semibold text-[#3b352c]">
                        Round {rd.round} · Week {rd.week}
                      </div>
                      {rd.matches.map((m) => (
                        <BracketCard key={`${m.bracketType}-${m.matchId}`} match={m} />
                      ))}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </section>
      ) : null}

      {/* SECTION 4: Head-to-Head Rivalry Matrix (12x12) */}
      <section className="min-w-0 rounded-2xl border border-[#dfd2b8] bg-[#fffdf9] p-3.5 shadow-sm shadow-[#3d2e17]/5 sm:p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="flex items-center gap-2">
              <Swords className="h-4 w-4 text-[#9e1f2e]" />
              <h2 className="font-serif text-lg font-bold text-[#1c1915]">
                Head-to-Head Rivalry Matrix
              </h2>
            </div>
            <p className="text-xs text-[#645b4e]">
              Row manager&apos;s all-time W–L record vs. each column opponent · Hover any cell for
              points for/against
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2 sm:justify-end">
            <select
              aria-label="Spotlight rivalries for manager"
              value={activeRivalryOwner}
              onChange={(e) => setRivalryOwner(e.target.value)}
              className="max-w-full rounded-xl border border-[#d7c9ae] bg-[#fffdf9] px-2.5 py-1.5 text-xs font-semibold text-[#1c1915] focus:border-[#9e1f2e] focus:outline-none"
            >
              {leagueHistory.h2hOwners.map((o) => (
                <option key={o} value={o}>
                  Rivalries: @{o}
                </option>
              ))}
            </select>
            <div className="inline-flex rounded-xl border border-[#dfd2b8] bg-[#f8f3e8] p-0.5 text-xs">
              <button
                type="button"
                onClick={() => setH2HScope('all')}
                className={`rounded-lg px-2.5 py-1 font-semibold transition ${
                  h2hScope === 'all'
                    ? 'bg-[#1c1915] text-white'
                    : 'text-[#645b4e] hover:text-[#1c1915]'
                }`}
              >
                Incl. Playoffs
              </button>
              <button
                type="button"
                onClick={() => setH2HScope('regular')}
                className={`rounded-lg px-2.5 py-1 font-semibold transition ${
                  h2hScope === 'regular'
                    ? 'bg-[#1c1915] text-white'
                    : 'text-[#645b4e] hover:text-[#1c1915]'
                }`}
              >
                Regular Only
              </button>
            </div>
          </div>
        </div>

        {/* Selected Manager Rivalry Spotlight */}
        {rivalryHighlights ? (
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <div className="flex items-center justify-between gap-2 rounded-xl border border-emerald-200/80 bg-emerald-50/40 px-3.5 py-2.5 text-xs">
              <div>
                <div className="text-[10px] font-semibold uppercase tracking-wider text-[#146c43]">
                  Favorite Matchup for @{activeRivalryOwner}
                </div>
                <div className="mt-0.5 font-semibold text-[#1c1915]">
                  vs. @{rivalryHighlights.best.opponent}
                </div>
              </div>
              <div className="text-right font-mono">
                <div className="text-sm font-bold text-[#146c43]">
                  {rivalryHighlights.best.w}-{rivalryHighlights.best.l}
                </div>
                <div className="text-[10px] text-[#645b4e]">
                  {rivalryHighlights.best.pointsFor.toFixed(0)}–
                  {rivalryHighlights.best.pointsAgainst.toFixed(0)} pts
                </div>
              </div>
            </div>

            <div className="flex items-center justify-between gap-2 rounded-xl border border-rose-200/80 bg-rose-50/40 px-3.5 py-2.5 text-xs">
              <div>
                <div className="text-[10px] font-semibold uppercase tracking-wider text-[#a61c2b]">
                  Toughest Nemesis for @{activeRivalryOwner}
                </div>
                <div className="mt-0.5 font-semibold text-[#1c1915]">
                  vs. @{rivalryHighlights.worst.opponent}
                </div>
              </div>
              <div className="text-right font-mono">
                <div className="text-sm font-bold text-[#a61c2b]">
                  {rivalryHighlights.worst.w}-{rivalryHighlights.worst.l}
                </div>
                <div className="text-[10px] text-[#645b4e]">
                  {rivalryHighlights.worst.pointsFor.toFixed(0)}–
                  {rivalryHighlights.worst.pointsAgainst.toFixed(0)} pts
                </div>
              </div>
            </div>
          </div>
        ) : null}

        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[760px] border-separate border-spacing-1 text-center text-[11px]">
            <thead>
              <tr>
                <th className="sticky left-0 z-10 bg-[#fffdf9] px-2 py-1.5 text-left text-[10px] font-semibold uppercase text-[#645b4e]">
                  vs.
                </th>
                {leagueHistory.h2hOwners.map((opp) => (
                  <th
                    key={opp}
                    title={opp}
                    className="max-w-[68px] truncate px-1 py-1.5 font-semibold text-[#473f33]"
                  >
                    {opp.slice(0, 7)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {leagueHistory.h2hOwners.map((owner) => {
                const isHighlightedRow = owner === activeRivalryOwner;
                return (
                  <tr
                    key={owner}
                    onClick={() => setRivalryOwner(owner)}
                    className="cursor-pointer"
                  >
                    <td
                      className={`sticky left-0 z-10 rounded-md px-2 py-1.5 text-left font-semibold whitespace-nowrap ${
                        isHighlightedRow
                          ? 'bg-amber-50 text-[#9e1f2e]'
                          : 'bg-[#fffdf9] text-[#1c1915]'
                      }`}
                    >
                      {owner}
                    </td>
                    {leagueHistory.h2hOwners.map((opp) => {
                      if (owner === opp) {
                        return (
                          <td
                            key={opp}
                            className="rounded-md bg-[#f1e9da] px-1 py-1.5 font-mono text-[#a39886]"
                          >
                            —
                          </td>
                        );
                      }
                      const cell = leagueHistory.h2hMatrix[owner]?.[opp];
                      const w = cell
                        ? h2hScope === 'all'
                          ? cell.wins
                          : cell.wins - cell.playoffWins
                        : 0;
                      const l = cell
                        ? h2hScope === 'all'
                          ? cell.losses
                          : cell.losses - cell.playoffLosses
                        : 0;
                      const games = w + l + (cell?.ties ?? 0);
                      const tone =
                        games === 0
                          ? 'bg-[#faf6ee] text-[#a39886]'
                          : w > l
                            ? 'bg-emerald-50 text-[#146c43] font-semibold border border-emerald-200/70'
                            : l > w
                              ? 'bg-rose-50 text-[#a61c2b] font-semibold border border-rose-200/70'
                              : 'bg-amber-50/70 text-[#645b4e] border border-[#e6dcc8]';

                      return (
                        <td
                          key={opp}
                          title={
                            cell && games > 0
                              ? `${owner} vs ${opp}: ${w}-${l} (${cell.pointsFor.toFixed(1)} – ${cell.pointsAgainst.toFixed(1)} pts)`
                              : `${owner} vs ${opp}: no matchups yet`
                          }
                          className={`rounded-md px-1 py-1.5 font-mono ${tone} ${
                            isHighlightedRow ? 'ring-1 ring-[#c8a253]/50' : ''
                          }`}
                        >
                          {games > 0 ? `${w}-${l}` : '0-0'}
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* SECTION 5: League Record Book */}
      <section className="min-w-0 rounded-2xl border border-[#dfd2b8] bg-[#fffdf9] p-3.5 shadow-sm shadow-[#3d2e17]/5 sm:p-5">
        <div className="mb-4">
          <div className="flex items-center gap-2">
            <Award className="h-4 w-4 text-[#a6761b]" />
            <h2 className="font-serif text-lg font-bold text-[#1c1915]">League Record Book</h2>
          </div>
          <p className="text-xs text-[#645b4e]">
            All-time single-week highs, lows, blowouts, nail-biters, shootouts, and winning streaks
          </p>
        </div>

        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          <RecordListCard
            title="Highest Single-Week Scores"
            icon={<Flame className="h-4 w-4 text-[#146c43]" />}
            entries={leagueHistory.records.highestWeeks}
            valueFormatter={(e) => `${e.points.toFixed(2)} pts`}
            valueClass="text-[#146c43]"
            subFormatter={(e) =>
              e.opponentOwner ? `vs @${e.opponentOwner} (${e.opponentPoints?.toFixed(1)})` : 'BYE'
            }
          />
          <RecordListCard
            title="Lowest Single-Week Scores"
            icon={<TrendingDown className="h-4 w-4 text-[#a61c2b]" />}
            entries={leagueHistory.records.lowestWeeks}
            valueFormatter={(e) => `${e.points.toFixed(2)} pts`}
            valueClass="text-[#a61c2b]"
            subFormatter={(e) =>
              e.opponentOwner ? `vs @${e.opponentOwner} (${e.opponentPoints?.toFixed(1)})` : 'BYE'
            }
          />
          <RecordListCard
            title="Biggest Blowouts"
            icon={<Zap className="h-4 w-4 text-[#b45309]" />}
            entries={leagueHistory.records.biggestBlowouts}
            valueFormatter={(e) => `+${(e.margin ?? 0).toFixed(2)}`}
            valueClass="text-[#b45309]"
            subFormatter={(e) =>
              `${e.points.toFixed(1)}–${e.opponentPoints?.toFixed(1)} over @${e.opponentOwner}`
            }
          />
          <RecordListCard
            title="Closest Nail-Biters"
            icon={<ShieldAlert className="h-4 w-4 text-[#9e1f2e]" />}
            entries={leagueHistory.records.closestGames}
            valueFormatter={(e) => `+${(e.margin ?? 0).toFixed(2)}`}
            valueClass="text-[#9e1f2e]"
            subFormatter={(e) =>
              `${e.points.toFixed(2)}–${e.opponentPoints?.toFixed(2)} over @${e.opponentOwner}`
            }
          />
          <RecordListCard
            title="Highest-Scoring Shootouts"
            icon={<Sparkles className="h-4 w-4 text-sky-700" />}
            entries={leagueHistory.records.highestShootouts}
            valueFormatter={(e) => `${(e.combinedPoints ?? 0).toFixed(1)}`}
            valueClass="text-sky-700"
            subFormatter={(e) =>
              `@${e.owner} (${e.points.toFixed(1)}) def. @${e.opponentOwner} (${e.opponentPoints?.toFixed(1)})`
            }
          />
          <div className="min-w-0 rounded-xl border border-[#e6dcc8] bg-[#faf6ee] p-3.5">
            <div className="mb-2.5 flex items-center gap-2 border-b border-[#e6dcc8] pb-2">
              <Crown className="h-4 w-4 text-[#a6761b]" />
              <h3 className="font-serif text-sm font-bold text-[#1c1915]">
                Longest H2H Win Streaks
              </h3>
            </div>
            <div className="space-y-1.5">
              {leagueHistory.records.longestWinStreaks.map((st, idx) => (
                <div
                  key={`${st.owner}-${idx}`}
                  className="flex items-center justify-between gap-2 rounded-lg border border-[#e6dcc8] bg-[#fffdf9] px-2.5 py-1.5 text-xs"
                >
                  <div className="min-w-0">
                    <div className="truncate font-semibold text-[#1c1915]">
                      #{idx + 1} @{st.owner}
                    </div>
                    <div className="truncate text-[10px] text-[#787062]">
                      {st.startLabel} → {st.endLabel}
                    </div>
                  </div>
                  <span className="shrink-0 font-mono text-xs font-bold text-[#146c43]">
                    {st.streak}W
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* SECTION 6: Draft History Board (Startup & Annual Rookie Drafts) */}
      {activeDraft ? (
        <section className="min-w-0 rounded-2xl border border-[#dfd2b8] bg-[#fffdf9] p-3.5 shadow-sm shadow-[#3d2e17]/5 sm:p-5">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div>
              <div className="flex items-center gap-2">
                <Medal className="h-4 w-4 text-[#9e1f2e]" />
                <h2 className="font-serif text-lg font-bold text-[#1c1915]">
                  Draft History Board ({activeDraft.season}{' '}
                  {activeDraft.rounds > 10 ? 'Startup' : 'Rookie'} Draft)
                </h2>
              </div>
              <p className="text-xs text-[#645b4e]">
                {activeDraft.totalPicks} picks across {activeDraft.rounds} rounds (
                {activeDraft.draftType})
              </p>
            </div>

            <div className="flex flex-wrap items-center justify-center gap-2 text-xs lg:justify-end">
              <div className="inline-flex rounded-xl border border-[#dfd2b8] bg-[#f8f3e8] p-0.5">
                {leagueHistory.drafts.map((d) => (
                  <button
                    key={d.draftId}
                    type="button"
                    onClick={() => {
                      setSelectedDraftId(d.draftId);
                      setDraftRoundFilter('ALL');
                    }}
                    className={`rounded-lg px-2.5 py-1 font-semibold transition ${
                      activeDraft.draftId === d.draftId
                        ? 'bg-[#9e1f2e] text-white'
                        : 'text-[#645b4e] hover:text-[#1c1915]'
                    }`}
                  >
                    {d.season} {d.rounds > 10 ? 'Startup' : 'Rookie'}
                  </button>
                ))}
              </div>

              <select
                aria-label="Filter draft by round"
                value={draftRoundFilter}
                onChange={(e) => setDraftRoundFilter(e.target.value)}
                className="rounded-lg border border-[#d7c9ae] bg-[#fffdf9] px-2.5 py-1.5 text-[#1c1915] focus:border-[#9e1f2e] focus:outline-none"
              >
                <option value="ALL">All Rounds ({activeDraft.rounds})</option>
                {Array.from({ length: activeDraft.rounds }, (_, i) => i + 1).map((rd) => (
                  <option key={rd} value={String(rd)}>
                    Round {rd}
                  </option>
                ))}
              </select>

              <select
                aria-label="Filter draft by manager"
                value={draftOwnerFilter}
                onChange={(e) => setDraftOwnerFilter(e.target.value)}
                className="rounded-lg border border-[#d7c9ae] bg-[#fffdf9] px-2.5 py-1.5 text-[#1c1915] focus:border-[#9e1f2e] focus:outline-none"
              >
                <option value="ALL">All Managers</option>
                {leagueHistory.h2hOwners.map((o) => (
                  <option key={o} value={o}>
                    @{o}
                  </option>
                ))}
              </select>

              <div className="relative">
                <Search className="pointer-events-none absolute top-2 left-2.5 h-3.5 w-3.5 text-[#787062]" />
                <input
                  type="text"
                  placeholder="Search player..."
                  value={draftSearch}
                  onChange={(e) => setDraftSearch(e.target.value)}
                  className="w-36 rounded-lg border border-[#d7c9ae] bg-[#fffdf9] py-1.5 pr-2.5 pl-8 text-xs text-[#2c261f] placeholder:text-[#787062] focus:border-[#9e1f2e] focus:outline-none"
                />
              </div>
            </div>
          </div>

          <div className="mt-4 max-h-[460px] overflow-auto rounded-xl border border-[#e6dcc8] bg-[#faf6ee]/60">
            <table className="w-full min-w-[520px] text-left text-xs">
              <thead className="sticky top-0 z-10 bg-[#f4ede0]">
                <tr className="border-b border-[#e6dcc8] text-[10px] uppercase text-[#645b4e]">
                  <th className="px-3 py-2 font-semibold">Pick</th>
                  <th className="px-2 py-2 font-semibold">Overall</th>
                  <th className="px-2 py-2 font-semibold">Player</th>
                  <th className="px-2 py-2 font-semibold">NFL</th>
                  <th className="px-3 py-2 font-semibold">Drafted By</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#ece3d1]">
                {filteredDraftPicks.map((p) => (
                  <tr key={`${activeDraft.draftId}-${p.pickNo}`} className="hover:bg-[#f5efe2]">
                    <td className="px-3 py-2 font-mono font-semibold text-[#9e1f2e]">
                      {p.pickLabel}
                    </td>
                    <td className="px-2 py-2 font-mono text-[#787062]">#{p.pickNo}</td>
                    <td className="px-2 py-2">
                      <div className="flex items-center gap-2">
                        <PositionBadge position={p.position} />
                        <span className="font-medium text-[#1c1915]">{p.playerName}</span>
                      </div>
                    </td>
                    <td className="px-2 py-2 font-mono text-[11px] text-[#645b4e]">
                      {p.nflTeam ?? 'FA'}
                    </td>
                    <td className="px-3 py-2">
                      <button
                        type="button"
                        onClick={() => onSelectTeam(p.owner)}
                        className="inline-flex items-center gap-1.5 font-medium text-[#2c261f] hover:text-[#9e1f2e] hover:underline"
                      >
                        <span
                          className="h-2 w-2 rounded-full"
                          style={{ backgroundColor: colorMap[p.owner] ?? '#9e1f2e' }}
                        />
                        <span>@{p.owner}</span>
                      </button>
                    </td>
                  </tr>
                ))}
                {filteredDraftPicks.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-8 text-center text-xs text-[#787062]">
                      No draft picks match the current filters.
                    </td>
                  </tr>
                ) : null}
              </tbody>
            </table>
          </div>
        </section>
      ) : null}
    </div>
  );
}

function PodiumTile({
  badge,
  tone,
  owner,
  teamName,
  meta,
}: {
  badge: string;
  tone: string;
  owner: string;
  teamName: string;
  meta: string;
}) {
  return (
    <div className={`min-w-0 rounded-xl border p-2.5 ${tone}`}>
      <div className="text-[10px] font-bold uppercase tracking-wide text-[#4f4638]">{badge}</div>
      <div className="mt-1 truncate text-xs font-bold text-[#1c1915]">@{owner}</div>
      <div className="truncate text-[10px] text-[#645b4e]">{teamName}</div>
      <div className="mt-1 font-mono text-[10px] text-[#5e5548]">{meta}</div>
    </div>
  );
}

function BracketCard({ match }: { match: BracketMatchupCard }) {
  const label = getPlacementLabel(match.bracketType, match.placement, match.round);
  const t1Won =
    match.winnerRosterId !== null && match.team1RosterId === match.winnerRosterId;
  const t2Won =
    match.winnerRosterId !== null && match.team2RosterId === match.winnerRosterId;
  const isChamp = match.bracketType === 'winners' && match.placement === 1;

  return (
    <div
      className={`rounded-xl border p-2.5 text-xs ${
        isChamp
          ? 'border-amber-300 bg-amber-50/50 shadow-xs'
          : 'border-[#e6dcc8] bg-[#faf6ee]'
      }`}
    >
      <div className="mb-1.5 flex items-center justify-between text-[10px] font-semibold uppercase tracking-wide text-[#645b4e]">
        <span>{isChamp ? '🏆 Championship' : label}</span>
        <span className="font-mono">Wk {match.week}</span>
      </div>
      <div className="space-y-1">
        <BracketTeamRow
          owner={match.team1Owner}
          teamName={match.team1TeamName}
          points={match.team1Points}
          isWinner={t1Won}
        />
        <BracketTeamRow
          owner={match.team2Owner}
          teamName={match.team2TeamName}
          points={match.team2Points}
          isWinner={t2Won}
        />
      </div>
    </div>
  );
}

function BracketTeamRow({
  owner,
  teamName,
  points,
  isWinner,
}: {
  owner: string | null;
  teamName: string | null;
  points: number | null;
  isWinner: boolean;
}) {
  return (
    <div
      className={`flex items-center justify-between gap-2 rounded-lg border px-2 py-1.5 ${
        isWinner
          ? 'border-emerald-300 bg-emerald-50/80 text-[#146c43]'
          : 'border-[#e6dcc8] bg-[#fffdf9] text-[#3b352c]'
      }`}
    >
      <div className="min-w-0">
        <div className={`truncate text-xs ${isWinner ? 'font-bold' : 'font-medium'}`}>
          {owner ? `@${owner}` : 'TBD'}
        </div>
        {teamName ? (
          <div className="truncate text-[9.5px] opacity-75">{teamName}</div>
        ) : null}
      </div>
      <span className={`shrink-0 font-mono text-xs ${isWinner ? 'font-bold' : ''}`}>
        {points !== null ? points.toFixed(2) : '—'}
      </span>
    </div>
  );
}

function RecordListCard({
  title,
  icon,
  entries,
  valueFormatter,
  valueClass,
  subFormatter,
}: {
  title: string;
  icon: React.ReactNode;
  entries: LeagueRecordEntry[];
  valueFormatter: (e: LeagueRecordEntry) => string;
  valueClass: string;
  subFormatter: (e: LeagueRecordEntry) => string;
}) {
  return (
    <div className="min-w-0 rounded-xl border border-[#e6dcc8] bg-[#faf6ee] p-3.5">
      <div className="mb-2.5 flex items-center gap-2 border-b border-[#e6dcc8] pb-2">
        {icon}
        <h3 className="font-serif text-sm font-bold text-[#1c1915]">{title}</h3>
      </div>
      <div className="space-y-1.5">
        {entries.map((e, idx) => (
          <div
            key={`${e.season}-${e.week}-${e.owner}-${idx}`}
            className="flex items-center justify-between gap-2 rounded-lg border border-[#e6dcc8] bg-[#fffdf9] px-2.5 py-1.5 text-xs"
          >
            <div className="min-w-0">
              <div className="truncate font-semibold text-[#1c1915]">
                #{idx + 1} @{e.owner}{' '}
                <span className="font-normal text-[#787062]">
                  · {e.season} Wk {e.week}
                  {e.isPlayoff ? ' PO' : ''}
                </span>
              </div>
              <div className="truncate text-[10px] text-[#787062]">{subFormatter(e)}</div>
            </div>
            <span className={`shrink-0 font-mono text-xs font-bold ${valueClass}`}>
              {valueFormatter(e)}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
