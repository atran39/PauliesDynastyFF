import { getSupabaseAdminClient, getSupabasePublicClient } from './supabase';

export interface NflPlayerInjuryRow {
  season: number;
  week: number;
  sleeper_player_id: string;
  gsis_id: string | null;
  player_name: string;
  position: string;
  nfl_team: string | null;
  injury_status: string;
  primary_injury: string | null;
  source: 'nflverse' | 'sleeper_live';
}

const TRACKED_POSITIONS = new Set(['QB', 'RB', 'WR', 'TE']);

// Official NFL roster reserve status_description_abbr codes that represent medical/injury reserve ONLY.
// Explicitly excludes R40 (Suspended), E02 (Exempt), R06/R02 (Retired), R33 (Left Squad / DNR).
const INJURY_RESERVE_CODE_MAP: Record<string, 'IR' | 'PUP' | 'NFI'> = {
  R01: 'IR', // Injured Reserve
  R48: 'IR', // Injured Reserve - Designated for Return (still on IR that week)
  A01: 'IR', // Placed on Reserve / IR transition week (only when status === 'RES')
  R04: 'PUP', // Reserve / Physically Unable to Perform
  R49: 'PUP', // Reserve / PUP or NFI - Designated for Return
  R05: 'NFI', // Reserve / Non-Football Injury
  R27: 'NFI', // Reserve / Non-Football Illness
};

const SLEEPER_LIVE_INJURY_STATUSES = new Set(['Out', 'Doubtful', 'IR', 'PUP', 'NFI']);

const NFLVERSE_INJURIES_URL = (season: number) =>
  `https://github.com/nflverse/nflverse-data/releases/download/injuries/injuries_${season}.csv`;
const NFLVERSE_ROSTERS_URL = (season: number) =>
  `https://github.com/nflverse/nflverse-data/releases/download/weekly_rosters/roster_weekly_${season}.csv`;

/**
 * RFC-4180 compliant single-line CSV parser (handles quoted commas and escaped quotes).
 */
export function parseNflverseCsvLine(line: string): string[] {
  const out: string[] = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      out.push(cur);
      cur = '';
    } else {
      cur += ch;
    }
  }
  out.push(cur);
  return out;
}

export function normalizePlayerLookupKey(name: string, position: string): string {
  const cleanName = name
    .toLowerCase()
    .replace(/\b(jr|sr|ii|iii|iv|v)\b\.?/g, '')
    .replace(/[^a-z0-9]/g, '');
  return `${cleanName}:${position.toUpperCase()}`;
}

function cleanInjuryLabel(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (/^not injury related/i.test(trimmed)) return null;
  return trimmed;
}

/**
 * Parse official nflverse injuries + weekly rosters CSVs for a single season (Weeks 1–18)
 * into clean `nfl_player_injuries` rows keyed by `(season, week, sleeper_player_id)`.
 */
