/**
 * Pure, zero-dependency Color Grade LUT/Look Preset Library & Split-Screen
 * Before/After Comparison Engine.
 *
 * Provides deeply frozen curated color look presets (`neutral-rec709`,
 * `cinema-teal-orange`, `documentary-natural`, `noir-monochrome`),
 * CodeQL-clean `ReadonlyMap` lookup, finite-safe intensity interpolation,
 * deterministic CSS filter generation, and vertical/horizontal CSS `inset(...)`
 * split-screen clip-path math.
 */

export type ColorLookPresetId =
  | 'neutral-rec709'
  | 'cinema-teal-orange'
  | 'documentary-natural'
  | 'noir-monochrome';

export type SplitScreenOrientation = 'vertical' | 'horizontal';

export interface ColorLookPreset {
  readonly id: ColorLookPresetId;
  readonly label: string;
  readonly shortLabel: string;
  readonly description: string;
  readonly brightness: number;
  readonly contrast: number;
  readonly saturate: number;
  readonly sepia: number;
  readonly hueRotateDeg: number;
}

export interface SplitScreenClipPaths {
  readonly beforeClipPath: string;
  readonly afterClipPath: string;
  readonly dividerPercent: number;
  readonly orientation: SplitScreenOrientation;
}

const NEUTRAL_BRIGHTNESS = 1;
const NEUTRAL_CONTRAST = 1;
const NEUTRAL_SATURATE = 1;
const NEUTRAL_SEPIA = 0;
const NEUTRAL_HUE_ROTATE_DEG = 0;

const NEUTRAL_REC709_PRESET: ColorLookPreset = Object.freeze({
  id: 'neutral-rec709',
  label: 'Rec.709 Neutral',
  shortLabel: 'Rec.709',
  description: 'Broadcast-standard Rec.709 neutral reference grade with zero tonal shift.',
  brightness: NEUTRAL_BRIGHTNESS,
  contrast: NEUTRAL_CONTRAST,
  saturate: NEUTRAL_SATURATE,
  sepia: NEUTRAL_SEPIA,
  hueRotateDeg: NEUTRAL_HUE_ROTATE_DEG,
});

const CINEMA_TEAL_ORANGE_PRESET: ColorLookPreset = Object.freeze({
  id: 'cinema-teal-orange',
  label: 'Cinema Teal & Orange',
  shortLabel: 'Teal & Orange',
  description: 'Theatrical warm skin-tone highlights balanced against cool teal shadows.',
  brightness: 1.02,
  contrast: 1.14,
  saturate: 1.18,
  sepia: 0.12,
  hueRotateDeg: -6,
});

const DOCUMENTARY_NATURAL_PRESET: ColorLookPreset = Object.freeze({
  id: 'documentary-natural',
  label: 'Documentary Natural',
  shortLabel: 'Documentary',
  description: 'Subtle organic contrast with restrained saturation for natural interview skin tones.',
  brightness: 1.03,
  contrast: 1.06,
  saturate: 0.92,
  sepia: 0.06,
  hueRotateDeg: 2,
});

const NOIR_MONOCHROME_PRESET: ColorLookPreset = Object.freeze({
  id: 'noir-monochrome',
  label: 'Noir Monochrome',
  shortLabel: 'Noir B&W',
  description: 'High-contrast monochrome film look with crisp shadows and subtle silver-gelatin tone.',
  brightness: 0.96,
  contrast: 1.28,
  saturate: 0,
  sepia: 0.08,
  hueRotateDeg: 0,
});

/** Frozen list of all 4 curated Pro-NLE color look presets. */
export const COLOR_LOOK_PRESETS: readonly ColorLookPreset[] = Object.freeze([
  NEUTRAL_REC709_PRESET,
  CINEMA_TEAL_ORANGE_PRESET,
  DOCUMENTARY_NATURAL_PRESET,
  NOIR_MONOCHROME_PRESET,
]);

/** CodeQL-clean ReadonlyMap lookup by look preset ID (zero dynamic bracket indexing). */
export const COLOR_LOOK_PRESET_MAP: ReadonlyMap<ColorLookPresetId, ColorLookPreset> = new Map(
  COLOR_LOOK_PRESETS.map((preset) => [preset.id, preset]),
);

function clampUnit(value: number, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return fallback;
  }
  const clamped = Math.max(0, Math.min(1, value));
  return Object.is(clamped, -0) ? 0 : clamped;
}

function finiteOr(value: number, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return fallback;
  }
  return value;
}

