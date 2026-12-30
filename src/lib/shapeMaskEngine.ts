/**
 * Pure, zero-dependency, 100% browser-side Shape Mask / Feather Matte & Vignette Engine.
 *
 * Evaluates signed-distance-field (SDF) geometric masks with zero-division-safe
 * smoothstep feathering and inversion for Picture-in-Picture, split-screen,
 * letterbox mattes, and soft spotlight vignettes.
 */

export type ShapeMaskType =
  | 'none'
  | 'ellipse'
  | 'rectangle'
  | 'split-left'
  | 'split-right';

export interface ShapeMaskConfig {
  shape: ShapeMaskType;
  centerX: number;
  centerY: number;
  radiusX: number;
  radiusY: number;
  feather: number;
  invert: boolean;
}

export type ShapeMaskPresetId =
  | 'circle-pip'
  | 'widescreen-matte'
  | 'split-screen-left'
  | 'soft-spotlight';

export interface ShapeMaskPreset {
  readonly id: ShapeMaskPresetId;
  readonly label: string;
  readonly description: string;
  readonly config: Readonly<ShapeMaskConfig>;
}

export const DEFAULT_SHAPE_MASK_CONFIG: Readonly<ShapeMaskConfig> = Object.freeze({
  shape: 'none',
  centerX: 0.5,
  centerY: 0.5,
  radiusX: 0.35,
  radiusY: 0.35,
  feather: 0.05,
  invert: false,
});

/** 4 curated geometric mask presets (readonly array + ReadonlyMap, zero dynamic bracket indexing). */
export const SHAPE_MASK_PRESETS: readonly ShapeMaskPreset[] = Object.freeze([
  Object.freeze({
    id: 'circle-pip',
    label: 'Circle Picture-in-Picture',
    description: 'Centered circular ellipse matte (0.35 radius) with soft feathering for talking-head PiP overlays.',
    config: Object.freeze({
      shape: 'ellipse',
      centerX: 0.5,
      centerY: 0.5,
      radiusX: 0.35,
      radiusY: 0.35,
      feather: 0.06,
      invert: false,
    }),
  }),
  Object.freeze({
    id: 'widescreen-matte',
    label: 'Widescreen Matte',
    description: 'Cinematic 2.39:1-style rectangular letterbox framing with crisp horizontal borders.',
    config: Object.freeze({
      shape: 'rectangle',
      centerX: 0.5,
      centerY: 0.5,
      radiusX: 0.5,
      radiusY: 0.36,
      feather: 0.01,
      invert: false,
    }),
  }),
  Object.freeze({
    id: 'split-screen-left',
    label: 'Split-Screen Left',
    description: 'Crisp vertical split divider revealing the left half of the frame for before/after comparisons.',
    config: Object.freeze({
      shape: 'split-left',
      centerX: 0.5,
      centerY: 0.5,
      radiusX: 0.5,
      radiusY: 0.5,
      feather: 0.005,
      invert: false,
    }),
  }),
  Object.freeze({
    id: 'soft-spotlight',
    label: 'Soft Spotlight',
    description: 'Wide-feathered elliptical vignette focusing viewer attention smoothly toward the center.',
    config: Object.freeze({
      shape: 'ellipse',
      centerX: 0.5,
      centerY: 0.5,
      radiusX: 0.42,
      radiusY: 0.42,
      feather: 0.28,
      invert: false,
    }),
  }),
]);

export const SHAPE_MASK_PRESET_MAP: ReadonlyMap<string, ShapeMaskPreset> = new Map(
  SHAPE_MASK_PRESETS.map((preset) => [preset.id, preset]),
);

export function getShapeMaskPreset(id: string): ShapeMaskPreset | undefined {
  return SHAPE_MASK_PRESET_MAP.get(id);
}

const VALID_SHAPES = new Set<ShapeMaskType>([
  'none',
  'ellipse',
  'rectangle',
  'split-left',
  'split-right',
]);

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(1, value));
}

function sanitizeRadius(value: number): number {
  if (!Number.isFinite(value)) return 0.35;
  return Math.max(0.001, Math.min(2, value));
}

