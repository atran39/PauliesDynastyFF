/**
 * CLI ingestion entrypoint used by GitHub Actions (daily schedule) and manual local refreshes.
 * Usage: SUPABASE_SECRET_KEY=... npm run ingest:local
 */
import crypto from 'node:crypto';
import { runScheduledIngestion } from '../src/lib/ingest';

async function main() {
  const ghaRunId = process.env.GITHUB_RUN_ID;
  const ghaAttempt = process.env.GITHUB_RUN_ATTEMPT ?? '1';
  const isScheduled = process.env.GITHUB_EVENT_NAME === 'schedule';

  const executionId = ghaRunId
    ? `gha-${ghaRunId}-${ghaAttempt}`
    : `manual-${crypto.randomUUID()}`;
  const source: 'schedule' | 'manual' = isScheduled ? 'schedule' : 'manual';

  console.log(`[ingest] starting execution=${executionId} source=${source}`);
  const result = await runScheduledIngestion(executionId, source);
  console.log('[ingest] complete:', result);
}

main().catch((err) => {
  console.error('[ingest] failed:', err);
  process.exit(1);
});
