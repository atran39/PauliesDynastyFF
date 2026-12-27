'use client';

import { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  Activity,
  AlertTriangle,
  BarChart3,
  Cpu,
  GitCompareArrows,
  Layers,
  Ship,
  TrendingUp,
  Users,
  X,
} from 'lucide-react';
import { buildOwnerColorMap } from '@/lib/colors';
import {
  deltaColorClass,
  formatDecimal,
  formatDelta,
  formatFullDate,
  formatValue,
} from '@/lib/format';
import type { DashboardPayload } from '@/lib/types';
import { TrendsTab } from './TrendsTab';
import { PowerRankingsTab } from './PowerRankingsTab';
import { AttributionTab } from './AttributionTab';
import { TenuresTradeTab } from './TenuresTradeTab';
import { ProductionTab } from './ProductionTab';
import { TurnoverTab } from './TurnoverTab';
import { ChessiesAlphaTab } from './ChessiesAlphaTab';
import { TeamDetailTab } from './TeamDetailTab';

type TabId =
  | 'trends'
  | 'rankings'
  | 'attribution'
  | 'trades'
  | 'turnover'
  | 'chessie'
  | 'production'
  | 'team';

const TABS: Array<{ id: TabId; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'trends', label: 'Value Trends', icon: TrendingUp },
  { id: 'rankings', label: 'Power Rankings', icon: BarChart3 },
  { id: 'attribution', label: 'Attribution', icon: Layers },
  { id: 'trades', label: 'Tenures & Trades', icon: GitCompareArrows },
  { id: 'turnover', label: 'Ship of Theseus', icon: Ship },
  { id: 'chessie', label: "CHESSIE's Alpha", icon: Cpu },
  { id: 'production', label: 'Sleeper Production', icon: Activity },
  { id: 'team', label: 'Team & Waivers', icon: Users },
];

