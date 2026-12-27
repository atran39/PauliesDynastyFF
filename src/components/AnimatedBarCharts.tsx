'use client';

import { useMemo, useState } from 'react';
import { truncateChartLabel } from '@/lib/useIsMobile';

export interface AnimatedBarSeriesDef {
  key: string;
  label: string;
  color: string;
  /** Optional negative color for single-series signed bars (e.g. emerald >= 0, crimson < 0) */
  negativeColor?: string;
}

export interface AnimatedStackedBarRow {
  id: string;
  label: string;
  sublabel?: string;
  values: Record<string, number>;
  /** Optional formatted tooltip value per key (defaults to formatValue) */
  tooltipValues?: Record<string, string>;
  totalLabel?: string;
  totalValue: number;
}

export interface AnimatedDivergingBarRow {
  id: string;
  label: string;
  sublabel?: string;
  values: Record<string, number>;
  /** Optional extra lines shown in tooltip (e.g. total / swaps / trades) */
  tooltipFooter?: Array<{ label: string; value: string; toneClass?: string }>;
}

const TRANSITION_ROW = 'transform 460ms cubic-bezier(0.22, 1, 0.36, 1)';
const TRANSITION_BAR =
  'left 440ms cubic-bezier(0.22, 1, 0.36, 1), width 440ms cubic-bezier(0.22, 1, 0.36, 1), opacity 240ms ease, background-color 240ms ease';

function computeNicePositiveMax(rawMax: number): number {
  if (rawMax <= 0) return 100;
  const magnitude = Math.pow(10, Math.floor(Math.log10(rawMax)));
  const normalized = rawMax / magnitude;
  const step =
    normalized <= 1.5
      ? 0.25 * magnitude
      : normalized <= 3
        ? 0.5 * magnitude
        : normalized <= 6
          ? magnitude
          : 2 * magnitude;
  return Math.ceil(rawMax / step) * step;
}

function computeNiceSignedBounds(minVal: number, maxVal: number): {
  xMin: number;
  xMax: number;
  ticks: number[];
} {
  const absMax = Math.max(Math.abs(minVal), Math.abs(maxVal), 1);
  const niceHalf = computeNicePositiveMax(absMax);

  // If all values are non-negative, anchor at 0 -> niceMax
  if (minVal >= 0) {
    return {
      xMin: 0,
      xMax: niceHalf,
      ticks: [0, 0.25, 0.5, 0.75, 1].map((f) => f * niceHalf),
    };
  }
  // If all values are non-positive, anchor at -niceMax -> 0
  if (maxVal <= 0) {
    return {
      xMin: -niceHalf,
      xMax: 0,
      ticks: [-1, -0.75, -0.5, -0.25, 0].map((f) => f * niceHalf),
    };
  }

  // Signed range spanning 0: compute clean asymmetric bounds with 0 included
  const posBound = computeNicePositiveMax(maxVal);
  const negBound = computeNicePositiveMax(Math.abs(minVal));
  const larger = Math.max(posBound, negBound);
  // Keep bounds balanced unless heavily skewed, so 0 isn't crushed against an edge
  const xMax = Math.max(posBound, larger * 0.25);
  const xMin = -Math.max(negBound, larger * 0.25);
  const ticks = [xMin, xMin / 2, 0, xMax / 2, xMax];
  return { xMin, xMax, ticks };
}

/**
 * Hardware-accelerated horizontal stacked bar chart that smoothly glides rows
 * via `translateY` when sorted AND glides the active sorted segment to the left
 * baseline (`left: 0%`) via CSS `left`/`width` transitions.
 */