export function buildSeasonNflInjuryRecords(params: {
  season: number;
  injuriesCsv: string;
  rostersCsv: string;
  namePosFallbackMap?: Map<string, string>;
}): { rows: NflPlayerInjuryRow[]; maxNflverseWeek: number } {
  const { season, injuriesCsv, rostersCsv, namePosFallbackMap } = params;

  const gsisToSleeper = new Map<string, string>();
  const gsisToMeta = new Map<
    string,
    { playerName: string; position: string; nflTeam: string | null }
  >();
  // Track gameday inactive (INA) weeks per gsis_id so "Questionable + INA" counts as an injury absence
  const inactiveWeeksByGsis = new Map<string, Set<number>>();
  // Track medical reserve (IR / PUP / NFI) weeks per gsis_id
  const reserveByGsisWeek = new Map<
    string,
    {
      gsisId: string;
      week: number;
      status: 'IR' | 'PUP' | 'NFI';
      playerName: string;
      position: string;
      nflTeam: string | null;
      sleeperId: string | null;
    }
  >();

  let maxRosterWeek = 0;
  const rosterLines = rostersCsv.trim().split(/\r?\n/);
  if (rosterLines.length > 1) {
    const rh = parseNflverseCsvLine(rosterLines[0]);
    const idx = {
      position: rh.indexOf('position'),
      status: rh.indexOf('status'),
      desc: rh.indexOf('status_description_abbr'),
      gsis: rh.indexOf('gsis_id'),
      sleeper: rh.indexOf('sleeper_id'),
      fullName: rh.indexOf('full_name'),
      team: rh.indexOf('team'),
      week: rh.indexOf('week'),
    };

    for (let i = 1; i < rosterLines.length; i++) {
      const line = rosterLines[i];
      if (!line) continue;
      const c = parseNflverseCsvLine(line);
      const pos = (c[idx.position] ?? '').toUpperCase();
      if (!TRACKED_POSITIONS.has(pos)) continue;

      const week = Number(c[idx.week]);
      if (!Number.isFinite(week) || week < 1 || week > 18) continue;
      if (week > maxRosterWeek) maxRosterWeek = week;

      const gsisId = (c[idx.gsis] ?? '').trim();
      const rawSleeper = (c[idx.sleeper] ?? '').trim();
      const fullName = (c[idx.fullName] ?? '').trim();
      const nflTeam = (c[idx.team] ?? '').trim() || null;
      const status = (c[idx.status] ?? '').trim().toUpperCase();
      const desc = (c[idx.desc] ?? '').trim().toUpperCase();

      if (gsisId) {
        if (rawSleeper && !gsisToSleeper.has(gsisId)) {
          gsisToSleeper.set(gsisId, rawSleeper);
        }
        if (fullName && !gsisToMeta.has(gsisId)) {
          gsisToMeta.set(gsisId, { playerName: fullName, position: pos, nflTeam });
        }
      }

      if (status === 'INA' && gsisId) {
        let set = inactiveWeeksByGsis.get(gsisId);
        if (!set) {
          set = new Set<number>();
          inactiveWeeksByGsis.set(gsisId, set);
        }
        set.add(week);
      }

      if (status === 'RES' && gsisId) {
        const mappedStatus = INJURY_RESERVE_CODE_MAP[desc];
        if (mappedStatus) {
          const key = `${gsisId}:${week}`;
          reserveByGsisWeek.set(key, {
            gsisId,
            week,
            status: mappedStatus,
            playerName: fullName,
            position: pos,
            nflTeam,
            sleeperId: rawSleeper || null,
          });
        }
      }
    }
  }

  // Parse official NFL weekly injury reports
  // Also record every player's reported body-part injuries by week so IR weeks can carry forward the cause
  const injuryHistoryByGsis = new Map<string, Array<{ week: number; injury: string }>>();
  const reportByGsisWeek = new Map<
    string,
    {
      gsisId: string;
      week: number;
      injuryStatus: string;
      primaryInjury: string | null;
      playerName: string;
      position: string;
      nflTeam: string | null;
    }
  >();

  let maxInjuryWeek = 0;
  const injLines = injuriesCsv.trim().split(/\r?\n/);
  if (injLines.length > 1) {
    const ih = parseNflverseCsvLine(injLines[0]);
    const idx = {
      week: ih.indexOf('week'),
      gsis: ih.indexOf('gsis_id'),
      position: ih.indexOf('position'),
      fullName: ih.indexOf('full_name'),
      team: ih.indexOf('team'),
      reportStatus: ih.indexOf('report_status'),
      reportPrimary: ih.indexOf('report_primary_injury'),
      reportSecondary: ih.indexOf('report_secondary_injury'),
      practicePrimary: ih.indexOf('practice_primary_injury'),
      practiceSecondary: ih.indexOf('practice_secondary_injury'),
    };

    for (let i = 1; i < injLines.length; i++) {
      const line = injLines[i];
      if (!line) continue;
      const c = parseNflverseCsvLine(line);
      const pos = (c[idx.position] ?? '').toUpperCase();
      if (!TRACKED_POSITIONS.has(pos)) continue;

      const week = Number(c[idx.week]);
      if (!Number.isFinite(week) || week < 1 || week > 18) continue;
      if (week > maxInjuryWeek) maxInjuryWeek = week;

      const gsisId = (c[idx.gsis] ?? '').trim();
      if (!gsisId) continue;

      const fullName = (c[idx.fullName] ?? '').trim();
      const nflTeam = (c[idx.team] ?? '').trim() || null;
      const reportStatus = (c[idx.reportStatus] ?? '').trim();

      const rawReportPrimary = (c[idx.reportPrimary] ?? '').trim();
      const primaryInjury =
        cleanInjuryLabel(rawReportPrimary) ??
        cleanInjuryLabel(c[idx.reportSecondary]) ??
        cleanInjuryLabel(c[idx.practicePrimary]) ??
        cleanInjuryLabel(c[idx.practiceSecondary]);

      if (primaryInjury) {
        const hist = injuryHistoryByGsis.get(gsisId) ?? [];
        hist.push({ week, injury: primaryInjury });
        injuryHistoryByGsis.set(gsisId, hist);
      }

      // Skip explicit non-injury reasons (resting player, personal matter) if no real injury body part exists
      if (/^not injury related/i.test(rawReportPrimary) && !primaryInjury) {
        continue;
      }

      let mappedStatus: string | null = null;
      if (reportStatus === 'Out') {
        mappedStatus = 'Out';
      } else if (reportStatus === 'Doubtful') {
        mappedStatus = 'Doubtful';
      } else if (
        reportStatus === 'Questionable' &&
        inactiveWeeksByGsis.get(gsisId)?.has(week)
      ) {
        mappedStatus = 'Inactive (Q)';
      }

      if (mappedStatus) {
        reportByGsisWeek.set(`${gsisId}:${week}`, {
          gsisId,
          week,
          injuryStatus: mappedStatus,
          primaryInjury,
          playerName: fullName,
          position: pos,
          nflTeam,
        });
      }
    }
  }

  for (const hist of injuryHistoryByGsis.values()) {
    hist.sort((a, b) => a.week - b.week);
  }

  const findLatestPriorInjury = (gsisId: string, week: number): string | null => {
    const hist = injuryHistoryByGsis.get(gsisId);
    if (!hist || hist.length === 0) return null;
    // Prefer most recent injury report on or before `week`; if none (e.g., preseason IR), check first report later
    let bestPrior: string | null = null;
    for (const h of hist) {
      if (h.week <= week) bestPrior = h.injury;
      else break;
    }
    return bestPrior ?? hist[0]?.injury ?? null;
  };

  const resolveSleeperId = (
    gsisId: string,
    directSleeperId: string | null,
    playerName: string,
    position: string
  ): string | null => {
    if (directSleeperId) return directSleeperId;
    const fromRoster = gsisToSleeper.get(gsisId);
    if (fromRoster) return fromRoster;
    if (namePosFallbackMap) {
      const k = normalizePlayerLookupKey(playerName, position);
      const fromName = namePosFallbackMap.get(k);
      if (fromName) return fromName;
    }
    return null;
  };

  // Merge reserve (IR/PUP/NFI) and weekly injury report entries per (season, week, sleeper_player_id)
  const merged = new Map<string, NflPlayerInjuryRow>();

  // 1. Insert weekly injury report entries first
  for (const r of reportByGsisWeek.values()) {
    const sleeperId = resolveSleeperId(r.gsisId, null, r.playerName, r.position);
    if (!sleeperId) continue;
    const key = `${r.week}:${sleeperId}`;
    merged.set(key, {
      season,
      week: r.week,
      sleeper_player_id: sleeperId,
      gsis_id: r.gsisId,
      player_name: r.playerName || gsisToMeta.get(r.gsisId)?.playerName || sleeperId,
      position: r.position,
      nfl_team: r.nflTeam ?? gsisToMeta.get(r.gsisId)?.nflTeam ?? null,
      injury_status: r.injuryStatus,
      primary_injury: r.primaryInjury ?? findLatestPriorInjury(r.gsisId, r.week),
      source: 'nflverse',
    });
  }

  // 2. Overlay medical reserve designations (IR / PUP / NFI) — preserve any primary_injury from injury report
  for (const res of reserveByGsisWeek.values()) {
    const sleeperId = resolveSleeperId(
      res.gsisId,
      res.sleeperId,
      res.playerName,
      res.position
    );
    if (!sleeperId) continue;
    const key = `${res.week}:${sleeperId}`;
    const existing = merged.get(key);
    const primaryInjury =
      existing?.primary_injury ?? findLatestPriorInjury(res.gsisId, res.week);

    merged.set(key, {
      season,
      week: res.week,
      sleeper_player_id: sleeperId,
      gsis_id: res.gsisId,
      player_name:
        res.playerName || existing?.player_name || gsisToMeta.get(res.gsisId)?.playerName || sleeperId,
      position: res.position,
      nfl_team: res.nflTeam ?? existing?.nfl_team ?? null,
      injury_status: res.status,
      primary_injury: primaryInjury,
      source: 'nflverse',
    });
  }

  const rows = [...merged.values()].sort(
    (a, b) => a.week - b.week || a.sleeper_player_id.localeCompare(b.sleeper_player_id)
  );

  return {
    rows,
    maxNflverseWeek: Math.max(maxRosterWeek, maxInjuryWeek),
  };
}

