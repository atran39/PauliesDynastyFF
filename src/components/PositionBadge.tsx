'use client';

const BADGE_STYLES: Record<string, string> = {
  QB: 'bg-rose-500/15 text-rose-300 border-rose-500/30',
  RB: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
  WR: 'bg-sky-500/15 text-sky-300 border-sky-500/30',
  TE: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
  PICK: 'bg-violet-500/15 text-violet-300 border-violet-500/30',
};

export function PositionBadge({ position }: { position: string }) {
  const style =
    BADGE_STYLES[position] ?? 'bg-slate-700/40 text-slate-300 border-slate-600/40';
  return (
    <span
      className={`inline-flex items-center justify-center rounded border px-1.5 py-0.5 font-mono text-[10px] font-semibold tracking-wider uppercase ${style}`}
    >
      {position}
    </span>
  );
}
