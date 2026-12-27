import type { Metadata } from 'next';
import { getTrendsPageData } from '@/lib/queries';
import { DashboardFrame } from '@/components/DashboardFrame';
import { PowerRankingsTab } from '@/components/PowerRankingsTab';
import { TrendsTab } from '@/components/TrendsTab';

export const revalidate = 300;

export const metadata: Metadata = {
  title: "Rankings & Trends | Paulie's on 4th & 14",
};

export default async function TrendsPage({
  searchParams,
}: {
  searchParams: Promise<{ season?: string }>;
}) {
  const params = await searchParams;
  const { chrome, teamHistory } = await getTrendsPageData(params.season);
  const activeLeague =
    chrome.selectedSeason === 'all'
      ? chrome.leagues[0] ?? null
      : chrome.leagues.find((l) => l.season === chrome.selectedSeason) ??
        chrome.leagues[0] ??
        null;

  return (
    <DashboardFrame chrome={chrome} activeTab="trends">
      <div className="space-y-6">
        <TrendsTab
          teamHistory={teamHistory}
          latestTeamSnapshots={chrome.latestTeamSnapshots}
          owners={chrome.owners}
          teamNameByOwner={chrome.teamNameByOwner}
          activeLeague={activeLeague}
          selectedSeason={chrome.selectedSeason}
        />
        <PowerRankingsTab
          latestTeamSnapshots={chrome.latestTeamSnapshots}
          owners={chrome.owners}
          selectedSeason={chrome.selectedSeason}
        />
      </div>
    </DashboardFrame>
  );
}
