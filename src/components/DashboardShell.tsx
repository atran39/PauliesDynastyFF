'use client';

import { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  Activity,
  Award,
  BarChart3,
  GitCompareArrows,
  Layers,
  Shield,
  Sparkles,
  TrendingUp,
  Users,
} from 'lucide-react';
import { buildOwnerColorMap } from '@/lib/colors';
import { deltaColorClass, formatDecimal, formatDelta, formatFullDate, formatValue } from '@/lib/format';
import type { DashboardPayload } from '@/lib/types';
import { TrendsTab } from './TrendsTab';
import { PowerRankingsTab } from './PowerRankingsTab';
import { AttributionTab } from './AttributionTab';
import { TenuresTradeTab } from './TenuresTradeTab';
import { ProductionTab } from './ProductionTab';
import { TeamDetailTab } from './TeamDetailTab';

type TabId =
  | 'trends'
  | 'rankings'
  | 'attribution'
  | 'trades'
  | 'production'
  | 'team';

const TABS: Array<{ id: TabId; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'trends', label: 'Value Trends', icon: TrendingUp },
  { id: 'rankings', label: 'Power Rankings', icon: BarChart3 },
  { id: 'attribution', label: 'Attribution', icon: Layers },
  { id: 'trades', label: 'Tenures & Trades', icon: GitCompareArrows },
  { id: 'production', label: 'Sleeper Production', icon: Activity },
  { id: 'team', label: 'Team & Waivers', icon: Users },
];

export function DashboardShell({ data }: { data: DashboardPayload }) {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<TabId>('trends');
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

  // Top KPI callouts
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
    <div className="min-h-screen bg-[#060a13] bg-[radial-gradient(ellipse_at_top,_rgba(56,189,248,0.08),_transparent_55%)]">
      {/* Header */}
      <header className="sticky top-0 z-30 border-b border-slate-800/80 bg-[#060a13]/85 backdrop-blur-xl">
        <div className="mx-auto flex max-w-7xl flex-col gap-3 px-4 py-4 sm:px-6 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-sky-500/30 bg-sky-500/10 text-sky-400 shadow-inner">
              <Shield className="h-5 w-5" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-lg font-bold tracking-tight text-white sm:text-xl">
                  {activeLeague?.name ?? "Paulie's Dynasty FF"}
                </h1>
                <span className="rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-semibold tracking-wider text-emerald-300 uppercase">
                  Live Analytics
                </span>
              </div>
              <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-slate-400">
                <span>{leagueSettings?.numTeams ?? 12}-Team Dynasty</span>
                <span>·</span>
                <span>{leagueSettings?.ppr ?? 0.5} PPR</span>
                {leagueSettings?.starters?.superflex ? (
                  <>
                    <span>·</span>
                    <span>Superflex</span>
                  </>
                ) : null}
                {data.latestSnapshot ? (
                  <>
                    <span>·</span>
                    <span>Updated {formatFullDate(data.latestSnapshot.snapshot_date)}</span>
                  </>
                ) : null}
              </div>
            </div>
          </div>

          {/* Season Switcher */}
          <div className="flex items-center gap-2">
            <label htmlFor="season-select" className="text-xs font-medium text-slate-400">
              Season
            </label>
            <select
              id="season-select"
              value={String(data.selectedSeason)}
              onChange={(e) => handleSeasonChange(e.target.value)}
              className="rounded-xl border border-slate-700/80 bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white shadow-sm focus:border-sky-500 focus:outline-none"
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
                  className={`inline-flex shrink-0 items-center gap-1.5 border-b-2 px-3.5 py-2.5 text-xs font-medium transition ${
                    isActive
                      ? 'border-sky-400 text-sky-300'
                      : 'border-transparent text-slate-400 hover:border-slate-700 hover:text-slate-200'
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
        {/* KPI Summary Ribbon */}
        {kpis ? (
          <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <KpiCard
              icon={<Award className="h-4 w-4 text-amber-400" />}
              label="#1 Dynasty Power"
              title={kpis.topDynasty.team_name}
              metric={formatValue(kpis.topDynasty.dynasty_overall_value)}
              meta={`@${kpis.topDynasty.owner} · 30D ${formatDelta(
                kpis.topDynasty.dynasty_trend_30_day
              )}`}
              onClick={() => handleSelectTeam(kpis.topDynasty.owner)}
            />
            <KpiCard
              icon={<Sparkles className="h-4 w-4 text-sky-400" />}
              label="#1 Contender (Redraft)"
              title={kpis.topRedraft.team_name}
              metric={formatValue(kpis.topRedraft.redraft_overall_value)}
              meta={`@${kpis.topRedraft.owner} · ${kpis.topRedraft.wins}-${kpis.topRedraft.losses}`}
              onClick={() => handleSelectTeam(kpis.topRedraft.owner)}
            />
            <KpiCard
              icon={<TrendingUp className="h-4 w-4 text-emerald-400" />}
              label="Biggest 30-Day Mover"
              title={kpis.biggestMover.team_name}
              metric={formatDelta(kpis.biggestMover.dynasty_trend_30_day)}
              metricClass={deltaColorClass(kpis.biggestMover.dynasty_trend_30_day)}
              meta={`@${kpis.biggestMover.owner} · Now #${kpis.biggestMover.dynasty_overall_rank}`}
              onClick={() => handleSelectTeam(kpis.biggestMover.owner)}
            />
            {kpis.youngest ? (
              <KpiCard
                icon={<Users className="h-4 w-4 text-violet-400" />}
                label="Youngest Core"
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

      <footer className="mx-auto mt-8 max-w-7xl border-t border-slate-800/60 px-4 py-6 text-center text-xs text-slate-500 sm:px-6">
        Data sourced from{' '}
        <a
          href="https://fantasycalc.com"
          target="_blank"
          rel="noreferrer"
          className="text-slate-400 underline hover:text-sky-300"
        >
          FantasyCalc
        </a>{' '}
        &amp;{' '}
        <a
          href="https://sleeper.com"
          target="_blank"
          rel="noreferrer"
          className="text-slate-400 underline hover:text-sky-300"
        >
          Sleeper
        </a>{' '}
        · Automated daily snapshots via Vercel Schedules + Supabase Postgres
      </footer>
    </div>
  );
}

function KpiCard({
  icon,
  label,
  title,
  metric,
  meta,
  metricClass = 'text-white',
  onClick,
}: {
  icon: React.ReactNode;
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
      className="group rounded-2xl border border-slate-800/80 bg-slate-900/60 p-4 text-left shadow-lg transition hover:border-slate-700 hover:bg-slate-900"
    >
      <div className="flex items-center justify-between text-xs text-slate-400">
        <span className="font-medium">{label}</span>
        {icon}
      </div>
      <div className={`mt-2 font-mono text-2xl font-bold tracking-tight ${metricClass}`}>
        {metric}
      </div>
      <div className="mt-1 truncate text-sm font-semibold text-slate-200 group-hover:text-sky-300">
        {title}
      </div>
      <div className="mt-0.5 truncate text-[11px] text-slate-500">{meta}</div>
    </button>
  );
}
