/**
 * Pro-NLE Phase 124 — Video Optical Split-Field Diopter, Tilt-Plane Focus Blur
 * & Anamorphic Edge Bokeh Engine
 *
 * Pure, zero-dependency, deeply frozen, deterministic, CodeQL-clean RGBA video engine:
 * - 4 switch-validated optical operating modes: Split-Field Diopter, Tilt-Plane Scheimpflug,
 *   Anamorphic Edge Bokeh, Dual-Subject Diopter
 * - 4 deeply frozen studio presets backed by ReadonlyMap with prototype-safe lookup
 *   returning null for unknown/prototype keys
 * - Optical split-field diopter dual-plane focus (split position, split angle, seam feather
 *   transition band, near-field diopter strength & far-field focus retention)
 * - Tilt-plane / Scheimpflug focus plane blur (focal band center, tilt angle, falloff gradient)
 * - Anamorphic edge bokeh squeeze, cat's-eye optical vignetting & highlight bloom
 *   (aspectRatio, catsEyeIntensity, highlightBloom)
 * - Exact bit-identical non-mutating bypass, verbatim alpha preservation, deterministic
 *   telemetry, safe bounded numeric FFmpeg filtergraph builder (`buildVideoSplitDiopterFilterGraph`),
 *   immutable state update helper, and concise human-readable summary
 */

export type VideoSplitDiopterMode =
  | 'split-diopter'
  | 'tilt-plane-scheimpflug'
  | 'anamorphic-edge-bokeh'
  | 'dual-subject-diopter';

export type VideoSplitDiopterPresetId =
  | 'depalma-split-diopter-thriller'
  | 'anamorphic-2x-edge-bokeh'
  | 'tilt-plane-miniature-shift'
  | 'dual-subject-interview-diopter';

export interface VideoSplitDiopterFocusConfig {
  readonly enabled: boolean;
  readonly mode: VideoSplitDiopterMode;
  /** Split-field diopter dividing seam position across frame width/axis (10..90%). */
  readonly splitPositionPct: number;
  /** Split-field diopter seam rotation angle (-90..90 deg). */
  readonly splitAngleDeg: number;
  /** Soft optical transition feather band across the diopter glass edge (2..35%). */
  readonly seamFeatherPct: number;
  /** Near-field split-diopter optical power in diopters (0..4.0 D). */
  readonly nearDiopterPower: number;
  /** Far-field focus plane sharpness retention (0..100%). */
  readonly farFocusRetentionPct: number;
  /** Scheimpflug / tilt-plane focal band center (10..90%). */
  readonly focalBandCenterPct: number;
  /** Scheimpflug tilt-plane angle (-45..45 deg). */
  readonly tiltAngleDeg: number;
  /** Scheimpflug out-of-plane blur falloff gradient strength (5..100%). */
  readonly falloffGradientPct: number;
  /** Anamorphic edge bokeh vertical/oval squeeze ratio (1.0..2.4x). */
  readonly aspectRatio: number;
  /** Optical cat's-eye edge bokeh vignetting intensity (0..100%). */
  readonly catsEyeIntensity: number;
  /** Out-of-focus anamorphic highlight bloom energy (0..100%). */
  readonly highlightBloom: number;
  /** Parallel dry/wet blend percentage (0..100%). */
  readonly mixPct: number;
}

export interface VideoSplitDiopterFocusPreset {
  readonly id: VideoSplitDiopterPresetId;
  readonly label: string;
  readonly description: string;
  readonly config: VideoSplitDiopterFocusConfig;
}

export interface VideoSplitDiopterTelemetry {
  readonly isBypassed: boolean;
  readonly mode: VideoSplitDiopterMode;
  readonly pixelCount: number;
  readonly effectiveDiopterPower: number;
  readonly seamFeatherPx: number;
  readonly bokehSqueezeRatio: number;
  readonly blurKernelLoad: number;
  readonly affectedPixelPct: number;
  readonly catsEyeEdgeAttenuationPct: number;
  readonly highlightBloomEnergy: number;
  readonly meanLumaBefore: number;
  readonly meanLumaAfter: number;
  readonly effectiveMixPct: number;
}

