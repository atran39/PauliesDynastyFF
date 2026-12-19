import { getDashboardData } from '@/lib/queries';
import { DashboardShell } from '@/components/DashboardShell';

export const revalidate = 300; // Revalidate cached SSR response every 5 minutes

export default async function HomePage({
  searchParams,
}: {
  searchParams: Promise<{ season?: string }>;
}) {
  const params = await searchParams;
  const data = await getDashboardData(params.season);

  return <DashboardShell data={data} />;
}
