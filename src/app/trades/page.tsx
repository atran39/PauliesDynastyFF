import type { Metadata } from 'next';
import { getTradesPageData } from '@/lib/queries';
import { DashboardFrame } from '@/components/DashboardFrame';
import { TenuresTradeTab } from '@/components/TenuresTradeTab';

export const revalidate = 300;

export const metadata: Metadata = {
  title: "Tenures & Trades | Paulie's on 4th & 14",
};

export default async function TradesPage({
  searchParams,
}: {
  searchParams: Promise<{ season?: string }>;
}) {
  const params = await searchParams;
  const { chrome, playerTenures, sleeperTrades } = await getTradesPageData(params.season);

  return (
    <DashboardFrame chrome={chrome} activeTab="trades">
      <TenuresTradeTab
        playerTenures={playerTenures}
        sleeperTrades={sleeperTrades}
        owners={chrome.owners}
        selectedSeason={chrome.selectedSeason}
      />
    </DashboardFrame>
  );
}
