-- Complete historical Sleeper league archive:
-- league seasons, managers/rosters, weekly matchups + projections,
-- player-level weekly actual vs. projected lineups, playoff brackets,
-- drafts & draft picks, all transactions, and traded future picks.

create table public.sleeper_league_seasons (
  league_id bigint primary key references public.leagues(id) on delete cascade,
  sleeper_league_id text not null unique,
  previous_league_id text,
  season integer not null,
  name text not null,
  status text not null,
  total_rosters integer not null,
  playoff_week_start integer,
  last_scored_week integer,
  current_leg integer,
  draft_id text,
  avatar text,
  roster_positions jsonb not null default '[]'::jsonb,
  scoring_settings jsonb not null default '{}'::jsonb,
  settings jsonb not null default '{}'::jsonb,
  metadata jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

create table public.sleeper_league_managers (
  id bigint generated always as identity primary key,
  league_id bigint not null references public.leagues(id) on delete cascade,
  season integer not null,
  roster_id integer not null,
  owner_id text,
  co_owners jsonb not null default '[]'::jsonb,
  username text,
  display_name text,
  team_name text not null,
  avatar text,
  is_commissioner boolean not null default false,
  wins integer not null default 0,
  losses integer not null default 0,
  ties integer not null default 0,
  fpts numeric(10,2) not null default 0,
  fpts_against numeric(10,2) not null default 0,
  ppts numeric(10,2) not null default 0,
  total_moves integer not null default 0,
  waiver_budget_used integer not null default 0,
  waiver_position integer,
  final_rank integer,
  record_string text,
  roster_settings jsonb not null default '{}'::jsonb,
  roster_players jsonb not null default '[]'::jsonb,
  roster_taxi jsonb not null default '[]'::jsonb,
  roster_reserve jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now(),
  unique (league_id, roster_id)
);

create table public.sleeper_matchups (
  id bigint generated always as identity primary key,
  league_id bigint not null references public.leagues(id) on delete cascade,
  season integer not null,
  week integer not null,
  is_playoff boolean not null default false,
  matchup_id integer,
  roster_id integer not null,
  owner text,
  team_name text not null,
  opponent_roster_id integer,
  opponent_owner text,
  opponent_team_name text,
  points numeric(8,2) not null default 0,
  custom_points numeric(8,2),
  opponent_points numeric(8,2),
  projected_points numeric(8,2) not null default 0,
  opponent_projected_points numeric(8,2),
  bench_points numeric(8,2) not null default 0,
  bench_projected_points numeric(8,2) not null default 0,
  points_over_projected numeric(8,2) not null default 0,
  result text check (result in ('W', 'L', 'T', 'BYE')),
  margin numeric(8,2),
  starters jsonb not null default '[]'::jsonb,
  starters_points jsonb not null default '[]'::jsonb,
  players jsonb not null default '[]'::jsonb,
  players_points jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  unique (league_id, week, roster_id)
);

create table public.sleeper_matchup_players (
  id bigint generated always as identity primary key,
  league_id bigint not null references public.leagues(id) on delete cascade,
  season integer not null,
  week integer not null,
  roster_id integer not null,
  owner text,
  sleeper_player_id text not null,
  player_name text not null,
  position text not null,
  nfl_team text,
  is_starter boolean not null default false,
  starter_slot text not null default 'BN',
  starter_index smallint,
  actual_points numeric(8,2) not null default 0,
  projected_points numeric(8,2),
  points_diff numeric(8,2),
  actual_stats jsonb not null default '{}'::jsonb,
  projected_stats jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  unique (league_id, week, roster_id, sleeper_player_id)
);

create table public.sleeper_playoff_brackets (
  id bigint generated always as identity primary key,
  league_id bigint not null references public.leagues(id) on delete cascade,
  season integer not null,
  bracket_type text not null check (bracket_type in ('winners', 'losers')),
  round integer not null,
  match_id integer not null,
  team1_roster_id integer,
  team2_roster_id integer,
  winner_roster_id integer,
  loser_roster_id integer,
  placement integer,
  team1_from jsonb,
  team2_from jsonb,
  raw jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  unique (league_id, bracket_type, match_id)
);

create table public.sleeper_drafts (
  draft_id text primary key,
  league_id bigint not null references public.leagues(id) on delete cascade,
  season integer not null,
  draft_type text not null,
  status text not null,
  rounds integer not null,
  start_time timestamptz,
  draft_order jsonb not null default '{}'::jsonb,
  slot_to_roster_id jsonb not null default '{}'::jsonb,
  settings jsonb not null default '{}'::jsonb,
  metadata jsonb not null default '{}'::jsonb,
  traded_picks jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now()
);

create table public.sleeper_draft_picks (
  id bigint generated always as identity primary key,
  draft_id text not null references public.sleeper_drafts(draft_id) on delete cascade,
  league_id bigint not null references public.leagues(id) on delete cascade,
  season integer not null,
  pick_no integer not null,
  round integer not null,
  draft_slot integer not null,
  roster_id integer not null,
  picked_by text,
  owner text,
  sleeper_player_id text not null,
  player_name text not null,
  position text,
  nfl_team text,
  is_keeper boolean not null default false,
  metadata jsonb not null default '{}'::jsonb,
  unique (draft_id, pick_no)
);

create table public.sleeper_transactions (
  transaction_id text primary key,
  league_id bigint not null references public.leagues(id) on delete cascade,
  season integer not null,
  week integer not null,
  type text not null,
  status text not null,
  creator text,
  created_at timestamptz not null,
  status_updated_at timestamptz,
  roster_ids integer[] not null default '{}',
  consenter_ids integer[] not null default '{}',
  adds jsonb not null default '{}'::jsonb,
  drops jsonb not null default '{}'::jsonb,
  draft_picks jsonb not null default '[]'::jsonb,
  waiver_budget jsonb not null default '[]'::jsonb,
  settings jsonb not null default '{}'::jsonb,
  metadata jsonb not null default '{}'::jsonb
);

create table public.sleeper_traded_picks (
  id bigint generated always as identity primary key,
  league_id bigint not null references public.leagues(id) on delete cascade,
  pick_season text not null,
  round integer not null,
  original_roster_id integer not null,
  owner_roster_id integer not null,
  previous_owner_roster_id integer,
  original_owner text,
  current_owner text,
  updated_at timestamptz not null default now(),
  unique (league_id, pick_season, round, original_roster_id)
);

-- Indexes on foreign keys and primary analytical query paths
create index idx_sleeper_league_seasons_season on public.sleeper_league_seasons (season desc);
create index idx_sleeper_league_managers_league on public.sleeper_league_managers (league_id);
create index idx_sleeper_league_managers_owner on public.sleeper_league_managers (display_name, season desc);
create index idx_sleeper_matchups_league_week on public.sleeper_matchups (league_id, week);
create index idx_sleeper_matchups_owner_season_week on public.sleeper_matchups (owner, season desc, week);
create index idx_sleeper_matchup_players_league_week_roster on public.sleeper_matchup_players (league_id, week, roster_id);
create index idx_sleeper_matchup_players_owner_season on public.sleeper_matchup_players (owner, season desc, week);
create index idx_sleeper_matchup_players_player_season on public.sleeper_matchup_players (sleeper_player_id, season desc, week);
create index idx_sleeper_playoff_brackets_league on public.sleeper_playoff_brackets (league_id, bracket_type, round);
create index idx_sleeper_drafts_league on public.sleeper_drafts (league_id, season desc);
create index idx_sleeper_draft_picks_league_round on public.sleeper_draft_picks (league_id, round, pick_no);
create index idx_sleeper_draft_picks_player on public.sleeper_draft_picks (sleeper_player_id);
create index idx_sleeper_transactions_league_week on public.sleeper_transactions (league_id, week, created_at desc);
create index idx_sleeper_transactions_type_created on public.sleeper_transactions (type, created_at desc);
create index idx_sleeper_traded_picks_league on public.sleeper_traded_picks (league_id, pick_season, round);

-- Row Level Security (public read-only dashboard; writes restricted to secret/service_role)
alter table public.sleeper_league_seasons enable row level security;
alter table public.sleeper_league_managers enable row level security;
alter table public.sleeper_matchups enable row level security;
alter table public.sleeper_matchup_players enable row level security;
alter table public.sleeper_playoff_brackets enable row level security;
alter table public.sleeper_drafts enable row level security;
alter table public.sleeper_draft_picks enable row level security;
alter table public.sleeper_transactions enable row level security;
alter table public.sleeper_traded_picks enable row level security;

create policy "public_read_sleeper_league_seasons" on public.sleeper_league_seasons
  for select to anon, authenticated using (true);
create policy "public_read_sleeper_league_managers" on public.sleeper_league_managers
  for select to anon, authenticated using (true);
create policy "public_read_sleeper_matchups" on public.sleeper_matchups
  for select to anon, authenticated using (true);
create policy "public_read_sleeper_matchup_players" on public.sleeper_matchup_players
  for select to anon, authenticated using (true);
create policy "public_read_sleeper_playoff_brackets" on public.sleeper_playoff_brackets
  for select to anon, authenticated using (true);
create policy "public_read_sleeper_drafts" on public.sleeper_drafts
  for select to anon, authenticated using (true);
create policy "public_read_sleeper_draft_picks" on public.sleeper_draft_picks
  for select to anon, authenticated using (true);
create policy "public_read_sleeper_transactions" on public.sleeper_transactions
  for select to anon, authenticated using (true);
create policy "public_read_sleeper_traded_picks" on public.sleeper_traded_picks
  for select to anon, authenticated using (true);

grant select on
  public.sleeper_league_seasons,
  public.sleeper_league_managers,
  public.sleeper_matchups,
  public.sleeper_matchup_players,
  public.sleeper_playoff_brackets,
  public.sleeper_drafts,
  public.sleeper_draft_picks,
  public.sleeper_transactions,
  public.sleeper_traded_picks
to anon, authenticated;
