/**
 * Pure, deterministic, zero-dependency, deeply frozen Video Temporal Frame-Blend
 * Denoise & Low-Light Chroma Noise Reduction Engine (Pro-NLE Phase 72).
 *
 * Security & CodeQL guarantees:
 * - Zero runtime dependencies, zero regexes, zero dynamic plain-object `obj[key]` indexing.
 * - Preset lookups use `ReadonlyMap` (`Map.get`), never bracket indexing.
 * - Every operating mode and preset ID is validated with explicit `switch` statements.
 * - Every numeric input is validated with `Number.isFinite` and clamped to safe bounds.
 * - Caller `Uint8ClampedArray` buffers are never mutated and bypass returns exact copy identity.
 * - All exported presets, normalized configs, and telemetry results are deeply frozen (`Object.freeze`).
 */

export type VideoTemporalDenoiseMode =
  | 'low-light-iso'
  | 'temporal-motion-guard'
  | 'chroma-color-speckle'
  | 'detail-safe-broadcast';

export type VideoTemporalDenoisePresetId =
  | 'night-iso-cleanup'
  | 'webcam-low-light'
  | 'interview-chroma-smooth'
  | 'cinema-grain-preserve';

export interface VideoTemporalDenoiseConfig {
  readonly enabled: boolean;
  /** Optional preset identifier tag for telemetry display (`null` when custom). */
  readonly presetId: VideoTemporalDenoisePresetId | null;
  /** Denoise operating mode. */
  readonly mode: VideoTemporalDenoiseMode;
  /** Spatial edge-preserving luma noise reduction strength (`0..100`). */
  readonly lumaDenoise: number;
  /** Spatial YCbCr chroma color-speckle reduction strength (`0..100`). */
  readonly chromaDenoise: number;
  /** Motion-adaptive temporal frame-blend weight (`0..100`). */
  readonly temporalBlend: number;
  /** Adaptive motion guard sensitivity (`0..100`; higher rejects more motion to prevent ghosting). */
  readonly motionThreshold: number;
  /** Edge-preserving micro-texture / detail retention (`0..100`). */
  readonly detailPreserve: number;
  /** Overall wet/dry blend (`0..100`). */
  readonly mix: number;
}

export interface VideoTemporalDenoisePreset {
  readonly id: VideoTemporalDenoisePresetId;
  readonly label: string;
  readonly description: string;
  readonly config: Readonly<VideoTemporalDenoiseConfig>;
}

export interface VideoTemporalDenoiseTelemetry {
  /** Estimated overall noise reduction percentage (`0..100`). */
  readonly estimatedNoiseReductionPct: number;
  /** Percentage of pixels locked into temporal frame blending (`0..100`). */
  readonly temporalLockPct: number;
  /** Percentage of pixels rejected by the motion guard to prevent ghosting (`0..100`). */
  readonly motionRejectedPct: number;
  /** Effective chroma speckle smoothing strength percentage (`0..100`). */
  readonly chromaSmoothingPct: number;
  /** Whether a valid matching previous frame was supplied for temporal blending. */
  readonly hasTemporalReference: boolean;
  /** Total pixels analyzed in the frame. */
  readonly totalPixels: number;
}

export interface VideoTemporalDenoiseFrameResult {
  readonly output: Uint8ClampedArray;
  readonly telemetry: Readonly<VideoTemporalDenoiseTelemetry>;
  readonly summary: string;
}

export const VIDEO_TEMPORAL_DENOISE_MIN = 0;
export const VIDEO_TEMPORAL_DENOISE_MAX = 100;

const DEFAULT_MOTION_THRESHOLD = 65;
const DEFAULT_DETAIL_PRESERVE = 55;
const DEFAULT_MIX = 100;

function clampFinite(value: unknown, min: number, max: number, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return fallback;
  }
  const clamped = Math.max(min, Math.min(max, value));
  return Object.is(clamped, -0) ? 0 : clamped;
}

function clampUnit(value: number): number {
  if (value <= 0) return 0;
  if (value >= 1) return 1;
  return value;
}

function clampByte(value: number): number {
  if (value <= 0) return 0;
  if (value >= 255) return 255;
  return Math.round(value);
}

