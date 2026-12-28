export interface League {
  id: number;
  sleeper_league_id: string;
  season: number;
  name: string;
  is_active: boolean;
  season_start_date: string | null;
  settings: LeagueSettings;
}

export interface LeagueSettings {
  numTeams?: number;
  ppr?: number;
  isDynasty?: boolean;
  leagueYear?: number;
  rosterSize?: number;
  tePremium?: number;
  passTds?: number;
  playoffWeekStart?: number;
  playoffTeams?: number;
  starters?: {
    quarterback?: number;
    runningBack?: number;
    wideReceiver?: number;
    tightEnd?: number;
    superflex?: number;
    flex?: number;
    total?: number;
  };
}

export interface WaiverPlayer {
  playerId: number | null;
  sleeperId: string | null;
  name: string;
  position: string;
  nflTeam: string | null;
  age: number | null;
  value: number;
  redraftValue: number;
  overallRank: number | null;
  positionRank: number | null;
  trend30Day: number;
  tier: number | null;
}

export interface SnapshotSummary {
  id: number;
  league_id: number;
  captured_at: string;
  source_updated_at: string;
  snapshot_date: string;
  max_qb_value: number | null;
  max_rb_value: number | null;
  max_wr_value: number | null;
  max_te_value: number | null;
  max_pick_value: number | null;
  top_waivers: WaiverPlayer[];
}

export interface TeamSnapshot {
  id?: number;
  snapshot_id: number;
  league_id: number;
  snapshot_date: string;
  owner_id: string;
  owner: string;
  roster_id: number;
  team_name: string;
  dynasty_overall_value: number;
  dynasty_overall_rank: number;
  dynasty_qb_value: number;
  dynasty_qb_rank: number | null;
  dynasty_rb_value: number;
  dynasty_rb_rank: number | null;
  dynasty_wr_value: number;
  dynasty_wr_rank: number | null;
  dynasty_te_value: number;
  dynasty_te_rank: number | null;
  dynasty_pick_value: number;
  dynasty_pick_rank: number | null;
  dynasty_trend_30_day: number;
  adjusted_average_age: number | null;
  redraft_overall_value: number;
  redraft_overall_rank: number | null;
  redraft_qb_value: number;
  redraft_qb_rank: number | null;
  redraft_rb_value: number;
  redraft_rb_rank: number | null;
  redraft_wr_value: number;
  redraft_wr_rank: number | null;
  redraft_te_value: number;
  redraft_te_rank: number | null;
  redraft_trend_30_day: number;
  wins: number;
  losses: number;
  ties: number;
  points_scored: number;
  ppg_rank: number | null;
  max_points_for_rank: number | null;
}

export interface PlayerInfo {
  id: number;
  sleeper_id: string | null;
  name: string;
  position: string;
  nfl_team: string | null;
  age: number | null;
  birthday: string | null;
  college: string | null;
  yoe: number | null;
}

export interface RosterAssetWithPlayer {
  id?: number;
  snapshot_id: number;
  owner_id: string;
  owner: string;
  player_id: number;
  occurrence: number;
  dynasty_value: number;
  redraft_value: number;
  overall_rank: number | null;
  position_rank: number | null;
  trend_30_day: number;
  starter: boolean;
  tier: number | null;
  player: PlayerInfo;
}

export interface DailyAttributionRow {
  league_id: number;
  snapshot_id: number;
  snapshot_date: string;
  owner: string;
  retained_asset_repricing: number;
  additions_value: number;
  departures_value: number;
  net_roster_change: number;
  reported_value_change: number;
}

export interface AttributionMoveAsset {
  name: string;
  position: string;
  nflTeam: string | null;
  value: number;
  isPick?: boolean;
  note?: string | null;
}

export interface AttributionMatchedTrade {
  transactionId: string;
  tradeDate: string;
  partners: string[];
  received: string[];
  sent: string[];
  receivedAssets?: AttributionMoveAsset[];
  sentAssets?: AttributionMoveAsset[];
}

export interface AttributionMoveDayDetail {
  snapshotId: number;
  snapshotDate: string;
  prevSnapshotDate: string | null;
  owner: string;
  kind:
    | 'trade'
    | 'rookie_draft'
    | 'pick_allocation'
    | 'waiver_add'
    | 'drop'
    | 'roster_move';
  summaryNote?: string | null;
  isFeedBlip?: boolean;
  added: AttributionMoveAsset[];
  departed: AttributionMoveAsset[];
  matchedTrades: AttributionMatchedTrade[];
}

