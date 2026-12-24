import { createClient, type SupabaseClient } from '@supabase/supabase-js';

let cachedPublicClient: SupabaseClient | null = null;

/**
 * Public read-only Supabase client (safe for SSR and client queries under RLS).
 */
export function getSupabasePublicClient(): SupabaseClient {
  if (cachedPublicClient) return cachedPublicClient;

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key =
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!url || !key) {
    throw new Error(
      'Missing NEXT_PUBLIC_SUPABASE_URL or NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY environment variables.'
    );
  }

  cachedPublicClient = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  return cachedPublicClient;
}

/**
 * Server-only privileged Supabase client for scheduled ingestion and backfills.
 * NEVER import or call this from client components.
 */
export function getSupabaseAdminClient(): SupabaseClient {
  const client = getSupabaseAdminClientIfConfigured();
  if (!client) {
    throw new Error(
      'Missing SUPABASE_SECRET_KEY (or SUPABASE_SERVICE_ROLE_KEY) for server-side write operations.'
    );
  }
  return client;
}

/**
 * Returns the admin client when server credentials are configured, or null otherwise
 * (e.g. during static CI builds where only public env vars are set).
 */
export function getSupabaseAdminClientIfConfigured(): SupabaseClient | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL;
  const secretKey =
    process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!url || !secretKey) {
    return null;
  }

  return createClient(url, secretKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