function roundTo(value: number, decimals: number): number {
  const factor = Math.pow(10, decimals);
  const rounded = Math.round(value * factor) / factor;
  return Object.is(rounded, -0) ? 0 : rounded;
}

export function normalizeVideoTemporalDenoiseMode(value: unknown): VideoTemporalDenoiseMode {
  switch (value) {
    case 'low-light-iso':
      return 'low-light-iso';
    case 'temporal-motion-guard':
      return 'temporal-motion-guard';
    case 'chroma-color-speckle':
      return 'chroma-color-speckle';
    case 'detail-safe-broadcast':
      return 'detail-safe-broadcast';
    default:
      return 'low-light-iso';
  }
}

function normalizePresetId(value: unknown): VideoTemporalDenoisePresetId | null {
  switch (value) {
    case 'night-iso-cleanup':
      return 'night-iso-cleanup';
    case 'webcam-low-light':
      return 'webcam-low-light';
    case 'interview-chroma-smooth':
      return 'interview-chroma-smooth';
    case 'cinema-grain-preserve':
      return 'cinema-grain-preserve';
    default:
      return null;
  }
}

export function getVideoTemporalDenoiseModeLabel(mode: VideoTemporalDenoiseMode): string {
  switch (mode) {
    case 'low-light-iso':
      return 'Low-Light ISO';
    case 'temporal-motion-guard':
      return 'Temporal Motion Guard';
    case 'chroma-color-speckle':
      return 'Chroma Color Speckle';
    case 'detail-safe-broadcast':
      return 'Detail-Safe Broadcast';
  }
}

interface ModeProfile {
  readonly lumaRangeSigma: number;
  readonly chromaRangeSigma: number;
  readonly temporalBoost: number;
  readonly detailGain: number;
}

function getModeProfile(mode: VideoTemporalDenoiseMode): ModeProfile {
  switch (mode) {
    case 'low-light-iso':
      return {
        lumaRangeSigma: 0.14,
        chromaRangeSigma: 0.22,
        temporalBoost: 1.0,
        detailGain: 0.25,
      };
    case 'temporal-motion-guard':
      return {
        lumaRangeSigma: 0.11,
        chromaRangeSigma: 0.18,
        temporalBoost: 1.15,
        detailGain: 0.28,
      };
    case 'chroma-color-speckle':
      return {
        lumaRangeSigma: 0.08,
        chromaRangeSigma: 0.32,
        temporalBoost: 0.85,
        detailGain: 0.3,
      };
    case 'detail-safe-broadcast':
      return {
        lumaRangeSigma: 0.075,
        chromaRangeSigma: 0.16,
        temporalBoost: 0.9,
        detailGain: 0.42,
      };
  }
}

export function createBypassVideoTemporalDenoiseConfig(): Readonly<VideoTemporalDenoiseConfig> {
  return Object.freeze({
    enabled: false,
    presetId: null,
    mode: 'low-light-iso' as const,
    lumaDenoise: 0,
    chromaDenoise: 0,
    temporalBlend: 0,
    motionThreshold: DEFAULT_MOTION_THRESHOLD,
    detailPreserve: DEFAULT_DETAIL_PRESERVE,
    mix: 0,
  });
}

