import type { Metadata } from 'next';
import { getTurnoverPageData } from '@/lib/queries';
import { DashboardFrame } from '@/components/DashboardFrame';
import { TurnoverTab } from '@/components/TurnoverTab';

export const revalidate = 300;

export const metadata: Metadata = {
  title: "Ship of Theseus | Paulie's on 4th & 14",
};

export default async function TurnoverPage({
  searchParams,
}: {
  searchParams: Promise<{ season?: string }>;
}) {
  const params = await searchParams;
  const { chrome, rosterTurnover } = await getTurnoverPageData(params.season);

  return (
    <DashboardFrame chrome={chrome} activeTab="turnover">
      <TurnoverTab
        rosterTurnover={rosterTurnover}
        owners={chrome.owners}
        selectedSeason={chrome.selectedSeason}
      />
    </DashboardFrame>
  );
}
