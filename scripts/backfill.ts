/**
 * CLI script to backfill raw FantasyCalc JSON files from a local folder into Supabase.
 * Usage: SUPABASE_SECRET_KEY=... npm run backfill -- ./data
 */
import fs from 'node:fs';
import path from 'node:path';
import { ingestFantasyCalcPayload } from '../src/lib/ingest';
import type { FantasyCalcApiResponse } from '../src/lib/types';

function parseFilenameTimestamp(filename: string): string {
  const m = filename.match(/fantasycalc_(\d{4}-\d{2}-\d{2})T(\d{2})-(\d{2})-(\d{2})Z\.json$/);
  if (!m) {
    return new Date().toISOString();
  }
  return `${m[1]}T${m[2]}:${m[3]}:${m[4]}Z`;
}

async function main() {
  const dir = process.argv[2] || 'data';
  if (!fs.existsSync(dir)) {
    throw new Error(`Directory not found: ${dir}`);
  }

  const files = fs
    .readdirSync(dir)
    .filter((f) => f.endsWith('.json'))
    .sort();

  console.log(`Backfilling ${files.length} snapshots from ${dir}...`);
  let count = 0;

  for (const filename of files) {
    const raw = fs.readFileSync(path.join(dir, filename), 'utf8');
    const payload = JSON.parse(raw) as FantasyCalcApiResponse;
    const capturedAt = parseFilenameTimestamp(filename);
    await ingestFantasyCalcPayload(payload, capturedAt, filename);
    count += 1;
    if (count % 25 === 0 || count === files.length) {
      console.log(`Processed ${count}/${files.length}`);
    }
  }

  console.log('Backfill complete.');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
