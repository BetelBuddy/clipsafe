/**
 * Pro-NLE Phase 118 — Video Anamorphic Streak Flare, Edge Chromatic Dispersion & Oval Bokeh Optical Engine
 *
 * Pure, zero-dependency, deeply frozen, deterministic, CodeQL-clean RGBA optical engine:
 * - 4 switch-validated optical modes: Panavision Blue Streak, Cooke Amber Flare, Oval Bokeh Edge, Edge Chromatic Fringe
 * - 4 deeply frozen studio presets backed by ReadonlyMap with prototype-safe lookup returning null for unknown/prototype keys
 * - O(W·H) bidirectional horizontal specular streak convolution above `streakThreshold` with exponential decay
 * - Elliptical `squeezeRatio`-weighted radial edge falloff for vertically elongated oval bokeh softening
 *   and lateral Red/Blue chromatic edge dispersion (`edgeChromaticShift` px)
 * - Exact bit-identical non-mutating bypass, verbatim alpha preservation, deterministic telemetry,
 *   safe FFmpeg filtergraph builder (`'null'` on bypass), and concise human-readable summary
 */

export type VideoAnamorphicOpticsMode =
  | 'blue-streak-flare'
  | 'amber-vintage-flare'
  | 'oval-bokeh-edge'
  | 'edge-chromatic-fringe';

export type VideoAnamorphicOpticsPresetId =
  | 'panavision-blue-streak'
  | 'cooke-amber-anamorphic'
  | 'vintage-2x-oval-bokeh'
  | 'cinema-edge-prism';

export interface VideoAnamorphicOpticsConfig {
  readonly enabled: boolean;
  readonly mode: VideoAnamorphicOpticsMode;
  /** Horizontal anamorphic streak flare intensity (0..100%). */
  readonly streakIntensity: number;
  /** Specular highlight luminance threshold for streak extraction (140..250). */
  readonly streakThreshold: number;
  /** Horizontal streak tail length & decay reach (10..100%). */
  readonly streakLength: number;
  /** Elliptical edge oval bokeh softening strength (0..100%). */
  readonly ovalBokehBlur: number;
  /** Lateral Red/Blue chromatic edge dispersion shift in pixels (0..12 px). */
  readonly edgeChromaticShift: number;
  /** Anamorphic optical squeeze aspect factor (1.33..2.0x). */
  readonly squeezeRatio: number;
  /** Parallel dry/wet optical blend (0..100%). */
  readonly mix: number;
}

export interface VideoAnamorphicOpticsPreset {
  readonly id: VideoAnamorphicOpticsPresetId;
  readonly label: string;
  readonly description: string;
  readonly config: VideoAnamorphicOpticsConfig;
}

export interface VideoAnamorphicOpticsTelemetry {
  readonly isBypassed: boolean;
  readonly mode: VideoAnamorphicOpticsMode;
  readonly pixelCount: number;
  readonly specularHighlightCoveragePct: number;
  readonly meanLumaBefore: number;
  readonly meanLumaAfter: number;
  readonly streakEnergyDelta: number;
  readonly edgeChromaticDelta: number;
  readonly ovalSoftnessDelta: number;
  readonly squeezeRatio: number;
  readonly effectiveMixPct: number;
}

export const VIDEO_ANAMORPHIC_OPTICS_BOUNDS = Object.freeze({
  streakIntensity: Object.freeze({ min: 0, max: 100, defaultValue: 0 }),
  streakThreshold: Object.freeze({ min: 140, max: 250, defaultValue: 200 }),
  streakLength: Object.freeze({ min: 10, max: 100, defaultValue: 55 }),
  ovalBokehBlur: Object.freeze({ min: 0, max: 100, defaultValue: 0 }),
  edgeChromaticShift: Object.freeze({ min: 0, max: 12, defaultValue: 0 }),
  squeezeRatio: Object.freeze({ min: 1.33, max: 2.0, defaultValue: 1.8 }),
  mix: Object.freeze({ min: 0, max: 100, defaultValue: 0 }),
});

