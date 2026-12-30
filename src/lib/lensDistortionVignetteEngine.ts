/**
 * Pure, deterministic, zero-dependency, deeply frozen Video Chromatic Dispersion,
 * Lens Distortion & Anamorphic Vignette Engine.
 *
 * Security & CodeQL guarantees:
 * - Zero runtime dependencies, zero regexes, zero dynamic plain-object `obj[key]` indexing.
 * - Preset lookups use `ReadonlyMap` (`Map.get`), never bracket indexing.
 * - Mode validation uses a strict typed `switch` statement.
 * - Every numeric input is validated with `Number.isFinite` and clamped to safe bounds.
 * - Caller `Uint8ClampedArray` buffers are never mutated and alpha is preserved verbatim.
 * - All exported presets and normalized configs are deeply frozen (`Object.freeze`).
 */

export type LensDistortionMode =
  | 'barrel-fisheye'
  | 'pincushion-dewarp'
  | 'anamorphic-edge'
  | 'vintage-prime';

export type LensDistortionPresetId =
  | 'action-cam-dewarp'
  | 'anamorphic-2x-edge'
  | 'vintage-35mm-prime'
  | 'subtle-portrait-vignette';

export interface LensDistortionVignetteConfig {
  readonly enabled: boolean;
  readonly mode: LensDistortionMode;
  /** Radial distortion coefficient K1 (`-0.6..0.6`; negative = pincushion/de-warp, positive = barrel). */
  readonly distortionK1: number;
  /** Radial R/B chromatic dispersion fringe strength at frame edges (`0..1`). */
  readonly chromaticFringe: number;
  /** Elliptical corner darkening strength (`0..1`). */
  readonly vignetteStrength: number;
  /** Elliptical aspect roundness (`0.2..1.0`; `< 1` produces cinematic anamorphic oval falloff). */
  readonly vignetteRoundness: number;
  /** Zoom compensation scale (`0.8..1.3`) to avoid black edge borders during de-warp. */
  readonly edgeScale: number;
}

export interface LensDistortionVignettePreset {
  readonly id: LensDistortionPresetId;
  readonly label: string;
  readonly description: string;
  readonly config: Readonly<LensDistortionVignetteConfig>;
}

const MIN_DISTORTION_K1 = -0.6;
const MAX_DISTORTION_K1 = 0.6;
const MIN_VIGNETTE_ROUNDNESS = 0.2;
const MAX_VIGNETTE_ROUNDNESS = 1.0;
const DEFAULT_VIGNETTE_ROUNDNESS = 0.8;
const MIN_EDGE_SCALE = 0.8;
const MAX_EDGE_SCALE = 1.3;
const DEFAULT_EDGE_SCALE = 1.0;

function clampFinite(value: unknown, min: number, max: number, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return fallback;
  }
  const clamped = Math.max(min, Math.min(max, value));
  return Object.is(clamped, -0) ? 0 : clamped;
}

function roundTo(value: number, decimals: number): number {
  const factor = Math.pow(10, decimals);
  const rounded = Math.round(value * factor) / factor;
  return Object.is(rounded, -0) ? 0 : rounded;
}

function clampByte(value: number): number {
  if (value <= 0) return 0;
  if (value >= 255) return 255;
  return Math.round(value);
}

function normalizeMode(value: unknown): LensDistortionMode {
  switch (value) {
    case 'barrel-fisheye':
      return 'barrel-fisheye';
    case 'pincushion-dewarp':
      return 'pincushion-dewarp';
    case 'anamorphic-edge':
      return 'anamorphic-edge';
    case 'vintage-prime':
      return 'vintage-prime';
    default:
      return 'vintage-prime';
  }
}

function getModeLabel(mode: LensDistortionMode): string {
  switch (mode) {
    case 'barrel-fisheye':
      return 'Barrel Fisheye';
    case 'pincushion-dewarp':
      return 'Pincushion De-Warp';
    case 'anamorphic-edge':
      return 'Anamorphic Edge';
    case 'vintage-prime':
      return 'Vintage Prime';
  }
}

