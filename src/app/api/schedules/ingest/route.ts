import { handleSchedule } from '@vercel/schedules';
import { runScheduledIngestion } from '@/lib/ingest';

export const POST = handleSchedule(async (metadata) => {
  console.log(
    `[schedule:${metadata.name}] execution=${metadata.executionId} scheduledAt=${metadata.scheduledAt.toISOString()}`
  );
  const result = await runScheduledIngestion(metadata.executionId, 'schedule');
  console.log('[schedule] ingestion result:', result);
});
