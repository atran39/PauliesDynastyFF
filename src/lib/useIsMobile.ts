'use client';

import { useSyncExternalStore } from 'react';

const MOBILE_QUERY = '(max-width: 639px)';

let sharedMql: MediaQueryList | null = null;

function getMediaQueryList(): MediaQueryList | null {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return null;
  }
  if (!sharedMql) {
    sharedMql = window.matchMedia(MOBILE_QUERY);
  }
  return sharedMql;
}

function subscribe(callback: () => void): () => void {
  const mql = getMediaQueryList();
  if (!mql) return () => {};
  mql.addEventListener('change', callback);
  return () => mql.removeEventListener('change', callback);
}

function getSnapshot(): boolean {
  return getMediaQueryList()?.matches ?? false;
}

function getServerSnapshot(): boolean {
  return false;
}

/**
 * SSR-safe hook that subscribes to a single shared matchMedia listener
 * for narrow (<640px) viewports so charts can tighten margins, axis widths,
 * and labels on mobile without causing hydration mismatches.
 */
export function useIsMobile(): boolean {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}

export function truncateChartLabel(value: string, maxLen: number): string {
  if (value.length <= maxLen) return value;
  return `${value.slice(0, Math.max(1, maxLen - 1))}…`;
}
