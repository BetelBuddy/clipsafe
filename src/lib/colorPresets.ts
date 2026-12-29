import type { FilterConfig } from '@/stores/editorStore';

export type ColorPresetId =
  | 'cinematic-warm'
  | 'cool-teal'
  | 'high-contrast-bw'
  | 'vintage-film'
  | 'crisp-daylight';

export interface ColorPresetFilterTemplate {
  type: string;
  label: string;
  params: Record<string, number | string | boolean>;
}

export interface ColorPreset {
  id: ColorPresetId;
  label: string;
  description: string;
  filters: readonly ColorPresetFilterTemplate[];
}

/**
 * Filter types managed by Quick Color Grading & Look Presets.
 * Replacing or resetting a color look only touches filters in this set,
 * leaving non-color effects (blur, fade-in/out, sharpen, denoise, etc.) intact.
 */
export const COLOR_LOOK_FILTER_TYPES: ReadonlySet<string> = new Set([
  'color-adjust',
  'brightness',
  'contrast',
  'saturation',
  'hue-shift',
  'sepia',
  'vintage',
  'grayscale',
  'black-white',
  'vignette',
]);

export const COLOR_PRESETS: readonly ColorPreset[] = [
  {
    id: 'cinematic-warm',
    label: 'Cinematic Warm',
    description: 'Warm golden highlights, rich contrast, subtle vignette',
    filters: [
      {
        type: 'color-adjust',
        label: 'Cinematic Warm (Color)',
        params: { brightness: 0.02, contrast: 1.16, saturation: 1.18 },
      },
      {
        type: 'hue-shift',
        label: 'Cinematic Warm (Tone)',
        params: { value: -10 },
      },
      {
        type: 'vignette',
        label: 'Cinematic Warm (Vignette)',
        params: { intensity: 0.35 },
      },
    ],
  },
  {
    id: 'cool-teal',
    label: 'Cool Teal',
    description: 'Crisp teal shadows with balanced filmic contrast',
    filters: [
      {
        type: 'color-adjust',
        label: 'Cool Teal (Color)',
        params: { brightness: -0.02, contrast: 1.12, saturation: 1.12 },
      },
      {
        type: 'hue-shift',
        label: 'Cool Teal (Tone)',
        params: { value: 18 },
      },
    ],
  },
  {
    id: 'high-contrast-bw',
    label: 'High Contrast B&W',
    description: 'Punchy monochrome grayscale with deep shadows',
    filters: [
      {
        type: 'grayscale',
        label: 'High Contrast B&W',
        params: {},
      },
      {
        type: 'color-adjust',
        label: 'High Contrast B&W (Contrast)',
        params: { brightness: 0.02, contrast: 1.35, saturation: 0 },
      },
    ],
  },
  {
    id: 'vintage-film',
    label: 'Vintage Film',
    description: 'Warm retro film curves with gentle edge vignette',
    filters: [
      {
        type: 'vintage',
        label: 'Vintage Film',
        params: {},
      },
      {
        type: 'vignette',
        label: 'Vintage Film (Vignette)',
        params: { intensity: 0.45 },
      },
    ],
  },
  {
    id: 'crisp-daylight',
    label: 'Crisp Daylight',
    description: 'Bright, clean exposure with vibrant natural saturation',
    filters: [
      {
        type: 'color-adjust',
        label: 'Crisp Daylight',
        params: { brightness: 0.06, contrast: 1.1, saturation: 1.2 },
      },
    ],
  },
] as const;

const COLOR_PRESET_MAP = new Map<string, ColorPreset>(
  COLOR_PRESETS.map((preset) => [preset.id, preset]),
);

export function getColorPresetById(presetId: string): ColorPreset | undefined {
  return COLOR_PRESET_MAP.get(presetId);
}

export function isColorLookFilter(filter: Pick<FilterConfig, 'type'>): boolean {
  return COLOR_LOOK_FILTER_TYPES.has(filter.type);
}

function createFilterId(presetId: string, index: number): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `color-${presetId}-${index}-${Date.now()}`;
}

export function buildFiltersFromColorPreset(preset: ColorPreset): FilterConfig[] {
  return preset.filters.map((tpl, idx) => ({
    id: createFilterId(preset.id, idx),
    type: tpl.type,
    label: tpl.label,
    params: { ...tpl.params },
  }));
}

function paramsMatch(
  actual: Record<string, number | string | boolean>,
  expected: Record<string, number | string | boolean>,
): boolean {
  const expectedEntries = Object.entries(expected);
  for (const [key, val] of expectedEntries) {
    if (!Object.hasOwn(actual, key)) return false;
    const actualVal = Object.getOwnPropertyDescriptor(actual, key)?.value;
    if (actualVal !== val) return false;
  }
  return true;
}

/**
 * Detect whether a clip's active color-look filters match one of the built-in presets.
 */
export function detectActiveColorPresetId(filters: readonly FilterConfig[]): ColorPresetId | null {
  const colorFilters = filters.filter(isColorLookFilter);
  if (colorFilters.length === 0) return null;

  for (const preset of COLOR_PRESETS) {
    if (colorFilters.length !== preset.filters.length) continue;
    let allMatch = true;
    for (let i = 0; i < preset.filters.length; i++) {
      const actual = colorFilters[i];
      const expected = preset.filters[i];
      if (actual.type !== expected.type || !paramsMatch(actual.params, expected.params)) {
        allMatch = false;
        break;
      }
    }
    if (allMatch) return preset.id;
  }
  return null;
}
