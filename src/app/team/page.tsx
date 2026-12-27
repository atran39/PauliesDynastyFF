import type { Metadata } from 'next';
import { getTeamDetailPageData } from '@/lib/queries';
import { DashboardFrame } from '@/components/DashboardFrame';
import { TeamDetailTab } from '@/components/TeamDetailTab';

export const revalidate = 300;

export const metadata: Metadata = {
  title: "Team & Waivers | Paulie's on 4th & 14",
};

export default async function TeamPage({
  searchParams,
}: {
  searchParams: Promise<{ season?: string; owner?: string }>;
}) {
  const params = await searchParams;
  const { chrome, latestRosterAssets } = await getTeamDetailPageData(params.season);
  const initialOwner =
    params.owner && chrome.latestTeamSnapshots.some((t) => t.owner === params.owner)
      ? params.owner
      : chrome.latestTeamSnapshots[0]?.owner ?? chrome.owners[0] ?? '';

  return (
    <DashboardFrame chrome={chrome} activeTab="team">
      <TeamDetailTab
        initialOwner={initialOwner}
        owners={chrome.owners}
        latestTeamSnapshots={chrome.latestTeamSnapshots}
        latestRosterAssets={latestRosterAssets}
        topWaivers={chrome.latestSnapshot?.top_waivers ?? []}
      />
    </DashboardFrame>
  );
}
