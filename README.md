# Paulie's Dynasty FF — Analytics Dashboard

Production analytics dashboard and automated ingestion pipeline for **Paulie's on 4th and 14** (12-team Superflex 0.5 PPR Dynasty Fantasy Football league on Sleeper), powered by **Next.js**, **Supabase Postgres**, **Vercel Schedules**, **FantasyCalc**, and the **Sleeper API**.

## Features

- **Value Trends**: Interactive Dynasty & Redraft team value charts over time with team toggles (click to toggle, double-click to solo), date range presets (`30D`, `90D`, `Season`, `All`), and five analysis modes:
  - Raw Overall Value
  - Change from Start of Window
  - Normalized vs. League Mean (`100` benchmark)
  - Normalized vs. League Median (`100` benchmark)
  - Rebased Relative Value Index (`Start = 100`)
  - Plus a **Dynasty vs. Redraft Competitive Window** scatter plot.
- **Power Rankings & Positions**: Sortable league standings (record, points, PPG rank, Max PF rank, 30-day trend, adjusted average age), stacked positional composition chart, and positional rank heatmap (`QB`, `RB`, `WR`, `TE`, `Picks`).
- **Value Attribution**: 100%-reconciled decomposition of team dynasty value changes into **Asset Repricing** vs. **Net Roster Moves** (additions & departures), with per-team cumulative small multiples.
- **Tenures & Trade Alpha**: Player tenure gainers/losers, direct-trade detection across consecutive snapshots, Trade Alpha leaderboard, Best Sells, and Sold Too Early tables.
- **Sleeper Production**: Regular-season starter Passing + Rushing + Receiving Yards vs. Touchdowns scatter plot with OLS linear regression ($R^2$ and expected-TD residuals).
- **Team Detail & Waivers**: Full team drilldown (projected starters vs. bench & draft picks, 30-day risers/fallers, search/position filters) and top available waiver wire players.
- **Multi-Season Support**: Switch between the `2025`, `2026`, or `All Seasons` views. Add future seasons simply by inserting a new row in the `leagues` table.

## Architecture

- **Frontend / SSR**: Next.js App Router (TypeScript, Tailwind CSS v4, Recharts), deployed on Vercel.
- **Database**: Supabase Postgres with Row Level Security (public read-only `SELECT` policies on dashboard tables; writes restricted to server-only secret key). Schema migrations live in [`supabase/migrations/`](supabase/migrations/).
- **Daily Ingestion**: Private Vercel Schedule (`vercel.json` → `src/app/api/schedules/ingest/route.ts`) running daily at `07:00 UTC` via `@vercel/schedules` (`handleSchedule`). Fetches FantasyCalc & Sleeper data for all active leagues in `public.leagues`, updates `snapshots`, `team_snapshots`, `roster_assets`, `daily_value_attribution`, and `sleeper_team_production`, and records idempotent run logs in `public.ingestion_runs`.
- **Observability**: Emits Vercel Custom Metrics (`dashboard.query.loaded`, `dashboard.query.duration_ms`, `ingestion.snapshots_saved`, `ingestion.duration_ms`, `ingestion.sleeper_sync`) via `@vercel/functions`.

## Local Development

1. Install dependencies:
   ```bash
   npm install
   ```
2. Copy environment variables:
   ```bash
   cp .env.example .env.local
   ```
   Fill in `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (and `SUPABASE_SECRET_KEY` if running local ingestion or backfills).
3. Start the dev server:
   ```bash
   npm run dev
   ```
4. Run checks:
   ```bash
   npm run typecheck
   npm run lint
   npm test
   npm run build
   ```

## Adding a New Season

When Sleeper rolls over to a new league ID for a new season:
1. Mark the previous season inactive and insert the new season in `public.leagues`:
   ```sql
   update public.leagues set is_active = false where season = 2026;
   insert into public.leagues (sleeper_league_id, season, name, is_active, season_start_date)
   values ('<NEW_SLEEPER_LEAGUE_ID>', 2027, 'Paulie''s on 4th and 14', true, '2027-07-15');
   ```
2. The daily Vercel Schedule automatically begins ingesting the new season while preserving all historical seasons in the dashboard selector.
