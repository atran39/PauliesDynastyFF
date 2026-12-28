'use client';

import { useCallback, useMemo, useState } from 'react';
import {
  Award,
  ChevronDown,
  ChevronUp,
  Crown,
  Flame,
  LayoutGrid,
  List,
  Medal,
  Search,
  ShieldAlert,
  Sparkles,
  Swords,
  TrendingDown,
  Trophy,
  Users,
  Zap,
} from 'lucide-react';
import { PositionBadge } from './PositionBadge';
import { SortHeader, useTableSort } from './SortableTable';
import { TrophyFigurine } from './TrophyArt';
import { buildOwnerColorMap } from '@/lib/colors';
import { usePersistedState } from '@/lib/usePersistedState';
import { useNavigateToTeam } from '@/lib/useTeamNavigation';
import type {
  BracketMatchupCard,
  DraftPickEntry,
  FranchiseAllTimeRow,
  LeagueHistoryPayload,
  LeagueRecordEntry,
  SeasonHistorySummary,
  TrophyAwardItem,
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
  | 'divisionTitles'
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
type DraftViewMode = 'board' | 'table';

function formatRankBadge(
  rank: number | null,
  totalTeams: number
): {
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
      className: 'border-amber-400 bg-gradient-to-r from-amber-100 to-yellow-100 text-amber-950 font-bold shadow-2xs',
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
  const suffix =
    rank === 11 || rank === 12 || rank === 13
      ? 'th'
      : rank % 10 === 1
        ? 'st'
        : rank % 10 === 2
          ? 'nd'
          : rank % 10 === 3
            ? 'rd'
            : 'th';
  return {
    label: `${rank}${suffix}`,
    className:
      rank <= 6
        ? 'border-emerald-300/80 bg-emerald-50/80 text-[#146c43] font-medium'
        : 'border-[#e6dcc8] bg-[#faf6ee] text-[#645b4e]',
  };
}

function getPlacementLabel(
  bracketType: 'winners' | 'losers',
  placement: number | null,
  round: number
): string {
  if (bracketType === 'winners') {
    if (placement === 1) return 'Championship Final';
    if (placement === 3) return '3rd Place Match';
    if (placement === 5) return '5th Place Match';
    if (round === 1) return 'Quarterfinal';
    if (round === 2) return 'Semifinal';
    return `Round ${round}`;
  }
  if (placement === 1) return 'Toilet Bowl Final (11th/12th)';
  if (placement === 3) return '9th / 10th Place';
  if (placement === 5) return '7th / 8th Place';
  if (round === 1) return 'Consolation Rd 1';
  if (round === 2) return 'Consolation Semi';
  return `Round ${round}`;
}

function getRoundBannerTitle(bracketType: 'winners' | 'losers', round: number): string {
  if (bracketType === 'winners') {
    if (round === 1) return 'Quarterfinals';
    if (round === 2) return 'Semifinals';
    if (round === 3) return 'Championship';
  } else {
    if (round === 1) return 'Consolation Rd 1';
    if (round === 2) return 'Consolation Semis';
    if (round === 3) return 'Toilet Finals';
  }
  return `Round ${round}`;
}

function getDraftTileClass(position: string): string {
  switch (position.toUpperCase()) {
    case 'QB':
      return 'draft-board-tile-qb';
    case 'RB':
      return 'draft-board-tile-rb';
    case 'WR':
      return 'draft-board-tile-wr';
    case 'TE':
      return 'draft-board-tile-te';
    default:
      return 'draft-board-tile-other';
  }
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
    () =>
      colorMapProp ??
      buildOwnerColorMap(owners.length > 0 ? owners : leagueHistory.h2hOwners),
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
  const [inspectedOpponent, setInspectedOpponent] = useState<string | null>(null);
  const [cabinetOwner, setCabinetOwner] = usePersistedState<string>(
    'history:cabinetOwner',
    leagueHistory.trophyCabinets?.[0]?.owner ?? leagueHistory.h2hOwners[0] ?? ''
  );
  const [expandedTopScores, setExpandedTopScores] = useState<Set<number>>(() => new Set([0]));
  const [expandedLowScores, setExpandedLowScores] = useState<Set<number>>(() => new Set([0]));
  const [draftViewMode, setDraftViewMode] = usePersistedState<DraftViewMode>(
    'history:draftView',
    'board'
  );

  const topTenScores = leagueHistory.records.highestWeeks;
  const allTopScoresExpanded =
    topTenScores.length > 0 && topTenScores.every((_, idx) => expandedTopScores.has(idx));

  const toggleTopScoreExpanded = useCallback((idx: number) => {
    setExpandedTopScores((prev) => {
      const next = new Set(prev);
      if (next.has(idx)) next.delete(idx);
      else next.add(idx);
      return next;
    });
  }, []);

  const toggleExpandAllTopScores = useCallback(() => {
    setExpandedTopScores((prev) => {
      if (topTenScores.length > 0 && topTenScores.every((_, idx) => prev.has(idx))) {
        return new Set();
      }
      return new Set(topTenScores.map((_, idx) => idx));
    });
  }, [topTenScores]);

  const bottomTenScores = leagueHistory.records.lowestWeeks;
  const allLowScoresExpanded =
    bottomTenScores.length > 0 && bottomTenScores.every((_, idx) => expandedLowScores.has(idx));

  const toggleLowScoreExpanded = useCallback((idx: number) => {
    setExpandedLowScores((prev) => {
      const next = new Set(prev);
      if (next.has(idx)) next.delete(idx);
      else next.add(idx);
      return next;
    });
  }, []);

  const toggleExpandAllLowScores = useCallback(() => {
    setExpandedLowScores((prev) => {
      if (bottomTenScores.length > 0 && bottomTenScores.every((_, idx) => prev.has(idx))) {
        return new Set();
      }
      return new Set(bottomTenScores.map((_, idx) => idx));
    });
  }, [bottomTenScores]);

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

  // League-wide vault lore metrics
  const vaultTotals = useMemo(() => {
    const totalPoints = leagueHistory.allTimeStandings.reduce(
      (sum, r) => sum + r.totalPointsFor,
      0
    );
    const totalH2HGames = Math.round(
      leagueHistory.allTimeStandings.reduce(
        (sum, r) => sum + r.h2hWins + r.h2hLosses + r.h2hTies + r.playoffWins + r.playoffLosses,
        0
      ) / 2
    );
    const reigningChampSeason = leagueHistory.seasons.find((s) => s.champion !== null) ?? null;
    const totalDraftPicks = leagueHistory.drafts.reduce((sum, d) => sum + d.totalPicks, 0);
    return {
      totalPoints,
      totalH2HGames,
      reigningChampSeason,
      totalDraftPicks,
    };
  }, [leagueHistory]);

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

  const draftPicksByRound = useMemo(() => {
    const grouped = new Map<number, DraftPickEntry[]>();
    for (const p of filteredDraftPicks) {
      const list = grouped.get(p.round) ?? [];
      list.push(p);
      grouped.set(p.round, list);
    }
    return [...grouped.entries()].sort((a, b) => a[0] - b[0]);
  }, [filteredDraftPicks]);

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

  const topThreeFranchises = useMemo(
    () => leagueHistory.allTimeStandings.slice(0, 3),
    [leagueHistory.allTimeStandings]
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

  const inspectedMatchupCell = useMemo(() => {
    if (!inspectedOpponent || inspectedOpponent === activeRivalryOwner) return null;
    return leagueHistory.h2hMatrix[activeRivalryOwner]?.[inspectedOpponent] ?? null;
  }, [activeRivalryOwner, inspectedOpponent, leagueHistory.h2hMatrix]);

  const seasonSuperlatives = useMemo(() => {
    if (!activeSeasonSummary || activeSeasonSummary.standings.length === 0) return null;
    const list = activeSeasonSummary.standings;
    const topEff = [...list]
      .filter((r) => r.efficiencyPct !== null)
      .sort((a, b) => (b.efficiencyPct ?? 0) - (a.efficiencyPct ?? 0))[0] ?? null;
    const bestH2H = [...list].sort(
      (a, b) => b.h2hWins - a.h2hWins || b.fpts - a.fpts
    )[0] ?? null;
    const titleMatch =
      activeSeasonSummary.winnersBracket.find((m) => m.placement === 1) ?? null;
    return { topEff, bestH2H, titleMatch };
  }, [activeSeasonSummary]);

  const activeCabinet = useMemo(() => {
    const list = leagueHistory.trophyCabinets ?? [];
    if (list.length === 0) return null;
    return list.find((c) => c.owner === cabinetOwner) ?? list[0];
  }, [leagueHistory.trophyCabinets, cabinetOwner]);

  const scopedCabinet = useMemo(() => {
    if (!activeCabinet) return null;
    const isSingleSeason = typeof selectedSeason === 'number';
    const matchSeason = (s: number) => !isSingleSeason || s === selectedSeason;

    const trophies = activeCabinet.trophies.filter((t) => matchSeason(t.season));
    const leagueTrophies = trophies.filter((t) => t.source !== 'paulies');
    const pauliesTrophies = trophies.filter((t) => t.source === 'paulies');
    const shameAwards = activeCabinet.shameAwards.filter((t) => matchSeason(t.season));

    // Stadium Rafters hang all-time franchise banners (Dynasty + Pre-Dynasty Keeper Era)
    const rafterChampYears = activeCabinet.trophies
      .filter((t) => t.type === 'championship')
      .map((t) => t.season)
      .sort((a, b) => a - b);
    const rafterKeeperChampYears = activeCabinet.trophies
      .filter((t) => t.type === 'keeper_championship')
      .map((t) => t.season)
      .sort((a, b) => a - b);
    const rafterDivisionTitleAwards = activeCabinet.trophies
      .filter((t) => t.type === 'division_title')
      .sort((a, b) => a.season - b.season);
    const rafterPlayoffYears = [...(activeCabinet.playoffYears ?? [])].sort((a, b) => a - b);
    const rafterToiletBowlAwards = activeCabinet.shameAwards
      .filter((s) => s.type === 'toilet_bowl')
      .sort((a, b) => a.season - b.season);

    const seasonStanding = isSingleSeason
      ? leagueHistory.seasons
          .find((s) => s.season === selectedSeason)
          ?.standings.find((r) => r.owner === activeCabinet.owner) ?? null
      : null;

    const displayTeamName = seasonStanding?.teamName ?? activeCabinet.currentTeamName;
    const displayTeamAvatarUrl =
      seasonStanding?.teamAvatarUrl ?? activeCabinet.currentTeamAvatarUrl ?? null;
    const displayDivisionName =
      seasonStanding?.divisionName ?? activeCabinet.currentDivisionName;
    const displayDivisionAvatarUrl =
      seasonStanding?.divisionAvatarUrl ?? activeCabinet.currentDivisionAvatarUrl ?? null;
    const divisionBannerAvatarUrl =
      [...rafterDivisionTitleAwards]
        .sort((a, b) => b.season - a.season)[0]?.imageUrl ?? displayDivisionAvatarUrl;
    const shameBannerAvatarUrl =
      [...rafterToiletBowlAwards]
        .sort((a, b) => b.season - a.season)[0]?.imageUrl ?? displayTeamAvatarUrl;
    const scopeLabel = isSingleSeason ? `${selectedSeason} Season` : 'All Seasons';

    return {
      cabinet: activeCabinet,
      isSingleSeason,
      scopeLabel,
      displayTeamName,
      displayTeamAvatarUrl,
      displayDivisionName,
      displayDivisionAvatarUrl,
      divisionBannerAvatarUrl,
      shameBannerAvatarUrl,
      seasonStanding,
      trophies,
      leagueTrophies,
      pauliesTrophies,
      shameAwards,
      rafterChampYears,
      rafterKeeperChampYears,
      rafterDivisionTitleAwards,
      rafterPlayoffYears,
      rafterToiletBowlAwards,
    };
  }, [activeCabinet, selectedSeason, leagueHistory.seasons]);

  if (leagueHistory.seasons.length === 0) {
    return (
      <div className="velvet-felt-vault ornate-gilt-frame rounded-3xl border border-[#d4a84f]/60 p-12 text-center text-[#f8f3e9]">
        <Trophy className="mx-auto h-10 w-10 text-[#f3d485]" />
        <h2 className="gold-foil-text mt-3 font-serif text-2xl font-bold">
          Hall of Champions Unavailable
        </h2>
        <p className="mt-1.5 text-xs text-[#d9ccb3]">
          Historical Sleeper seasons and brackets have not been synced yet.
        </p>
      </div>
    );
  }

  const activeBrackets = activeSeasonSummary
    ? bracketTab === 'winners'
      ? activeSeasonSummary.winnersBracket
      : activeSeasonSummary.losersBracket
    : [];

  return (
    <div className="space-y-8">
      {/* ===================================================================== */}
      {/* EXHIBIT 1: THE GILDED HALL OF CHAMPIONS & BACKROOM TROPHY VAULT       */}
      {/* ===================================================================== */}
      <section
        id="trophy-vault"
        className="velvet-felt-vault ornate-gilt-frame relative min-w-0 overflow-hidden rounded-3xl border-2 border-[#d4a84f]/70 text-[#fffdf9]"
      >
        <div className="tricolore-bar h-[4px] w-full" />

        {/* Corner Poker-Suit Filigree Watermarks */}
        <span
          aria-hidden="true"
          className="pointer-events-none absolute top-4 left-4 font-serif text-3xl text-[#f3d485]/20 select-none sm:text-4xl"
        >
          ♠
        </span>
        <span
          aria-hidden="true"
          className="pointer-events-none absolute top-4 right-4 font-serif text-3xl text-[#f3d485]/20 select-none sm:text-4xl"
        >
          ♥
        </span>
        <span
          aria-hidden="true"
          className="pointer-events-none absolute bottom-4 left-4 font-serif text-3xl text-[#f3d485]/20 select-none sm:text-4xl"
        >
          ♣
        </span>
        <span
          aria-hidden="true"
          className="pointer-events-none absolute right-4 bottom-4 font-serif text-3xl text-[#f3d485]/20 select-none sm:text-4xl"
        >
          ♦
        </span>

        <div className="relative px-4 py-6 sm:px-8 sm:py-8">
          {/* Grand Center Crest & Gilded Title */}
          <div className="mx-auto max-w-3xl text-center">
            <div className="inline-flex items-center gap-2 rounded-full border border-[#f3d485]/45 bg-[#092216]/75 px-4 py-1 text-[10px] font-bold tracking-[0.22em] text-[#f3d485] uppercase shadow-sm">
              <span>♠</span>
              <span>Casa Paulie • Est. {leagueHistory.seasons[leagueHistory.seasons.length - 1]?.season}</span>
              <span>♦</span>
            </div>

            <h2 className="gold-foil-text mt-3 font-serif text-3xl font-black tracking-tight sm:text-5xl">
              Hall of Champions
            </h2>

            <div className="mx-auto mt-2.5 flex max-w-md items-center justify-center gap-3 text-[#f3d485]/60">
              <span className="h-px flex-1 bg-gradient-to-r from-transparent to-[#f3d485]/60" />
              <Crown className="h-4 w-4 text-[#f3d485]" />
              <span className="h-px flex-1 bg-gradient-to-l from-transparent to-[#f3d485]/60" />
            </div>

            <p className="mt-2.5 text-xs text-[#e3d9c6]/90 sm:text-sm">
              The gilded backroom archive of championship banners, tournament brackets, blood
              rivalries, all-time record holders, and every draft room pick.
            </p>
          </div>

          {/* Engraved Archive Lore Ribbon */}
          <div className="mt-6 grid grid-cols-2 gap-2.5 sm:grid-cols-4 sm:gap-3.5">
            <VaultStatMedallion
              suit="♠"
              label="Reigning Champion"
              value={
                vaultTotals.reigningChampSeason?.champion
                  ? `@${vaultTotals.reigningChampSeason.champion.owner}`
                  : 'TBD'
              }
              sub={
                vaultTotals.reigningChampSeason
                  ? `${vaultTotals.reigningChampSeason.season} Title Holder`
                  : 'Crown Awaits'
              }
              highlight
            />
            <VaultStatMedallion
              suit="♥"
              label="Seasons Archived"
              value={String(leagueHistory.seasons.length)}
              sub={`${leagueHistory.seasons[leagueHistory.seasons.length - 1]?.season}–${leagueHistory.seasons[0]?.season} Ledger`}
            />
            <VaultStatMedallion
              suit="♦"
              label="Matchups Decided"
              value={vaultTotals.totalH2HGames.toLocaleString()}
              sub={`${Math.round(vaultTotals.totalPoints).toLocaleString()} Career Pts`}
            />
            <VaultStatMedallion
              suit="♣"
              label="Draft Picks Logged"
              value={vaultTotals.totalDraftPicks.toLocaleString()}
              sub={`${leagueHistory.drafts.length} League Draft${leagueHistory.drafts.length === 1 ? '' : 's'}`}
            />
          </div>

          {/* Hanging Season Championship Banners & Live Playoff Marquee */}
          <div className="mt-6 grid gap-5 lg:grid-cols-2">
            {leagueHistory.seasons.map((s) => {
              const isSelected = s.season === activeYearbookSeason;
              const titleGame = s.winnersBracket.find((m) => m.placement === 1) ?? null;

              if (s.champion) {
                return (
                  <div
                    key={s.season}
                    onClick={() => setPickedYearbookSeason(s.season)}
                    className={`chianti-velvet-banner group relative min-w-0 cursor-pointer overflow-hidden rounded-2xl border-2 p-4 transition sm:p-5 ${
                      isSelected
                        ? 'border-[#f3d485] shadow-xl shadow-black/40 ring-2 ring-[#f3d485]/35'
                        : 'border-[#d4a84f]/65 hover:border-[#f3d485]'
                    }`}
                  >
                    {/* Banner Header Row */}
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#f3d485]/25 pb-3">
                      <div className="flex items-center gap-2.5">
                        <SleeperLogoBadge
                          src="/paulies-logo.png"
                          alt="Paulie's on 4th & 14 Championship Logo"
                          fallbackEmoji="🏆"
                          cornerBadge="🏆"
                          size="md"
                          imageFit="contain"
                          ringClassName="border-[#f3d485]"
                        />
                        <div>
                          <div className="text-[10px] font-bold tracking-[0.2em] text-[#f3d485] uppercase">
                            Official Championship Banner
                          </div>
                          <div className="font-serif text-xl font-black text-[#fffdf9]">
                            {s.season} League Champion
                          </div>
                        </div>
                      </div>
                      <span className="rounded-full border border-[#f3d485]/45 bg-black/25 px-2.5 py-0.5 font-mono text-[10px] font-bold tracking-wider text-[#f3d485] uppercase">
                        Final Banner
                      </span>
                    </div>

                    {/* Engraved Brass Champion Centerpiece */}
                    <div className="brass-plaque mt-4 rounded-xl border border-[#b8821d] px-4 py-3 text-[#1c1915]">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex min-w-0 items-center gap-3">
                          {s.champion.teamAvatarUrl ? (
                            <SleeperLogoBadge
                              src={s.champion.teamAvatarUrl}
                              alt={`${s.champion.teamName} logo`}
                              fallbackEmoji="🏆"
                              size="md"
                              ringClassName="border-[#8b1726]"
                            />
                          ) : null}
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 text-[10px] font-bold tracking-[0.16em] text-[#7a4f0a] uppercase">
                              <Crown className="h-3.5 w-3.5 text-[#9e1f2e]" />
                              <span>Immortalized Champion</span>
                            </div>
                            <div className="mt-0.5 truncate font-serif text-2xl font-black text-[#1c1915]">
                              @{s.champion.owner}
                            </div>
                            <div className="truncate text-xs font-semibold text-[#4f3a15]">
                              {s.champion.teamName}
                            </div>
                          </div>
                        </div>
                        <div className="text-right font-mono">
                          <div className="text-lg font-black text-[#8b1726]">
                            {s.champion.wins}-{s.champion.losses}
                          </div>
                          <div className="text-[11px] font-bold text-[#4f3a15]">
                            {s.champion.fpts.toFixed(1)} PF
                          </div>
                          {titleGame &&
                          titleGame.team1Points !== null &&
                          titleGame.team2Points !== null ? (
                            <div className="mt-0.5 text-[10px] font-semibold text-[#6b4f1d]">
                              Final:{' '}
                              {Math.max(titleGame.team1Points, titleGame.team2Points).toFixed(2)}–
                              {Math.min(titleGame.team1Points, titleGame.team2Points).toFixed(2)}
                            </div>
                          ) : null}
                        </div>
                      </div>
                    </div>

                    {/* Podium & Toilet Bowl Sub-Plaques */}
                    <div className="mt-3.5 grid grid-cols-3 gap-2">
                      {s.runnerUp ? (
                        <BannerSubPlaque
                          badge="🥈 Runner-Up"
                          owner={s.runnerUp.owner}
                          meta={`${s.runnerUp.wins}-${s.runnerUp.losses} · ${s.runnerUp.fpts.toFixed(0)} PF`}
                          tone="border-[#f3d485]/30 bg-black/25 text-[#fffdf9]"
                        />
                      ) : null}
                      {s.thirdPlace ? (
                        <BannerSubPlaque
                          badge="🥉 3rd Place"
                          owner={s.thirdPlace.owner}
                          meta={`${s.thirdPlace.wins}-${s.thirdPlace.losses} · ${s.thirdPlace.fpts.toFixed(0)} PF`}
                          tone="border-[#f3d485]/30 bg-black/25 text-[#fffdf9]"
                        />
                      ) : null}
                      {s.toiletBowl ? (
                        <BannerSubPlaque
                          badge="🚽 Toilet Bowl"
                          owner={s.toiletBowl.owner}
                          meta={`${s.toiletBowl.wins}-${s.toiletBowl.losses} · ${s.toiletBowl.fpts.toFixed(0)} PF`}
                          tone="border-rose-300/40 bg-[#3a070d]/80 text-rose-100"
                        />
                      ) : null}
                    </div>
                  </div>
                );
              }

              // In-progress / Live Playoffs Casino Marquee Card
              return (
                <div
                  key={s.season}
                  onClick={() => setPickedYearbookSeason(s.season)}
                  className={`relative min-w-0 cursor-pointer overflow-hidden rounded-2xl border-2 bg-gradient-to-br from-[#12452d] via-[#0c3120] to-[#082015] p-4 transition sm:p-5 ${
                    isSelected
                      ? 'border-[#f3d485] shadow-xl shadow-black/40 ring-2 ring-[#f3d485]/35'
                      : 'border-[#d4a84f]/55 hover:border-[#f3d485]'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#f3d485]/25 pb-3">
                    <div className="flex items-center gap-2.5">
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border-2 border-dashed border-[#f3d485] bg-[#146c43]/40 text-lg">
                        ♠
                      </div>
                      <div>
                        <div className="text-[10px] font-bold tracking-[0.2em] text-[#f3d485] uppercase">
                          {s.status === 'post_season' ? 'Postseason Table Active' : 'Season Underway'}
                        </div>
                        <div className="font-serif text-xl font-black text-[#fffdf9]">
                          {s.season} Championship Chase
                        </div>
                      </div>
                    </div>
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-300/60 bg-amber-400/15 px-2.5 py-0.5 text-[10px] font-bold tracking-wider text-[#f3d485] uppercase">
                      <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-amber-300" />
                      {s.status === 'post_season' ? 'Playoffs Live' : 'In Progress'}
                    </span>
                  </div>

                  {/* Live Top Seeds on Felt */}
                  <div className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-3">
                    {s.standings.slice(0, 3).map((r, idx) => (
                      <div
                        key={r.owner}
                        className={`rounded-xl border p-2.5 ${
                          idx === 0
                            ? 'border-[#f3d485]/70 bg-[#f3d485]/12'
                            : 'border-[#f3d485]/25 bg-black/25'
                        }`}
                      >
                        <div className="text-[10px] font-bold tracking-wider text-[#f3d485] uppercase">
                          #{idx + 1} Seed
                        </div>
                        <div className="mt-0.5 truncate font-serif text-base font-bold text-[#fffdf9]">
                          @{r.owner}
                        </div>
                        <div className="truncate text-[10px] text-[#d7ccb7]">{r.teamName}</div>
                        <div className="mt-1 font-mono text-[11px] font-semibold text-[#f3d485]">
                          {r.wins}-{r.losses} · {r.fpts.toFixed(1)} PF
                        </div>
                      </div>
                    ))}
                  </div>

                  <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#f3d485]/25 bg-black/25 px-3 py-2 text-[11px] text-[#e3d9c6]">
                    <span>
                      Regular-Season PF Leader:{' '}
                      <strong className="text-[#f3d485]">
                        @{s.pointsLeader?.owner ?? '—'}
                      </strong>{' '}
                      <span className="font-mono">
                        ({s.pointsLeader?.fpts.toFixed(1) ?? '0.0'})
                      </span>
                    </span>
                    <a
                      href="#yearbook-arena"
                      onClick={(e) => {
                        e.stopPropagation();
                        setPickedYearbookSeason(s.season);
                      }}
                      className="font-semibold text-[#f3d485] underline decoration-[#f3d485]/50 hover:text-white"
                    >
                      Inspect {s.season} Bracket →
                    </a>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Pre-Dynasty Keeper Era Heritage Champions Banner Strip (2021–2024) */}
          {(leagueHistory.keeperChampions?.length ?? 0) > 0 ? (
            <div className="mt-5 rounded-2xl border border-slate-300/35 bg-gradient-to-r from-[#181c24]/90 via-[#1f2430]/90 to-[#181c24]/90 p-3.5 shadow-inner sm:p-4">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-slate-300/20 pb-2">
                <div className="flex items-center gap-2">
                  <span className="inline-flex h-6 w-6 items-center justify-center rounded-full border border-slate-300/60 bg-slate-200/15 text-xs">
                    🛡️
                  </span>
                  <span className="text-[10.5px] font-bold tracking-[0.2em] text-slate-200 uppercase">
                    Pre-Dynasty Keeper Era Champions
                  </span>
                </div>
                <span className="rounded-full border border-slate-300/45 bg-slate-200/15 px-2.5 py-0.5 font-mono text-[9.5px] font-bold tracking-wider text-slate-200 uppercase">
                  Keeper League • 2021–2024
                </span>
              </div>
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                {leagueHistory.keeperChampions.map((kc) => (
                  <a
                    key={`keeper-${kc.season}-${kc.owner}`}
                    href="#trophy-cabinets"
                    onClick={() => setCabinetOwner(kc.owner)}
                    className="group flex items-center gap-2.5 rounded-xl border border-slate-300/30 bg-black/30 px-3 py-2.5 transition hover:border-slate-200/75 hover:bg-slate-200/10"
                  >
                    <SleeperLogoBadge
                      src={kc.teamAvatarUrl}
                      alt={`${kc.teamName} logo`}
                      fallbackEmoji="🛡️"
                      cornerBadge="🛡️"
                      size="sm"
                      ringClassName="border-slate-300/80"
                    />
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="rounded bg-slate-200 px-1.5 py-0.2 font-mono text-[10px] font-black text-slate-900">
                          {kc.season}
                        </span>
                        <span className="text-[9px] font-bold tracking-wider text-slate-300 uppercase">
                          Keeper
                        </span>
                      </div>
                      <div className="mt-0.5 truncate font-serif text-sm font-bold text-[#fffdf9] group-hover:text-white">
                        @{kc.owner}
                      </div>
                      {kc.eraHandle ? (
                        <div className="truncate font-mono text-[9.5px] text-slate-300/80">
                          as @{kc.eraHandle}
                        </div>
                      ) : null}
                    </div>
                  </a>
                ))}
              </div>
            </div>
          ) : null}

          {/* Centered Quick-Jump Exhibit Navigation */}
          <div className="mt-6 flex flex-wrap items-center justify-center gap-2 border-t border-[#f3d485]/20 pt-4 text-[11px] font-semibold">
            {[
              { href: '#trophy-cabinets', label: '🏅 Trophy Cabinet' },
              { href: '#all-time-ledger', label: '♠ All-Time Ledger' },
              { href: '#yearbook-arena', label: '🏆 Yearbook & Brackets' },
              { href: '#rivalry-colosseum', label: '⚔️ Rivalry Matrix' },
              { href: '#top-10-scores', label: '🔥 Top 10 Highs' },
              { href: '#bottom-10-scores', label: '💀 Bottom 10 Lows' },
              { href: '#record-book', label: '📜 Record Book' },
              { href: '#draft-vault', label: '🃏 Draft Big Board' },
            ].map((item) => (
              <a
                key={item.href}
                href={item.href}
                className="rounded-full border border-[#f3d485]/35 bg-[#092216]/75 px-3 py-1 text-[#f3d485] transition hover:border-[#f3d485] hover:bg-[#f3d485]/15 hover:text-white"
              >
                {item.label}
              </a>
            ))}
          </div>
        </div>

        <div className="tricolore-bar h-[4px] w-full" />
      </section>

      {/* ===================================================================== */}
      {/* EXHIBIT 1.5: SINGLE-MANAGER STADIUM RAFTERS & TROPHY CABINET          */}
      {/* ===================================================================== */}
      {scopedCabinet ? (
        <section
          id="trophy-cabinets"
          className="espresso-record-vault min-w-0 overflow-hidden rounded-3xl border-2 border-[#d4a84f]/75 p-4 text-[#fffdf9] shadow-xl shadow-[#1c1915]/25 sm:p-6"
        >
          {/* Cabinet Header + Manager Selector */}
          <div className="flex flex-col gap-3 border-b border-[#f3d485]/25 pb-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <div className="flex flex-wrap items-center gap-2.5">
                <SleeperLogoBadge
                  src={scopedCabinet.displayTeamAvatarUrl}
                  alt={`${scopedCabinet.displayTeamName} logo`}
                  fallbackEmoji="🏅"
                  size="md"
                  ringClassName="border-[#f3d485]"
                />
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[10px] font-bold tracking-[0.2em] text-[#f3d485] uppercase">
                      Franchise Rafters &amp; Trophy Cabinet
                    </span>
                    <span className="rounded-full border border-[#f3d485]/45 bg-[#f3d485]/12 px-2 py-0.5 font-mono text-[9.5px] font-bold text-[#f3d485] uppercase">
                      {scopedCabinet.scopeLabel}
                    </span>
                  </div>
                  <h2 className="gold-foil-text font-serif text-xl font-black tracking-tight sm:text-2xl">
                    @{scopedCabinet.cabinet.owner} — {scopedCabinet.displayTeamName}
                  </h2>
                </div>
              </div>
              <p className="mt-1 text-xs text-[#d6c9b4]">
                Championship rafters and every trophy &amp; award won by{' '}
                <strong className="text-[#f3d485]">@{scopedCabinet.cabinet.owner}</strong> in{' '}
                {scopedCabinet.scopeLabel.toLowerCase()} · Switch seasons in the top bar or select
                any manager below
              </p>
            </div>

            <div className="flex flex-wrap items-center justify-center gap-2 sm:justify-end">
              <select
                aria-label="Select manager trophy cabinet"
                value={scopedCabinet.cabinet.owner}
                onChange={(e) => setCabinetOwner(e.target.value)}
                className="max-w-full rounded-xl border border-[#d4a84f]/65 bg-[#120e0a] px-3 py-1.5 text-xs font-bold text-[#f3d485] shadow-xs focus:border-[#f3d485] focus:outline-none"
              >
                {leagueHistory.trophyCabinets.map((c) => {
                  const scopedCount =
                    typeof selectedSeason === 'number'
                      ? c.trophies.filter((t) => t.season === selectedSeason).length
                      : c.totalHardware;
                  return (
                    <option key={c.owner} value={c.owner}>
                      @{c.owner} ({scopedCount} award{scopedCount === 1 ? '' : 's'})
                    </option>
                  );
                })}
              </select>
              <button
                type="button"
                onClick={() => onSelectTeam(scopedCabinet.cabinet.owner)}
                className="rounded-xl border border-[#f3d485]/45 bg-[#f3d485]/12 px-3 py-1.5 text-xs font-bold text-[#f3d485] transition hover:border-[#f3d485] hover:bg-[#f3d485]/22 hover:text-white"
              >
                Open Roster →
              </button>
            </div>
          </div>

          {/* One-Click Manager Selector Pill Strip (Centered on Mobile) */}
          <div className="mt-3.5 flex flex-wrap items-center justify-center gap-1.5 sm:justify-start">
            {leagueHistory.trophyCabinets.map((c) => {
              const isSelected = c.owner === scopedCabinet.cabinet.owner;
              const scopedTrophies =
                typeof selectedSeason === 'number'
                  ? c.trophies.filter((t) => t.season === selectedSeason)
                  : c.trophies;
              const hasTitle = c.championships > 0;
              const hasKeeperTitle = (c.keeperChampionships ?? 0) > 0;
              const hasDiv = c.divisionTitles > 0;
              return (
                <button
                  key={c.owner}
                  type="button"
                  onClick={() => setCabinetOwner(c.owner)}
                  className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold transition ${
                    isSelected
                      ? 'border-[#f3d485] bg-[#f3d485] text-[#1c1915] shadow-sm'
                      : 'border-[#f3d485]/25 bg-black/30 text-[#e3d9c6] hover:border-[#f3d485]/60 hover:text-white'
                  }`}
                >
                  <span
                    className="h-2 w-2 shrink-0 rounded-full"
                    style={{ backgroundColor: colorMap[c.owner] ?? '#d4a84f' }}
                  />
                  <span>@{c.owner}</span>
                  {hasTitle ? <span title="Dynasty League Champion">🏆</span> : null}
                  {hasKeeperTitle ? <span title="Keeper Era Champion">🛡️</span> : null}
                  {hasDiv ? <span title="Division Champion">👑</span> : null}
                  {!hasTitle && !hasKeeperTitle && !hasDiv && scopedTrophies.length > 0 ? (
                    <span
                      className={`font-mono text-[10px] ${
                        isSelected ? 'text-[#5a4217]' : 'text-[#f3d485]'
                      }`}
                    >
                      · {scopedTrophies.length}
                    </span>
                  ) : null}
                </button>
              );
            })}
          </div>

          {/* COZY 3D TIMBER STADIUM RAFTERS: PLUSH VELVET & FELT HANGING BANNERS */}
          <div className="cozy-wood-cabinet relative mt-5 overflow-hidden rounded-[26px] border-[5px] border-[#6b4325] p-2.5 sm:p-4">
            {/* Brass Corner Poker-Suit Rivets */}
            <span aria-hidden="true" className="pointer-events-none absolute top-2 left-3 font-serif text-xs text-[#f3d485]/60 select-none">♠</span>
            <span aria-hidden="true" className="pointer-events-none absolute top-2 right-3 font-serif text-xs text-[#f3d485]/60 select-none">♥</span>
            <span aria-hidden="true" className="pointer-events-none absolute bottom-1.5 left-3 font-serif text-xs text-[#f3d485]/60 select-none">♣</span>
            <span aria-hidden="true" className="pointer-events-none absolute right-3 bottom-1.5 font-serif text-xs text-[#f3d485]/60 select-none">♦</span>

            {/* Carved Walnut Overhead Timber Rafter Beam */}
            <div className="cozy-cabinet-crown relative z-20 flex flex-wrap items-center justify-between gap-2 rounded-t-2xl border-b-2 border-[#f3d485]/40 px-4 py-2.5 sm:px-5">
              <div className="flex items-center gap-2">
                <span className="inline-flex h-6 w-6 items-center justify-center rounded-full border border-[#f3d485]/70 bg-[#1a0f08] text-xs shadow-inner">
                  👑
                </span>
                <div>
                  <div className="text-[9px] font-bold tracking-[0.22em] text-[#f3d485]/85 uppercase">
                    Franchise Stadium Rafters
                  </div>
                  <div className="font-serif text-sm font-black text-[#fff8e7]">
                    Hanging Championship &amp; Division Banners
                  </div>
                </div>
              </div>
              <span className="rounded-full border border-[#f3d485]/35 bg-black/35 px-2.5 py-0.5 font-mono text-[10px] text-[#e7d8be]">
                {scopedCabinet.displayDivisionName ?? 'Casa Paulie'} · All-Time
              </span>
            </div>

            {/* Recessed Wood-Paneled Rafters Wall with Hanging 3D Velvet Banners */}
            <div className="cozy-rafter-wall relative overflow-hidden rounded-b-2xl border-x-4 border-b-4 border-[#2b170b] px-3 pt-0 pb-7 sm:px-6 sm:pb-8">
              {/* Warm Overhead Sconce Wash */}
              <div
                aria-hidden="true"
                className="cozy-sconce-glow pointer-events-none absolute inset-x-0 top-0 h-56"
              />

              {/* Suspended 3D Plush Velvet & Felt Banners — Elevated Center Championship Triad */}
              <div className="relative z-10 flex flex-wrap items-start justify-center gap-3 sm:gap-5">
                {/* Left Flank: Division Championships (Sleeper Division Icon) */}
                <StadiumPennantBanner
                  variant="division"
                  tier="flank"
                  className="order-2 sm:order-1"
                  emblem="👑"
                  emblemImageUrl={scopedCabinet.divisionBannerAvatarUrl}
                  emblemAlt={`${scopedCabinet.displayDivisionName ?? 'Division'} icon`}
                  kicker="Division"
                  title="Division Champions"
                  subtitle={
                    scopedCabinet.rafterDivisionTitleAwards.length > 0
                      ? Array.from(
                          new Set(
                            scopedCabinet.rafterDivisionTitleAwards.map((d) =>
                              d.label.replace(/ Champ$/i, '')
                            )
                          )
                        ).join(' · ')
                      : scopedCabinet.displayDivisionName ?? 'Division'
                  }
                  years={scopedCabinet.rafterDivisionTitleAwards.map((d) => d.season)}
                  emptyText="No Div Titles"
                />

                {/* Elevated Centerpiece: League Championships (Official Paulie's Logo — Dynasty & Keeper Era differentiated) */}
                <StadiumPennantBanner
                  variant="championship"
                  tier="primary"
                  className="order-1 sm:order-2"
                  emblem="🏆"
                  emblemImageUrl="/paulies-logo.png"
                  emblemAlt="Paulie's on 4th & 14 Championship Logo"
                  emblemFit="contain"
                  kicker="Paulie's"
                  title="League Champions"
                  subtitle={scopedCabinet.cabinet.owner}
                  years={scopedCabinet.rafterChampYears}
                  primaryEraLabel={
                    scopedCabinet.rafterChampYears.length > 0 &&
                    scopedCabinet.rafterKeeperChampYears.length > 0
                      ? 'Dynasty'
                      : scopedCabinet.rafterChampYears.length > 0
                        ? 'Dynasty Era'
                        : undefined
                  }
                  secondaryYears={
                    scopedCabinet.rafterKeeperChampYears.length > 0
                      ? { label: 'Keeper Era', years: scopedCabinet.rafterKeeperChampYears }
                      : undefined
                  }
                  emptyText="No Titles Yet"
                />

                {/* Right Flank: Playoff Appearances (Team Logo) */}
                <StadiumPennantBanner
                  variant="playoffs"
                  tier="flank"
                  className="order-3"
                  emblem="♠"
                  emblemImageUrl={scopedCabinet.displayTeamAvatarUrl}
                  emblemAlt={`${scopedCabinet.displayTeamName} logo`}
                  kicker="Postseason"
                  title="Playoff Appearances"
                  subtitle={scopedCabinet.displayTeamName}
                  years={scopedCabinet.rafterPlayoffYears}
                  emptyText="No Appearances"
                />

                {/* Far-Right Accent (only when applicable): Toilet Bowl / Consolation Loser Pennant */}
                {scopedCabinet.rafterToiletBowlAwards.length > 0 ? (
                  <StadiumPennantBanner
                    variant="shame"
                    tier="shame"
                    className="order-4"
                    emblem="💩"
                    emblemImageUrl={scopedCabinet.shameBannerAvatarUrl}
                    emblemAlt={`${scopedCabinet.displayTeamName} logo`}
                    kicker="Wall of Shame"
                    title={scopedCabinet.rafterToiletBowlAwards[0].label}
                    subtitle="Toilet Bowl Loser"
                    years={scopedCabinet.rafterToiletBowlAwards
                      .map((s) => s.season)
                      .sort((a, b) => a - b)}
                    emptyText="—"
                  />
                ) : null}
              </div>
            </div>
          </div>

          {/* COZY 3D MAHOGANY & POKER-BAIZE CLUBHOUSE TROPHY BOOKCASE */}
          <div className="cozy-wood-cabinet relative mt-6 overflow-hidden rounded-[26px] border-[5px] border-[#6b4325] p-2.5 sm:p-4">
            {/* Brass Corner Poker-Suit Rivets */}
            <span aria-hidden="true" className="pointer-events-none absolute top-2 left-3 font-serif text-xs text-[#f3d485]/60 select-none">♠</span>
            <span aria-hidden="true" className="pointer-events-none absolute top-2 right-3 font-serif text-xs text-[#f3d485]/60 select-none">♥</span>
            <span aria-hidden="true" className="pointer-events-none absolute bottom-1.5 left-3 font-serif text-xs text-[#f3d485]/60 select-none">♣</span>
            <span aria-hidden="true" className="pointer-events-none absolute right-3 bottom-1.5 font-serif text-xs text-[#f3d485]/60 select-none">♦</span>

            {/* Carved Walnut Crown Molding Header */}
            <div className="cozy-cabinet-crown relative z-10 flex flex-wrap items-center justify-between gap-2 rounded-t-2xl border-b-2 border-[#f3d485]/35 px-4 py-3 sm:px-5">
              <div className="flex items-center gap-2.5">
                <span className="inline-flex h-7 w-7 items-center justify-center rounded-full border border-[#f3d485]/70 bg-[#1a0f08] text-sm shadow-inner">
                  🏛️
                </span>
                <div>
                  <div className="text-[9px] font-bold tracking-[0.22em] text-[#f3d485]/85 uppercase">
                    Casa Paulie • Backroom Display Case
                  </div>
                  <h3 className="font-serif text-base font-black text-[#fff8e7] sm:text-lg">
                    @{scopedCabinet.cabinet.owner}&apos;s Trophy Shelf{' '}
                    <span className="font-sans text-xs font-semibold text-[#f3d485]">
                      ({scopedCabinet.scopeLabel})
                    </span>
                  </h3>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2 font-mono text-[10.5px] text-[#e7d8be]">
                <span className="rounded-full border border-[#f3d485]/40 bg-black/35 px-2.5 py-0.5">
                  <strong className="text-[#f3d485]">{scopedCabinet.trophies.length}</strong>{' '}
                  {scopedCabinet.trophies.length === 1 ? 'trophy' : 'trophies'}
                </span>
                {scopedCabinet.pauliesTrophies.length > 0 ? (
                  <span className="rounded-full border border-[#f3d485]/45 bg-[#f3d485]/15 px-2.5 py-0.5 text-[10px] font-bold text-[#f3d485]">
                    {scopedCabinet.pauliesTrophies.length} Paulie&apos;s
                  </span>
                ) : null}
                {scopedCabinet.seasonStanding ? (
                  <span className="hidden rounded-full border border-white/15 bg-black/30 px-2.5 py-0.5 sm:inline-block">
                    {scopedCabinet.seasonStanding.wins}-{scopedCabinet.seasonStanding.losses} ·{' '}
                    {scopedCabinet.seasonStanding.fpts.toFixed(1)} PF
                  </span>
                ) : null}
              </div>
            </div>

            {/* Deeply Recessed Bookcase Bays */}
            <div className="overflow-hidden rounded-b-2xl border-x-4 border-b-4 border-[#2b170b]">
              {scopedCabinet.trophies.length === 0 ? (
                <div className="cozy-alcove-felt relative px-4 pt-10 pb-8 text-center">
                  {/* Soft warm lamp light over empty wooden shelf */}
                  <div aria-hidden="true" className="cozy-sconce-glow pointer-events-none absolute inset-0" />
                  <div className="relative mx-auto max-w-md">
                    <div className="text-4xl drop-shadow">🪵</div>
                    <div className="mt-2 font-serif text-base font-bold text-[#f8eed7]">
                      Warm Shelf Waiting for Hardware ({scopedCabinet.scopeLabel})
                    </div>
                    <p className="mt-1 text-xs text-[#c7baa0]">
                      @{scopedCabinet.cabinet.owner} has no trophies standing on this shelf for{' '}
                      {scopedCabinet.scopeLabel.toLowerCase()}.
                      {scopedCabinet.isSingleSeason && scopedCabinet.cabinet.totalHardware > 0
                        ? ` Switch the top Season selector to "All Seasons" to see all ${scopedCabinet.cabinet.totalHardware} career troph${scopedCabinet.cabinet.totalHardware === 1 ? 'y' : 'ies'}.`
                        : ''}
                    </p>
                  </div>
                  <div aria-hidden="true" className="cozy-shelf-deck mt-7 h-4 rounded-t-sm" />
                  <div aria-hidden="true" className="cozy-shelf-fascia h-4 rounded-b-sm" />
                </div>
              ) : (
                <div>
                  {scopedCabinet.leagueTrophies.length > 0 ? (
                    <CozyWoodenTrophyBay
                      shelfTitle="League Hardware"
                      shelfKicker="♠ Poker-Baize Showcase"
                      awards={scopedCabinet.leagueTrophies}
                      tone="felt"
                    />
                  ) : null}

                  {scopedCabinet.pauliesTrophies.length > 0 ? (
                    <CozyWoodenTrophyBay
                      shelfTitle="The Paulie's Awards"
                      shelfKicker="♦ Annual Ceremony Collection"
                      awards={scopedCabinet.pauliesTrophies}
                      tone="felt"
                    />
                  ) : null}
                </div>
              )}

              {/* Wall of Shame Recessed Velvet Shelf */}
              {scopedCabinet.shameAwards.length > 0 ? (
                <CozyWoodenTrophyBay
                  shelfTitle="Wall of Shame"
                  shelfKicker="♣ Infamous Clubhouse Keepsakes"
                  awards={scopedCabinet.shameAwards}
                  tone="shame"
                />
              ) : null}
            </div>

            {/* Subtle Carved Bottom Kickplate */}
            <div className="mt-2 flex items-center justify-center gap-2 text-[9px] font-bold tracking-[0.26em] text-[#d9bc82]/65 uppercase">
              <span>♠</span>
              <span>Casa Paulie • Poker &amp; Gridiron Curio</span>
              <span>♦</span>
            </div>
          </div>
        </section>
      ) : null}

      {/* ===================================================================== */}
      {/* EXHIBIT 2: ALL-TIME FRANCHISE DYNASTY HIGH-ROLLER LEDGER              */}
      {/* ===================================================================== */}
      <section
        id="all-time-ledger"
        className="parchment-ledger-card min-w-0 overflow-hidden rounded-3xl border-2 border-[#d6be88]"
      >
        <div className="border-b border-[#e4d5b6] bg-gradient-to-r from-[#faf3e4] via-[#fffdf9] to-[#f8eaec] px-4 py-4 sm:px-6">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <div className="flex items-center gap-2">
                <span className="flex h-7 w-7 items-center justify-center rounded-full border border-[#d6be88] bg-[#fffdf9] font-serif text-sm font-bold text-[#9e1f2e] shadow-2xs">
                  ♠
                </span>
                <h2 className="font-serif text-xl font-black tracking-tight text-[#1c1915]">
                  All-Time Franchise Dynasty Ledger
                </h2>
              </div>
              <p className="mt-0.5 text-xs text-[#645b4e]">
                Career championships, podium finishes, win rates, and cumulative scoring across
                every season · Click any column to sort or any row to open their roster
              </p>
            </div>
            <div className="inline-flex shrink-0 self-center rounded-xl border border-[#d4be90] bg-[#f4ebda] p-0.5 text-xs shadow-inner sm:self-auto">
              <button
                type="button"
                onClick={() => setRecordBasis('overall')}
                className={`rounded-lg px-3 py-1.5 font-semibold transition ${
                  recordBasis === 'overall'
                    ? 'bg-[#9e1f2e] text-white shadow-xs'
                    : 'text-[#645b4e] hover:text-[#1c1915]'
                }`}
              >
                Overall (w/ Median)
              </button>
              <button
                type="button"
                onClick={() => setRecordBasis('h2h')}
                className={`rounded-lg px-3 py-1.5 font-semibold transition ${
                  recordBasis === 'h2h'
                    ? 'bg-[#9e1f2e] text-white shadow-xs'
                    : 'text-[#645b4e] hover:text-[#1c1915]'
                }`}
              >
                H2H Only
              </button>
            </div>
          </div>

          {/* Top-3 All-Time Franchise Legends Podium Strip */}
          {topThreeFranchises.length > 0 ? (
            <div className="mt-4 grid gap-3 md:grid-cols-3">
              {topThreeFranchises.map((f, idx) => {
                const w = recordBasis === 'overall' ? f.wins : f.h2hWins;
                const l = recordBasis === 'overall' ? f.losses : f.h2hLosses;
                const pct = recordBasis === 'overall' ? f.winPct : f.h2hWinPct;
                const medalStyles =
                  idx === 0
                    ? 'brass-plaque border-[#c2912d]'
                    : idx === 1
                      ? 'bg-gradient-to-br from-stone-50 via-[#fffdf9] to-stone-100 border-stone-300'
                      : 'bg-gradient-to-br from-orange-50/70 via-[#fffdf9] to-amber-50/70 border-orange-200';
                const label =
                  idx === 0
                    ? '👑 #1 All-Time Franchise'
                    : idx === 1
                      ? '🥈 #2 All-Time Franchise'
                      : '🥉 #3 All-Time Franchise';
                return (
                  <button
                    key={f.owner}
                    type="button"
                    onClick={() => onSelectTeam(f.owner)}
                    className={`flex items-center justify-between gap-3 rounded-2xl border p-3.5 text-left transition hover:scale-[1.01] hover:shadow-md ${medalStyles}`}
                  >
                    <div className="min-w-0">
                      <div className="text-[10px] font-bold tracking-[0.14em] text-[#7a4f0a] uppercase">
                        {label}
                      </div>
                      <div className="mt-0.5 flex items-center gap-1.5 font-serif text-lg font-black text-[#1c1915]">
                        <span className="truncate">@{f.owner}</span>
                        {f.championships > 0 ? (
                          <span className="text-sm">{'🏆'.repeat(f.championships)}</span>
                        ) : null}
                      </div>
                      <div className="truncate text-[11px] text-[#5e523f]">
                        {f.currentTeamName}
                      </div>
                    </div>
                    <div className="shrink-0 text-right font-mono">
                      <div className="text-base font-black text-[#1c1915]">
                        {w}-{l}
                      </div>
                      <div className="text-[11px] font-bold text-[#146c43]">
                        {pct.toFixed(1)}% Win
                      </div>
                      <div className="text-[10px] text-[#645b4e]">
                        {f.totalPointsFor.toFixed(0)} PF
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          ) : null}
        </div>

        <div className="p-3.5 sm:p-5">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[860px] text-left text-xs">
              <thead>
                <tr className="border-b-2 border-[#e2d3b5] text-[10.5px] uppercase tracking-wider text-[#645b4e]">
                  <th className="py-2.5 pr-2 font-semibold">
                    <SortHeader
                      label="Manager"
                      columnKey="owner"
                      activeKey={allTimeSort.sortKey}
                      direction={allTimeSort.sortDir}
                      onSort={allTimeSort.toggleSort}
                      align="left"
                    />
                  </th>
                  <th className="px-2 py-2.5 font-semibold">
                    <SortHeader
                      label="Titles"
                      columnKey="championships"
                      activeKey={allTimeSort.sortKey}
                      direction={allTimeSort.sortDir}
                      onSort={allTimeSort.toggleSort}
                      align="center"
                    />
                  </th>
                  <th className="px-2 py-2.5 font-semibold">
                    <SortHeader
                      label="Div"
                      title="Regular-season Division Titles"
                      columnKey="divisionTitles"
                      activeKey={allTimeSort.sortKey}
                      direction={allTimeSort.sortDir}
                      onSort={allTimeSort.toggleSort}
                      align="center"
                    />
                  </th>
                  <th className="px-2 py-2.5 font-semibold">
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
                  <th className="px-2 py-2.5 font-semibold">
                    <SortHeader
                      label="Playoffs"
                      columnKey="playoffAppearances"
                      activeKey={allTimeSort.sortKey}
                      direction={allTimeSort.sortDir}
                      onSort={allTimeSort.toggleSort}
                      align="center"
                    />
                  </th>
                  <th className="px-2 py-2.5 font-semibold">
                    <SortHeader
                      label={recordBasis === 'overall' ? 'Record' : 'H2H Rec'}
                      columnKey="wins"
                      activeKey={allTimeSort.sortKey}
                      direction={allTimeSort.sortDir}
                      onSort={allTimeSort.toggleSort}
                    />
                  </th>
                  <th className="px-2 py-2.5 font-semibold">
                    <SortHeader
                      label="Win %"
                      columnKey="winPct"
                      activeKey={allTimeSort.sortKey}
                      direction={allTimeSort.sortDir}
                      onSort={allTimeSort.toggleSort}
                    />
                  </th>
                  <th className="px-2 py-2.5 font-semibold">
                    <SortHeader
                      label="PO Rec"
                      columnKey="playoffWins"
                      activeKey={allTimeSort.sortKey}
                      direction={allTimeSort.sortDir}
                      onSort={allTimeSort.toggleSort}
                    />
                  </th>
                  <th className="px-2 py-2.5 font-semibold">
                    <SortHeader
                      label="Total PF"
                      columnKey="totalPointsFor"
                      activeKey={allTimeSort.sortKey}
                      direction={allTimeSort.sortDir}
                      onSort={allTimeSort.toggleSort}
                    />
                  </th>
                  <th className="px-2 py-2.5 font-semibold">
                    <SortHeader
                      label="PPG"
                      columnKey="avgPpg"
                      activeKey={allTimeSort.sortKey}
                      direction={allTimeSort.sortDir}
                      onSort={allTimeSort.toggleSort}
                    />
                  </th>
                  <th className="px-2 py-2.5 font-semibold">
                    <SortHeader
                      label="Avg Fin"
                      columnKey="avgFinish"
                      activeKey={allTimeSort.sortKey}
                      direction={allTimeSort.sortDir}
                      onSort={allTimeSort.toggleSort}
                    />
                  </th>
                  <th className="py-2.5 pl-2 font-semibold">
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
                {allTimeSort.sortedRows.map((row, idx) => {
                  const w = recordBasis === 'overall' ? row.wins : row.h2hWins;
                  const l = recordBasis === 'overall' ? row.losses : row.h2hLosses;
                  const t = recordBasis === 'overall' ? row.ties : row.h2hTies;
                  const pct = recordBasis === 'overall' ? row.winPct : row.h2hWinPct;
                  const isChamp = row.championships > 0;
                  return (
                    <tr
                      key={row.owner}
                      onClick={() => onSelectTeam(row.owner)}
                      className={`cursor-pointer transition ${
                        isChamp
                          ? 'bg-amber-50/45 hover:bg-amber-50/85'
                          : 'hover:bg-[#faf5ea]'
                      }`}
                    >
                      <td className="py-2.5 pr-2">
                        <div className="flex items-center gap-2.5">
                          <span className="w-4 font-mono text-[10px] font-bold text-[#8c7f6b]">
                            {idx + 1}
                          </span>
                          <span
                            className="h-2.5 w-2.5 shrink-0 rounded-full ring-2 ring-[#fffdf9]"
                            style={{ backgroundColor: colorMap[row.owner] ?? '#9e1f2e' }}
                          />
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 font-semibold text-[#1c1915]">
                              <span className="truncate">{row.owner}</span>
                              {row.championships > 0 ? (
                                <span
                                  title={`${row.championships}× Champion`}
                                  className="text-[11px]"
                                >
                                  {'🏆'.repeat(row.championships)}
                                </span>
                              ) : null}
                              {row.toiletBowls > 0 ? (
                                <span
                                  title={`${row.toiletBowls}× Last Place`}
                                  className="text-[11px]"
                                >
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
                        {row.championships > 0 ? (
                          <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full border border-amber-300 bg-amber-100 px-1.5 text-[11px] font-black text-amber-950">
                            {row.championships}
                          </span>
                        ) : (
                          <span className="text-[#c1b7a5]">0</span>
                        )}
                      </td>
                      <td className="px-2 py-2.5 text-center font-mono font-bold text-[#146c43]">
                        {row.divisionTitles > 0 ? (
                          <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full border border-emerald-300 bg-emerald-50 px-1.5 text-[11px] font-bold text-[#146c43]">
                            {row.divisionTitles}
                          </span>
                        ) : (
                          <span className="text-[#c1b7a5]">0</span>
                        )}
                      </td>
                      <td className="px-2 py-2.5 text-center font-mono font-medium text-[#3b352c]">
                        {row.podiums}
                      </td>
                      <td className="px-2 py-2.5 text-center font-mono text-[#3b352c]">
                        {row.playoffAppearances}/{row.seasonsPlayed}
                      </td>
                      <td className="px-2 py-2.5 text-right font-mono font-semibold text-[#1c1915]">
                        {w}-{l}
                        {t > 0 ? `-${t}` : ''}
                      </td>
                      <td className="px-2 py-2.5 text-right">
                        <div className="ml-auto flex w-20 flex-col items-end gap-1">
                          <span
                            className={`font-mono font-bold ${
                              pct >= 55
                                ? 'text-[#146c43]'
                                : pct < 45
                                  ? 'text-[#a61c2b]'
                                  : 'text-[#3b352c]'
                            }`}
                          >
                            {pct.toFixed(1)}%
                          </span>
                          <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#ece3d1]">
                            <div
                              className={`h-full rounded-full ${
                                pct >= 55
                                  ? 'bg-[#146c43]'
                                  : pct < 45
                                    ? 'bg-[#a61c2b]'
                                    : 'bg-[#b89242]'
                              }`}
                              style={{ width: `${Math.max(4, Math.min(100, pct))}%` }}
                            />
                          </div>
                        </div>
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
                      <td className="py-2.5 pl-2 text-right font-mono font-semibold text-[#146c43]">
                        {row.highestWeek.toFixed(2)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {/* ===================================================================== */}
      {/* EXHIBIT 3: SEASON YEARBOOK & CASINO-FELT TOURNAMENT BRACKET ARENA     */}
      {/* ===================================================================== */}
      {activeSeasonSummary ? (
        <section
          id="yearbook-arena"
          className="parchment-ledger-card min-w-0 overflow-hidden rounded-3xl border-2 border-[#d6be88]"
        >
          {/* Header & Centered Mobile Controls */}
          <div className="border-b border-[#e4d5b6] bg-gradient-to-r from-[#f8f0df] via-[#fffdf9] to-[#f4efe4] px-4 py-4 sm:px-6">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <div className="flex items-center gap-2">
                  <span className="flex h-7 w-7 items-center justify-center rounded-full border border-[#d6be88] bg-[#fffdf9] text-sm shadow-2xs">
                    🏆
                  </span>
                  <h2 className="font-serif text-xl font-black tracking-tight text-[#1c1915]">
                    {activeSeasonSummary.season} Season Yearbook &amp; Tournament Felt
                  </h2>
                </div>
                <p className="mt-0.5 text-xs text-[#645b4e]">
                  Official season ledger, playoff cutline, lineup efficiency, and interactive
                  postseason bracket
                </p>
              </div>

              <div className="flex flex-wrap items-center justify-center gap-2 sm:justify-end">
                {selectedSeason === 'all' && leagueHistory.seasons.length > 1 ? (
                  <div className="inline-flex rounded-xl border border-[#d4be90] bg-[#f4ebda] p-0.5 text-xs">
                    {leagueHistory.seasons.map((s) => (
                      <button
                        key={s.season}
                        type="button"
                        onClick={() => setPickedYearbookSeason(s.season)}
                        className={`rounded-lg px-3 py-1 font-semibold transition ${
                          activeSeasonSummary.season === s.season
                            ? 'bg-[#1c1915] text-[#f3d485] shadow-xs'
                            : 'text-[#645b4e] hover:text-[#1c1915]'
                        }`}
                      >
                        {s.season}
                      </button>
                    ))}
                  </div>
                ) : null}

                <div className="inline-flex rounded-xl border border-[#d4be90] bg-[#f4ebda] p-0.5 text-xs">
                  <button
                    type="button"
                    onClick={() => setBracketTab('winners')}
                    className={`rounded-lg px-3 py-1 font-semibold transition ${
                      bracketTab === 'winners'
                        ? 'bg-[#9e1f2e] text-white shadow-xs'
                        : 'text-[#645b4e] hover:text-[#1c1915]'
                    }`}
                  >
                    🏆 Playoffs
                  </button>
                  <button
                    type="button"
                    onClick={() => setBracketTab('losers')}
                    className={`rounded-lg px-3 py-1 font-semibold transition ${
                      bracketTab === 'losers'
                        ? 'bg-[#9e1f2e] text-white shadow-xs'
                        : 'text-[#645b4e] hover:text-[#1c1915]'
                    }`}
                  >
                    🚽 Toilet Bowl
                  </button>
                </div>
              </div>
            </div>

            {/* Season Superlative Collector Stamps */}
            {seasonSuperlatives ? (
              <div className="mt-4 grid grid-cols-2 gap-2.5 lg:grid-cols-4">
                <YearbookStamp
                  label={activeSeasonSummary.champion ? 'Champion' : '#1 Playoff Seed'}
                  owner={
                    activeSeasonSummary.champion?.owner ??
                    activeSeasonSummary.standings[0]?.owner ??
                    '—'
                  }
                  value={
                    activeSeasonSummary.champion
                      ? `${activeSeasonSummary.champion.wins}-${activeSeasonSummary.champion.losses}`
                      : `${activeSeasonSummary.standings[0]?.wins ?? 0}-${activeSeasonSummary.standings[0]?.losses ?? 0}`
                  }
                  accent="border-amber-300 bg-amber-50/75 text-amber-950"
                />
                <YearbookStamp
                  label="Scoring King (PF)"
                  owner={activeSeasonSummary.pointsLeader?.owner ?? '—'}
                  value={`${activeSeasonSummary.pointsLeader?.fpts.toFixed(1) ?? '0.0'} pts`}
                  accent="border-emerald-300 bg-emerald-50/70 text-[#146c43]"
                />
                <YearbookStamp
                  label="Sharpest GM (Eff %)"
                  owner={seasonSuperlatives.topEff?.owner ?? '—'}
                  value={
                    seasonSuperlatives.topEff?.efficiencyPct != null
                      ? `${seasonSuperlatives.topEff.efficiencyPct.toFixed(1)}%`
                      : '—'
                  }
                  accent="border-sky-300 bg-sky-50/70 text-sky-900"
                />
                <YearbookStamp
                  label="Best H2H Mark"
                  owner={seasonSuperlatives.bestH2H?.owner ?? '—'}
                  value={
                    seasonSuperlatives.bestH2H
                      ? `${seasonSuperlatives.bestH2H.h2hWins}-${seasonSuperlatives.bestH2H.h2hLosses}`
                      : '—'
                  }
                  accent="border-rose-300 bg-rose-50/70 text-[#9e1f2e]"
                />
              </div>
            ) : null}

            {/* Division Champions Strip for this Season */}
            {activeSeasonSummary.divisionWinners.length > 0 ? (
              <div className="mt-3 grid gap-2 sm:grid-cols-3">
                {activeSeasonSummary.divisionWinners.map((dw) => (
                  <button
                    key={dw.divisionId}
                    type="button"
                    onClick={() => onSelectTeam(dw.owner)}
                    className="flex items-center justify-between gap-2 rounded-xl border border-[#d6be88] bg-gradient-to-r from-[#fffdf9] to-[#f4efe2] px-3 py-2 text-left text-xs transition hover:border-[#b89b67] hover:shadow-xs"
                  >
                    <div className="min-w-0">
                      <div className="truncate text-[9.5px] font-bold tracking-wider text-[#855a10] uppercase">
                        👑 {dw.divisionName}
                      </div>
                      <div className="truncate font-serif text-sm font-black text-[#1c1915]">
                        @{dw.owner}
                      </div>
                    </div>
                    <div className="shrink-0 text-right font-mono text-[11px]">
                      <div className="font-bold text-[#146c43]">
                        {dw.wins}-{dw.losses}
                      </div>
                      <div className="text-[10px] text-[#787062]">{dw.fpts.toFixed(0)} PF</div>
                    </div>
                  </button>
                ))}
              </div>
            ) : null}
          </div>

          <div className="space-y-6 p-3.5 sm:p-5">
            {/* FULL-WIDTH CASINO-FELT TOURNAMENT BRACKET TREE */}
            <div className="min-w-0">
              <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-xs font-bold tracking-[0.14em] text-[#5e523f] uppercase">
                  {bracketTab === 'winners'
                    ? `${activeSeasonSummary.season} Championship Tournament Bracket`
                    : `${activeSeasonSummary.season} Toilet Bowl Consolation Bracket`}
                </h3>
                <span className="font-mono text-[10px] text-[#787062]">
                  Weeks {activeSeasonSummary.playoffWeekStart}–
                  {activeSeasonSummary.playoffWeekStart + 2} · Scroll horizontally on mobile
                </span>
              </div>

              <div className="velvet-felt-vault ornate-gilt-frame rounded-2xl border-2 border-[#d4a84f]/70 p-3.5 sm:p-5">
                {activeBrackets.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-[#f3d485]/35 bg-black/20 p-10 text-center text-xs text-[#e3d9c6]">
                    No bracket matchups recorded for this season yet.
                  </div>
                ) : (
                  <TournamentBracketTree
                    matches={activeBrackets}
                    bracketType={bracketTab}
                    playoffWeekStart={activeSeasonSummary.playoffWeekStart}
                    standings={activeSeasonSummary.standings}
                    onSelectTeam={onSelectTeam}
                  />
                )}
              </div>
            </div>

            {/* Season Final Standings Table with Playoff Cutline */}
            <div className="min-w-0">
              <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-xs font-bold tracking-[0.14em] text-[#5e523f] uppercase">
                  {activeSeasonSummary.isComplete ? 'Official Final Standings' : 'Current Standings'}
                </h3>
                <span className="text-[10px] font-medium text-[#787062]">
                  Top 6 → Championship Bracket · Dashed line = Playoff Cutline
                </span>
              </div>
              <div className="overflow-x-auto rounded-2xl border border-[#decba7] bg-[#faf6ee]/80 shadow-inner">
                <table className="w-full min-w-[600px] text-left text-xs">
                  <thead>
                    <tr className="border-b border-[#e2d3b5] bg-[#f3ead8] text-[10px] font-bold uppercase text-[#5e523f]">
                      <th className="px-3 py-2.5">Finish</th>
                      <th className="px-2 py-2.5">Seed</th>
                      <th className="px-2 py-2.5">Franchise</th>
                      <th className="px-2 py-2.5 text-right">Overall</th>
                      <th className="px-2 py-2.5 text-right">H2H</th>
                      <th className="px-2 py-2.5 text-right">PF</th>
                      <th className="px-2 py-2.5 text-right">PA</th>
                      <th className="px-3 py-2.5 text-right" title="Actual PF / Max PF">
                        Eff %
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#ece3d1]">
                    {activeSeasonSummary.standings.map((r, idx) => {
                      const badge = formatRankBadge(
                        r.finalRank ?? r.seed,
                        activeSeasonSummary.standings.length
                      );
                      const showCutline = idx === 6;
                      return (
                        <tr
                          key={r.rosterId}
                          onClick={() => onSelectTeam(r.owner)}
                          className={`cursor-pointer transition hover:bg-[#f2e8d4] ${
                            showCutline ? 'border-t-2 border-dashed border-[#9e1f2e]/60' : ''
                          } ${r.finalRank === 1 ? 'bg-amber-50/70' : ''}`}
                        >
                          <td className="px-3 py-2 whitespace-nowrap">
                            <span
                              className={`inline-block rounded-md border px-1.5 py-0.5 font-mono text-[10px] ${badge.className}`}
                            >
                              {r.finalRank ? badge.label : `#${r.seed}`}
                            </span>
                          </td>
                          <td className="px-2 py-2 font-mono text-[11px] font-semibold text-[#787062]">
                            #{r.seed}
                          </td>
                          <td className="px-2 py-2">
                            <div className="font-semibold text-[#1c1915]">{r.teamName}</div>
                            <div className="text-[10px] text-[#787062]">@{r.owner}</div>
                          </td>
                          <td className="px-2 py-2 text-right font-mono font-semibold whitespace-nowrap text-[#1c1915]">
                            {r.wins}-{r.losses}
                          </td>
                          <td className="px-2 py-2 text-right font-mono whitespace-nowrap text-[#645b4e]">
                            {r.h2hWins + r.h2hLosses > 0 ? `${r.h2hWins}-${r.h2hLosses}` : '—'}
                          </td>
                          <td className="px-2 py-2 text-right font-mono font-medium text-[#1c1915]">
                            {r.fpts.toFixed(1)}
                          </td>
                          <td className="px-2 py-2 text-right font-mono text-[#645b4e]">
                            {r.fptsAgainst.toFixed(1)}
                          </td>
                          <td className="px-3 py-2 text-right font-mono text-[#645b4e]">
                            {r.efficiencyPct !== null ? `${r.efficiencyPct.toFixed(1)}%` : '—'}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </section>
      ) : null}

      {/* ===================================================================== */}
      {/* EXHIBIT 4: THE HEAD-TO-HEAD RIVALRY COLOSSEUM                         */}
      {/* ===================================================================== */}
      <section
        id="rivalry-colosseum"
        className="parchment-ledger-card min-w-0 overflow-hidden rounded-3xl border-2 border-[#d6be88]"
      >
        <div className="border-b border-[#e4d5b6] bg-gradient-to-r from-[#f8eaec] via-[#fffdf9] to-[#faf3e4] px-4 py-4 sm:px-6">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <div className="flex items-center gap-2">
                <span className="flex h-7 w-7 items-center justify-center rounded-full border border-[#9e1f2e]/30 bg-[#fdf2f4] shadow-2xs">
                  <Swords className="h-4 w-4 text-[#9e1f2e]" />
                </span>
                <h2 className="font-serif text-xl font-black tracking-tight text-[#1c1915]">
                  Head-to-Head Rivalry Colosseum
                </h2>
              </div>
              <p className="mt-0.5 text-xs text-[#645b4e]">
                All-time blood feuds across every franchise · Click any manager row or cell to
                open the matchup dossier
              </p>
            </div>

            <div className="flex flex-wrap items-center justify-center gap-2 sm:justify-end">
              <select
                aria-label="Spotlight rivalries for manager"
                value={activeRivalryOwner}
                onChange={(e) => {
                  setRivalryOwner(e.target.value);
                  setInspectedOpponent(null);
                }}
                className="max-w-full rounded-xl border border-[#d4be90] bg-[#fffdf9] px-3 py-1.5 text-xs font-bold text-[#1c1915] shadow-2xs focus:border-[#9e1f2e] focus:outline-none"
              >
                {leagueHistory.h2hOwners.map((o) => (
                  <option key={o} value={o}>
                    Spotlight: @{o}
                  </option>
                ))}
              </select>
              <div className="inline-flex rounded-xl border border-[#d4be90] bg-[#f4ebda] p-0.5 text-xs">
                <button
                  type="button"
                  onClick={() => setH2HScope('all')}
                  className={`rounded-lg px-2.5 py-1 font-semibold transition ${
                    h2hScope === 'all'
                      ? 'bg-[#1c1915] text-[#f3d485] shadow-xs'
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
                      ? 'bg-[#1c1915] text-[#f3d485] shadow-xs'
                      : 'text-[#645b4e] hover:text-[#1c1915]'
                  }`}
                >
                  Regular Only
                </button>
              </div>
            </div>
          </div>

          {/* Tale of the Tape Showdown Fight Cards */}
          {rivalryHighlights ? (
            <div className="mt-4 grid gap-3.5 md:grid-cols-2">
              <ShowdownFightCard
                kicker="Dominates · Favorite Target"
                owner={activeRivalryOwner}
                opponent={rivalryHighlights.best.opponent}
                wins={rivalryHighlights.best.w}
                losses={rivalryHighlights.best.l}
                pointsFor={rivalryHighlights.best.pointsFor}
                pointsAgainst={rivalryHighlights.best.pointsAgainst}
                variant="emerald"
              />
              <ShowdownFightCard
                kicker="Blood Nemesis · Toughest Foe"
                owner={activeRivalryOwner}
                opponent={rivalryHighlights.worst.opponent}
                wins={rivalryHighlights.worst.w}
                losses={rivalryHighlights.worst.l}
                pointsFor={rivalryHighlights.worst.pointsFor}
                pointsAgainst={rivalryHighlights.worst.pointsAgainst}
                variant="chianti"
              />
            </div>
          ) : null}
        </div>

        <div className="p-3.5 sm:p-5">
          {/* Interactive Clicked-Cell Dossier Banner */}
          {inspectedMatchupCell ? (
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border-2 border-[#d4a84f] bg-gradient-to-r from-[#fffaf0] via-[#fffdf9] to-[#fdf2f4] px-4 py-3 text-xs shadow-sm">
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-full bg-[#1c1915] px-2.5 py-0.5 text-[10px] font-bold tracking-wider text-[#f3d485] uppercase">
                  Matchup Dossier
                </span>
                <span className="font-serif text-base font-black text-[#1c1915]">
                  @{inspectedMatchupCell.owner} vs. @{inspectedMatchupCell.opponent}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-4 font-mono text-xs">
                <span>
                  All-Time:{' '}
                  <strong className="text-[#1c1915]">
                    {inspectedMatchupCell.wins}-{inspectedMatchupCell.losses}
                    {inspectedMatchupCell.ties > 0 ? `-${inspectedMatchupCell.ties}` : ''}
                  </strong>
                </span>
                {inspectedMatchupCell.playoffWins + inspectedMatchupCell.playoffLosses > 0 ? (
                  <span>
                    Playoffs:{' '}
                    <strong className="text-[#9e1f2e]">
                      {inspectedMatchupCell.playoffWins}-{inspectedMatchupCell.playoffLosses}
                    </strong>
                  </span>
                ) : null}
                <span>
                  Pts:{' '}
                  <strong className="text-[#146c43]">
                    {inspectedMatchupCell.pointsFor.toFixed(1)}
                  </strong>{' '}
                  –{' '}
                  <strong className="text-[#a61c2b]">
                    {inspectedMatchupCell.pointsAgainst.toFixed(1)}
                  </strong>
                </span>
                <button
                  type="button"
                  onClick={() => setInspectedOpponent(null)}
                  className="rounded-md border border-[#d6be88] bg-[#fffdf9] px-2 py-0.5 font-sans text-[11px] font-semibold text-[#645b4e] hover:text-[#1c1915]"
                >
                  Clear
                </button>
              </div>
            </div>
          ) : null}

          <div className="overflow-x-auto">
            <table className="w-full min-w-[780px] border-separate border-spacing-1 text-center text-[11px]">
              <thead>
                <tr>
                  <th className="sticky left-0 z-10 rounded-md bg-[#f3ead8] px-2.5 py-2 text-left text-[10px] font-bold tracking-wider text-[#5e523f] uppercase">
                    vs.
                  </th>
                  {leagueHistory.h2hOwners.map((opp) => {
                    const isColActive = opp === inspectedOpponent;
                    return (
                      <th
                        key={opp}
                        title={opp}
                        className={`max-w-[68px] truncate rounded-md px-1 py-2 font-bold ${
                          isColActive
                            ? 'bg-[#9e1f2e] text-white'
                            : 'bg-[#f8f3e9] text-[#473f33]'
                        }`}
                      >
                        {opp.slice(0, 7)}
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody>
                {leagueHistory.h2hOwners.map((owner) => {
                  const isHighlightedRow = owner === activeRivalryOwner;
                  return (
                    <tr key={owner}>
                      <td
                        onClick={() => {
                          setRivalryOwner(owner);
                          setInspectedOpponent(null);
                        }}
                        className={`sticky left-0 z-10 cursor-pointer rounded-md px-2.5 py-1.5 text-left font-bold whitespace-nowrap transition ${
                          isHighlightedRow
                            ? 'bg-[#1c1915] text-[#f3d485] shadow-xs'
                            : 'bg-[#fffdf9] text-[#1c1915] hover:bg-[#f4ebda]'
                        }`}
                      >
                        {owner}
                      </td>
                      {leagueHistory.h2hOwners.map((opp) => {
                        if (owner === opp) {
                          return (
                            <td
                              key={opp}
                              className="rounded-md bg-[#ede3d0] px-1 py-1.5 font-serif text-xs text-[#b2a48c]"
                            >
                              ♠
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
                        const diff = w - l;

                        const tone =
                          games === 0
                            ? 'bg-[#faf6ee] text-[#b5aa98]'
                            : diff >= 2
                              ? 'bg-[#146c43] text-white font-bold shadow-2xs'
                              : diff > 0
                                ? 'bg-emerald-100/90 text-[#146c43] font-bold border border-emerald-300/70'
                                : diff <= -2
                                  ? 'bg-[#9e1f2e] text-white font-bold shadow-2xs'
                                  : diff < 0
                                    ? 'bg-rose-100/90 text-[#9e1f2e] font-bold border border-rose-300/70'
                                    : 'bg-amber-50 text-[#6e5624] font-semibold border border-[#e2d1ae]';

                        const isSelectedCell =
                          owner === activeRivalryOwner && opp === inspectedOpponent;

                        return (
                          <td
                            key={opp}
                            onClick={() => {
                              setRivalryOwner(owner);
                              setInspectedOpponent(opp);
                            }}
                            title={
                              cell && games > 0
                                ? `${owner} vs ${opp}: ${w}-${l} (${cell.pointsFor.toFixed(1)} – ${cell.pointsAgainst.toFixed(1)} pts)`
                                : `${owner} vs ${opp}: no matchups yet`
                            }
                            className={`cursor-pointer rounded-md px-1 py-1.5 font-mono transition hover:scale-105 ${tone} ${
                              isSelectedCell
                                ? 'ring-2 ring-[#1c1915] ring-offset-1'
                                : isHighlightedRow
                                  ? 'ring-1 ring-[#d4a84f]/70'
                                  : ''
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
        </div>
      </section>

      {/* ===================================================================== */}
      {/* EXHIBIT 5: THE ILLUMINATED BACKROOM RECORD BOOK & TOP 10 SCORES       */}
      {/* ===================================================================== */}
      <section
        id="record-book"
        className="espresso-record-vault relative min-w-0 overflow-hidden rounded-3xl border-2 border-[#d4a84f]/75 p-4 text-[#fffdf9] shadow-xl shadow-[#1c1915]/20 sm:p-6"
      >
        <div className="mb-6 text-center">
          <div className="inline-flex items-center gap-2 rounded-full border border-[#f3d485]/40 bg-white/5 px-3.5 py-1 text-[10px] font-bold tracking-[0.2em] text-[#f3d485] uppercase">
            <Award className="h-3.5 w-3.5" />
            <span>Immortals &amp; Infamy</span>
          </div>
          <h2 className="gold-foil-text mt-2 font-serif text-2xl font-black tracking-tight sm:text-4xl">
            The Backroom Record Book
          </h2>
          <p className="mt-1 text-xs text-[#d6c9b4]">
            The 10 greatest single-week explosions of all time — with full starting lineups — plus
            historic duds, blowouts, heartstoppers, shootouts, and streaks
          </p>
        </div>

        {/* GRAND CENTERPIECE: TOP 10 SINGLE-WEEK SCORES OF ALL TIME */}
        {topTenScores.length > 0 ? (
          <div
            id="top-10-scores"
            className="mb-7 rounded-2xl border-2 border-[#d4a84f]/70 bg-gradient-to-b from-[#292017]/95 via-[#1e1711]/95 to-[#16100b]/95 p-3.5 shadow-xl shadow-black/35 sm:p-5"
          >
            <div className="mb-4 flex flex-col gap-3 border-b border-[#f3d485]/25 pb-4 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="wax-seal inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-[#f3d485]/70 text-sm">
                    🔥
                  </span>
                  <div>
                    <div className="text-[10px] font-bold tracking-[0.2em] text-[#f3d485] uppercase">
                      All-Time Scoring Pantheon
                    </div>
                    <h3 className="gold-foil-text font-serif text-xl font-black sm:text-2xl">
                      Top {topTenScores.length} Single-Week Scores of All Time
                    </h3>
                  </div>
                </div>
                <p className="mt-1 text-xs text-[#d6c9b4]">
                  Click any entry to reveal the exact starting team and individual player points
                  that powered the explosion
                </p>
              </div>

              <button
                type="button"
                onClick={toggleExpandAllTopScores}
                className="inline-flex shrink-0 items-center gap-1.5 self-center rounded-xl border border-[#f3d485]/50 bg-[#f3d485]/12 px-3.5 py-2 text-xs font-bold text-[#f3d485] transition hover:border-[#f3d485] hover:bg-[#f3d485]/20 hover:text-white sm:self-auto"
              >
                <Users className="h-3.5 w-3.5" />
                <span>
                  {allTopScoresExpanded
                    ? 'Hide All Lineups'
                    : `Show All ${topTenScores.length} Lineups`}
                </span>
              </button>
            </div>

            {/* #1 – #10 RANKED COUNTDOWN LIST */}
            <div className="space-y-2.5">
              {topTenScores.map((entry, idx) => {
                const rank = idx + 1;
                return (
                  <TopScoreMonumentCard
                    key={`${entry.leagueId}-${entry.season}-${entry.week}-${entry.rosterId}-${rank}`}
                    entry={entry}
                    rank={rank}
                    isExpanded={expandedTopScores.has(idx)}
                    onToggle={() => toggleTopScoreExpanded(idx)}
                    onSelectTeam={onSelectTeam}
                    colorMap={colorMap}
                    featured={rank === 1}
                    variant="high"
                  />
                );
              })}
            </div>
          </div>
        ) : null}

        {/* HALL OF SHAME CENTERPIECE: BOTTOM 10 SINGLE-WEEK SCORES OF ALL TIME */}
        {bottomTenScores.length > 0 ? (
          <div
            id="bottom-10-scores"
            className="mb-7 rounded-2xl border-2 border-[#a61c2b]/75 bg-gradient-to-b from-[#2b1015]/95 via-[#1f0c10]/95 to-[#16080b]/95 p-3.5 shadow-xl shadow-black/40 sm:p-5"
          >
            <div className="mb-4 flex flex-col gap-3 border-b border-rose-300/20 pb-4 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="wax-seal inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-rose-300/60 text-sm">
                    💀
                  </span>
                  <div>
                    <div className="text-[10px] font-bold tracking-[0.2em] text-rose-300 uppercase">
                      All-Time Hall of Shame
                    </div>
                    <h3 className="font-serif text-xl font-black text-[#fff5f6] sm:text-2xl">
                      Lowest {bottomTenScores.length} Single-Week Scores of All Time
                    </h3>
                  </div>
                </div>
                <p className="mt-1 text-xs text-rose-100/80">
                  Click any catastrophe to inspect the exact starting lineup, goose eggs, and
                  individual player duds
                </p>
              </div>

              <button
                type="button"
                onClick={toggleExpandAllLowScores}
                className="inline-flex shrink-0 items-center gap-1.5 self-center rounded-xl border border-rose-300/45 bg-rose-500/15 px-3.5 py-2 text-xs font-bold text-rose-100 transition hover:border-rose-200 hover:bg-rose-500/25 hover:text-white sm:self-auto"
              >
                <Users className="h-3.5 w-3.5" />
                <span>
                  {allLowScoresExpanded
                    ? 'Hide All Lineups'
                    : `Show All ${bottomTenScores.length} Lineups`}
                </span>
              </button>
            </div>

            {/* #1 – #10 HALL OF SHAME RANKED LIST */}
            <div className="space-y-2.5">
              {bottomTenScores.map((entry, idx) => {
                const rank = idx + 1;
                return (
                  <TopScoreMonumentCard
                    key={`low-${entry.leagueId}-${entry.season}-${entry.week}-${entry.rosterId}-${rank}`}
                    entry={entry}
                    rank={rank}
                    isExpanded={expandedLowScores.has(idx)}
                    onToggle={() => toggleLowScoreExpanded(idx)}
                    onSelectTeam={onSelectTeam}
                    colorMap={colorMap}
                    featured={rank === 1}
                    variant="low"
                  />
                );
              })}
            </div>
          </div>
        ) : null}

        {/* BALANCED 3x2 RECORD PLAQUES GRID */}
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          <RecordPlaqueCard
            title="Biggest Blowouts"
            icon={<Zap className="h-4 w-4 text-[#b45309]" />}
            entries={leagueHistory.records.biggestBlowouts}
            valueFormatter={(e) => `+${(e.margin ?? 0).toFixed(2)}`}
            valueSuffix="margin"
            heroTone="brass"
            heroLabel="💥 #1 Beatdown"
            valueClass="text-[#b45309]"
            subFormatter={(e) =>
              `${e.points.toFixed(1)}–${e.opponentPoints?.toFixed(1)} over @${e.opponentOwner}`
            }
          />
          <RecordPlaqueCard
            title="Closest Nail-Biters"
            icon={<ShieldAlert className="h-4 w-4 text-[#9e1f2e]" />}
            entries={leagueHistory.records.closestGames}
            valueFormatter={(e) => `+${(e.margin ?? 0).toFixed(2)}`}
            valueSuffix="margin"
            heroTone="crimson"
            heroLabel="⚡ #1 Heartstopper"
            valueClass="text-[#9e1f2e]"
            subFormatter={(e) =>
              `${e.points.toFixed(2)}–${e.opponentPoints?.toFixed(2)} over @${e.opponentOwner}`
            }
          />
          <RecordPlaqueCard
            title="Highest-Scoring Shootouts"
            icon={<Sparkles className="h-4 w-4 text-sky-700" />}
            entries={leagueHistory.records.highestShootouts}
            valueFormatter={(e) => `${(e.combinedPoints ?? 0).toFixed(1)}`}
            valueSuffix="total"
            heroTone="brass"
            heroLabel="🔥 #1 Instant Classic"
            valueClass="text-sky-700"
            subFormatter={(e) =>
              `@${e.owner} (${e.points.toFixed(1)}) def. @${e.opponentOwner} (${e.opponentPoints?.toFixed(1)})`
            }
          />

          {/* Longest Win Streaks Plaque */}
          <div className="flex min-w-0 flex-col rounded-2xl border border-[#d4a84f]/50 bg-[#fffdf9] p-3.5 text-[#1c1915] shadow-md">
            <div className="mb-2.5 flex items-center justify-between gap-2 border-b border-[#e6dcc8] pb-2">
              <div className="flex items-center gap-2">
                <Crown className="h-4 w-4 text-[#a6761b]" />
                <h3 className="font-serif text-sm font-black text-[#1c1915]">
                  Longest H2H Win Streaks
                </h3>
              </div>
              <span className="font-mono text-[10px] font-bold text-[#8c7b62] uppercase">
                Top 6
              </span>
            </div>

            {leagueHistory.records.longestWinStreaks[0] ? (
              <div className="brass-plaque mb-2.5 rounded-xl border border-[#b8821d] px-3 py-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-[9.5px] font-black tracking-[0.16em] text-[#7a4f0a] uppercase">
                      👑 All-Time Record Holder
                    </div>
                    <div className="truncate font-serif text-base font-black text-[#1c1915]">
                      @{leagueHistory.records.longestWinStreaks[0].owner}
                    </div>
                    <div className="truncate text-[10px] font-semibold text-[#5a4217]">
                      {leagueHistory.records.longestWinStreaks[0].startLabel} →{' '}
                      {leagueHistory.records.longestWinStreaks[0].endLabel}
                    </div>
                  </div>
                  <div className="shrink-0 text-right font-mono">
                    <div className="text-xl font-black text-[#146c43]">
                      {leagueHistory.records.longestWinStreaks[0].streak}W
                    </div>
                    <div className="text-[9px] font-bold tracking-wider text-[#5a4217] uppercase">
                      straight
                    </div>
                  </div>
                </div>
              </div>
            ) : null}

            <div className="space-y-1.5">
              {leagueHistory.records.longestWinStreaks.slice(1).map((st, idx) => (
                <div
                  key={`${st.owner}-${idx}`}
                  className="flex items-center justify-between gap-2 rounded-lg border border-[#e6dcc8] bg-[#faf6ee] px-2.5 py-1.5 text-xs"
                >
                  <div className="min-w-0">
                    <div className="truncate font-semibold text-[#1c1915]">
                      #{idx + 2} @{st.owner}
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

          {/* Highest Single-Season Scoring Monuments Plaque (completes 3x2 symmetry) */}
          <div className="flex min-w-0 flex-col rounded-2xl border border-[#d4a84f]/50 bg-[#fffdf9] p-3.5 text-[#1c1915] shadow-md">
            <div className="mb-2.5 flex items-center justify-between gap-2 border-b border-[#e6dcc8] pb-2">
              <div className="flex items-center gap-2">
                <Trophy className="h-4 w-4 text-[#a6761b]" />
                <h3 className="font-serif text-sm font-black text-[#1c1915]">
                  Highest Single-Season PF
                </h3>
              </div>
              <span className="font-mono text-[10px] font-bold text-[#8c7b62] uppercase">
                Top {leagueHistory.records.highestSeasonPf.length}
              </span>
            </div>

            {leagueHistory.records.highestSeasonPf[0] ? (
              <div className="brass-plaque mb-2.5 rounded-xl border border-[#b8821d] px-3 py-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-[9.5px] font-black tracking-[0.16em] text-[#7a4f0a] uppercase">
                      🏆 #1 Scoring Season
                    </div>
                    <div className="truncate font-serif text-base font-black text-[#1c1915]">
                      @{leagueHistory.records.highestSeasonPf[0].owner}{' '}
                      <span className="font-sans text-[10px] font-semibold text-[#5a4217]">
                        · {leagueHistory.records.highestSeasonPf[0].season}
                      </span>
                    </div>
                    <div className="truncate text-[10px] font-semibold text-[#5a4217]">
                      {leagueHistory.records.highestSeasonPf[0].teamName} (
                      {leagueHistory.records.highestSeasonPf[0].wins}-
                      {leagueHistory.records.highestSeasonPf[0].losses})
                    </div>
                  </div>
                  <div className="shrink-0 text-right font-mono">
                    <div className="text-lg font-black text-[#8b1726]">
                      {leagueHistory.records.highestSeasonPf[0].fpts.toFixed(1)}
                    </div>
                    <div className="text-[9px] font-bold tracking-wider text-[#5a4217] uppercase">
                      season pf
                    </div>
                  </div>
                </div>
              </div>
            ) : null}

            <div className="space-y-1.5">
              {leagueHistory.records.highestSeasonPf.slice(1).map((sp, idx) => (
                <div
                  key={`${sp.season}-${sp.owner}-${idx}`}
                  className="flex items-center justify-between gap-2 rounded-lg border border-[#e6dcc8] bg-[#faf6ee] px-2.5 py-1.5 text-xs"
                >
                  <div className="min-w-0">
                    <div className="truncate font-semibold text-[#1c1915]">
                      #{idx + 2} @{sp.owner}{' '}
                      <span className="font-normal text-[#787062]">· {sp.season}</span>
                    </div>
                    <div className="truncate text-[10px] text-[#787062]">
                      {sp.teamName} ({sp.wins}-{sp.losses})
                    </div>
                  </div>
                  <span className="shrink-0 font-mono text-xs font-bold text-[#146c43]">
                    {sp.fpts.toFixed(1)}
                  </span>
                </div>
              ))}
            </div>
          </div>

          {/* Lowest Single-Season PF Plaque (completes 3x2 symmetry) */}
          <div className="flex min-w-0 flex-col rounded-2xl border border-[#d4a84f]/50 bg-[#fffdf9] p-3.5 text-[#1c1915] shadow-md">
            <div className="mb-2.5 flex items-center justify-between gap-2 border-b border-[#e6dcc8] pb-2">
              <div className="flex items-center gap-2">
                <TrendingDown className="h-4 w-4 text-[#a61c2b]" />
                <h3 className="font-serif text-sm font-black text-[#1c1915]">
                  Lowest Single-Season PF
                </h3>
              </div>
              <span className="font-mono text-[10px] font-bold text-[#8c7b62] uppercase">
                Bottom {leagueHistory.records.lowestSeasonPf.length}
              </span>
            </div>

            {leagueHistory.records.lowestSeasonPf[0] ? (
              <div className="chianti-velvet-banner mb-2.5 rounded-xl border border-[#f3d485]/60 px-3 py-2.5 text-[#fffdf9]">
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-[9.5px] font-black tracking-[0.16em] text-[#f3d485] uppercase">
                      🚽 #1 Coldest Season
                    </div>
                    <div className="truncate font-serif text-base font-black">
                      @{leagueHistory.records.lowestSeasonPf[0].owner}{' '}
                      <span className="font-sans text-[10px] font-semibold text-[#f3d485]/85">
                        · {leagueHistory.records.lowestSeasonPf[0].season}
                      </span>
                    </div>
                    <div className="truncate text-[10px] text-[#f0d9dc]">
                      {leagueHistory.records.lowestSeasonPf[0].teamName} (
                      {leagueHistory.records.lowestSeasonPf[0].wins}-
                      {leagueHistory.records.lowestSeasonPf[0].losses})
                    </div>
                  </div>
                  <div className="shrink-0 text-right font-mono">
                    <div className="text-lg font-black text-[#f3d485]">
                      {leagueHistory.records.lowestSeasonPf[0].fpts.toFixed(1)}
                    </div>
                    <div className="text-[9px] font-bold tracking-wider text-[#f0d9dc] uppercase">
                      season pf
                    </div>
                  </div>
                </div>
              </div>
            ) : null}

            <div className="space-y-1.5">
              {leagueHistory.records.lowestSeasonPf.slice(1).map((sp, idx) => (
                <div
                  key={`low-pf-${sp.season}-${sp.owner}-${idx}`}
                  className="flex items-center justify-between gap-2 rounded-lg border border-[#e6dcc8] bg-[#faf6ee] px-2.5 py-1.5 text-xs"
                >
                  <div className="min-w-0">
                    <div className="truncate font-semibold text-[#1c1915]">
                      #{idx + 2} @{sp.owner}{' '}
                      <span className="font-normal text-[#787062]">· {sp.season}</span>
                    </div>
                    <div className="truncate text-[10px] text-[#787062]">
                      {sp.teamName} ({sp.wins}-{sp.losses})
                    </div>
                  </div>
                  <span className="shrink-0 font-mono text-xs font-bold text-[#a61c2b]">
                    {sp.fpts.toFixed(1)}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* ===================================================================== */}
      {/* EXHIBIT 6: THE DRAFT ROOM VAULT (BIG BOARD + PICK LIST)               */}
      {/* ===================================================================== */}
      {activeDraft ? (
        <section
          id="draft-vault"
          className="parchment-ledger-card min-w-0 overflow-hidden rounded-3xl border-2 border-[#d6be88]"
        >
          <div className="border-b border-[#e4d5b6] bg-gradient-to-r from-[#faf3e4] via-[#fffdf9] to-[#f4efe4] px-4 py-4 sm:px-6">
            <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
              <div>
                <div className="flex items-center gap-2">
                  <span className="flex h-7 w-7 items-center justify-center rounded-full border border-[#d6be88] bg-[#fffdf9] shadow-2xs">
                    <Medal className="h-4 w-4 text-[#9e1f2e]" />
                  </span>
                  <h2 className="font-serif text-xl font-black tracking-tight text-[#1c1915]">
                    Draft Room Vault — {activeDraft.season}{' '}
                    {activeDraft.rounds > 10 ? 'Startup' : 'Rookie'} Draft
                  </h2>
                </div>
                <p className="mt-0.5 text-xs text-[#645b4e]">
                  {activeDraft.totalPicks} total picks across {activeDraft.rounds} rounds (
                  {activeDraft.draftType}) · Color-coded by position just like the live draft room
                </p>
              </div>

              <div className="flex flex-wrap items-center justify-center gap-2 text-xs lg:justify-end">
                {/* Draft Selector */}
                <div className="inline-flex rounded-xl border border-[#d4be90] bg-[#f4ebda] p-0.5">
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
                          ? 'bg-[#9e1f2e] text-white shadow-xs'
                          : 'text-[#645b4e] hover:text-[#1c1915]'
                      }`}
                    >
                      {d.season} {d.rounds > 10 ? 'Startup' : 'Rookie'}
                    </button>
                  ))}
                </div>

                {/* Big Board vs Pick List Toggle */}
                <div className="inline-flex rounded-xl border border-[#d4be90] bg-[#f4ebda] p-0.5">
                  <button
                    type="button"
                    onClick={() => setDraftViewMode('board')}
                    className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 font-semibold transition ${
                      draftViewMode === 'board'
                        ? 'bg-[#1c1915] text-[#f3d485] shadow-xs'
                        : 'text-[#645b4e] hover:text-[#1c1915]'
                    }`}
                  >
                    <LayoutGrid className="h-3.5 w-3.5" />
                    <span>Big Board</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setDraftViewMode('table')}
                    className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 font-semibold transition ${
                      draftViewMode === 'table'
                        ? 'bg-[#1c1915] text-[#f3d485] shadow-xs'
                        : 'text-[#645b4e] hover:text-[#1c1915]'
                    }`}
                  >
                    <List className="h-3.5 w-3.5" />
                    <span>Pick List</span>
                  </button>
                </div>

                <select
                  aria-label="Filter draft by round"
                  value={draftRoundFilter}
                  onChange={(e) => setDraftRoundFilter(e.target.value)}
                  className="rounded-lg border border-[#d4be90] bg-[#fffdf9] px-2.5 py-1.5 font-medium text-[#1c1915] focus:border-[#9e1f2e] focus:outline-none"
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
                  className="rounded-lg border border-[#d4be90] bg-[#fffdf9] px-2.5 py-1.5 font-medium text-[#1c1915] focus:border-[#9e1f2e] focus:outline-none"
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
                    className="w-36 rounded-lg border border-[#d4be90] bg-[#fffdf9] py-1.5 pr-2.5 pl-8 text-xs text-[#2c261f] placeholder:text-[#787062] focus:border-[#9e1f2e] focus:outline-none"
                  />
                </div>
              </div>
            </div>
          </div>

          <div className="p-3.5 sm:p-5">
            {filteredDraftPicks.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-[#d6be88] bg-[#faf6ee] py-10 text-center text-xs text-[#787062]">
                No draft picks match the current filters.
              </div>
            ) : draftViewMode === 'board' ? (
              /* Sleeper-Style Position-Colored Visual Big Board */
              <div className="max-h-[560px] space-y-4 overflow-auto pr-1">
                {draftPicksByRound.map(([roundNum, picks]) => (
                  <div key={roundNum} className="space-y-2">
                    <div className="sticky top-0 z-10 flex items-center gap-2 bg-[#fffdf9]/95 py-1 backdrop-blur-xs">
                      <span className="rounded-md bg-[#1c1915] px-2.5 py-0.5 font-mono text-[10px] font-bold tracking-wider text-[#f3d485] uppercase">
                        Round {roundNum}
                      </span>
                      <span className="h-px flex-1 bg-[#e4d5b6]" />
                      <span className="font-mono text-[10px] text-[#787062]">
                        {picks.length} pick{picks.length === 1 ? '' : 's'}
                      </span>
                    </div>

                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
                      {picks.map((p) => (
                        <button
                          key={`${activeDraft.draftId}-${p.pickNo}`}
                          type="button"
                          onClick={() => onSelectTeam(p.owner)}
                          className={`group flex flex-col justify-between rounded-xl border p-2.5 text-left transition hover:-translate-y-0.5 hover:shadow-md ${getDraftTileClass(
                            p.position
                          )}`}
                        >
                          <div className="flex items-center justify-between gap-1">
                            <span className="font-mono text-[10px] font-black text-[#9e1f2e]">
                              {p.pickLabel}
                            </span>
                            <PositionBadge position={p.position} />
                          </div>
                          <div className="mt-1.5">
                            <div className="line-clamp-2 text-xs leading-tight font-bold text-[#1c1915] group-hover:text-[#9e1f2e]">
                              {p.playerName}
                            </div>
                            <div className="mt-0.5 font-mono text-[10px] text-[#645b4e]">
                              {p.nflTeam ?? 'FA'} · #{p.pickNo}
                            </div>
                          </div>
                          <div className="mt-2 flex items-center gap-1.5 border-t border-black/8 pt-1.5 text-[10px] font-semibold text-[#3b352c]">
                            <span
                              className="h-2 w-2 shrink-0 rounded-full"
                              style={{ backgroundColor: colorMap[p.owner] ?? '#9e1f2e' }}
                            />
                            <span className="truncate">@{p.owner}</span>
                          </div>
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              /* Compact Sticky-Header Pick List Table */
              <div className="max-h-[480px] overflow-auto rounded-2xl border border-[#e2d3b5] bg-[#faf6ee]/70">
                <table className="w-full min-w-[520px] text-left text-xs">
                  <thead className="sticky top-0 z-10 bg-[#f3ead8]">
                    <tr className="border-b border-[#e2d3b5] text-[10px] font-bold uppercase text-[#5e523f]">
                      <th className="px-3 py-2.5">Pick</th>
                      <th className="px-2 py-2.5">Overall</th>
                      <th className="px-2 py-2.5">Player</th>
                      <th className="px-2 py-2.5">NFL</th>
                      <th className="px-3 py-2.5">Drafted By</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#ece3d1]">
                    {filteredDraftPicks.map((p) => (
                      <tr
                        key={`${activeDraft.draftId}-${p.pickNo}`}
                        className="hover:bg-[#f2e8d4]"
                      >
                        <td className="px-3 py-2 font-mono font-bold text-[#9e1f2e]">
                          {p.pickLabel}
                        </td>
                        <td className="px-2 py-2 font-mono text-[#787062]">#{p.pickNo}</td>
                        <td className="px-2 py-2">
                          <div className="flex items-center gap-2">
                            <PositionBadge position={p.position} />
                            <span className="font-semibold text-[#1c1915]">{p.playerName}</span>
                          </div>
                        </td>
                        <td className="px-2 py-2 font-mono text-[11px] text-[#645b4e]">
                          {p.nflTeam ?? 'FA'}
                        </td>
                        <td className="px-3 py-2">
                          <button
                            type="button"
                            onClick={() => onSelectTeam(p.owner)}
                            className="inline-flex items-center gap-1.5 font-semibold text-[#2c261f] hover:text-[#9e1f2e] hover:underline"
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
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </section>
      ) : null}
    </div>
  );
}

function VaultStatMedallion({
  suit,
  label,
  value,
  sub,
  highlight = false,
}: {
  suit: string;
  label: string;
  value: string;
  sub: string;
  highlight?: boolean;
}) {
  return (
    <div
      className={`relative overflow-hidden rounded-2xl border p-3 text-center sm:p-3.5 ${
        highlight
          ? 'brass-plaque border-[#d4a84f] text-[#1c1915]'
          : 'border-[#f3d485]/30 bg-[#082216]/70 text-[#fffdf9]'
      }`}
    >
      <span
        aria-hidden="true"
        className={`pointer-events-none absolute -right-1 -bottom-2 font-serif text-4xl select-none ${
          highlight ? 'text-[#9e1f2e]/12' : 'text-[#f3d485]/10'
        }`}
      >
        {suit}
      </span>
      <div
        className={`text-[9.5px] font-bold tracking-[0.16em] uppercase ${
          highlight ? 'text-[#7a4f0a]' : 'text-[#f3d485]/85'
        }`}
      >
        {label}
      </div>
      <div
        className={`mt-1 truncate font-serif text-lg font-black sm:text-xl ${
          highlight ? 'text-[#1c1915]' : 'text-[#fffdf9]'
        }`}
      >
        {value}
      </div>
      <div
        className={`mt-0.5 truncate text-[10px] font-medium ${
          highlight ? 'text-[#5a4217]' : 'text-[#d3c6b0]'
        }`}
      >
        {sub}
      </div>
    </div>
  );
}

function BannerSubPlaque({
  badge,
  owner,
  meta,
  tone,
}: {
  badge: string;
  owner: string;
  meta: string;
  tone: string;
}) {
  return (
    <div className={`min-w-0 rounded-xl border p-2 text-center ${tone}`}>
      <div className="text-[9.5px] font-bold tracking-wide text-[#f3d485] uppercase">{badge}</div>
      <div className="mt-0.5 truncate font-serif text-xs font-bold">@{owner}</div>
      <div className="mt-0.5 truncate font-mono text-[9.5px] opacity-80">{meta}</div>
    </div>
  );
}

function YearbookStamp({
  label,
  owner,
  value,
  accent,
}: {
  label: string;
  owner: string;
  value: string;
  accent: string;
}) {
  return (
    <div className={`rounded-xl border px-3 py-2.5 ${accent}`}>
      <div className="text-[9.5px] font-bold tracking-[0.14em] uppercase opacity-80">{label}</div>
      <div className="mt-0.5 flex items-baseline justify-between gap-2">
        <span className="truncate font-serif text-sm font-black text-[#1c1915]">@{owner}</span>
        <span className="shrink-0 font-mono text-xs font-black">{value}</span>
      </div>
    </div>
  );
}

function TournamentBracketTree({
  matches,
  bracketType,
  playoffWeekStart,
  standings,
  onSelectTeam,
}: {
  matches: BracketMatchupCard[];
  bracketType: 'winners' | 'losers';
  playoffWeekStart: number;
  standings: SeasonHistorySummary['standings'];
  onSelectTeam: (owner: string) => void;
}) {
  const seedByRosterId = useMemo(
    () => new Map<number, number>(standings.map((r) => [r.rosterId, r.seed])),
    [standings]
  );

  // Partition Sleeper bracket rows into the main tournament tree vs. placement consolation games
  const round1Games = matches
    .filter((m) => m.round === 1 && m.placement === null)
    .sort((a, b) => a.matchId - b.matchId);
  const semis = matches
    .filter((m) => m.round === 2 && m.placement === null)
    .sort((a, b) => a.matchId - b.matchId);
  const finalMatch =
    matches.find((m) => m.placement === 1) ??
    matches.filter((m) => m.round === 3).sort((a, b) => a.matchId - b.matchId)[0] ??
    null;

  const isStandardSixTeamTree =
    round1Games.length === 2 && semis.length === 2 && finalMatch !== null;

  if (!isStandardSixTeamTree) {
    // Graceful fallback for non-6-team brackets
    const rounds = [1, 2, 3]
      .map((rd) => ({
        round: rd,
        week: playoffWeekStart + rd - 1,
        items: matches.filter((m) => m.round === rd),
      }))
      .filter((r) => r.items.length > 0);
    return (
      <div className="grid gap-3.5 md:grid-cols-3">
        {rounds.map((rd) => (
          <div key={rd.round} className="min-w-0 space-y-2.5">
            <div className="brass-plaque rounded-lg border border-[#b8821d] px-2.5 py-1.5 text-center">
              <div className="text-[10px] font-black tracking-[0.14em] text-[#5c3906] uppercase">
                {getRoundBannerTitle(bracketType, rd.round)}
              </div>
              <div className="font-mono text-[10px] font-bold text-[#8b1726]">
                Round {rd.round} · Week {rd.week}
              </div>
            </div>
            {rd.items.map((m) => (
              <FeltBracketCard
                key={`${m.bracketType}-${m.matchId}`}
                match={m}
                seedByRosterId={seedByRosterId}
                onSelectTeam={onSelectTeam}
              />
            ))}
          </div>
        ))}
      </div>
    );
  }

  const semiTop = semis[0];
  const semiBottom = semis[1];

  // Determine which Semifinal each Round 1 QF winner reseeded into
  const getReseedDestination = (qf: BracketMatchupCard): string | null => {
    if (qf.winnerRosterId === null) return null;
    if (
      semiTop.team1RosterId === qf.winnerRosterId ||
      semiTop.team2RosterId === qf.winnerRosterId
    ) {
      return bracketType === 'winners' ? 'Reseeded → Semi 1' : 'Reseeded → Con. Semi 1';
    }
    if (
      semiBottom.team1RosterId === qf.winnerRosterId ||
      semiBottom.team2RosterId === qf.winnerRosterId
    ) {
      return bracketType === 'winners' ? 'Reseeded → Semi 2' : 'Reseeded → Con. Semi 2';
    }
    return null;
  };

  // Extract both First-Round BYE teams (the teams in Round 2 that did not play in Round 1)
  const qfRosterIds = new Set<number>(
    round1Games
      .flatMap((g) => [g.team1RosterId, g.team2RosterId, g.winnerRosterId])
      .filter((id): id is number => id !== null)
  );

  const extractBye = (
    semi: BracketMatchupCard
  ): { rosterId: number | null; owner: string | null; teamName: string | null } => {
    if (semi.team1RosterId !== null && !qfRosterIds.has(semi.team1RosterId)) {
      return {
        rosterId: semi.team1RosterId,
        owner: semi.team1Owner,
        teamName: semi.team1TeamName,
      };
    }
    if (semi.team2RosterId !== null && !qfRosterIds.has(semi.team2RosterId)) {
      return {
        rosterId: semi.team2RosterId,
        owner: semi.team2Owner,
        teamName: semi.team2TeamName,
      };
    }
    return {
      rosterId: semi.team1RosterId,
      owner: semi.team1Owner,
      teamName: semi.team1TeamName,
    };
  };

  const byeTop = extractBye(semiTop);
  const byeBottom = extractBye(semiBottom);
  const qfTop = round1Games[0];
  const qfBottom = round1Games[1];

  const placementMatches = matches
    .filter((m) => m !== finalMatch && m.placement !== null)
    .sort((a, b) => a.week - b.week || (b.placement ?? 0) - (a.placement ?? 0));

  const finalWinnerOwner =
    finalMatch.winnerRosterId !== null
      ? finalMatch.winnerRosterId === finalMatch.team1RosterId
        ? finalMatch.team1Owner
        : finalMatch.team2Owner
      : null;

  const finalWinnerTeam =
    finalMatch.winnerRosterId !== null
      ? finalMatch.winnerRosterId === finalMatch.team1RosterId
        ? finalMatch.team1TeamName
        : finalMatch.team2TeamName
      : null;

  return (
    <div className="space-y-5">
      <div className="overflow-x-auto pb-1">
        <div className="min-w-[880px]">
          {/* Round Header Banners aligned to the exact 3 tournament columns */}
          <div className="mb-4 grid grid-cols-[1fr_76px_1fr_44px_1fr] items-center">
            <div className="brass-plaque rounded-lg border border-[#b8821d] px-3 py-1.5 text-center">
              <div className="text-[10px] font-black tracking-[0.15em] text-[#5c3906] uppercase">
                {getRoundBannerTitle(bracketType, 1)}
              </div>
              <div className="font-mono text-[10px] font-bold text-[#8b1726]">
                Round 1 · Week {playoffWeekStart}
              </div>
            </div>
            <div className="text-center font-mono text-[9px] font-bold tracking-wider text-[#f3d485]/80 uppercase">
              Reseed
            </div>
            <div className="brass-plaque rounded-lg border border-[#b8821d] px-3 py-1.5 text-center">
              <div className="text-[10px] font-black tracking-[0.15em] text-[#5c3906] uppercase">
                {getRoundBannerTitle(bracketType, 2)}
              </div>
              <div className="font-mono text-[10px] font-bold text-[#8b1726]">
                Round 2 · Week {playoffWeekStart + 1}
              </div>
            </div>
            <div />
            <div className="brass-plaque rounded-lg border border-[#b8821d] px-3 py-1.5 text-center">
              <div className="text-[10px] font-black tracking-[0.15em] text-[#5c3906] uppercase">
                {getRoundBannerTitle(bracketType, 3)}
              </div>
              <div className="font-mono text-[10px] font-bold text-[#8b1726]">
                Round 3 · Week {playoffWeekStart + 2}
              </div>
            </div>
          </div>

          {/* NFL-Style Reseeded Tournament Bracket Tree */}
          <div className="grid grid-cols-[1fr_76px_1fr_44px_1fr] items-stretch">
            {/* COL 1: First-Round Byes + Quarterfinals */}
            <div className="flex flex-col justify-between gap-3">
              {/* First-Round Byes Group */}
              <div className="rounded-xl border border-dashed border-[#f3d485]/55 bg-[#092819]/80 p-2.5 text-xs">
                <div className="mb-1.5 flex items-center justify-between text-[10px] font-bold tracking-wider uppercase">
                  <span className="text-[#f3d485]">First-Round Byes</span>
                  <span className="rounded bg-[#f3d485]/15 px-1.5 py-0.5 font-mono text-[9.5px] text-[#f3d485]">
                    BYE
                  </span>
                </div>
                <div className="space-y-1.5">
                  {[byeTop, byeBottom].map((bye, bIdx) => (
                    <ByeSeedRow
                      key={`bye-${bye.rosterId ?? bIdx}`}
                      owner={bye.owner}
                      teamName={bye.teamName}
                      seed={
                        bye.rosterId !== null
                          ? seedByRosterId.get(bye.rosterId) ?? null
                          : null
                      }
                      slotLabel={bIdx === 0 ? '→ Semi 1' : '→ Semi 2'}
                      onSelectTeam={onSelectTeam}
                    />
                  ))}
                </div>
              </div>

              {/* Quarterfinal Matchups (winners reseed after R1) */}
              {[qfTop, qfBottom].map((qf, idx) => (
                <FeltBracketCard
                  key={`${qf.bracketType}-${qf.matchId}`}
                  match={qf}
                  seedByRosterId={seedByRosterId}
                  onSelectTeam={onSelectTeam}
                  titleOverride={
                    bracketType === 'winners'
                      ? `Quarterfinal ${idx + 1}`
                      : `Consolation QF ${idx + 1}`
                  }
                  footerNote={getReseedDestination(qf)}
                />
              ))}
            </div>

            {/* COL 2 (76px): NFL-Style Reseeding Bridge (dashed divider + RESEED badge) */}
            <div aria-hidden="true" className="relative flex items-center justify-center">
              <div className="absolute inset-y-4 left-1/2 w-0 -translate-x-1/2 border-l-2 border-dashed border-[#f3d485]/45" />
              <div className="relative z-10 flex flex-col items-center gap-0.5 rounded-xl border border-[#f3d485]/70 bg-[#082216] px-2 py-2 text-center shadow-md">
                <span className="text-[8.5px] font-black tracking-[0.14em] text-[#f3d485] uppercase">
                  Reseed
                </span>
                <span className="font-mono text-[10px] font-bold text-[#f3d485]">→</span>
              </div>
            </div>

            {/* COL 3: Reseeded Semifinals */}
            <div className="flex flex-col justify-around gap-5">
              <FeltBracketCard
                match={semiTop}
                seedByRosterId={seedByRosterId}
                onSelectTeam={onSelectTeam}
                titleOverride={
                  bracketType === 'winners'
                    ? 'Semifinal 1 · Reseeded'
                    : 'Consolation Semi 1 · Reseeded'
                }
                tbdLabels={['Top Bye Seed', 'Lowest Rem. Seed']}
              />
              <FeltBracketCard
                match={semiBottom}
                seedByRosterId={seedByRosterId}
                onSelectTeam={onSelectTeam}
                titleOverride={
                  bracketType === 'winners'
                    ? 'Semifinal 2 · Reseeded'
                    : 'Consolation Semi 2 · Reseeded'
                }
                tbdLabels={['#2 Bye Seed', 'Highest Rem. Seed']}
              />
            </div>

            {/* COL 4 (44px): Solid Gold Tournament Elbow Connector (Semis -> Final) */}
            <BracketElbowConnector
              topActive={semiTop.winnerRosterId !== null}
              bottomActive={semiBottom.winnerRosterId !== null}
              insetPct={25}
            />

            {/* COL 5: Championship Final & Winner Crown */}
            <div className="flex flex-col items-stretch justify-center gap-3">
              <FeltBracketCard
                match={finalMatch}
                seedByRosterId={seedByRosterId}
                onSelectTeam={onSelectTeam}
                tbdLabels={
                  bracketType === 'winners'
                    ? ['Winner Semi 1', 'Winner Semi 2']
                    : ['Loser Semi 1', 'Loser Semi 2']
                }
              />

              {finalWinnerOwner ? (
                <button
                  type="button"
                  onClick={() => onSelectTeam(finalWinnerOwner)}
                  className={
                    bracketType === 'winners'
                      ? 'brass-plaque rounded-xl border-2 border-[#f3d485] px-3 py-2.5 text-center shadow-lg transition hover:scale-[1.02]'
                      : 'chianti-velvet-banner rounded-xl border-2 border-rose-300/75 px-3 py-2.5 text-center shadow-lg transition hover:scale-[1.02]'
                  }
                >
                  <div
                    className={`text-[9.5px] font-black tracking-[0.18em] uppercase ${
                      bracketType === 'winners' ? 'text-[#7a4f0a]' : 'text-rose-200'
                    }`}
                  >
                    {bracketType === 'winners'
                      ? '🏆 Crowned Champion'
                      : '💩 Toilet Bowl Loser (12th)'}
                  </div>
                  <div
                    className={`mt-0.5 truncate font-serif text-base font-black ${
                      bracketType === 'winners' ? 'text-[#1c1915]' : 'text-[#f3d485]'
                    }`}
                  >
                    @{finalWinnerOwner}
                  </div>
                  {finalWinnerTeam ? (
                    <div
                      className={`truncate text-[10px] font-semibold ${
                        bracketType === 'winners' ? 'text-[#5a4217]' : 'text-rose-100/85'
                      }`}
                    >
                      {finalWinnerTeam}
                    </div>
                  ) : null}
                </button>
              ) : (
                <div className="rounded-xl border border-dashed border-[#f3d485]/45 bg-black/25 px-3 py-2.5 text-center">
                  <div className="text-[9.5px] font-bold tracking-[0.16em] text-[#f3d485] uppercase">
                    {bracketType === 'winners' ? '🏆 Championship Awaits' : '💩 Toilet Bowl Pending'}
                  </div>
                  <div className="mt-0.5 font-mono text-[10px] text-[#d6c8ae]">
                    Decided in Week {finalMatch.week}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* PLACEMENT & CONSOLATION GAMES (5th & 3rd Place or 7th–8th & 9th–10th Place) */}
      {placementMatches.length > 0 ? (
        <div className="border-t border-dashed border-[#f3d485]/30 pt-4">
          <div className="mb-2.5 flex items-center justify-center gap-3 text-[10px] font-bold tracking-[0.18em] text-[#f3d485]/85 uppercase">
            <span className="h-px flex-1 bg-[#f3d485]/25" />
            <span>
              {bracketType === 'winners'
                ? 'Placement Games (5th & 3rd Place)'
                : 'Consolation Placement Games (7th–8th & 9th–10th Place)'}
            </span>
            <span className="h-px flex-1 bg-[#f3d485]/25" />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            {placementMatches.map((m) => (
              <FeltBracketCard
                key={`${m.bracketType}-${m.matchId}`}
                match={m}
                seedByRosterId={seedByRosterId}
                onSelectTeam={onSelectTeam}
                tbdLabels={
                  m.placement === 3
                    ? bracketType === 'winners'
                      ? ['Loser Semi 1', 'Loser Semi 2']
                      : ['Winner Semi 1', 'Winner Semi 2']
                    : ['TBD', 'TBD']
                }
              />
            ))}
          </div>
        </div>
      ) : null}
    </div>
  );
}

function BracketElbowConnector({
  topActive,
  bottomActive,
  insetPct = 25,
}: {
  topActive: boolean;
  bottomActive: boolean;
  insetPct?: number;
}) {
  const anyActive = topActive || bottomActive;
  const topLineColor = topActive ? 'bg-[#f3d485]' : 'bg-[#f3d485]/30';
  const bottomLineColor = bottomActive ? 'bg-[#f3d485]' : 'bg-[#f3d485]/30';
  const outLineColor = anyActive ? 'bg-[#f3d485]' : 'bg-[#f3d485]/35';

  return (
    <div aria-hidden="true" className="relative h-full w-full">
      {/* Top horizontal arm into vertical spine */}
      <div
        className={`absolute left-0 h-[2px] w-1/2 ${topLineColor}`}
        style={{ top: `${insetPct}%` }}
      />
      {/* Top vertical half-spine */}
      <div
        className={`absolute left-1/2 w-[2px] -translate-x-1/2 ${topLineColor}`}
        style={{ top: `${insetPct}%`, bottom: '50%' }}
      />
      {/* Bottom horizontal arm into vertical spine */}
      <div
        className={`absolute left-0 h-[2px] w-1/2 ${bottomLineColor}`}
        style={{ bottom: `${insetPct}%` }}
      />
      {/* Bottom vertical half-spine */}
      <div
        className={`absolute left-1/2 w-[2px] -translate-x-1/2 ${bottomLineColor}`}
        style={{ top: '50%', bottom: `${insetPct}%` }}
      />
      {/* Center outgoing horizontal arm into next-round matchup */}
      <div
        className={`absolute top-1/2 right-0 left-1/2 h-[2px] -translate-y-1/2 ${outLineColor}`}
      />
      {/* Junction gold dot */}
      <div
        className={`absolute top-1/2 left-1/2 h-2 w-2 -translate-x-1/2 -translate-y-1/2 rounded-full ${
          anyActive ? 'bg-[#f3d485] shadow-xs' : 'bg-[#f3d485]/40'
        }`}
      />
    </div>
  );
}

function ByeSeedRow({
  owner,
  teamName,
  seed,
  slotLabel,
  onSelectTeam,
}: {
  owner: string | null;
  teamName: string | null;
  seed: number | null;
  slotLabel: string;
  onSelectTeam: (owner: string) => void;
}) {
  return (
    <button
      type="button"
      disabled={!owner}
      onClick={() => owner && onSelectTeam(owner)}
      className="flex w-full items-center justify-between gap-2 rounded-lg border border-[#f3d485]/35 bg-black/25 px-2 py-1.5 text-left text-[#fffdf9] transition hover:border-[#f3d485] disabled:cursor-default"
    >
      <div className="flex min-w-0 items-center gap-1.5">
        {seed !== null ? (
          <span className="inline-flex h-4 min-w-4 shrink-0 items-center justify-center rounded bg-[#f3d485]/20 px-1 font-mono text-[9.5px] font-black text-[#f3d485]">
            {seed}
          </span>
        ) : null}
        <div className="min-w-0">
          <div className="truncate text-xs font-bold">{owner ? `@${owner}` : 'TBD'}</div>
          {teamName ? <div className="truncate text-[9.5px] opacity-75">{teamName}</div> : null}
        </div>
      </div>
      <span className="shrink-0 font-mono text-[10px] font-semibold text-emerald-300">
        {slotLabel}
      </span>
    </button>
  );
}

function FeltBracketCard({
  match,
  seedByRosterId,
  onSelectTeam,
  titleOverride,
  tbdLabels = ['TBD', 'TBD'],
  footerNote = null,
}: {
  match: BracketMatchupCard;
  seedByRosterId?: Map<number, number>;
  onSelectTeam?: (owner: string) => void;
  titleOverride?: string;
  tbdLabels?: [string, string];
  footerNote?: string | null;
}) {
  const label =
    titleOverride ?? getPlacementLabel(match.bracketType, match.placement, match.round);
  const t1Won =
    match.winnerRosterId !== null && match.team1RosterId === match.winnerRosterId;
  const t2Won =
    match.winnerRosterId !== null && match.team2RosterId === match.winnerRosterId;
  const isChamp = match.bracketType === 'winners' && match.placement === 1;
  const isToiletBowl = match.bracketType === 'losers';
  const isToiletFinal = isToiletBowl && match.placement === 1;

  return (
    <div
      className={`rounded-xl border p-2.5 text-xs ${
        isChamp
          ? 'border-2 border-[#f3d485] bg-gradient-to-b from-[#6b111d]/95 to-[#450911]/95 shadow-lg shadow-black/45'
          : isToiletFinal
            ? 'border-2 border-rose-300/65 bg-gradient-to-b from-[#4c131d]/90 to-[#2d0a10]/95 shadow-lg shadow-black/40'
            : 'border-[#f3d485]/35 bg-[#071f14]/85 shadow-sm'
      }`}
    >
      <div className="mb-1.5 flex items-center justify-between text-[10px] font-bold tracking-wider uppercase">
        <span className={isChamp || isToiletFinal ? 'text-[#f3d485]' : 'text-[#d6c8ae]'}>
          {isChamp ? '🏆 Championship Final' : isToiletFinal ? '💩 Toilet Bowl Final (11th/12th)' : label}
        </span>
        <span className="font-mono text-[#f3d485]/80">Wk {match.week}</span>
      </div>
      <div className="space-y-1.5">
        <FeltBracketTeamRow
          owner={match.team1Owner}
          teamName={match.team1TeamName}
          seed={
            match.team1RosterId !== null
              ? seedByRosterId?.get(match.team1RosterId) ?? null
              : null
          }
          points={match.team1Points}
          isWinner={t1Won}
          isChamp={isChamp}
          isToiletBowl={isToiletBowl}
          isToiletFinal={isToiletFinal}
          tbdLabel={tbdLabels[0]}
          onSelectTeam={onSelectTeam}
        />
        <FeltBracketTeamRow
          owner={match.team2Owner}
          teamName={match.team2TeamName}
          seed={
            match.team2RosterId !== null
              ? seedByRosterId?.get(match.team2RosterId) ?? null
              : null
          }
          points={match.team2Points}
          isWinner={t2Won}
          isChamp={isChamp}
          isToiletBowl={isToiletBowl}
          isToiletFinal={isToiletFinal}
          tbdLabel={tbdLabels[1]}
          onSelectTeam={onSelectTeam}
        />
      </div>
      {footerNote ? (
        <div className="mt-1.5 flex justify-end">
          <span className="rounded bg-[#f3d485]/12 px-1.5 py-0.5 font-mono text-[9.5px] font-semibold text-[#f3d485]">
            {footerNote}
          </span>
        </div>
      ) : null}
    </div>
  );
}

function FeltBracketTeamRow({
  owner,
  teamName,
  seed,
  points,
  isWinner,
  isChamp,
  isToiletBowl = false,
  isToiletFinal = false,
  tbdLabel = 'TBD',
  onSelectTeam,
}: {
  owner: string | null;
  teamName: string | null;
  seed?: number | null;
  points: number | null;
  isWinner: boolean;
  isChamp: boolean;
  isToiletBowl?: boolean;
  isToiletFinal?: boolean;
  tbdLabel?: string;
  onSelectTeam?: (owner: string) => void;
}) {
  return (
    <button
      type="button"
      disabled={!owner || !onSelectTeam}
      onClick={() => owner && onSelectTeam?.(owner)}
      className={`flex w-full items-center justify-between gap-2 rounded-lg border px-2 py-1.5 text-left transition disabled:cursor-default ${
        isWinner && isChamp
          ? 'brass-plaque border-[#f3d485] text-[#1c1915]'
          : isWinner && isToiletFinal
            ? 'border-rose-300/80 bg-rose-500/25 text-white hover:border-rose-200'
            : isWinner && isToiletBowl
              ? 'border-rose-400/65 bg-rose-500/18 text-rose-50 hover:border-rose-300'
              : isWinner
                ? 'border-emerald-400/75 bg-emerald-500/20 text-white hover:border-emerald-300'
                : 'border-white/10 bg-black/30 text-[#d7ccb7] hover:border-[#f3d485]/40'
      }`}
    >
      <div className="flex min-w-0 items-center gap-1.5">
        {seed != null ? (
          <span
            className={`inline-flex h-4 min-w-4 shrink-0 items-center justify-center rounded px-1 font-mono text-[9.5px] font-black ${
              isWinner && isChamp
                ? 'bg-[#8b1726] text-[#f3d485]'
                : isWinner && isToiletBowl
                  ? 'bg-rose-400/25 text-rose-200'
                  : isWinner
                    ? 'bg-emerald-400/25 text-[#f3d485]'
                    : 'bg-white/10 text-[#d6c8ae]'
            }`}
          >
            {seed}
          </span>
        ) : null}
        <div className="min-w-0">
          <div
            className={`flex items-center gap-1 truncate text-xs ${
              isWinner ? 'font-bold' : 'font-medium'
            }`}
          >
            {isWinner && isChamp ? <span>👑</span> : null}
            {isWinner && isToiletFinal ? <span>💩</span> : null}
            <span className="truncate">{owner ? `@${owner}` : tbdLabel}</span>
          </div>
          {teamName ? (
            <div className="truncate text-[9.5px] opacity-75">{teamName}</div>
          ) : null}
        </div>
      </div>
      <span
        className={`shrink-0 font-mono text-xs ${
          isWinner && isChamp
            ? 'font-black text-[#8b1726]'
            : isWinner && isToiletBowl
              ? 'font-bold text-rose-200'
              : isWinner
                ? 'font-bold text-[#f3d485]'
                : ''
        }`}
      >
        {points !== null ? points.toFixed(2) : '—'}
      </span>
    </button>
  );
}

function ShowdownFightCard({
  kicker,
  owner,
  opponent,
  wins,
  losses,
  pointsFor,
  pointsAgainst,
  variant,
}: {
  kicker: string;
  owner: string;
  opponent: string;
  wins: number;
  losses: number;
  pointsFor: number;
  pointsAgainst: number;
  variant: 'emerald' | 'chianti';
}) {
  const total = wins + losses;
  const winShare = total > 0 ? (wins / total) * 100 : 50;
  const ptDiff = pointsFor - pointsAgainst;

  return (
    <div
      className={`relative overflow-hidden rounded-2xl border-2 p-4 text-[#fffdf9] shadow-md ${
        variant === 'emerald'
          ? 'velvet-felt-vault border-[#d4a84f]/60'
          : 'chianti-velvet-banner border-[#f3d485]/55'
      }`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="text-[10px] font-bold tracking-[0.18em] text-[#f3d485] uppercase">
            {kicker}
          </div>
          <div className="mt-1 truncate font-serif text-lg font-black">
            @{owner}{' '}
            <span className="font-sans text-xs font-normal text-[#f3d485]/80">vs.</span> @
            {opponent}
          </div>
          <div className="mt-0.5 font-mono text-[11px] text-[#e3d9c6]">
            {pointsFor.toFixed(0)}–{pointsAgainst.toFixed(0)} pts (
            {ptDiff >= 0 ? '+' : ''}
            {ptDiff.toFixed(1)} net)
          </div>
        </div>
        <div className="shrink-0 text-right font-mono">
          <div className="text-2xl font-black text-[#f3d485]">
            {wins}-{losses}
          </div>
          <div className="text-[10px] font-bold text-[#e3d9c6] uppercase">
            {winShare.toFixed(0)}% Win
          </div>
        </div>
      </div>

      {/* Tug-of-War Win Split Bar */}
      <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-black/40 p-0.5">
        <div
          className={`h-full rounded-full ${
            variant === 'emerald' ? 'bg-[#f3d485]' : 'bg-rose-300'
          }`}
          style={{ width: `${Math.max(8, Math.min(100, winShare))}%` }}
        />
      </div>
    </div>
  );
}

function RecordPlaqueCard({
  title,
  icon,
  entries,
  valueFormatter,
  valueSuffix,
  heroTone,
  heroLabel,
  valueClass,
  subFormatter,
}: {
  title: string;
  icon: React.ReactNode;
  entries: LeagueRecordEntry[];
  valueFormatter: (e: LeagueRecordEntry) => string;
  valueSuffix: string;
  heroTone: 'brass' | 'crimson';
  heroLabel: string;
  valueClass: string;
  subFormatter: (e: LeagueRecordEntry) => string;
}) {
  const hero = entries[0] ?? null;
  const runners = entries.slice(1);

  return (
    <div className="flex min-w-0 flex-col rounded-2xl border border-[#d4a84f]/50 bg-[#fffdf9] p-3.5 text-[#1c1915] shadow-md">
      <div className="mb-2.5 flex items-center justify-between gap-2 border-b border-[#e6dcc8] pb-2">
        <div className="flex items-center gap-2">
          {icon}
          <h3 className="font-serif text-sm font-black text-[#1c1915]">{title}</h3>
        </div>
        <span className="font-mono text-[10px] font-bold text-[#8c7b62] uppercase">
          Top {entries.length}
        </span>
      </div>

      {/* #1 Immortal Hero Plaque */}
      {hero ? (
        <div
          className={`mb-2.5 rounded-xl border px-3 py-2.5 ${
            heroTone === 'brass'
              ? 'brass-plaque border-[#b8821d] text-[#1c1915]'
              : 'chianti-velvet-banner border-[#f3d485]/60 text-[#fffdf9]'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div
                className={`text-[9.5px] font-black tracking-[0.16em] uppercase ${
                  heroTone === 'brass' ? 'text-[#7a4f0a]' : 'text-[#f3d485]'
                }`}
              >
                {heroLabel}
              </div>
              <div className="truncate font-serif text-base font-black">
                @{hero.owner}{' '}
                <span
                  className={`font-sans text-[10px] font-semibold ${
                    heroTone === 'brass' ? 'text-[#5a4217]' : 'text-[#f3d485]/85'
                  }`}
                >
                  · {hero.season} Wk {hero.week}
                  {hero.isPlayoff ? ' PO' : ''}
                </span>
              </div>
              <div
                className={`truncate text-[10px] ${
                  heroTone === 'brass' ? 'text-[#5a4217]' : 'text-[#f0d9dc]'
                }`}
              >
                {subFormatter(hero)}
              </div>
            </div>
            <div className="shrink-0 text-right font-mono">
              <div
                className={`text-lg font-black ${
                  heroTone === 'brass' ? 'text-[#8b1726]' : 'text-[#f3d485]'
                }`}
              >
                {valueFormatter(hero)}
              </div>
              <div
                className={`text-[9px] font-bold tracking-wider uppercase ${
                  heroTone === 'brass' ? 'text-[#5a4217]' : 'text-[#f0d9dc]'
                }`}
              >
                {valueSuffix}
              </div>
            </div>
          </div>
        </div>
      ) : null}

      {/* #2–#6 Runner-Up Engraved Ledger */}
      <div className="space-y-1.5">
        {runners.map((e, idx) => (
          <div
            key={`${e.season}-${e.week}-${e.owner}-${idx}`}
            className="flex items-center justify-between gap-2 rounded-lg border border-[#e6dcc8] bg-[#faf6ee] px-2.5 py-1.5 text-xs"
          >
            <div className="min-w-0">
              <div className="truncate font-semibold text-[#1c1915]">
                #{idx + 2} @{e.owner}{' '}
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

function TopScoreMonumentCard({
  entry,
  rank,
  isExpanded,
  onToggle,
  onSelectTeam,
  colorMap,
  featured = false,
  variant = 'high',
}: {
  entry: LeagueRecordEntry;
  rank: number;
  isExpanded: boolean;
  onToggle: () => void;
  onSelectTeam: (owner: string) => void;
  colorMap: Record<string, string>;
  featured?: boolean;
  variant?: 'high' | 'low';
}) {
  const isLow = variant === 'low';
  const starters = entry.starters ?? [];
  const spotlightPlayer =
    starters.length > 0
      ? isLow
        ? [...starters].sort((a, b) => a.points - b.points)[0]
        : [...starters].sort((a, b) => b.points - a.points)[0]
      : null;
  const zeroPointCount = isLow ? starters.filter((p) => p.points <= 0).length : 0;
  const starterTotal = starters.reduce((sum, p) => sum + p.points, 0);

  const rankBadge = isLow
    ? rank === 1
      ? '💀 #1 ALL-TIME LOW'
      : rank === 2
        ? '🚽 #2 Lowest'
        : rank === 3
          ? '🥶 #3 Lowest'
          : `#${rank} Lowest`
    : rank === 1
      ? '👑 #1 ALL-TIME RECORD'
      : rank === 2
        ? '🥈 #2'
        : rank === 3
          ? '🥉 #3'
          : `#${rank}`;

  const cardShellClass = featured
    ? isLow
      ? 'border-2 border-rose-300/75 bg-[#fffdf9] text-[#1c1915] shadow-lg shadow-black/35'
      : 'border-2 border-[#f3d485] bg-gradient-to-br from-[#fff9e8] via-[#fffdf9] to-[#f9eed5] text-[#1c1915] shadow-lg shadow-black/30'
    : isLow
      ? 'border border-rose-300/60 bg-[#fffdf9] text-[#1c1915] shadow-sm'
      : rank === 2
        ? 'border border-stone-300 bg-[#fffdf9] text-[#1c1915] shadow-md'
        : rank === 3
          ? 'border border-orange-300 bg-[#fffdf9] text-[#1c1915] shadow-md'
          : 'border border-[#d4a84f]/45 bg-[#fffdf9] text-[#1c1915] shadow-sm';

  const wonGame = entry.margin !== null && entry.margin > 0;
  const lostGame = entry.margin !== null && entry.margin < 0;

  return (
    <div className={`overflow-hidden rounded-2xl transition ${cardShellClass}`}>
      {/* Clickable Summary Header */}
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={isExpanded}
        className={`flex w-full flex-col gap-2.5 text-left transition ${
          featured
            ? isLow
              ? 'chianti-velvet-banner px-4 py-3.5 text-[#fffdf9] sm:px-5 sm:py-4'
              : 'brass-plaque px-4 py-3.5 sm:px-5 sm:py-4'
            : isLow
              ? 'px-3.5 py-3 hover:bg-rose-50/55'
              : 'px-3.5 py-3 hover:bg-[#faf5ea]'
        }`}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <span
                className={`inline-flex items-center rounded-full px-2 py-0.5 font-mono text-[10px] font-black uppercase ${
                  featured && isLow
                    ? 'bg-[#f3d485] text-[#5e0f18] shadow-2xs'
                    : featured
                      ? 'bg-[#8b1726] text-[#f3d485] shadow-2xs'
                      : isLow
                        ? 'border border-rose-300 bg-rose-50 text-[#a61c2b]'
                        : rank === 2
                          ? 'border border-stone-300 bg-stone-100 text-stone-800'
                          : rank === 3
                            ? 'border border-orange-300 bg-orange-50 text-orange-900'
                            : 'border border-[#d6be88] bg-[#f4ebda] text-[#5c3906]'
                }`}
              >
                {rankBadge}
              </span>
              <span
                className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-bold ${
                  featured && isLow
                    ? 'bg-black/25 text-[#f3d485]'
                    : featured
                      ? 'bg-black/10 text-[#4f3a15]'
                      : 'bg-[#f4ebda] text-[#5e523f]'
                }`}
              >
                {entry.season} · Wk {entry.week}
                {entry.isPlayoff ? ' PO' : ''}
              </span>
              {entry.opponentOwner ? (
                <span
                  className={`text-[10.5px] font-medium ${
                    featured && isLow
                      ? 'text-rose-100/90'
                      : featured
                        ? 'text-[#4f3a15]'
                        : 'text-[#645b4e]'
                  }`}
                >
                  {wonGame ? 'def.' : lostGame ? 'lost to' : 'vs'} @{entry.opponentOwner}{' '}
                  {entry.opponentPoints !== null ? (
                    <span className="font-mono">
                      ({entry.opponentPoints.toFixed(1)})
                    </span>
                  ) : null}
                </span>
              ) : null}
            </div>

            <div className="mt-1.5 flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
              <span
                className={`truncate font-serif font-black ${
                  featured && isLow
                    ? 'text-xl text-[#fffdf9] sm:text-2xl'
                    : featured
                      ? 'text-xl text-[#1c1915] sm:text-2xl'
                      : 'text-base text-[#1c1915]'
                }`}
              >
                {entry.teamName}
              </span>
              <span
                className={`inline-flex items-center gap-1 text-xs font-semibold ${
                  featured && isLow
                    ? 'text-[#f3d485]'
                    : featured
                      ? 'text-[#5a4217]'
                      : 'text-[#645b4e]'
                }`}
              >
                <span
                  className="h-2 w-2 rounded-full"
                  style={{ backgroundColor: colorMap[entry.owner] ?? '#9e1f2e' }}
                />
                @{entry.owner}
              </span>
            </div>
          </div>

          <div className="shrink-0 text-right">
            <div
              className={`font-mono font-black tracking-tight ${
                featured && isLow
                  ? 'text-2xl text-[#f3d485] sm:text-3xl'
                  : featured
                    ? 'text-2xl text-[#8b1726] sm:text-3xl'
                    : isLow
                      ? 'text-xl text-[#a61c2b]'
                      : 'text-xl text-[#146c43]'
              }`}
            >
              {entry.points.toFixed(2)}
            </div>
            <div
              className={`font-mono text-[9.5px] font-bold uppercase ${
                featured && isLow
                  ? 'text-rose-100/80'
                  : featured
                    ? 'text-[#5a4217]'
                    : 'text-[#787062]'
              }`}
            >
              total pts
            </div>
          </div>
        </div>

        {/* MVP / Biggest Dud Teaser + Lineup Toggle Footer */}
        <div
          className={`flex flex-wrap items-center justify-between gap-2 border-t pt-2 text-[11px] ${
            featured && isLow
              ? 'border-[#f3d485]/25'
              : featured
                ? 'border-[#b8821d]/35'
                : 'border-[#ece3d1]'
          }`}
        >
          {spotlightPlayer ? (
            <span
              className={`inline-flex min-w-0 items-center gap-1 font-medium ${
                featured && isLow
                  ? 'text-rose-100'
                  : featured
                    ? 'text-[#4f3a15]'
                    : 'text-[#473f33]'
              }`}
            >
              {isLow ? (
                <TrendingDown
                  className={`h-3.5 w-3.5 shrink-0 ${
                    featured ? 'text-[#f3d485]' : 'text-[#a61c2b]'
                  }`}
                />
              ) : (
                <Flame
                  className={`h-3.5 w-3.5 shrink-0 ${
                    featured ? 'text-[#9e1f2e]' : 'text-[#d97706]'
                  }`}
                />
              )}
              <span className="truncate">
                {isLow ? 'Dud' : 'MVP'}:{' '}
                <strong className={featured && isLow ? 'text-white' : 'text-[#1c1915]'}>
                  {spotlightPlayer.playerName}
                </strong>{' '}
                <span
                  className={`font-mono font-bold ${
                    featured && isLow
                      ? 'text-[#f3d485]'
                      : isLow
                        ? 'text-[#a61c2b]'
                        : 'text-[#146c43]'
                  }`}
                >
                  ({spotlightPlayer.points.toFixed(2)})
                </span>
                {isLow && zeroPointCount > 0 ? (
                  <span
                    className={`ml-1.5 font-mono text-[10px] ${
                      featured ? 'text-rose-200' : 'text-[#a61c2b]'
                    }`}
                  >
                    · {zeroPointCount} goose egg{zeroPointCount === 1 ? '' : 's'}
                  </span>
                ) : null}
              </span>
            </span>
          ) : (
            <span
              className={`text-[10.5px] ${
                featured && isLow ? 'text-rose-100/80' : 'text-[#787062]'
              }`}
            >
              {entry.margin !== null
                ? `${entry.margin >= 0 ? '+' : ''}${entry.margin.toFixed(2)} margin`
                : isLow
                  ? 'Single-week disaster'
                  : 'Single-week explosion'}
            </span>
          )}

          <span
            className={`inline-flex shrink-0 items-center gap-1 rounded-lg px-2 py-0.5 text-[10.5px] font-bold ${
              featured && isLow
                ? 'bg-[#f3d485] text-[#5e0f18]'
                : featured
                  ? 'bg-[#1c1915] text-[#f3d485]'
                  : isLow
                    ? 'border border-rose-300 bg-rose-50 text-[#9e1f2e]'
                    : 'border border-[#d6be88] bg-[#f8f3e8] text-[#3b352c]'
            }`}
          >
            <span>
              {isExpanded
                ? 'Hide Team & Points'
                : `Show Team${starters.length > 0 ? ` (${starters.length})` : ''}`}
            </span>
            {isExpanded ? (
              <ChevronUp className="h-3 w-3" />
            ) : (
              <ChevronDown className="h-3 w-3" />
            )}
          </span>
        </div>
      </button>

      {/* Expandable Starting Lineup & Player Points Breakdown */}
      {isExpanded ? (
        <div className="border-t border-[#e2d3b5] bg-[#faf6ee] px-3.5 py-3 sm:px-4">
          <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2 text-[11px]">
            <div className="flex items-center gap-1.5 font-semibold text-[#3b352c]">
              <Users className="h-3.5 w-3.5 text-[#9e1f2e]" />
              <span>
                {entry.teamName} — {entry.season} Week {entry.week} Starters
              </span>
            </div>
            <button
              type="button"
              onClick={() => onSelectTeam(entry.owner)}
              className="font-semibold text-[#9e1f2e] underline decoration-[#d6be88] hover:text-[#7a1622]"
            >
              Open @{entry.owner}&apos;s Roster →
            </button>
          </div>

          {starters.length === 0 ? (
            <div className="rounded-lg border border-dashed border-[#dfd2b8] bg-[#fffdf9] py-4 text-center text-xs text-[#787062]">
              Starter breakdown unavailable for this matchup.
            </div>
          ) : (
            <div className="grid gap-1.5 sm:grid-cols-2 lg:grid-cols-3">
              {starters.map((player, pIdx) => {
                const pctOfTeam =
                  entry.points > 0
                    ? Math.max(0, Math.min(100, (player.points / entry.points) * 100))
                    : 0;
                const isBoom = !isLow && player.points >= 25;
                const isBust = isLow && player.points < 5;
                return (
                  <div
                    key={`${entry.leagueId}-${entry.week}-${entry.rosterId}-${player.playerName}-${pIdx}`}
                    className={`rounded-lg border px-2.5 py-1.5 text-xs ${
                      isBust
                        ? 'border-rose-300 bg-rose-50/80'
                        : isBoom
                          ? 'border-amber-300 bg-amber-50/75'
                          : 'border-[#e6dcc8] bg-[#fffdf9]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-1.5">
                        <PositionBadge position={player.position} />
                        <span className="truncate font-semibold text-[#1c1915]">
                          {player.playerName}
                        </span>
                        {player.nflTeam ? (
                          <span className="shrink-0 font-mono text-[10px] text-[#787062]">
                            {player.nflTeam}
                          </span>
                        ) : null}
                      </div>

                      <div className="shrink-0 text-right font-mono">
                        <span
                          className={`text-xs font-bold ${
                            isBust
                              ? 'text-[#a61c2b]'
                              : isBoom
                                ? 'text-[#9e1f2e]'
                                : player.points >= 15
                                  ? 'text-[#146c43]'
                                  : 'text-[#1c1915]'
                          }`}
                        >
                          {player.points.toFixed(2)}
                        </span>
                        {player.projectedPoints !== null && player.projectedPoints > 0 ? (
                          <span className="ml-1 text-[10px] text-[#787062]">
                            (p:{player.projectedPoints.toFixed(1)})
                          </span>
                        ) : null}
                      </div>
                    </div>

                    {/* Subtle Player Share Bar */}
                    <div className="mt-1 h-1 w-full overflow-hidden rounded-full bg-[#ece3d1]">
                      <div
                        className={`h-full rounded-full ${
                          isBust
                            ? 'bg-[#a61c2b]'
                            : isBoom
                              ? 'bg-[#9e1f2e]'
                              : 'bg-[#146c43]/75'
                        }`}
                        style={{ width: `${Math.max(3, pctOfTeam)}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Box Score Footer */}
          <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-[#e6dcc8] pt-2 font-mono text-[11px] text-[#5e523f]">
            <span>
              {starters.length} starters · Sum:{' '}
              <strong className="text-[#1c1915]">{starterTotal.toFixed(2)} pts</strong>
            </span>
            {entry.margin !== null ? (
              <span
                className={
                  entry.margin >= 0 ? 'font-bold text-[#146c43]' : 'font-bold text-[#a61c2b]'
                }
              >
                {entry.margin >= 0 ? 'Won' : 'Lost'} by {Math.abs(entry.margin).toFixed(2)} pts
              </span>
            ) : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}

function CozyWoodenTrophyBay({
  shelfTitle,
  shelfKicker,
  awards,
  tone,
}: {
  shelfTitle: string;
  shelfKicker: string;
  awards: TrophyAwardItem[];
  tone: 'felt' | 'shame';
}) {
  // Group into physical shelf rows of up to 3 figurines per wooden plank
  const rows: TrophyAwardItem[][] = [];
  for (let i = 0; i < awards.length; i += 3) {
    rows.push(awards.slice(i, i + 3));
  }

  return (
    <div
      className={`relative border-t border-[#1e1007] first:border-t-0 ${
        tone === 'shame' ? 'cozy-alcove-shame' : 'cozy-alcove-felt'
      }`}
    >
      {/* Recessed Brass Shelf Header Strip */}
      <div className="relative z-10 flex items-center justify-between gap-2 px-4 pt-3.5 sm:px-6">
        <div className="flex items-center gap-2">
          <span
            className={`inline-block h-2 w-2 rounded-full ${
              tone === 'shame'
                ? 'bg-rose-400 shadow-[0_0_8px_rgba(251,113,133,0.9)]'
                : 'bg-[#f7dc94] shadow-[0_0_8px_rgba(247,220,148,0.9)]'
            }`}
          />
          <span
            className={`font-serif text-xs font-black tracking-[0.14em] uppercase ${
              tone === 'shame' ? 'text-rose-200' : 'text-[#f3d485]'
            }`}
          >
            {shelfTitle}
          </span>
        </div>
        <span
          className={`font-mono text-[9.5px] tracking-wider uppercase ${
            tone === 'shame' ? 'text-rose-200/70' : 'text-[#cbbca0]/75'
          }`}
        >
          {shelfKicker}
        </span>
      </div>

      {/* Physical 3D Wooden Shelf Rows */}
      <div>
        {rows.map((row, rowIdx) => (
          <div key={`${shelfTitle}-row-${rowIdx}`} className="relative pt-3">
            {/* Trophies Standing Directly on the Shelf Surface (NO boxy card borders!) */}
            <div
              className={`relative z-10 grid grid-cols-1 items-end gap-x-5 gap-y-6 px-4 sm:px-7 ${
                row.length === 1
                  ? 'sm:grid-cols-1'
                  : row.length === 2
                    ? 'sm:grid-cols-2'
                    : 'sm:grid-cols-2 lg:grid-cols-3'
              }`}
            >
              {row.map((award, idx) => (
                <CozyTrophyOnShelf
                  key={`${award.type}-${award.season}-${award.label}-${idx}`}
                  award={award}
                  isShameBay={tone === 'shame'}
                />
              ))}
            </div>

            {/* Physical 3D Perspective Walnut Wood Shelf Plank Directly Beneath the Trophies */}
            <div className="relative -mt-3">
              {/* Top lit horizontal wood shelf deck */}
              <div
                aria-hidden="true"
                className="cozy-shelf-deck mx-1 h-5 rounded-t-[3px] sm:mx-2 sm:h-6"
              />
              {/* Thick carved front wood fascia edge */}
              <div
                aria-hidden="true"
                className="cozy-shelf-fascia relative h-4 border-t border-[#f3d485]/25 sm:h-5"
              >
                <div className="mx-auto flex h-full max-w-xs items-center justify-between px-8 opacity-40">
                  <span className="h-1.5 w-1.5 rounded-full bg-[#f3d485]" />
                  <span className="h-1.5 w-1.5 rounded-full bg-[#f3d485]" />
                </div>
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function CozyTrophyOnShelf({
  award,
  isShameBay,
}: {
  award: TrophyAwardItem;
  isShameBay: boolean;
}) {
  const isShame = Boolean(award.isShame) || isShameBay;
  const isKeeper = award.type === 'keeper_championship';
  const isSilver = isKeeper || award.type === 'runner_up';

  const plaqueClass = isShame
    ? 'cozy-shame-plaque border-rose-300/50 text-rose-50'
    : isSilver
      ? 'cozy-silver-plaque border-slate-100/80 text-slate-950'
      : 'cozy-brass-plaque border-[#fff3c4]/75 text-[#1c1409]';

  const titleClass = isShame
    ? 'text-[#fde68a] font-black'
    : isSilver
      ? 'text-slate-950 font-black'
      : 'text-[#1c1308] font-black';

  const detailClass = isShame
    ? 'text-rose-100/85'
    : isSilver
      ? 'text-slate-700 font-medium'
      : 'text-[#4e3410] font-medium';

  const yearPillClass = isShame
    ? 'bg-black/45 text-rose-200 border border-rose-300/40'
    : isSilver
      ? 'bg-slate-900 text-slate-100'
      : 'bg-[#6e1320] text-[#fde68a]';

  return (
    <div className="group relative flex flex-col items-center">
      {/* Overhead Warm Lamp Puck + Volumetric Light Cone */}
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute -top-2 inset-x-0 bottom-4 ${
          isShame ? 'cozy-sconce-glow-shame' : 'cozy-sconce-glow'
        }`}
      />
      <div
        aria-hidden="true"
        className={`mb-1 h-1.5 w-12 rounded-b-full ${
          isShame
            ? 'bg-rose-300/85 shadow-[0_2px_14px_rgba(251,113,133,0.95)]'
            : 'bg-[#fef08a]/90 shadow-[0_2px_16px_rgba(253,224,71,0.95)]'
        }`}
      />

      {/* Sculpted 3D Miniature Figurine Standing Freely in the Alcove */}
      <div className="relative flex flex-col items-center pt-1 pb-2">
        <div className="relative z-10 transition-transform duration-300 ease-out group-hover:-translate-y-2 group-hover:scale-[1.06]">
          <TrophyFigurine award={award} className="h-40 w-40 sm:h-44 sm:w-44" />
        </div>
        {/* Realistic Ambient Occlusion Contact Shadow on the Wooden Shelf */}
        <div
          aria-hidden="true"
          className="-mt-3 h-4 w-32 rounded-full bg-black/75 blur-[6px] transition-all duration-300 group-hover:w-28 group-hover:opacity-55"
        />
      </div>

      {/* Engraved Brass / Silver Museum Nameplate Resting on the Front Shelf Edge */}
      <div
        className={`relative z-20 -mt-1 mb-1 w-full max-w-[270px] rounded-xl border px-3 py-2 transition duration-200 group-hover:brightness-105 ${plaqueClass}`}
      >
        {/* Tiny Brass Corner Rivets */}
        <span aria-hidden="true" className="absolute top-1.5 left-1.5 h-1 w-1 rounded-full bg-black/35" />
        <span aria-hidden="true" className="absolute top-1.5 right-1.5 h-1 w-1 rounded-full bg-black/35" />
        <span aria-hidden="true" className="absolute bottom-1.5 left-1.5 h-1 w-1 rounded-full bg-black/35" />
        <span aria-hidden="true" className="absolute right-1.5 bottom-1.5 h-1 w-1 rounded-full bg-black/35" />

        <div className="flex items-center gap-2.5">
          {award.imageUrl ? (
            <SleeperLogoBadge
              src={award.imageUrl}
              alt={`${award.label} crest`}
              fallbackEmoji={award.icon ?? '🏆'}
              size="sm"
              ringClassName={
                isShame
                  ? 'border-rose-300/80'
                  : isSilver
                    ? 'border-slate-500'
                    : 'border-[#7c1322]'
              }
            />
          ) : null}
          <div className="min-w-0 flex-1">
            <div className="flex items-center justify-between gap-1.5">
              <div className={`truncate font-serif text-[13px] leading-tight ${titleClass}`}>
                {award.label}
              </div>
              <span
                className={`shrink-0 rounded px-1.5 py-0.5 font-mono text-[9.5px] font-black leading-none ${yearPillClass}`}
              >
                {isKeeper ? `${award.season} K` : award.season}
              </span>
            </div>
            <div className={`mt-0.5 truncate text-[10.5px] leading-snug ${detailClass}`}>
              {award.detail}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function SleeperLogoBadge({
  src,
  alt,
  fallbackEmoji,
  cornerBadge,
  size = 'sm',
  imageFit = 'cover',
  ringClassName = 'border-[#f3d485]',
}: {
  src?: string | null;
  alt: string;
  fallbackEmoji: string;
  cornerBadge?: string;
  size?: 'sm' | 'md' | 'lg';
  imageFit?: 'cover' | 'contain';
  ringClassName?: string;
}) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const showImage = Boolean(src) && failedSrc !== src;

  const sizeClass =
    size === 'lg'
      ? 'h-14 w-14'
      : size === 'md'
        ? 'h-10 w-10'
        : 'h-9 w-9';

  const fallbackTextClass =
    size === 'lg'
      ? 'text-2xl'
      : size === 'md'
        ? 'text-lg'
        : 'text-xl';

  const badgeSizeClass =
    size === 'lg'
      ? 'h-6 w-6 text-xs -right-1 -bottom-1'
      : 'h-4.5 w-4.5 text-[10px] -right-1 -bottom-1';

  if (!showImage) {
    return (
      <span
        className={`inline-flex shrink-0 items-center justify-center leading-none ${
          size === 'lg'
            ? 'h-14 w-14 rounded-full border-2 border-[#f3d485]/60 bg-black/35 shadow-md'
            : size === 'md'
              ? 'wax-seal h-10 w-10 rounded-full border border-[#f3d485]/70'
              : 'h-9 w-9'
        } ${fallbackTextClass}`}
      >
        {fallbackEmoji}
      </span>
    );
  }

  const containPaddingClass =
    size === 'lg' ? 'p-2.5' : size === 'md' ? 'p-2' : 'p-1.5';

  return (
    <span className={`relative inline-flex shrink-0 ${sizeClass}`}>
      {imageFit === 'contain' ? (
        <span
          className={`flex h-full w-full items-center justify-center overflow-hidden rounded-full border-2 bg-[#0c1b12] shadow-md ${containPaddingClass} ${ringClassName}`}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={src!}
            alt={alt}
            loading="lazy"
            referrerPolicy="no-referrer"
            onError={() => setFailedSrc(src ?? null)}
            className="h-full w-full object-contain drop-shadow"
          />
        </span>
      ) : (
        /* eslint-disable-next-line @next/next/no-img-element */
        <img
          src={src!}
          alt={alt}
          loading="lazy"
          referrerPolicy="no-referrer"
          onError={() => setFailedSrc(src ?? null)}
          className={`h-full w-full rounded-full border-2 bg-[#14100c] object-cover shadow-md ${ringClassName}`}
        />
      )}
      {cornerBadge ? (
        <span
          aria-hidden="true"
          className={`absolute flex items-center justify-center rounded-full border border-[#f3d485]/80 bg-[#14100c] leading-none shadow-sm ${badgeSizeClass}`}
        >
          {cornerBadge}
        </span>
      ) : null}
    </span>
  );
}

function StadiumPennantBanner({
  variant,
  tier = 'flank',
  className = '',
  emblem,
  emblemImageUrl,
  emblemAlt,
  emblemFit = 'cover',
  kicker,
  title,
  subtitle,
  years,
  primaryEraLabel,
  secondaryYears,
  emptyText,
}: {
  variant: 'championship' | 'division' | 'playoffs' | 'shame';
  tier?: 'primary' | 'flank' | 'shame';
  className?: string;
  emblem: string;
  emblemImageUrl?: string | null;
  emblemAlt?: string;
  emblemFit?: 'cover' | 'contain';
  kicker: string;
  title: string;
  subtitle: string;
  years: number[];
  primaryEraLabel?: string;
  secondaryYears?: { label: string; years: number[] };
  emptyText: string;
}) {
  const hasPrimaryYears = years.length > 0;
  const hasSecondaryYears = (secondaryYears?.years.length ?? 0) > 0;
  const hasAnyYears = hasPrimaryYears || hasSecondaryYears;
  const isKeeperOnlyChamp =
    variant === 'championship' && !hasPrimaryYears && hasSecondaryYears;

  const bannerSrc = isKeeperOnlyChamp
    ? '/banners/banner_keeper.png'
    : variant === 'championship'
      ? '/banners/banner_championship.png'
      : variant === 'division'
        ? '/banners/banner_division.png'
        : variant === 'shame'
          ? '/banners/banner_shame.png'
          : '/banners/banner_playoffs.png';

  const widthClass =
    tier === 'primary'
      ? 'w-[232px] sm:w-[258px]'
      : tier === 'shame'
        ? 'w-[196px] sm:w-[208px]'
        : 'w-[204px] sm:w-[220px]';

  const chainDropClass =
    tier === 'primary'
      ? 'h-0'
      : tier === 'shame'
        ? 'h-0 sm:h-11'
        : 'h-0 sm:h-8';

  return (
    <div
      className={`group relative shrink-0 select-none transition duration-300 ease-out hover:-translate-y-1 hover:scale-[1.025] ${widthClass} ${className} ${
        hasAnyYears ? '' : 'opacity-65 saturate-[0.65] hover:opacity-85'
      }`}
    >
      {/* Overhead Miniature Brass Sconce Puck Casting Warm Glow Down the Cloth */}
      <div
        aria-hidden="true"
        className={`mx-auto h-1.5 rounded-b-full ${
          tier === 'primary' ? 'w-16' : 'w-12'
        } ${
          !hasAnyYears
            ? 'bg-amber-200/20'
            : variant === 'shame'
              ? 'bg-rose-300/80 shadow-[0_2px_14px_rgba(251,113,133,0.9)]'
              : isKeeperOnlyChamp
                ? 'bg-slate-200/85 shadow-[0_2px_14px_rgba(226,232,240,0.85)]'
                : 'bg-[#fef08a]/90 shadow-[0_2px_16px_rgba(253,224,71,0.95)]'
        }`}
      />

      {/* Extended Antique Brass Suspension Chains for Flanking/Lower Banners */}
      {tier !== 'primary' ? (
        <div
          aria-hidden="true"
          className={`mx-auto hidden w-[64%] items-stretch justify-between sm:flex ${chainDropClass}`}
        >
          <span className="w-[3px] bg-[repeating-linear-gradient(180deg,#e6c271_0px,#e6c271_4px,#6b4e1c_4px,#6b4e1c_6px)] opacity-85 shadow-xs" />
          <span className="w-[3px] bg-[repeating-linear-gradient(180deg,#e6c271_0px,#e6c271_4px,#6b4e1c_4px,#6b4e1c_6px)] opacity-85 shadow-xs" />
        </div>
      ) : null}

      {/* 3D Sculpted Plush Velvet / Wool-Felt Hanging Banner (420x750 tall pennant) */}
      <div className="relative -mt-1 aspect-[420/750] w-full">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={bannerSrc}
          alt=""
          aria-hidden="true"
          loading="lazy"
          decoding="async"
          className="pointer-events-none h-full w-full object-contain drop-shadow-[0_18px_20px_rgba(0,0,0,0.78)]"
        />

        {/* Stitched Embroidered Content Overlay Centered Safely Inside the Straight Cloth Piping */}
        <div className="absolute inset-x-[22%] top-[19%] bottom-[24%] flex flex-col items-center justify-center gap-2 overflow-hidden text-center">
          {/* Crest Medallion + Stitched Title */}
          <div className="flex w-full flex-col items-center">
            <SleeperLogoBadge
              src={emblemImageUrl}
              alt={emblemAlt ?? title}
              fallbackEmoji={emblem}
              cornerBadge={isKeeperOnlyChamp ? '🛡️' : emblem}
              size={tier === 'primary' ? 'md' : 'sm'}
              imageFit={emblemFit}
              ringClassName={
                isKeeperOnlyChamp
                  ? 'border-slate-200 shadow-lg'
                  : variant === 'shame'
                    ? 'border-rose-300/85 shadow-lg'
                    : 'border-[#f3d485] shadow-lg'
              }
            />
            <div
              className={`mt-1.5 text-[8px] font-bold tracking-[0.22em] uppercase drop-shadow-[0_1px_2px_rgba(0,0,0,0.9)] ${
                isKeeperOnlyChamp ? 'text-slate-200' : 'text-[#f3d485]'
              }`}
            >
              {kicker}
            </div>
            <div
              className={`mt-0.5 font-serif leading-[1.12] font-black tracking-wide text-[#fffdf9] uppercase drop-shadow-[0_2px_3px_rgba(0,0,0,0.85)] ${
                tier === 'primary' ? 'text-[13.5px]' : 'text-[12px]'
              }`}
            >
              {title}
            </div>

            <div className="my-1.5 flex w-full items-center gap-1.5 px-1">
              <span
                className={`h-px flex-1 ${
                  isKeeperOnlyChamp ? 'bg-slate-200/45' : 'bg-[#f3d485]/45'
                }`}
              />
              <span
                className={`font-serif text-[8.5px] ${
                  isKeeperOnlyChamp ? 'text-slate-200' : 'text-[#f3d485]'
                }`}
              >
                ♦
              </span>
              <span
                className={`h-px flex-1 ${
                  isKeeperOnlyChamp ? 'bg-slate-200/45' : 'bg-[#f3d485]/45'
                }`}
              />
            </div>

            <div className="line-clamp-2 text-[9px] leading-[1.18] font-semibold text-[#efe4cf] drop-shadow-[0_1px_2px_rgba(0,0,0,0.9)]">
              {subtitle}
            </div>
          </div>

          {/* Raised Stitched Metallic Year Patches */}
          <div className="w-full space-y-1">
            {hasAnyYears ? (
              <>
                {hasPrimaryYears ? (
                  <div>
                    {primaryEraLabel ? (
                      <div className="mb-0.5 text-[7.5px] font-extrabold tracking-[0.18em] text-[#f3d485] uppercase drop-shadow">
                        {primaryEraLabel}
                      </div>
                    ) : null}
                    <div className="flex flex-wrap items-center justify-center gap-1">
                      {years.map((yr) => (
                        <span
                          key={yr}
                          className={`rounded px-1.5 py-0.5 font-mono text-[11px] font-black tracking-wider shadow-md ${
                            variant === 'championship'
                              ? 'cozy-brass-plaque border border-[#fff3c4]/80 text-[#1c1308]'
                              : variant === 'division'
                                ? 'border border-[#f3d485]/80 bg-[#071f13]/85 text-[#f7dc94]'
                                : variant === 'shame'
                                  ? 'border border-rose-300/70 bg-black/55 text-rose-200'
                                  : 'border border-[#f3d485]/65 bg-[#1b1109]/80 text-[#fff8e7]'
                          }`}
                        >
                          {yr}
                        </span>
                      ))}
                    </div>
                  </div>
                ) : null}

                {hasSecondaryYears && secondaryYears ? (
                  <div
                    className={
                      hasPrimaryYears ? 'border-t border-slate-200/25 pt-1' : ''
                    }
                  >
                    <div className="mb-0.5 text-[7.5px] font-extrabold tracking-[0.16em] text-slate-200 uppercase drop-shadow">
                      🛡️ {secondaryYears.label}
                    </div>
                    <div className="flex flex-wrap items-center justify-center gap-1">
                      {secondaryYears.years.map((yr) => (
                        <span
                          key={`sec-${yr}`}
                          className="cozy-silver-plaque inline-flex items-center gap-1 rounded border border-white/80 px-1.5 py-0.5 font-mono text-[10.5px] font-black tracking-wider text-slate-950 shadow-md"
                        >
                          <span>{yr}</span>
                          <span className="rounded bg-slate-900 px-1 py-0.2 text-[7px] font-bold text-slate-100 uppercase">
                            Keeper
                          </span>
                        </span>
                      ))}
                    </div>
                  </div>
                ) : null}
              </>
            ) : (
              <div className="font-mono text-[9px] font-bold tracking-wider text-[#d8cbb4]/75 uppercase drop-shadow">
                {emptyText}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
