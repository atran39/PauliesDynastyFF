import type { Metadata } from 'next';
import { getAttributionPageData } from '@/lib/queries';
import { DashboardFrame } from '@/components/DashboardFrame';
import { AttributionTab } from '@/components/AttributionTab';

export const revalidate = 300;

export const metadata: Metadata = {
  title: "Value Attribution | Paulie's on 4th & 14",
};

export default async function AttributionPage({
  searchParams,
}: {
  searchParams: Promise<{ season?: string }>;
}) {
  const params = await searchParams;
  const { chrome, attributionRows, moveDetails } = await getAttributionPageData(params.season);

  return (
    <DashboardFrame chrome={chrome} activeTab="attribution">
      <AttributionTab
        attributionRows={attributionRows}
        moveDetails={moveDetails}
        teamNameByOwner={chrome.teamNameByOwner}
        owners={chrome.owners}
        selectedSeason={chrome.selectedSeason}
      />
    </DashboardFrame>
  );
}
