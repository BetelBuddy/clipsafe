/**
 * Pro-NLE Phase 104 — Pure Zero-Dep Video Optical Vignette Falloff,
 * Anamorphic Edge Softness & Center Spotlight Engine
 *
 * Pure TypeScript, deterministic, deeply frozen, zero external dependencies, CodeQL-clean:
 * - Zero Math.random()
 * - Zero dynamic plain-object indexing
 * - Zero eval / Function / ReDoS regexes
 * - Switch-validated optical modes & prototype-safe ReadonlyMap preset lookup
 * - Physical cosine-4th optical vignette falloff with anamorphic oval geometry (`roundness`)
 * - Smooth center key spotlight luminance lift anchored at `(centerX, centerY)`
 * - Separable horizontal + vertical edge-softness blur weighted by the radial falloff mask
 * - Exact bit-identical non-mutating bypass & verbatim alpha channel preservation
 */

export type VideoOpticalVignetteSpotlightMode =
  | 'cinema-cosine-vignette'
  | 'anamorphic-oval-falloff'
  | 'center-key-spotlight'
  | 'edge-soft-feather';

export type VideoOpticalVignetteSpotlightPresetId =
  | 'anamorphic-cinema-frame'
  | 'portrait-key-spotlight'
  | 'vintage-lens-falloff'
  | 'soft-dream-edge';

export interface VideoOpticalVignetteSpotlightConfig {
  readonly enabled: boolean;
  readonly mode: VideoOpticalVignetteSpotlightMode;
  /** Optical vignette strength (-100..100; positive darkens corners, negative lifts corners). */
  readonly vignetteStrength: number;
  /** Radial transition midpoint in percent (10..90). */
  readonly midpoint: number;
  /** Aperture geometry roundness in percent (20..100; lower = wider anamorphic oval, 100 = circular). */
  readonly roundness: number;
  /** Falloff transition feather smoothness in percent (10..100). */
  readonly feather: number;
  /** Radial edge-softness optical blur intensity in percent (0..100). */
  readonly edgeSoftness: number;
  /** Optical center X coordinate in percent (10..90). */
  readonly centerX: number;
  /** Optical center Y coordinate in percent (10..90). */
  readonly centerY: number;
  /** Wet/dry blend in percent (0..100). */
  readonly mix: number;
}

export interface VideoOpticalVignetteSpotlightPreset {
  readonly id: VideoOpticalVignetteSpotlightPresetId;
  readonly label: string;
  readonly description: string;
  readonly config: VideoOpticalVignetteSpotlightConfig;
}

export interface VideoOpticalVignetteSpotlightTelemetry {
  readonly bypassed: boolean;
  readonly mode: VideoOpticalVignetteSpotlightMode;
  /** Corner luminance attenuation in dB (negative when darkening corners, positive when lifting). */
  readonly cornerAttenuationDb: number;
  /** Effective center spotlight luminance lift in percent (0..35). */
  readonly centerLiftPct: number;
  /** Effective radial edge-softness blur radius in pixels (0..8). */
  readonly edgeSoftnessPx: number;
  /** Percentage of frame pixels influenced by radial falloff mask (0..100). */
  readonly radialCoveragePct: number;
  /** Mean absolute Rec.709 luminance delta across frame (0..255). */
  readonly meanLumaDelta: number;
}

export const VIDEO_OPTICAL_VIGNETTE_SPOTLIGHT_LIMITS = Object.freeze({
  vignetteStrengthMin: -100,
  vignetteStrengthMax: 100,
  midpointMin: 10,
  midpointMax: 90,
  roundnessMin: 20,
  roundnessMax: 100,
  featherMin: 10,
  featherMax: 100,
  edgeSoftnessMin: 0,
  edgeSoftnessMax: 100,
  centerXMin: 10,
  centerXMax: 90,
  centerYMin: 10,
  centerYMax: 90,
  mixMin: 0,
  mixMax: 100,
});

