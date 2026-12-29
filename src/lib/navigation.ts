export type TabId =
  | 'trends'
  | 'attribution'
  | 'trades'
  | 'turnover'
  | 'chessie'
  | 'production'
  | 'team'
  | 'history'
  | 'trophies';

export interface DashboardRouteDef {
  id: TabId;
  label: string;
  compactLabel?: string;
  href: string;
}

export const DASHBOARD_ROUTES: DashboardRouteDef[] = [
  { id: 'trends', label: 'Rankings & Trends', compactLabel: 'Rankings', href: '/' },
  { id: 'attribution', label: 'Attribution', href: '/attribution' },
  { id: 'trades', label: 'Tenures & Trades', compactLabel: 'Trades', href: '/trades' },
  { id: 'turnover', label: 'Ship of Theseus', href: '/turnover' },
  { id: 'chessie', label: "CHESSIE's Alpha", href: '/chessies-alpha' },
  { id: 'production', label: 'In-Season Production', compactLabel: 'Production', href: '/production' },
  { id: 'team', label: 'Team & Waivers', compactLabel: 'Teams', href: '/team' },
  { id: 'history', label: 'History', href: '/history' },
  { id: 'trophies', label: 'Trophy Room', href: '/trophies' },
];

/**
 * Build a route href preserving `?season=...` (when non-default) and any extra query params.
 */
export function buildSeasonHref(
  pathname: string,
  season?: number | 'all',
  extra?: Record<string, string | undefined>
): string {
  const params = new URLSearchParams();
  if (season !== undefined) {
    params.set('season', String(season));
  }
  if (extra) {
    for (const [k, v] of Object.entries(extra)) {
      if (v) params.set(k, v);
    }
  }
  const qs = params.toString();
  return qs ? `${pathname}?${qs}` : pathname;
}
