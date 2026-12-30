/**
 * Pro NLE Keyboard Shortcut Profiles & Safe Persistence Helpers.
 *
 * Zero React/DOM dependencies — CodeQL-clean `ReadonlyMap` + `Object.freeze`
 * design with safe `localStorage` fallback.
 */

export type NleKeymapProfileId = 'clipsafe' | 'premiere' | 'resolve' | 'fcp';

export interface NleKeymapBinding {
  readonly action: string;
  readonly keys: readonly string[];
}

export interface NleKeymapProfile {
  readonly id: NleKeymapProfileId;
  readonly name: string;
  readonly shortName: string;
  readonly description: string;
  readonly summary: string;
  readonly bindings: readonly NleKeymapBinding[];
}

export const NLE_KEYMAP_STORAGE_KEY = 'clipsafe-nle-keymap-profile';

function freezeBindings(bindings: readonly NleKeymapBinding[]): readonly NleKeymapBinding[] {
  return Object.freeze(
    bindings.map((binding) =>
      Object.freeze({
        action: binding.action,
        keys: Object.freeze([...binding.keys]),
      }),
    ),
  );
}

const CLIPSAFE_PROFILE: NleKeymapProfile = Object.freeze({
  id: 'clipsafe',
  name: 'ClipSafe Default',
  shortName: 'ClipSafe',
  description: 'Balanced browser NLE layout combining classic trim tools with J/K/L shuttle.',
  summary: 'V Select · B Blade · R Ripple · N Roll · Y Slip · U Slide · J/K/L Shuttle · I/O Mark',
  bindings: freezeBindings([
    { action: 'Select Tool', keys: ['V'] },
    { action: 'Blade / Razor Tool', keys: ['B'] },
    { action: 'Ripple Edit Tool', keys: ['R'] },
    { action: 'Roll Edit Tool', keys: ['N'] },
    { action: 'Slip Tool', keys: ['Y'] },
    { action: 'Slide Tool', keys: ['U'] },
    { action: 'Shuttle Reverse / Pause / Forward', keys: ['J', 'K', 'L'] },
    { action: 'Mark In / Mark Out', keys: ['I', 'O'] },
  ]),
});

const PREMIERE_PROFILE: NleKeymapProfile = Object.freeze({
  id: 'premiere',
  name: 'Premiere Pro',
  shortName: 'Premiere',
  description: 'Adobe Premiere Pro layout with C for Razor and B for Ripple Edit.',
  summary: 'V Select · C Razor · B Ripple · N Rolling · Y Slip · U Slide · J/K/L Shuttle · I/O Mark',
  bindings: freezeBindings([
    { action: 'Selection Tool', keys: ['V'] },
    { action: 'Razor Tool', keys: ['C'] },
    { action: 'Ripple Edit Tool', keys: ['B'] },
    { action: 'Rolling Edit Tool', keys: ['N'] },
    { action: 'Slip Tool', keys: ['Y'] },
    { action: 'Slide Tool', keys: ['U'] },
    { action: 'Shuttle Reverse / Stop / Forward', keys: ['J', 'K', 'L'] },
    { action: 'Mark In / Mark Out', keys: ['I', 'O'] },
  ]),
});

const RESOLVE_PROFILE: NleKeymapProfile = Object.freeze({
  id: 'resolve',
  name: 'DaVinci Resolve',
  shortName: 'Resolve',
  description: 'Blackmagic DaVinci Resolve Edit Page layout with A Select, B Blade, T Trim, and Ctrl+B Split.',
  summary: 'A Select · B Blade · T Trim Edit · Ctrl+B Split · J/K/L Shuttle · I/O Mark',
  bindings: freezeBindings([
    { action: 'Selection Mode', keys: ['A'] },
    { action: 'Blade Edit Mode', keys: ['B'] },
    { action: 'Trim Edit Mode', keys: ['T'] },
    { action: 'Split Clip at Playhead', keys: ['Ctrl+B'] },
    { action: 'Shuttle Reverse / Stop / Forward', keys: ['J', 'K', 'L'] },
    { action: 'Mark In / Mark Out', keys: ['I', 'O'] },
  ]),
});

const FCP_PROFILE: NleKeymapProfile = Object.freeze({
  id: 'fcp',
  name: 'Final Cut Pro',
  shortName: 'Final Cut',
  description: 'Apple Final Cut Pro magnetic timeline layout with A Select, B Blade, T Trim, P Position, and R Range.',
  summary: 'A Select · B Blade · T Trim · P Position · R Range · J/K/L Shuttle · I/O Mark',
  bindings: freezeBindings([
    { action: 'Select Tool', keys: ['A'] },
    { action: 'Blade Tool', keys: ['B'] },
    { action: 'Trim Tool', keys: ['T'] },
    { action: 'Position Tool', keys: ['P'] },
    { action: 'Range Selection Tool', keys: ['R'] },
    { action: 'Shuttle Reverse / Pause / Forward', keys: ['J', 'K', 'L'] },
    { action: 'Mark In / Mark Out', keys: ['I', 'O'] },
  ]),
});

export const NLE_KEYMAP_PROFILES: readonly NleKeymapProfile[] = Object.freeze([
  CLIPSAFE_PROFILE,
  PREMIERE_PROFILE,
  RESOLVE_PROFILE,
  FCP_PROFILE,
]);

export const NLE_KEYMAP_PROFILE_MAP: ReadonlyMap<NleKeymapProfileId, NleKeymapProfile> = new Map<
  NleKeymapProfileId,
  NleKeymapProfile
>(NLE_KEYMAP_PROFILES.map((profile) => [profile.id, profile]));

/**
 * Return the matching NLE keymap profile or fall back safely to ClipSafe Default.
 */
export function getNleKeymapProfile(id: string): NleKeymapProfile {
  return NLE_KEYMAP_PROFILE_MAP.get(id as NleKeymapProfileId) ?? CLIPSAFE_PROFILE;
}

/**
 * Safely load the persisted NLE keymap profile ID from `localStorage`.
 */
export function loadNleKeymapProfileId(): NleKeymapProfileId {
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return 'clipsafe';
    }
    const stored = window.localStorage.getItem(NLE_KEYMAP_STORAGE_KEY);
    if (stored && NLE_KEYMAP_PROFILE_MAP.has(stored as NleKeymapProfileId)) {
      return stored as NleKeymapProfileId;
    }
  } catch {
    // Storage unavailable (private mode / sandbox / quota) — fall back safely
  }
  return 'clipsafe';
}

/**
 * Safely persist the chosen NLE keymap profile ID to `localStorage`.
 */
export function saveNleKeymapProfileId(id: NleKeymapProfileId): NleKeymapProfileId {
  const normalized = getNleKeymapProfile(id).id;
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(NLE_KEYMAP_STORAGE_KEY, normalized);
    }
  } catch {
    // Ignore storage write errors
  }
  return normalized;
}