export const DEFAULT_VIDEO_OPTICAL_VIGNETTE_SPOTLIGHT_CONFIG: VideoOpticalVignetteSpotlightConfig =
  Object.freeze({
    enabled: false,
    mode: 'cinema-cosine-vignette',
    vignetteStrength: 0,
    midpoint: 52,
    roundness: 76,
    feather: 58,
    edgeSoftness: 0,
    centerX: 50,
    centerY: 50,
    mix: 0,
  });

export function createBypassVideoOpticalVignetteSpotlightConfig(): VideoOpticalVignetteSpotlightConfig {
  return DEFAULT_VIDEO_OPTICAL_VIGNETTE_SPOTLIGHT_CONFIG;
}

export function normalizeVideoOpticalVignetteSpotlightMode(
  raw: unknown,
  fallback: VideoOpticalVignetteSpotlightMode = DEFAULT_VIDEO_OPTICAL_VIGNETTE_SPOTLIGHT_CONFIG.mode,
): VideoOpticalVignetteSpotlightMode {
  switch (raw) {
    case 'cinema-cosine-vignette':
    case 'anamorphic-oval-falloff':
    case 'center-key-spotlight':
    case 'edge-soft-feather':
      return raw;
    default:
      return fallback;
  }
}

export function getVideoOpticalVignetteSpotlightModeLabel(
  mode: VideoOpticalVignetteSpotlightMode,
): string {
  switch (mode) {
    case 'cinema-cosine-vignette':
      return 'Cinema Cosine Vignette';
    case 'anamorphic-oval-falloff':
      return 'Anamorphic Oval Falloff';
    case 'center-key-spotlight':
      return 'Center Key Spotlight';
    case 'edge-soft-feather':
      return 'Edge Soft Feather';
    default:
      return 'Cinema Cosine Vignette';
  }
}

function clampFinite(value: unknown, fallback: number, min: number, max: number): number {
  const num = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(num)) return fallback;
  if (num < min) return min;
  if (num > max) return max;
  return num;
}

function roundTo(value: number, decimals: number): number {
  const factor = Math.pow(10, decimals);
  return Math.round(value * factor) / factor;
}

function clamp01(value: number): number {
  if (value <= 0) return 0;
  if (value >= 1) return 1;
  return value;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const span = edge1 - edge0;
  if (span <= 1e-6) {
    return x >= edge1 ? 1 : 0;
  }
  const t = clamp01((x - edge0) / span);
  return t * t * (3 - 2 * t);
}

/**
 * Smooth Rec.709 highlight roll-off above 0.86 to keep center spotlight lift organic.
 */
function softHighlightRollOff(value: number): number {
  if (value <= 0) return 0;
  if (value <= 0.86) return value;
  const excess = value - 0.86;
  return clamp01(0.86 + 0.14 * Math.tanh(excess / 0.26));
}

