import type { Metadata } from 'next';
import { getDashboardChrome } from '@/lib/queries';
import { DashboardFrame } from '@/components/DashboardFrame';
import { PowerRankingsTab } from '@/components/PowerRankingsTab';

export const revalidate = 300;

export const metadata: Metadata = {
  title: "Power Rankings | Paulie's on 4th & 14",
};

export default async function RankingsPage({
  searchParams,
}: {
  searchParams: Promise<{ season?: string }>;
}) {
  const params = await searchParams;
  const chrome = await getDashboardChrome(params.season);

  return (
    <DashboardFrame chrome={chrome} activeTab="rankings">
      <PowerRankingsTab
        latestTeamSnapshots={chrome.latestTeamSnapshots}
        owners={chrome.owners}
        selectedSeason={chrome.selectedSeason}
      />
    </DashboardFrame>
  );
}