export interface PlayerTenureRow {
  id?: number;
  player_id: number;
  tenure_index: number;
  owner: string;
  team_name: string;
  tenure_start: string;
  tenure_end: string;
  start_snapshot_id: number;
  end_snapshot_id: number;
  start_value: number;
  end_value: number;
  start_rank: number | null;
  end_rank: number | null;
  value_change: number;
  pct_change: number | null;
  days: number;
  snapshots_count: number;
  is_direct_trade: boolean;
  next_owner: string | null;
  next_end_value: number | null;
  trade_alpha: number | null;
  player?: Pick<PlayerInfo, 'id' | 'name' | 'position' | 'nfl_team'>;
}

export interface SleeperProductionRow {
  league_id: number;
  season: number;
  last_scored_week: number;
  roster_id: number;
  owner_id: string | null;
  owner: string | null;
  team_name: string;
  total_yards: number;
  total_tds: number;
  pass_yards: number;
  rush_yards: number;
  rec_yards: number;
  pass_tds: number;
  rush_tds: number;
  rec_tds: number;
}

export interface SleeperPlayerProductionRow {
  league_id: number;
  season: number;
  last_scored_week: number;
  roster_id: number;
  owner: string | null;
  team_name: string;
  sleeper_player_id: string;
  player_name: string;
  position: string;
  nfl_team: string | null;
  starts: number;
  starter_points: number;
  bench_points: number;
  total_roster_points: number;
  max_week_points: number;
}

export type InjuryWeightMode = 'blended' | 'expected_points' | 'adp';

export interface InjuryPositionBreakdown {
  QB: number;
  RB: number;
  WR: number;
  TE: number;
}

export interface PlayerInjuryImpactItem {
  season: number;
  sleeperPlayerId: string;
  playerName: string;
  position: string;
  nflTeam: string | null;
  owner: string;
  teamName: string;
  adpRank: number;
  adpSource: 'redraft' | 'startup' | 'sleeper_adp' | 'dynasty' | 'waiver';
  adpMultiplier: number;
  preInjuryExpPpg: number;
  missedGames: number;
  fullMissedGames: number;
  midGameExits: number;
  missedWeeks: number[];
  midGameExitWeeks: number[];
  injuryStatus: string | null;
  primaryInjury: string | null;
  expectedPointsLost: number;
  adpImpactScore: number;
  blendedImpactScore: number;
  wasStarterBeforeInjury: boolean;
}

export interface TeamInjuryImpactSummary {
  owner: string;
  teamName: string;
  totalMissedGames: number;
  totalMidGameExits: number;
  playersImpacted: number;
  expectedPointsLost: number;
  adpImpactScore: number;
  blendedImpactScore: number;
  expPtsByPosition: InjuryPositionBreakdown;
  adpByPosition: InjuryPositionBreakdown;
  blendedByPosition: InjuryPositionBreakdown;
  injuries: PlayerInjuryImpactItem[];
}

export interface InjuryImpactReport {
  seasons: number[];
  maxWeekIncluded: number;
  teams: TeamInjuryImpactSummary[];
  topPlayerInjuries: PlayerInjuryImpactItem[];
  leagueAvg: {
    missedGames: number;
    expectedPointsLost: number;
    adpImpactScore: number;
    blendedImpactScore: number;
  };
}

export interface InjuryImpactPayload {
  regularSeason: InjuryImpactReport;
  fullSeason: InjuryImpactReport;
}

export interface TeamPositionProductionSummary {
  roster_id: number;
  owner: string;
  team_name: string;
  QB: number;
  RB: number;
  WR: number;
  TE: number;
  OTHER: number;
  total: number;
  qbPct: number;
  rbPct: number;
  wrPct: number;
  tePct: number;
}

export interface DailySeriesPoint {
  date: string;
  leagueId: number;
  values: Record<string, number>;
}

export interface TeamAttributionSummary {
  owner: string;
  repricing: number;
  additions: number;
  departures: number;
  netRosterChange: number;
  totalValueChange: number;
}

export interface CumulativeAttributionPoint {
  date: string;
  repricing: number;
  netRosterChange: number;
  totalValueChange: number;
}

