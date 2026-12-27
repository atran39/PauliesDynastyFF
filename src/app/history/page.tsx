import type { Metadata } from 'next';
import { getLeagueHistoryPageData } from '@/lib/queries';
import { DashboardFrame } from '@/components/DashboardFrame';
import { LeagueHistoryTab } from '@/components/LeagueHistoryTab';

export const revalidate = 3600;

export const metadata: Metadata = {
  title: "League History | Paulie's on 4th & 14",
};

export default async function LeagueHistoryPage({
  searchParams,
}: {
  searchParams: Promise<{ season?: string }>;
}) {
  const params = await searchParams;
  const { chrome, leagueHistory } = await getLeagueHistoryPageData(params.season);

  return (
    <DashboardFrame chrome={chrome} activeTab="history">
      <LeagueHistoryTab
        leagueHistory={leagueHistory}
        owners={chrome.owners}
        selectedSeason={chrome.selectedSeason}
      />
    </DashboardFrame>
  );
}
