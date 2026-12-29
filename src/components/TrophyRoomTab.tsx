'use client';

import { useMemo, useState } from 'react';
import { Theater, Trophy } from 'lucide-react';
import { TrophyFigurine } from './TrophyArt';
import {
  CelebrationShowOverlay,
  VelvetCurtainOverlay,
} from './TrophyUnveilingEffects';
import { buildOwnerColorMap } from '@/lib/colors';
import { usePersistedState } from '@/lib/usePersistedState';
import { useNavigateToTeam } from '@/lib/useTeamNavigation';
import type { LeagueHistoryPayload, TrophyAwardItem } from '@/lib/types';

interface TrophyRoomTabProps {
  leagueHistory: LeagueHistoryPayload;
  owners: string[];
  colorMap?: Record<string, string>;
  selectedSeason?: number | 'all';
  initialOwner?: string;
  onSelectTeam?: (owner: string) => void;
}

export function TrophyRoomTab({
  leagueHistory,
  owners,
  colorMap: colorMapProp,
  selectedSeason,
  initialOwner,
  onSelectTeam: onSelectTeamProp,
}: TrophyRoomTabProps) {
  const navigateToTeam = useNavigateToTeam(selectedSeason);
  const onSelectTeam = onSelectTeamProp ?? navigateToTeam;

  const colorMap = useMemo(
    () =>
      colorMapProp ??
      buildOwnerColorMap(owners.length > 0 ? owners : leagueHistory.h2hOwners),
    [colorMapProp, owners, leagueHistory.h2hOwners]
  );

  const [persistedOwner, setPersistedOwner] = usePersistedState<string>(
    'history:cabinetOwner',
    leagueHistory.trophyCabinets?.[0]?.owner ?? leagueHistory.h2hOwners[0] ?? ''
  );

  const validInitialOwner = useMemo(() => {
    if (!initialOwner) return null;
    const match = (leagueHistory.trophyCabinets ?? []).find(
      (c) => c.owner.toLowerCase() === initialOwner.trim().toLowerCase()
    );
    return match ? match.owner : null;
  }, [initialOwner, leagueHistory.trophyCabinets]);

  const [urlOwnerOverride, setUrlOwnerOverride] = useState<string | null>(validInitialOwner);
  const [curtainsOpen, setCurtainsOpen] = useState<boolean>(false);
  const [celebrationShowId, setCelebrationShowId] = useState<number>(0);
  const [celebrationTone, setCelebrationTone] = useState<'gold' | 'shame'>('gold');

  const selectedOwner = urlOwnerOverride ?? persistedOwner;

  const handleSelectCabinetOwner = (owner: string) => {
    setUrlOwnerOverride(null);
    setPersistedOwner(owner);
  };

  const activeCabinet = useMemo(() => {
    const list = leagueHistory.trophyCabinets ?? [];
    if (list.length === 0) return null;
    return list.find((c) => c.owner === selectedOwner) ?? list[0];
  }, [leagueHistory.trophyCabinets, selectedOwner]);

  const scopedCabinet = useMemo(() => {
    if (!activeCabinet) return null;
    const isSingleSeason = typeof selectedSeason === 'number';
    const matchSeason = (s: number) => !isSingleSeason || s === selectedSeason;

    const trophies = activeCabinet.trophies.filter((t) => matchSeason(t.season));
    const pauliesTrophies = trophies.filter((t) => t.source === 'paulies');
    // Group trophies chronologically by season (newest year first), preserving prestige order within each year
    const byYearMap = new Map<number, TrophyAwardItem[]>();
    for (const award of trophies) {
      const list = byYearMap.get(award.season) ?? [];
      list.push(award);
      byYearMap.set(award.season, list);
    }
    const trophyYearGroups = [...byYearMap.entries()]
      .sort(([a], [b]) => b - a)
      .map(([season, awards]) => {
        const isKeeperOnly = awards.every((a) => a.type === 'keeper_championship');
        const leagueCount = awards.filter((a) => a.source !== 'paulies').length;
        const pauliesCount = awards.filter((a) => a.source === 'paulies').length;
        const parts: string[] = [];
        if (leagueCount > 0) {
          parts.push(`♠ ${leagueCount} ${isKeeperOnly ? 'Keeper' : 'League'}`);
        }
        if (pauliesCount > 0) {
          parts.push(`♦ ${pauliesCount} Paulie's`);
        }
        return {
          season,
          shelfTitle: isKeeperOnly ? `${season} · Keeper Era` : `${season} Season`,
          shelfKicker: parts.join(' · ') || `${awards.length} Award${awards.length === 1 ? '' : 's'}`,
          awards,
        };
      });

    const shameAwards = [...activeCabinet.shameAwards]
      .filter((t) => matchSeason(t.season))
      .sort((a, b) => b.season - a.season);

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
      trophyYearGroups,
      pauliesTrophies,
      shameAwards,
      rafterChampYears,
      rafterKeeperChampYears,
      rafterDivisionTitleAwards,
      rafterPlayoffYears,
      rafterToiletBowlAwards,
    };
  }, [activeCabinet, selectedSeason, leagueHistory]);

  if (!scopedCabinet) {
    return (
      <div className="velvet-felt-vault ornate-gilt-frame rounded-3xl border border-[#d4a84f]/60 p-12 text-center text-[#f8f3e9]">
        <Trophy className="mx-auto h-10 w-10 text-[#f3d485]" />
        <h2 className="gold-foil-text mt-3 font-serif text-2xl font-bold">
          Trophy Room Unavailable
        </h2>
        <p className="mt-1.5 text-xs text-[#d9ccb3]">
          Historical Sleeper seasons and trophies have not been synced yet.
        </p>
      </div>
    );
  }

  const handleUnveilCurtains = () => {
    if (curtainsOpen) return;
    const isShameOnly =
      scopedCabinet.trophies.length === 0 && scopedCabinet.shameAwards.length > 0;
    setCurtainsOpen(true);
    setCelebrationTone(isShameOnly ? 'shame' : 'gold');
    setCelebrationShowId((id) => id + 1);
  };

  const handleToggleCurtains = () => {
    if (curtainsOpen) {
      setCurtainsOpen(false);
    } else {
      handleUnveilCurtains();
    }
  };

  return (
    <>
    <CelebrationShowOverlay showId={celebrationShowId} tone={celebrationTone} />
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
                  Franchise Rafters &amp; Trophy Room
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
            All-time stadium rafters and every trophy &amp; Paulie&apos;s Award won by{' '}
            <strong className="text-[#f3d485]">@{scopedCabinet.cabinet.owner}</strong> in{' '}
            {scopedCabinet.scopeLabel.toLowerCase()} · Switch seasons in the top bar or select any
            manager below
          </p>
        </div>

        <div className="flex flex-wrap items-center justify-center gap-2 sm:justify-end">
          <select
            aria-label="Select manager trophy cabinet"
            value={scopedCabinet.cabinet.owner}
            onChange={(e) => handleSelectCabinetOwner(e.target.value)}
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
              onClick={() => handleSelectCabinetOwner(c.owner)}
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
            <button
              type="button"
              onClick={handleToggleCurtains}
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 font-sans text-[11px] font-bold transition ${
                curtainsOpen
                  ? 'border-[#f3d485]/50 bg-[#5e0d1c] text-[#fde68a] hover:border-[#f3d485] hover:bg-[#7d1326]'
                  : 'border-[#fff3c4]/85 bg-gradient-to-b from-[#fae7a8] to-[#c99632] text-[#1c1308] shadow-sm hover:brightness-110'
              }`}
            >
              <Theater className="h-3.5 w-3.5" />
              <span>{curtainsOpen ? 'Close Curtains' : 'Open Curtains'}</span>
            </button>
          </div>
        </div>

        {/* Deeply Recessed Bookcase Bays with Single Velvet Curtain Overlay */}
        <div className="relative min-h-[360px] overflow-hidden rounded-b-2xl border-x-4 border-b-4 border-[#2b170b] bg-[#0a2116] pt-7 sm:pt-8">
          <div
            key={`bookcase-reveal-${celebrationShowId}`}
            className={curtainsOpen && celebrationShowId > 0 ? 'unveil-trophy-rise' : ''}
          >
            {scopedCabinet.trophies.length === 0 ? (
              <div className="cozy-alcove-felt relative px-4 pt-10 pb-8 text-center">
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
                {scopedCabinet.trophyYearGroups.map((group) => (
                  <CozyWoodenTrophyBay
                    key={`year-${group.season}`}
                    shelfTitle={group.shelfTitle}
                    shelfKicker={group.shelfKicker}
                    awards={group.awards}
                    tone="felt"
                  />
                ))}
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

          {/* Single Theatrical Crimson Velvet Curtain Across the Whole Trophy Display Box */}
          <VelvetCurtainOverlay
            isOpen={curtainsOpen}
            onUnveil={handleUnveilCurtains}
            kicker={`${scopedCabinet.scopeLabel} • Trophy Unveiling`}
            headline={`@${scopedCabinet.cabinet.owner}'s Trophy Case`}
            subtext={
              scopedCabinet.trophies.length > 0
                ? `${scopedCabinet.trophies.length} troph${scopedCabinet.trophies.length === 1 ? 'y' : 'ies'}${scopedCabinet.shameAwards.length > 0 ? ` · ${scopedCabinet.shameAwards.length} shame` : ''} waiting behind the velvet`
                : 'Click anywhere on the curtain to drop it & reveal the shelf'
            }
          />
        </div>

        {/* Subtle Carved Bottom Kickplate */}
        <div className="mt-2 flex items-center justify-center gap-2 text-[9px] font-bold tracking-[0.26em] text-[#d9bc82]/65 uppercase">
          <span>♠</span>
          <span>Casa Paulie • Poker &amp; Gridiron Curio</span>
          <span>♦</span>
        </div>
      </div>
    </section>
    </>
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
              <div
                aria-hidden="true"
                className="cozy-shelf-deck mx-1 h-5 rounded-t-[3px] sm:mx-2 sm:h-6"
              />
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

  const yearLabel = isKeeper ? `${award.season} Keeper` : String(award.season);
  const fullHoverText = `${award.label} (${yearLabel})${award.detail ? ` — ${award.detail}` : ''}`;

  return (
    <div
      tabIndex={0}
      title={fullHoverText}
      className="group relative flex flex-col items-center focus:outline-none"
    >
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
        <div className="relative z-10 transition-transform duration-300 ease-out group-hover:-translate-y-2 group-hover:scale-[1.06] group-focus-within:-translate-y-2 group-focus-within:scale-[1.06]">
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
        className={`relative z-20 -mt-1 mb-1 w-full max-w-[320px] rounded-xl border px-3 py-2.5 transition duration-200 group-hover:z-40 group-hover:brightness-105 group-focus-within:z-40 group-focus-within:ring-2 group-focus-within:ring-[#f3d485]/80 ${plaqueClass}`}
      >
        {/* Full-Name Museum Hover Card (always displays complete unwrapped title & detail) */}
        <div
          role="tooltip"
          className={`pointer-events-none invisible absolute bottom-full left-1/2 z-50 mb-2 w-max max-w-[300px] -translate-x-1/2 translate-y-1 rounded-xl border px-3.5 py-2.5 text-left opacity-0 shadow-2xl transition duration-200 group-hover:visible group-hover:translate-y-0 group-hover:opacity-100 group-focus-within:visible group-focus-within:translate-y-0 group-focus-within:opacity-100 ${
            isShame
              ? 'border-rose-300/70 bg-[#2b0c12]/95 text-rose-50'
              : isSilver
                ? 'border-slate-300/80 bg-[#141922]/95 text-slate-50'
                : 'border-[#f3d485]/80 bg-[#1a1109]/95 text-[#fffdf9]'
          }`}
        >
          <div className="flex items-start justify-between gap-2">
            <div
              className={`font-serif text-[13px] leading-snug font-black ${
                isShame
                  ? 'text-rose-100'
                  : isSilver
                    ? 'text-slate-100'
                    : 'text-[#f7dc94]'
              }`}
            >
              {award.label}
            </div>
            <span
              className={`mt-0.5 shrink-0 rounded px-1.5 py-0.5 font-mono text-[9.5px] font-bold leading-none ${
                isShame
                  ? 'border border-rose-300/40 bg-rose-950/90 text-rose-200'
                  : isSilver
                    ? 'border border-slate-300/40 bg-slate-800 text-slate-100'
                    : 'border border-[#f3d485]/40 bg-[#6e1320] text-[#fde68a]'
              }`}
            >
              {yearLabel}
            </span>
          </div>
          {award.detail ? (
            <div className="mt-1 text-[11px] leading-snug text-[#e8dcc4]">
              {award.detail}
            </div>
          ) : null}
          <span
            aria-hidden="true"
            className={`absolute top-full left-1/2 h-2 w-2 -translate-x-1/2 -translate-y-1 rotate-45 border-r border-b ${
              isShame
                ? 'border-rose-300/70 bg-[#2b0c12]'
                : isSilver
                  ? 'border-slate-300/80 bg-[#141922]'
                  : 'border-[#f3d485]/80 bg-[#1a1109]'
            }`}
          />
        </div>

        <span aria-hidden="true" className="absolute top-1.5 left-1.5 h-1 w-1 rounded-full bg-black/35" />
        <span aria-hidden="true" className="absolute top-1.5 right-1.5 h-1 w-1 rounded-full bg-black/35" />
        <span aria-hidden="true" className="absolute bottom-1.5 left-1.5 h-1 w-1 rounded-full bg-black/35" />
        <span aria-hidden="true" className="absolute right-1.5 bottom-1.5 h-1 w-1 rounded-full bg-black/35" />

        <div className="flex items-start gap-2.5">
          {award.imageUrl ? (
            <div className="mt-0.5 shrink-0">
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
            </div>
          ) : null}
          <div className="min-w-0 flex-1">
            <div className="flex items-start justify-between gap-1.5">
              <div className={`line-clamp-2 break-words font-serif text-[13px] leading-snug ${titleClass}`}>
                {award.label}
              </div>
              <span
                className={`mt-0.5 shrink-0 rounded px-1.5 py-0.5 font-mono text-[9.5px] font-black leading-none ${yearPillClass}`}
              >
                {isKeeper ? `${award.season} K` : award.season}
              </span>
            </div>
            <div className={`mt-0.5 line-clamp-2 break-words text-[10.5px] leading-snug ${detailClass}`}>
              {award.detail}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export function SleeperLogoBadge({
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
    size === 'lg' ? 'h-14 w-14' : size === 'md' ? 'h-10 w-10' : 'h-9 w-9';

  const fallbackTextClass =
    size === 'lg' ? 'text-2xl' : size === 'md' ? 'text-lg' : 'text-xl';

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

  const bannerShape = isKeeperOnlyChamp
    ? { xL: 98, xR: 322, yT: 156, yC: 542, yTip: 608 }
    : variant === 'championship'
      ? { xL: 105, xR: 315, yT: 136, yC: 540, yTip: 600 }
      : variant === 'division'
        ? { xL: 98, xR: 322, yT: 146, yC: 535, yTip: 602 }
        : variant === 'shame'
          ? { xL: 106, xR: 314, yT: 142, yC: 540, yTip: 601 }
          : { xL: 103, xR: 317, yT: 148, yC: 528, yTip: 592 };

  const pentagonPoints = `${bannerShape.xL},${bannerShape.yT} ${bannerShape.xR},${bannerShape.yT} ${bannerShape.xR},${bannerShape.yC} 210,${bannerShape.yTip} ${bannerShape.xL},${bannerShape.yC}`;
  const weavePatternId = `banner-weave-${variant}-${isKeeperOnlyChamp ? 'keeper' : 'std'}-${tier}`;
  const stitchStroke = isKeeperOnlyChamp
    ? 'rgba(226, 232, 240, 0.58)'
    : variant === 'shame'
      ? 'rgba(253, 164, 175, 0.52)'
      : 'rgba(243, 212, 133, 0.58)';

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

        {/* Form-Fitting 5-Sided Pentagon Embroidered Weave + Stitched Running Border */}
        <svg
          aria-hidden="true"
          viewBox="0 0 420 750"
          preserveAspectRatio="xMidYMid meet"
          className="pointer-events-none absolute inset-0 h-full w-full"
        >
          <defs>
            <pattern
              id={weavePatternId}
              width="8"
              height="8"
              patternUnits="userSpaceOnUse"
              patternTransform="rotate(45)"
            >
              <line
                x1="0"
                y1="0"
                x2="0"
                y2="8"
                stroke="rgba(255, 248, 224, 0.085)"
                strokeWidth="1.2"
              />
              <line
                x1="4"
                y1="0"
                x2="4"
                y2="8"
                stroke="rgba(0, 0, 0, 0.14)"
                strokeWidth="1.2"
              />
              <line
                x1="0"
                y1="4"
                x2="8"
                y2="4"
                stroke="rgba(0, 0, 0, 0.09)"
                strokeWidth="1"
              />
            </pattern>
          </defs>
          {/* Woven wool-felt twill fill clipped strictly to the pentagon cloth */}
          <polygon points={pentagonPoints} fill={`url(#${weavePatternId})`} />
          {/* Recessed dark stitch shadow underneath the thread */}
          <polygon
            points={pentagonPoints}
            fill="none"
            stroke="rgba(0, 0, 0, 0.55)"
            strokeWidth="2.4"
            strokeDasharray="7 5"
            strokeLinecap="round"
            strokeLinejoin="round"
            transform="translate(0, 1.5)"
          />
          {/* Raised metallic running-stitch border hugging the banner silhouette */}
          <polygon
            points={pentagonPoints}
            fill="none"
            stroke={stitchStroke}
            strokeWidth="2"
            strokeDasharray="7 5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>

        {/* Stitched Embroidered Content Overlay Centered Safely Inside the Straight Cloth Piping */}
        <div className="absolute inset-x-[22%] top-[19%] bottom-[24%] flex flex-col items-center justify-center gap-2 overflow-hidden text-center">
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
                  ? 'border-slate-200 shadow-lg ring-2 ring-slate-200/25 ring-offset-1 ring-offset-transparent'
                  : variant === 'shame'
                    ? 'border-rose-300/85 shadow-lg ring-2 ring-rose-300/25 ring-offset-1 ring-offset-transparent'
                    : 'border-[#f3d485] shadow-lg ring-2 ring-[#f3d485]/30 ring-offset-1 ring-offset-transparent'
              }
            />
            <div
              className={`mt-1.5 text-[8px] font-extrabold tracking-[0.22em] uppercase ${
                isKeeperOnlyChamp
                  ? 'banner-embroidered-silver'
                  : variant === 'shame'
                    ? 'banner-embroidered-rose'
                    : 'banner-embroidered-gold'
              }`}
            >
              {kicker}
            </div>
            <div
              className={`banner-embroidered-ivory mt-0.5 font-serif leading-[1.12] font-black tracking-wide uppercase ${
                tier === 'primary' ? 'text-[14px]' : 'text-[12.5px]'
              }`}
            >
              {title}
            </div>

            <div className="my-1.5 flex w-full items-center gap-1.5 px-1">
              <span
                className={`h-0 flex-1 border-t border-dashed ${
                  isKeeperOnlyChamp
                    ? 'border-slate-200/55'
                    : variant === 'shame'
                      ? 'border-rose-300/50'
                      : 'border-[#f3d485]/60'
                }`}
              />
              <span
                className={`font-serif text-[9px] ${
                  isKeeperOnlyChamp
                    ? 'banner-embroidered-silver'
                    : variant === 'shame'
                      ? 'banner-embroidered-rose'
                      : 'banner-embroidered-gold'
                }`}
              >
                ✦
              </span>
              <span
                className={`h-0 flex-1 border-t border-dashed ${
                  isKeeperOnlyChamp
                    ? 'border-slate-200/55'
                    : variant === 'shame'
                      ? 'border-rose-300/50'
                      : 'border-[#f3d485]/60'
                }`}
              />
            </div>

            <div
              title={subtitle}
              className="banner-embroidered-ivory line-clamp-2 text-[9.5px] leading-[1.2] font-bold"
            >
              {subtitle}
            </div>
          </div>

          {/* Script Embroidered Metallic Championship Years Stitched Directly on Cloth */}
          <div className="w-full space-y-1.5">
            {hasAnyYears ? (
              <>
                {hasPrimaryYears ? (
                  <div>
                    {primaryEraLabel ? (
                      <div className="banner-embroidered-gold mb-0.5 text-[7.5px] font-extrabold tracking-[0.18em] uppercase">
                        {primaryEraLabel}
                      </div>
                    ) : null}
                    <div className="flex flex-wrap items-center justify-center gap-x-1.5 gap-y-0.5 px-0.5">
                      {years.map((yr, idx) => (
                        <span key={yr} className="inline-flex items-center gap-1.5">
                          {idx > 0 ? (
                            <span
                              aria-hidden="true"
                              className={`text-[8px] ${
                                variant === 'shame'
                                  ? 'banner-embroidered-rose'
                                  : 'banner-embroidered-gold'
                              }`}
                            >
                              ✦
                            </span>
                          ) : null}
                          <span
                            className={`font-script inline-block px-1.5 leading-none font-bold italic ${
                              tier === 'primary'
                                ? 'text-[24px] sm:text-[27px]'
                                : 'text-[20px] sm:text-[22px]'
                            } ${
                              variant === 'shame'
                                ? 'banner-embroidered-rose'
                                : variant === 'playoffs'
                                  ? 'banner-embroidered-ivory'
                                  : 'banner-embroidered-gold'
                            }`}
                          >
                            {yr}
                          </span>
                        </span>
                      ))}
                    </div>
                  </div>
                ) : null}

                {hasSecondaryYears && secondaryYears ? (
                  <div
                    className={
                      hasPrimaryYears
                        ? 'border-t border-dashed border-slate-200/35 pt-1'
                        : ''
                    }
                  >
                    <div className="banner-embroidered-silver mb-0.5 text-[7.5px] font-extrabold tracking-[0.16em] uppercase">
                      🛡️ {secondaryYears.label}
                    </div>
                    <div className="flex flex-wrap items-center justify-center gap-x-1.5 gap-y-0.5 px-0.5">
                      {secondaryYears.years.map((yr, idx) => (
                        <span key={`sec-${yr}`} className="inline-flex items-center gap-1">
                          {idx > 0 ? (
                            <span
                              aria-hidden="true"
                              className="banner-embroidered-silver text-[8px]"
                            >
                              ✦
                            </span>
                          ) : null}
                          <span className="banner-embroidered-silver font-script inline-block px-1.5 text-[19px] leading-none font-bold italic sm:text-[21px]">
                            {yr}
                          </span>
                        </span>
                      ))}
                    </div>
                  </div>
                ) : null}
              </>
            ) : (
              <div className="banner-embroidered-ivory font-script text-[13px] italic opacity-75">
                {emptyText}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