export interface TradeAlphaLeader {
  owner: string;
  trades: number;
  totalAlpha: number;
  averageAlpha: number;
  medianAlpha: number;
}

export interface CombinedTradeAlphaLeader {
  owner: string;
  sells: number;
  sellAlpha: number;
  avgSellAlpha: number;
  buys: number;
  buyAlpha: number;
  avgBuyAlpha: number;
  totalTrades: number;
  netAlpha: number;
}

export interface LinearRegressionResult {
  slope: number;
  intercept: number;
  rSquared: number;
  minX: number;
  maxX: number;
}

export interface TeamHistoryPoint {
  snapshot_id: number;
  league_id: number;
  snapshot_date: string;
  owner: string;
  dynasty_overall_value: number;
  redraft_overall_value: number;
}

export interface TradedAsset {
  kind: 'player' | 'pick';
  sleeperId?: string;
  playerId?: number | null;
  season?: number;
  round?: number;
  originalOwner?: string;
  name: string;
  position: string;
  resolvedPlayerName?: string | null;
  resolvedPosition?: string | null;
  pickSlot?: string | null;
  valueAtTrade: number;
  valueNow: number;
  delta: number;
}

export interface SleeperTradeSide {
  roster_id: number;
  owner: string;
  team_name: string;
  acquired: TradedAsset[];
  sent: TradedAsset[];
  acquiredAtTrade: number;
  acquiredNow: number;
  sentAtTrade: number;
  sentNow: number;
  netAtTrade: number;
  netNow: number;
  buyAlpha: number;
  sellAlpha: number;
  netAlpha: number;
}

export interface SleeperTradeRecord {
  id?: number;
  transaction_id: string;
  league_id: number;
  season: number;
  week: number;
  traded_at: string;
  trade_date: string;
  roster_ids: number[];
  has_picks: boolean;
  sides: SleeperTradeSide[];
}

export interface FullTradeLeader {
  owner: string;
  trades: number;
  netAtTrade: number;
  netNow: number;
  sellAlpha: number;
  buyAlpha: number;
  netAlpha: number;
  avgNetNow: number;
  avgNetAlpha: number;
}

export interface IngestionRunSummary {
  status: 'running' | 'succeeded' | 'failed';
  source: string;
  started_at: string;
  finished_at: string | null;
  snapshots_inserted: number;
  error_message: string | null;
}

export interface IngestionHealthStatus {
  status: 'healthy' | 'stale' | 'failed';
  reason: string | null;
  latestSnapshotDate: string | null;
  latestCapturedAt: string | null;
  snapshotAgeHours: number | null;
  latestRun: IngestionRunSummary | null;
}

export interface TurnoverPlayerItem {
  playerId: number;
  name: string;
  position: string;
  nflTeam: string | null;
  baselineValue: number;
  currentValue: number;
  baselineStarter: boolean;
  currentStarter: boolean;
  baselineSeasonPoints: number;
  currentSeasonPoints: number;
  reacquired?: boolean;
  departedDate?: string;
}

export interface TeamTurnoverSummary {
  owner: string;
  teamName: string;
  originalCount: number;
  currentCount: number;
  survivingOriginalCount: number;
  departedOriginalCount: number;
  newAdditionsCount: number;
  rawReplacedPct: number;
  currentNewSharePct: number;
  originalStartersCount: number;
  survivingOriginalStartersCount: number;
  startersReplacedPct: number;
  originalDynastyValue: number;
  departedOriginalValue: number;
  originalValueReplacedPct: number;
  currentDynastyValue: number;
  newTimberCurrentValue: number;
  currentValueNewSharePct: number;
  baselineSeasonTotalPoints: number;
  departedOriginalPoints: number;
  originalProductionReplacedPct: number;
  currentSeasonTotalPoints: number;
  newTimberCurrentPoints: number;
  currentProductionNewSharePct: number;
  survivingOriginals: TurnoverPlayerItem[];
  departedOriginals: TurnoverPlayerItem[];
  newAdditions: TurnoverPlayerItem[];
}

export interface TurnoverTrajectoryPoint {
  date: string;
  rawReplaced: Record<string, number>;
  valueReplaced: Record<string, number>;
  prodReplaced: Record<string, number>;
}

