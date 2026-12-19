import { NextResponse } from 'next/server';
import { getSupabasePublicClient } from '@/lib/supabase';

export async function GET() {
  try {
    const supabase = getSupabasePublicClient();
    const { count, error } = await supabase
      .from('snapshots')
      .select('id', { count: 'exact', head: true });

    if (error) {
      return NextResponse.json({ ok: false, error: error.message }, { status: 503 });
    }

    return NextResponse.json({
      ok: true,
      snapshots: count ?? 0,
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : 'Unknown error' },
      { status: 500 }
    );
  }
}
