# Paulie's on 4th & 14 — Dynasty Analytics Platform

> *"Playing poker, eating Italian, and watching football"*

Production dynasty fantasy football analytics dashboard, league history archive, and automated ingestion pipeline for **Paulie's on 4th & 14** (12-team Superflex, 0.5 PPR dynasty league on Sleeper).

Built with **Next.js 16 (App Router)**, **React 19**, **TypeScript**, **Tailwind CSS v4**, **Recharts**, **Supabase Postgres**, **GitHub Actions**, and **Vercel**.

---

## System Architecture

```mermaid
flowchart TD
    subgraph External["External Data Sources"]
        FC["FantasyCalc API<br/>(Dynasty/Redraft values, rosters, waivers)"]
        SL["Sleeper API<br/>(Matchups, projections, trades, drafts, brackets)"]
        ESPN["ESPN Fantasy API<br/>(Projection fallback for stale Sleeper gaps)"]
    end

    subgraph Automation["GitHub Actions (Scheduled & Manual)"]
        DI["daily-ingest.yml<br/>07:00 UTC daily"]
        WM["weekly-matchups.yml<br/>Thu/Sat/Sun/Mon projections<br/>Tue/Thu final scores"]
        HC["health-check.yml<br/>08:00 UTC daily"]
        CI["ci.yml<br/>Typecheck, Lint, Vitest, Build"]
    end

    subgraph DB["Supabase Postgres (20 Tables + RLS)"]
        PG[("Snapshots, Attribution, Tenures,<br/>Trades, Production, Matchups,<br/>History Archive, Ingestion Runs")]
    end

    subgraph App["Vercel / Next.js 16 App Router"]
        SSR["9 Dashboard Routes + API Routes"]
        CACHE["Next.js Data Cache (unstable_cache)<br/>1h Chrome TTL · 24h Tab TTL"]
        REVAL["POST /api/revalidate<br/>Bearer-auth tag expire + pre-warm"]
        HEALTH["GET /api/health<br/>Freshness & run status check"]
        OBS["Vercel Analytics & Custom Metrics<br/>(@vercel/functions)"]
    end

    FC --> DI
    SL --> DI
    SL --> WM
    ESPN --> WM

    DI -->|"service-role upserts"| PG
    WM -->|"service-role upserts"| PG
    DI -->|"revalidate + warm"| REVAL
    WM -->|"revalidate + warm"| REVAL
    HC -->|"GET status + webhook alert"| HEALTH

    PG -->|"read-only anon key under RLS"| CACHE
    CACHE --> SSR
    REVAL --> CACHE
    PG --> HEALTH
    SSR --> OBS
```

---

## Dashboard Routes & Features

All routes preserve the top-bar `?season=` parameter (`2026`, `2025`, or `all`) via [`src/lib/navigation.ts`](src/lib/navigation.ts), with responsive compact desktop tab labels so all 9 sections fit on a single row without horizontal scrolling.