export function normalizeVideoTemporalDenoiseConfig(
  input?: Partial<VideoTemporalDenoiseConfig> | null,
): Readonly<VideoTemporalDenoiseConfig> {
  const bypass = createBypassVideoTemporalDenoiseConfig();
  if (!input || typeof input !== 'object') {
    return bypass;
  }

  const mode = normalizeVideoTemporalDenoiseMode(input.mode);
  const presetId = normalizePresetId(input.presetId);
  const lumaDenoise = Math.round(
    clampFinite(input.lumaDenoise, VIDEO_TEMPORAL_DENOISE_MIN, VIDEO_TEMPORAL_DENOISE_MAX, 0),
  );
  const chromaDenoise = Math.round(
    clampFinite(input.chromaDenoise, VIDEO_TEMPORAL_DENOISE_MIN, VIDEO_TEMPORAL_DENOISE_MAX, 0),
  );
  const temporalBlend = Math.round(
    clampFinite(input.temporalBlend, VIDEO_TEMPORAL_DENOISE_MIN, VIDEO_TEMPORAL_DENOISE_MAX, 0),
  );
  const motionThreshold = Math.round(
    clampFinite(
      input.motionThreshold,
      VIDEO_TEMPORAL_DENOISE_MIN,
      VIDEO_TEMPORAL_DENOISE_MAX,
      DEFAULT_MOTION_THRESHOLD,
    ),
  );
  const detailPreserve = Math.round(
    clampFinite(
      input.detailPreserve,
      VIDEO_TEMPORAL_DENOISE_MIN,
      VIDEO_TEMPORAL_DENOISE_MAX,
      DEFAULT_DETAIL_PRESERVE,
    ),
  );
  const hasAnyStrength = lumaDenoise > 0 || chromaDenoise > 0 || temporalBlend > 0;
  const fallbackMix = input.enabled === true && hasAnyStrength ? DEFAULT_MIX : 0;
  const mix = Math.round(
    clampFinite(input.mix, VIDEO_TEMPORAL_DENOISE_MIN, VIDEO_TEMPORAL_DENOISE_MAX, fallbackMix),
  );
  const enabled = Boolean(input.enabled) && mix > 0 && hasAnyStrength;

  return Object.freeze({
    enabled,
    presetId: enabled ? presetId : null,
    mode,
    lumaDenoise,
    chromaDenoise,
    temporalBlend,
    motionThreshold,
    detailPreserve,
    mix: enabled ? mix : 0,
  });
}

function freezePreset(preset: VideoTemporalDenoisePreset): Readonly<VideoTemporalDenoisePreset> {
  return Object.freeze({
    ...preset,
    config: normalizeVideoTemporalDenoiseConfig(preset.config),
  });
}

export const VIDEO_TEMPORAL_DENOISE_PRESETS: ReadonlyArray<Readonly<VideoTemporalDenoisePreset>> =
  Object.freeze([
    freezePreset({
      id: 'night-iso-cleanup',
      label: 'Night ISO Cleanup',
      description: 'Heavy low-light ISO luma & chroma speckle reduction with motion-guarded temporal blending',
      config: {
        enabled: true,
        presetId: 'night-iso-cleanup',
        mode: 'low-light-iso',
        lumaDenoise: 62,
        chromaDenoise: 76,
        temporalBlend: 58,
        motionThreshold: 68,
        detailPreserve: 48,
        mix: 100,
      },
    }),
    freezePreset({
      id: 'webcam-low-light',
      label: 'Webcam Low-Light',
      description: 'Motion-guarded temporal frame blending for dim webcam and desk-camera feeds without ghosting',
      config: {
        enabled: true,
        presetId: 'webcam-low-light',
        mode: 'temporal-motion-guard',
        lumaDenoise: 46,
        chromaDenoise: 64,
        temporalBlend: 66,
        motionThreshold: 74,
        detailPreserve: 56,
        mix: 100,
      },
    }),
    freezePreset({
      id: 'interview-chroma-smooth',
      label: 'Interview Chroma Smooth',
      description: 'Targets blotchy low-light color speckle in shadows and skin tones while keeping luma crisp',
      config: {
        enabled: true,
        presetId: 'interview-chroma-smooth',
        mode: 'chroma-color-speckle',
        lumaDenoise: 28,
        chromaDenoise: 84,
        temporalBlend: 38,
        motionThreshold: 78,
        detailPreserve: 72,
        mix: 100,
      },
    }),
    freezePreset({
      id: 'cinema-grain-preserve',
      label: 'Cinema Grain Preserve',
      description: 'Broadcast-safe micro-texture preservation that cleans color blotches while retaining organic detail',
      config: {
        enabled: true,
        presetId: 'cinema-grain-preserve',
        mode: 'detail-safe-broadcast',
        lumaDenoise: 22,
        chromaDenoise: 52,
        temporalBlend: 32,
        motionThreshold: 82,
        detailPreserve: 86,
        mix: 85,
      },
    }),
  ]);

export const VIDEO_TEMPORAL_DENOISE_PRESET_MAP: ReadonlyMap<
  VideoTemporalDenoisePresetId,
  Readonly<VideoTemporalDenoisePreset>
