/**
 * Pure, zero-dependency, deeply frozen Video Lens Distortion Correction,
 * Chromatic Aberration & Vignette Optical Engine.
 *
 * Security & CodeQL guarantees:
 * - Zero runtime dependencies, zero regexes, zero dynamic `obj[key]` indexing/writes.
 * - Preset lookups use `ReadonlyMap` (`LENS_OPTICS_PRESET_MAP`).
 * - Every numeric input is checked with `Number.isFinite` and clamped to safe bounds.
 * - All exported preset objects and returned config objects are deeply frozen via `Object.freeze`.
 */

export type LensOpticsPresetId =
  | 'action-cam-fisheye-fix'
  | 'wide-angle-rectilinear'
  | 'vintage-anamorphic-vignette'
  | 'neutral-bypass';

export interface LensOpticsConfig {
  /** Radial Brown-Conrady barrel/pincushion coefficient clamped to `[-0.8, 0.8]` (negative = barrel/fisheye fix, positive = pincushion, `0` = rectilinear). */
  readonly distortionK1: number;
  /** Secondary radial distortion coefficient clamped to `[-0.4, 0.4]`. */
  readonly distortionK2: number;
  /** Radial R/B chromatic aberration channel shift factor clamped to `[-0.03, 0.03]`. */
  readonly chromaticAberration: number;
  /** Optical corner falloff/lift clamped to `[-1, 1]` (positive darkens corners, negative lifts lens vignetting). */
  readonly vignetteAmount: number;
  /** Radial vignette falloff midpoint clamped to `[0.1, 0.95]`. */
  readonly vignetteMidpoint: number;
  /** When `true`, automatically zooms in by the minimum corner-safe scale `>= 1.0` to eliminate black undistortion borders. */
  readonly autoScale: boolean;
}

export interface LensOpticsPreset {
  readonly id: LensOpticsPresetId;
  readonly label: string;
  readonly shortLabel: string;
  readonly description: string;
  readonly config: LensOpticsConfig;
}

export const DEFAULT_LENS_OPTICS_PRESET_ID: LensOpticsPresetId = 'neutral-bypass';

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
  if (!Number.isFinite(value)) return 0;
  if (value <= 0) return 0;
  if (value >= 255) return 255;
  return Math.round(value);
}

/**
 * Sanitizes and deeply freezes any partial or untrusted `LensOpticsConfig`.
 * Guards against `NaN`, `Infinity`, and out-of-range values.
 */
export function sanitizeLensOpticsConfig(
  input?: Partial<LensOpticsConfig> | null,
): LensOpticsConfig {
  const src = input && typeof input === 'object' ? input : undefined;
  return Object.freeze({
    distortionK1: roundTo(clampFinite(src?.distortionK1, -0.8, 0.8, 0), 4),
    distortionK2: roundTo(clampFinite(src?.distortionK2, -0.4, 0.4, 0), 4),
    chromaticAberration: roundTo(clampFinite(src?.chromaticAberration, -0.03, 0.03, 0), 4),
    vignetteAmount: roundTo(clampFinite(src?.vignetteAmount, -1, 1, 0), 4),
    vignetteMidpoint: roundTo(clampFinite(src?.vignetteMidpoint, 0.1, 0.95, 0.6), 4),
    autoScale: src?.autoScale === undefined ? false : Boolean(src.autoScale),
  });
}

const NEUTRAL_BYPASS_CONFIG: LensOpticsConfig = sanitizeLensOpticsConfig({
  distortionK1: 0,
  distortionK2: 0,
  chromaticAberration: 0,
  vignetteAmount: 0,
  vignetteMidpoint: 0.6,
  autoScale: false,
});

/** Returns a deeply frozen identity pass-through `LensOpticsConfig`. */
export function createNeutralLensOpticsConfig(): LensOpticsConfig {
  return NEUTRAL_BYPASS_CONFIG;
}

const ACTION_CAM_FISHEYE_FIX_PRESET: LensOpticsPreset = Object.freeze({
  id: 'action-cam-fisheye-fix',
  label: 'Action Cam Fix',
  shortLabel: 'Action Cam Fix',
  description: 'Removes strong action-camera barrel fisheye distortion, counters lateral R/B fringing, lifts corner falloff, and auto-scales borders.',
  config: sanitizeLensOpticsConfig({
    distortionK1: -0.34,
    distortionK2: 0.08,
    chromaticAberration: -0.004,
    vignetteAmount: -0.15,
    vignetteMidpoint: 0.65,
    autoScale: true,
  }),
});

