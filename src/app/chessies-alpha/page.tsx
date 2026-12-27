import type { Metadata } from 'next';
import { getChessiesAlphaPageData } from '@/lib/queries';
import { DashboardFrame } from '@/components/DashboardFrame';
import { ChessiesAlphaTab } from '@/components/ChessiesAlphaTab';

export const revalidate = 300;

export const metadata: Metadata = {
  title: "CHESSIE's Alpha | Paulie's on 4th & 14",
};

export default async function ChessiesAlphaPage({
  searchParams,
}: {
  searchParams: Promise<{ season?: string }>;
}) {
  const params = await searchParams;
  const { chrome, chessiesAlpha } = await getChessiesAlphaPageData(params.season);

  return (
    <DashboardFrame chrome={chrome} activeTab="chessie">
      <ChessiesAlphaTab
        chessiesAlpha={chessiesAlpha}
        owners={chrome.owners}
        selectedSeason={chrome.selectedSeason}
      />
    </DashboardFrame>
  );
}
