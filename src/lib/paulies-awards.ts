import type { TrophyAwardType } from './types';

export interface KeeperChampionshipEntry {
  season: number;
  owner: string;
  eraHandle?: string;
  detail: string;
}

/**
 * Pre-Dynasty Keeper League Champions (2021–2024), credited to their current
 * Sleeper dynasty handles so they hang on each franchise's championship banner
 * clearly differentiated as Keeper Era titles.
 */
export const KEEPER_CHAMPIONSHIPS: KeeperChampionshipEntry[] = [
  {
    season: 2024,
    owner: 'benslayer68',
    detail: 'Keeper Era Champion · @benslayer68',
  },
  {
    season: 2023,
    owner: 'dlaffs',
    detail: 'Keeper Era Champion · @dlaffs',
  },
  {
    season: 2022,
    owner: 'izzyfromdwntwn',
    eraHandle: 'izzyfoshizzy8',
    detail: 'Keeper Era Champion · formerly @izzyfoshizzy8',
  },
  {
    season: 2021,
    owner: 'diddledum',
    eraHandle: 'TheVermanator',
    detail: 'Keeper Era Champion · formerly @TheVermanator',
  },
];

export interface PauliesAwardEntry {
  season: number;
  owner: string;
  type: Extract<
    TrophyAwardType,
    | 'paulies_highest'
    | 'paulies_manager'
    | 'paulies_individual'
    | 'paulies_player'
    | 'paulies_shame'
  >;
  label: string;
  detail: string;
  icon: string;
  isShame?: boolean;
}

/**
 * Curated archive of annual "The Paulie's Awards" ceremony winners.
 * Add future season ceremonies here so they automatically appear in each
 * winning manager's Trophy Cabinet (and Wall of Shame when applicable).
 */
export const PAULIES_AWARDS: PauliesAwardEntry[] = [
  // =========================================================================
  // 2025 SEASON — THE PAULIE'S AWARDS
  // =========================================================================

  // The League's Highest Honor
  {
    season: 2025,
    owner: 'schlaich',
    type: 'paulies_highest',
    label: 'The Wallace Loh Man of the Year',
    detail: "The League's Highest Honor · Zach Schlaich",
    icon: '🏛️',
  },

  // Manager Awards
  {
    season: 2025,
    owner: 'dvdtequa',
    type: 'paulies_manager',
    label: 'Executive of the Year',
    detail: 'Manager Award · Andrew Tran',
    icon: '💼',
  },
  {
    season: 2025,
    owner: 'benslayer68',
    type: 'paulies_manager',
    label: 'Coach of the Year',
    detail: 'Manager Award · Ben Reichard',
    icon: '📋',
  },
  {
    season: 2025,
    owner: 'dbrickashawc',
    type: 'paulies_manager',
    label: 'Rookie Manager of the Year',
    detail: 'Surprise Award · Matt "D\'Brickashaw" Campbell',
    icon: '🌟',
  },
  {
    season: 2025,
    owner: 'hunterm19',
    type: 'paulies_manager',
    label: 'Content Creator of the Year',
    detail: 'Manager Award · Hunter Marsh',
    icon: '🎬',
  },
  {
    season: 2025,
    owner: 'thinkfast86',
    type: 'paulies_manager',
    label: 'Ice Man',
    detail: 'Manager Award · Mark Fowler',
    icon: '🧊',
  },
  {
    season: 2025,
    owner: 'mikulis',
    type: 'paulies_manager',
    label: 'Owner of the Year',
    detail: 'Surprise Award · Ryan McCunney',
    icon: '🎩',
  },
  {
    season: 2025,
    owner: 'diddledum',
    type: 'paulies_shame',
    label: 'Cloen of the Year',
    detail: 'Manager Award · Shawn Verma',
    icon: '🤡',
    isShame: true,
  },

  // Individual Awards
  {
    season: 2025,
    owner: 'dvdtequa',
    type: 'paulies_individual',
    label: 'Best Single Piece of Content',
    detail: 'Individual Award · "Hell Pigs #1"',
    icon: '🖼️',
  },
  {
    season: 2025,
    owner: 'dlaffs',
    type: 'paulies_individual',
    label: 'Best Power Ranking',
    detail: 'Individual Award · Labor Day Clippy Pyramid',
    icon: '📊',
  },
  {
    season: 2025,
    owner: 'benslayer68',
    type: 'paulies_individual',
    label: 'Most Efficient (VEI)',
    detail: 'Surprise Award · 3.65 Reactions / Message',
    icon: '💬',
  },
  {
    season: 2025,
    owner: 'dvdtequa',
    type: 'paulies_individual',
    label: 'Best Team Brand',
    detail: 'Individual Award · Eager Entelodonts',
    icon: '🐗',
  },

  // Player Awards (credited to 2025 owning manager)
  {
    season: 2025,
    owner: 'mikulis',
    type: 'paulies_player',
    label: 'Fantasy MVP',
    detail: 'Player Award · Jaxon Smith-Njigba',
    icon: '🏈',
  },
  {
    season: 2025,
    owner: 'dlaffs',
    type: 'paulies_player',
    label: 'Rookie of the Year',
    detail: 'Player Award · Tetairoa McMillan',
    icon: '🌱',
  },
  {
    season: 2025,
    owner: 'dbrickashawc',
    type: 'paulies_player',
    label: 'Taxi Squadder of the Year',
    detail: 'Player Award · Jaxson Dart',
    icon: '🚕',
  },
  {
    season: 2025,
    owner: 'schlaich',
    type: 'paulies_player',
    label: 'Nickname of the Year',
    detail: 'Player Award · "OnlyFannins" (Harold Fannin Jr.)',
    icon: '🏷️',
  },
  {
    season: 2025,
    owner: 'mmasison',
    type: 'paulies_shame',
    label: 'Injury of the Year',
    detail: 'Player Award · Malik Nabers',
    icon: '🚑',
    isShame: true,
  },
];