export const VIDEO_SPLIT_DIOPTER_BOUNDS = Object.freeze({
  splitPositionPct: Object.freeze({ min: 10, max: 90, defaultValue: 50 }),
  splitAngleDeg: Object.freeze({ min: -90, max: 90, defaultValue: 0 }),
  seamFeatherPct: Object.freeze({ min: 2, max: 35, defaultValue: 12 }),
  nearDiopterPower: Object.freeze({ min: 0, max: 4.0, defaultValue: 0 }),
  farFocusRetentionPct: Object.freeze({ min: 0, max: 100, defaultValue: 100 }),
  focalBandCenterPct: Object.freeze({ min: 10, max: 90, defaultValue: 50 }),
  tiltAngleDeg: Object.freeze({ min: -45, max: 45, defaultValue: 0 }),
  falloffGradientPct: Object.freeze({ min: 5, max: 100, defaultValue: 40 }),
  aspectRatio: Object.freeze({ min: 1.0, max: 2.4, defaultValue: 1.0 }),
  catsEyeIntensity: Object.freeze({ min: 0, max: 100, defaultValue: 0 }),
  highlightBloom: Object.freeze({ min: 0, max: 100, defaultValue: 0 }),
  mixPct: Object.freeze({ min: 0, max: 100, defaultValue: 0 }),
});

export const VIDEO_SPLIT_DIOPTER_MODES: readonly VideoSplitDiopterMode[] = Object.freeze([
  'split-diopter',
  'tilt-plane-scheimpflug',
  'anamorphic-edge-bokeh',
  'dual-subject-diopter',
]);

function clampFinite(value: unknown, min: number, max: number, fallback: number): number {
  const num = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(num)) return fallback;
  if (num < min) return min;
  if (num > max) return max;
  return num;
}

function clampUnit(value: number): number {
  if (!Number.isFinite(value) || value <= 0) return 0;
  if (value >= 1) return 1;
  return value;
}

function clampByte(value: number): number {
  if (!Number.isFinite(value) || value <= 0) return 0;
  if (value >= 255) return 255;
  return Math.round(value);
}

function roundTo(value: number, decimals: number): number {
  if (!Number.isFinite(value)) return 0;
  const factor = Math.pow(10, decimals);
  return Math.round(value * factor) / factor;
}