export function sanitizeVideoOpticalVignetteSpotlightConfig(
  input?: Partial<VideoOpticalVignetteSpotlightConfig> | null,
): VideoOpticalVignetteSpotlightConfig {
  const base = DEFAULT_VIDEO_OPTICAL_VIGNETTE_SPOTLIGHT_CONFIG;
  if (!input || typeof input !== 'object') {
    return base;
  }

  const enabled = typeof input.enabled === 'boolean' ? input.enabled : base.enabled;
  const mode = normalizeVideoOpticalVignetteSpotlightMode(input.mode, base.mode);
  const vignetteStrength = roundTo(
    clampFinite(
      input.vignetteStrength,
      base.vignetteStrength,
      VIDEO_OPTICAL_VIGNETTE_SPOTLIGHT_LIMITS.vignetteStrengthMin,
      VIDEO_OPTICAL_VIGNETTE_SPOTLIGHT_LIMITS.vignetteStrengthMax,
    ),
    2,
  );
  const midpoint = roundTo(
    clampFinite(
      input.midpoint,
      base.midpoint,
      VIDEO_OPTICAL_VIGNETTE_SPOTLIGHT_LIMITS.midpointMin,
      VIDEO_OPTICAL_VIGNETTE_SPOTLIGHT_LIMITS.midpointMax,
    ),
    2,
  );
  const roundness = roundTo(
    clampFinite(
      input.roundness,
      base.roundness,
      VIDEO_OPTICAL_VIGNETTE_SPOTLIGHT_LIMITS.roundnessMin,
      VIDEO_OPTICAL_VIGNETTE_SPOTLIGHT_LIMITS.roundnessMax,
    ),
    2,
  );
  const feather = roundTo(
    clampFinite(
      input.feather,
      base.feather,
      VIDEO_OPTICAL_VIGNETTE_SPOTLIGHT_LIMITS.featherMin,
      VIDEO_OPTICAL_VIGNETTE_SPOTLIGHT_LIMITS.featherMax,
    ),
    2,
  );
  const edgeSoftness = roundTo(
    clampFinite(
      input.edgeSoftness,
      base.edgeSoftness,
      VIDEO_OPTICAL_VIGNETTE_SPOTLIGHT_LIMITS.edgeSoftnessMin,
      VIDEO_OPTICAL_VIGNETTE_SPOTLIGHT_LIMITS.edgeSoftnessMax,
    ),
    2,
  );
  const centerX = roundTo(
    clampFinite(
      input.centerX,
      base.centerX,
      VIDEO_OPTICAL_VIGNETTE_SPOTLIGHT_LIMITS.centerXMin,
      VIDEO_OPTICAL_VIGNETTE_SPOTLIGHT_LIMITS.centerXMax,
    ),
    2,
  );
  const centerY = roundTo(
    clampFinite(
      input.centerY,
      base.centerY,
      VIDEO_OPTICAL_VIGNETTE_SPOTLIGHT_LIMITS.centerYMin,
      VIDEO_OPTICAL_VIGNETTE_SPOTLIGHT_LIMITS.centerYMax,
    ),
    2,
  );
  const mix = roundTo(
    clampFinite(
      input.mix,
      base.mix,
      VIDEO_OPTICAL_VIGNETTE_SPOTLIGHT_LIMITS.mixMin,
      VIDEO_OPTICAL_VIGNETTE_SPOTLIGHT_LIMITS.mixMax,
    ),
    2,
  );

  return Object.freeze({
    enabled,
    mode,
    vignetteStrength,
    midpoint,
    roundness,
    feather,
    edgeSoftness,
    centerX,
    centerY,
    mix,
  });
}

const RAW_VIDEO_OPTICAL_VIGNETTE_SPOTLIGHT_PRESETS: ReadonlyArray<VideoOpticalVignetteSpotlightPreset> =
  [
    {
      id: 'anamorphic-cinema-frame',
      label: 'Anamorphic Cinema Frame',
      description:
        'Widescreen 2× anamorphic oval cosine-4th falloff with gentle edge softness and clean subject framing.',
      config: Object.freeze({
        enabled: true,
        mode: 'anamorphic-oval-falloff',
        vignetteStrength: 58,
        midpoint: 48,
        roundness: 42,
        feather: 64,
        edgeSoftness: 32,
        centerX: 50,
        centerY: 50,
        mix: 82,
      }),
    },
    {
      id: 'portrait-key-spotlight',
      label: 'Portrait Key Spotlight',
      description:
        'Subtle center key luminance lift on talking heads and portraits with natural peripheral falloff.',
      config: Object.freeze({
        enabled: true,
        mode: 'center-key-spotlight',
        vignetteStrength: 44,
        midpoint: 44,
        roundness: 84,
        feather: 68,
        edgeSoftness: 18,
        centerX: 50,
        centerY: 44,
        mix: 78,
      }),
    },
    {
      id: 'vintage-lens-falloff',
      label: 'Vintage Lens Falloff',
      description:
        'Classic wide-open prime cosine-4th natural corner shading with organic optical corner softening.',
      config: Object.freeze({
        enabled: true,
        mode: 'cinema-cosine-vignette',
        vignetteStrength: 72,
        midpoint: 42,
        roundness: 92,
        feather: 54,
        edgeSoftness: 44,
        centerX: 50,
        centerY: 50,
        mix: 86,
      }),
    },
    {
      id: 'soft-dream-edge',
      label: 'Soft Dream Edge',
      description:
        'Feathered peripheral optical softness and gentle luminous edge veil for dreamy editorial cuts.',
      config: Object.freeze({
        enabled: true,
        mode: 'edge-soft-feather',
        vignetteStrength: 28,
        midpoint: 54,
        roundness: 78,
        feather: 82,
        edgeSoftness: 74,
        centerX: 50,
        centerY: 50,
        mix: 80,
      }),
    },
  ];

