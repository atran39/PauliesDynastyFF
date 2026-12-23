-- Player-level in-season starter & bench fantasy points from Sleeper matchups

create table public.sleeper_player_production (
  id bigint generated always as identity primary key,
  league_id bigint not null references public.leagues(id) on delete cascade,
  season integer not null,
  last_scored_week integer not null,
  roster_id integer not null,
  owner text,
  team_name text not null,
  sleeper_player_id text not null,
  player_name text not null,
  position text not null,
  nfl_team text,
  starts integer not null default 0,
  starter_points numeric(8,2) not null default 0,
  bench_points numeric(8,2) not null default 0,
  total_roster_points numeric(8,2) not null default 0,
  max_week_points numeric(6,2) not null default 0,
  updated_at timestamptz not null default now(),
  unique (league_id, roster_id, sleeper_player_id)
);

create index idx_sleeper_player_prod_league on public.sleeper_player_production (league_id, starter_points desc);
create index idx_sleeper_player_prod_league_owner on public.sleeper_player_production (league_id, owner);

alter table public.sleeper_player_production enable row level security;

create policy "public_read_sleeper_player_production" on public.sleeper_player_production
  for select to anon, authenticated using (true);

grant select on public.sleeper_player_production to anon, authenticated;
