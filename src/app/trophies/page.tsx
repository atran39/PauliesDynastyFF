import type { Metadata } from 'next';
import { getLeagueHistoryPageData } from '@/lib/queries';
import { DashboardFrame } from '@/components/DashboardFrame';
import { TrophyRoomTab } from '@/components/TrophyRoomTab';

export const revalidate = 3600;

export const metadata: Metadata = {
  title: "Trophy Room | Paulie's on 4th & 14",
};

export default async function TrophyRoomPage({
  searchParams,
}: {
  searchParams: Promise<{ season?: string; owner?: string }>;
}) {
  const params = await searchParams;
  const { chrome, leagueHistory } = await getLeagueHistoryPageData(params.season);

  return (
    <DashboardFrame chrome={chrome} activeTab="trophies">
      <TrophyRoomTab
        leagueHistory={leagueHistory}
        owners={chrome.owners}
        selectedSeason={chrome.selectedSeason}
        initialOwner={params.owner}
      />
    </DashboardFrame>
  );
}