export const VIDEO_OPTICAL_VIGNETTE_SPOTLIGHT_PRESETS: ReadonlyArray<VideoOpticalVignetteSpotlightPreset> =
  Object.freeze(
    RAW_VIDEO_OPTICAL_VIGNETTE_SPOTLIGHT_PRESETS.map((preset) =>
      Object.freeze({
        ...preset,
        config: Object.freeze({ ...preset.config }),
      }),
    ),
  );

export const VIDEO_OPTICAL_VIGNETTE_SPOTLIGHT_PRESET_MAP: ReadonlyMap<
  VideoOpticalVignetteSpotlightPresetId,
  VideoOpticalVignetteSpotlightPreset
> = new Map(
  VIDEO_OPTICAL_VIGNETTE_SPOTLIGHT_PRESETS.map((preset) => [preset.id, preset] as const),
);

export function getVideoOpticalVignetteSpotlightPresetById(
  id: string | null | undefined,
): VideoOpticalVignetteSpotlightPreset | null {
  if (typeof id !== 'string') return null;
  switch (id) {
    case 'anamorphic-cinema-frame':
    case 'portrait-key-spotlight':
    case 'vintage-lens-falloff':
    case 'soft-dream-edge':
      return VIDEO_OPTICAL_VIGNETTE_SPOTLIGHT_PRESET_MAP.get(id) ?? null;
    default:
      return null;
  }
}

interface OpticalVignetteModeProfile {
  readonly vignetteScale: number;
  readonly spotlightLift: number;
  readonly softnessScale: number;
  readonly ovalBias: number;
  readonly cosineExponent: number;
}

function resolveOpticalVignetteModeProfile(
  mode: VideoOpticalVignetteSpotlightMode,
): OpticalVignetteModeProfile {
  switch (mode) {
    case 'cinema-cosine-vignette':
      return {
        vignetteScale: 1.0,
        spotlightLift: 0.04,
        softnessScale: 0.85,
        ovalBias: 1.0,
        cosineExponent: 4.0,
      };
    case 'anamorphic-oval-falloff':
      return {
        vignetteScale: 0.96,
        spotlightLift: 0.05,
        softnessScale: 1.0,
        ovalBias: 0.68,
        cosineExponent: 3.6,
      };
    case 'center-key-spotlight':
      return {
        vignetteScale: 0.82,
        spotlightLift: 0.24,
        softnessScale: 0.72,
        ovalBias: 0.94,
        cosineExponent: 3.2,
      };
    case 'edge-soft-feather':
      return {
        vignetteScale: 0.68,
        spotlightLift: 0.08,
        softnessScale: 1.35,
        ovalBias: 0.9,
        cosineExponent: 2.8,
      };
    default:
      return {
        vignetteScale: 1.0,
        spotlightLift: 0.04,
        softnessScale: 0.85,
        ovalBias: 1.0,
        cosineExponent: 4.0,
      };
  }
}

/**
 * Compute radial falloff mask in [0..1] (0 at optical center, 1 at far corners)
 * combining anamorphic oval geometry (`roundness`) and cosine-4th optical rolloff.
 */