const WIDE_ANGLE_RECTILINEAR_PRESET: LensOpticsPreset = Object.freeze({
  id: 'wide-angle-rectilinear',
  label: 'Wide Rectilinear',
  shortLabel: 'Wide Rectilinear',
  description: 'Straightens moderate wide-angle barrel curvature with gentle chromatic correction, corner lift, and border-safe auto-scale.',
  config: sanitizeLensOpticsConfig({
    distortionK1: -0.16,
    distortionK2: 0.02,
    chromaticAberration: -0.002,
    vignetteAmount: -0.1,
    vignetteMidpoint: 0.7,
    autoScale: true,
  }),
});

const VINTAGE_ANAMORPHIC_VIGNETTE_PRESET: LensOpticsPreset = Object.freeze({
  id: 'vintage-anamorphic-vignette',
  label: 'Vintage Vignette',
  shortLabel: 'Vintage Vignette',
  description: 'Adds subtle pincushion character, classic optical R/B edge fringing, and rich cinema corner vignette falloff.',
  config: sanitizeLensOpticsConfig({
    distortionK1: 0.06,
    distortionK2: 0.0,
    chromaticAberration: 0.006,
    vignetteAmount: 0.42,
    vignetteMidpoint: 0.55,
    autoScale: false,
  }),
});

const NEUTRAL_BYPASS_PRESET: LensOpticsPreset = Object.freeze({
  id: 'neutral-bypass',
  label: 'Bypass',
  shortLabel: 'Bypass',
  description: 'Exact identity pass-through with distortion, chromatic aberration, and vignette disabled.',
  config: NEUTRAL_BYPASS_CONFIG,
});

/** Frozen list of 4 curated studio presets for Lens Optics, Chromatic Aberration & Vignette. */
export const LENS_OPTICS_PRESETS: readonly LensOpticsPreset[] = Object.freeze([
  ACTION_CAM_FISHEYE_FIX_PRESET,
  WIDE_ANGLE_RECTILINEAR_PRESET,
  VINTAGE_ANAMORPHIC_VIGNETTE_PRESET,
  NEUTRAL_BYPASS_PRESET,
]);

/** CodeQL-clean ReadonlyMap lookup by preset ID (zero dynamic bracket indexing). */
export const LENS_OPTICS_PRESET_MAP: ReadonlyMap<LensOpticsPresetId, LensOpticsPreset> = new Map(
  LENS_OPTICS_PRESETS.map((preset) => [preset.id, preset]),
);

/**
 * Resolves a lens optics preset by ID using `LENS_OPTICS_PRESET_MAP`,
 * safely falling back to `'neutral-bypass'` for unknown, empty, or prototype keys.
 */
export function getLensOpticsPreset(id: string | null | undefined): LensOpticsPreset {
  if (typeof id !== 'string') {
    return NEUTRAL_BYPASS_PRESET;
  }
  return LENS_OPTICS_PRESET_MAP.get(id as LensOpticsPresetId) ?? NEUTRAL_BYPASS_PRESET;
}

/**
 * Evaluates the Brown-Conrady radial distortion model:
 * `r' = r * (1 + k1 * r^2 + k2 * r^4)` safely with finite bounds.
 */
export function evaluateRadialDistortion(rNorm: number, k1: number, k2: number): number {
  const r = clampFinite(rNorm, 0, 4, 0);
  if (r === 0) {
    return 0;
  }
  const ck1 = clampFinite(k1, -0.8, 0.8, 0);
  const ck2 = clampFinite(k2, -0.4, 0.4, 0);
  const r2 = r * r;
  const r4 = r2 * r2;
  const distorted = r * (1 + ck1 * r2 + ck2 * r4);
  if (!Number.isFinite(distorted) || distorted <= 0) {
    return 0;
  }
  return distorted;
}

/**
 * Computes the finite minimum border-safe zoom scale in `[1.0, 2.0]` to eliminate
 * black undistortion borders. Returns exact `1.0` when `k1 === 0 && k2 === 0`.
 */
