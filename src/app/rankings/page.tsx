import { redirect } from 'next/navigation';
import { buildSeasonHref } from '@/lib/navigation';

export default async function RankingsRedirectPage({
  searchParams,
}: {
  searchParams: Promise<{ season?: string }>;
}) {
  const params = await searchParams;
  const season =
    params.season === 'all'
      ? 'all'
      : params.season && Number.isFinite(Number(params.season))
        ? Number(params.season)
        : undefined;
  redirect(buildSeasonHref('/', season));
}
