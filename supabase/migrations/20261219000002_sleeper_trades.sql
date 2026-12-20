-- Full Sleeper trades table including both players and draft picks (with resolved rookies)

create table public.sleeper_trades (
  id bigint generated always as identity primary key,
  transaction_id text not null unique,
  league_id bigint not null references public.leagues(id) on delete cascade,
  season integer not null,
  week integer not null default 1,
  traded_at timestamptz not null,
  trade_date date not null,
  roster_ids integer[] not null default '{}',
  has_picks boolean not null default false,
  sides jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now()
);

create index idx_sleeper_trades_league_date on public.sleeper_trades (league_id, traded_at desc);
create index idx_sleeper_trades_date on public.sleeper_trades (traded_at desc);

alter table public.sleeper_trades enable row level security;

create policy "public_read_sleeper_trades" on public.sleeper_trades
  for select to anon, authenticated using (true);

grant select on public.sleeper_trades to anon, authenticated;