export function computeUndistortionAutoScale(k1: number, k2: number): number {
  const ck1 = clampFinite(k1, -0.8, 0.8, 0);
  const ck2 = clampFinite(k2, -0.4, 0.4, 0);
  if (ck1 === 0 && ck2 === 0) {
    return 1.0;
  }

  let requiredScale = 1.0;

  // Check boundary samples from edge midpoint (1, 0) to corner (1, 1)
  const steps = 16;
  for (let i = 0; i <= steps; i += 1) {
    const t = i / steps;
    const r = Math.hypot(1, t) / Math.SQRT2;
    const rDist = evaluateRadialDistortion(r, ck1, ck2);
    const ratio = r > 1e-6 ? rDist / r : 1;
    if (ratio > requiredScale) {
      requiredScale = ratio;
    }
  }

  // For negative barrel correction, ensure edge midpoint zoom scale covers undistorted framing
  const rEdge = 1 / Math.SQRT2;
  const edgeRatio = evaluateRadialDistortion(rEdge, ck1, ck2) / rEdge;
  if (edgeRatio > 0.05 && edgeRatio < 1) {
    const inverseEdgeScale = 1 / edgeRatio;
    if (inverseEdgeScale > requiredScale) {
      requiredScale = inverseEdgeScale;
    }
  }

  return roundTo(clampFinite(requiredScale, 1.0, 2.0, 1.0), 4);
}

function isValidFrame(
  rgba: Uint8ClampedArray | null | undefined,
  width: number,
  height: number,
): boolean {
  if (!(rgba instanceof Uint8ClampedArray) || rgba.length === 0) {
    return false;
  }
  if (!Number.isFinite(width) || !Number.isFinite(height)) {
    return false;
  }
  const w = Math.floor(width);
  const h = Math.floor(height);
  if (w <= 0 || h <= 0) {
    return false;
  }
  return rgba.length >= w * h * 4;
}

/** Bilinearly samples a single RGB channel (`0` = R, `1` = G, `2` = B) or returns `0` outside bounds. */
function sampleChannelBilinear(
  rgba: Uint8ClampedArray,
  w: number,
  h: number,
  px: number,
  py: number,
  channelOffset: 0 | 1 | 2,
): number {
  if (!Number.isFinite(px) || !Number.isFinite(py)) {
    return 0;
  }
  if (px < 0 || px > w - 1 || py < 0 || py > h - 1) {
    return 0;
  }
  const x0 = Math.floor(px);
  const y0 = Math.floor(py);
  const x1 = x0 + 1 < w ? x0 + 1 : w - 1;
  const y1 = y0 + 1 < h ? y0 + 1 : h - 1;
  const fx = px - x0;
  const fy = py - y0;

  const idx00 = (y0 * w + x0) * 4 + channelOffset;
  const idx10 = (y0 * w + x1) * 4 + channelOffset;
  const idx01 = (y1 * w + x0) * 4 + channelOffset;
  const idx11 = (y1 * w + x1) * 4 + channelOffset;

  const top = rgba[idx00] + (rgba[idx10] - rgba[idx00]) * fx;
  const bottom = rgba[idx01] + (rgba[idx11] - rgba[idx01]) * fx;
  return top + (bottom - top) * fy;
}

/**
 * Pure CPU RGBA frame processor executing:
 * 1. Radial Brown-Conrady undistortion (`distortionK1`, `distortionK2`) with optional `autoScale` border crop,
 * 2. Per-channel radial R/B chromatic aberration offset (`chromaticAberration`),
 * 3. Smooth radial optical vignette falloff or corner lift (`vignetteAmount`, `vignetteMidpoint`),
 * while preserving alpha in `[0, 255]` and safely handling empty, mismatched, zero-dimension, or non-finite inputs.
 */