export function DashboardShell({ data }: { data: DashboardPayload }) {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<TabId>('trends');
  const [alertDismissed, setAlertDismissed] = useState(false);
  const [selectedOwner, setSelectedOwner] = useState<string>(
    data.latestTeamSnapshots[0]?.owner ?? data.owners[0] ?? ''
  );

  const colorMap = useMemo(() => buildOwnerColorMap(data.owners), [data.owners]);

  const activeLeague = useMemo(() => {
    if (data.selectedSeason === 'all') return data.leagues[0] ?? null;
    return (
      data.leagues.find((l) => l.season === data.selectedSeason) ?? data.leagues[0] ?? null
    );
  }, [data.leagues, data.selectedSeason]);

  const handleSelectTeam = (owner: string) => {
    setSelectedOwner(owner);
    setActiveTab('team');
  };

  const handleSeasonChange = (value: string) => {
    router.push(`/?season=${encodeURIComponent(value)}`);
  };

  const kpis = useMemo(() => {
    const teams = data.latestTeamSnapshots;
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
  }, [data.latestTeamSnapshots]);

  const leagueSettings = activeLeague?.settings;

  return (
    <div className="felt-backdrop min-h-screen">
      {/* Classic Italian tricolore top edge */}
      <div className="tricolore-bar h-[3px] w-full" />

      {/* Header */}
      <header className="sticky top-0 z-30 border-b border-[#dfd2b8] bg-[#fffdf9]/95 shadow-xs backdrop-blur-xl">
        <div className="mx-auto flex max-w-7xl flex-col gap-3 px-4 py-4 sm:px-6 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-center gap-3.5">
            {/* Vintage Chianti & Gold Poker Chip Crest */}
            <div className="relative flex h-11 w-11 shrink-0 items-center justify-center rounded-full border-2 border-dashed border-[#f3d485] bg-gradient-to-br from-[#a61c2b] via-[#841622] to-[#5e0f18] shadow-md shadow-[#5e0f18]/20">
              <div className="flex h-7 w-7 items-center justify-center rounded-full border border-[#f3d485]/80 bg-[#fffdf9] font-serif text-base font-bold text-[#1c1915]">
                ♠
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
                {data.latestSnapshot ? (
                  <>
                    <span className="text-[#c5a467]">•</span>
                    <span>Dealt {formatFullDate(data.latestSnapshot.snapshot_date)}</span>
                  </>
                ) : null}
              </div>
            </div>
          </div>

          {/* Season Switcher */}
          <div className="flex items-center gap-2.5">
            <label
              htmlFor="season-select"
              className="text-xs font-semibold tracking-wide text-[#645b4e] uppercase"
            >
              Season
            </label>
            <select
              id="season-select"
              value={String(data.selectedSeason)}
              onChange={(e) => handleSeasonChange(e.target.value)}
              className="rounded-xl border border-[#d7c9ae] bg-[#fffdf9] px-3 py-1.5 text-xs font-semibold text-[#1c1915] shadow-xs focus:border-[#9e1f2e] focus:outline-none"
            >
              {data.leagues.map((l) => (
                <option key={l.id} value={String(l.season)}>
                  {l.season} Season {l.is_active ? '(Active)' : ''}
                </option>
              ))}
              <option value="all">All Seasons (2025–2026)</option>
            </select>
          </div>
        </div>

        {/* Tab Navigation */}
        <div className="mx-auto max-w-7xl px-4 sm:px-6">
          <nav className="-mb-px flex gap-1 overflow-x-auto" aria-label="Dashboard sections">
            {TABS.map((tab) => {
              const Icon = tab.icon;
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`inline-flex shrink-0 items-center gap-1.5 border-b-2 px-3.5 py-2.5 text-xs font-semibold transition ${
                    isActive
                      ? 'border-[#9e1f2e] text-[#9e1f2e]'
                      : 'border-transparent text-[#645b4e] hover:border-[#d4be92] hover:text-[#1c1915]'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </nav>
        </div>
      </header>

      <main className="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-6">
        {/* Ingestion Failure / Staleness Alert Banner */}
        {!alertDismissed && data.ingestionHealth.status !== 'healthy' ? (
          <div
            role="alert"
            className={`flex items-start justify-between gap-3 rounded-2xl border px-4 py-3 text-xs shadow-xs ${
              data.ingestionHealth.status === 'failed'
                ? 'border-[#9e1f2e]/40 bg-[#fdf2f4] text-[#7f1d28]'
                : 'border-amber-400/60 bg-amber-50 text-amber-950'
            }`}
          >
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <div className="space-y-0.5">
                <div className="font-semibold">
                  {data.ingestionHealth.status === 'failed'
                    ? 'Nightly data pull failed'
                    : 'Snapshot data is behind schedule'}
                  {data.ingestionHealth.latestSnapshotDate
                    ? ` · Showing data from ${formatFullDate(
                        data.ingestionHealth.latestSnapshotDate
                      )}`
                    : ''}
                  {data.ingestionHealth.snapshotAgeHours !== null
                    ? ` (${Math.round(data.ingestionHealth.snapshotAgeHours)}h ago)`
                    : ''}
                </div>
                {data.ingestionHealth.reason ? (
                  <p className="font-mono text-[11px] opacity-90">
                    {data.ingestionHealth.reason}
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

        {/* KPI Summary Ribbon (Vintage Playing Card Stock) */}
        {kpis ? (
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
              onClick={() => handleSelectTeam(kpis.topDynasty.owner)}
            />
            <KpiCard
              suit="♥"
              suitClass="text-[#a61c2b]"
              label="#1 Contender (Redraft)"
              title={kpis.topRedraft.team_name}
              metric={formatValue(kpis.topRedraft.redraft_overall_value)}
              meta={`@${kpis.topRedraft.owner} · ${kpis.topRedraft.wins}-${kpis.topRedraft.losses}`}
              onClick={() => handleSelectTeam(kpis.topRedraft.owner)}
            />
            <KpiCard
              suit="♦"
              suitClass="text-[#a61c2b]"
              label="Hottest Heater (30D)"
              title={kpis.biggestMover.team_name}
              metric={formatDelta(kpis.biggestMover.dynasty_trend_30_day)}
              metricClass={deltaColorClass(kpis.biggestMover.dynasty_trend_30_day)}
              meta={`@${kpis.biggestMover.owner} · Now #${kpis.biggestMover.dynasty_overall_rank}`}
              onClick={() => handleSelectTeam(kpis.biggestMover.owner)}
            />
            {kpis.youngest ? (
              <KpiCard
                suit="♣"
                suitClass="text-[#146c43]"
                label="Youngest Stack"
                title={kpis.youngest.team_name}
                metric={`${formatDecimal(kpis.youngest.adjusted_average_age, 1)} yrs`}
                meta={`@${kpis.youngest.owner} · Dynasty #${kpis.youngest.dynasty_overall_rank}`}
                onClick={() => handleSelectTeam(kpis.youngest.owner)}
              />
            ) : null}
          </section>
        ) : null}

        {/* Active Tab View */}
        {activeTab === 'trends' ? (
          <TrendsTab
            teamHistory={data.teamHistory}
            latestTeamSnapshots={data.latestTeamSnapshots}
            owners={data.owners}
            teamNameByOwner={data.teamNameByOwner}
            colorMap={colorMap}
            activeLeague={activeLeague}
            onSelectTeam={handleSelectTeam}
          />
        ) : null}

        {activeTab === 'rankings' ? (
          <PowerRankingsTab
            latestTeamSnapshots={data.latestTeamSnapshots}
            colorMap={colorMap}
            onSelectTeam={handleSelectTeam}
          />
        ) : null}

        {activeTab === 'attribution' ? (
          <AttributionTab
            attributionRows={data.attributionRows}
            teamNameByOwner={data.teamNameByOwner}
            colorMap={colorMap}
            onSelectTeam={handleSelectTeam}
          />
        ) : null}

        {activeTab === 'trades' ? (
          <TenuresTradeTab
            playerTenures={data.playerTenures}
            sleeperTrades={data.sleeperTrades}
            owners={data.owners}
          />
        ) : null}

        {activeTab === 'turnover' ? (
          <TurnoverTab
            rosterTurnover={data.rosterTurnover}
            owners={data.owners}
            colorMap={colorMap}
            onSelectTeam={handleSelectTeam}
          />
        ) : null}

        {activeTab === 'chessie' ? (
          <ChessiesAlphaTab
            chessiesAlpha={data.chessiesAlpha}
            owners={data.owners}
            colorMap={colorMap}
            onSelectTeam={handleSelectTeam}
          />
        ) : null}

        {activeTab === 'production' ? (
          <ProductionTab
            sleeperProduction={data.sleeperProduction}
            sleeperPlayerProduction={data.sleeperPlayerProduction}
            colorMap={colorMap}
            onSelectTeam={handleSelectTeam}
          />
        ) : null}

        {activeTab === 'team' ? (
          <TeamDetailTab
            selectedOwner={selectedOwner}
            onSelectOwner={setSelectedOwner}
            latestTeamSnapshots={data.latestTeamSnapshots}
            latestRosterAssets={data.latestRosterAssets}
            topWaivers={data.latestSnapshot?.top_waivers ?? []}
            colorMap={colorMap}
          />
        ) : null}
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
        </a>{' '}
        &amp;{' '}
        <a
          href="https://sleeper.com"
          target="_blank"
          rel="noreferrer"
          className="font-medium text-[#855a10] underline decoration-[#d6be88] hover:text-[#9e1f2e]"
        >
          Sleeper
        </a>{' '}
        · Automated nightly snapshots via GitHub Actions &amp; Supabase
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
  onClick,
}: {
  suit: string;
  suitClass: string;
  label: string;
  title: string;
  metric: string;
  meta: string;
  metricClass?: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="group relative overflow-hidden rounded-2xl border border-[#dfd2b8] bg-[#fffdf9] p-4 text-left shadow-sm shadow-[#3d2e17]/5 transition hover:border-[#b89b67] hover:shadow-md"
    >
      {/* Playing-card suit corner watermark */}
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
    </button>
  );
}
