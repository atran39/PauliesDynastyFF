'use client';

import { useId } from 'react';
import type { TrophyAwardItem } from '@/lib/types';

export type TrophyArtVariant =
  | 'championship'
  | 'keeper_championship'
  | 'division_title'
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
  | 'injury'
  | 'generic_award';

export function resolveTrophyArtVariant(
  award: Pick<TrophyAwardItem, 'type' | 'label'>
): TrophyArtVariant {
  const lbl = award.label.toLowerCase();
  if (award.type === 'championship') return 'championship';
  if (award.type === 'keeper_championship') return 'keeper_championship';
  if (award.type === 'division_title') return 'division_title';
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

  return 'generic_award';
}

/**
 * Shared sculptural wooden & brass mini-pedestal that anchors every trophy figurine.
 */
function TrophyBase({
  id,
  tone = 'gold',
}: {
  id: string;
  tone?: 'gold' | 'silver' | 'bronze' | 'shame' | 'emerald' | 'ice';
}) {
  const plateColor =
    tone === 'silver'
      ? '#e2e8f0'
      : tone === 'bronze'
        ? '#f5b87c'
        : tone === 'shame'
          ? '#fda4af'
          : tone === 'emerald'
            ? '#6ee7b7'
            : tone === 'ice'
              ? '#bae6fd'
              : '#f7dc94';

  const woodTop = tone === 'shame' ? '#4c0d18' : tone === 'silver' ? '#334155' : '#4a2e19';
  const woodBot = tone === 'shame' ? '#24050a' : tone === 'silver' ? '#1e293b' : '#26160b';

  return (
    <g>
      <defs>
        <linearGradient id={`${id}-wood`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={woodTop} />
          <stop offset="100%" stopColor={woodBot} />
        </linearGradient>
      </defs>
      {/* Ground shadow */}
      <ellipse cx="48" cy="89" rx="28" ry="4" fill="#000" fillOpacity="0.35" />
      {/* Upper lip */}
      <rect x="28" y="74" width="40" height="4" rx="2" fill={plateColor} />
      {/* Pedestal block */}
      <path
        d="M25 78 H71 L75 88 H21 Z"
        fill={`url(#${id}-wood)`}
        stroke={plateColor}
        strokeWidth="1.2"
        strokeLinejoin="round"
      />
      {/* Mini engraved brass plate */}
      <rect x="35" y="80.5" width="26" height="5" rx="1.5" fill={plateColor} opacity="0.92" />
      <line x1="39" y1="83" x2="57" y2="83" stroke={woodBot} strokeWidth="1.2" strokeLinecap="round" opacity="0.65" />
    </g>
  );
}

/**
 * Cute twinkling sparkles around celebratory trophies.
 */
function Sparkles({ color = '#fde68a' }: { color?: string }) {
  return (
    <g fill={color}>
      <path d="M16 18 L17.5 14 L19 18 L23 19.5 L19 21 L17.5 25 L16 21 L12 19.5 Z" opacity="0.9" />
      <path d="M77 14 L78 11 L79 14 L82 15 L79 16 L78 19 L77 16 L74 15 Z" opacity="0.85" />
      <circle cx="80" cy="30" r="1.6" opacity="0.7" />
      <circle cx="15" cy="36" r="1.4" opacity="0.65" />
    </g>
  );
}

/**
 * Adorable rosy-cheeked kawaii face overlay for character trophies.
 */
function CuteFace({
  cx = 48,
  cy = 44,
  mood = 'happy',
  stroke = '#2b1b12',
}: {
  cx?: number;
  cy?: number;
  mood?: 'happy' | 'cool' | 'sad' | 'silly';
  stroke?: string;
}) {
  return (
    <g>
      {mood === 'cool' ? (
        <g>
          {/* Cool sunglasses */}
          <rect x={cx - 12} y={cy - 5} width="10" height="6.5" rx="2" fill="#111827" stroke="#f8fafc" strokeWidth="1" />
          <rect x={cx + 2} y={cy - 5} width="10" height="6.5" rx="2" fill="#111827" stroke="#f8fafc" strokeWidth="1" />
          <line x1={cx - 2} y1={cy - 2.5} x2={cx + 2} y2={cy - 2.5} stroke="#f8fafc" strokeWidth="1.2" />
          {/* Shine on lenses */}
          <line x1={cx - 10} y1={cy - 3.5} x2={cx - 7} y2={cy - 1} stroke="#fff" strokeWidth="1" opacity="0.7" strokeLinecap="round" />
          <line x1={cx + 4} y1={cy - 3.5} x2={cx + 7} y2={cy - 1} stroke="#fff" strokeWidth="1" opacity="0.7" strokeLinecap="round" />
          {/* Confident smirk */}
          <path d={`M${cx - 4} ${cy + 5} Q${cx} ${cy + 8.5} ${cx + 5} ${cy + 4.5}`} fill="none" stroke={stroke} strokeWidth="1.8" strokeLinecap="round" />
        </g>
      ) : (
        <g>
          {/* Eyes */}
          <circle cx={cx - 6.5} cy={cy - 1} r="2.2" fill={stroke} />
          <circle cx={cx + 6.5} cy={cy - 1} r="2.2" fill={stroke} />
          <circle cx={cx - 7.2} cy={cy - 1.8} r="0.8" fill="#fff" />
          <circle cx={cx + 5.8} cy={cy - 1.8} r="0.8" fill="#fff" />
          {/* Rosy cheeks */}
          <ellipse cx={cx - 10.5} cy={cy + 2.5} rx="2.6" ry="1.5" fill="#fb7185" opacity="0.65" />
          <ellipse cx={cx + 10.5} cy={cy + 2.5} rx="2.6" ry="1.5" fill="#fb7185" opacity="0.65" />
          {/* Mouth */}
          {mood === 'happy' ? (
            <path d={`M${cx - 4} ${cy + 3} Q${cx} ${cy + 7.5} ${cx + 4} ${cy + 3}`} fill="none" stroke={stroke} strokeWidth="1.8" strokeLinecap="round" />
          ) : mood === 'sad' ? (
            <path d={`M${cx - 4} ${cy + 6} Q${cx} ${cy + 2.5} ${cx + 4} ${cy + 6}`} fill="none" stroke={stroke} strokeWidth="1.8" strokeLinecap="round" />
          ) : (
            <g>
              <path d={`M${cx - 4.5} ${cy + 3} Q${cx} ${cy + 7} ${cx + 4.5} ${cy + 3}`} fill="none" stroke={stroke} strokeWidth="1.8" strokeLinecap="round" />
              <path d={`M${cx + 0.5} ${cy + 4.8} Q${cx + 2.5} ${cy + 9} ${cx + 4.2} ${cy + 4.5}`} fill="#fb7185" stroke={stroke} strokeWidth="0.8" />
            </g>
          )}
        </g>
      )}
    </g>
  );
}

export function TrophyFigurine({
  award,
  className = 'h-20 w-20',
}: {
  award: Pick<TrophyAwardItem, 'type' | 'label'>;
  className?: string;
}) {
  const uid = useId().replace(/:/g, '');
  const variant = resolveTrophyArtVariant(award);

  return (
    <svg
      viewBox="0 0 96 96"
      className={`${className} shrink-0 drop-shadow-[0_6px_10px_rgba(0,0,0,0.45)]`}
      role="img"
      aria-label={`${award.label} trophy`}
    >
      <defs>
        <linearGradient id={`${uid}-gold`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#fff3b0" />
          <stop offset="45%" stopColor="#f3c64f" />
          <stop offset="100%" stopColor="#b87814" />
        </linearGradient>
        <linearGradient id={`${uid}-silver`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#ffffff" />
          <stop offset="50%" stopColor="#cbd5e1" />
          <stop offset="100%" stopColor="#64748b" />
        </linearGradient>
        <linearGradient id={`${uid}-bronze`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#fed7aa" />
          <stop offset="50%" stopColor="#d97736" />
          <stop offset="100%" stopColor="#7c2d12" />
        </linearGradient>
      </defs>

      {variant === 'championship' && (
        <g>
          <Sparkles color="#fde68a" />
          {/* Handles */}
          <path d="M29 25 C17 25 17 44 30 46" fill="none" stroke={`url(#${uid}-gold)`} strokeWidth="4.5" strokeLinecap="round" />
          <path d="M67 25 C79 25 79 44 66 46" fill="none" stroke={`url(#${uid}-gold)`} strokeWidth="4.5" strokeLinecap="round" />
          {/* Stem */}
          <path d="M43 56 H53 L56 74 H40 Z" fill={`url(#${uid}-gold)`} stroke="#854d0e" strokeWidth="1.2" />
          {/* Cup bowl */}
          <path
            d="M27 20 H69 L65 44 C64 53 56 59 48 59 C40 59 32 53 31 44 Z"
            fill={`url(#${uid}-gold)`}
            stroke="#854d0e"
            strokeWidth="1.5"
            strokeLinejoin="round"
          />
          {/* Rim highlight */}
          <rect x="25" y="17" width="46" height="5" rx="2.5" fill="#fef08a" stroke="#a16207" strokeWidth="1.2" />
          {/* Cute emerald Paulie's medallion on cup */}
          <circle cx="48" cy="38" r="10.5" fill="#15803d" stroke="#fffdf9" strokeWidth="1.8" />
          <text x="48" y="42.5" textAnchor="middle" fill="#fff" fontSize="13" fontWeight="900" fontFamily="serif">
            P
          </text>
          {/* Floating mini crown above */}
          <path d="M41 13 L43 7 L48 11 L53 7 L55 13 Z" fill="#facc15" stroke="#a16207" strokeWidth="1" strokeLinejoin="round" />
          <TrophyBase id={uid} tone="gold" />
        </g>
      )}

      {variant === 'keeper_championship' && (
        <g>
          <Sparkles color="#e2e8f0" />
          {/* Laurel arcs */}
          <path d="M24 58 C16 46 18 28 28 20" fill="none" stroke="#94a3b8" strokeWidth="2.4" strokeLinecap="round" strokeDasharray="4 3" />
          <path d="M72 58 C80 46 78 28 68 20" fill="none" stroke="#94a3b8" strokeWidth="2.4" strokeLinecap="round" strokeDasharray="4 3" />
          {/* Stem */}
          <rect x="44" y="60" width="8" height="14" rx="2" fill={`url(#${uid}-silver)`} stroke="#475569" strokeWidth="1.2" />
          {/* Heritage Shield */}
          <path
            d="M29 19 L48 14 L67 19 V41 C67 54 57 62 48 65 C39 62 29 54 29 41 Z"
            fill={`url(#${uid}-silver)`}
            stroke="#475569"
            strokeWidth="1.8"
            strokeLinejoin="round"
          />
          {/* Inner Navy/Slate Shield */}
          <path
            d="M34 23 L48 19 L62 23 V40 C62 49 54 56 48 59 C42 56 34 49 34 40 Z"
            fill="#1e293b"
            stroke="#cbd5e1"
            strokeWidth="1.2"
          />
          <text x="48" y="43" textAnchor="middle" fill="#f8fafc" fontSize="18" fontWeight="900" fontFamily="serif">
            K
          </text>
          <text x="48" y="53" textAnchor="middle" fill="#94a3b8" fontSize="6.5" fontWeight="800" letterSpacing="1">
            KEEPER
          </text>
          <TrophyBase id={uid} tone="silver" />
        </g>
      )}

      {variant === 'division_title' && (
        <g>
          <Sparkles color="#6ee7b7" />
          {/* Velvet emerald cushion */}
          <path
            d="M24 62 Q48 54 72 62 Q75 70 70 74 H26 Q21 70 24 62 Z"
            fill="#0f5132"
            stroke="#f3d485"
            strokeWidth="1.6"
          />
          {/* Tassels */}
          <circle cx="24" cy="70" r="2.8" fill="#facc15" />
          <circle cx="72" cy="70" r="2.8" fill="#facc15" />
          {/* Cute Golden Royal Crown */}
          <path
            d="M27 59 L23 30 L37 42 L48 22 L59 42 L73 30 L69 59 Z"
            fill={`url(#${uid}-gold)`}
            stroke="#854d0e"
            strokeWidth="1.6"
            strokeLinejoin="round"
          />
          {/* Crown pearls */}
          <circle cx="23" cy="28" r="3" fill="#fef08a" stroke="#a16207" strokeWidth="1" />
          <circle cx="48" cy="20" r="3.6" fill="#fef08a" stroke="#a16207" strokeWidth="1" />
          <circle cx="73" cy="28" r="3" fill="#fef08a" stroke="#a16207" strokeWidth="1" />
          {/* Jewels */}
          <circle cx="37" cy="51" r="2.8" fill="#ef4444" stroke="#fff" strokeWidth="0.8" />
          <circle cx="48" cy="50" r="3.4" fill="#10b981" stroke="#fff" strokeWidth="0.9" />
          <circle cx="59" cy="51" r="2.8" fill="#38bdf8" stroke="#fff" strokeWidth="0.8" />
          <TrophyBase id={uid} tone="emerald" />
        </g>
      )}

      {variant === 'runner_up' && (
        <g>
          <Sparkles color="#e2e8f0" />
          {/* Ribbon */}
          <path d="M35 16 L44 38 H52 L61 16 H52 L48 27 L44 16 Z" fill="#9e1f2e" stroke="#f8fafc" strokeWidth="1.1" />
          {/* Stand */}
          <rect x="45" y="61" width="6" height="13" fill={`url(#${uid}-silver)`} />
          {/* Silver Medal */}
          <circle cx="48" cy="48" r="17" fill={`url(#${uid}-silver)`} stroke="#475569" strokeWidth="1.8" />
          <circle cx="48" cy="48" r="12.5" fill="none" stroke="#fff" strokeWidth="1.2" strokeDasharray="3 2" />
          <text x="48" y="54" textAnchor="middle" fill="#1e293b" fontSize="18" fontWeight="900" fontFamily="serif">
            2
          </text>
          <TrophyBase id={uid} tone="silver" />
        </g>
      )}

      {variant === 'third_place' && (
        <g>
          <Sparkles color="#fdba74" />
          {/* Handles */}
          <path d="M32 30 C22 30 22 46 33 48" fill="none" stroke={`url(#${uid}-bronze)`} strokeWidth="4" strokeLinecap="round" />
          <path d="M64 30 C74 30 74 46 63 48" fill="none" stroke={`url(#${uid}-bronze)`} strokeWidth="4" strokeLinecap="round" />
          {/* Stem */}
          <path d="M44 58 H52 L55 74 H41 Z" fill={`url(#${uid}-bronze)`} />
          {/* Cup */}
          <path d="M30 24 H66 L62 48 C61 55 55 60 48 60 C41 60 35 55 34 48 Z" fill={`url(#${uid}-bronze)`} stroke="#7c2d12" strokeWidth="1.6" />
          <text x="48" y="48" textAnchor="middle" fill="#fff7ed" fontSize="18" fontWeight="900" fontFamily="serif">
            3
          </text>
          <TrophyBase id={uid} tone="bronze" />
        </g>
      )}

      {variant === 'regular_season_champ' && (
        <g>
          <Sparkles color="#fde047" />
          {/* Starburst Obelisk */}
          <path
            d="M48 12 L55 29 L73 30 L59 41 L64 59 L48 49 L32 59 L37 41 L23 30 L41 29 Z"
            fill={`url(#${uid}-gold)`}
            stroke="#854d0e"
            strokeWidth="1.6"
            strokeLinejoin="round"
          />
          <rect x="44" y="54" width="8" height="20" rx="2" fill={`url(#${uid}-gold)`} stroke="#854d0e" strokeWidth="1.2" />
          <text x="48" y="44" textAnchor="middle" fill="#7c1322" fontSize="16" fontWeight="900" fontFamily="serif">
            #1
          </text>
          <TrophyBase id={uid} tone="gold" />
        </g>
      )}

      {variant === 'scoring_title' && (
        <g>
          <Sparkles color="#fb923c" />
          {/* Cute outer flame */}
          <path
            d="M48 11 C58 24 70 32 70 48 C70 61 60 70 48 70 C36 70 26 61 26 48 C26 35 34 27 38 20 C39 27 42 28 44 25 C45 19 46 15 48 11 Z"
            fill="#f97316"
            stroke="#9a3412"
            strokeWidth="1.6"
            strokeLinejoin="round"
          />
          {/* Inner yellow flame */}
          <path
            d="M48 24 C55 33 62 40 62 50 C62 60 56 67 48 67 C40 67 34 60 34 50 C34 40 42 33 48 24 Z"
            fill="#fde047"
          />
          <CuteFace cx={48} cy={51} mood="happy" stroke="#7c2d12" />
          <TrophyBase id={uid} tone="gold" />
        </g>
      )}

      {variant === 'weekly_high' && (
        <g>
          <Sparkles color="#7dd3fc" />
          {/* Electric Aura */}
          <circle cx="48" cy="43" r="24" fill="#38bdf8" opacity="0.2" />
          {/* Bold Lightning Bolt */}
          <path
            d="M55 12 L29 46 H45 L39 73 L68 38 H51 Z"
            fill="#fde047"
            stroke="#0284c7"
            strokeWidth="2.2"
            strokeLinejoin="round"
          />
          <path d="M51 20 L37 42 H46" fill="none" stroke="#ffffff" strokeWidth="2" strokeLinecap="round" opacity="0.8" />
          <TrophyBase id={uid} tone="ice" />
        </g>
      )}

      {variant === 'efficiency_title' && (
        <g>
          <Sparkles color="#6ee7b7" />
          {/* Stand */}
          <rect x="45" y="62" width="6" height="12" fill={`url(#${uid}-gold)`} />
          {/* Bullseye Target */}
          <circle cx="48" cy="43" r="22" fill="#f8fafc" stroke="#146c43" strokeWidth="2.2" />
          <circle cx="48" cy="43" r="16" fill="#10b981" />
          <circle cx="48" cy="43" r="10.5" fill="#f8fafc" />
          <circle cx="48" cy="43" r="5" fill="#dc2626" />
          {/* Golden Dart hitting bullseye */}
          <line x1="49" y1="42" x2="72" y2="19" stroke="#f59e0b" strokeWidth="3.2" strokeLinecap="round" />
          <path d="M68 15 L77 14 L76 23 L70 21 Z" fill="#fde047" stroke="#92400e" strokeWidth="1.2" />
          <circle cx="48" cy="43" r="1.8" fill="#1c1915" />
          <TrophyBase id={uid} tone="emerald" />
        </g>
      )}

      {variant === 'toilet_bowl' && (
        <g>
          {/* Cute miniature porcelain toilet tank & bowl */}
          <rect x="33" y="45" width="30" height="15" rx="3" fill="#f8fafc" stroke="#94a3b8" strokeWidth="1.4" />
          <path d="M29 58 H67 L62 74 H34 Z" fill="#e2e8f0" stroke="#94a3b8" strokeWidth="1.4" />
          {/* Cute smiling Poop swirl */}
          <path
            d="M31 54 C31 48 37 46 48 46 C59 46 65 48 65 54 C65 59 58 61 48 61 C38 61 31 59 31 54 Z"
            fill="#854d27"
            stroke="#451a03"
            strokeWidth="1.4"
          />
          <path
            d="M35 46 C35 40 40 38 48 38 C56 38 61 40 61 46 C61 50 56 51 48 51 C40 51 35 50 35 46 Z"
            fill="#92542b"
            stroke="#451a03"
            strokeWidth="1.4"
          />
          <path
            d="M40 38 C40 33 45 30 48 27 C52 31 56 34 56 38 C56 41 53 42 48 42 C43 42 40 41 40 38 Z"
            fill="#a16034"
            stroke="#451a03"
            strokeWidth="1.4"
          />
          {/* Tilted mini golden king crown */}
          <path
            d="M40 27 L38 17 L45 22 L49 15 L53 22 L59 18 L56 28 Z"
            fill={`url(#${uid}-gold)`}
            stroke="#854d0e"
            strokeWidth="1.2"
            strokeLinejoin="round"
          />
          <CuteFace cx={48} cy={50} mood="silly" stroke="#291206" />
          <TrophyBase id={uid} tone="shame" />
        </g>
      )}

      {variant === 'wallace_loh' && (
        <g>
          <Sparkles color="#fde68a" />
          {/* Classical Marble & Gold Temple Monument */}
          <path d="M22 30 L48 14 L74 30 Z" fill={`url(#${uid}-gold)`} stroke="#854d0e" strokeWidth="1.5" strokeLinejoin="round" />
          <rect x="24" y="30" width="48" height="4" rx="1" fill="#fef08a" stroke="#854d0e" strokeWidth="1" />
          {/* Columns */}
          <rect x="28" y="34" width="6" height="34" rx="1.5" fill="#fffbeb" stroke="#b45309" strokeWidth="1.1" />
          <rect x="62" y="34" width="6" height="34" rx="1.5" fill="#fffbeb" stroke="#b45309" strokeWidth="1.1" />
          {/* Central Radiant Gold Medallion + Cute Terrapin/Laurel Star */}
          <circle cx="48" cy="50" r="13.5" fill="#7c1322" stroke="#f3d485" strokeWidth="2" />
          <path
            d="M48 39 L50.8 46.2 L58.5 46.5 L52.4 51.2 L54.6 58.6 L48 54.2 L41.4 58.6 L43.6 51.2 L37.5 46.5 L45.2 46.2 Z"
            fill="#fde047"
          />
          <rect x="24" y="68" width="48" height="6" rx="1.5" fill={`url(#${uid}-gold)`} stroke="#854d0e" strokeWidth="1.1" />
          <TrophyBase id={uid} tone="gold" />
        </g>
      )}

      {variant === 'executive' && (
        <g>
          <Sparkles color="#fde68a" />
          {/* Briefcase handle */}
          <path d="M39 30 V24 C39 21 41 20 44 20 H52 C55 20 57 21 57 24 V30" fill="none" stroke={`url(#${uid}-gold)`} strokeWidth="3.8" strokeLinecap="round" />
          {/* Briefcase body */}
          <rect x="22" y="30" width="52" height="38" rx="6" fill="#78350f" stroke="#f3d485" strokeWidth="2" />
          {/* Flap */}
          <path d="M22 44 H74" stroke="#f3d485" strokeWidth="1.8" />
          {/* Gold clasp */}
          <rect x="43" y="40" width="10" height="9" rx="2" fill={`url(#${uid}-gold)`} stroke="#78350f" strokeWidth="1" />
          <CuteFace cx={48} cy={56} mood="cool" stroke="#fef3c7" />
          <TrophyBase id={uid} tone="gold" />
        </g>
      )}

      {variant === 'coach' && (
        <g>
          <Sparkles color="#fde68a" />
          {/* Clipboard */}
          <rect x="26" y="20" width="40" height="52" rx="5" fill="#92400e" stroke="#f3d485" strokeWidth="1.6" />
          <rect x="30" y="26" width="32" height="42" rx="2.5" fill="#fefce8" />
          {/* Metal clip */}
          <rect x="38" y="16" width="16" height="8" rx="2.5" fill={`url(#${uid}-gold)`} stroke="#854d0e" strokeWidth="1.2" />
          {/* X's and O's play diagram */}
          <text x="36" y="40" fill="#15803d" fontSize="9" fontWeight="900">X</text>
          <text x="50" y="40" fill="#b91c1c" fontSize="9" fontWeight="900">O</text>
          <path d="M39 44 Q46 50 53 45" fill="none" stroke="#15803d" strokeWidth="1.6" strokeDasharray="2 2" />
          <text x="41" y="60" fill="#15803d" fontSize="9" fontWeight="900">X</text>
          {/* Cute Golden Whistle */}
          <circle cx="67" cy="54" r="9" fill={`url(#${uid}-gold)`} stroke="#854d0e" strokeWidth="1.4" />
          <path d="M67 45 H79 V52 H73" fill={`url(#${uid}-gold)`} stroke="#854d0e" strokeWidth="1.3" strokeLinejoin="round" />
          <circle cx="67" cy="54" r="3" fill="#78350f" />
          <TrophyBase id={uid} tone="gold" />
        </g>
      )}

      {variant === 'rookie_manager' && (
        <g>
          <Sparkles color="#fde047" />
          {/* Cute Varsity Cap */}
          <path d="M25 56 C25 32 35 23 48 23 C61 23 71 32 71 56 Z" fill="#15803d" stroke="#f3d485" strokeWidth="1.8" />
          {/* Cap visor */}
          <path d="M23 56 Q48 64 78 55 Q74 65 48 65 Q24 65 23 56 Z" fill="#f3d485" stroke="#854d0e" strokeWidth="1.4" />
          {/* Top button */}
          <circle cx="48" cy="21" r="3.2" fill="#facc15" stroke="#854d0e" strokeWidth="1" />
          {/* Gold Star Patch */}
          <path
            d="M48 31 L50.5 38 L58 38.2 L52 42.8 L54.2 50 L48 45.6 L41.8 50 L44 42.8 L38 38.2 L45.5 38 Z"
            fill="#fde047"
            stroke="#854d0e"
            strokeWidth="1"
          />
          <TrophyBase id={uid} tone="gold" />
        </g>
      )}

      {variant === 'content_creator' && (
        <g>
          <Sparkles color="#fde68a" />
          {/* Clapperboard top angled arm */}
          <g transform="rotate(-14 26 34)">
            <rect x="24" y="23" width="48" height="10" rx="2" fill="#1e293b" stroke="#f3d485" strokeWidth="1.5" />
            <path d="M32 23 L38 33 H44 L38 23 Z M48 23 L54 33 H60 L54 23 Z" fill="#f3d485" />
          </g>
          {/* Clapperboard body */}
          <rect x="24" y="34" width="48" height="36" rx="4" fill="#111827" stroke="#f3d485" strokeWidth="1.8" />
          <line x1="24" y1="43" x2="72" y2="43" stroke="#f3d485" strokeWidth="1.4" />
          {/* Cute star & play triangle */}
          <path d="M43 49 L57 56.5 L43 64 Z" fill="#facc15" stroke="#fff" strokeWidth="1" strokeLinejoin="round" />
          <TrophyBase id={uid} tone="gold" />
        </g>
      )}

      {variant === 'ice_man' && (
        <g>
          <Sparkles color="#bae6fd" />
          {/* Cute Smiling Ice Cube with Sunglasses */}
          <rect
            x="26"
            y="21"
            width="44"
            height="46"
            rx="10"
            fill="#7dd3fc"
            stroke="#e0f2fe"
            strokeWidth="2.4"
          />
          {/* Frost shine highlight */}
          <path d="M32 28 H44 M32 28 V38" fill="none" stroke="#ffffff" strokeWidth="3" strokeLinecap="round" opacity="0.8" />
          {/* Melting cute ice drops */}
          <circle cx="23" cy="56" r="2.2" fill="#bae6fd" />
          <circle cx="74" cy="48" r="2.6" fill="#bae6fd" />
          <CuteFace cx={48} cy={46} mood="cool" stroke="#0c4a6e" />
          <TrophyBase id={uid} tone="ice" />
        </g>
      )}

      {variant === 'owner_of_year' && (
        <g>
          <Sparkles color="#fde68a" />
          {/* Dapper Top Hat */}
          <path d="M31 20 H65 L62 56 H34 Z" fill="#18181b" stroke="#f3d485" strokeWidth="1.8" strokeLinejoin="round" />
          {/* Chianti Ribbon Band */}
          <rect x="33.5" y="47" width="29" height="8" fill="#9e1f2e" stroke="#f3d485" strokeWidth="1" />
          {/* Hat Brim */}
          <ellipse cx="48" cy="57" rx="28" ry="6.5" fill="#18181b" stroke="#f3d485" strokeWidth="1.8" />
          {/* Cute Gleaming Gold Monocle & Chain */}
          <circle cx="62" cy="41" r="7.5" fill="#bae6fd" fillOpacity="0.35" stroke="#facc15" strokeWidth="2.2" />
          <path d="M68 46 Q72 56 64 64" fill="none" stroke="#facc15" strokeWidth="1.5" strokeDasharray="2 2" />
          <TrophyBase id={uid} tone="gold" />
        </g>
      )}

      {variant === 'best_content' && (
        <g>
          <Sparkles color="#e9d5ff" />
          {/* Ornate Gilded Museum Portrait Frame */}
          <rect x="23" y="18" width="50" height="52" rx="6" fill={`url(#${uid}-gold)`} stroke="#854d0e" strokeWidth="1.8" />
          <rect x="29" y="24" width="38" height="40" rx="3" fill="#1e1b4b" stroke="#fef08a" strokeWidth="1.2" />
          {/* Cute little pink pig face masterpiece inside frame ("Hell Pigs #1") */}
          <circle cx="48" cy="46" r="12.5" fill="#f9a8d4" stroke="#9d174d" strokeWidth="1.4" />
          <path d="M37 37 L35 30 L42 34 Z M59 37 L61 30 L54 34 Z" fill="#f472b6" stroke="#9d174d" strokeWidth="1.2" />
          <ellipse cx="48" cy="49" rx="5.5" ry="3.8" fill="#fbcfe8" stroke="#9d174d" strokeWidth="1" />
          <circle cx="46.2" cy="49" r="1.1" fill="#831843" />
          <circle cx="49.8" cy="49" r="1.1" fill="#831843" />
          <circle cx="43.5" cy="42.5" r="1.5" fill="#1e1b4b" />
          <circle cx="52.5" cy="42.5" r="1.5" fill="#1e1b4b" />
          <TrophyBase id={uid} tone="gold" />
        </g>
      )}

      {variant === 'power_ranking' && (
        <g>
          <Sparkles color="#ddd6fe" />
          {/* Tiered Power Ranking Pyramid */}
          <path d="M24 72 L48 36 L72 72 Z" fill={`url(#${uid}-gold)`} stroke="#854d0e" strokeWidth="1.6" strokeLinejoin="round" />
          <line x1="32" y1="60" x2="64" y2="60" stroke="#854d0e" strokeWidth="1.4" />
          <line x1="40" y1="48" x2="56" y2="48" stroke="#854d0e" strokeWidth="1.4" />
          {/* Cute Clippy Paperclip Buddy perched on top! */}
          <path
            d="M44 41 V21 C44 15 53 15 53 21 V38 C53 42 47 42 47 38 V24"
            fill="none"
            stroke="#cbd5e1"
            strokeWidth="3.6"
            strokeLinecap="round"
          />
          {/* Googly Clippy eyes */}
          <circle cx="44" cy="27" r="3.6" fill="#fff" stroke="#1e293b" strokeWidth="1.1" />
          <circle cx="52" cy="27" r="3.6" fill="#fff" stroke="#1e293b" strokeWidth="1.1" />
          <circle cx="44.8" cy="27.2" r="1.5" fill="#1e293b" />
          <circle cx="52.8" cy="27.2" r="1.5" fill="#1e293b" />
          <path d="M41 22 L46 23 M50 23 L55 22" stroke="#1e293b" strokeWidth="1.2" strokeLinecap="round" />
          <TrophyBase id={uid} tone="gold" />
        </g>
      )}

      {variant === 'most_efficient_vei' && (
        <g>
          <Sparkles color="#f9a8d4" />
          {/* Golden Speech Bubble */}
          <path
            d="M22 38 C22 25 34 18 48 18 C62 18 74 25 74 38 C74 51 62 58 48 58 C44 58 40 57 37 56 L26 64 L29 52 C24 48 22 43 22 38 Z"
            fill={`url(#${uid}-gold)`}
            stroke="#854d0e"
            strokeWidth="1.8"
            strokeLinejoin="round"
          />
          {/* Bursting Ruby Heart Reactions */}
          <path
            d="M48 49 C48 49 36 41 36 34 C36 30 39 28 42.5 28 C45 28 47 29.5 48 31.5 C49 29.5 51 28 53.5 28 C57 28 60 30 60 34 C60 41 48 49 48 49 Z"
            fill="#e11d48"
            stroke="#fff"
            strokeWidth="1.2"
          />
          <circle cx="67" cy="21" r="4" fill="#fb7185" />
          <TrophyBase id={uid} tone="gold" />
        </g>
      )}

      {variant === 'team_brand' && (
        <g>
          <Sparkles color="#fde68a" />
          {/* Heraldic Crest Shield */}
          <path
            d="M25 22 L48 15 L71 22 V45 C71 58 60 66 48 70 C36 66 25 58 25 45 Z"
            fill="#14532d"
            stroke="#f3d485"
            strokeWidth="2.2"
          />
          {/* Cute Entelodont / Boar Mascot with Cool Sunglasses & Tusks */}
          <circle cx="48" cy="43" r="14" fill="#d97706" stroke="#fef3c7" strokeWidth="1.4" />
          {/* Cute Boar Ears */}
          <path d="M36 34 L33 25 L41 30 Z M60 34 L63 25 L55 30 Z" fill="#b45309" stroke="#fef3c7" strokeWidth="1.2" />
          {/* Snout & White Tusks */}
          <ellipse cx="48" cy="48" rx="7" ry="4.5" fill="#fbbf24" stroke="#78350f" strokeWidth="1.1" />
          <path d="M39 50 Q36 44 38 41" fill="none" stroke="#fff" strokeWidth="2.6" strokeLinecap="round" />
          <path d="M57 50 Q60 44 58 41" fill="none" stroke="#fff" strokeWidth="2.6" strokeLinecap="round" />
          <CuteFace cx={48} cy={42} mood="cool" stroke="#78350f" />
          <TrophyBase id={uid} tone="gold" />
        </g>
      )}

      {variant === 'fantasy_mvp' && (
        <g>
          <Sparkles color="#fde047" />
          {/* Pedestal support */}
          <path d="M44 57 H52 L55 74 H41 Z" fill={`url(#${uid}-gold)`} />
          {/* Gleaming Golden Football */}
          <ellipse
            cx="48"
            cy="39"
            rx="24"
            ry="15"
            transform="rotate(-18 48 39)"
            fill={`url(#${uid}-gold)`}
            stroke="#854d0e"
            strokeWidth="1.8"
          />
          {/* Crisp White Laces */}
          <g transform="rotate(-18 48 39)" stroke="#fffdf9" strokeWidth="2.2" strokeLinecap="round">
            <line x1="38" y1="36" x2="58" y2="36" />
            <line x1="42" y1="32.5" x2="42" y2="39.5" />
            <line x1="48" y1="32.5" x2="48" y2="39.5" />
            <line x1="54" y1="32.5" x2="54" y2="39.5" />
          </g>
          {/* MVP Sash */}
          <rect x="33" y="54" width="30" height="11" rx="3" fill="#9e1f2e" stroke="#f3d485" strokeWidth="1.2" />
          <text x="48" y="62.2" textAnchor="middle" fill="#fef08a" fontSize="8.5" fontWeight="900" letterSpacing="1">
            MVP
          </text>
          <TrophyBase id={uid} tone="gold" />
        </g>
      )}

      {variant === 'rookie_player' && (
        <g>
          <Sparkles color="#86efac" />
          {/* Cute Fresh Emerald Sprout growing out of a Football! */}
          <path d="M48 34 V20" stroke="#16a34a" strokeWidth="3" strokeLinecap="round" />
          <path d="M48 25 C40 16 32 18 33 25 C34 30 43 29 48 25 Z" fill="#4ade80" stroke="#166534" strokeWidth="1.2" />
          <path d="M48 23 C56 14 64 16 63 23 C62 28 53 27 48 23 Z" fill="#22c55e" stroke="#166534" strokeWidth="1.2" />
          {/* Cute Mini Football */}
          <ellipse cx="48" cy="52" rx="21" ry="15" fill="#b45309" stroke="#fef3c7" strokeWidth="1.6" />
          <line x1="41" y1="42" x2="55" y2="42" stroke="#fff" strokeWidth="2" strokeLinecap="round" />
          <CuteFace cx={48} cy={53} mood="happy" stroke="#451a03" />
          <TrophyBase id={uid} tone="emerald" />
        </g>
      )}

      {variant === 'taxi_squadder' && (
        <g>
          <Sparkles color="#fde047" />
          {/* Roof Taxi Sign */}
          <rect x="41" y="29" width="14" height="7" rx="2" fill="#18181b" stroke="#fde047" strokeWidth="1.2" />
          <text x="48" y="34.5" textAnchor="middle" fill="#fde047" fontSize="5" fontWeight="900">
            TAXI
          </text>
          {/* Cute Yellow Taxi Cab */}
          <path
            d="M27 47 L33 36 H63 L69 47 Z"
            fill="#facc15"
            stroke="#854d0e"
            strokeWidth="1.5"
            strokeLinejoin="round"
          />
          <rect x="35" y="39" width="11" height="7" rx="1.5" fill="#bae6fd" />
          <rect x="50" y="39" width="11" height="7" rx="1.5" fill="#bae6fd" />
          <rect x="20" y="47" width="56" height="17" rx="5" fill="#facc15" stroke="#854d0e" strokeWidth="1.6" />
          {/* Checker stripe */}
          <rect x="24" y="53" width="6" height="4" fill="#18181b" />
          <rect x="36" y="53" width="6" height="4" fill="#18181b" />
          <rect x="48" y="53" width="6" height="4" fill="#18181b" />
          <rect x="60" y="53" width="6" height="4" fill="#18181b" />
          {/* Wheels */}
          <circle cx="32" cy="65" r="6.5" fill="#18181b" stroke="#cbd5e1" strokeWidth="2" />
          <circle cx="64" cy="65" r="6.5" fill="#18181b" stroke="#cbd5e1" strokeWidth="2" />
          <TrophyBase id={uid} tone="gold" />
        </g>
      )}

      {variant === 'nickname' && (
        <g>
          <Sparkles color="#fbcfe8" />
          {/* Cute Glossy "HELLO MY NAME IS" Tag */}
          <g transform="rotate(-6 48 45)">
            <rect x="20" y="25" width="56" height="40" rx="6" fill="#fffdf9" stroke="#f3d485" strokeWidth="2" />
            <path d="M20 31 C20 27 23 25 26 25 H70 C73 25 76 27 76 31 V39 H20 Z" fill="#0284c7" />
            <text x="48" y="35" textAnchor="middle" fill="#fff" fontSize="7.5" fontWeight="900" letterSpacing="1.2">
              HELLO!
            </text>
            <text x="48" y="54" textAnchor="middle" fill="#0f172a" fontSize="11" fontWeight="900" fontFamily="serif">
              #88 ★
            </text>
          </g>
          <TrophyBase id={uid} tone="ice" />
        </g>
      )}

      {variant === 'cloen' && (
        <g>
          {/* Cute Jester / Clown Hat with Bells */}
          <path
            d="M48 34 C38 20 23 22 22 36 C28 32 34 36 37 46 Z"
            fill="#e11d48"
            stroke="#fde047"
            strokeWidth="1.4"
          />
          <path
            d="M48 34 C58 20 73 22 74 36 C68 32 62 36 59 46 Z"
            fill="#7c3aed"
            stroke="#fde047"
            strokeWidth="1.4"
          />
          <path
            d="M36 46 C38 28 43 18 48 16 C53 18 58 28 60 46 Z"
            fill="#f59e0b"
            stroke="#fde047"
            strokeWidth="1.4"
          />
          {/* Jingle Bells */}
          <circle cx="21" cy="36" r="3.5" fill="#fde047" stroke="#92400e" strokeWidth="1" />
          <circle cx="48" cy="15" r="3.8" fill="#fde047" stroke="#92400e" strokeWidth="1" />
          <circle cx="75" cy="36" r="3.5" fill="#fde047" stroke="#92400e" strokeWidth="1" />
          {/* Cute Blushing Clown Face */}
          <circle cx="48" cy="54" r="14.5" fill="#fff7ed" stroke="#9f1239" strokeWidth="1.6" />
          <circle cx="42.5" cy="51" r="2" fill="#1e293b" />
          <circle cx="53.5" cy="51" r="2" fill="#1e293b" />
          {/* Big shiny red clown nose */}
          <circle cx="48" cy="55.5" r="4" fill="#ef4444" stroke="#991b1b" strokeWidth="1" />
          <circle cx="46.8" cy="54.2" r="1.2" fill="#fff" opacity="0.8" />
          <path d="M42 61 Q48 65.5 54 61" fill="none" stroke="#9f1239" strokeWidth="1.8" strokeLinecap="round" />
          <TrophyBase id={uid} tone="shame" />
        </g>
      )}

      {variant === 'injury' && (
        <g>
          {/* Cute Bandaged Football with First-Aid Cross */}
          <ellipse cx="48" cy="48" rx="23" ry="16" fill="#a16207" stroke="#fef3c7" strokeWidth="1.6" />
          {/* Crisp White Bandage Wrap */}
          <path d="M35 33 L49 63 L59 61 L44 32 Z" fill="#f8fafc" stroke="#cbd5e1" strokeWidth="1.2" />
          {/* Cute Pink Adhesive Band-Aid */}
          <g transform="rotate(24 58 42)">
            <rect x="49" y="38" width="18" height="8" rx="4" fill="#fda4af" stroke="#be123c" strokeWidth="1" />
            <rect x="55" y="39" width="6" height="6" rx="1" fill="#ffe4e6" />
          </g>
          {/* Floating Medical Cross Badge */}
          <circle cx="28" cy="26" r="9.5" fill="#fff" stroke="#dc2626" strokeWidth="1.8" />
          <path d="M28 21 V31 M23 26 H33" stroke="#dc2626" strokeWidth="3.2" strokeLinecap="round" />
          <CuteFace cx={44} cy={50} mood="sad" stroke="#451a03" />
          <TrophyBase id={uid} tone="shame" />
        </g>
      )}

      {variant === 'generic_award' && (
        <g>
          <Sparkles color="#fde68a" />
          <path
            d="M48 16 L54 32 L71 33 L58 43 L62 60 L48 51 L34 60 L38 43 L25 33 L42 32 Z"
            fill={`url(#${uid}-gold)`}
            stroke="#854d0e"
            strokeWidth="1.6"
          />
          <rect x="44" y="54" width="8" height="20" fill={`url(#${uid}-gold)`} />
          <TrophyBase id={uid} tone="gold" />
        </g>
      )}
    </svg>
  );
}