async function fetchTextIfOk(url: string): Promise<string | null> {
  const res = await fetch(url, {
    headers: { Accept: 'text/csv,text/plain,*/*' },
    cache: 'no-store',
  });
  if (res.status === 404) return null;
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} fetching ${url}`);
  }
  return res.text();
}

export async function loadSleeperNameFallbackMap(): Promise<Map<string, string>> {
  const supabase = getSupabasePublicClient();
  const map = new Map<string, string>();

  const { data: playersData } = await supabase
    .from('players')
    .select('sleeper_id, name, position')
    .not('sleeper_id', 'is', null)
    .in('position', ['QB', 'RB', 'WR', 'TE']);

  for (const p of playersData ?? []) {
    if (!p.sleeper_id || !p.name || !p.position) continue;
    const k = normalizePlayerLookupKey(String(p.name), String(p.position));
    if (!map.has(k)) map.set(k, String(p.sleeper_id));
  }

  const { data: mpData } = await supabase
    .from('sleeper_matchup_players')
    .select('sleeper_player_id, player_name, position')
    .in('position', ['QB', 'RB', 'WR', 'TE'])
    .limit(5000);

  for (const mp of mpData ?? []) {
    if (!mp.sleeper_player_id || !mp.player_name || !mp.position) continue;
    const k = normalizePlayerLookupKey(String(mp.player_name), String(mp.position));
    if (!map.has(k)) map.set(k, String(mp.sleeper_player_id));
  }

  return map;
}

/**
 * Snapshot live Sleeper NFL player injury statuses (Out / Doubtful / IR / PUP / NFI)
 * for an in-progress week that nflverse has not published yet.
 */
async function fetchSleeperLiveInjuryRows(
  season: number,
  week: number
): Promise<NflPlayerInjuryRow[]> {
  const res = await fetch('https://api.sleeper.app/v1/players/nfl', {
    cache: 'no-store',
  });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} fetching Sleeper /v1/players/nfl`);
  }
  const allPlayers = (await res.json()) as Record<
    string,
    {
      player_id?: string;
      full_name?: string;
      first_name?: string;
      last_name?: string;
      position?: string;
      team?: string | null;
      gsis_id?: string | null;
      injury_status?: string | null;
      injury_body_part?: string | null;
    }
  >;

  const rows: NflPlayerInjuryRow[] = [];
  for (const [id, p] of Object.entries(allPlayers)) {
    const pos = (p.position ?? '').toUpperCase();
    if (!TRACKED_POSITIONS.has(pos)) continue;
    const status = (p.injury_status ?? '').trim();
    if (!SLEEPER_LIVE_INJURY_STATUSES.has(status)) continue;
    const name =
      p.full_name?.trim() ||
      [p.first_name, p.last_name].filter(Boolean).join(' ').trim() ||
      id;
    rows.push({
      season,
      week,
      sleeper_player_id: String(p.player_id ?? id),
      gsis_id: p.gsis_id ? String(p.gsis_id).trim() : null,
      player_name: name,
      position: pos,
      nfl_team: p.team ?? null,
      injury_status: status,
      primary_injury: cleanInjuryLabel(p.injury_body_part),
      source: 'sleeper_live',
    });
  }
  return rows;
}

