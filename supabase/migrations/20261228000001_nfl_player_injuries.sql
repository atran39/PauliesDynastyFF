-- Official weekly NFL player injury reports & medical reserve designations
-- (sourced from nflverse official NFL injury reports + weekly rosters, with Sleeper live fallback for the current in-progress week).

create table public.nfl_player_injuries (
  season integer not null,
  week integer not null,
  sleeper_player_id text not null,
  gsis_id text,
  player_name text not null,
  position text not null,
  nfl_team text,
  injury_status text not null,
  primary_injury text,
  source text not null default 'nflverse',
  updated_at timestamptz not null default now(),
  primary key (season, week, sleeper_player_id)
);

create index idx_nfl_player_injuries_season_player
  on public.nfl_player_injuries (season, sleeper_player_id, week);

alter table public.nfl_player_injuries enable row level security;

create policy "public_read_nfl_player_injuries" on public.nfl_player_injuries
  for select to anon, authenticated using (true);

revoke all on table public.nfl_player_injuries from anon, authenticated;
grant select on table public.nfl_player_injuries to anon, authenticated;