/**
 * Sanitizes and clones a `ShapeMaskConfig` into valid bounded numeric ranges.
 */
export function sanitizeShapeMaskConfig(config: ShapeMaskConfig): ShapeMaskConfig {
  const shape: ShapeMaskType = VALID_SHAPES.has(config.shape) ? config.shape : 'none';
  return {
    shape,
    centerX: Number.isFinite(config.centerX) ? clamp01(config.centerX) : 0.5,
    centerY: Number.isFinite(config.centerY) ? clamp01(config.centerY) : 0.5,
    radiusX: sanitizeRadius(config.radiusX),
    radiusY: sanitizeRadius(config.radiusY),
    feather: clamp01(config.feather),
    invert: Boolean(config.invert),
  };
}

/**
 * Evaluates smoothstep SDF alpha in `[0, 1]` at normalized coordinates `(normX, normY)`
 * in `[0, 1] x [0, 1]`. Supports `invert` and zero-division-safe feathering.
 */
export function evaluateMaskAlpha(
  normX: number,
  normY: number,
  config: ShapeMaskConfig,
): number {
  if (!config || !Number.isFinite(normX) || !Number.isFinite(normY)) {
    return 1;
  }

  const safe = sanitizeShapeMaskConfig(config);
  if (safe.shape === 'none') {
    return safe.invert ? 0 : 1;
  }

  let signedDist: number;
  if (safe.shape === 'ellipse') {
    const dx = (normX - safe.centerX) / safe.radiusX;
    const dy = (normY - safe.centerY) / safe.radiusY;
    const normalizedDist = Math.hypot(dx, dy) - 1;
    signedDist = normalizedDist * Math.min(safe.radiusX, safe.radiusY);
  } else if (safe.shape === 'rectangle') {
    const dx = Math.abs(normX - safe.centerX) - safe.radiusX;
    const dy = Math.abs(normY - safe.centerY) - safe.radiusY;
    signedDist = Math.hypot(Math.max(dx, 0), Math.max(dy, 0)) + Math.min(Math.max(dx, dy), 0);
  } else if (safe.shape === 'split-left') {
    signedDist = normX - safe.centerX;
  } else {
    signedDist = safe.centerX - normX;
  }

  let alpha: number;
  if (safe.feather <= 1e-6) {
    alpha = signedDist <= 0 ? 1 : 0;
  } else {
    const halfFeather = safe.feather * 0.5;
    const t = clamp01((signedDist + halfFeather) / safe.feather);
    alpha = 1 - t * t * (3 - 2 * t);
  }

  const finalAlpha = safe.invert ? 1 - alpha : alpha;
  return clamp01(finalAlpha);
}

/**
 * Multiplies an RGBA pixel buffer's alpha channel by the evaluated shape mask
 * without mutating the source array. Safe on empty buffers or invalid dimensions.
 */
export function applyShapeMaskCpu(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  config: ShapeMaskConfig,
): Uint8ClampedArray {
  const out = new Uint8ClampedArray(rgba);
  if (
    out.length < 4 ||
    !Number.isFinite(width) ||
    !Number.isFinite(height) ||
    width <= 0 ||
    height <= 0 ||
    !config
  ) {
    return out;
  }

  const safeW = Math.floor(width);
  const safeH = Math.floor(height);
  if (safeW <= 0 || safeH <= 0) {
    return out;
  }

  const safe = sanitizeShapeMaskConfig(config);
  if (safe.shape === 'none' && !safe.invert) {
    return out;
  }

  const maxPixels = Math.min(safeW * safeH, Math.floor(out.length / 4));
  for (let p = 0; p < maxPixels; p += 1) {
    const x = p % safeW;
    const y = Math.floor(p / safeW);
    const normX = (x + 0.5) / safeW;
    const normY = (y + 0.5) / safeH;
    const maskAlpha = evaluateMaskAlpha(normX, normY, safe);
    const alphaIndex = p * 4 + 3;
    out[alphaIndex] = Math.round(out[alphaIndex] * maskAlpha);
  }

  return out;
}
