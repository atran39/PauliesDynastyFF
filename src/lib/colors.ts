// 12 rich, high-contrast casino-chip colors tuned for light parchment & ivory surfaces
export const TEAM_PALETTE = [
  '#b42336', // chianti crimson
  '#146c43', // casino felt green
  '#1d4ed8', // royal sapphire
  '#c26d0a', // espresso amber
  '#7c3aed', // royal plum
  '#0f766e', // mediterranean teal
  '#be185d', // barolo rose
  '#4d7c0f', // tuscan olive
  '#c2410c', // terracotta
  '#0369a1', // amalfi blue
  '#854d0e', // antique bronze
  '#374151', // charcoal spade
] as const;

export const POSITION_COLORS: Record<string, string> = {
  QB: '#b42336', // chianti red
  RB: '#15803d', // felt emerald
  WR: '#0369a1', // riviera blue
  TE: '#b45309', // antique gold-amber
  PICK: '#7c3aed', // royal purple chip
};

export function buildOwnerColorMap(owners: string[]): Record<string, string> {
  const sorted = [...new Set(owners)].sort((a, b) => a.localeCompare(b));
  const map: Record<string, string> = {};
  sorted.forEach((owner, index) => {
    map[owner] = TEAM_PALETTE[index % TEAM_PALETTE.length];
  });
  return map;
}
