// 12 high-contrast, colorblind-conscious chart colors for the 12 league teams
export const TEAM_PALETTE = [
  '#38bdf8', // sky-400
  '#f97316', // orange-500
  '#34d399', // emerald-400
  '#a78bfa', // violet-400
  '#fb7185', // rose-400
  '#facc15', // yellow-400
  '#2dd4bf', // teal-400
  '#60a5fa', // blue-400
  '#f472b6', // pink-400
  '#a3e635', // lime-400
  '#fbbf24', // amber-400
  '#c084fc', // purple-400
] as const;

export const POSITION_COLORS: Record<string, string> = {
  QB: '#fb7185',
  RB: '#34d399',
  WR: '#38bdf8',
  TE: '#fbbf24',
  PICK: '#a78bfa',
};

export function buildOwnerColorMap(owners: string[]): Record<string, string> {
  const sorted = [...new Set(owners)].sort((a, b) => a.localeCompare(b));
  const map: Record<string, string> = {};
  sorted.forEach((owner, index) => {
    map[owner] = TEAM_PALETTE[index % TEAM_PALETTE.length];
  });
  return map;
}
