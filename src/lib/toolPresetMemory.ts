export type ToolPresetPrimitive = string | number | boolean;
export type ToolPresetValues = Record<string, ToolPresetPrimitive>;

export const TOOL_PRESET_MEMORY_KEY = 'clipsafe-tool-presets';
export const MAX_STORED_TOOL_PRESETS = 60;

const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

interface StoredToolPresetEntry {
  toolId: string;
  updatedAt: number;
  values: Array<[string, ToolPresetPrimitive]>;
}

interface StoredToolPresetPayload {
  version: 1;
  entries: StoredToolPresetEntry[];
}

function isSafeKey(key: unknown): key is string {
  return (
    typeof key === 'string' &&
    key.length > 0 &&
    key.length <= 120 &&
    !FORBIDDEN_KEYS.has(key)
  );
}

function isValidPrimitive(value: unknown): value is ToolPresetPrimitive {
  if (typeof value === 'string' || typeof value === 'boolean') return true;
  if (typeof value === 'number') return Number.isFinite(value);
  return false;
}

function sanitizeEntries(
  raw: unknown,
): Array<[string, ToolPresetPrimitive]> {
  const clean = new Map<string, ToolPresetPrimitive>();

  if (Array.isArray(raw)) {
    for (const pair of raw) {
      if (!Array.isArray(pair) || pair.length !== 2) continue;
      const [key, val] = pair;
      if (isSafeKey(key) && isValidPrimitive(val)) {
        clean.set(key, val);
      }
    }
    return Array.from(clean.entries());
  }

  if (raw && typeof raw === 'object') {
    for (const [key, val] of Object.entries(raw)) {
      if (!isSafeKey(key) || !Object.hasOwn(raw, key)) continue;
      if (isValidPrimitive(val)) {
        clean.set(key, val);
      }
    }
  }

  return Array.from(clean.entries());
}

function readPresetMap(): Map<string, StoredToolPresetEntry> {
  const map = new Map<string, StoredToolPresetEntry>();
  if (typeof window === 'undefined' || !window.localStorage) {
    return map;
  }

  try {
    const raw = window.localStorage.getItem(TOOL_PRESET_MEMORY_KEY);
    if (!raw) return map;

    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return map;

    const record = parsed as Partial<StoredToolPresetPayload>;
    if (!Array.isArray(record.entries)) return map;

    for (const item of record.entries) {
      if (!item || typeof item !== 'object') continue;
      const candidate = item as Partial<StoredToolPresetEntry>;
      if (!isSafeKey(candidate.toolId)) continue;
      const sanitized = sanitizeEntries(candidate.values);
      if (sanitized.length === 0) continue;
      const updatedAt =
        typeof candidate.updatedAt === 'number' && Number.isFinite(candidate.updatedAt)
          ? candidate.updatedAt
          : 0;
      map.set(candidate.toolId, {
        toolId: candidate.toolId,
        updatedAt,
        values: sanitized,
      });
    }
  } catch {
    return new Map();
  }

  return map;
}

function writePresetMap(map: Map<string, StoredToolPresetEntry>): void {
  if (typeof window === 'undefined' || !window.localStorage) return;

  while (map.size > MAX_STORED_TOOL_PRESETS) {
    const oldestKey = map.keys().next().value;
    if (oldestKey === undefined) break;
    map.delete(oldestKey);
  }

  const payload: StoredToolPresetPayload = {
    version: 1,
    entries: Array.from(map.values()),
  };

  try {
    window.localStorage.setItem(TOOL_PRESET_MEMORY_KEY, JSON.stringify(payload));
  } catch {
    // Ignore storage quota or private-mode errors
  }
}

/**
 * Loads the last-saved validated parameter values for a standalone tool, or null if none exist.
 */
export function loadToolPreset(toolId: string): ToolPresetValues | null {
  if (!isSafeKey(toolId)) return null;
  const map = readPresetMap();
  const entry = map.get(toolId);
  if (!entry || entry.values.length === 0) return null;

  const validPairs: Array<[string, ToolPresetPrimitive]> = [];
  for (const [k, v] of entry.values) {
    if (isSafeKey(k) && isValidPrimitive(v)) {
      validPairs.push([k, v]);
    }
  }
  if (validPairs.length === 0) return null;
  return Object.fromEntries(validPairs);
}

/**
 * Saves validated primitive parameter values for a standalone tool with LRU eviction (max 60 tools).
 */
export function saveToolPreset(
  toolId: string,
  values: Record<string, unknown>,
): boolean {
  if (!isSafeKey(toolId)) return false;
  const sanitized = sanitizeEntries(values);
  if (sanitized.length === 0) return false;

  const map = readPresetMap();
  // Delete and re-insert to maintain LRU ordering (most recently used at the end)
  map.delete(toolId);
  map.set(toolId, {
    toolId,
    updatedAt: Date.now(),
    values: sanitized,
  });

  writePresetMap(map);
  return true;
}

/**
 * Removes saved settings for a specific standalone tool.
 */
export function clearToolPreset(toolId: string): void {
  if (!isSafeKey(toolId)) return;
  const map = readPresetMap();
  if (!map.delete(toolId)) return;
  writePresetMap(map);
}