| Route | Tab | Purpose |
| :--- | :--- | :--- |
| `/` | **Rankings & Trends** | Combined power rankings & value trends hub. Includes the 4 KPI summary cards (Chip Leader, #1 Contender, Hottest Heater, Youngest Stack), sortable league standings, animated positional value composition chart & rank heatmap, multi-mode Dynasty/Redraft trend lines (`Raw`, `Delta`, `vs Mean`, `vs Median`, `Rebased = 100`), and Dynasty vs. Redraft competitive window scatter plot. |
| `/attribution` | **Attribution** | 100%-reconciled decomposition of team dynasty value changes into **Held Asset Repricing** vs. **Net Roster Moves** (`Repricing + Net Moves === Total Change`). Automatically normalizes FantasyCalc league-wide pick-feed glitches, scores manager profiles vs. league average, and renders side-by-side **Received vs. Sent** breakdowns for every single-day move swing using `sleeper_trades`, `sleeper_transactions`, `sleeper_draft_picks`, `player_tenures`, and `roster_assets`. |
| `/trades` | **Tenures & Trades** | Player tenure gainers/losers (strict continuous ownership) positioned above the complete Sleeper trade ledger. Evaluates **Players + Picks** (with auto-resolved future rookie picks) and **Players Only** trade alpha leaderboards, Best Sells, Best Buys, and Sold Too Early tables. |
| `/turnover` | **Ship of Theseus** | Tracks roster turnover from a baseline snapshot (season-aligned or all-time) across raw player count, dynasty value share, and production share, with multi-team turnover trajectories and surviving vs. departed vs. new-timber breakdowns. |
| `/chessies-alpha` | **CHESSIE's Alpha** | Start/sit decision audit comparing actual starters against projection-optimal lineups (`CHESSIE's Alpha = Actual Pts − Proj-Optimal Actual Pts`), swap rate %, Biggest Butlerian / Stan / Not-a-Fan override tracking, playoff exclusion toggle (default off), and Sleeper/ESPN projection provenance tags. |
| `/production` | **In-Season Production** | Regular-season starter scoring by position (animated sortable stacked bar + table), Passing + Rushing + Receiving Yards vs. Touchdowns scatter plot with OLS linear regression ($R^2$ and expected-TD residuals), and **Injury Impact Analysis** backed by official `nflverse` weekly injury reports + IR/PUP/NFI designations, mid-game injury exits, and Superflex pre-season ADP weighting. |
| `/team` | **Team & Waivers** | Deep-linked manager roster drilldown (`/team?owner=...`): projected starters vs. bench & draft picks, 30-day risers/fallers, sortable/searchable full roster, and top available waiver wire players. |
| `/history` | **History** | League history yearbook: Hall of Champions banners (Dynasty + Pre-Dynasty Keeper Era 2021–2024), reseeding playoff & Toilet Bowl tournament brackets, Top 10 Highest & Lowest single-week scores with expandable starter box scores, all-time franchise standings, H2H rivalry matrix, and historical draft boards. |
| `/trophies` | **Trophy Room** | Dedicated per-manager showcase (`/trophies?owner=...`) featuring elevated 3D embroidered felt **Stadium Rafters** banners (script metallic years in self-hosted *Lobster Two*, form-fitting 5-sided pentagon SVG stitching) and a **Cozy 3D Mahogany Trophy Bookcase** housing 30 custom 3D miniature figurines covering league titles, Keeper Era titles, personalized division champ trophies (*Straight White Male Division*, *Flock of Distinguished Gentlemen*, *Quad Kings*), 17 annual **Paulie's Awards**, and the Wall of Shame (*The 💩 King*). |

---

## Automated Ingestion & Data Pipeline

All scheduled ingestion runs in **GitHub Actions** using server-only credentials (`SUPABASE_SECRET_KEY`), keeping write privileges completely off the public frontend runtime.

### 1. Daily Ingest ([`.github/workflows/daily-ingest.yml`](.github/workflows/daily-ingest.yml))
Runs daily at **07:00 UTC** (`npm run ingest:local` → `scripts/ingest.ts` → `src/lib/ingest.ts`):
1. Pulls FantasyCalc dynasty/redraft values, team rosters, and top waivers for all active leagues in `public.leagues`.
2. Inserts a daily snapshot into `snapshots`, `team_snapshots`, and `roster_assets`, and computes `daily_value_attribution` against the prior snapshot.
3. Incrementally advances `player_tenures` for hold-duration and direct-trade tracking.
4. Syncs newly completed Sleeper trades into `sleeper_trades` (respecting `EXCLUDED_TRADE_TRANSACTION_IDS` in [`src/lib/sleeper-trades.ts`](src/lib/sleeper-trades.ts) for non-real roster-swap transactions), re-prices existing trades against current FantasyCalc values, and auto-resolves traded future picks once rookie drafts complete.
5. Syncs Sleeper season production (`sleeper_team_production`, `sleeper_player_production`) and logs run telemetry in `ingestion_runs`.
6. Calls `POST /api/revalidate` to expire `dashboard:daily` & `dashboard:chrome` tags, waits 2s for propagation, and pre-warms all tab caches.

### 2. Weekly Matchups & Projections ([`.github/workflows/weekly-matchups.yml`](.github/workflows/weekly-matchups.yml))
Runs during NFL season (Sep–Jan) via `npm run harvest:sleeper` (`scripts/harvest-sleeper-week.ts`):
- **Pre-game projection harvests** (`--mode projections`): Thu 23:00 UTC, Sat 17:00 UTC (Dec/Jan), Sun 13:00 UTC, Sun 16:45 UTC (post-inactives), Mon 23:00 UTC. Captures pre-kickoff Sleeper projections with an ESPN Fantasy fallback (`src/lib/espn-fallback.ts`) when Sleeper projections are missing or stale.
- **Post-matchup final score harvests** (`--mode scores`): Tue 10:00 UTC (post-MNF) and Thu 10:00 UTC (post-Wednesday official NFL stat corrections). Updates `sleeper_matchups`, `sleeper_matchup_players`, brackets, and standings.
- Revalidates and pre-warms `dashboard:weekly` (`CHESSIE's Alpha`, `History`, `Trophy Room`) and `dashboard:chrome`.

### 3. Health Monitoring & CI
- **Nightly Health Check** ([`.github/workflows/health-check.yml`](.github/workflows/health-check.yml), 08:00 UTC): Polls `GET /api/health` and posts to `ALERT_WEBHOOK_URL` if the latest ingest failed or data is stale.
- **CI** ([`.github/workflows/ci.yml`](.github/workflows/ci.yml)): Runs `typecheck`, `lint`, `test` (Vitest), and `build` on pull requests and pushes.

---

## Caching & Revalidation Strategy

Defined in [`src/lib/cache.ts`](src/lib/cache.ts), [`src/lib/queries.ts`](src/lib/queries.ts), and [`src/app/api/revalidate/route.ts`](src/app/api/revalidate/route.ts):

- **Bounded Cache Keys**: `?season=` is normalized via `normalizeSeasonCacheKey()` to `default`, `all`, or a 4-digit year so arbitrary query parameters cannot explode cache cardinality.
- **Two-Tier TTLs**:
  - `CHROME_CACHE_REVALIDATE_SECONDS = 3600` (1 hour) for shared header chrome & ingestion health alerts.
  - `DASHBOARD_CACHE_REVALIDATE_SECONDS = 86400` (24 hours) for per-tab analytics datasets.
- **Instant Tag Invalidation + Pre-Warm**: After daily/weekly workflows succeed, `POST /api/revalidate` (authenticated with timing-safe SHA-256 comparison against `REVALIDATE_SECRET`) invalidates only the affected tags (`dashboard:daily`, `dashboard:weekly`, `dashboard:chrome`) and executes parallel cache-warming loaders so users hit warm caches immediately.

---

## Database Schema (Supabase Postgres)

Managed via SQL migrations in [`supabase/migrations/`](supabase/migrations/). All 20 tables in `public` enforce Row Level Security (public read-only `SELECT` via publishable key; writes restricted to the server-only secret key; excess public grants revoked in `20261227000001_revoke_excess_public_grants.sql`).

| Domain | Tables |
| :--- | :--- |
| **Core Dynasty Snapshots** | `leagues`, `snapshots`, `players`, `team_snapshots`, `roster_assets`, `ingestion_runs` |
| **Attribution & Trades** | `daily_value_attribution`, `player_tenures`, `sleeper_trades` |
| **Production & CHESSIE's Alpha** | `sleeper_team_production`, `sleeper_player_production`, `sleeper_matchups`, `sleeper_matchup_players` |
| **League History Archive** | `sleeper_league_seasons`, `sleeper_league_managers`, `sleeper_playoff_brackets`, `sleeper_drafts`, `sleeper_draft_picks`, `sleeper_transactions`, `sleeper_traded_picks` |

> **Note on storage compaction**: Historical `roster_assets` rows are compacted to periodic checkpoints + recent snapshots to stay lean in Postgres. Because `player_tenures`, `sleeper_trades`, `sleeper_transactions`, and `sleeper_draft_picks` retain full history, Attribution move breakdowns reconstruct exact players and draft picks even on compacted dates.

---

## Security, Static Assets & Observability

- **HTTP Security Headers** ([`next.config.ts`](next.config.ts)): Strict Content Security Policy (`default-src 'self'`, `img-src 'self' data: blob: https://sleepercdn.com`, `font-src 'self' data:`, `frame-ancestors 'none'`), `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, and `Permissions-Policy`.
- **Self-Hosted Media & Fonts**:
  - 30 sculpted 3D trophy figurines in `public/trophies/` and 5 velvet/felt banner templates in `public/banners/` (validated by `tests/league-history.test.ts`).
  - Self-hosted `src/app/fonts/LobsterTwo-BoldItalic.woff2` loaded via `next/font/local` for banner embroidery without external font requests.
- **Observability**: Emits Vercel Custom Metrics (`dashboard.page.loaded`, `dashboard.page.duration_ms`, `revalidate.completed`, etc.) via `@vercel/functions`, plus `@vercel/analytics` in [`src/app/layout.tsx`](src/app/layout.tsx).

---

## Project Layout

```text
├── .github/workflows/       # CI, daily ingest, weekly matchup harvest, nightly health check
├── public/
│   ├── banners/             # 5 custom 3D hanging banner templates (420×750 PNG)
│   ├── trophies/            # 30 custom 3D trophy figurines (transparent PNG)
│   └── paulies-logo.png     # Official league crest
├── scripts/                 # CLI entrypoints for ingest, weekly harvest, and historical backfills
├── src/
│   ├── app/                 # Next.js App Router pages, layout, global CSS, API routes (/api/health, /api/revalidate)
│   ├── components/          # DashboardFrame + 9 tab views + shared charts, tables, and TrophyArt
│   └── lib/                 # Pure analytics, CHESSIE's Alpha, league history, Sleeper sync, caching & queries
├── supabase/migrations/     # Declarative SQL migrations and RLS hardening
└── tests/                   # Vitest unit test suites (analytics, chessies-alpha, ingest, league-history, sleeper-history)
```

---

## Environment Variables & Secrets

| Variable | Scope | Purpose |
| :--- | :--- | :--- |
| `NEXT_PUBLIC_SUPABASE_URL` | Public (Vercel + Local) | Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Public (Vercel + Local) | Read-only anon/publishable key (enforced by RLS) |
| `SUPABASE_SECRET_KEY` | Server / GitHub Actions only | Privileged key for ingestion & backfill writes |
| `REVALIDATE_SECRET` | Vercel + GitHub Actions | Bearer token for `POST /api/revalidate` |
| `ALERT_WEBHOOK_URL` | GitHub Actions (optional) | Webhook notified on failed ingestion or health checks |

---

## Local Development & Scripts

1. **Install dependencies**:
   ```bash
   npm install
   ```
2. **Configure environment**:
   ```bash
   cp .env.example .env.local
   ```
   Fill in `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (plus `SUPABASE_SECRET_KEY` for local ingestion/backfills).
3. **Run the development server**:
   ```bash
   npm run dev
   ```
4. **Verification & data CLI scripts**:
   ```bash
   npm run typecheck         # TypeScript check (tsc --noEmit)
   npm run lint              # ESLint
   npm test                  # Vitest suite (55 unit tests)
   npm run build             # Production Next.js build
   npm run ingest:local      # Run daily FantasyCalc + Sleeper ingest locally
   npm run harvest:sleeper   # Harvest weekly Sleeper projections or final scores
   npm run backfill:sleeper  # Backfill historical Sleeper archive tables
   ```

---

## Adding a New Season

When Sleeper rolls over to a new league ID for a new season:

1. Mark the previous season inactive and insert the new season into `public.leagues`:
   ```sql
   update public.leagues set is_active = false where season = 2026;
   insert into public.leagues (sleeper_league_id, season, name, is_active, season_start_date)
   values ('<NEW_SLEEPER_LEAGUE_ID>', 2027, 'Paulie''s on 4th and 14', true, '2027-07-15');
   ```
2. The daily and weekly GitHub Actions workflows automatically discover the new active league, begin ingesting snapshots/matchups/trades/history, and warm the new season in the dashboard selector while preserving all prior seasons.