export function applyLensOpticsCpu(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  config: Partial<LensOpticsConfig> | null | undefined,
): Uint8ClampedArray {
  if (!(rgba instanceof Uint8ClampedArray) || rgba.length === 0) {
    return new Uint8ClampedArray(0);
  }

  const out = new Uint8ClampedArray(rgba);
  if (!isValidFrame(rgba, width, height)) {
    return out;
  }

  const cfg = sanitizeLensOpticsConfig(config);
  if (
    cfg.distortionK1 === 0 &&
    cfg.distortionK2 === 0 &&
    cfg.chromaticAberration === 0 &&
    cfg.vignetteAmount === 0
  ) {
    return out;
  }

  const w = Math.floor(width);
  const h = Math.floor(height);
  const cx = (w - 1) / 2;
  const cy = (h - 1) / 2;
  const halfW = w > 1 ? cx : 1;
  const halfH = h > 1 ? cy : 1;

  const scale = cfg.autoScale
    ? computeUndistortionAutoScale(cfg.distortionK1, cfg.distortionK2)
    : 1.0;
  const invScale = 1 / scale;
  const ca = cfg.chromaticAberration;
  const vigAmount = cfg.vignetteAmount;
  const vigStart = cfg.vignetteMidpoint * 0.5;
  const vigSpan = Math.max(0.05, 1 - vigStart);
  const hasGeometry = cfg.distortionK1 !== 0 || cfg.distortionK2 !== 0 || scale !== 1.0 || ca !== 0;

  for (let y = 0; y < h; y += 1) {
    const ny = h > 1 ? (y - cy) / halfH : 0;
    const uy = ny * invScale;
    const rowOffset = y * w;

    for (let x = 0; x < w; x += 1) {
      const nx = w > 1 ? (x - cx) / halfW : 0;
      const dstIdx = (rowOffset + x) * 4;

      let rVal: number;
      let gVal: number;
      let bVal: number;

      if (hasGeometry) {
        const ux = nx * invScale;
        const rNorm = Math.hypot(ux, uy) / Math.SQRT2;
        const rDistorted = evaluateRadialDistortion(rNorm, cfg.distortionK1, cfg.distortionK2);
        const radialRatio = rNorm > 1e-6 ? rDistorted / rNorm : 1;

        const sxG = ux * radialRatio;
        const syG = uy * radialRatio;

        const pxG = sxG * halfW + cx;
        const pyG = syG * halfH + cy;

        if (ca !== 0) {
          const rScale = 1 + ca;
          const bScale = 1 - ca;
          rVal = sampleChannelBilinear(rgba, w, h, sxG * rScale * halfW + cx, syG * rScale * halfH + cy, 0);
          gVal = sampleChannelBilinear(rgba, w, h, pxG, pyG, 1);
          bVal = sampleChannelBilinear(rgba, w, h, sxG * bScale * halfW + cx, syG * bScale * halfH + cy, 2);
        } else {
          rVal = sampleChannelBilinear(rgba, w, h, pxG, pyG, 0);
          gVal = sampleChannelBilinear(rgba, w, h, pxG, pyG, 1);
          bVal = sampleChannelBilinear(rgba, w, h, pxG, pyG, 2);
        }
      } else {
        rVal = rgba[dstIdx];
        gVal = rgba[dstIdx + 1];
        bVal = rgba[dstIdx + 2];
      }

      if (vigAmount !== 0) {
        const rVig = Math.hypot(nx, ny) / Math.SQRT2;
        const t = Math.max(0, Math.min(1, (rVig - vigStart) / vigSpan));
        const smooth = t * t * (3 - 2 * t);
        const gain =
          vigAmount > 0
            ? 1 - vigAmount * smooth
            : 1 + Math.abs(vigAmount) * 0.65 * smooth;
        rVal *= gain;
        gVal *= gain;
        bVal *= gain;
      }

      out[dstIdx] = clampByte(rVal);
      out[dstIdx + 1] = clampByte(gVal);
      out[dstIdx + 2] = clampByte(bVal);
      // Preserve alpha channel in [0, 255]
      out[dstIdx + 3] = rgba[dstIdx + 3];
    }
  }

  return out;
}

/**
 * Formats a concise human-readable readout of the active Lens Optics configuration
 * (e.g., `K1 -0.34 • CA -0.4% • Vignette -15% • Auto-Scale 1.18x`).
 */
export function summarizeLensOpticsConfig(config?: Partial<LensOpticsConfig> | null): string {
  const cfg = sanitizeLensOpticsConfig(config);
  const isBypass =
    cfg.distortionK1 === 0 &&
    cfg.distortionK2 === 0 &&
    cfg.chromaticAberration === 0 &&
    cfg.vignetteAmount === 0;

  if (isBypass) {
    return 'Bypass • K1 0.00 • CA 0.0% • Vignette 0% • Scale 1.00x';
  }

  const k1Str =
    cfg.distortionK1 > 0 ? `+${cfg.distortionK1.toFixed(2)}` : cfg.distortionK1.toFixed(2);
  const caPct = cfg.chromaticAberration * 100;
  const caStr = caPct > 0 ? `+${caPct.toFixed(1)}` : caPct.toFixed(1);
  const vigPct = Math.round(cfg.vignetteAmount * 100);
  const vigStr = vigPct > 0 ? `+${vigPct}` : `${vigPct}`;
  const scale = cfg.autoScale
    ? computeUndistortionAutoScale(cfg.distortionK1, cfg.distortionK2)
    : 1.0;
  const scaleLabel = cfg.autoScale
    ? `Auto-Scale ${scale.toFixed(2)}x`
    : `Scale ${scale.toFixed(2)}x`;

  return `K1 ${k1Str} • CA ${caStr}% • Vignette ${vigStr}% • ${scaleLabel}`;
}