> = new Map(VIDEO_TEMPORAL_DENOISE_PRESETS.map((preset) => [preset.id, preset]));

const FALLBACK_PRESET = VIDEO_TEMPORAL_DENOISE_PRESETS[0];

export function getVideoTemporalDenoisePresetById(
  presetId: string | null | undefined,
): Readonly<VideoTemporalDenoisePreset> {
  const normalizedId = normalizePresetId(presetId);
  if (!normalizedId) {
    return FALLBACK_PRESET;
  }
  return VIDEO_TEMPORAL_DENOISE_PRESET_MAP.get(normalizedId) ?? FALLBACK_PRESET;
}

function isBypassConfig(config: VideoTemporalDenoiseConfig): boolean {
  return (
    !config.enabled ||
    config.mix <= 0 ||
    (config.lumaDenoise <= 0 && config.chromaDenoise <= 0 && config.temporalBlend <= 0)
  );
}

/**
 * Computes per-pixel motion guard weight (`0..1`).
 * Returns `1` for static pixels, smoothly drops to `0` as motion delta exceeds the motion guard ceiling.
 * Higher `motionThreshold` makes the guard stricter (lower allowed delta) to prevent ghosting.
 */
function computeTemporalPixelWeight(
  rCur: number,
  gCur: number,
  bCur: number,
  rPrev: number,
  gPrev: number,
  bPrev: number,
  motionThreshold: number,
): { readonly blendFactor: number; readonly rejected: boolean } {
  const dr = Math.abs(rCur - rPrev);
  const dg = Math.abs(gCur - gPrev);
  const db = Math.abs(bCur - bPrev);
  const delta = (0.299 * dr + 0.587 * dg + 0.114 * db + Math.max(dr, dg, db) * 0.5) / (255 * 1.5);

  // Higher motionThreshold -> stricter ceiling (0.03 at 100%, 0.30 at 0%)
  const guardCeiling = 0.03 + (1 - motionThreshold / 100) * 0.27;
  if (delta >= guardCeiling) {
    return { blendFactor: 0, rejected: true };
  }
  const ratio = delta / guardCeiling;
  // Smooth cubic falloff so near-static noise blends cleanly while approaching motion tapers off
  const weight = 1 - ratio * ratio * (3 - 2 * ratio);
  return { blendFactor: clampUnit(weight), rejected: false };
}

function rgbToRec709YCbCr(r: number, g: number, b: number): [number, number, number] {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const y = 0.2126 * rn + 0.7152 * gn + 0.0722 * bn;
  const cb = (bn - y) / 1.8556;
  const cr = (rn - y) / 1.5748;
  return [y, cb, cr];
}

function rec709YCbCrToRgb(y: number, cb: number, cr: number): [number, number, number] {
  const rn = y + 1.5748 * cr;
  const bn = y + 1.8556 * cb;
  const gn = y - 0.187324 * cb - 0.468124 * cr;
  return [clampByte(rn * 255), clampByte(gn * 255), clampByte(bn * 255)];
}

/**
 * Applies motion-adaptive temporal frame blending + YCbCr edge-preserving spatial
 * luma/chroma denoising + detail-preserving micro-texture retention to an RGBA frame.
 *
 * Non-mutating: returns a fresh `Uint8ClampedArray` and preserves alpha verbatim.
 * Exact bypass identity when disabled or all strengths/mix are 0.
 */
