-- Track projection data source so ESPN fallback backfills for wiped historical
-- Sleeper projections are transparently flagged in the database and UI.

alter table public.sleeper_matchup_players
  add column if not exists projection_source text not null default 'sleeper';

alter table public.sleeper_matchup_players
  drop constraint if exists sleeper_matchup_players_projection_source_check;

alter table public.sleeper_matchup_players
  add constraint sleeper_matchup_players_projection_source_check
  check (projection_source in ('sleeper', 'espn_fallback', 'sleeper_nearby_avg'));