export async function fetchSeasonNflInjuryRows(
  season: number,
  options?: {
    includeSleeperLiveWeek?: number;
    onProgress?: (msg: string) => void;
  }
): Promise<{
  season: number;
  nflverseRows: NflPlayerInjuryRow[];
  sleeperLiveRows: NflPlayerInjuryRow[];
  maxNflverseWeek: number;
}> {
  const log = options?.onProgress ?? (() => {});

  log(`[nfl-injuries] Fetching nflverse injuries & weekly rosters for ${season}...`);
  const [injuriesCsv, rostersCsv, nameFallbackMap] = await Promise.all([
    fetchTextIfOk(NFLVERSE_INJURIES_URL(season)),
    fetchTextIfOk(NFLVERSE_ROSTERS_URL(season)),
    loadSleeperNameFallbackMap().catch(() => new Map<string, string>()),
  ]);

  let nflverseRows: NflPlayerInjuryRow[] = [];
  let maxNflverseWeek = 0;

  if (injuriesCsv || rostersCsv) {
    const built = buildSeasonNflInjuryRecords({
      season,
      injuriesCsv: injuriesCsv ?? '',
      rostersCsv: rostersCsv ?? '',
      namePosFallbackMap: nameFallbackMap,
    });
    nflverseRows = built.rows;
    maxNflverseWeek = built.maxNflverseWeek;
    log(
      `[nfl-injuries] Built ${nflverseRows.length} official nflverse rows for ${season} (through Wk ${maxNflverseWeek})`
    );
  } else {
    log(`[nfl-injuries] No nflverse CSVs published yet for ${season}`);
  }

  let sleeperLiveRows: NflPlayerInjuryRow[] = [];
  const liveWeek = options?.includeSleeperLiveWeek;
  if (liveWeek && liveWeek >= 1 && liveWeek <= 18 && liveWeek > maxNflverseWeek) {
    log(
      `[nfl-injuries] nflverse covers through Wk ${maxNflverseWeek}; capturing Sleeper live injury statuses for ${season} Wk ${liveWeek}...`
    );
    sleeperLiveRows = await fetchSleeperLiveInjuryRows(season, liveWeek);
    log(
      `[nfl-injuries] Built ${sleeperLiveRows.length} sleeper_live injury rows for ${season} Wk ${liveWeek}`
    );
  }

  return { season, nflverseRows, sleeperLiveRows, maxNflverseWeek };
}