export function applyVideoTemporalDenoiseToRgba(
  currentFrame: Uint8ClampedArray,
  previousFrame: Uint8ClampedArray | null | undefined,
  width: number,
  height: number,
  rawConfig?: Partial<VideoTemporalDenoiseConfig> | null,
): Uint8ClampedArray {
  const config = normalizeVideoTemporalDenoiseConfig(rawConfig);
  const out = new Uint8ClampedArray(currentFrame);

  const safeW = Number.isFinite(width) && width > 0 ? Math.floor(width) : 0;
  const safeH = Number.isFinite(height) && height > 0 ? Math.floor(height) : 0;
  const expectedLength = safeW * safeH * 4;
  if (
    safeW <= 0 ||
    safeH <= 0 ||
    currentFrame.length < expectedLength ||
    isBypassConfig(config)
  ) {
    return out;
  }

  const totalPixels = safeW * safeH;
  const profile = getModeProfile(config.mode);
  const hasPrev = Boolean(previousFrame && previousFrame.length >= expectedLength);
  const temporalStrength = hasPrev
    ? clampUnit((config.temporalBlend / 100) * 0.65 * profile.temporalBoost)
    : 0;

  // Stage 1: Motion-adaptive temporal blend into Rec.709 Y, Cb, Cr planes
  const yPlane = new Float32Array(totalPixels);
  const cbPlane = new Float32Array(totalPixels);
  const crPlane = new Float32Array(totalPixels);

  for (let p = 0; p < totalPixels; p += 1) {
    const idx = p * 4;
    let r = currentFrame[idx];
    let g = currentFrame[idx + 1];
    let b = currentFrame[idx + 2];

    if (hasPrev && previousFrame && temporalStrength > 0) {
      const pr = previousFrame[idx];
      const pg = previousFrame[idx + 1];
      const pb = previousFrame[idx + 2];
      const { blendFactor } = computeTemporalPixelWeight(
        r,
        g,
        b,
        pr,
        pg,
        pb,
        config.motionThreshold,
      );
      const w = temporalStrength * blendFactor;
      if (w > 0) {
        r = r * (1 - w) + pr * w;
        g = g * (1 - w) + pg * w;
        b = b * (1 - w) + pb * w;
      }
    }

    const [y, cb, cr] = rgbToRec709YCbCr(r, g, b);
    yPlane[p] = y;
    cbPlane[p] = cb;
    crPlane[p] = cr;
  }

  // Stage 2: 3x3 edge-preserving YCbCr bilateral spatial denoise + detail preservation
  const lumaNorm = config.lumaDenoise / 100;
  const chromaNorm = config.chromaDenoise / 100;
  const detailNorm = config.detailPreserve / 100;
  const mixNorm = config.mix / 100;

  const lumaSigma = Math.max(0.015, profile.lumaRangeSigma * (0.4 + 0.9 * lumaNorm));
  const chromaSigma = Math.max(0.025, profile.chromaRangeSigma * (0.45 + 1.15 * chromaNorm));
  const invTwoLumaSigmaSq = 1 / (2 * lumaSigma * lumaSigma);
  const invTwoChromaSigmaSq = 1 / (2 * chromaSigma * chromaSigma);

  for (let row = 0; row < safeH; row += 1) {
    const rowUp = row > 0 ? row - 1 : 0;
    const rowDown = row + 1 < safeH ? row + 1 : safeH - 1;

    for (let col = 0; col < safeW; col += 1) {
      const colLeft = col > 0 ? col - 1 : 0;
      const colRight = col + 1 < safeW ? col + 1 : safeW - 1;

      const centerPos = row * safeW + col;
      const y0 = yPlane[centerPos];
      const cb0 = cbPlane[centerPos];
      const cr0 = crPlane[centerPos];

      let ySum = y0;
      let yWeightSum = 1;
      let cbSum = cb0;
      let crSum = cr0;
      let cWeightSum = 1;

      if (lumaNorm > 0 || chromaNorm > 0) {
        const neighborPositions = [
          rowUp * safeW + colLeft,
          rowUp * safeW + col,
          rowUp * safeW + colRight,
          row * safeW + colLeft,
          row * safeW + colRight,
          rowDown * safeW + colLeft,
          rowDown * safeW + col,
          rowDown * safeW + colRight,
        ];
        const spatialWeights = [0.55, 0.85, 0.55, 0.85, 0.85, 0.55, 0.85, 0.55];

        for (let k = 0; k < 8; k += 1) {
          const nPos = neighborPositions[k];
          const sw = spatialWeights[k];
          const ny = yPlane[nPos];
          const dy = ny - y0;

          if (lumaNorm > 0) {
            const lw = sw * Math.exp(-(dy * dy) * invTwoLumaSigmaSq);
            ySum += ny * lw;
            yWeightSum += lw;
          }

          if (chromaNorm > 0) {
            const ncb = cbPlane[nPos];
            const ncr = crPlane[nPos];
            const dcb = ncb - cb0;
            const dcr = ncr - cr0;
            // Gate chroma smoothing mildly by luma edge so color does not bleed across sharp boundaries
            const chromaDistSq = dcb * dcb + dcr * dcr + dy * dy * 0.25;
            const cw = sw * Math.exp(-chromaDistSq * invTwoChromaSigmaSq);
            cbSum += ncb * cw;
            crSum += ncr * cw;
            cWeightSum += cw;
          }
        }
      }

      const yFiltered = y0 * (1 - lumaNorm) + (ySum / yWeightSum) * lumaNorm;
      const cbFiltered = cb0 * (1 - chromaNorm) + (cbSum / cWeightSum) * chromaNorm;
      const crFiltered = cr0 * (1 - chromaNorm) + (crSum / cWeightSum) * chromaNorm;

      // Edge-preserving micro-texture retention (recovers subtle high-frequency edge detail)
      const highFreq = y0 - yFiltered;
      const edgeRetention =
        Math.abs(highFreq) > 0.035
          ? highFreq * detailNorm * (0.35 + profile.detailGain)
          : highFreq * detailNorm * 0.12;
      const yFinal = clampUnit(yFiltered + edgeRetention);

      const [procR, procG, procB] = rec709YCbCrToRgb(yFinal, cbFiltered, crFiltered);

      const idx = centerPos * 4;
      const origR = currentFrame[idx];
      const origG = currentFrame[idx + 1];
      const origB = currentFrame[idx + 2];

      out[idx] = clampByte(origR + (procR - origR) * mixNorm);
      out[idx + 1] = clampByte(origG + (procG - origG) * mixNorm);
      out[idx + 2] = clampByte(origB + (procB - origB) * mixNorm);
      // Preserve alpha verbatim
      out[idx + 3] = currentFrame[idx + 3];
    }
  }

  return out;
}