export interface ShipOfTheseusReport {
  baselineDate: string;
  latestDate: string;
  baselineSeason: number;
  currentSeason: number;
  checkpointCount: number;
  teams: TeamTurnoverSummary[];
  trajectory: TurnoverTrajectoryPoint[];
}

export interface RosterTurnoverPayload {
  allTime: ShipOfTheseusReport | null;
  season: ShipOfTheseusReport | null;
}

export type ProjectionSource = 'sleeper' | 'espn_fallback' | 'sleeper_nearby_avg';

export interface ChessiesPlayerSwap {
  sleeperPlayerId: string;
  name: string;
  position: string;
  nflTeam: string | null;
  slot: string;
  projectedPoints: number;
  actualPoints: number;
  projectionSource?: ProjectionSource;
  isEmptySlot?: boolean;
}

export interface TeamChessiesWeek {
  season: number;
  week: number;
  isPlayoff: boolean;
  owner: string;
  teamName: string;
  opponentOwner: string | null;
  opponentPoints: number | null;
  result: 'W' | 'L' | 'T' | 'BYE' | null;
  actualPoints: number;
  actualProjectedPoints: number;
  projOptimalProjectedPoints: number;
  projOptimalActualPoints: number;
  maxPfActualPoints: number;
  chessiesAlpha: number;
  cumulativeAlpha: number;
  swapCount: number;
  swappedIn: ChessiesPlayerSwap[];
  swappedOut: ChessiesPlayerSwap[];
  espnFallbackPlayers: string[];
  outcomeImpact: 'won_by_alpha' | 'lost_by_alpha' | 'none';
}

export interface TeamChessiesSummary {
  owner: string;
  teamName: string;
  weeksPlayed: number;
  totalActualPoints: number;
  totalProjOptimalActualPoints: number;
  regularSeasonAlpha: number;
  playoffAlpha: number;
  totalAlpha: number;
  avgWeeklyAlpha: number;
  overrideWeeks: number;
  positiveOverrideWeeks: number;
  overrideWinRatePct: number;
  totalSwaps: number;
  winsGainedFromAlpha: number;
  lossesFromNegativeAlpha: number;
  bestWeek: TeamChessiesWeek | null;
  worstWeek: TeamChessiesWeek | null;
  weekly: TeamChessiesWeek[];
}

export interface ChessiesTrajectoryPoint {
  key: string;
  season: number;
  week: number;
  label: string;
  isPlayoff: boolean;
  cumulativeAlpha: Record<string, number>;
  weeklyAlpha: Record<string, number>;
}

export interface ChessiesAlphaReport {
  season: number;
  weeksCount: number;
  maxWeek: number;
  leagueAvgAlpha: number;
  espnFallbackCount: number;
  teams: TeamChessiesSummary[];
  trajectory: ChessiesTrajectoryPoint[];
  bestCalls: TeamChessiesWeek[];
  worstCalls: TeamChessiesWeek[];
}

export interface ChessiesAlphaPayload {
  seasons: number[];
  bySeason: Record<number, ChessiesAlphaReport>;
  allTime: ChessiesAlphaReport | null;
}

export interface SeasonStandingRow {
  season: number;
  rosterId: number;
  owner: string;
  teamName: string;
  wins: number;
  losses: number;
  ties: number;
  h2hWins: number;
  h2hLosses: number;
  h2hTies: number;
  playoffWins: number;
  playoffLosses: number;
  fpts: number;
  fptsAgainst: number;
  ppts: number;
  efficiencyPct: number | null;
  finalRank: number | null;
  madePlayoffs: boolean;
  seed: number;
  divisionId: number | null;
  divisionName: string | null;
  divisionAvatarUrl: string | null;
  teamAvatarUrl: string | null;
  wonDivision: boolean;
}

export interface SeasonDivisionWinner {
  divisionId: number;
  divisionName: string;
  divisionAvatarUrl: string | null;
  owner: string;
  teamName: string;
  wins: number;
  losses: number;
  fpts: number;
}

export interface BracketMatchupCard {
  bracketType: 'winners' | 'losers';
  round: number;
  week: number;
  matchId: number;
  placement: number | null;
  team1RosterId: number | null;
  team1Owner: string | null;
  team1TeamName: string | null;
  team1Points: number | null;
  team2RosterId: number | null;
  team2Owner: string | null;
  team2TeamName: string | null;
  team2Points: number | null;
  winnerRosterId: number | null;
  loserRosterId: number | null;
}

