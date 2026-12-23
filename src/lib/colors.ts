// 12 high-contrast casino-chip colors tuned for dark poker felt
export const TEAM_PALETTE = [
  '#f0c75e', // casino gold
  '#e85d6b', // chianti crimson
  '#34d399', // baize emerald
  '#5cc8ff', // riviera sky
  '#f59e0b', // amaretto amber
  '#c084fc', // royal plum
  '#fb923c', // terracotta
  '#2dd4bf', // seafoam teal
  '#f472b6', // rosewood pink
  '#a3e635', // olive lime
  '#60a5fa', // sapphire chip
  '#e2d5b8', // ivory cream
] as const;

export const POSITION_COLORS: Record<string, string> = {
  QB: '#e85d6b', // chianti red
  RB: '#34d399', // emerald felt
  WR: '#5cc8ff', // riviera blue
  TE: '#f0c75e', // antique gold
  PICK: '#c084fc', // royal purple chip
};

export function buildOwnerColorMap(owners: string[]): Record<string, string> {
  const sorted = [...new Set(owners)].sort((a, b) => a.localeCompare(b));
  const map: Record<string, string> = {};
  sorted.forEach((owner, index) => {
    map[owner] = TEAM_PALETTE[index % TEAM_PALETTE.length];
  });
  return map;
}
