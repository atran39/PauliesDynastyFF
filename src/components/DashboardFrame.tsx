'use client';

import { useMemo, useState, useTransition } from 'react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import {
  Activity,
  AlertTriangle,
  Cat,
  Crown,
  GitCompareArrows,
  Layers,
  Loader2,
  Ship,
  TrendingUp,
  Trophy,
  Users,
  X,
} from 'lucide-react';
import {
  deltaColorClass,
  formatDecimal,
  formatDelta,
  formatFullDate,
  formatValue,
} from '@/lib/format';
import {
  buildSeasonHref,
  DASHBOARD_ROUTES,
  type TabId,
} from '@/lib/navigation';
import type { DashboardChromeData } from '@/lib/types';

const TAB_ICONS: Record<TabId, React.ComponentType<{ className?: string }>> = {
  trends: TrendingUp,
  attribution: Layers,
  trades: GitCompareArrows,
  turnover: Ship,
  chessie: Cat,
  production: Activity,
  team: Users,
  history: Crown,
  trophies: Trophy,
};

export function DashboardFrame({
  chrome,
  activeTab,
  children,
}: {
  chrome: DashboardChromeData;
  activeTab: TabId;
  children: React.ReactNode;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [alertDismissed, setAlertDismissed] = useState(false);
  const [isPending, startTransition] = useTransition();
  const [pendingLabel, setPendingLabel] = useState<string | null>(null);
  const [pendingSeason, setPendingSeason] = useState<string | null>(null);

  const activeLeague = useMemo(() => {
    if (chrome.selectedSeason === 'all') return chrome.leagues[0] ?? null;
    return (
      chrome.leagues.find((l) => l.season === chrome.selectedSeason) ??
      chrome.leagues[0] ??
      null
    );
  }, [chrome.leagues, chrome.selectedSeason]);

  const handleSeasonChange = (value: string) => {
    const nextParams = new URLSearchParams(searchParams.toString());
    nextParams.set('season', value);
    setPendingSeason(value);
    setPendingLabel(value === 'all' ? 'All Seasons' : `${value} Season`);
    startTransition(() => {
      router.push(`${pathname}?${nextParams.toString()}`);
    });
  };

  const handleTabClick = (
    e: React.MouseEvent<HTMLAnchorElement>,
    href: string,
    label: string,
    isActive: boolean
  ) => {
    if (isActive || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) {
      return;
    }
    e.preventDefault();
    setPendingSeason(null);
    setPendingLabel(label);
    startTransition(() => {
      router.push(href);
    });
  };

  const kpis = useMemo(() => {
    const teams = chrome.latestTeamSnapshots;
    if (teams.length === 0) return null;
    const topDynasty = [...teams].sort(
      (a, b) => a.dynasty_overall_rank - b.dynasty_overall_rank
    )[0];
    const topRedraft = [...teams].sort(
      (a, b) => (a.redraft_overall_rank ?? 99) - (b.redraft_overall_rank ?? 99)
    )[0];
    const biggestMover = [...teams].sort(
      (a, b) => b.dynasty_trend_30_day - a.dynasty_trend_30_day
    )[0];
    const youngest = [...teams]
      .filter((t) => t.adjusted_average_age !== null)
      .sort((a, b) => (a.adjusted_average_age ?? 99) - (b.adjusted_average_age ?? 99))[0];
    return { topDynasty, topRedraft, biggestMover, youngest };
  }, [chrome.latestTeamSnapshots]);

  const leagueSettings = activeLeague?.settings;
  const seasonForLinks = searchParams.get('season')
    ? chrome.selectedSeason
    : undefined;

  return (
    <div className="felt-backdrop min-h-screen overflow-x-clip">
      {/* Classic Italian tricolore top edge */}
      <div className="tricolore-bar h-[3px] w-full" />

      {/* Header */}
      <header className="sticky top-0 z-30 border-b border-[#dfd2b8] bg-[#fffdf9]/95 shadow-xs backdrop-blur-xl">
        <div className="mx-auto flex max-w-7xl flex-col gap-2.5 px-4 py-3 sm:px-6 sm:py-3.5 lg:flex-row lg:items-center lg:justify-between">
          <Link
            href={buildSeasonHref('/', seasonForLinks)}
            className="flex items-center gap-3.5"
          >
            {/* Official Paulie's Crest Seal */}
            <div className="relative flex h-11 w-11 shrink-0 items-center justify-center rounded-full border-2 border-dashed border-[#f3d485] bg-gradient-to-br from-[#a61c2b] via-[#841622] to-[#5e0f18] shadow-md shadow-[#5e0f18]/20">
              <div className="flex h-8.5 w-8.5 items-center justify-center overflow-hidden rounded-full border border-[#f3d485]/85 bg-[#0c1b12] p-1.5 shadow-inner">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src="/paulies-logo.png"
                  alt="Paulie's on 4th & 14 logo"
                  className="h-full w-full object-contain drop-shadow"
                />
              </div>
            </div>

            <div>
              <div className="flex flex-wrap items-center gap-2.5">
                <h1 className="font-serif text-xl font-bold tracking-tight text-[#1c1915] sm:text-2xl">
                  {activeLeague?.name ?? "Paulie's on 4th & 14"}
                </h1>
                <span className="inline-flex items-center gap-1 rounded-full border border-[#d6be88] bg-amber-50 px-2.5 py-0.5 text-[10px] font-semibold tracking-[0.14em] text-[#855a10] uppercase">
                  <span className="text-[#a61c2b]">♦</span> Backroom Ledger
                </span>
              </div>
              <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-[#645b4e]">
                <span>{leagueSettings?.numTeams ?? 12}-Seat Table</span>
                <span className="text-[#c5a467]">•</span>
                <span>{leagueSettings?.ppr ?? 0.5} PPR</span>
                {leagueSettings?.starters?.superflex ? (
                  <>
                    <span className="text-[#c5a467]">•</span>
                    <span>Superflex</span>
                  </>
                ) : null}
                {chrome.latestSnapshot ? (
                  <>
                    <span className="text-[#c5a467]">•</span>
                    <span>Dealt {formatFullDate(chrome.latestSnapshot.snapshot_date)}</span>
                  </>
                ) : null}
              </div>
            </div>
          </Link>

          {/* Season Switcher */}
          <div className="flex items-center justify-center gap-2.5 lg:justify-end">
            {isPending ? (
              <span
                role="status"
                aria-live="polite"
                className="inline-flex items-center gap-1.5 rounded-full border border-[#d6be88] bg-amber-50 px-2.5 py-1 text-[11px] font-semibold text-[#855a10]"
              >
                <Loader2 className="h-3.5 w-3.5 animate-spin text-[#9e1f2e]" />
                <span>Loading…</span>
              </span>
            ) : null}
            <label
              htmlFor="season-select"
              className="text-xs font-semibold tracking-wide text-[#645b4e] uppercase"
            >
              Season
            </label>
            <select
              id="season-select"
              value={isPending && pendingSeason ? pendingSeason : String(chrome.selectedSeason)}
              disabled={isPending}
              onChange={(e) => handleSeasonChange(e.target.value)}
              className="max-w-full rounded-xl border border-[#d7c9ae] bg-[#fffdf9] px-3 py-1.5 text-xs font-semibold text-[#1c1915] shadow-xs focus:border-[#9e1f2e] focus:outline-none disabled:cursor-wait disabled:opacity-70"
            >
              {chrome.leagues.map((l) => (
                <option key={l.id} value={String(l.season)}>
                  {l.season} Season {l.is_active ? '(Active)' : ''}
                </option>
              ))}
              <option value="all">All Seasons (2025–2026)</option>
            </select>
          </div>
        </div>

        {/* Route-Based Subpage Navigation */}
        <div className="mx-auto max-w-7xl px-4 sm:px-6">
          <nav
            className="no-scrollbar -mb-px flex items-center gap-0.5 overflow-x-auto lg:justify-between lg:overflow-x-visible"
            aria-label="Dashboard sections"
          >
            {DASHBOARD_ROUTES.map((tab) => {
              const Icon = TAB_ICONS[tab.id];
              const isActive = activeTab === tab.id;
              const href = buildSeasonHref(tab.href, seasonForLinks);
              const isPendingTab = isPending && pendingLabel === tab.label;
              return (
                <Link
                  key={tab.id}
                  href={href}
                  title={tab.label}
                  onClick={(e) => handleTabClick(e, href, tab.label, isActive)}
                  aria-current={isActive ? 'page' : undefined}
                  className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap border-b-2 px-2.5 py-2 text-xs font-semibold transition lg:px-1.5 xl:px-2 ${
                    isActive
                      ? 'border-[#9e1f2e] text-[#9e1f2e]'
                      : isPendingTab
                        ? 'border-[#d6be88] text-[#9e1f2e]'
                        : 'border-transparent text-[#645b4e] hover:border-[#d4be92] hover:text-[#1c1915]'
                  }`}
                >
                  {isPendingTab ? (
                    <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin" />
                  ) : (
                    <Icon className="h-3.5 w-3.5 shrink-0" />
                  )}
                  {tab.compactLabel ? (
                    <>
                      <span className="hidden lg:inline xl:hidden">{tab.compactLabel}</span>
                      <span className="lg:hidden xl:inline">{tab.label}</span>
                    </>
                  ) : (
                    <span>{tab.label}</span>
                  )}
                </Link>
              );
            })}
          </nav>
        </div>
      </header>

      <main className="relative mx-auto max-w-7xl min-w-0 space-y-6 px-3.5 py-5 sm:px-6 sm:py-6">
        {isPending ? (
          <div className="pointer-events-none fixed inset-x-0 top-24 z-40 flex justify-center px-4">
            <div className="inline-flex items-center gap-2.5 rounded-full border border-[#d6be88] bg-[#fffdf9]/95 px-4 py-2 text-xs font-semibold text-[#1c1915] shadow-lg shadow-[#3d2e17]/15 backdrop-blur">
              <Loader2 className="h-4 w-4 animate-spin text-[#9e1f2e]" />
              <span>Loading {pendingLabel ?? 'data'}…</span>
            </div>
          </div>
        ) : null}
        <div
          className={`min-w-0 space-y-6 transition-opacity duration-150 ${
            isPending ? 'pointer-events-none opacity-55' : 'opacity-100'
          }`}
        >
        {/* Ingestion Failure / Staleness Alert Banner */}
        {!alertDismissed && chrome.ingestionHealth.status !== 'healthy' ? (
          <div
            role="alert"
            className={`flex items-start justify-between gap-3 rounded-2xl border px-4 py-3 text-xs shadow-xs ${
              chrome.ingestionHealth.status === 'failed'
                ? 'border-[#9e1f2e]/40 bg-[#fdf2f4] text-[#7f1d28]'
                : 'border-amber-400/60 bg-amber-50 text-amber-950'
            }`}
          >
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <div className="space-y-0.5">
                <div className="font-semibold">
                  {chrome.ingestionHealth.status === 'failed'
                    ? 'Nightly data pull failed'
                    : 'Snapshot data is behind schedule'}
                  {chrome.ingestionHealth.latestSnapshotDate
                    ? ` · Showing data from ${formatFullDate(
                        chrome.ingestionHealth.latestSnapshotDate
                      )}`
                    : ''}
                  {chrome.ingestionHealth.snapshotAgeHours !== null
                    ? ` (${Math.round(chrome.ingestionHealth.snapshotAgeHours)}h ago)`
                    : ''}
                </div>
                {chrome.ingestionHealth.reason ? (
                  <p className="font-mono text-[11px] opacity-90">
                    {chrome.ingestionHealth.reason}
                  </p>
                ) : null}
              </div>
            </div>
            <button
              type="button"
              onClick={() => setAlertDismissed(true)}
              aria-label="Dismiss data pull alert"
              className="rounded-md p-1 opacity-70 transition hover:opacity-100"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        ) : null}

        {/* KPI Summary Ribbon (Rankings & Trends tab only) */}
        {activeTab === 'trends' && kpis ? (
          <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <KpiCard
              suit="♠"
              suitClass="text-[#1c1915]"
              label="Chip Leader (Dynasty)"
              title={kpis.topDynasty.team_name}
              metric={formatValue(kpis.topDynasty.dynasty_overall_value)}
              meta={`@${kpis.topDynasty.owner} · 30D ${formatDelta(
                kpis.topDynasty.dynasty_trend_30_day
              )}`}
              href={buildSeasonHref('/team', seasonForLinks, { owner: kpis.topDynasty.owner })}
            />
            <KpiCard
              suit="♥"
              suitClass="text-[#a61c2b]"
              label="#1 Contender (Redraft)"
              title={kpis.topRedraft.team_name}
              metric={formatValue(kpis.topRedraft.redraft_overall_value)}
              meta={`@${kpis.topRedraft.owner} · ${kpis.topRedraft.wins}-${kpis.topRedraft.losses}`}
              href={buildSeasonHref('/team', seasonForLinks, { owner: kpis.topRedraft.owner })}
            />
            <KpiCard
              suit="♦"
              suitClass="text-[#a61c2b]"
              label="Hottest Heater (30D)"
              title={kpis.biggestMover.team_name}
              metric={formatDelta(kpis.biggestMover.dynasty_trend_30_day)}
              metricClass={deltaColorClass(kpis.biggestMover.dynasty_trend_30_day)}
              meta={`@${kpis.biggestMover.owner} · Now #${kpis.biggestMover.dynasty_overall_rank}`}
              href={buildSeasonHref('/team', seasonForLinks, { owner: kpis.biggestMover.owner })}
            />
            {kpis.youngest ? (
              <KpiCard
                suit="♣"
                suitClass="text-[#146c43]"
                label="Youngest Stack"
                title={kpis.youngest.team_name}
                metric={`${formatDecimal(kpis.youngest.adjusted_average_age, 1)} yrs`}
                meta={`@${kpis.youngest.owner} · Dynasty #${kpis.youngest.dynasty_overall_rank}`}
                href={buildSeasonHref('/team', seasonForLinks, { owner: kpis.youngest.owner })}
              />
            ) : null}
          </section>
        ) : null}

        {/* Active Subpage Content */}
        {children}
        </div>
      </main>

      <footer className="mx-auto mt-10 max-w-7xl border-t border-[#dfd2b8] px-4 py-6 text-center text-xs text-[#6f6658] sm:px-6">
        <div className="mb-1.5 flex items-center justify-center gap-3 font-serif text-sm tracking-widest">
          <span className="text-[#1c1915]">♠</span>
          <span className="text-[#a61c2b]">♥</span>
          <span className="font-semibold text-[#473f33] italic">Casa Paulie • 4th &amp; 14</span>
          <span className="text-[#a61c2b]">♦</span>
          <span className="text-[#146c43]">♣</span>
        </div>
        Data sourced from{' '}
        <a
          href="https://fantasycalc.com"
          target="_blank"
          rel="noreferrer"
          className="font-medium text-[#855a10] underline decoration-[#d6be88] hover:text-[#9e1f2e]"
        >
          FantasyCalc
        </a>
        ,{' '}
        <a
          href="https://sleeper.com"
          target="_blank"
          rel="noreferrer"
          className="font-medium text-[#855a10] underline decoration-[#d6be88] hover:text-[#9e1f2e]"
        >
          Sleeper
        </a>
        ,{' '}
        <a
          href="https://github.com/nflverse/nflverse-data"
          target="_blank"
          rel="noreferrer"
          className="font-medium text-[#855a10] underline decoration-[#d6be88] hover:text-[#9e1f2e]"
        >
          nflverse
        </a>{' '}
        &amp;{' '}
        <a
          href="https://www.espn.com/fantasy/football/"
          target="_blank"
          rel="noreferrer"
          className="font-medium text-[#855a10] underline decoration-[#d6be88] hover:text-[#9e1f2e]"
        >
          ESPN
        </a>{' '}
        · Automated daily &amp; weekly harvests via GitHub Actions, Supabase &amp; Vercel
      </footer>
    </div>
  );
}

function KpiCard({
  suit,
  suitClass,
  label,
  title,
  metric,
  meta,
  metricClass = 'text-[#1c1915]',
  href,
}: {
  suit: string;
  suitClass: string;
  label: string;
  title: string;
  metric: string;
  meta: string;
  metricClass?: string;
  href: string;
}) {
  return (
    <Link
      href={href}
      className="group relative block overflow-hidden rounded-2xl border border-[#dfd2b8] bg-[#fffdf9] p-4 text-left shadow-sm shadow-[#3d2e17]/5 transition hover:border-[#b89b67] hover:shadow-md"
    >
      <span
        aria-hidden="true"
        className={`pointer-events-none absolute -right-2 -bottom-4 font-serif text-7xl opacity-[0.06] transition group-hover:opacity-[0.11] ${suitClass}`}
      >
        {suit}
      </span>

      <div className="flex items-center justify-between text-xs text-[#645b4e]">
        <span className="font-medium tracking-wide">{label}</span>
        <span className={`font-serif text-base leading-none ${suitClass}`}>{suit}</span>
      </div>
      <div className={`mt-2 font-mono text-2xl font-bold tracking-tight ${metricClass}`}>
        {metric}
      </div>
      <div className="mt-1 truncate font-serif text-sm font-semibold text-[#1c1915] group-hover:text-[#9e1f2e]">
        {title}
      </div>
      <div className="mt-0.5 truncate text-[11px] text-[#787062]">{meta}</div>
    </Link>
  );
}