/**
 * Computes deterministic telemetry for temporal lock ratio, motion-guard rejections,
 * estimated noise reduction, and chroma smoothing.
 */
export function analyzeVideoTemporalDenoiseFrame(
  currentFrame: Uint8ClampedArray | null | undefined,
  previousFrame: Uint8ClampedArray | null | undefined,
  width: number,
  height: number,
  rawConfig?: Partial<VideoTemporalDenoiseConfig> | null,
): Readonly<VideoTemporalDenoiseTelemetry> {
  const config = normalizeVideoTemporalDenoiseConfig(rawConfig);
  const safeW = Number.isFinite(width) && width > 0 ? Math.floor(width) : 0;
  const safeH = Number.isFinite(height) && height > 0 ? Math.floor(height) : 0;
  const expectedLength = safeW * safeH * 4;
  const totalPixels = safeW * safeH;

  if (!currentFrame || totalPixels <= 0 || currentFrame.length < expectedLength) {
    return Object.freeze({
      estimatedNoiseReductionPct: 0,
      temporalLockPct: 0,
      motionRejectedPct: 0,
      chromaSmoothingPct: 0,
      hasTemporalReference: false,
      totalPixels: 0,
    });
  }

  if (isBypassConfig(config)) {
    return Object.freeze({
      estimatedNoiseReductionPct: 0,
      temporalLockPct: 0,
      motionRejectedPct: 0,
      chromaSmoothingPct: 0,
      hasTemporalReference: Boolean(previousFrame && previousFrame.length >= expectedLength),
      totalPixels,
    });
  }

  const hasPrev = Boolean(previousFrame && previousFrame.length >= expectedLength);
  let lockedPixels = 0;
  let rejectedPixels = 0;

  if (hasPrev && previousFrame && config.temporalBlend > 0) {
    // Subsample large frames deterministically so telemetry stays O(<=4096) in real-time UI
    const stride = Math.max(1, Math.floor(totalPixels / 4096));
    let sampled = 0;
    for (let p = 0; p < totalPixels; p += stride) {
      const idx = p * 4;
      const { blendFactor, rejected } = computeTemporalPixelWeight(
        currentFrame[idx],
        currentFrame[idx + 1],
        currentFrame[idx + 2],
        previousFrame[idx],
        previousFrame[idx + 1],
        previousFrame[idx + 2],
        config.motionThreshold,
      );
      if (rejected || blendFactor <= 0.05) {
        rejectedPixels += 1;
      } else {
        lockedPixels += 1;
      }
      sampled += 1;
    }

    const temporalLockPct = sampled > 0 ? roundTo((lockedPixels / sampled) * 100, 1) : 0;
    const motionRejectedPct = sampled > 0 ? roundTo((rejectedPixels / sampled) * 100, 1) : 0;
    const mixRatio = config.mix / 100;
    const chromaSmoothingPct = roundTo(config.chromaDenoise * mixRatio, 1);
    const temporalContribution = (config.temporalBlend * (temporalLockPct / 100)) * 0.45;
    const spatialContribution = (config.lumaDenoise * 0.35 + config.chromaDenoise * 0.2);
    const detailFactor = 1 - (config.detailPreserve / 100) * 0.18;
    const estimatedNoiseReductionPct = roundTo(
      clampFinite((temporalContribution + spatialContribution) * detailFactor * mixRatio, 0, 99, 0),
      1,
    );

    return Object.freeze({
      estimatedNoiseReductionPct,
      temporalLockPct,
      motionRejectedPct,
      chromaSmoothingPct,
      hasTemporalReference: true,
      totalPixels,
    });
  }

  const mixRatio = config.mix / 100;
  const chromaSmoothingPct = roundTo(config.chromaDenoise * mixRatio, 1);
  const spatialContribution = config.lumaDenoise * 0.55 + config.chromaDenoise * 0.35;
  const detailFactor = 1 - (config.detailPreserve / 100) * 0.18;
  const estimatedNoiseReductionPct = roundTo(
    clampFinite(spatialContribution * detailFactor * mixRatio, 0, 95, 0),
    1,
  );

  return Object.freeze({
    estimatedNoiseReductionPct,
    temporalLockPct: 0,
    motionRejectedPct: 0,
    chromaSmoothingPct,
    hasTemporalReference: false,
    totalPixels,
  });
}