export interface SeasonHistorySummary {
  season: number;
  leagueId: number;
  name: string;
  status: string;
  isComplete: boolean;
  playoffWeekStart: number;
  lastScoredWeek: number;
  champion: SeasonStandingRow | null;
  runnerUp: SeasonStandingRow | null;
  thirdPlace: SeasonStandingRow | null;
  toiletBowl: SeasonStandingRow | null;
  pointsLeader: SeasonStandingRow | null;
  divisionWinners: SeasonDivisionWinner[];
  standings: SeasonStandingRow[];
  winnersBracket: BracketMatchupCard[];
  losersBracket: BracketMatchupCard[];
}

export interface FranchiseAllTimeRow {
  owner: string;
  currentTeamName: string;
  currentDivisionName: string | null;
  seasonsPlayed: number;
  championships: number;
  divisionTitles: number;
  runnerUps: number;
  thirdPlaces: number;
  podiums: number;
  toiletBowls: number;
  playoffAppearances: number;
  wins: number;
  losses: number;
  ties: number;
  winPct: number;
  h2hWins: number;
  h2hLosses: number;
  h2hTies: number;
  h2hWinPct: number;
  playoffWins: number;
  playoffLosses: number;
  totalPointsFor: number;
  totalPointsAgainst: number;
  avgPpg: number;
  bestFinish: number | null;
  avgFinish: number | null;
  highestWeek: number;
  lowestWeek: number | null;
}

export interface H2HRecordCell {
  owner: string;
  opponent: string;
  wins: number;
  losses: number;
  ties: number;
  pointsFor: number;
  pointsAgainst: number;
  playoffWins: number;
  playoffLosses: number;
}

export interface RecordLineupPlayer {
  playerName: string;
  position: string;
  nflTeam: string | null;
  starterSlot: number | null;
  points: number;
  projectedPoints: number | null;
}

export interface LeagueRecordEntry {
  leagueId: number;
  rosterId: number;
  season: number;
  week: number;
  isPlayoff: boolean;
  owner: string;
  teamName: string;
  points: number;
  opponentOwner: string | null;
  opponentPoints: number | null;
  margin: number | null;
  combinedPoints: number | null;
  starters?: RecordLineupPlayer[];
}

export interface WinStreakRecord {
  owner: string;
  teamName: string;
  streak: number;
  startLabel: string;
  endLabel: string;
}

export interface LeagueRecordBook {
  highestWeeks: LeagueRecordEntry[];
  lowestWeeks: LeagueRecordEntry[];
  biggestBlowouts: LeagueRecordEntry[];
  closestGames: LeagueRecordEntry[];
  highestShootouts: LeagueRecordEntry[];
  longestWinStreaks: WinStreakRecord[];
  highestSeasonPf: Array<{
    season: number;
    owner: string;
    teamName: string;
    fpts: number;
    wins: number;
    losses: number;
  }>;
  lowestSeasonPf: Array<{
    season: number;
    owner: string;
    teamName: string;
    fpts: number;
    wins: number;
    losses: number;
  }>;
}

export interface DraftPickEntry {
  pickNo: number;
  round: number;
  draftSlot: number;
  pickLabel: string;
  owner: string;
  playerName: string;
  position: string;
  nflTeam: string | null;
}

export interface DraftHistoryBoard {
  draftId: string;
  season: number;
  draftType: string;
  status: string;
  rounds: number;
  totalPicks: number;
  picks: DraftPickEntry[];
}

export type TrophyAwardType =
  | 'championship'
  | 'keeper_championship'
  | 'division_title'
  | 'runner_up'
  | 'third_place'
  | 'regular_season_champ'
  | 'scoring_title'
  | 'efficiency_title'
  | 'weekly_high'
  | 'toilet_bowl'
  | 'paulies_highest'
  | 'paulies_manager'
  | 'paulies_individual'
  | 'paulies_player'
  | 'paulies_shame';

export interface TrophyAwardItem {
  type: TrophyAwardType;
  season: number;
  label: string;
  detail: string;
  icon?: string;
  imageUrl?: string | null;
  source?: 'sleeper' | 'paulies';
  isShame?: boolean;
}

