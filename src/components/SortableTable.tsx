'use client';

import { useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, ArrowUpDown } from 'lucide-react';

export type SortDirection = 'asc' | 'desc';

export function useTableSort<T, K extends string>(
  rows: T[],
  defaultKey: K,
  defaultDir: SortDirection = 'desc',
  getValue: (row: T, key: K) => string | number | null | undefined,
  defaultAscKeys: ReadonlyArray<K> = []
) {
  const [sortKey, setSortKey] = useState<K>(defaultKey);
  const [sortDir, setSortDir] = useState<SortDirection>(defaultDir);

  const toggleSort = (key: K) => {
    if (sortKey === key) {
      setSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortKey(key);
      setSortDir(defaultAscKeys.includes(key) ? 'asc' : 'desc');
    }
  };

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

  return { sortedRows, sortKey, sortDir, toggleSort };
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