export function processVideoTemporalDenoiseFrame(
  currentFrame: Uint8ClampedArray,
  previousFrame: Uint8ClampedArray | null | undefined,
  width: number,
  height: number,
  rawConfig?: Partial<VideoTemporalDenoiseConfig> | null,
): Readonly<VideoTemporalDenoiseFrameResult> {
  const config = normalizeVideoTemporalDenoiseConfig(rawConfig);
  const output = applyVideoTemporalDenoiseToRgba(currentFrame, previousFrame, width, height, config);
  const telemetry = analyzeVideoTemporalDenoiseFrame(
    currentFrame,
    previousFrame,
    width,
    height,
    config,
  );
  const summary = summarizeVideoTemporalDenoiseConfig(config, telemetry);
  return Object.freeze({
    output,
    telemetry,
    summary,
  });
}

export function summarizeVideoTemporalDenoiseConfig(
  rawConfig?: Partial<VideoTemporalDenoiseConfig> | null,
  telemetry?: Readonly<VideoTemporalDenoiseTelemetry> | null,
): string {
  const config = normalizeVideoTemporalDenoiseConfig(rawConfig);
  if (isBypassConfig(config)) {
    return 'Temporal Denoise · Bypass (0% NR)';
  }

  const presetLabel = config.presetId
    ? getVideoTemporalDenoisePresetById(config.presetId).label
    : getVideoTemporalDenoiseModeLabel(config.mode);

  const base =
    `Temporal Denoise · ${presetLabel}` +
    ` · Luma ${config.lumaDenoise}%` +
    ` · Chroma ${config.chromaDenoise}%` +
    ` · Temporal ${config.temporalBlend}%` +
    ` · Motion Guard ${config.motionThreshold}%`;

  if (telemetry && telemetry.totalPixels > 0) {
    const lockSegment = telemetry.hasTemporalReference
      ? ` · Lock ${telemetry.temporalLockPct.toFixed(0)}%`
      : '';
    return `${base}${lockSegment} · Est. NR ${telemetry.estimatedNoiseReductionPct.toFixed(0)}%`;
  }

  return base;
}