function computeRadialOpticalMask(
  nx: number,
  ny: number,
  midpointNorm: number,
  featherNorm: number,
  roundnessNorm: number,
  profile: OpticalVignetteModeProfile,
): number {
  // Lower roundness compresses vertical distance relative to horizontal for anamorphic oval shape
  const ovalFactor = clampFinite(roundnessNorm * profile.ovalBias, 0.75, 0.2, 1.0);
  const dx = nx * (0.72 + 0.28 * ovalFactor);
  const dy = ny / Math.max(0.42, 0.52 + 0.48 * ovalFactor);
  const dist = Math.sqrt(dx * dx + dy * dy);

  const halfFeather = Math.max(0.08, featherNorm * 0.55);
  const innerEdge = Math.max(0, midpointNorm - halfFeather * 0.75);
  const outerEdge = Math.min(1.85, midpointNorm + halfFeather * 1.15);
  const smoothMask = smoothstep(innerEdge, outerEdge, dist);

  // Physical cosine-4th optical falloff curve: 1 - cos^n(theta)
  const theta = Math.min(Math.PI * 0.46, dist * 0.82);
  const cosVal = Math.cos(theta);
  const cosineFalloff = clamp01(1 - Math.pow(Math.max(0, cosVal), profile.cosineExponent));

  return clamp01(smoothMask * 0.58 + cosineFalloff * 0.42);
}

/**
 * Separable horizontal + vertical weighted box blur for optical edge softness.
 * Pure, deterministic, non-mutating, operates on RGB channels only.
 */
function computeSeparableEdgeBlurRgb(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  radius: number,
): Float32Array {
  const pixelCount = width * height;
  const horiz = new Float32Array(pixelCount * 3);
  const blurred = new Float32Array(pixelCount * 3);
  const safeRadius = Math.max(1, Math.min(8, Math.round(radius)));

  // Horizontal pass with triangular tent weights for smoother optical rolloff
  for (let y = 0; y < height; y += 1) {
    const rowOffset = y * width;
    for (let x = 0; x < width; x += 1) {
      let sumR = 0;
      let sumG = 0;
      let sumB = 0;
      let weightSum = 0;

      for (let k = -safeRadius; k <= safeRadius; k += 1) {
        const sx = x + k < 0 ? 0 : x + k >= width ? width - 1 : x + k;
        const w = safeRadius + 1 - Math.abs(k);
        const srcIdx = (rowOffset + sx) * 4;
        sumR += rgba[srcIdx] * w;
        sumG += rgba[srcIdx + 1] * w;
        sumB += rgba[srcIdx + 2] * w;
        weightSum += w;
      }

      const dstIdx = (rowOffset + x) * 3;
      const invW = 1 / weightSum;
      horiz[dstIdx] = sumR * invW;
      horiz[dstIdx + 1] = sumG * invW;
      horiz[dstIdx + 2] = sumB * invW;
    }
  }

  // Vertical pass
  for (let y = 0; y < height; y += 1) {
    const rowOffset = y * width;
    for (let x = 0; x < width; x += 1) {
      let sumR = 0;
      let sumG = 0;
      let sumB = 0;
      let weightSum = 0;

      for (let k = -safeRadius; k <= safeRadius; k += 1) {
        const sy = y + k < 0 ? 0 : y + k >= height ? height - 1 : y + k;
        const w = safeRadius + 1 - Math.abs(k);
        const srcIdx = (sy * width + x) * 3;
        sumR += horiz[srcIdx] * w;
        sumG += horiz[srcIdx + 1] * w;
        sumB += horiz[srcIdx + 2] * w;
        weightSum += w;
      }

      const dstIdx = (rowOffset + x) * 3;
      const invW = 1 / weightSum;
      blurred[dstIdx] = sumR * invW;
      blurred[dstIdx + 1] = sumG * invW;
      blurred[dstIdx + 2] = sumB * invW;
    }
  }

  return blurred;
}

/**
 * Pure non-mutating RGBA frame processor for Optical Vignette Falloff,
 * Anamorphic Edge Softness & Center Spotlight.
 *
 * - Exact bit-identical bypass (returns fresh copy equal to input) when `!enabled || mix === 0`.
 * - Preserves alpha channel verbatim on every pixel.
 */