function roundTo(value: number, decimals: number): number {
  const factor = Math.pow(10, decimals);
  const rounded = Math.round(value * factor) / factor;
  return Object.is(rounded, -0) ? 0 : rounded;
}

function formatFixed(value: number, decimals: number): string {
  const rounded = roundTo(value, decimals);
  return rounded.toFixed(decimals);
}

/**
 * Resolves a color look preset by ID using `COLOR_LOOK_PRESET_MAP`,
 * safely falling back to `'neutral-rec709'` for unknown or empty IDs.
 */
export function getColorLookPreset(id: string | null | undefined): ColorLookPreset {
  if (typeof id !== 'string') {
    return NEUTRAL_REC709_PRESET;
  }
  return COLOR_LOOK_PRESET_MAP.get(id as ColorLookPresetId) ?? NEUTRAL_REC709_PRESET;
}

/**
 * Linearly blends a color look preset from Rec.709 neutral by `intensity` clamped to `[0, 1]`.
 * Non-finite intensities safely fall back to `0` (neutral).
 */
export function interpolateColorLook(
  preset: ColorLookPreset,
  intensity: number,
): ColorLookPreset {
  const t = clampUnit(intensity, 0);
  const targetBrightness = finiteOr(preset.brightness, NEUTRAL_BRIGHTNESS);
  const targetContrast = finiteOr(preset.contrast, NEUTRAL_CONTRAST);
  const targetSaturate = finiteOr(preset.saturate, NEUTRAL_SATURATE);
  const targetSepia = finiteOr(preset.sepia, NEUTRAL_SEPIA);
  const targetHue = finiteOr(preset.hueRotateDeg, NEUTRAL_HUE_ROTATE_DEG);

  return Object.freeze({
    id: preset.id,
    label: preset.label,
    shortLabel: preset.shortLabel,
    description: preset.description,
    brightness: roundTo(NEUTRAL_BRIGHTNESS + (targetBrightness - NEUTRAL_BRIGHTNESS) * t, 3),
    contrast: roundTo(NEUTRAL_CONTRAST + (targetContrast - NEUTRAL_CONTRAST) * t, 3),
    saturate: roundTo(NEUTRAL_SATURATE + (targetSaturate - NEUTRAL_SATURATE) * t, 3),
    sepia: roundTo(NEUTRAL_SEPIA + (targetSepia - NEUTRAL_SEPIA) * t, 3),
    hueRotateDeg: roundTo(
      NEUTRAL_HUE_ROTATE_DEG + (targetHue - NEUTRAL_HUE_ROTATE_DEG) * t,
      2,
    ),
  });
}

/**
 * Builds a deterministic CSS `filter` string from a look preset and optional intensity `[0, 1]`.
 */
export function buildCssFilterFromLook(
  preset: ColorLookPreset,
  intensity = 1,
): string {
  const blended = interpolateColorLook(preset, intensity);
  return [
    `brightness(${formatFixed(blended.brightness, 2)})`,
    `contrast(${formatFixed(blended.contrast, 2)})`,
    `saturate(${formatFixed(blended.saturate, 2)})`,
    `sepia(${formatFixed(blended.sepia, 2)})`,
    `hue-rotate(${formatFixed(blended.hueRotateDeg, 1)}deg)`,
  ].join(' ');
}

/**
 * Computes CSS `inset(...)` clip paths for a split-screen Before/After comparison overlay.
 * `splitRatio` is clamped to `[0, 1]` (non-finite values safely default to `0.5`).
 */
export function computeSplitScreenClipPaths(
  splitRatio: number,
  orientation: SplitScreenOrientation = 'vertical',
): SplitScreenClipPaths {
  const clamped = clampUnit(splitRatio, 0.5);
  const dividerPercent = roundTo(clamped * 100, 1);
  const remainingPercent = roundTo(100 - dividerPercent, 1);
  const safeOrientation: SplitScreenOrientation =
    orientation === 'horizontal' ? 'horizontal' : 'vertical';

  const beforeClipPath =
    safeOrientation === 'horizontal'
      ? `inset(0% 0% ${remainingPercent}% 0%)`
      : `inset(0% ${remainingPercent}% 0% 0%)`;
  const afterClipPath =
    safeOrientation === 'horizontal'
      ? `inset(${dividerPercent}% 0% 0% 0%)`
      : `inset(0% 0% 0% ${dividerPercent}%)`;

  return Object.freeze({
    beforeClipPath,
    afterClipPath,
    dividerPercent,
    orientation: safeOrientation,
  });
}
