'use client';

import { useCallback, useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, ArrowUpDown } from 'lucide-react';

export type SortDirection = 'asc' | 'desc';

export function useTableSort<T, K extends string>(
  rows: T[],
  defaultKey: K,
  defaultDir: SortDirection = 'desc',
  getValue: (row: T, key: K) => string | number | null | undefined,
  defaultAscKeys: ReadonlyArray<K> = []
) {
  const [sortState, setSortState] = useState<{ key: K; dir: SortDirection }>({
    key: defaultKey,
    dir: defaultDir,
  });
  const ascKeysSig = defaultAscKeys.join('\0');

  const toggleSort = useCallback(
    (key: K) => {
      const ascKeys = ascKeysSig ? ascKeysSig.split('\0') : [];
      setSortState((prev) =>
        prev.key === key
          ? { key, dir: prev.dir === 'asc' ? 'desc' : 'asc' }
          : { key, dir: ascKeys.includes(key) ? 'asc' : 'desc' }
      );
    },
    [ascKeysSig]
  );

  const setSort = useCallback(
    (key: K, dir?: SortDirection) => {
      const ascKeys = ascKeysSig ? ascKeysSig.split('\0') : [];
      setSortState({
        key,
        dir: dir ?? (ascKeys.includes(key) ? 'asc' : 'desc'),
      });
    },
    [ascKeysSig]
  );

  const { key: sortKey, dir: sortDir } = sortState;

  const sortedRows = useMemo(() => {
    return [...rows].sort((a, b) => {
      const av = getValue(a, sortKey);
      const bv = getValue(b, sortKey);

      const aNull = av === null || av === undefined || (typeof av === 'number' && Number.isNaN(av));
      const bNull = bv === null || bv === undefined || (typeof bv === 'number' && Number.isNaN(bv));
      if (aNull && bNull) return 0;
      if (aNull) return 1; // always push missing values to bottom
      if (bNull) return -1;

      if (typeof av === 'string' && typeof bv === 'string') {
        const cmp = av.localeCompare(bv, undefined, { sensitivity: 'base' });
        return sortDir === 'asc' ? cmp : -cmp;
      }

      const diff = Number(av) - Number(bv);
      return sortDir === 'asc' ? diff : -diff;
    });
  }, [rows, sortKey, sortDir, getValue]);

  return { sortedRows, sortKey, sortDir, toggleSort, setSort };
}

interface SortHeaderProps<K extends string> {
  label: string;
  columnKey: K;
  activeKey: K;
  direction: SortDirection;
  onSort: (key: K) => void;
  align?: 'left' | 'right' | 'center';
  className?: string;
  title?: string;
}

export function SortHeader<K extends string>({
  label,
  columnKey,
  activeKey,
  direction,
  onSort,
  align = 'right',
  className = '',
  title,
}: SortHeaderProps<K>) {
  const isActive = activeKey === columnKey;
  const alignClass =
    align === 'left'
      ? 'justify-start text-left'
      : align === 'center'
      ? 'justify-center text-center'
      : 'justify-end text-right';

  return (
    <button
      type="button"
      title={title}
      onClick={() => onSort(columnKey)}
      className={`inline-flex w-full items-center gap-1 transition hover:text-[#1c1915] ${alignClass} ${
        isActive ? 'text-[#9e1f2e] font-semibold' : ''
      } ${className}`}
    >
      <span>{label}</span>
      {isActive ? (
        direction === 'asc' ? (
          <ArrowUp className="h-3 w-3 shrink-0" />
        ) : (
          <ArrowDown className="h-3 w-3 shrink-0" />
        )
      ) : (
        <ArrowUpDown className="h-3 w-3 shrink-0 opacity-45" />
      )}
    </button>
  );
}