function freezeConfig(
  config: LensDistortionVignetteConfig,
): Readonly<LensDistortionVignetteConfig> {
  return Object.freeze({
    enabled: config.enabled,
    mode: config.mode,
    distortionK1: config.distortionK1,
    chromaticFringe: config.chromaticFringe,
    vignetteStrength: config.vignetteStrength,
    vignetteRoundness: config.vignetteRoundness,
    edgeScale: config.edgeScale,
  });
}

const BYPASS_LENS_DISTORTION_VIGNETTE_CONFIG: Readonly<LensDistortionVignetteConfig> = freezeConfig(
  {
    enabled: false,
    mode: 'vintage-prime',
    distortionK1: 0,
    chromaticFringe: 0,
    vignetteStrength: 0,
    vignetteRoundness: DEFAULT_VIGNETTE_ROUNDNESS,
    edgeScale: DEFAULT_EDGE_SCALE,
  },
);

/**
 * Returns a deeply frozen clean bypass configuration (`enabled: false`, zero distortion/fringe/vignette, `edgeScale: 1.0`).
 */
export function createBypassLensDistortionVignetteConfig(): Readonly<LensDistortionVignetteConfig> {
  return BYPASS_LENS_DISTORTION_VIGNETTE_CONFIG;
}

/**
 * Validates and clamps any partial or untrusted configuration into a deeply frozen `LensDistortionVignetteConfig`.
 */
export function normalizeLensDistortionVignetteConfig(
  input?: Partial<LensDistortionVignetteConfig> | null,
): Readonly<LensDistortionVignetteConfig> {
  if (!input || typeof input !== 'object') {
    return BYPASS_LENS_DISTORTION_VIGNETTE_CONFIG;
  }

  return freezeConfig({
    enabled: Boolean(input.enabled),
    mode: normalizeMode(input.mode),
    distortionK1: roundTo(
      clampFinite(input.distortionK1, MIN_DISTORTION_K1, MAX_DISTORTION_K1, 0),
      2,
    ),
    chromaticFringe: roundTo(clampFinite(input.chromaticFringe, 0, 1, 0), 2),
    vignetteStrength: roundTo(clampFinite(input.vignetteStrength, 0, 1, 0), 2),
    vignetteRoundness: roundTo(
      clampFinite(
        input.vignetteRoundness,
        MIN_VIGNETTE_ROUNDNESS,
        MAX_VIGNETTE_ROUNDNESS,
        DEFAULT_VIGNETTE_ROUNDNESS,
      ),
      2,
    ),
    edgeScale: roundTo(
      clampFinite(input.edgeScale, MIN_EDGE_SCALE, MAX_EDGE_SCALE, DEFAULT_EDGE_SCALE),
      2,
    ),
  });
}

export const LENS_DISTORTION_VIGNETTE_PRESETS: readonly LensDistortionVignettePreset[] =
  Object.freeze([
    Object.freeze({
      id: 'action-cam-dewarp' as const,
      label: 'Action Cam De-Warp',
      description:
        'Pincushion radial de-warp for wide-angle action cameras with edge zoom compensation and subtle fringe.',
      config: normalizeLensDistortionVignetteConfig({
        enabled: true,
        mode: 'pincushion-dewarp',
        distortionK1: -0.28,
        chromaticFringe: 0.08,
        vignetteStrength: 0.1,
        vignetteRoundness: 0.85,
        edgeScale: 1.08,
      }),
    }),
    Object.freeze({
      id: 'anamorphic-2x-edge' as const,
      label: 'Anamorphic 2x Edge',
      description:
        'Cinematic 2x anamorphic barrel edge falloff, lateral R/B chromatic dispersion, and oval corner vignette.',
      config: normalizeLensDistortionVignetteConfig({
        enabled: true,
        mode: 'anamorphic-edge',
        distortionK1: 0.14,
        chromaticFringe: 0.35,
        vignetteStrength: 0.42,
        vignetteRoundness: 0.45,
        edgeScale: 1.02,
      }),
    }),
    Object.freeze({
      id: 'vintage-35mm-prime' as const,
      label: 'Vintage 35mm Prime',
      description:
        'Classic 35mm cinema prime character with gentle barrel geometry, edge dispersion, and warm corner falloff.',
      config: normalizeLensDistortionVignetteConfig({
        enabled: true,
        mode: 'vintage-prime',
        distortionK1: 0.1,
        chromaticFringe: 0.28,
        vignetteStrength: 0.36,
        vignetteRoundness: 0.72,
        edgeScale: 1.0,
      }),
    }),
    Object.freeze({
      id: 'subtle-portrait-vignette' as const,
      label: 'Subtle Portrait Vignette',
      description:
        'Rectilinear zero-distortion optics with clean elliptical corner darkening to focus attention on the subject.',
      config: normalizeLensDistortionVignetteConfig({
        enabled: true,
        mode: 'vintage-prime',
        distortionK1: 0.0,
        chromaticFringe: 0.0,
        vignetteStrength: 0.28,
        vignetteRoundness: 0.8,
        edgeScale: 1.0,
      }),
    }),
  ]);