export function AnimatedStackedBarChart({
  rows,
  series,
  orderedSeriesKeys,
  activeSeriesKey,
  activeRowId,
  xMaxOverride,
  formatAxisTick,
  formatTooltipValue,
  onSelectRow,
  onSelectSeries,
  isMobile = false,
  rowHeight: rowHeightProp,
}: {
  /** Rows in their current LIVE sorted order */
  rows: AnimatedStackedBarRow[];
  /** Fixed master list of series definitions (order never changes to keep DOM stable) */
  series: AnimatedBarSeriesDef[];
  /** Visual stack order left-to-right (e.g. sorted position first) */
  orderedSeriesKeys?: string[];
  /** Optional currently-sorted series key to highlight */
  activeSeriesKey?: string | null;
  /** Optional currently-selected row id */
  activeRowId?: string | null;
  /** Optional fixed max (e.g. 100 for percentage mode) */
  xMaxOverride?: number;
  formatAxisTick: (v: number) => string;
  formatTooltipValue: (v: number, seriesKey: string) => string;
  onSelectRow?: (id: string) => void;
  onSelectSeries?: (seriesKey: string) => void;
  isMobile?: boolean;
  rowHeight?: number;
}) {
  const [hoveredId, setHoveredId] = useState<string | null>(null);

  // Stable DOM order by id so CSS transform transitions never reset on sort
  const stableRows = useMemo(
    () => [...rows].sort((a, b) => a.id.localeCompare(b.id)),
    [rows]
  );

  const rankById = useMemo(() => {
    const map = new Map<string, number>();
    rows.forEach((r, idx) => map.set(r.id, idx));
    return map;
  }, [rows]);

  const seriesByKey = useMemo(
    () => new Map<string, AnimatedBarSeriesDef>(series.map((s) => [s.key, s])),
    [series]
  );

  const visualOrder = useMemo(
    () =>
      orderedSeriesKeys && orderedSeriesKeys.length > 0
        ? orderedSeriesKeys
        : series.map((s) => s.key),
    [orderedSeriesKeys, series]
  );

  const xMax = useMemo(() => {
    if (xMaxOverride !== undefined) return xMaxOverride;
    const rawMax = rows.reduce((m, r) => {
      const sum = visualOrder.reduce((s, k) => s + Math.max(0, r.values[k] ?? 0), 0);
      return Math.max(m, sum);
    }, 0);
    return computeNicePositiveMax(rawMax);
  }, [rows, visualOrder, xMaxOverride]);

  const ticks = useMemo(() => [0, 0.25, 0.5, 0.75, 1].map((f) => f * xMax), [xMax]);

  const rowHeight = rowHeightProp ?? (isMobile ? 28 : 30);
  const chartHeight = Math.max(1, rows.length) * rowHeight;
  const labelWidthPx = isMobile ? 70 : 100;
  const trackLeftPx = labelWidthPx + 8;

  const hoveredRow = hoveredId ? rows.find((r) => r.id === hoveredId) ?? null : null;
  const hoveredRank = hoveredRow ? rankById.get(hoveredRow.id) ?? 0 : 0;
  const hasActiveSeries = Boolean(activeSeriesKey && seriesByKey.has(activeSeriesKey));

  return (
    <div className="flex min-w-0 flex-col justify-between select-none">
      <div className="relative pt-1">
        <div className="relative" style={{ height: `${chartHeight}px` }}>
          {/* Gridlines */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 right-2"
            style={{ left: `${trackLeftPx}px` }}
          >
            {ticks.map((tick, idx) => (
              <div
                key={idx}
                className="absolute inset-y-0 border-l border-dashed border-[#e6dcc8]"
                style={{ left: `${(tick / xMax) * 100}%` }}
              />
            ))}
          </div>

          {/* Smoothly Gliding Rows */}
          {stableRows.map((row) => {
            const rankIdx = rankById.get(row.id) ?? 0;
            const isSelected = activeRowId === row.id;
            const isHovered = hoveredId === row.id;

            const segLayout = new Map<string, { left: number; width: number; orderIdx: number }>();
            let cursorPct = 0;
            visualOrder.forEach((key, orderIdx) => {
              const rawVal = Math.max(0, row.values[key] ?? 0);
              const wPct = xMax > 0 ? (rawVal / xMax) * 100 : 0;
              segLayout.set(key, { left: cursorPct, width: wPct, orderIdx });
              cursorPct += wPct;
            });

            return (
              <button
                key={row.id}
                type="button"
                onClick={() => onSelectRow?.(row.id)}
                onMouseEnter={() => setHoveredId(row.id)}
                onMouseLeave={() => setHoveredId((cur) => (cur === row.id ? null : cur))}
                onFocus={() => setHoveredId(row.id)}
                onBlur={() => setHoveredId((cur) => (cur === row.id ? null : cur))}
                style={{
                  height: `${rowHeight}px`,
                  transform: `translateY(${rankIdx * rowHeight}px)`,
                  transition: TRANSITION_ROW,
                }}
                className={`absolute inset-x-0 top-0 flex w-full items-center gap-2 rounded-md pr-2 text-left ${
                  onSelectRow ? 'cursor-pointer' : 'cursor-default'
                } ${
                  isSelected
                    ? 'bg-amber-50/75'
                    : isHovered
                      ? 'bg-[#f6efe2]/75'
                      : 'hover:bg-[#f6efe2]/55'
                }`}
              >
                <span
                  style={{ width: `${labelWidthPx}px` }}
                  className={`shrink-0 truncate text-right font-sans ${
                    isMobile ? 'text-[10px]' : 'text-[11px]'
                  } ${isSelected ? 'font-bold text-[#9e1f2e]' : 'font-medium text-[#2c261f]'}`}
                  title={row.label}
                >
                  {isMobile ? truncateChartLabel(row.label, 10) : row.label}
                </span>

                <div className="relative h-5 flex-1">
                  {series.map((s) => {
                    const box = segLayout.get(s.key) ?? { left: 0, width: 0, orderIdx: 0 };
                    const isFirst = box.orderIdx === 0;
                    const isLast = box.orderIdx === visualOrder.length - 1;
                    const isSortedSeg = activeSeriesKey === s.key;
                    return (
                      <div
                        key={s.key}
                        style={{
                          left: `${box.left}%`,
                          width: `${box.width}%`,
                          backgroundColor: s.color,
                          transition: TRANSITION_BAR,
                        }}
                        className={`absolute inset-y-0 ${
                          isFirst && isLast
                            ? 'rounded'
                            : isFirst
                              ? 'rounded-l-[3px]'
                              : isLast
                                ? 'rounded-r-[4px]'
                                : ''
                        } ${
                          hasActiveSeries
                            ? isSortedSeg
                              ? 'opacity-100 ring-1 ring-inset ring-white/40'
                              : 'opacity-78'
                            : 'opacity-95'
                        }`}
                      />
                    );
                  })}
                </div>
              </button>
            );
          })}

          {/* Floating Parchment Tooltip */}
          {hoveredRow ? (
            <div
              className="pointer-events-none absolute right-2 z-20 w-52 rounded-xl border border-[#d6be88] bg-[#fffdf9]/98 px-3 py-2 text-[11px] shadow-lg shadow-[#3d2e17]/15 backdrop-blur-xs"
              style={{
                top:
                  hoveredRank > rows.length / 2
                    ? Math.max(4, hoveredRank * rowHeight - (64 + visualOrder.length * 18))
                    : Math.min(
                        Math.max(4, chartHeight - (64 + visualOrder.length * 18)),
                        (hoveredRank + 1) * rowHeight + 4
                      ),
              }}
            >
              <div className="truncate font-semibold text-[#1c1915]">{hoveredRow.label}</div>
              {hoveredRow.sublabel ? (
                <div className="mb-1.5 truncate text-[10px] text-[#787062]">
                  {hoveredRow.sublabel}
                </div>
              ) : (
                <div className="mb-1" />
              )}
              <div className="space-y-0.5 font-mono">
                {visualOrder.map((key) => {
                  const s = seriesByKey.get(key);
                  if (!s) return null;
                  const val = hoveredRow.values[key] ?? 0;
                  const display =
                    hoveredRow.tooltipValues?.[key] ?? formatTooltipValue(val, key);
                  return (
                    <div key={key} className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-[#3b352c]">
                        <span
                          className="h-2 w-2 rounded-full"
                          style={{ backgroundColor: s.color }}
                        />
                        {s.label}
                      </span>
                      <span className="font-semibold text-[#1c1915]">{display}</span>
                    </div>
                  );
                })}
                {hoveredRow.totalLabel ? (
                  <div className="mt-1 flex items-center justify-between border-t border-[#ece3d1] pt-1 font-bold text-[#1c1915]">
                    <span>Total</span>
                    <span>{hoveredRow.totalLabel}</span>
                  </div>
                ) : null}
              </div>
            </div>
          ) : null}
        </div>

        {/* X-Axis Tick Labels */}
        <div
          className="relative mt-1.5 mr-2 h-4 border-t border-[#d7c9ae]"
          style={{ marginLeft: `${trackLeftPx}px` }}
        >
          {ticks.map((tick, idx) => (
            <span
              key={idx}
              style={{ left: `${(tick / xMax) * 100}%` }}
              className={`absolute top-1 font-mono text-[10px] text-[#645b4e] ${
                idx === 0
                  ? 'translate-x-0'
                  : idx === ticks.length - 1
                    ? '-translate-x-full'
                    : '-translate-x-1/2'
              }`}
            >
              {formatAxisTick(tick)}
            </span>
          ))}
        </div>
      </div>

      {/* Interactive Legend */}
      <div className="mt-3 flex flex-wrap items-center justify-center gap-2 text-[11px]">
        {visualOrder.map((key) => {
          const s = seriesByKey.get(key);
          if (!s) return null;
          const isSorted = activeSeriesKey === key;
          return onSelectSeries ? (
            <button
              key={key}
              type="button"
              onClick={() => onSelectSeries(key)}
              title={`Sort by ${s.label}`}
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 font-semibold transition ${
                isSorted
                  ? 'border-[#1c1915] bg-[#1c1915] text-[#fffdf9] shadow-2xs'
                  : 'border-[#e6dcc8] bg-[#faf6ee] text-[#3b352c] hover:border-[#c8b288]'
              }`}
            >
              <span className="h-2.5 w-2.5 rounded-sm" style={{ backgroundColor: s.color }} />
              <span>{s.label}</span>
            </button>
          ) : (
            <span
              key={key}
              className="inline-flex items-center gap-1.5 text-[#3b352c]"
            >
              <span className="h-2.5 w-2.5 rounded-sm" style={{ backgroundColor: s.color }} />
              <span>{s.label}</span>
            </span>
          );
        })}
      </div>
    </div>
  );
}

/**
 * Hardware-accelerated horizontal diverging bar chart (1 or 2 series, supporting
 * negative and positive values around a crisp 0 baseline) that smoothly glides rows
 * via `translateY` when sorted and smoothly morphs bar widths/directions on mode changes.
 */
export function AnimatedDivergingBarChart({
  rows,
  series,
  activeSeriesKey,
  activeRowId,
  formatAxisTick,
  formatTooltipValue,
  onSelectRow,
  onSelectSeries,
  isMobile = false,
  rowHeight: rowHeightProp,
  showLegend = series.length > 1,
}: {
  /** Rows in their current LIVE sorted order */
  rows: AnimatedDivergingBarRow[];
  /** 1 or 2 series to plot per row */
  series: AnimatedBarSeriesDef[];
  /** Optional currently-sorted series key to emphasize */
  activeSeriesKey?: string | null;
  /** Optional currently-selected row id */
  activeRowId?: string | null;
  formatAxisTick: (v: number) => string;
  formatTooltipValue: (v: number, seriesKey: string) => string;
  onSelectRow?: (id: string) => void;
  onSelectSeries?: (seriesKey: string) => void;
  isMobile?: boolean;
  rowHeight?: number;
  showLegend?: boolean;
}) {
  const [hoveredId, setHoveredId] = useState<string | null>(null);

  const stableRows = useMemo(
    () => [...rows].sort((a, b) => a.id.localeCompare(b.id)),
    [rows]
  );

  const rankById = useMemo(() => {
    const map = new Map<string, number>();
    rows.forEach((r, idx) => map.set(r.id, idx));
    return map;
  }, [rows]);

  const { xMin, xMax, ticks } = useMemo(() => {
    let minVal = 0;
    let maxVal = 0;
    for (const r of rows) {
      for (const s of series) {
        const v = r.values[s.key] ?? 0;
        if (v < minVal) minVal = v;
        if (v > maxVal) maxVal = v;
      }
    }
    return computeNiceSignedBounds(minVal, maxVal);
  }, [rows, series]);

  const span = Math.max(1e-6, xMax - xMin);
  const zeroPct = ((0 - xMin) / span) * 100;

  const isGrouped = series.length > 1;
  const rowHeight = rowHeightProp ?? (isGrouped ? (isMobile ? 30 : 32) : isMobile ? 28 : 30);
  const chartHeight = Math.max(1, rows.length) * rowHeight;
  const labelWidthPx = isMobile ? 72 : 102;
  const trackLeftPx = labelWidthPx + 8;

  const hoveredRow = hoveredId ? rows.find((r) => r.id === hoveredId) ?? null : null;
  const hoveredRank = hoveredRow ? rankById.get(hoveredRow.id) ?? 0 : 0;
  const hasActiveSeries = Boolean(
    activeSeriesKey && series.some((s) => s.key === activeSeriesKey)
  );

  return (
    <div className="flex min-w-0 flex-col justify-between select-none">
      <div className="relative pt-1">
        <div className="relative" style={{ height: `${chartHeight}px` }}>
          {/* Gridlines + Zero Reference Line */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 right-2"
            style={{ left: `${trackLeftPx}px` }}
          >
            {ticks.map((tick, idx) => {
              const pct = ((tick - xMin) / span) * 100;
              const isZero = Math.abs(tick) < 1e-6;
              return (
                <div
                  key={idx}
                  className={
                    isZero
                      ? 'absolute inset-y-0 z-10 border-l-[1.5px] border-[#645b4e]'
                      : 'absolute inset-y-0 border-l border-dashed border-[#e6dcc8]'
                  }
                  style={{ left: `${pct}%` }}
                />
              );
            })}
          </div>

          {/* Smoothly Gliding Rows */}
          {stableRows.map((row) => {
            const rankIdx = rankById.get(row.id) ?? 0;
            const isSelected = activeRowId === row.id;
            const isHovered = hoveredId === row.id;

            return (
              <button
                key={row.id}
                type="button"
                onClick={() => onSelectRow?.(row.id)}
                onMouseEnter={() => setHoveredId(row.id)}
                onMouseLeave={() => setHoveredId((cur) => (cur === row.id ? null : cur))}
                onFocus={() => setHoveredId(row.id)}
                onBlur={() => setHoveredId((cur) => (cur === row.id ? null : cur))}
                style={{
                  height: `${rowHeight}px`,
                  transform: `translateY(${rankIdx * rowHeight}px)`,
                  transition: TRANSITION_ROW,
                }}
                className={`absolute inset-x-0 top-0 flex w-full items-center gap-2 rounded-md pr-2 text-left ${
                  onSelectRow ? 'cursor-pointer' : 'cursor-default'
                } ${
                  isSelected
                    ? 'bg-amber-50/75'
                    : isHovered
                      ? 'bg-[#f6efe2]/75'
                      : 'hover:bg-[#f6efe2]/55'
                }`}
              >
                <span
                  style={{ width: `${labelWidthPx}px` }}
                  className={`shrink-0 truncate text-right font-sans ${
                    isMobile ? 'text-[10px]' : 'text-[11px]'
                  } ${isSelected ? 'font-bold text-[#9e1f2e]' : 'font-medium text-[#2c261f]'}`}
                  title={row.label}
                >
                  {isMobile ? truncateChartLabel(row.label, 10) : row.label}
                </span>

                <div
                  className={`relative flex flex-1 flex-col justify-center ${
                    isGrouped ? 'gap-[2px]' : ''
                  }`}
                >
                  {series.map((s) => {
                    const val = row.values[s.key] ?? 0;
                    const widthPct = (Math.abs(val) / span) * 100;
                    const leftPct = val >= 0 ? zeroPct : zeroPct - widthPct;
                    const barColor =
                      val < 0 && s.negativeColor ? s.negativeColor : s.color;
                    const isSortedSeries = activeSeriesKey === s.key;
                    return (
                      <div
                        key={s.key}
                        className={`relative w-full ${isGrouped ? 'h-[9px]' : 'h-[18px]'}`}
                      >
                        <div
                          style={{
                            left: `${Math.max(0, Math.min(100, leftPct))}%`,
                            width: `${Math.max(0, Math.min(100, widthPct))}%`,
                            backgroundColor: barColor,
                            transition: TRANSITION_BAR,
                          }}
                          className={`absolute inset-y-0 ${
                            val >= 0 ? 'rounded-r-[3px]' : 'rounded-l-[3px]'
                          } ${
                            isSelected
                              ? 'opacity-100'
                              : hasActiveSeries && isGrouped
                                ? isSortedSeries
                                  ? 'opacity-100'
                                  : 'opacity-55'
                                : 'opacity-90'
                          }`}
                        />
                      </div>
                    );
                  })}
                </div>
              </button>
            );
          })}

          {/* Floating Parchment Tooltip */}
          {hoveredRow ? (
            <div
              className="pointer-events-none absolute right-2 z-20 w-52 rounded-xl border border-[#d6be88] bg-[#fffdf9]/98 px-3 py-2 text-[11px] shadow-lg shadow-[#3d2e17]/15 backdrop-blur-xs"
              style={{
                top:
                  hoveredRank > rows.length / 2
                    ? Math.max(
                        4,
                        hoveredRank * rowHeight -
                          (58 +
                            series.length * 18 +
                            (hoveredRow.tooltipFooter?.length ?? 0) * 18)
                      )
                    : Math.min(
                        Math.max(
                          4,
                          chartHeight -
                            (58 +
                              series.length * 18 +
                              (hoveredRow.tooltipFooter?.length ?? 0) * 18)
                        ),
                        (hoveredRank + 1) * rowHeight + 4
                      ),
              }}
            >
              <div className="truncate font-semibold text-[#1c1915]">{hoveredRow.label}</div>
              {hoveredRow.sublabel ? (
                <div className="mb-1.5 truncate text-[10px] text-[#787062]">
                  {hoveredRow.sublabel}
                </div>
              ) : (
                <div className="mb-1" />
              )}
              <div className="space-y-0.5 font-mono">
                {series.map((s) => {
                  const val = hoveredRow.values[s.key] ?? 0;
                  const dotColor = val < 0 && s.negativeColor ? s.negativeColor : s.color;
                  return (
                    <div key={s.key} className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-[#3b352c]">
                        <span
                          className="h-2 w-2 rounded-full"
                          style={{ backgroundColor: dotColor }}
                        />
                        {s.label}
                      </span>
                      <span className="font-semibold text-[#1c1915]">
                        {formatTooltipValue(val, s.key)}
                      </span>
                    </div>
                  );
                })}
                {hoveredRow.tooltipFooter?.map((line, idx) => (
                  <div
                    key={idx}
                    className={`flex items-center justify-between gap-2 ${
                      idx === 0 ? 'mt-1 border-t border-[#ece3d1] pt-1 font-bold' : ''
                    } ${line.toneClass ?? 'text-[#1c1915]'}`}
                  >
                    <span className="font-sans text-[#645b4e]">{line.label}</span>
                    <span>{line.value}</span>
                  </div>
                ))}
              </div>
            </div>
          ) : null}
        </div>

        {/* X-Axis Tick Labels */}
        <div
          className="relative mt-1.5 mr-2 h-4 border-t border-[#d7c9ae]"
          style={{ marginLeft: `${trackLeftPx}px` }}
        >
          {ticks.map((tick, idx) => {
            const pct = ((tick - xMin) / span) * 100;
            return (
              <span
                key={idx}
                style={{ left: `${pct}%` }}
                className={`absolute top-1 font-mono text-[10px] text-[#645b4e] ${
                  idx === 0
                    ? 'translate-x-0'
                    : idx === ticks.length - 1
                      ? '-translate-x-full'
                      : '-translate-x-1/2'
                }`}
              >
                {formatAxisTick(tick)}
              </span>
            );
          })}
        </div>
      </div>

      {/* Optional Interactive Legend */}
      {showLegend ? (
        <div className="mt-3 flex flex-wrap items-center justify-center gap-2 text-[11px]">
          {series.map((s) => {
            const isSorted = activeSeriesKey === s.key;
            return onSelectSeries ? (
              <button
                key={s.key}
                type="button"
                onClick={() => onSelectSeries(s.key)}
                title={`Sort by ${s.label}`}
                className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 font-semibold transition ${
                  isSorted
                    ? 'border-[#1c1915] bg-[#1c1915] text-[#fffdf9] shadow-2xs'
                    : 'border-[#e6dcc8] bg-[#faf6ee] text-[#3b352c] hover:border-[#c8b288]'
                }`}
              >
                <span className="h-2.5 w-2.5 rounded-sm" style={{ backgroundColor: s.color }} />
                <span>{s.label}</span>
              </button>
            ) : (
              <span key={s.key} className="inline-flex items-center gap-1.5 text-[#3b352c]">
                <span className="h-2.5 w-2.5 rounded-sm" style={{ backgroundColor: s.color }} />
                <span>{s.label}</span>
              </span>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}
