import crypto from 'node:crypto';
import { revalidateTag } from 'next/cache';
import { NextResponse } from 'next/server';
import { metric } from '@vercel/functions';
import { ALLOWED_REVALIDATE_TAGS, CACHE_TAGS } from '@/lib/cache';

export const dynamic = 'force-dynamic';

function tokensMatch(provided: string, expected: string): boolean {
  const a = crypto.createHash('sha256').update(provided).digest();
  const b = crypto.createHash('sha256').update(expected).digest();
  return crypto.timingSafeEqual(a, b);
}

/**
 * On-demand stale-while-revalidate cache invalidation endpoint called by
 * GitHub Actions immediately after daily ingestion or weekly matchup harvests.
 */
export async function POST(request: Request) {
  const expectedSecret = process.env.REVALIDATE_SECRET || process.env.SUPABASE_SECRET_KEY;
  if (!expectedSecret) {
    return NextResponse.json(
      { ok: false, error: 'Revalidation secret is not configured.' },
      { status: 500 }
    );
  }

  const authHeader = request.headers.get('authorization') ?? '';
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  const token = match?.[1]?.trim() ?? '';

  if (!token || !tokensMatch(token, expectedSecret)) {
    metric('cache.revalidated', 1, { outcome: 'unauthorized' });
    return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
  }

  let requestedTags: string[] = [CACHE_TAGS.ALL];
  try {
    const body = (await request.json().catch(() => null)) as { tags?: unknown } | null;
    if (body && Array.isArray(body.tags) && body.tags.length > 0) {
      requestedTags = body.tags.map(String);
    }
  } catch {
    // Empty body defaults to invalidating all dashboard tags
  }

  const validTags = [...new Set(requestedTags.filter((t) => ALLOWED_REVALIDATE_TAGS.has(t)))];
  if (validTags.length === 0) {
    return NextResponse.json(
      { ok: false, error: 'No valid cache tags supplied.' },
      { status: 400 }
    );
  }

  for (const tag of validTags) {
    // Next.js 16 two-argument revalidateTag with 'max' profile uses stale-while-revalidate
    revalidateTag(tag, 'max');
  }

  metric('cache.revalidated', validTags.length, { outcome: 'success' });

  return NextResponse.json({
    ok: true,
    revalidated: validTags,
    timestamp: new Date().toISOString(),
  });
}
