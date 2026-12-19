"use client";

import { useCallback, useSyncExternalStore } from "react";

/** Browser-only persistence. Saved items are per browser and are not synced across devices. */
export const STORAGE_KEYS = {
  wishlist: "gizmatch:wishlist",
  compare: "gizmatch:compare",
  searchHistory: "gizmatch:search-history",
  location: "gizmatch:location",
  theme: "gizmatch:theme",
} as const;

export const COMPARE_LIMIT = 3;
const EVENT = "gizmatch:storage";

export function readJSON<T>(key: string, fallback: T): T {
  if (typeof window === "undefined") return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    if (raw === null) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function writeJSON<T>(key: string, value: T): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
    window.dispatchEvent(new CustomEvent(EVENT, { detail: key }));
  } catch {
    /* storage full or disabled: fail silently, the UI still works for this session */
  }
}

function subscribe(callback: () => void) {
  const onStorage = () => callback();
  window.addEventListener(EVENT, onStorage);
  window.addEventListener("storage", onStorage);
  return () => {
    window.removeEventListener(EVENT, onStorage);
    window.removeEventListener("storage", onStorage);
  };
}

/** Subscribes a component to a localStorage JSON value. Server render uses the fallback. */
export function useStoredValue<T>(key: string, fallback: T): T {
  const getSnapshot = useCallback(() => window.localStorage.getItem(key) ?? "", [key]);
  const raw = useSyncExternalStore(subscribe, getSnapshot, () => "");
  if (raw === "") return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function useWishlist() {
  const ids = useStoredValue<string[]>(STORAGE_KEYS.wishlist, []);
  const toggle = (id: string) => {
    const current = readJSON<string[]>(STORAGE_KEYS.wishlist, []);
    const next = current.includes(id) ? current.filter((x) => x !== id) : [...current, id];
    writeJSON(STORAGE_KEYS.wishlist, next);
  };
  return { ids, has: (id: string) => ids.includes(id), toggle };
}

export function useCompare() {
  const ids = useStoredValue<string[]>(STORAGE_KEYS.compare, []);
  const toggle = (id: string): { ok: boolean; message?: string } => {
    const current = readJSON<string[]>(STORAGE_KEYS.compare, []);
    if (current.includes(id)) {
      writeJSON(STORAGE_KEYS.compare, current.filter((x) => x !== id));
      return { ok: true };
    }
    if (current.length >= COMPARE_LIMIT) {
      return { ok: false, message: `You can compare up to ${COMPARE_LIMIT} products. Remove one first.` };
    }
    writeJSON(STORAGE_KEYS.compare, [...current, id]);
    return { ok: true };
  };
  const replace = (oldId: string, newId: string) => {
    const current = readJSON<string[]>(STORAGE_KEYS.compare, []);
    const next = current.map((x) => (x === oldId ? newId : x)).filter((x, i, arr) => arr.indexOf(x) === i);
    writeJSON(STORAGE_KEYS.compare, next);
  };
  const remove = (id: string) => {
    writeJSON(STORAGE_KEYS.compare, readJSON<string[]>(STORAGE_KEYS.compare, []).filter((x) => x !== id));
  };
  const clear = () => writeJSON(STORAGE_KEYS.compare, []);
  return { ids, has: (id: string) => ids.includes(id), toggle, replace, remove, clear };
}

export interface StoredLocation {
  cityId: string;
  pin: string;
}

export function useLocation() {
  const stored = useStoredValue<StoredLocation | null>(STORAGE_KEYS.location, null);
  const save = (value: StoredLocation) => writeJSON(STORAGE_KEYS.location, value);
  return { location: stored, save };
}

export const SEARCH_HISTORY_LIMIT = 8;

export function addSearchHistory(term: string): void {
  const t = term.trim();
  if (!t) return;
  const current = readJSON<string[]>(STORAGE_KEYS.searchHistory, []);
  const next = [t, ...current.filter((x) => x.toLowerCase() !== t.toLowerCase())].slice(0, SEARCH_HISTORY_LIMIT);
  writeJSON(STORAGE_KEYS.searchHistory, next);
}

export function clearSearchHistory(): void {
  writeJSON(STORAGE_KEYS.searchHistory, []);
}

export function useSearchHistory() {
  return useStoredValue<string[]>(STORAGE_KEYS.searchHistory, []);
}
