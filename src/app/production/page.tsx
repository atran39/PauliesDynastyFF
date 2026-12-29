import type { Metadata } from 'next';
import { getProductionPageData } from '@/lib/queries';
import { DashboardFrame } from '@/components/DashboardFrame';
import { ProductionTab } from '@/components/ProductionTab';

export const revalidate = 300;

export const metadata: Metadata = {
  title: "In-Season Production | Paulie's on 4th & 14",
};

export default async function ProductionPage({
  searchParams,
}: {
  searchParams: Promise<{ season?: string }>;
}) {
  const params = await searchParams;
  const { chrome, sleeperProduction, sleeperPlayerProduction, injuryImpact } =
    await getProductionPageData(params.season);

  return (
    <DashboardFrame chrome={chrome} activeTab="production">
      <ProductionTab
        sleeperProduction={sleeperProduction}
        sleeperPlayerProduction={sleeperPlayerProduction}
        injuryImpact={injuryImpact}
        owners={chrome.owners}
        selectedSeason={chrome.selectedSeason}
      />
    </DashboardFrame>
  );
}
