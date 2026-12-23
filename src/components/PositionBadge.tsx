'use client';

const BADGE_STYLES: Record<string, string> = {
  QB: 'bg-rose-50 text-rose-800 border-rose-200',
  RB: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  WR: 'bg-sky-50 text-sky-800 border-sky-200',
  TE: 'bg-amber-50 text-amber-800 border-amber-200',
  PICK: 'bg-purple-50 text-purple-800 border-purple-200',
};

export function PositionBadge({ position }: { position: string }) {
  const style =
    BADGE_STYLES[position] ?? 'bg-stone-100 text-stone-700 border-stone-200';
  return (
    <span
      className={`inline-flex items-center justify-center rounded border px-1.5 py-0.5 font-mono text-[10px] font-semibold tracking-wider uppercase ${style}`}
    >
      {position}
    </span>
  );
}