export interface ManagerTrophyCabinet {
  owner: string;
  currentTeamName: string;
  currentTeamAvatarUrl: string | null;
  currentDivisionName: string | null;
  currentDivisionAvatarUrl: string | null;
  championships: number;
  keeperChampionships: number;
  divisionTitles: number;
  podiums: number;
  scoringTitles: number;
  regularSeasonTitles: number;
  toiletBowls: number;
  totalHardware: number;
  playoffYears: number[];
  trophies: TrophyAwardItem[];
  shameAwards: TrophyAwardItem[];
}

export interface KeeperChampionBanner {
  season: number;
  owner: string;
  eraHandle: string | null;
  teamName: string;
  teamAvatarUrl: string | null;
}

export interface LeagueHistoryPayload {
  seasons: SeasonHistorySummary[];
  keeperChampions: KeeperChampionBanner[];
  allTimeStandings: FranchiseAllTimeRow[];
  trophyCabinets: ManagerTrophyCabinet[];
  h2hOwners: string[];
  h2hMatrix: Record<string, Record<string, H2HRecordCell>>;
  records: LeagueRecordBook;
  drafts: DraftHistoryBoard[];
}

export interface DashboardChromeData {
  leagues: League[];
  selectedSeason: number | 'all';
  targetLeagueIds: number[];
  latestLeagueId: number | null;
  latestSnapshot: SnapshotSummary | null;
  ingestionHealth: IngestionHealthStatus;
  latestTeamSnapshots: TeamSnapshot[];
  owners: string[];
  teamNameByOwner: Record<string, string>;
}

export interface DashboardPayload {
  leagues: League[];
  selectedSeason: number | 'all';
  latestSnapshot: SnapshotSummary | null;
  ingestionHealth: IngestionHealthStatus;
  latestTeamSnapshots: TeamSnapshot[];
  teamHistory: TeamHistoryPoint[];
  attributionRows: DailyAttributionRow[];
  playerTenures: PlayerTenureRow[];
  sleeperTrades: SleeperTradeRecord[];
  sleeperProduction: SleeperProductionRow[];
  sleeperPlayerProduction: SleeperPlayerProductionRow[];
  latestRosterAssets: RosterAssetWithPlayer[];
  rosterTurnover: RosterTurnoverPayload;
  chessiesAlpha: ChessiesAlphaPayload;
  owners: string[];
  teamNameByOwner: Record<string, string>;
}

export interface FantasyCalcRawPlayer {
  player: {
    id: number;
    name: string;
    sleeperId?: string | null;
    position: string;
    maybeTeam?: string | null;
    maybeAge?: number | null;
    maybeBirthday?: string | null;
    maybeCollege?: string | null;
    maybeYoe?: number | null;
  };
  value?: number | null;
  redraftValue?: number | null;
  overallRank?: number | null;
  positionRank?: number | null;
  trend30Day?: number | null;
  starter?: boolean | null;
  maybeTier?: number | null;
}

export interface FantasyCalcRawTeam {
  name?: string;
  owner?: string;
  ownerId?: string;
  rosterId?: number;
  overallValue?: number;
  overallRank?: number;
  qbValue?: number;
  qbRank?: number | null;
  rbValue?: number;
  rbRank?: number | null;
  wrValue?: number;
  wrRank?: number | null;
  teValue?: number;
  teRank?: number | null;
  pickValue?: number;
  pickRank?: number | null;
  trend30Day?: number;
  adjustedAverageAge?: number | null;
  record?: {
    wins?: number;
    losses?: number;
    ties?: number;
    pointsScored?: number;
    ppgRank?: number | null;
    maxPointsForRank?: number | null;
  };
  players?: FantasyCalcRawPlayer[];
}

export interface FantasyCalcApiResponse {
  externalLeagueId?: string;
  name?: string;
  lastUpdated?: string;
  maxQbValue?: number | null;
  maxRbValue?: number | null;
  maxWrValue?: number | null;
  maxTeValue?: number | null;
  maxPickValue?: number | null;
  settings?: LeagueSettings & {
    name?: string;
    siteLeagueId?: { SleeperLeagueId?: string };
  };
  rankedByDynasty?: { teams?: FantasyCalcRawTeam[] };
  rankedByRedraft?: { teams?: FantasyCalcRawTeam[] };
  topWaivers?: FantasyCalcRawPlayer[];
}