export const VIDEO_ANAMORPHIC_OPTICS_MODES: readonly VideoAnamorphicOpticsMode[] = Object.freeze([
  'blue-streak-flare',
  'amber-vintage-flare',
  'oval-bokeh-edge',
  'edge-chromatic-fringe',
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

function screenBlend(base: number, layer: number): number {
  return 1 - (1 - base) * (1 - layer);
}

export function normalizeVideoAnamorphicOpticsMode(value: unknown): VideoAnamorphicOpticsMode {
  switch (value) {
    case 'blue-streak-flare':
    case 'amber-vintage-flare':
    case 'oval-bokeh-edge':
    case 'edge-chromatic-fringe':
      return value;
    default:
      return 'blue-streak-flare';
  }
}

export function getVideoAnamorphicOpticsModeLabel(mode: VideoAnamorphicOpticsMode): string {
  switch (mode) {
    case 'blue-streak-flare':
      return 'Blue Streak Flare';
    case 'amber-vintage-flare':
      return 'Amber Vintage Flare';
    case 'oval-bokeh-edge':
      return 'Oval Bokeh Edge';
    case 'edge-chromatic-fringe':
      return 'Edge Chromatic Fringe';
    default:
      return 'Blue Streak Flare';
  }
}

export function createBypassVideoAnamorphicOpticsConfig(): VideoAnamorphicOpticsConfig {
  return Object.freeze({
    enabled: false,
    mode: 'blue-streak-flare',
    streakIntensity: VIDEO_ANAMORPHIC_OPTICS_BOUNDS.streakIntensity.defaultValue,
    streakThreshold: VIDEO_ANAMORPHIC_OPTICS_BOUNDS.streakThreshold.defaultValue,
    streakLength: VIDEO_ANAMORPHIC_OPTICS_BOUNDS.streakLength.defaultValue,
    ovalBokehBlur: VIDEO_ANAMORPHIC_OPTICS_BOUNDS.ovalBokehBlur.defaultValue,
    edgeChromaticShift: VIDEO_ANAMORPHIC_OPTICS_BOUNDS.edgeChromaticShift.defaultValue,
    squeezeRatio: VIDEO_ANAMORPHIC_OPTICS_BOUNDS.squeezeRatio.defaultValue,
    mix: VIDEO_ANAMORPHIC_OPTICS_BOUNDS.mix.defaultValue,
  });
}

export function sanitizeVideoAnamorphicOpticsConfig(
  input?: Partial<VideoAnamorphicOpticsConfig> | null,
): VideoAnamorphicOpticsConfig {
  const bypass = createBypassVideoAnamorphicOpticsConfig();
  if (!input || typeof input !== 'object') {
    return bypass;
  }

  return Object.freeze({
    enabled: Boolean(input.enabled),
    mode: normalizeVideoAnamorphicOpticsMode(input.mode),
    streakIntensity: roundTo(
      clampFinite(
        input.streakIntensity,
        VIDEO_ANAMORPHIC_OPTICS_BOUNDS.streakIntensity.min,
        VIDEO_ANAMORPHIC_OPTICS_BOUNDS.streakIntensity.max,
        bypass.streakIntensity,
      ),
      1,
    ),
    streakThreshold: Math.round(
      clampFinite(
        input.streakThreshold,
        VIDEO_ANAMORPHIC_OPTICS_BOUNDS.streakThreshold.min,
        VIDEO_ANAMORPHIC_OPTICS_BOUNDS.streakThreshold.max,
        bypass.streakThreshold,
      ),
    ),
    streakLength: roundTo(
      clampFinite(
        input.streakLength,
        VIDEO_ANAMORPHIC_OPTICS_BOUNDS.streakLength.min,
        VIDEO_ANAMORPHIC_OPTICS_BOUNDS.streakLength.max,
        bypass.streakLength,
      ),
      1,
    ),
    ovalBokehBlur: roundTo(
      clampFinite(
        input.ovalBokehBlur,
        VIDEO_ANAMORPHIC_OPTICS_BOUNDS.ovalBokehBlur.min,
        VIDEO_ANAMORPHIC_OPTICS_BOUNDS.ovalBokehBlur.max,
        bypass.ovalBokehBlur,
      ),
      1,
    ),
    edgeChromaticShift: roundTo(
      clampFinite(
        input.edgeChromaticShift,
        VIDEO_ANAMORPHIC_OPTICS_BOUNDS.edgeChromaticShift.min,
        VIDEO_ANAMORPHIC_OPTICS_BOUNDS.edgeChromaticShift.max,
        bypass.edgeChromaticShift,
      ),
      1,
    ),
    squeezeRatio: roundTo(
      clampFinite(
        input.squeezeRatio,
        VIDEO_ANAMORPHIC_OPTICS_BOUNDS.squeezeRatio.min,
        VIDEO_ANAMORPHIC_OPTICS_BOUNDS.squeezeRatio.max,
        bypass.squeezeRatio,
      ),
      2,
    ),
    mix: roundTo(
      clampFinite(
        input.mix,
        VIDEO_ANAMORPHIC_OPTICS_BOUNDS.mix.min,
        VIDEO_ANAMORPHIC_OPTICS_BOUNDS.mix.max,
        bypass.mix,
      ),
      1,
    ),
  });
}

export function isVideoAnamorphicOpticsBypassed(config: VideoAnamorphicOpticsConfig): boolean {
  return (
    !config.enabled ||
    config.mix <= 0 ||
    (config.streakIntensity <= 0 && config.ovalBokehBlur <= 0 && config.edgeChromaticShift <= 0)
  );
}

const RAW_PRESETS: readonly VideoAnamorphicOpticsPreset[] = [
  Object.freeze({
    id: 'panavision-blue-streak' as const,
    label: 'Panavision Blue Streak',
    description:
      'Signature C-Series 2x cyan-blue horizontal specular streaks with subtle edge oval softening and crisp center acuity.',
    config: sanitizeVideoAnamorphicOpticsConfig({
      enabled: true,
      mode: 'blue-streak-flare',
      streakIntensity: 74,
      streakThreshold: 196,
      streakLength: 78,
      ovalBokehBlur: 28,
      edgeChromaticShift: 2.5,
      squeezeRatio: 2.0,
      mix: 100,
    }),
  }),
  Object.freeze({
    id: 'cooke-amber-anamorphic' as const,
    label: 'Cooke Amber Anamorphic',
    description:
      'Warm golden-amber vintage coating streaks with 1.8x full-frame elliptical falloff and gentle peripheral chromatic roll-off.',
    config: sanitizeVideoAnamorphicOpticsConfig({
      enabled: true,
      mode: 'amber-vintage-flare',
      streakIntensity: 68,
      streakThreshold: 188,
      streakLength: 66,
      ovalBokehBlur: 34,
      edgeChromaticShift: 2.0,
      squeezeRatio: 1.8,
      mix: 95,
    }),
  }),
  Object.freeze({
    id: 'vintage-2x-oval-bokeh' as const,
    label: 'Vintage 2x Oval Bokeh',
    description:
      'Pronounced 2.0x vertical elliptical edge bokeh softening with restrained specular streaks for dreamy widescreen portraits.',
    config: sanitizeVideoAnamorphicOpticsConfig({
      enabled: true,
      mode: 'oval-bokeh-edge',
      streakIntensity: 26,
      streakThreshold: 212,
      streakLength: 42,
      ovalBokehBlur: 76,
      edgeChromaticShift: 3.0,
      squeezeRatio: 2.0,
      mix: 92,
    }),
  }),
  Object.freeze({
    id: 'cinema-edge-prism' as const,
    label: 'Cinema Edge Prism',
    description:
      'Pronounced lateral R/B edge chromatic dispersion paired with 1.5x anamorphic fringe glow for stylized music videos and sci-fi.',
    config: sanitizeVideoAnamorphicOpticsConfig({
      enabled: true,
      mode: 'edge-chromatic-fringe',
      streakIntensity: 52,
      streakThreshold: 192,
      streakLength: 58,
      ovalBokehBlur: 38,
      edgeChromaticShift: 7.5,
      squeezeRatio: 1.5,
      mix: 90,
    }),
  }),
];

export const VIDEO_ANAMORPHIC_OPTICS_PRESETS: readonly VideoAnamorphicOpticsPreset[] =
  Object.freeze(RAW_PRESETS);

export const VIDEO_ANAMORPHIC_OPTICS_PRESET_MAP: ReadonlyMap<
  VideoAnamorphicOpticsPresetId,
  VideoAnamorphicOpticsPreset
> = new Map<VideoAnamorphicOpticsPresetId, VideoAnamorphicOpticsPreset>(
  VIDEO_ANAMORPHIC_OPTICS_PRESETS.map((preset) => [preset.id, preset]),
);

/**
 * Prototype-safe preset lookup returning null for unknown or prototype keys.
 */
export function getVideoAnamorphicOpticsPresetById(
  id: string | null | undefined,
): VideoAnamorphicOpticsPreset | null {
  if (typeof id !== 'string' || id.length === 0) return null;
  switch (id) {
    case 'panavision-blue-streak':
    case 'cooke-amber-anamorphic':
    case 'vintage-2x-oval-bokeh':
    case 'cinema-edge-prism':
      return VIDEO_ANAMORPHIC_OPTICS_PRESET_MAP.get(id) ?? null;
    default:
      return null;
  }
}

/**
 * O(W·H) separable anisotropic box blur for vertically elongated oval bokeh.
 */
function boxBlurAnisotropic(
  src: Float32Array,
  dst: Float32Array,
  tmp: Float32Array,
  width: number,
  height: number,
  radiusX: number,
  radiusY: number,
): void {
  const rx = Math.max(0, Math.min(radiusX, Math.max(0, width - 1)));
  const ry = Math.max(0, Math.min(radiusY, Math.max(0, height - 1)));

  // Horizontal pass: src -> tmp
  if (rx <= 0) {
    tmp.set(src);
  } else {
    const windowSizeX = rx * 2 + 1;
    const invX = 1 / windowSizeX;
    for (let y = 0; y < height; y++) {
      const rowOffset = y * width;
      let sum = 0;
      for (let k = -rx; k <= rx; k++) {
        const cx = k < 0 ? 0 : k >= width ? width - 1 : k;
        sum += src[rowOffset + cx];
      }
      tmp[rowOffset] = sum * invX;
      for (let x = 1; x < width; x++) {
        const removeX = x - rx - 1 < 0 ? 0 : x - rx - 1;
        const addX = x + rx >= width ? width - 1 : x + rx;
        sum += src[rowOffset + addX] - src[rowOffset + removeX];
        tmp[rowOffset + x] = sum * invX;
      }
    }
  }

  // Vertical pass: tmp -> dst
  if (ry <= 0) {
    dst.set(tmp);
  } else {
    const windowSizeY = ry * 2 + 1;
    const invY = 1 / windowSizeY;
    for (let x = 0; x < width; x++) {
      let sum = 0;
      for (let k = -ry; k <= ry; k++) {
        const cy = k < 0 ? 0 : k >= height ? height - 1 : k;
        sum += tmp[cy * width + x];
      }
      dst[x] = sum * invY;
      for (let y = 1; y < height; y++) {
        const removeY = y - ry - 1 < 0 ? 0 : y - ry - 1;
        const addY = y + ry >= height ? height - 1 : y + ry;
        sum += tmp[addY * width + x] - tmp[removeY * width + x];
        dst[y * width + x] = sum * invY;
      }
    }
  }
}

/**
 * Sample a horizontal channel value with linear interpolation and clamped edge bounds.
 */
function sampleRowLinear(
  channel: Float32Array,
  rowOffset: number,
  width: number,
  xFloat: number,
): number {
  if (xFloat <= 0) return channel[rowOffset];
  const maxX = width - 1;
  if (xFloat >= maxX) return channel[rowOffset + maxX];
  const x0 = Math.floor(xFloat);
  const x1 = x0 + 1;
  const frac = xFloat - x0;
  return channel[rowOffset + x0] * (1 - frac) + channel[rowOffset + x1] * frac;
}

/**
 * Non-mutating deterministic RGBA processor for anamorphic streak flare, oval edge bokeh,
 * and lateral R/B chromatic edge dispersion.
 * Returns an exact bit-identical copy when bypassed and preserves alpha verbatim.
 */
export function processVideoAnamorphicOpticsRgba(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  inputConfig?: Partial<VideoAnamorphicOpticsConfig> | null,
): Uint8ClampedArray {
  const out = new Uint8ClampedArray(rgba);
  const w = Number.isFinite(width) && width > 0 ? Math.floor(width) : 0;
  const h = Number.isFinite(height) && height > 0 ? Math.floor(height) : 0;
  const pixelCount = w * h;

  if (pixelCount <= 0 || rgba.length < pixelCount * 4) {
    return out;
  }

  const config = sanitizeVideoAnamorphicOpticsConfig(inputConfig);
  if (isVideoAnamorphicOpticsBypassed(config)) {
    return out;
  }

  const mixFactor = config.mix / 100;
  const thresholdNorm = config.streakThreshold / 255;
  const invThresholdSpan = 1 / Math.max(0.02, 1 - thresholdNorm);
  const squeeze = config.squeezeRatio;

  // Mode-specific optical weighting & streak spectral tint
  let streakTintR = 0.24;
  let streakTintG = 0.72;
  let streakTintB = 1.32;
  let streakModeGain = 1.0;
  let bokehModeGain = 1.0;
  let chromaModeGain = 1.0;

  switch (config.mode) {
    case 'blue-streak-flare':
      streakTintR = 0.22;
      streakTintG = 0.74;
      streakTintB = 1.38;
      streakModeGain = 1.15;
      break;
    case 'amber-vintage-flare':
      streakTintR = 1.34;
      streakTintG = 0.86;
      streakTintB = 0.28;
      streakModeGain = 1.12;
      break;
    case 'oval-bokeh-edge':
      streakTintR = 0.78;
      streakTintG = 0.88;
      streakTintB = 1.08;
      streakModeGain = 0.8;
      bokehModeGain = 1.25;
      break;
    case 'edge-chromatic-fringe':
      streakTintR = 0.96;
      streakTintG = 0.62;
      streakTintB = 1.26;
      streakModeGain = 0.92;
      chromaModeGain = 1.28;
      break;
  }

  const streakStrength = (config.streakIntensity / 100) * streakModeGain;
  const ovalStrength = clampUnit((config.ovalBokehBlur / 100) * bokehModeGain);
  const chromaShiftPx = config.edgeChromaticShift * chromaModeGain;

  // 1. De-interleave normalized RGB planes
  const planeR = new Float32Array(pixelCount);
  const planeG = new Float32Array(pixelCount);
  const planeB = new Float32Array(pixelCount);
  const streakMask = new Float32Array(pixelCount);

  for (let i = 0; i < pixelCount; i++) {
    const idx = i * 4;
    const r = rgba[idx] / 255;
    const g = rgba[idx + 1] / 255;
    const b = rgba[idx + 2] / 255;
    planeR[i] = r;
    planeG[i] = g;
    planeB[i] = b;

    if (streakStrength > 0) {
      const luma = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      const peak = Math.max(luma, Math.max(r, Math.max(g, b)) * 0.85);
      if (peak > thresholdNorm) {
        const excess = clampUnit((peak - thresholdNorm) * invThresholdSpan);
        streakMask[i] = excess * excess;
      }
    }
  }

  // 2. Bidirectional horizontal exponential streak convolution (O(W·H))
  const streakEnergy = new Float32Array(pixelCount);
  if (streakStrength > 0) {
    const effectiveSpanPx = Math.max(2, (config.streakLength / 100) * Math.max(8, w * 0.45));
    const decay = Math.exp(-1 / effectiveSpanPx);
    const forward = new Float32Array(w);
    const backward = new Float32Array(w);

    for (let y = 0; y < h; y++) {
      const rowOffset = y * w;
      let accFwd = 0;
      for (let x = 0; x < w; x++) {
        accFwd = Math.max(streakMask[rowOffset + x], accFwd * decay);
        forward[x] = accFwd;
      }
      let accBwd = 0;
      for (let x = w - 1; x >= 0; x--) {
        accBwd = Math.max(streakMask[rowOffset + x], accBwd * decay);
        backward[x] = accBwd;
      }
      for (let x = 0; x < w; x++) {
        // Combine causal and anti-causal tails for symmetric anamorphic flare streak
        streakEnergy[rowOffset + x] = clampUnit(
          Math.max(forward[x], backward[x]) * 0.72 + (forward[x] + backward[x]) * 0.28,
        );
      }
    }
  }

  // 3. Vertically elongated oval bokeh planes (only computed when ovalBokehBlur > 0)
  let bokehR: Float32Array | null = null;
  let bokehG: Float32Array | null = null;
  let bokehB: Float32Array | null = null;

  if (ovalStrength > 0) {
    const baseRadius = Math.max(1, Math.round(1 + (config.ovalBokehBlur / 100) * 5));
    const radiusY = Math.max(1, Math.round(baseRadius * squeeze));
    const radiusX = Math.max(1, Math.round(baseRadius / Math.max(1, squeeze * 0.85)));
    bokehR = new Float32Array(pixelCount);
    bokehG = new Float32Array(pixelCount);
    bokehB = new Float32Array(pixelCount);
    const tmp = new Float32Array(pixelCount);

    boxBlurAnisotropic(planeR, bokehR, tmp, w, h, radiusX, radiusY);
    boxBlurAnisotropic(planeG, bokehG, tmp, w, h, radiusX, radiusY);
    boxBlurAnisotropic(planeB, bokehB, tmp, w, h, radiusX, radiusY);
  }

  // 4. Composite elliptical edge falloff, lateral R/B chromatic dispersion, oval bokeh, streak flare, and dry/wet mix
  const cx = w * 0.5;
  const cy = h * 0.5;
  const invCx = cx > 0 ? 1 / cx : 1;
  const invCy = cy > 0 ? 1 / cy : 1;
  // Elliptical squeeze weighting widens the horizontal optical sweet-spot per squeezeRatio
  const horizWeight = 1 / Math.max(1, squeeze * 0.72);

  for (let y = 0; y < h; y++) {
    const rowOffset = y * w;
    const ny = (y + 0.5 - cy) * invCy;
    const nySq = ny * ny;

    for (let x = 0; x < w; x++) {
      const i = rowOffset + x;
      const idx = i * 4;
      const origR = planeR[i];
      const origG = planeG[i];
      const origB = planeB[i];

      const nx = (x + 0.5 - cx) * invCx;
      const rEllip = Math.sqrt(nx * nx * horizWeight + nySq);
      const edgeNorm = clampUnit((rEllip - 0.25) / 0.75);
      const edgeWeight = edgeNorm * edgeNorm;

      // Lateral R/B chromatic edge dispersion (Red shifts outward, Blue shifts inward, Green stays anchored)
      let procR = origR;
      let procG = origG;
      let procB = origB;

      if (chromaShiftPx > 0 && edgeWeight > 0) {
        const signedShift = chromaShiftPx * edgeWeight * (nx >= 0 ? 1 : -1);
        procR = sampleRowLinear(planeR, rowOffset, w, x + signedShift);
        procB = sampleRowLinear(planeB, rowOffset, w, x - signedShift);
      }

      // Elliptical edge oval bokeh softening
      if (bokehR && bokehG && bokehB && ovalStrength > 0 && edgeWeight > 0) {
        const bokehMix = clampUnit(edgeWeight * ovalStrength);
        const softR =
          chromaShiftPx > 0
            ? sampleRowLinear(bokehR, rowOffset, w, x + chromaShiftPx * edgeWeight * (nx >= 0 ? 1 : -1))
            : bokehR[i];
        const softG = bokehG[i];
        const softB =
          chromaShiftPx > 0
            ? sampleRowLinear(bokehB, rowOffset, w, x - chromaShiftPx * edgeWeight * (nx >= 0 ? 1 : -1))
            : bokehB[i];

        procR = procR + (softR - procR) * bokehMix;
        procG = procG + (softG - procG) * bokehMix;
        procB = procB + (softB - procB) * bokehMix;
      }

      // Horizontal anamorphic streak flare screen composite
      if (streakStrength > 0) {
        const energy = streakEnergy[i] * streakStrength * 0.85;
        if (energy > 0) {
          const flareR = clampUnit(energy * streakTintR);
          const flareG = clampUnit(energy * streakTintG);
          const flareB = clampUnit(energy * streakTintB);
          procR = screenBlend(procR, flareR);
          procG = screenBlend(procG, flareG);
          procB = screenBlend(procB, flareB);
        }
      }

      // Parallel dry/wet mix
      const finalR = origR + (clampUnit(procR) - origR) * mixFactor;
      const finalG = origG + (clampUnit(procG) - origG) * mixFactor;
      const finalB = origB + (clampUnit(procB) - origB) * mixFactor;

      out[idx] = clampByte(finalR * 255);
      out[idx + 1] = clampByte(finalG * 255);
      out[idx + 2] = clampByte(finalB * 255);
      // Preserve alpha verbatim
      out[idx + 3] = rgba[idx + 3];
    }
  }

  return out;
}

/**
 * Computes deterministic telemetry comparing before/after RGBA buffers.
 */
export function analyzeVideoAnamorphicOpticsTelemetry(
  beforeRgba: Uint8ClampedArray,
  afterRgba: Uint8ClampedArray,
  width: number,
  height: number,
  inputConfig?: Partial<VideoAnamorphicOpticsConfig> | null,
): VideoAnamorphicOpticsTelemetry {
  const config = sanitizeVideoAnamorphicOpticsConfig(inputConfig);
  const bypassed = isVideoAnamorphicOpticsBypassed(config);

  const w = Number.isFinite(width) && width > 0 ? Math.floor(width) : 0;
  const h = Number.isFinite(height) && height > 0 ? Math.floor(height) : 0;
  const pixelCount = Math.min(
    w * h,
    Math.floor(beforeRgba.length / 4),
    Math.floor(afterRgba.length / 4),
  );

  if (pixelCount <= 0) {
    return Object.freeze({
      isBypassed: bypassed,
      mode: config.mode,
      pixelCount: 0,
      specularHighlightCoveragePct: 0,
      meanLumaBefore: 0,
      meanLumaAfter: 0,
      streakEnergyDelta: 0,
      edgeChromaticDelta: 0,
      ovalSoftnessDelta: 0,
      squeezeRatio: config.squeezeRatio,
      effectiveMixPct: bypassed ? 0 : config.mix,
    });
  }

  const thresholdNorm = config.streakThreshold / 255;
  const cx = w * 0.5;
  const cy = h * 0.5;
  const invCx = cx > 0 ? 1 / cx : 1;
  const invCy = cy > 0 ? 1 / cy : 1;

  let sumLumaBefore = 0;
  let sumLumaAfter = 0;
  let specularPixels = 0;
  let edgePixels = 0;
  let sumEdgeChromaDelta = 0;
  let sumEdgeGradBefore = 0;
  let sumEdgeGradAfter = 0;

  for (let y = 0; y < h; y++) {
    const ny = (y + 0.5 - cy) * invCy;
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (i >= pixelCount) break;
      const idx = i * 4;

      const br = beforeRgba[idx] / 255;
      const bg = beforeRgba[idx + 1] / 255;
      const bb = beforeRgba[idx + 2] / 255;
      const ar = afterRgba[idx] / 255;
      const ag = afterRgba[idx + 1] / 255;
      const ab = afterRgba[idx + 2] / 255;

      const lumaB = 0.2126 * br + 0.7152 * bg + 0.0722 * bb;
      const lumaA = 0.2126 * ar + 0.7152 * ag + 0.0722 * ab;

      sumLumaBefore += lumaB;
      sumLumaAfter += lumaA;

      const peakB = Math.max(lumaB, Math.max(br, Math.max(bg, bb)) * 0.85);
      if (peakB >= thresholdNorm) {
        specularPixels += 1;
      }

      const nx = (x + 0.5 - cx) * invCx;
      const dist = Math.sqrt(nx * nx + ny * ny);
      if (dist >= 0.5) {
        edgePixels += 1;
        const rbBefore = Math.abs(br - bb);
        const rbAfter = Math.abs(ar - ab);
        sumEdgeChromaDelta += Math.abs(rbAfter - rbBefore);

        if (y + 1 < h) {
          const nextIdx = ((y + 1) * w + x) * 4;
          if (nextIdx + 2 < beforeRgba.length && nextIdx + 2 < afterRgba.length) {
            const nextLumaB =
              0.2126 * (beforeRgba[nextIdx] / 255) +
              0.7152 * (beforeRgba[nextIdx + 1] / 255) +
              0.0722 * (beforeRgba[nextIdx + 2] / 255);
            const nextLumaA =
              0.2126 * (afterRgba[nextIdx] / 255) +
              0.7152 * (afterRgba[nextIdx + 1] / 255) +
              0.0722 * (afterRgba[nextIdx + 2] / 255);
            sumEdgeGradBefore += Math.abs(nextLumaB - lumaB);
            sumEdgeGradAfter += Math.abs(nextLumaA - lumaA);
          }
        }
      }
    }
  }

  const meanLumaBefore = sumLumaBefore / pixelCount;
  const meanLumaAfter = sumLumaAfter / pixelCount;
  const edgeChromaticDelta = edgePixels > 0 ? sumEdgeChromaDelta / edgePixels : 0;
  const ovalSoftnessDelta =
    edgePixels > 0 ? (sumEdgeGradBefore - sumEdgeGradAfter) / edgePixels : 0;

  return Object.freeze({
    isBypassed: bypassed,
    mode: config.mode,
    pixelCount,
    specularHighlightCoveragePct: roundTo((specularPixels / pixelCount) * 100, 2),
    meanLumaBefore: roundTo(meanLumaBefore, 4),
    meanLumaAfter: roundTo(meanLumaAfter, 4),
    streakEnergyDelta: roundTo(meanLumaAfter - meanLumaBefore, 4),
    edgeChromaticDelta: roundTo(edgeChromaticDelta, 4),
    ovalSoftnessDelta: roundTo(ovalSoftnessDelta, 4),
    squeezeRatio: config.squeezeRatio,
    effectiveMixPct: bypassed ? 0 : config.mix,
  });
}

/**
 * Builds a deterministic, injection-safe FFmpeg filtergraph for anamorphic streak flare,
 * oval bokeh edge blur, and lateral chromatic edge dispersion. Returns `'null'` on bypass.
 */
export function buildVideoAnamorphicOpticsFiltergraph(
  inputConfig?: Partial<VideoAnamorphicOpticsConfig> | null,
): string {
  const config = sanitizeVideoAnamorphicOpticsConfig(inputConfig);
  if (isVideoAnamorphicOpticsBypassed(config)) {
    return 'null';
  }

  const mixFactor = config.mix / 100;
  const streakOpacity = roundTo(
    clampFinite((config.streakIntensity / 100) * mixFactor * 0.78, 0.0, 0.92, 0.4),
    3,
  );
  const sigmaH = roundTo(clampFinite((config.streakLength / 100) * 48, 4, 48, 22), 2);
  const sigmaV = roundTo(clampFinite(1.1 / config.squeezeRatio, 0.4, 1.2, 0.6), 2);
  const thresh = Math.round(config.streakThreshold);
  const shiftPx = Math.round(clampFinite(config.edgeChromaticShift * mixFactor, 0, 12, 0));

  let redGain = 0.25;
  let greenGain = 0.75;
  let blueGain = 1.35;

  switch (config.mode) {
    case 'blue-streak-flare':
      redGain = 0.24;
      greenGain = 0.74;
      blueGain = 1.36;
      break;
    case 'amber-vintage-flare':
      redGain = 1.34;
      greenGain = 0.86;
      blueGain = 0.28;
      break;
    case 'oval-bokeh-edge':
      redGain = 0.78;
      greenGain = 0.88;
      blueGain = 1.08;
      break;
    case 'edge-chromatic-fringe':
      redGain = 0.96;
      greenGain = 0.64;
      blueGain = 1.26;
      break;
  }

  const stages: string[] = [];
  if (shiftPx > 0) {
    stages.push(`rgbashift=rh=${shiftPx}:bh=${-shiftPx}:edge=smear`);
  }

  if (config.ovalBokehBlur > 0) {
    const bokehSigmaV = roundTo(
      clampFinite((config.ovalBokehBlur / 100) * 2.4 * config.squeezeRatio * mixFactor, 0.2, 5.0, 1.2),
      2,
    );
    const bokehSigmaH = roundTo(
      clampFinite(bokehSigmaV / config.squeezeRatio, 0.2, 3.0, 0.6),
      2,
    );
    stages.push(`gblur=sigma=${bokehSigmaH}:sigmaV=${bokehSigmaV}`);
  }

  const baseChain = stages.length > 0 ? stages.join(',') : 'null';

  if (streakOpacity <= 0) {
    return baseChain;
  }

  return (
    `split=2[ao_base][ao_hi];` +
    `[ao_base]${baseChain}[ao_opt];` +
    `[ao_hi]lutrgb=r='clip((val-${thresh})*${redGain},0,255)':g='clip((val-${thresh})*${greenGain},0,255)':b='clip((val-${thresh})*${blueGain},0,255)',` +
    `gblur=sigma=${sigmaH}:sigmaV=${sigmaV}[ao_streak];` +
    `[ao_opt][ao_streak]blend=all_mode=screen:all_opacity=${streakOpacity}`
  );
}

/**
 * Concise, deterministic human-readable summary of the active anamorphic optics configuration.
 */
export function summarizeVideoAnamorphicOpticsConfig(
  inputConfig?: Partial<VideoAnamorphicOpticsConfig> | null,
): string {
  const config = sanitizeVideoAnamorphicOpticsConfig(inputConfig);
  if (isVideoAnamorphicOpticsBypassed(config)) {
    return 'Bypass (spherical lens)';
  }

  const modeLabel = getVideoAnamorphicOpticsModeLabel(config.mode);
  return `${modeLabel} · Streak ${Math.round(config.streakIntensity)}% · Bokeh ${Math.round(config.ovalBokehBlur)}% · Shift ${config.edgeChromaticShift.toFixed(1)}px · ${config.squeezeRatio.toFixed(2)}x · Mix ${Math.round(config.mix)}%`;
}