export const LENS_DISTORTION_VIGNETTE_PRESET_MAP: ReadonlyMap<
  string,
  LensDistortionVignettePreset
> = new Map<string, LensDistortionVignettePreset>(
  LENS_DISTORTION_VIGNETTE_PRESETS.map((preset) => [preset.id, preset]),
);

/**
 * Prototype-safe preset lookup via `ReadonlyMap.get`, falling back cleanly to the first preset.
 */
export function getLensDistortionVignettePresetById(id: string): LensDistortionVignettePreset {
  if (typeof id === 'string') {
    const found = LENS_DISTORTION_VIGNETTE_PRESET_MAP.get(id);
    if (found) {
      return found;
    }
  }
  return LENS_DISTORTION_VIGNETTE_PRESETS[0];
}

function isEffectiveBypass(config: Readonly<LensDistortionVignetteConfig>): boolean {
  return (
    !config.enabled ||
    (config.distortionK1 === 0 &&
      config.chromaticFringe === 0 &&
      config.vignetteStrength === 0 &&
      config.edgeScale === DEFAULT_EDGE_SCALE)
  );
}

/**
 * Bilinearly samples a single RGB channel (`channelOffset` 0, 1, or 2) from an RGBA buffer
 * at floating-point pixel coordinates clamped cleanly to `[0, width - 1]` x `[0, height - 1]`.
 */
function sampleChannelBilinear(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  px: number,
  py: number,
  channelOffset: 0 | 1 | 2,
): number {
  const maxX = width - 1;
  const maxY = height - 1;
  const cx = px < 0 ? 0 : px > maxX ? maxX : px;
  const cy = py < 0 ? 0 : py > maxY ? maxY : py;

  const x0 = Math.floor(cx);
  const y0 = Math.floor(cy);
  const x1 = x0 < maxX ? x0 + 1 : maxX;
  const y1 = y0 < maxY ? y0 + 1 : maxY;
  const fx = cx - x0;
  const fy = cy - y0;

  const idx00 = (y0 * width + x0) * 4 + channelOffset;
  const idx10 = (y0 * width + x1) * 4 + channelOffset;
  const idx01 = (y1 * width + x0) * 4 + channelOffset;
  const idx11 = (y1 * width + x1) * 4 + channelOffset;

  const top = rgba[idx00] * (1 - fx) + rgba[idx10] * fx;
  const bottom = rgba[idx01] * (1 - fx) + rgba[idx11] * fx;
  return top * (1 - fy) + bottom * fy;
}

/**
 * Applies Brown–Conrady radial lens distortion, radial R/B chromatic dispersion,
 * edge zoom compensation, and elliptical anamorphic vignette to an RGBA pixel buffer.
 *
 * - Never mutates the input `rgba` buffer.
 * - Preserves the alpha channel verbatim for every pixel.
 * - Returns an exact copy on bypass or empty/mismatched/zero-dim buffers.
 */
