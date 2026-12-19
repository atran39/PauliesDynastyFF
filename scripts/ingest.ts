/**
 * Manual CLI ingestion trigger for local runs or one-off refreshes.
 * Usage: SUPABASE_SECRET_KEY=... npm run ingest:local
 */
import crypto from 'node:crypto';
import { runScheduledIngestion } from '../src/lib/ingest';

async function main() {
  const executionId = `manual-${crypto.randomUUID()}`;
  const result = await runScheduledIngestion(executionId, 'manual');
  console.log('Manual ingestion complete:', result);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
