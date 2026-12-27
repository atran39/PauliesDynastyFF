'use client';

import { useCallback, useMemo, useSyncExternalStore } from 'react';

const STORAGE_PREFIX = 'paulies_ff:v1:';
const listenersByKey = new Map<string, Set<() => void>>();

function subscribeKey(fullKey: string, listener: () => void): () => void {
  let set = listenersByKey.get(fullKey);
  if (!set) {
    set = new Set();
    listenersByKey.set(fullKey, set);
  }
  set.add(listener);

  const onStorage = (e: StorageEvent) => {
    if (e.key === fullKey || e.key === null) listener();
  };
  if (typeof window !== 'undefined') {
    window.addEventListener('storage', onStorage);
  }

  return () => {
    set?.delete(listener);
    if (set && set.size === 0) listenersByKey.delete(fullKey);
    if (typeof window !== 'undefined') {
      window.removeEventListener('storage', onStorage);
    }
  };
}

function notifyKey(fullKey: string): void {
  const set = listenersByKey.get(fullKey);
  if (!set) return;
  for (const listener of set) listener();
}

function readRawStorage(fullKey: string): string | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage.getItem(fullKey);
  } catch {
    return null;
  }
}

function writeRawStorage(fullKey: string, value: string): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(fullKey, value);
    notifyKey(fullKey);
  } catch {
    // Ignore private-mode / quota errors gracefully
  }
}

/**
 * Hydration-safe, zero-effect persisted UI state backed by `localStorage`.
 * Uses `useSyncExternalStore` so SSR and initial hydration always match
 * `defaultValue` while client navigation restores saved selections immediately,
 * without touching HTTP cookies (keeping server/CDN caching 100% intact).
 */
export function usePersistedState<T>(
  key: string,
  defaultValue: T,
  validate?: (candidate: unknown) => candidate is T
): [T, (next: T | ((prev: T) => T)) => void] {
  const fullKey = `${STORAGE_PREFIX}${key}`;

  const raw = useSyncExternalStore(
    useCallback((onStoreChange) => subscribeKey(fullKey, onStoreChange), [fullKey]),
    useCallback(() => readRawStorage(fullKey), [fullKey]),
    () => null
  );

  const value = useMemo<T>(() => {
    if (raw === null) return defaultValue;
    try {
      const parsed: unknown = JSON.parse(raw);
      if (validate) {
        return validate(parsed) ? parsed : defaultValue;
      }
      return parsed as T;
    } catch {
      return defaultValue;
    }
  }, [raw, defaultValue, validate]);

  const setValue = useCallback(
    (next: T | ((prev: T) => T)) => {
      const resolved =
        typeof next === 'function' ? (next as (prev: T) => T)(value) : next;
      writeRawStorage(fullKey, JSON.stringify(resolved));
    },
    [fullKey, value]
  );

  return [value, setValue];
}

/**
 * Persisted `Set<string>` helper for line-chart team filter bars
 * (`selectedOwners` / solo highlight / Clear / All).
 */
export function usePersistedOwnerSet(
  key: string,
  validOwners: string[]
): [Set<string>, (next: Set<string> | ((prev: Set<string>) => Set<string>)) => void] {
  const fullKey = `${STORAGE_PREFIX}${key}`;

  const raw = useSyncExternalStore(
    useCallback((onStoreChange) => subscribeKey(fullKey, onStoreChange), [fullKey]),
    useCallback(() => readRawStorage(fullKey), [fullKey]),
    () => null
  );

  const value = useMemo<Set<string>>(() => {
    if (raw === null) return new Set(validOwners);
    try {
      const parsed: unknown = JSON.parse(raw);
      if (!Array.isArray(parsed)) return new Set(validOwners);
      const validSet = new Set(validOwners);
      return new Set(
        parsed.filter((item): item is string => typeof item === 'string' && validSet.has(item))
      );
    } catch {
      return new Set(validOwners);
    }
  }, [raw, validOwners]);

  const setValue = useCallback(
    (next: Set<string> | ((prev: Set<string>) => Set<string>)) => {
      const resolved =
        typeof next === 'function' ? (next as (prev: Set<string>) => Set<string>)(value) : next;
      writeRawStorage(fullKey, JSON.stringify([...resolved]));
    },
    [fullKey, value]
  );

  return [value, setValue];
}
