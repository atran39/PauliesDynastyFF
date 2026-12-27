'use client';

interface FilterPreset {
  label: string;
  onClick: () => void;
}

interface TeamLineFilterBarProps {
  owners: string[];
  selectedOwners: Set<string>;
  colorMap: Record<string, string>;
  teamNameByOwner?: Record<string, string>;
  onChangeSelected: (next: Set<string>) => void;
  presets?: FilterPreset[];
  className?: string;
}

/**
 * Shared filter toolbar for multi-team line charts:
 * - "Focus 1 team" dropdown to isolate a single manager in one click
 * - "All" & "Clear" buttons (allows clearing to 0 to build custom 1–3 team comparisons)
 * - Per-team pill with toggle click + dedicated 1-click "only" solo button
 */
export function TeamLineFilterBar({
  owners,
  selectedOwners,
  colorMap,
  teamNameByOwner,
  onChangeSelected,
  presets = [],
  className = '',
}: TeamLineFilterBarProps) {
  const selectedCount = owners.filter((o) => selectedOwners.has(o)).length;
  const soloedOwner =
    selectedCount === 1 ? owners.find((o) => selectedOwners.has(o)) ?? '' : '';

  const toggleOwner = (owner: string) => {
    const next = new Set(selectedOwners);
    if (next.has(owner)) {
      next.delete(owner);
    } else {
      next.add(owner);
    }
    onChangeSelected(next);
  };

  const soloOwner = (owner: string) => {
    onChangeSelected(new Set([owner]));
  };

  const selectAll = () => onChangeSelected(new Set(owners));
  const clearAll = () => onChangeSelected(new Set());

  return (
    <div className={className}>
      <div className="mb-2.5 flex flex-wrap items-center justify-center gap-2 text-xs sm:justify-between">
        <div className="flex min-w-0 max-w-full flex-wrap items-center justify-center gap-2 sm:justify-start">
          <label className="inline-flex min-w-0 max-w-full items-center gap-1.5 text-[#645b4e]">
            <span className="shrink-0 font-medium">Focus:</span>
            <select
              aria-label="Highlight a single team"
              value={soloedOwner}
              onChange={(e) => {
                const val = e.target.value;
                if (!val) selectAll();
                else soloOwner(val);
              }}
              className="min-w-0 max-w-[230px] truncate rounded-lg border border-[#d7c9ae] bg-[#fffdf9] px-2.5 py-1 text-xs font-semibold text-[#1c1915] focus:border-[#9e1f2e] focus:outline-none sm:max-w-none"
            >
              <option value="">
                {selectedCount === owners.length
                  ? `All teams (${owners.length})`
                  : selectedCount === 0
                    ? 'None selected — pick a team…'
                    : `Custom (${selectedCount}/${owners.length}) — pick 1…`}
              </option>
              {owners.map((owner) => (
                <option key={owner} value={owner}>
                  {owner}
                  {teamNameByOwner?.[owner] && teamNameByOwner[owner] !== owner
                    ? ` (${teamNameByOwner[owner]})`
                    : ''}
                </option>
              ))}
            </select>
          </label>
          <span className="hidden text-[11px] text-[#787062] sm:inline">
            Click pill to toggle · Click <span className="font-semibold">only</span> to isolate
          </span>
        </div>

        <div className="flex flex-wrap items-center justify-center gap-1.5 sm:justify-end">
          <button
            type="button"
            onClick={selectAll}
            disabled={selectedCount === owners.length}
            className="rounded-lg border border-[#dfd2b8] bg-[#f4ede0] px-2.5 py-1 text-[11px] font-semibold text-[#3b352c] transition hover:border-[#9e1f2e] hover:text-[#1c1915] disabled:cursor-default disabled:opacity-45"
          >
            All ({owners.length})
          </button>
          <button
            type="button"
            onClick={clearAll}
            disabled={selectedCount === 0}
            className="rounded-lg border border-[#dfd2b8] bg-[#f4ede0] px-2.5 py-1 text-[11px] font-semibold text-[#3b352c] transition hover:border-[#9e1f2e] hover:text-[#1c1915] disabled:cursor-default disabled:opacity-45"
          >
            Clear
          </button>
          {presets.map((preset) => (
            <button
              key={preset.label}
              type="button"
              onClick={preset.onClick}
              className="rounded-lg border border-[#dfd2b8] bg-[#f4ede0] px-2.5 py-1 text-[11px] font-semibold text-[#3b352c] transition hover:border-[#9e1f2e] hover:text-[#1c1915]"
            >
              {preset.label}
            </button>
          ))}
        </div>
      </div>

      <div className="flex flex-wrap justify-center gap-1.5 sm:justify-start">
        {owners.map((owner) => {
          const active = selectedOwners.has(owner);
          const isSolo = soloedOwner === owner;
          const color = colorMap[owner] ?? '#9e1f2e';
          const teamLabel = teamNameByOwner?.[owner];
          return (
            <div
              key={owner}
              className={`group inline-flex items-center rounded-full border text-xs transition ${
                isSolo
                  ? 'border-[#9e1f2e] bg-[#fdf2f4] text-[#1c1915] shadow-xs ring-1 ring-[#9e1f2e]/20'
                  : active
                    ? 'border-[#c8b28a] bg-[#faf4e8] text-[#1c1915]'
                    : 'border-[#e6dcc8] bg-[#f8f3e9] text-[#787062] opacity-65 hover:opacity-100'
              }`}
            >
              <button
                type="button"
                onClick={() => toggleOwner(owner)}
                onDoubleClick={() => soloOwner(owner)}
                title={`${teamLabel ?? owner} — click to toggle, double-click to isolate`}
                className="inline-flex items-center gap-1.5 py-1 pl-2.5 pr-1.5"
              >
                <span
                  className="h-2 w-2 shrink-0 rounded-full"
                  style={{ backgroundColor: color }}
                />
                <span className={isSolo ? 'font-semibold' : ''}>{owner}</span>
              </button>
              <button
                type="button"
                onClick={() => (isSolo ? selectAll() : soloOwner(owner))}
                title={isSolo ? 'Show all teams' : `Highlight only ${owner}`}
                className={`mr-1 rounded-full px-1.5 py-0.5 text-[10px] font-semibold transition ${
                  isSolo
                    ? 'bg-[#9e1f2e] text-white hover:bg-[#7d1824]'
                    : 'text-[#8c7b62] hover:bg-[#eadcc0] hover:text-[#1c1915]'
                }`}
              >
                {isSolo ? 'solo' : 'only'}
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}