export function processVideoOpticalVignetteSpotlightRgba(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  config?: Partial<VideoOpticalVignetteSpotlightConfig> | null,
): Uint8ClampedArray {
  const out = new Uint8ClampedArray(rgba.length);
  out.set(rgba);

  const safeW = Math.max(0, Math.floor(width));
  const safeH = Math.max(0, Math.floor(height));
  const pixelCount = safeW * safeH;
  if (pixelCount <= 0 || rgba.length < pixelCount * 4) {
    return out;
  }

  const norm = sanitizeVideoOpticalVignetteSpotlightConfig(config);
  if (!norm.enabled || norm.mix <= 0) {
    return out;
  }

  const profile = resolveOpticalVignetteModeProfile(norm.mode);
  const mixNorm = norm.mix / 100;
  const vignetteNorm = (norm.vignetteStrength / 100) * profile.vignetteScale;
  const midpointNorm = norm.midpoint / 100;
  const roundnessNorm = norm.roundness / 100;
  const featherNorm = norm.feather / 100;
  const edgeSoftnessNorm = clamp01((norm.edgeSoftness / 100) * profile.softnessScale);
  const centerXNorm = norm.centerX / 100;
  const centerYNorm = norm.centerY / 100;

  const blurRadius = edgeSoftnessNorm > 0.01 ? Math.max(1, Math.round(edgeSoftnessNorm * 6)) : 0;
  const blurredRgb =
    blurRadius > 0 ? computeSeparableEdgeBlurRgb(rgba, safeW, safeH, blurRadius) : null;

  const invHalfW = safeW > 1 ? 2 / (safeW - 1) : 0;
  const invHalfH = safeH > 1 ? 2 / (safeH - 1) : 0;
  const cxPx = centerXNorm * Math.max(0, safeW - 1);
  const cyPx = centerYNorm * Math.max(0, safeH - 1);

  for (let y = 0; y < safeH; y += 1) {
    const ny = (y - cyPx) * invHalfH;
    const rowOffset = y * safeW;

    for (let x = 0; x < safeW; x += 1) {
      const nx = (x - cxPx) * invHalfW;
      const radialMask = computeRadialOpticalMask(
        nx,
        ny,
        midpointNorm,
        featherNorm,
        roundnessNorm,
        profile,
      );

      const pixelIndex = rowOffset + x;
      const idx = pixelIndex * 4;
      const srcR = rgba[idx] / 255;
      const srcG = rgba[idx + 1] / 255;
      const srcB = rgba[idx + 2] / 255;

      // 1. Separable edge-softness blend weighted by radial falloff mask
      let r = srcR;
      let g = srcG;
      let b = srcB;
      if (blurredRgb) {
        const blurWeight = clamp01(radialMask * edgeSoftnessNorm);
        const bIdx = pixelIndex * 3;
        r = srcR + (blurredRgb[bIdx] / 255 - srcR) * blurWeight;
        g = srcG + (blurredRgb[bIdx + 1] / 255 - srcG) * blurWeight;
        b = srcB + (blurredRgb[bIdx + 2] / 255 - srcB) * blurWeight;
      }

      // 2. Cosine-4th vignette gain (positive darkens corners, negative lifts corners)
      let gain = 1;
      if (vignetteNorm >= 0) {
        gain = Math.max(0.08, 1 - vignetteNorm * radialMask * 0.82);
      } else {
        gain = 1 + Math.abs(vignetteNorm) * radialMask * 0.42;
      }

      // 3. Center key spotlight luminance lift anchored around (centerX, centerY)
      const centerMask = Math.pow(1 - radialMask, 1.6);
      const spotlightGain = 1 + profile.spotlightLift * centerMask;

      const totalGain = gain * spotlightGain;
      const wetR = softHighlightRollOff(r * totalGain);
      const wetG = softHighlightRollOff(g * totalGain);
      const wetB = softHighlightRollOff(b * totalGain);

      // 4. Dry/wet mix blend with verbatim alpha preservation
      const finalR = srcR + (wetR - srcR) * mixNorm;
      const finalG = srcG + (wetG - srcG) * mixNorm;
      const finalB = srcB + (wetB - srcB) * mixNorm;

      out[idx] = Math.round(clamp01(finalR) * 255);
      out[idx + 1] = Math.round(clamp01(finalG) * 255);
      out[idx + 2] = Math.round(clamp01(finalB) * 255);
      out[idx + 3] = rgba[idx + 3];
    }
  }

  return out;
}