export function applyLensDistortionVignetteToRgba(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  config?: Partial<LensDistortionVignetteConfig> | null,
): Uint8ClampedArray {
  const safeWidth = Number.isFinite(width) ? Math.floor(width) : 0;
  const safeHeight = Number.isFinite(height) ? Math.floor(height) : 0;
  const expectedLength = safeWidth > 0 && safeHeight > 0 ? safeWidth * safeHeight * 4 : 0;

  if (expectedLength === 0 || rgba.length !== expectedLength) {
    return new Uint8ClampedArray(rgba);
  }

  const normalized = normalizeLensDistortionVignetteConfig(config);
  if (isEffectiveBypass(normalized)) {
    return new Uint8ClampedArray(rgba);
  }

  const out = new Uint8ClampedArray(expectedLength);
  const invScale = 1 / normalized.edgeScale;
  const k1 = normalized.distortionK1;
  const fringe = normalized.chromaticFringe;
  const vigStrength = normalized.vignetteStrength;
  const vigRoundness = normalized.vignetteRoundness;
  const isAnamorphic = normalized.mode === 'anamorphic-edge';
  const halfWidth = safeWidth * 0.5;
  const halfHeight = safeHeight * 0.5;

  for (let y = 0; y < safeHeight; y += 1) {
    const ny = ((y + 0.5) / safeHeight - 0.5) * 2;
    const sy = ny * invScale;
    const sy2 = sy * sy;
    const ny2 = ny * ny;

    for (let x = 0; x < safeWidth; x += 1) {
      const dst = (y * safeWidth + x) * 4;
      const nx = ((x + 0.5) / safeWidth - 0.5) * 2;
      const sx = nx * invScale;
      const sx2 = sx * sx;

      const r2 = isAnamorphic ? sx2 * 1.15 + sy2 * 0.85 : sx2 + sy2;
      const gFactor = 1 + k1 * r2;
      const fringeOffset = fringe > 0 ? fringe * 0.05 * (0.35 + r2) : 0;
      const rFactor = gFactor + fringeOffset;
      const bFactor = gFactor - fringeOffset;

      const rx = (sx * rFactor + 1) * halfWidth - 0.5;
      const ry = (sy * rFactor + 1) * halfHeight - 0.5;
      const gx = (sx * gFactor + 1) * halfWidth - 0.5;
      const gy = (sy * gFactor + 1) * halfHeight - 0.5;
      const bx = (sx * bFactor + 1) * halfWidth - 0.5;
      const by = (sy * bFactor + 1) * halfHeight - 0.5;

      let rVal = sampleChannelBilinear(rgba, safeWidth, safeHeight, rx, ry, 0);
      let gVal = sampleChannelBilinear(rgba, safeWidth, safeHeight, gx, gy, 1);
      let bVal = sampleChannelBilinear(rgba, safeWidth, safeHeight, bx, by, 2);

      if (vigStrength > 0) {
        const vx = nx * vigRoundness;
        const vr2 = vx * vx + ny2;
        const falloff = vr2 * 0.65 > 1 ? 1 : vr2 * 0.65;
        const gain = 1 - vigStrength * falloff * 0.85;
        rVal *= gain;
        gVal *= gain;
        bVal *= gain;
      }

      out[dst] = clampByte(rVal);
      out[dst + 1] = clampByte(gVal);
      out[dst + 2] = clampByte(bVal);
      out[dst + 3] = rgba[dst + 3];
    }
  }

  return out;
}

/**
 * Formats a concise human-readable readout for the active Lens Distortion & Vignette state.
 */
export function summarizeLensDistortionVignetteConfig(
  config?: Partial<LensDistortionVignetteConfig> | null,
): string {
  const normalized = normalizeLensDistortionVignetteConfig(config);
  if (isEffectiveBypass(normalized)) {
    return 'Bypass (rectilinear optics)';
  }

  const modeLabel = getModeLabel(normalized.mode);
  const k1Str =
    normalized.distortionK1 > 0
      ? `+${normalized.distortionK1.toFixed(2)}`
      : normalized.distortionK1.toFixed(2);
  const fringePct = Math.round(normalized.chromaticFringe * 100);
  const vigPct = Math.round(normalized.vignetteStrength * 100);

  return `${modeLabel} · K1 ${k1Str} · Fringe ${fringePct}% · Vig ${vigPct}%`;
}
