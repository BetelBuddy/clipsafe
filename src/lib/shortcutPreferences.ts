import { useCallback, useEffect, useState } from 'react';

const STORAGE_KEY = 'clipsafe-single-char-shortcuts';
const CHANGE_EVENT = 'clipsafe:shortcut-pref-change';

export function getSingleCharShortcutsEnabled(): boolean {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return true;
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw === 'false') return false;
    return true;
  } catch {
    return true;
  }
}

export function setSingleCharShortcutsEnabled(enabled: boolean): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(STORAGE_KEY, String(enabled));
    }
  } catch {
    // Ignore storage quota or private-mode errors
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent<boolean>(CHANGE_EVENT, { detail: enabled }));
  }
}

export function useSingleCharShortcutsPreference(): [boolean, (enabled: boolean) => void] {
  const [enabled, setEnabledState] = useState<boolean>(getSingleCharShortcutsEnabled);

  useEffect(() => {
    const onCustomChange = (e: Event) => {
      const detail = (e as CustomEvent<boolean>).detail;
      if (typeof detail === 'boolean') {
        setEnabledState(detail);
      } else {
        setEnabledState(getSingleCharShortcutsEnabled());
      }
    };
    const onStorage = (e: StorageEvent) => {
      if (e.key === STORAGE_KEY) {
        setEnabledState(getSingleCharShortcutsEnabled());
      }
    };
    window.addEventListener(CHANGE_EVENT, onCustomChange);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener(CHANGE_EVENT, onCustomChange);
      window.removeEventListener('storage', onStorage);
    };
  }, []);

  const update = useCallback((next: boolean) => {
    setEnabledState(next);
    setSingleCharShortcutsEnabled(next);
  }, []);

  return [enabled, update];
}