/**
 * Deterministic telemetry analyzer for Optical Vignette Falloff,
 * Anamorphic Edge Softness & Center Spotlight.
 */
export function analyzeVideoOpticalVignetteSpotlightTelemetry(
  rgba: Uint8ClampedArray | null | undefined,
  width: number,
  height: number,
  config?: Partial<VideoOpticalVignetteSpotlightConfig> | null,
): VideoOpticalVignetteSpotlightTelemetry {
  const norm = sanitizeVideoOpticalVignetteSpotlightConfig(config);
  if (!norm.enabled || norm.mix <= 0) {
    return Object.freeze({
      bypassed: true,
      mode: norm.mode,
      cornerAttenuationDb: 0,
      centerLiftPct: 0,
      edgeSoftnessPx: 0,
      radialCoveragePct: 0,
      meanLumaDelta: 0,
    });
  }

  const profile = resolveOpticalVignetteModeProfile(norm.mode);
  const mixNorm = norm.mix / 100;
  const vignetteNorm = (norm.vignetteStrength / 100) * profile.vignetteScale;
  const cornerGain =
    vignetteNorm >= 0
      ? Math.max(0.08, 1 - vignetteNorm * 0.82 * mixNorm)
      : 1 + Math.abs(vignetteNorm) * 0.42 * mixNorm;
  const cornerAttenuationDb = roundTo(20 * Math.log10(Math.max(0.05, cornerGain)), 2);
  const centerLiftPct = roundTo(profile.spotlightLift * 100 * mixNorm, 2);
  const edgeSoftnessPx = roundTo(
    clamp01((norm.edgeSoftness / 100) * profile.softnessScale) * 6 * mixNorm,
    2,
  );

  const safeW = Math.max(0, Math.floor(width));
  const safeH = Math.max(0, Math.floor(height));
  const pixelCount = safeW * safeH;

  if (rgba && pixelCount > 0 && rgba.length >= pixelCount * 4) {
    const midpointNorm = norm.midpoint / 100;
    const roundnessNorm = norm.roundness / 100;
    const featherNorm = norm.feather / 100;
    const invHalfW = safeW > 1 ? 2 / (safeW - 1) : 0;
    const invHalfH = safeH > 1 ? 2 / (safeH - 1) : 0;
    const cxPx = (norm.centerX / 100) * Math.max(0, safeW - 1);
    const cyPx = (norm.centerY / 100) * Math.max(0, safeH - 1);

    let coveredPixels = 0;
    for (let y = 0; y < safeH; y += 1) {
      const ny = (y - cyPx) * invHalfH;
      for (let x = 0; x < safeW; x += 1) {
        const nx = (x - cxPx) * invHalfW;
        const mask = computeRadialOpticalMask(
          nx,
          ny,
          midpointNorm,
          featherNorm,
          roundnessNorm,
          profile,
        );
        if (mask >= 0.25) {
          coveredPixels += 1;
        }
      }
    }

    const processed = processVideoOpticalVignetteSpotlightRgba(rgba, safeW, safeH, norm);
    let lumaDeltaSum = 0;
    for (let p = 0; p < pixelCount; p += 1) {
      const idx = p * 4;
      const srcLuma = 0.2126 * rgba[idx] + 0.7152 * rgba[idx + 1] + 0.0722 * rgba[idx + 2];
      const dstLuma =
        0.2126 * processed[idx] + 0.7152 * processed[idx + 1] + 0.0722 * processed[idx + 2];
      lumaDeltaSum += Math.abs(dstLuma - srcLuma);
    }

    return Object.freeze({
      bypassed: false,
      mode: norm.mode,
      cornerAttenuationDb,
      centerLiftPct,
      edgeSoftnessPx,
      radialCoveragePct: roundTo((coveredPixels / pixelCount) * 100, 2),
      meanLumaDelta: roundTo(lumaDeltaSum / pixelCount, 2),
    });
  }

  return Object.freeze({
    bypassed: false,
    mode: norm.mode,
    cornerAttenuationDb,
    centerLiftPct,
    edgeSoftnessPx,
    radialCoveragePct: 0,
    meanLumaDelta: 0,
  });
}

