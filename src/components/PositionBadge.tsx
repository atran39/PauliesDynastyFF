'use client';

const BADGE_STYLES: Record<string, string> = {
  QB: 'bg-rose-500/15 text-rose-300 border-rose-400/35',
  RB: 'bg-emerald-500/15 text-emerald-300 border-emerald-400/35',
  WR: 'bg-sky-500/15 text-sky-300 border-sky-400/35',
  TE: 'bg-amber-500/15 text-amber-200 border-amber-400/40',
  PICK: 'bg-purple-500/15 text-purple-300 border-purple-400/35',
};

export function PositionBadge({ position }: { position: string }) {
  const style =
    BADGE_STYLES[position] ?? 'bg-emerald-950/60 text-stone-300 border-amber-200/20';
  return (
    <span
      className={`inline-flex items-center justify-center rounded border px-1.5 py-0.5 font-mono text-[10px] font-semibold tracking-wider uppercase ${style}`}
    >
      {position}
    </span>
  );
}
