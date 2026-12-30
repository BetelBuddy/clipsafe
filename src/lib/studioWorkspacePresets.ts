/**
 * Pro-NLE Studio Workspace presets & safe localStorage persistence.
 *
 * Uses CodeQL-clean `Map` lookups and explicit JSON schema validation.
 */

export type StudioWorkspacePresetId = 'edit' | 'assembly' | 'color' | 'audio';

export interface StudioWorkspacePresetConfig {
  id: StudioWorkspacePresetId;
  label: string;
  description: string;
  /** Upper studio row percentage (0..100). */
  upperSize: number;
  /** Bottom timeline dock percentage (0..100). */
  timelineSize: number;
  /** Left Media Bin / Browser percentage (0..100). */
  leftSize: number;
  /** Center Program / Source Monitor percentage (0..100). */
  centerSize: number;
  /** Right Inspector / Properties percentage (0..100). */
  rightSize: number;
  leftCollapsed: boolean;
  rightCollapsed: boolean;
}

export const STUDIO_WORKSPACE_PRESETS: readonly StudioWorkspacePresetConfig[] = [
  {
    id: 'edit',
    label: 'Edit',
    description: 'Balanced 3-column studio workspace with multi-track timeline',
    upperSize: 64,
    timelineSize: 36,
    leftSize: 22,
    centerSize: 52,
    rightSize: 26,
    leftCollapsed: false,
    rightCollapsed: false,
  },
  {
    id: 'assembly',
    label: 'Assembly',
    description: 'Wide Media Bin & Monitor with Timeline; Inspector collapsed',
    upperSize: 64,
    timelineSize: 36,
    leftSize: 34,
    centerSize: 66,
    rightSize: 0,
    leftCollapsed: false,
    rightCollapsed: true,
  },
  {
    id: 'color',
    label: 'Color',
    description: 'Expanded Monitor & Inspector with compact Timeline; Media Bin collapsed',
    upperSize: 74,
    timelineSize: 26,
    leftSize: 0,
    centerSize: 66,
    rightSize: 34,
    leftCollapsed: true,
    rightCollapsed: false,
  },
  {
    id: 'audio',
    label: 'Audio',
    description: 'Expanded Timeline for multi-track audio mixing with compact Monitor',
    upperSize: 44,
    timelineSize: 56,
    leftSize: 18,
    centerSize: 56,
    rightSize: 26,
    leftCollapsed: false,
    rightCollapsed: false,
  },
] as const;

const PRESET_MAP = new Map<StudioWorkspacePresetId, StudioWorkspacePresetConfig>(
  STUDIO_WORKSPACE_PRESETS.map((preset) => [preset.id, preset]),
);

export const DEFAULT_STUDIO_PRESET_ID: StudioWorkspacePresetId = 'edit';

export function isStudioWorkspacePresetId(value: unknown): value is StudioWorkspacePresetId {
  return typeof value === 'string' && PRESET_MAP.has(value as StudioWorkspacePresetId);
}

export function getStudioWorkspacePreset(id: StudioWorkspacePresetId): StudioWorkspacePresetConfig {
  return PRESET_MAP.get(id) ?? STUDIO_WORKSPACE_PRESETS[0];
}

export interface PersistedStudioWorkspaceState {
  presetId: StudioWorkspacePresetId;
  leftCollapsed: boolean;
  rightCollapsed: boolean;
}

export const STUDIO_WORKSPACE_STORAGE_KEY = 'clipsafe_studio_workspace_v1';

export function getDefaultStudioWorkspaceState(): PersistedStudioWorkspaceState {
  const preset = getStudioWorkspacePreset(DEFAULT_STUDIO_PRESET_ID);
  return {
    presetId: preset.id,
    leftCollapsed: preset.leftCollapsed,
    rightCollapsed: preset.rightCollapsed,
  };
}

export function loadStudioWorkspaceState(): PersistedStudioWorkspaceState {
  try {
    const raw = localStorage.getItem(STUDIO_WORKSPACE_STORAGE_KEY);
    if (!raw) return getDefaultStudioWorkspaceState();
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return getDefaultStudioWorkspaceState();
    }
    const record = parsed as Record<string, unknown>;
    const presetId = isStudioWorkspacePresetId(record.presetId)
      ? record.presetId
      : DEFAULT_STUDIO_PRESET_ID;
    const preset = getStudioWorkspacePreset(presetId);
    return {
      presetId,
      leftCollapsed:
        typeof record.leftCollapsed === 'boolean' ? record.leftCollapsed : preset.leftCollapsed,
      rightCollapsed:
        typeof record.rightCollapsed === 'boolean' ? record.rightCollapsed : preset.rightCollapsed,
    };
  } catch {
    return getDefaultStudioWorkspaceState();
  }
}

export function saveStudioWorkspaceState(state: PersistedStudioWorkspaceState): void {
  try {
    const payload: PersistedStudioWorkspaceState = {
      presetId: isStudioWorkspacePresetId(state.presetId)
        ? state.presetId
        : DEFAULT_STUDIO_PRESET_ID,
      leftCollapsed: Boolean(state.leftCollapsed),
      rightCollapsed: Boolean(state.rightCollapsed),
    };
    localStorage.setItem(STUDIO_WORKSPACE_STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // Ignore storage quota or private-mode errors
  }
}