/**
 * Sync official nflverse weekly injuries & medical reserve statuses into `public.nfl_player_injuries`
 * for a given NFL season, optionally also snapshotting Sleeper live injury status for a newer week
 * that nflverse has not published yet.
 */
export async function syncSeasonNflInjuries(
  season: number,
  options?: {
    includeSleeperLiveWeek?: number;
    onProgress?: (msg: string) => void;
  }
): Promise<{
  season: number;
  nflverseRows: number;
  sleeperLiveRows: number;
  maxNflverseWeek: number;
}> {
  const log = options?.onProgress ?? (() => {});
  const supabase = getSupabaseAdminClient();
  const { nflverseRows, sleeperLiveRows, maxNflverseWeek } =
    await fetchSeasonNflInjuryRows(season, options);

  // Cleanly replace nflverse-covered weeks so stale entries are removed on re-sync
  if (nflverseRows.length > 0 && maxNflverseWeek > 0) {
    const { error: delErr } = await supabase
      .from('nfl_player_injuries')
      .delete()
      .eq('season', season)
      .lte('week', maxNflverseWeek);
    if (delErr) {
      throw new Error(`Failed clearing prior nfl_player_injuries for ${season}: ${delErr.message}`);
    }

    const nowIso = new Date().toISOString();
    const CHUNK = 500;
    for (let i = 0; i < nflverseRows.length; i += CHUNK) {
      const batch = nflverseRows.slice(i, i + CHUNK).map((r) => ({
        ...r,
        updated_at: nowIso,
      }));
      const { error } = await supabase
        .from('nfl_player_injuries')
        .upsert(batch, { onConflict: 'season,week,sleeper_player_id' });
      if (error) {
        throw new Error(`Failed upserting nfl_player_injuries (${season}): ${error.message}`);
      }
    }
  }

  const liveWeek = options?.includeSleeperLiveWeek;
  if (liveWeek && sleeperLiveRows.length > 0) {
    const { error: delLiveErr } = await supabase
      .from('nfl_player_injuries')
      .delete()
      .eq('season', season)
      .eq('week', liveWeek)
      .eq('source', 'sleeper_live');
    if (delLiveErr) {
      throw new Error(`Failed clearing prior sleeper_live rows: ${delLiveErr.message}`);
    }

    const nowIso = new Date().toISOString();
    const CHUNK = 500;
    for (let i = 0; i < sleeperLiveRows.length; i += CHUNK) {
      const batch = sleeperLiveRows.slice(i, i + CHUNK).map((r) => ({
        ...r,
        updated_at: nowIso,
      }));
      const { error } = await supabase
        .from('nfl_player_injuries')
        .upsert(batch, { onConflict: 'season,week,sleeper_player_id' });
      if (error) {
        throw new Error(`Failed upserting sleeper_live injuries: ${error.message}`);
      }
    }
    log(
      `[nfl-injuries] Upserted ${sleeperLiveRows.length} sleeper_live injury rows for ${season} Wk ${liveWeek}`
    );
  }

  return {
    season,
    nflverseRows: nflverseRows.length,
    sleeperLiveRows: sleeperLiveRows.length,
    maxNflverseWeek,
  };
}
