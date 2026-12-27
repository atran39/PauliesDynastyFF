-- Track when a player's pre-game projection was captured so post-game score syncs
-- preserve genuine pre-game projections instead of overwriting them.

alter table public.sleeper_matchup_players
  add column if not exists projection_captured_at timestamptz;
