'use client';

import type { TrophyAwardItem } from '@/lib/types';

export type TrophyArtVariant =
  | 'championship'
  | 'keeper_championship'
  | 'division_title'
  | 'division_swm'
  | 'division_flock'
  | 'division_quad_kings'
  | 'runner_up'
  | 'third_place'
  | 'regular_season_champ'
  | 'scoring_title'
  | 'weekly_high'
  | 'efficiency_title'
  | 'toilet_bowl'
  | 'wallace_loh'
  | 'executive'
  | 'coach'
  | 'rookie_manager'
  | 'content_creator'
  | 'ice_man'
  | 'owner_of_year'
  | 'best_content'
  | 'power_ranking'
  | 'most_efficient_vei'
  | 'team_brand'
  | 'fantasy_mvp'
  | 'rookie_player'
  | 'taxi_squadder'
  | 'nickname'
  | 'cloen'
  | 'injury';

export const TROPHY_IMAGE_BY_VARIANT: Record<TrophyArtVariant, string> = {
  championship: '/trophies/championship.png',
  keeper_championship: '/trophies/keeper_championship.png',
  division_title: '/trophies/division_title.png',
  division_swm: '/trophies/division_swm.png',
  division_flock: '/trophies/division_flock.png',
  division_quad_kings: '/trophies/division_quad_kings.png',
  runner_up: '/trophies/runner_up.png',
  third_place: '/trophies/third_place.png',
  regular_season_champ: '/trophies/regular_season_champ.png',
  scoring_title: '/trophies/scoring_title.png',
  weekly_high: '/trophies/weekly_high.png',
  efficiency_title: '/trophies/efficiency_title.png',
  toilet_bowl: '/trophies/toilet_bowl.png',
  wallace_loh: '/trophies/wallace_loh.png',
  executive: '/trophies/executive.png',
  coach: '/trophies/coach.png',
  rookie_manager: '/trophies/rookie_manager.png',
  content_creator: '/trophies/content_creator.png',
  ice_man: '/trophies/ice_man.png',
  owner_of_year: '/trophies/owner_of_year.png',
  best_content: '/trophies/best_content.png',
  power_ranking: '/trophies/power_ranking.png',
  most_efficient_vei: '/trophies/most_efficient_vei.png',
  team_brand: '/trophies/team_brand.png',
  fantasy_mvp: '/trophies/fantasy_mvp.png',
  rookie_player: '/trophies/rookie_player.png',
  taxi_squadder: '/trophies/taxi_squadder.png',
  nickname: '/trophies/nickname.png',
  cloen: '/trophies/cloen.png',
  injury: '/trophies/injury.png',
};

export function resolveTrophyArtVariant(
  award: Pick<TrophyAwardItem, 'type' | 'label'>
): TrophyArtVariant {
  const lbl = award.label.toLowerCase();
  if (award.type === 'championship') return 'championship';
  if (award.type === 'keeper_championship') return 'keeper_championship';
  if (award.type === 'division_title') {
    if (lbl.includes('straight white male') || lbl.includes('swm')) return 'division_swm';
    if (lbl.includes('flock') || lbl.includes('distinguished gentlemen')) return 'division_flock';
    if (lbl.includes('quad kings')) return 'division_quad_kings';
    return 'division_title';
  }
  if (award.type === 'runner_up') return 'runner_up';
  if (award.type === 'third_place') return 'third_place';
  if (award.type === 'regular_season_champ') return 'regular_season_champ';
  if (award.type === 'scoring_title') return 'scoring_title';
  if (award.type === 'weekly_high') return 'weekly_high';
  if (award.type === 'efficiency_title') return 'efficiency_title';
  if (award.type === 'toilet_bowl') return 'toilet_bowl';

  if (award.type === 'paulies_highest' || lbl.includes('wallace loh')) return 'wallace_loh';
  if (lbl.includes('executive')) return 'executive';
  if (lbl.includes('coach')) return 'coach';
  if (lbl.includes('rookie manager')) return 'rookie_manager';
  if (lbl.includes('content creator')) return 'content_creator';
  if (lbl.includes('ice man')) return 'ice_man';
  if (lbl.includes('owner of the year')) return 'owner_of_year';
  if (lbl.includes('single piece of content')) return 'best_content';
  if (lbl.includes('power ranking')) return 'power_ranking';
  if (lbl.includes('most efficient') || lbl.includes('vei')) return 'most_efficient_vei';
  if (lbl.includes('team brand')) return 'team_brand';
  if (lbl.includes('fantasy mvp') || lbl.includes('mvp')) return 'fantasy_mvp';
  if (lbl.includes('rookie of the year')) return 'rookie_player';
  if (lbl.includes('taxi')) return 'taxi_squadder';
  if (lbl.includes('nickname')) return 'nickname';
  if (lbl.includes('cloen')) return 'cloen';
  if (lbl.includes('injury')) return 'injury';

  return 'championship';
}

export function TrophyFigurine({
  award,
  className = 'h-36 w-36 sm:h-40 sm:w-40',
}: {
  award: Pick<TrophyAwardItem, 'type' | 'label'>;
  className?: string;
}) {
  const variant = resolveTrophyArtVariant(award);
  const baseSrc = TROPHY_IMAGE_BY_VARIANT[variant];
  const src = variant === 'championship' ? `${baseSrc}?v=2` : baseSrc;

  return (
    /* eslint-disable-next-line @next/next/no-img-element */
    <img
      src={src}
      alt={`${award.label} 3D trophy figurine`}
      loading="lazy"
      decoding="async"
      className={`${className} select-none object-contain drop-shadow-[0_14px_16px_rgba(0,0,0,0.68)]`}
    />
  );
}
