-- Initial schema for Paulie's Dynasty FF Dashboard

create table public.leagues (
  id bigint generated always as identity primary key,
  sleeper_league_id text not null unique,
  season integer not null,
  name text not null,
  is_active boolean not null default true,
  season_start_date date,
  settings jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.snapshots (
  id bigint generated always as identity primary key,
  league_id bigint not null references public.leagues(id) on delete cascade,
  captured_at timestamptz not null,
  source_updated_at timestamptz not null,
  snapshot_date date not null,
  source_filename text,
  max_qb_value integer,
  max_rb_value integer,
  max_wr_value integer,
  max_te_value integer,
  max_pick_value integer,
  top_waivers jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  unique (league_id, captured_at)
);

create table public.team_snapshots (
  id bigint generated always as identity primary key,
  snapshot_id bigint not null references public.snapshots(id) on delete cascade,
  league_id bigint not null references public.leagues(id) on delete cascade,
  snapshot_date date not null,
  owner_id text not null,
  owner text not null,
  roster_id integer not null,
  team_name text not null,
  dynasty_overall_value integer not null,
  dynasty_overall_rank integer not null,
  dynasty_qb_value integer not null default 0,
  dynasty_qb_rank integer,
  dynasty_rb_value integer not null default 0,
  dynasty_rb_rank integer,
  dynasty_wr_value integer not null default 0,
  dynasty_wr_rank integer,
  dynasty_te_value integer not null default 0,
  dynasty_te_rank integer,
  dynasty_pick_value integer not null default 0,
  dynasty_pick_rank integer,
  dynasty_trend_30_day integer not null default 0,
  adjusted_average_age numeric(5,2),
  redraft_overall_value integer not null default 0,
  redraft_overall_rank integer,
  redraft_qb_value integer not null default 0,
  redraft_qb_rank integer,
  redraft_rb_value integer not null default 0,
  redraft_rb_rank integer,
  redraft_wr_value integer not null default 0,
  redraft_wr_rank integer,
  redraft_te_value integer not null default 0,
  redraft_te_rank integer,
  redraft_trend_30_day integer not null default 0,
  wins integer not null default 0,
  losses integer not null default 0,
  ties integer not null default 0,
  points_scored numeric(8,2) not null default 0,
  ppg_rank integer,
  max_points_for_rank integer,
  unique (snapshot_id, owner)
);

create table public.players (
  id integer primary key,
  sleeper_id text,
  name text not null,
  position text not null,
  nfl_team text,
  age numeric(4,1),
  birthday date,
  college text,
  yoe integer,
  updated_at timestamptz not null default now()
);

create table public.roster_assets (
  id bigint generated always as identity primary key,
  snapshot_id bigint not null references public.snapshots(id) on delete cascade,
  owner_id text not null,
  owner text not null,
  player_id integer not null references public.players(id),
  occurrence smallint not null default 0,
  dynasty_value integer not null default 0,
  redraft_value integer not null default 0,
  overall_rank integer,
  position_rank integer,
  trend_30_day integer not null default 0,
  starter boolean not null default false,
  tier integer,
  unique (snapshot_id, owner, player_id, occurrence)
);

create table public.daily_value_attribution (
  id bigint generated always as identity primary key,
  league_id bigint not null references public.leagues(id) on delete cascade,
  snapshot_id bigint not null references public.snapshots(id) on delete cascade,
  snapshot_date date not null,
  owner text not null,
  retained_asset_repricing integer not null default 0,
  additions_value integer not null default 0,
  departures_value integer not null default 0,
  net_roster_change integer not null default 0,
  reported_value_change integer not null default 0,
  unique (snapshot_id, owner)
);

create table public.player_tenures (
  id bigint generated always as identity primary key,
  player_id integer not null references public.players(id),
  tenure_index integer not null,
  owner text not null,
  team_name text not null,
  tenure_start timestamptz not null,
  tenure_end timestamptz not null,
  start_snapshot_id bigint not null references public.snapshots(id) on delete cascade,
  end_snapshot_id bigint not null references public.snapshots(id) on delete cascade,
  start_value integer not null,
  end_value integer not null,
  start_rank integer,
  end_rank integer,
  value_change integer not null,
  pct_change numeric(8,1),
  days integer not null default 0,
  snapshots_count integer not null default 1,
  is_direct_trade boolean not null default false,
  next_owner text,
  next_end_value integer,
  trade_alpha integer,
  unique (player_id, tenure_index)
);

create table public.sleeper_team_production (
  id bigint generated always as identity primary key,
  league_id bigint not null references public.leagues(id) on delete cascade,
  season integer not null,
  last_scored_week integer not null,
  roster_id integer not null,
  owner_id text,
  owner text,
  team_name text not null,
  total_yards numeric(10,1) not null default 0,
  total_tds numeric(8,1) not null default 0,
  pass_yards numeric(10,1) not null default 0,
  rush_yards numeric(10,1) not null default 0,
  rec_yards numeric(10,1) not null default 0,
  pass_tds numeric(8,1) not null default 0,
  rush_tds numeric(8,1) not null default 0,
  rec_tds numeric(8,1) not null default 0,
  updated_at timestamptz not null default now(),
  unique (league_id, roster_id)
);

create table public.ingestion_runs (
  id bigint generated always as identity primary key,
  execution_id text unique,
  source text not null default 'schedule',
  status text not null default 'running',
  leagues_processed integer not null default 0,
  snapshots_inserted integer not null default 0,
  error_message text,
  started_at timestamptz not null default now(),
  finished_at timestamptz
);

-- Indexes on foreign keys and query paths
create index idx_snapshots_league_date on public.snapshots (league_id, snapshot_date desc, captured_at desc);
create index idx_snapshots_date on public.snapshots (snapshot_date desc, captured_at desc);
create index idx_team_snapshots_league_date on public.team_snapshots (league_id, snapshot_date desc);
create index idx_team_snapshots_owner_date on public.team_snapshots (owner, snapshot_date desc);
create index idx_team_snapshots_snapshot on public.team_snapshots (snapshot_id);
create index idx_players_position on public.players (position);
create index idx_roster_assets_snapshot_owner on public.roster_assets (snapshot_id, owner);
create index idx_roster_assets_player_snapshot on public.roster_assets (player_id, snapshot_id);
create index idx_daily_value_attribution_league_date on public.daily_value_attribution (league_id, snapshot_date);
create index idx_daily_value_attribution_owner_date on public.daily_value_attribution (owner, snapshot_date);
create index idx_player_tenures_owner on public.player_tenures (owner);
create index idx_player_tenures_direct_trade on public.player_tenures (is_direct_trade) where is_direct_trade = true;
create index idx_player_tenures_start_snap on public.player_tenures (start_snapshot_id);
create index idx_player_tenures_end_snap on public.player_tenures (end_snapshot_id);
create index idx_sleeper_production_league on public.sleeper_team_production (league_id);

-- Row Level Security (public read-only dashboard; writes restricted to secret/service_role)
alter table public.leagues enable row level security;
alter table public.snapshots enable row level security;
alter table public.team_snapshots enable row level security;
alter table public.players enable row level security;
alter table public.roster_assets enable row level security;
alter table public.daily_value_attribution enable row level security;
alter table public.player_tenures enable row level security;
alter table public.sleeper_team_production enable row level security;
alter table public.ingestion_runs enable row level security;

create policy "public_read_leagues" on public.leagues for select to anon, authenticated using (true);
create policy "public_read_snapshots" on public.snapshots for select to anon, authenticated using (true);
create policy "public_read_team_snapshots" on public.team_snapshots for select to anon, authenticated using (true);
create policy "public_read_players" on public.players for select to anon, authenticated using (true);
create policy "public_read_roster_assets" on public.roster_assets for select to anon, authenticated using (true);
create policy "public_read_daily_value_attribution" on public.daily_value_attribution for select to anon, authenticated using (true);
create policy "public_read_player_tenures" on public.player_tenures for select to anon, authenticated using (true);
create policy "public_read_sleeper_team_production" on public.sleeper_team_production for select to anon, authenticated using (true);

grant usage on schema public to anon, authenticated;
grant select on
  public.leagues,
  public.snapshots,
  public.team_snapshots,
  public.players,
  public.roster_assets,
  public.daily_value_attribution,
  public.player_tenures,
  public.sleeper_team_production
to anon, authenticated;
