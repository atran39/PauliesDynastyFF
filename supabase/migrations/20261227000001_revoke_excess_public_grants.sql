-- Defense-in-depth least-privilege table grants for public read-only dashboard.
-- RLS already blocks anon/authenticated writes, but PostgreSQL TRUNCATE bypasses RLS
-- and revoking excess table grants ensures strict least privilege even if RLS changes.

revoke insert, update, delete, truncate, references, trigger
  on all tables in schema public
  from anon, authenticated;

-- ingestion_runs is strictly server-only (secret/service_role); revoke all public role access
revoke all on table public.ingestion_runs from anon, authenticated;

-- Prevent future tables in public from inheriting write/truncate grants for anon/authenticated
alter default privileges in schema public
  revoke insert, update, delete, truncate, references, trigger
  on tables from anon, authenticated;