function rec709Luma(r: number, g: number, b: number): number {
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  if (edge1 <= edge0) return x >= edge1 ? 1 : 0;
  const t = clampUnit((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

export function normalizeVideoSplitDiopterMode(value: unknown): VideoSplitDiopterMode {
  switch (value) {
    case 'split-diopter':
    case 'tilt-plane-scheimpflug':
    case 'anamorphic-edge-bokeh':
    case 'dual-subject-diopter':
      return value;
    default:
      return 'split-diopter';
  }
}

export function getVideoSplitDiopterModeLabel(mode: VideoSplitDiopterMode): string {
  switch (mode) {
    case 'split-diopter':
      return 'Split-Field Diopter';
    case 'tilt-plane-scheimpflug':
      return 'Tilt-Plane Scheimpflug';
    case 'anamorphic-edge-bokeh':
      return 'Anamorphic Edge Bokeh';
    case 'dual-subject-diopter':
      return 'Dual-Subject Diopter';
    default:
      return 'Split-Field Diopter';
  }
}

function freezeConfig(config: VideoSplitDiopterFocusConfig): VideoSplitDiopterFocusConfig {
  return Object.freeze({ ...config });
}

export function createBypassVideoSplitDiopterConfig(): VideoSplitDiopterFocusConfig {
  return freezeConfig({
    enabled: false,
    mode: 'split-diopter',
    splitPositionPct: VIDEO_SPLIT_DIOPTER_BOUNDS.splitPositionPct.defaultValue,
    splitAngleDeg: VIDEO_SPLIT_DIOPTER_BOUNDS.splitAngleDeg.defaultValue,
    seamFeatherPct: VIDEO_SPLIT_DIOPTER_BOUNDS.seamFeatherPct.defaultValue,
    nearDiopterPower: VIDEO_SPLIT_DIOPTER_BOUNDS.nearDiopterPower.defaultValue,
    farFocusRetentionPct: VIDEO_SPLIT_DIOPTER_BOUNDS.farFocusRetentionPct.defaultValue,
    focalBandCenterPct: VIDEO_SPLIT_DIOPTER_BOUNDS.focalBandCenterPct.defaultValue,
    tiltAngleDeg: VIDEO_SPLIT_DIOPTER_BOUNDS.tiltAngleDeg.defaultValue,
    falloffGradientPct: VIDEO_SPLIT_DIOPTER_BOUNDS.falloffGradientPct.defaultValue,
    aspectRatio: VIDEO_SPLIT_DIOPTER_BOUNDS.aspectRatio.defaultValue,
    catsEyeIntensity: VIDEO_SPLIT_DIOPTER_BOUNDS.catsEyeIntensity.defaultValue,
    highlightBloom: VIDEO_SPLIT_DIOPTER_BOUNDS.highlightBloom.defaultValue,
    mixPct: VIDEO_SPLIT_DIOPTER_BOUNDS.mixPct.defaultValue,
  });
}

export function sanitizeVideoSplitDiopterConfig(
  input?: Partial<VideoSplitDiopterFocusConfig> | null,
): VideoSplitDiopterFocusConfig {
  const b = VIDEO_SPLIT_DIOPTER_BOUNDS;
  if (!input || typeof input !== 'object') {
    return createBypassVideoSplitDiopterConfig();
  }
  return freezeConfig({
    enabled: Boolean(input.enabled),
    mode: normalizeVideoSplitDiopterMode(input.mode),
    splitPositionPct: roundTo(
      clampFinite(
        input.splitPositionPct,
        b.splitPositionPct.min,
        b.splitPositionPct.max,
        b.splitPositionPct.defaultValue,
      ),
      1,
    ),
    splitAngleDeg: roundTo(
      clampFinite(
        input.splitAngleDeg,
        b.splitAngleDeg.min,
        b.splitAngleDeg.max,
        b.splitAngleDeg.defaultValue,
      ),
      1,
    ),
    seamFeatherPct: roundTo(
      clampFinite(
        input.seamFeatherPct,
        b.seamFeatherPct.min,
        b.seamFeatherPct.max,
        b.seamFeatherPct.defaultValue,
      ),
      1,
    ),
    nearDiopterPower: roundTo(
      clampFinite(
        input.nearDiopterPower,
        b.nearDiopterPower.min,
        b.nearDiopterPower.max,
        b.nearDiopterPower.defaultValue,
      ),
      2,
    ),
    farFocusRetentionPct: roundTo(
      clampFinite(
        input.farFocusRetentionPct,
        b.farFocusRetentionPct.min,
        b.farFocusRetentionPct.max,
        b.farFocusRetentionPct.defaultValue,
      ),
      1,
    ),
    focalBandCenterPct: roundTo(
      clampFinite(
        input.focalBandCenterPct,
        b.focalBandCenterPct.min,
        b.focalBandCenterPct.max,
        b.focalBandCenterPct.defaultValue,
      ),
      1,
    ),
    tiltAngleDeg: roundTo(
      clampFinite(
        input.tiltAngleDeg,
        b.tiltAngleDeg.min,
        b.tiltAngleDeg.max,
        b.tiltAngleDeg.defaultValue,
      ),
      1,
    ),
    falloffGradientPct: roundTo(
      clampFinite(
        input.falloffGradientPct,
        b.falloffGradientPct.min,
        b.falloffGradientPct.max,
        b.falloffGradientPct.defaultValue,
      ),
      1,
    ),
    aspectRatio: roundTo(
      clampFinite(
        input.aspectRatio,
        b.aspectRatio.min,
        b.aspectRatio.max,
        b.aspectRatio.defaultValue,
      ),
      2,
    ),
    catsEyeIntensity: roundTo(
      clampFinite(
        input.catsEyeIntensity,
        b.catsEyeIntensity.min,
        b.catsEyeIntensity.max,
        b.catsEyeIntensity.defaultValue,
      ),
      1,
    ),
    highlightBloom: roundTo(
      clampFinite(
        input.highlightBloom,
        b.highlightBloom.min,
        b.highlightBloom.max,
        b.highlightBloom.defaultValue,
      ),
      1,
    ),
    mixPct: roundTo(
      clampFinite(input.mixPct, b.mixPct.min, b.mixPct.max, b.mixPct.defaultValue),
      1,
    ),
  });
}

export function updateVideoSplitDiopterConfig(
  current: VideoSplitDiopterFocusConfig,
  patch: Partial<VideoSplitDiopterFocusConfig>,
): VideoSplitDiopterFocusConfig {
  return sanitizeVideoSplitDiopterConfig({
    ...current,
    ...patch,
  });
}

export function isVideoSplitDiopterBypassed(config: VideoSplitDiopterFocusConfig): boolean {
  const safe = sanitizeVideoSplitDiopterConfig(config);
  if (!safe.enabled || safe.mixPct <= 0) return true;
  const hasOpticalEffect =
    safe.nearDiopterPower > 0 ||
    safe.farFocusRetentionPct < 100 ||
    safe.catsEyeIntensity > 0 ||
    safe.highlightBloom > 0 ||
    safe.aspectRatio > 1.0 ||
    (safe.mode === 'tilt-plane-scheimpflug' && safe.falloffGradientPct > 0);
  return !hasOpticalEffect;
}

function freezePreset(preset: VideoSplitDiopterFocusPreset): VideoSplitDiopterFocusPreset {
  return Object.freeze({
    id: preset.id,
    label: preset.label,
    description: preset.description,
    config: sanitizeVideoSplitDiopterConfig(preset.config),
  });
}

export const VIDEO_SPLIT_DIOPTER_PRESETS: readonly VideoSplitDiopterFocusPreset[] = Object.freeze([
  freezePreset({
    id: 'depalma-split-diopter-thriller',
    label: 'DePalma Split-Diopter Thriller',
    description:
      'Classic +2.5D split-field glass seam keeping both foreground close-up and deep background tack-sharp with a signature feathered transition band.',
    config: {
      enabled: true,
      mode: 'split-diopter',
      splitPositionPct: 48,
      splitAngleDeg: -4,
      seamFeatherPct: 12,
      nearDiopterPower: 2.5,
      farFocusRetentionPct: 92,
      focalBandCenterPct: 50,
      tiltAngleDeg: 0,
      falloffGradientPct: 35,
      aspectRatio: 1.35,
      catsEyeIntensity: 24,
      highlightBloom: 28,
      mixPct: 94,
    },
  }),
  freezePreset({
    id: 'anamorphic-2x-edge-bokeh',
    label: 'Anamorphic 2x Edge Bokeh',
    description:
      '2.0x anamorphic oval edge bokeh squeeze with cat’s-eye corner vignetting and velvety out-of-focus highlight bloom.',
    config: {
      enabled: true,
      mode: 'anamorphic-edge-bokeh',
      splitPositionPct: 50,
      splitAngleDeg: 0,
      seamFeatherPct: 18,
      nearDiopterPower: 1.8,
      farFocusRetentionPct: 68,
      focalBandCenterPct: 50,
      tiltAngleDeg: 0,
      falloffGradientPct: 55,
      aspectRatio: 2.0,
      catsEyeIntensity: 58,
      highlightBloom: 52,
      mixPct: 92,
    },
  }),
  freezePreset({
    id: 'tilt-plane-miniature-shift',
    label: 'Tilt-Plane Miniature Shift',
    description:
      'Scheimpflug tilted focal plane with steep progressive blur falloff above and below the center horizon for optical miniature dioramas.',
    config: {
      enabled: true,
      mode: 'tilt-plane-scheimpflug',
      splitPositionPct: 50,
      splitAngleDeg: 0,
      seamFeatherPct: 10,
      nearDiopterPower: 2.8,
      farFocusRetentionPct: 40,
      focalBandCenterPct: 52,
      tiltAngleDeg: -6,
      falloffGradientPct: 78,
      aspectRatio: 1.2,
      catsEyeIntensity: 18,
      highlightBloom: 22,
      mixPct: 96,
    },
  }),
  freezePreset({
    id: 'dual-subject-interview-diopter',
    label: 'Dual-Subject Interview Diopter',
    description:
      'Balanced +1.6D dual-plane diopter framing for two-person dialogue and documentary interviews with gentle seam feathering and natural skin retention.',
    config: {
      enabled: true,
      mode: 'dual-subject-diopter',
      splitPositionPct: 52,
      splitAngleDeg: 2,
      seamFeatherPct: 16,
      nearDiopterPower: 1.6,
      farFocusRetentionPct: 88,
      focalBandCenterPct: 48,
      tiltAngleDeg: 0,
      falloffGradientPct: 30,
      aspectRatio: 1.25,
      catsEyeIntensity: 14,
      highlightBloom: 18,
      mixPct: 88,
    },
  }),
]);

export const VIDEO_SPLIT_DIOPTER_PRESET_MAP: ReadonlyMap<
  VideoSplitDiopterPresetId,
  VideoSplitDiopterFocusPreset
> = Object.freeze(
  new Map<VideoSplitDiopterPresetId, VideoSplitDiopterFocusPreset>(
    VIDEO_SPLIT_DIOPTER_PRESETS.map((preset) => [preset.id, preset]),
  ),
);

export function getVideoSplitDiopterPresetById(id: string): VideoSplitDiopterFocusPreset | null {
  if (typeof id !== 'string' || id.length === 0) return null;
  const preset = VIDEO_SPLIT_DIOPTER_PRESET_MAP.get(id as VideoSplitDiopterPresetId);
  return preset ?? null;
}

/**
 * Separable box-approximated Gaussian blur on a single Float32 plane with independent
 * horizontal (rx) and vertical (ry) radii for deterministic anamorphic oval bokeh.
 */
function separableAnisotropicBlur(
  src: Float32Array,
  width: number,
  height: number,
  radiusX: number,
  radiusY: number,
): Float32Array {
  const rx = Math.max(0, Math.min(12, Math.round(radiusX)));
  const ry = Math.max(0, Math.min(16, Math.round(radiusY)));
  const total = width * height;
  if (rx === 0 && ry === 0) {
    return new Float32Array(src);
  }

  const horiz = new Float32Array(total);
  if (rx > 0) {
    for (let y = 0; y < height; y++) {
      const rowOffset = y * width;
      for (let x = 0; x < width; x++) {
        let sum = 0;
        let weightSum = 0;
        const xStart = Math.max(0, x - rx);
        const xEnd = Math.min(width - 1, x + rx);
        for (let k = xStart; k <= xEnd; k++) {
          const w = rx + 1 - Math.abs(k - x);
          sum += src[rowOffset + k] * w;
          weightSum += w;
        }
        horiz[rowOffset + x] = weightSum > 0 ? sum / weightSum : src[rowOffset + x];
      }
    }
  } else {
    horiz.set(src);
  }

  if (ry === 0) {
    return horiz;
  }

  const out = new Float32Array(total);
  for (let x = 0; x < width; x++) {
    for (let y = 0; y < height; y++) {
      let sum = 0;
      let weightSum = 0;
      const yStart = Math.max(0, y - ry);
      const yEnd = Math.min(height - 1, y + ry);
      for (let k = yStart; k <= yEnd; k++) {
        const w = ry + 1 - Math.abs(k - y);
        sum += horiz[k * width + x] * w;
        weightSum += w;
      }
      out[y * width + x] = weightSum > 0 ? sum / weightSum : horiz[y * width + x];
    }
  }
  return out;
}

interface OpticalWeightResult {
  readonly blurWeight: number;
  readonly catsEyeFactor: number;
}

function computePixelOpticalWeight(
  nx: number,
  ny: number,
  safe: VideoSplitDiopterFocusConfig,
): OpticalWeightResult {
  const cx = nx - 0.5;
  const cy = ny - 0.5;
  const radialDist = Math.sqrt(cx * cx + cy * cy) / 0.70710678;

  // Split-field diopter seam signed distance
  const splitCenterX = safe.splitPositionPct / 100;
  const splitRad = (safe.splitAngleDeg * Math.PI) / 180;
  const cosS = Math.cos(splitRad);
  const sinS = Math.sin(splitRad);
  const dxSplit = nx - splitCenterX;
  const dySplit = ny - 0.5;
  const signedSeamDist = dxSplit * cosS + dySplit * sinS;
  const absSeamDist = Math.abs(signedSeamDist);
  const halfFeather = Math.max(0.01, safe.seamFeatherPct / 200);

  // Optical glass seam band peaks right on the diopter split line
  const seamBandWeight = 1 - smoothstep(0, halfFeather, absSeamDist);
  const farSoftness = (100 - safe.farFocusRetentionPct) / 100;
  const diopterStrength = clampUnit(safe.nearDiopterPower / 4.0);

  // Tilt-plane / Scheimpflug focal band distance
  const bandCenterY = safe.focalBandCenterPct / 100;
  const tiltRad = (safe.tiltAngleDeg * Math.PI) / 180;
  const cosT = Math.cos(tiltRad);
  const sinT = Math.sin(tiltRad);
  const signedPlaneDist = (ny - bandCenterY) * cosT - (nx - 0.5) * sinT;
  const absPlaneDist = Math.abs(signedPlaneDist);
  const focalHalfWidth = 0.06 + (1 - safe.falloffGradientPct / 100) * 0.16;
  const tiltBlurWeight = smoothstep(focalHalfWidth, focalHalfWidth + 0.34, absPlaneDist);

  // Anamorphic edge radial bokeh falloff
  const edgeBokehWeight = smoothstep(0.28, 1.0, radialDist);

  let blurWeight = 0;
  switch (safe.mode) {
    case 'split-diopter': {
      // Near side stays sharp, seam band has optical glass transition blur, far side respects farFocusRetentionPct
      const farRegionWeight = signedSeamDist > 0 ? farSoftness * 0.75 : 0;
      const nearDiopterSeam = seamBandWeight * (0.35 + diopterStrength * 0.65);
      blurWeight = clampUnit(Math.max(nearDiopterSeam, farRegionWeight) + edgeBokehWeight * 0.15 * diopterStrength);
      break;
    }
    case 'tilt-plane-scheimpflug': {
      const gradScale = 0.35 + (safe.falloffGradientPct / 100) * 0.65;
      blurWeight = clampUnit(tiltBlurWeight * gradScale * (0.4 + diopterStrength * 0.6));
      break;
    }
    case 'anamorphic-edge-bokeh': {
      const squeezeBoost = clampUnit((safe.aspectRatio - 1.0) / 1.4);
      blurWeight = clampUnit(
        edgeBokehWeight * (0.45 + squeezeBoost * 0.35 + diopterStrength * 0.2) +
          farSoftness * 0.25 * edgeBokehWeight,
      );
      break;
    }
    case 'dual-subject-diopter': {
      // Dual-subject keeps both left and right subject zones crisp, softening only the center seam & extreme background edges
      const dualSeam = seamBandWeight * (0.3 + diopterStrength * 0.55);
      const outerEdge = edgeBokehWeight * farSoftness * 0.45;
      blurWeight = clampUnit(Math.max(dualSeam, outerEdge));
      break;
    }
  }

  // Cat's-eye optical edge vignetting compresses peripheral bokeh highlights slightly toward the corners
  const catsEyeNorm = safe.catsEyeIntensity / 100;
  const edgeVignette = smoothstep(0.45, 1.15, radialDist);
  const catsEyeFactor = clampUnit(1 - edgeVignette * catsEyeNorm * 0.42);

  return { blurWeight, catsEyeFactor };
}

function computeKernelRadii(safe: VideoSplitDiopterFocusConfig): {
  readonly rx: number;
  readonly ry: number;
} {
  const baseRadius =
    1 +
    (safe.nearDiopterPower / 4.0) * 4.5 +
    (safe.falloffGradientPct / 100) * (safe.mode === 'tilt-plane-scheimpflug' ? 3.5 : 1.0);
  const rx = Math.max(1, Math.min(10, Math.round(baseRadius)));
  const ry = Math.max(1, Math.min(16, Math.round(baseRadius * safe.aspectRatio)));
  return { rx, ry };
}

export function applyVideoSplitDiopterFocusToRgba(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  config: VideoSplitDiopterFocusConfig,
): Uint8ClampedArray {
  const safe = sanitizeVideoSplitDiopterConfig(config);
  const out = new Uint8ClampedArray(rgba);

  if (
    !Number.isInteger(width) ||
    !Number.isInteger(height) ||
    width <= 0 ||
    height <= 0 ||
    rgba.length < width * height * 4 ||
    isVideoSplitDiopterBypassed(safe)
  ) {
    return out;
  }

  const pixelCount = width * height;
  const rPlane = new Float32Array(pixelCount);
  const gPlane = new Float32Array(pixelCount);
  const bPlane = new Float32Array(pixelCount);

  for (let i = 0; i < pixelCount; i++) {
    const idx = i * 4;
    rPlane[i] = rgba[idx] / 255;
    gPlane[i] = rgba[idx + 1] / 255;
    bPlane[i] = rgba[idx + 2] / 255;
  }

  const { rx, ry } = computeKernelRadii(safe);
  const blurR = separableAnisotropicBlur(rPlane, width, height, rx, ry);
  const blurG = separableAnisotropicBlur(gPlane, width, height, rx, ry);
  const blurB = separableAnisotropicBlur(bPlane, width, height, rx, ry);

  const mix = safe.mixPct / 100;
  const bloomStrength = (safe.highlightBloom / 100) * 0.45;
  const invW = width > 1 ? 1 / (width - 1) : 0;
  const invH = height > 1 ? 1 / (height - 1) : 0;

  for (let y = 0; y < height; y++) {
    const ny = y * invH;
    const rowOffset = y * width;
    for (let x = 0; x < width; x++) {
      const nx = x * invW;
      const pIdx = rowOffset + x;
      const rgbaIdx = pIdx * 4;

      const srcR = rPlane[pIdx];
      const srcG = gPlane[pIdx];
      const srcB = bPlane[pIdx];

      const { blurWeight, catsEyeFactor } = computePixelOpticalWeight(nx, ny, safe);

      let procR = srcR + (blurR[pIdx] - srcR) * blurWeight;
      let procG = srcG + (blurG[pIdx] - srcG) * blurWeight;
      let procB = srcB + (blurB[pIdx] - srcB) * blurWeight;

      // Anamorphic out-of-focus highlight bloom
      if (bloomStrength > 0 && blurWeight > 0.02) {
        const blurredLuma = rec709Luma(blurR[pIdx], blurG[pIdx], blurB[pIdx]);
        if (blurredLuma > 0.62) {
          const bloomGain = ((blurredLuma - 0.62) / 0.38) * bloomStrength * blurWeight;
          procR = clampUnit(procR + blurR[pIdx] * bloomGain);
          procG = clampUnit(procG + blurG[pIdx] * bloomGain * 0.96);
          procB = clampUnit(procB + blurB[pIdx] * bloomGain * 0.92);
        }
      }

      // Cat's-eye optical edge vignetting
      procR = clampUnit(procR * catsEyeFactor);
      procG = clampUnit(procG * catsEyeFactor);
      procB = clampUnit(procB * catsEyeFactor);

      const finalR = srcR + (procR - srcR) * mix;
      const finalG = srcG + (procG - srcG) * mix;
      const finalB = srcB + (procB - srcB) * mix;

      out[rgbaIdx] = clampByte(finalR * 255);
      out[rgbaIdx + 1] = clampByte(finalG * 255);
      out[rgbaIdx + 2] = clampByte(finalB * 255);
      out[rgbaIdx + 3] = rgba[rgbaIdx + 3];
    }
  }

  return out;
}

export function analyzeVideoSplitDiopterTelemetry(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  config: VideoSplitDiopterFocusConfig,
): VideoSplitDiopterTelemetry {
  const safe = sanitizeVideoSplitDiopterConfig(config);
  const validDims =
    Number.isInteger(width) &&
    Number.isInteger(height) &&
    width > 0 &&
    height > 0 &&
    rgba.length >= width * height * 4;
  const pixelCount = validDims ? width * height : 0;
  const bypassed = isVideoSplitDiopterBypassed(safe);

  if (!validDims || pixelCount === 0) {
    return Object.freeze({
      isBypassed: true,
      mode: safe.mode,
      pixelCount: 0,
      effectiveDiopterPower: 0,
      seamFeatherPx: 0,
      bokehSqueezeRatio: 1.0,
      blurKernelLoad: 0,
      affectedPixelPct: 0,
      catsEyeEdgeAttenuationPct: 0,
      highlightBloomEnergy: 0,
      meanLumaBefore: 0,
      meanLumaAfter: 0,
      effectiveMixPct: 0,
    });
  }

  let lumaBeforeSum = 0;
  for (let i = 0; i < pixelCount; i++) {
    const idx = i * 4;
    lumaBeforeSum += rec709Luma(rgba[idx] / 255, rgba[idx + 1] / 255, rgba[idx + 2] / 255);
  }
  const meanLumaBefore = lumaBeforeSum / pixelCount;

  if (bypassed) {
    return Object.freeze({
      isBypassed: true,
      mode: safe.mode,
      pixelCount,
      effectiveDiopterPower: 0,
      seamFeatherPx: 0,
      bokehSqueezeRatio: 1.0,
      blurKernelLoad: 0,
      affectedPixelPct: 0,
      catsEyeEdgeAttenuationPct: 0,
      highlightBloomEnergy: 0,
      meanLumaBefore: roundTo(meanLumaBefore, 4),
      meanLumaAfter: roundTo(meanLumaBefore, 4),
      effectiveMixPct: 0,
    });
  }

  const processed = applyVideoSplitDiopterFocusToRgba(rgba, width, height, safe);
  let lumaAfterSum = 0;
  let affectedPixels = 0;
  let edgeAttenuationSum = 0;
  let bloomEnergySum = 0;
  const invW = width > 1 ? 1 / (width - 1) : 0;
  const invH = height > 1 ? 1 / (height - 1) : 0;

  for (let y = 0; y < height; y++) {
    const ny = y * invH;
    const rowOffset = y * width;
    for (let x = 0; x < width; x++) {
      const nx = x * invW;
      const pIdx = rowOffset + x;
      const idx = pIdx * 4;
      const lBefore = rec709Luma(rgba[idx] / 255, rgba[idx + 1] / 255, rgba[idx + 2] / 255);
      const lAfter = rec709Luma(
        processed[idx] / 255,
        processed[idx + 1] / 255,
        processed[idx + 2] / 255,
      );
      lumaAfterSum += lAfter;

      const { blurWeight, catsEyeFactor } = computePixelOpticalWeight(nx, ny, safe);
      if (blurWeight > 0.05 || catsEyeFactor < 0.99) {
        affectedPixels++;
      }
      edgeAttenuationSum += 1 - catsEyeFactor;
      if (lAfter > lBefore) {
        bloomEnergySum += lAfter - lBefore;
      }
    }
  }

  const { rx, ry } = computeKernelRadii(safe);
  const mixNorm = safe.mixPct / 100;
  const effectiveDiopterPower = roundTo(safe.nearDiopterPower * mixNorm, 2);
  const seamFeatherPx = roundTo((safe.seamFeatherPct / 100) * width, 1);
  const bokehSqueezeRatio = roundTo(1 + (safe.aspectRatio - 1) * mixNorm, 2);
  const blurKernelLoad = roundTo(Math.min(100, ((rx * ry) / 160) * 100 * mixNorm), 1);

  return Object.freeze({
    isBypassed: false,
    mode: safe.mode,
    pixelCount,
    effectiveDiopterPower,
    seamFeatherPx,
    bokehSqueezeRatio,
    blurKernelLoad,
    affectedPixelPct: roundTo((affectedPixels / pixelCount) * 100, 1),
    catsEyeEdgeAttenuationPct: roundTo((edgeAttenuationSum / pixelCount) * 100, 2),
    highlightBloomEnergy: roundTo((bloomEnergySum / pixelCount) * 100, 3),
    meanLumaBefore: roundTo(meanLumaBefore, 4),
    meanLumaAfter: roundTo(lumaAfterSum / pixelCount, 4),
    effectiveMixPct: roundTo(safe.mixPct, 1),
  });
}

/**
 * Pure, safe FFmpeg filtergraph builder with strictly bounded numeric formatting
 * and zero unvalidated string interpolation.
 */
export function buildVideoSplitDiopterFilterGraph(config: VideoSplitDiopterFocusConfig): string {
  const safe = sanitizeVideoSplitDiopterConfig(config);
  if (isVideoSplitDiopterBypassed(safe)) {
    return 'null';
  }

  const mix = safe.mixPct / 100;
  const filters: string[] = [];

  // Directional anisotropic optical blur approximation via gblur (sigma horizontal, sigmaV anamorphic oval)
  const baseSigma =
    (0.4 +
      (safe.nearDiopterPower / 4.0) * 2.8 +
      (safe.mode === 'tilt-plane-scheimpflug' ? (safe.falloffGradientPct / 100) * 2.2 : 0) +
      ((100 - safe.farFocusRetentionPct) / 100) * 1.4) *
    mix;
  const sigmaH = roundTo(clampFinite(baseSigma, 0.2, 8.0, 0.8), 2);
  const sigmaV = roundTo(clampFinite(sigmaH * safe.aspectRatio, 0.2, 16.0, sigmaH), 2);
  filters.push(`gblur=sigma=${sigmaH.toFixed(2)}:sigmaV=${sigmaV.toFixed(2)}:steps=2`);

  // Cat's-eye peripheral edge vignetting
  if (safe.catsEyeIntensity > 0) {
    const vigAngle = roundTo(
      clampFinite((safe.catsEyeIntensity / 100) * 0.65 * mix, 0.05, 0.78, 0.2),
      3,
    );
    filters.push(`vignette=angle=${vigAngle.toFixed(3)}:mode=forward`);
  }

  // Highlight bloom / micro-contrast lift
  if (safe.highlightBloom > 0) {
    const brightness = roundTo(
      clampFinite((safe.highlightBloom / 100) * 0.06 * mix, 0.0, 0.08, 0.01),
      3,
    );
    const contrast = roundTo(
      clampFinite(1 + (safe.highlightBloom / 100) * 0.08 * mix, 1.0, 1.12, 1.02),
      3,
    );
    filters.push(`eq=brightness=${brightness.toFixed(3)}:contrast=${contrast.toFixed(3)}`);
  }

  return filters.join(',');
}

export function summarizeVideoSplitDiopterConfig(config: VideoSplitDiopterFocusConfig): string {
  const safe = sanitizeVideoSplitDiopterConfig(config);
  if (isVideoSplitDiopterBypassed(safe)) {
    return 'Bypass (planar focus)';
  }
  const modeLabel = getVideoSplitDiopterModeLabel(safe.mode);
  const parts: string[] = [
    modeLabel,
    `+${safe.nearDiopterPower.toFixed(1)}D`,
    `Split ${Math.round(safe.splitPositionPct)}% (${Math.round(safe.seamFeatherPct)}% seam)`,
    `${safe.aspectRatio.toFixed(2)}x bokeh`,
  ];
  if (safe.catsEyeIntensity > 0) {
    parts.push(`Cat's-Eye ${Math.round(safe.catsEyeIntensity)}%`);
  }
  parts.push(`Mix ${Math.round(safe.mixPct)}%`);
  return parts.join(' · ');
}