/**
 * Deterministic FFmpeg filtergraph builder for Optical Vignette Falloff,
 * Anamorphic Edge Softness & Center Spotlight.
 * Returns `'null'` on bypass, otherwise a valid FFmpeg filtergraph using `vignette`, optional `gblur`, and `eq`.
 */
export function buildVideoOpticalVignetteSpotlightFiltergraph(
  config?: Partial<VideoOpticalVignetteSpotlightConfig> | null,
): string {
  const norm = sanitizeVideoOpticalVignetteSpotlightConfig(config);
  if (!norm.enabled || norm.mix <= 0) {
    return 'null';
  }

  const profile = resolveOpticalVignetteModeProfile(norm.mode);
  const mixNorm = norm.mix / 100;
  const effectiveStrength = Math.abs(norm.vignetteStrength) * profile.vignetteScale * mixNorm;
  const angleRad = roundTo(
    clampFinite(0.12 + (effectiveStrength / 100) * 1.18, 0.45, 0.1, 1.45),
    3,
  );
  const modeArg = norm.vignetteStrength >= 0 ? 'forward' : 'backward';
  const aspectRatio = roundTo(
    clampFinite((norm.roundness / 100) * profile.ovalBias, 0.75, 0.25, 1.0),
    3,
  );
  const x0Expr = `w*${roundTo(norm.centerX / 100, 3).toFixed(3)}`;
  const y0Expr = `h*${roundTo(norm.centerY / 100, 3).toFixed(3)}`;

  const filters: string[] = [
    `vignette=angle=${angleRad.toFixed(3)}:mode=${modeArg}:aspect=${aspectRatio.toFixed(3)}:x0=${x0Expr}:y0=${y0Expr}`,
  ];

  const effSoftness = clamp01((norm.edgeSoftness / 100) * profile.softnessScale) * mixNorm;
  if (effSoftness > 0.02) {
    const sigma = roundTo(clampFinite(0.35 + effSoftness * 2.8, 0.5, 0.2, 4.5), 2);
    filters.push(`gblur=sigma=${sigma.toFixed(2)}`);
  }

  const brightnessLift = roundTo(
    clampFinite(profile.spotlightLift * 0.28 * mixNorm, 0, 0, 0.12),
    3,
  );
  const contrastAdj = roundTo(
    clampFinite(1 + (norm.vignetteStrength / 100) * 0.06 * mixNorm, 1, 0.9, 1.12),
    3,
  );
  filters.push(`eq=brightness=${brightnessLift.toFixed(3)}:contrast=${contrastAdj.toFixed(3)}`);

  return filters.join(',');
}

/**
 * Concise one-line human-readable telemetry summary of the active Optical Vignette & Spotlight state.
 */
export function summarizeVideoOpticalVignetteSpotlightConfig(
  config?: Partial<VideoOpticalVignetteSpotlightConfig> | null,
): string {
  const norm = sanitizeVideoOpticalVignetteSpotlightConfig(config);
  if (!norm.enabled || norm.mix <= 0) {
    return 'Bypass (no optical vignette or spotlight)';
  }

  const modeLabel = getVideoOpticalVignetteSpotlightModeLabel(norm.mode);
  const strengthSign = norm.vignetteStrength >= 0 ? '+' : '';

  return `${modeLabel} · Vignette ${strengthSign}${Math.round(norm.vignetteStrength)}% · Mid ${Math.round(norm.midpoint)}% · Round ${Math.round(norm.roundness)}% · Feather ${Math.round(norm.feather)}% · Soft ${Math.round(norm.edgeSoftness)}% · Center (${Math.round(norm.centerX)}%,${Math.round(norm.centerY)}%) · Mix ${Math.round(norm.mix)}%`;
}
