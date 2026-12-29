import { useCallback, useSyncExternalStore } from 'react';

export const FAVORITE_TOOLS_STORAGE_KEY = 'clipsafe-favorite-tools';
const FAVORITE_TOOLS_EVENT = 'clipsafe:favorite-tools-changed';

const EMPTY_IDS: string[] = [];
let cachedRaw: string | null | undefined;
let cachedIds: string[] = EMPTY_IDS;

function readRawStorage(): string | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    return window.localStorage.getItem(FAVORITE_TOOLS_STORAGE_KEY);
  } catch {
    return null;
  }
}

function parseFavoriteIds(raw: string | null): string[] {
  if (!raw) return EMPTY_IDS;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return EMPTY_IDS;
    const seen = new Set<string>();
    const valid: string[] = [];
    for (const item of parsed) {
      if (typeof item === 'string' && item.trim().length > 0 && !seen.has(item)) {
        seen.add(item);
        valid.push(item);
      }
    }
    return valid.length > 0 ? valid : EMPTY_IDS;
  } catch {
    return EMPTY_IDS;
  }
}

function getCachedFavoriteIds(): string[] {
  const raw = readRawStorage();
  if (raw === cachedRaw) {
    return cachedIds;
  }
  cachedRaw = raw;
  cachedIds = parseFavoriteIds(raw);
  return cachedIds;
}

export function getFavoriteToolIds(): string[] {
  return [...getCachedFavoriteIds()];
}

export function isFavoriteTool(toolId: string): boolean {
  return getCachedFavoriteIds().includes(toolId);
}

function writeFavoriteIds(ids: string[]): string[] {
  const unique = Array.from(new Set(ids.filter((id) => typeof id === 'string' && id.trim().length > 0)));
  const serialized = JSON.stringify(unique);
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(FAVORITE_TOOLS_STORAGE_KEY, serialized);
    }
  } catch {
    // Ignore storage quota or private-mode errors
  }
  cachedRaw = serialized;
  cachedIds = unique.length > 0 ? unique : EMPTY_IDS;
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(FAVORITE_TOOLS_EVENT));
  }
  return [...cachedIds];
}

export function toggleFavoriteTool(toolId: string): string[] {
  if (!toolId || typeof toolId !== 'string') return getFavoriteToolIds();
  const current = getCachedFavoriteIds();
  const next = current.includes(toolId)
    ? current.filter((id) => id !== toolId)
    : [...current, toolId];
  return writeFavoriteIds(next);
}

function subscribe(callback: () => void): () => void {
  if (typeof window === 'undefined') return () => {};
  const onCustom = () => callback();
  const onStorage = (e: StorageEvent) => {
    if (e.key === null || e.key === FAVORITE_TOOLS_STORAGE_KEY) {
      callback();
    }
  };
  window.addEventListener(FAVORITE_TOOLS_EVENT, onCustom);
  window.addEventListener('storage', onStorage);
  return () => {
    window.removeEventListener(FAVORITE_TOOLS_EVENT, onCustom);
    window.removeEventListener('storage', onStorage);
  };
}

export function useFavoriteTools() {
  const favoriteIds = useSyncExternalStore(
    subscribe,
    getCachedFavoriteIds,
    () => EMPTY_IDS,
  );

  const toggleFavorite = useCallback((toolId: string) => {
    toggleFavoriteTool(toolId);
  }, []);

  const isFavorite = useCallback(
    (toolId: string) => favoriteIds.includes(toolId),
    [favoriteIds],
  );

  return { favoriteIds, toggleFavorite, isFavorite };
}
