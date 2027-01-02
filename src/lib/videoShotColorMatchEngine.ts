/**
 * Pro-NLE Phase 74 — Pure Zero-Dependency Video Shot-to-Shot Color Match,
 * Reference Histogram Transfer & White-Balance Auto-Align Engine.
 *
 * Design guarantees:
 * - Zero npm/browser/DOM dependencies (pure TypeScript + typed arrays).
 * - Deterministic, CodeQL-clean (zero regexes, zero dynamic plain-object indexing).
 * - Strict `Number.isFinite` clamping on all inputs and intermediate ratios.
 * - Non-mutating RGBA processing; preserves alpha channel verbatim.
 * - Exact bit-identical bypass identity when `enabled: false` or `mix === 0`.
 * - Rec.709 YCbCr skin-tone qualifier protection (`skinProtect` 0–100%).
 * - 4 deeply frozen studio presets backed by a prototype-safe `ReadonlyMap`.
 */

export type VideoShotColorMatchMode =
  | 'reinhard-lab-transfer'
  | 'rgb-mean-std-match'
  | 'white-balance-align'
  | 'luma-contrast-curve';

export type VideoShotColorMatchPresetId =
  | 'multi-cam-interview-match'
  | 'daylight-to-tungsten-wb'
  | 'cinema-reference-grade'
  | 'luma-exposure-equalize';

export interface VideoShotColorMatchConfig {
  /** Master enable flag; when false, processing returns a bit-identical copy. */
  enabled: boolean;
  /** Color matching transfer algorithm. */
  mode: VideoShotColorMatchMode;
  /** Optional active studio preset identifier. */
  presetId: VideoShotColorMatchPresetId | null;
  /** Chroma / color histogram transfer strength (0–100%). */
  colorStrength: number;
  /** Luminance mean & contrast matching strength (0–100%). */
  lumaMatch: number;
  /** Chromatic white-balance alignment strength (0–100%). */
  whiteBalanceAlign: number;
  /** Rec.709 YCbCr skin-tone chroma protection (0–100%). */
  skinProtect: number;
  /** Parallel wet/dry blend (0–100%). */
  mix: number;
}

export interface VideoShotColorMatchPreset {
  readonly id: VideoShotColorMatchPresetId;
  readonly label: string;
  readonly description: string;
  readonly config: Readonly<VideoShotColorMatchConfig>;
}

export interface FrameColorStats {
  readonly pixelCount: number;
  readonly meanR: number;
  readonly meanG: number;
  readonly meanB: number;
  readonly stdR: number;
  readonly stdG: number;
  readonly stdB: number;
  readonly lumaMean: number;
  readonly lumaStd: number;
  readonly cbMean: number;
  readonly cbStd: number;
  readonly crMean: number;
  readonly crStd: number;
  /** Estimated Kelvin warmth offset relative to 6500K neutral daylight (K). */
  readonly kelvinOffset: number;
}

export interface ShotColorDeltaMetrics {
  /** Mean absolute RGB distance between source and reference frames (0–255). */
  readonly rgbMeanDelta: number;
  /** Euclidean RGB standard deviation distance between source and reference frames. */
  readonly rgbStdDelta: number;
  /** Absolute Rec.709 luminance mean difference (0–255). */
  readonly lumaDelta: number;
  /** Absolute Rec.709 chroma centroid distance (Cb/Cr). */
  readonly chromaDelta: number;
  /** Estimated Kelvin warmth difference (ref - src) in Kelvin. */
  readonly kelvinDelta: number;
  /** Normalized similarity score (0–100, where 100 is identical). */
  readonly matchScorePct: number;
}

function clampFinite(value: unknown, fallback: number, min: number, max: number): number {
  const num = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(num)) return fallback;
  if (num < min) return min;
  if (num > max) return max;
  return num;
}

function clampByte(value: number): number {
  if (!Number.isFinite(value)) return 0;
  if (value <= 0) return 0;
  if (value >= 255) return 255;
  return Math.round(value);
}

function normalizeMode(mode: unknown): VideoShotColorMatchMode {
  switch (mode) {
    case 'reinhard-lab-transfer':
    case 'rgb-mean-std-match':
    case 'white-balance-align':
    case 'luma-contrast-curve':
      return mode;
    default:
      return 'reinhard-lab-transfer';
  }
}

function normalizePresetId(id: unknown): VideoShotColorMatchPresetId | null {
  switch (id) {
    case 'multi-cam-interview-match':
    case 'daylight-to-tungsten-wb':
    case 'cinema-reference-grade':
    case 'luma-exposure-equalize':
      return id;
    default:
      return null;
  }
}

function getModeLabel(mode: VideoShotColorMatchMode): string {
  switch (mode) {
    case 'reinhard-lab-transfer':
      return 'Reinhard Lab';
    case 'rgb-mean-std-match':
      return 'RGB Moment Match';
    case 'white-balance-align':
      return 'WB Auto-Align';
    case 'luma-contrast-curve':
      return 'Luma Exposure';
  }
}

export function createBypassVideoShotColorMatchConfig(): VideoShotColorMatchConfig {
  return {
    enabled: false,
    mode: 'reinhard-lab-transfer',
    presetId: null,
    colorStrength: 0,
    lumaMatch: 0,
    whiteBalanceAlign: 0,
    skinProtect: 50,
    mix: 0,
  };
}

export function normalizeVideoShotColorMatchConfig(
  input?: Partial<VideoShotColorMatchConfig> | null,
): VideoShotColorMatchConfig {
  const base = createBypassVideoShotColorMatchConfig();
  if (!input || typeof input !== 'object') {
    return base;
  }
  return {
    enabled: Boolean(input.enabled),
    mode: normalizeMode(input.mode),
    presetId: normalizePresetId(input.presetId),
    colorStrength: Math.round(clampFinite(input.colorStrength, base.colorStrength, 0, 100)),
    lumaMatch: Math.round(clampFinite(input.lumaMatch, base.lumaMatch, 0, 100)),
    whiteBalanceAlign: Math.round(
      clampFinite(input.whiteBalanceAlign, base.whiteBalanceAlign, 0, 100),
    ),
    skinProtect: Math.round(clampFinite(input.skinProtect, base.skinProtect, 0, 100)),
    mix: Math.round(clampFinite(input.mix, base.mix, 0, 100)),
  };
}

function freezePreset(preset: VideoShotColorMatchPreset): Readonly<VideoShotColorMatchPreset> {
  return Object.freeze({
    ...preset,
    config: Object.freeze({ ...preset.config }),
  });
}

export const VIDEO_SHOT_COLOR_MATCH_PRESETS: ReadonlyArray<Readonly<VideoShotColorMatchPreset>> =
  Object.freeze([
    freezePreset({
      id: 'multi-cam-interview-match',
      label: 'Multi-Cam Interview',
      description:
        'Reinhard perceptual Lab transfer tuned for A/B interview cameras with high skin-tone protection.',
      config: {
        enabled: true,
        mode: 'reinhard-lab-transfer',
        presetId: 'multi-cam-interview-match',
        colorStrength: 75,
        lumaMatch: 65,
        whiteBalanceAlign: 70,
        skinProtect: 80,
        mix: 100,
      },
    }),
    freezePreset({
      id: 'daylight-to-tungsten-wb',
      label: 'Daylight → Tungsten WB',
      description:
        'Auto-align white balance and Kelvin warmth between mixed daylight and tungsten studio lights.',
      config: {
        enabled: true,
        mode: 'white-balance-align',
        presetId: 'daylight-to-tungsten-wb',
        colorStrength: 60,
        lumaMatch: 35,
        whiteBalanceAlign: 90,
        skinProtect: 65,
        mix: 100,
      },
    }),
    freezePreset({
      id: 'cinema-reference-grade',
      label: 'Cinema Ref Grade',
      description:
        'Full RGB mean & standard-deviation histogram transfer to match a graded hero reference frame.',
      config: {
        enabled: true,
        mode: 'rgb-mean-std-match',
        presetId: 'cinema-reference-grade',
        colorStrength: 85,
        lumaMatch: 75,
        whiteBalanceAlign: 55,
        skinProtect: 50,
        mix: 100,
      },
    }),
    freezePreset({
      id: 'luma-exposure-equalize',
      label: 'Luma Exposure Eq',
      description:
        'Equalize luminance exposure and contrast curve across cuts while preserving original hues.',
      config: {
        enabled: true,
        mode: 'luma-contrast-curve',
        presetId: 'luma-exposure-equalize',
        colorStrength: 25,
        lumaMatch: 90,
        whiteBalanceAlign: 30,
        skinProtect: 40,
        mix: 100,
      },
    }),
  ]);

const FALLBACK_PRESET: Readonly<VideoShotColorMatchPreset> = VIDEO_SHOT_COLOR_MATCH_PRESETS[0];

export const VIDEO_SHOT_COLOR_MATCH_PRESET_MAP: ReadonlyMap<
  VideoShotColorMatchPresetId,
  Readonly<VideoShotColorMatchPreset>
> = new Map(VIDEO_SHOT_COLOR_MATCH_PRESETS.map((preset) => [preset.id, preset]));

export function getVideoShotColorMatchPresetById(
  presetId: string | null | undefined,
): Readonly<VideoShotColorMatchPreset> {
  const normalizedId = normalizePresetId(presetId);
  if (!normalizedId) {
    return FALLBACK_PRESET;
  }
  return VIDEO_SHOT_COLOR_MATCH_PRESET_MAP.get(normalizedId) ?? FALLBACK_PRESET;
}

const NEUTRAL_EMPTY_STATS: Readonly<FrameColorStats> = Object.freeze({
  pixelCount: 0,
  meanR: 128,
  meanG: 128,
  meanB: 128,
  stdR: 0,
  stdG: 0,
  stdB: 0,
  lumaMean: 128,
  lumaStd: 0,
  cbMean: 128,
  cbStd: 0,
  crMean: 128,
  crStd: 0,
  kelvinOffset: 0,
});

function buildSyntheticStats(
  meanR: number,
  meanG: number,
  meanB: number,
  stdR: number,
  stdG: number,
  stdB: number,
): Readonly<FrameColorStats> {
  const lumaMean = 0.2126 * meanR + 0.7152 * meanG + 0.0722 * meanB;
  const lumaStd = Math.sqrt(
    0.2126 * 0.2126 * stdR * stdR +
      0.7152 * 0.7152 * stdG * stdG +
      0.0722 * 0.0722 * stdB * stdB +
      0.5 * stdG * stdG,
  );
  const cbMean = 128 + (-0.1146 * meanR - 0.3854 * meanG + 0.5 * meanB);
  const crMean = 128 + (0.5 * meanR - 0.4542 * meanG - 0.0458 * meanB);
  const cbStd = Math.max(4, Math.abs(0.5 * stdB - 0.1146 * stdR));
  const crStd = Math.max(4, Math.abs(0.5 * stdR - 0.4542 * stdG));
  const kelvinOffset = Math.round(clampFinite(((meanR - meanB) / 255) * 4500, 0, -3500, 3500));
  return Object.freeze({
    pixelCount: 1,
    meanR,
    meanG,
    meanB,
    stdR,
    stdG,
    stdB,
    lumaMean: Number(lumaMean.toFixed(2)),
    lumaStd: Number(lumaStd.toFixed(2)),
    cbMean: Number(cbMean.toFixed(2)),
    cbStd: Number(cbStd.toFixed(2)),
    crMean: Number(crMean.toFixed(2)),
    crStd: Number(crStd.toFixed(2)),
    kelvinOffset,
  });
}

const SYNTHETIC_REFERENCE_BY_PRESET: ReadonlyMap<
  VideoShotColorMatchPresetId,
  Readonly<FrameColorStats>
> = new Map([
  // Neutral broadcast interview target (balanced daylight 5600K)
  ['multi-cam-interview-match', buildSyntheticStats(132, 128, 124, 44, 43, 42)],
  // Warm tungsten studio target (~3400K)
  ['daylight-to-tungsten-wb', buildSyntheticStats(146, 128, 106, 42, 40, 36)],
  // Cinematic reference grade (rich contrast, gentle cool-shadow / warm-midtone balance)
  ['cinema-reference-grade', buildSyntheticStats(134, 126, 118, 52, 49, 48)],
  // Broadcast exposure target (mid-luma 128, healthy contrast spread)
  ['luma-exposure-equalize', buildSyntheticStats(128, 128, 128, 48, 48, 48)],
]);

function getSyntheticReferenceStats(config: VideoShotColorMatchConfig): Readonly<FrameColorStats> {
  if (config.presetId) {
    const byPreset = SYNTHETIC_REFERENCE_BY_PRESET.get(config.presetId);
    if (byPreset) return byPreset;
  }
  switch (config.mode) {
    case 'reinhard-lab-transfer':
      return SYNTHETIC_REFERENCE_BY_PRESET.get('multi-cam-interview-match') ?? NEUTRAL_EMPTY_STATS;
    case 'white-balance-align':
      return SYNTHETIC_REFERENCE_BY_PRESET.get('daylight-to-tungsten-wb') ?? NEUTRAL_EMPTY_STATS;
    case 'rgb-mean-std-match':
      return SYNTHETIC_REFERENCE_BY_PRESET.get('cinema-reference-grade') ?? NEUTRAL_EMPTY_STATS;
    case 'luma-contrast-curve':
      return SYNTHETIC_REFERENCE_BY_PRESET.get('luma-exposure-equalize') ?? NEUTRAL_EMPTY_STATS;
  }
}

/**
 * Extracts per-channel RGB mean/std, Rec.709 YCbCr moments, and estimated Kelvin warmth offset.
 * Pure, non-mutating, and safe on empty or mismatched buffers.
 */
export function extractFrameColorStats(
  rgba: Uint8ClampedArray | Uint8Array | null | undefined,
  width: number,
  height: number,
): FrameColorStats {
  if (
    !rgba ||
    !Number.isFinite(width) ||
    !Number.isFinite(height) ||
    width <= 0 ||
    height <= 0
  ) {
    return NEUTRAL_EMPTY_STATS;
  }
  const safeW = Math.floor(width);
  const safeH = Math.floor(height);
  const pixelCount = safeW * safeH;
  if (pixelCount <= 0 || rgba.length < pixelCount * 4) {
    return NEUTRAL_EMPTY_STATS;
  }

  let sumR = 0;
  let sumG = 0;
  let sumB = 0;
  let sumY = 0;
  let sumCb = 0;
  let sumCr = 0;

  let sumR2 = 0;
  let sumG2 = 0;
  let sumB2 = 0;
  let sumY2 = 0;
  let sumCb2 = 0;
  let sumCr2 = 0;

  const byteLen = pixelCount * 4;
  for (let i = 0; i < byteLen; i += 4) {
    const r = rgba[i];
    const g = rgba[i + 1];
    const b = rgba[i + 2];

    const y = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    const cb = 128 + (-0.1146 * r - 0.3854 * g + 0.5 * b);
    const cr = 128 + (0.5 * r - 0.4542 * g - 0.0458 * b);

    sumR += r;
    sumG += g;
    sumB += b;
    sumY += y;
    sumCb += cb;
    sumCr += cr;

    sumR2 += r * r;
    sumG2 += g * g;
    sumB2 += b * b;
    sumY2 += y * y;
    sumCb2 += cb * cb;
    sumCr2 += cr * cr;
  }

  const invN = 1 / pixelCount;
  const meanR = sumR * invN;
  const meanG = sumG * invN;
  const meanB = sumB * invN;
  const lumaMean = sumY * invN;
  const cbMean = sumCb * invN;
  const crMean = sumCr * invN;

  const stdR = Math.sqrt(Math.max(0, sumR2 * invN - meanR * meanR));
  const stdG = Math.sqrt(Math.max(0, sumG2 * invN - meanG * meanG));
  const stdB = Math.sqrt(Math.max(0, sumB2 * invN - meanB * meanB));
  const lumaStd = Math.sqrt(Math.max(0, sumY2 * invN - lumaMean * lumaMean));
  const cbStd = Math.sqrt(Math.max(0, sumCb2 * invN - cbMean * cbMean));
  const crStd = Math.sqrt(Math.max(0, sumCr2 * invN - crMean * crMean));

  // Positive Kelvin offset = warmer (more red than blue); negative = cooler (more blue than red)
  const kelvinOffset = Math.round(clampFinite(((meanR - meanB) / 255) * 4500, 0, -3500, 3500));

  return Object.freeze({
    pixelCount,
    meanR: Number(meanR.toFixed(2)),
    meanG: Number(meanG.toFixed(2)),
    meanB: Number(meanB.toFixed(2)),
    stdR: Number(stdR.toFixed(2)),
    stdG: Number(stdG.toFixed(2)),
    stdB: Number(stdB.toFixed(2)),
    lumaMean: Number(lumaMean.toFixed(2)),
    lumaStd: Number(lumaStd.toFixed(2)),
    cbMean: Number(cbMean.toFixed(2)),
    cbStd: Number(cbStd.toFixed(2)),
    crMean: Number(crMean.toFixed(2)),
    crStd: Number(crStd.toFixed(2)),
    kelvinOffset,
  });
}

/**
 * Computes deterministic color distance and similarity telemetry between source and reference stats.
 */
export function computeShotColorDeltaMetrics(
  source: FrameColorStats,
  reference: FrameColorStats,
): ShotColorDeltaMetrics {
  const rgbMeanDelta =
    (Math.abs(source.meanR - reference.meanR) +
      Math.abs(source.meanG - reference.meanG) +
      Math.abs(source.meanB - reference.meanB)) /
    3;
  const dStdR = source.stdR - reference.stdR;
  const dStdG = source.stdG - reference.stdG;
  const dStdB = source.stdB - reference.stdB;
  const rgbStdDelta = Math.sqrt((dStdR * dStdR + dStdG * dStdG + dStdB * dStdB) / 3);
  const lumaDelta = Math.abs(source.lumaMean - reference.lumaMean);
  const dCb = source.cbMean - reference.cbMean;
  const dCr = source.crMean - reference.crMean;
  const chromaDelta = Math.sqrt(dCb * dCb + dCr * dCr);
  const kelvinDelta = Math.round(reference.kelvinOffset - source.kelvinOffset);

  // Normalized 0..100 match score (100 = exact match)
  const combinedErr = rgbMeanDelta * 0.65 + rgbStdDelta * 0.35;
  const matchScorePct = clampFinite(100 - (combinedErr / 128) * 100, 100, 0, 100);

  return Object.freeze({
    rgbMeanDelta: Number(rgbMeanDelta.toFixed(2)),
    rgbStdDelta: Number(rgbStdDelta.toFixed(2)),
    lumaDelta: Number(lumaDelta.toFixed(2)),
    chromaDelta: Number(chromaDelta.toFixed(2)),
    kelvinDelta,
    matchScorePct: Number(matchScorePct.toFixed(1)),
  });
}

/**
 * Soft Rec.709 YCbCr skin-tone mask weight in [0, 1].
 * Standard skin cluster: Cb in [77, 127], Cr in [133, 173], Y > 30.
 */
function computeSkinToneWeight(y: number, cb: number, cr: number): number {
  if (y < 24 || y > 245) return 0;
  const dCb = (cb - 105) / 22;
  const dCr = (cr - 152) / 20;
  const dist2 = dCb * dCb + dCr * dCr;
  if (dist2 >= 2.25) return 0;
  return Math.exp(-dist2 * 1.15);
}

function safeStdScale(refStd: number, srcStd: number): number {
  if (!Number.isFinite(refStd) || !Number.isFinite(srcStd)) return 1;
  if (srcStd < 1.5) {
    // Near-flat source: avoid amplifying numerical noise; apply mild lift toward refStd
    return 1;
  }
  return clampFinite(refStd / srcStd, 1, 0.25, 4.0);
}

function isBypassConfig(config: VideoShotColorMatchConfig): boolean {
  return (
    !config.enabled ||
    config.mix <= 0 ||
    (config.colorStrength <= 0 && config.lumaMatch <= 0 && config.whiteBalanceAlign <= 0)
  );
}

/**
 * Non-mutating RGBA shot-to-shot color match, reference histogram transfer & white-balance engine.
 *
 * - Preserves alpha channel verbatim.
 * - Returns an exact bit-identical copy when `enabled: false`, `mix === 0`, all strengths are 0,
 *   or dimensions/buffer lengths are invalid.
 */
export function applyVideoShotColorMatchToRgba(
  sourceRgba: Uint8ClampedArray,
  width: number,
  height: number,
  config: Partial<VideoShotColorMatchConfig> | null | undefined,
  referenceRgba?: Uint8ClampedArray | null,
): Uint8ClampedArray {
  const out = new Uint8ClampedArray(sourceRgba);
  const normalized = normalizeVideoShotColorMatchConfig(config);

  if (
    isBypassConfig(normalized) ||
    !Number.isFinite(width) ||
    !Number.isFinite(height) ||
    width <= 0 ||
    height <= 0
  ) {
    return out;
  }

  const safeW = Math.floor(width);
  const safeH = Math.floor(height);
  const pixelCount = safeW * safeH;
  const byteLen = pixelCount * 4;
  if (pixelCount <= 0 || sourceRgba.length < byteLen) {
    return out;
  }

  const srcStats = extractFrameColorStats(sourceRgba, safeW, safeH);
  let refStats: FrameColorStats;
  if (referenceRgba && referenceRgba.length >= 4) {
    if (referenceRgba.length >= byteLen) {
      refStats = extractFrameColorStats(referenceRgba, safeW, safeH);
    } else {
      const refPixels = Math.floor(referenceRgba.length / 4);
      refStats = extractFrameColorStats(referenceRgba, refPixels, 1);
    }
  } else {
    refStats = getSyntheticReferenceStats(normalized);
  }

  const colorF = normalized.colorStrength / 100;
  const lumaF = normalized.lumaMatch / 100;
  const wbF = normalized.whiteBalanceAlign / 100;
  const skinF = normalized.skinProtect / 100;
  const mixF = normalized.mix / 100;

  // Precompute transfer ratios
  const scaleR = safeStdScale(refStats.stdR, srcStats.stdR);
  const scaleG = safeStdScale(refStats.stdG, srcStats.stdG);
  const scaleB = safeStdScale(refStats.stdB, srcStats.stdB);
  const scaleY = safeStdScale(refStats.lumaStd, srcStats.lumaStd);
  const scaleCb = safeStdScale(refStats.cbStd, srcStats.cbStd);
  const scaleCr = safeStdScale(refStats.crStd, srcStats.crStd);

  // Chromatic white-balance ratios normalized by luma so WB aligns tint without blowing out exposure
  const srcLumaSafe = Math.max(8, srcStats.lumaMean);
  const refLumaSafe = Math.max(8, refStats.lumaMean);
  const wbGainR = clampFinite(
    (refStats.meanR / refLumaSafe) / Math.max(0.1, srcStats.meanR / srcLumaSafe),
    1,
    0.45,
    2.2,
  );
  const wbGainG = clampFinite(
    (refStats.meanG / refLumaSafe) / Math.max(0.1, srcStats.meanG / srcLumaSafe),
    1,
    0.55,
    1.8,
  );
  const wbGainB = clampFinite(
    (refStats.meanB / refLumaSafe) / Math.max(0.1, srcStats.meanB / srcLumaSafe),
    1,
    0.45,
    2.2,
  );

  for (let i = 0; i < byteLen; i += 4) {
    const r0 = sourceRgba[i];
    const g0 = sourceRgba[i + 1];
    const b0 = sourceRgba[i + 2];
    const a0 = sourceRgba[i + 3];

    // Rec.709 YCbCr decomposition for luma/chroma separation & skin-tone qualifier
    const y0 = 0.2126 * r0 + 0.7152 * g0 + 0.0722 * b0;
    const cb0 = 128 + (-0.1146 * r0 - 0.3854 * g0 + 0.5 * b0);
    const cr0 = 128 + (0.5 * r0 - 0.4542 * g0 - 0.0458 * b0);

    const skinWeight = skinF > 0 ? computeSkinToneWeight(y0, cb0, cr0) * skinF * 0.85 : 0;
    const chromaGuard = 1 - skinWeight;

    let rOut = r0;
    let gOut = g0;
    let bOut = b0;

    switch (normalized.mode) {
      case 'reinhard-lab-transfer': {
        // Perceptual luminance + opponent chroma (Cb/Cr) moment transfer
        const targetY = (y0 - srcStats.lumaMean) * scaleY + refStats.lumaMean;
        const yMatched = y0 + (targetY - y0) * lumaF;

        const effChroma = Math.min(1, colorF + wbF * 0.35) * chromaGuard;
        const targetCb = (cb0 - srcStats.cbMean) * scaleCb + refStats.cbMean;
        const targetCr = (cr0 - srcStats.crMean) * scaleCr + refStats.crMean;

        const cbMatched = cb0 + (targetCb - cb0) * effChroma;
        const crMatched = cr0 + (targetCr - cr0) * effChroma;

        // Rec.709 inverse YCbCr -> RGB
        const cbShift = cbMatched - 128;
        const crShift = crMatched - 128;
        rOut = yMatched + 1.5748 * crShift;
        gOut = yMatched - 0.1873 * cbShift - 0.4681 * crShift;
        bOut = yMatched + 1.8556 * cbShift;
        break;
      }

      case 'rgb-mean-std-match': {
        // Direct RGB per-channel mean & standard-deviation transfer with luma/chroma weighting
        const fullR = (r0 - srcStats.meanR) * scaleR + refStats.meanR;
        const fullG = (g0 - srcStats.meanG) * scaleG + refStats.meanG;
        const fullB = (b0 - srcStats.meanB) * scaleB + refStats.meanB;

        // Blend WB chromatic adaptation into target
        const wbR = r0 * (1 + (wbGainR - 1) * wbF * 0.5);
        const wbG = g0 * (1 + (wbGainG - 1) * wbF * 0.5);
        const wbB = b0 * (1 + (wbGainB - 1) * wbF * 0.5);

        const targetR = fullR * (1 - wbF * 0.25) + wbR * (wbF * 0.25);
        const targetG = fullG * (1 - wbF * 0.25) + wbG * (wbF * 0.25);
        const targetB = fullB * (1 - wbF * 0.25) + wbB * (wbF * 0.25);

        const tY = 0.2126 * targetR + 0.7152 * targetG + 0.0722 * targetB;
        const tCb = 128 + (-0.1146 * targetR - 0.3854 * targetG + 0.5 * targetB);
        const tCr = 128 + (0.5 * targetR - 0.4542 * targetG - 0.0458 * targetB);

        const yFinal = y0 + (tY - y0) * lumaF;
        const effColor = colorF * chromaGuard;
        const cbFinal = cb0 + (tCb - cb0) * effColor;
        const crFinal = cr0 + (tCr - cr0) * effColor;

        const cbShift = cbFinal - 128;
        const crShift = crFinal - 128;
        rOut = yFinal + 1.5748 * crShift;
        gOut = yFinal - 0.1873 * cbShift - 0.4681 * crShift;
        bOut = yFinal + 1.8556 * cbShift;
        break;
      }

      case 'white-balance-align': {
        // Von Kries chromatic white-balance alignment + optional luma & chroma refinement
        const effWb = Math.min(1, wbF + colorF * 0.25) * chromaGuard;
        const adaptedR = r0 * (1 + (wbGainR - 1) * effWb);
        const adaptedG = g0 * (1 + (wbGainG - 1) * effWb);
        const adaptedB = b0 * (1 + (wbGainB - 1) * effWb);

        const aY = 0.2126 * adaptedR + 0.7152 * adaptedG + 0.0722 * adaptedB;
        const aCb = 128 + (-0.1146 * adaptedR - 0.3854 * adaptedG + 0.5 * adaptedB);
        const aCr = 128 + (0.5 * adaptedR - 0.4542 * adaptedG - 0.0458 * adaptedB);

        const targetY = (y0 - srcStats.lumaMean) * scaleY + refStats.lumaMean;
        const yFinal = aY + (targetY - aY) * lumaF;

        const cbRefPull = (refStats.cbMean - srcStats.cbMean) * colorF * 0.45 * chromaGuard;
        const crRefPull = (refStats.crMean - srcStats.crMean) * colorF * 0.45 * chromaGuard;

        const cbShift = aCb + cbRefPull - 128;
        const crShift = aCr + crRefPull - 128;
        rOut = yFinal + 1.5748 * crShift;
        gOut = yFinal - 0.1873 * cbShift - 0.4681 * crShift;
        bOut = yFinal + 1.8556 * cbShift;
        break;
      }

      case 'luma-contrast-curve': {
        // Luma-first exposure & contrast curve alignment with gentle proportional chroma preservation
        const linearTargetY = (y0 - srcStats.lumaMean) * scaleY + refStats.lumaMean;
        // Mild smooth midtone S-curve contrast convergence toward reference spread
        const normY = clampFinite(linearTargetY / 255, 0.5, 0, 1);
        const contrastBias = clampFinite((refStats.lumaStd - srcStats.lumaStd) / 128, 0, -0.35, 0.35);
        const sCurveY =
          (normY + contrastBias * normY * (1 - normY) * (2 * normY - 1)) * 255;
        const yFinal = y0 + (sCurveY - y0) * lumaF;

        const effChroma = Math.min(1, colorF * 0.6 + wbF * 0.4) * chromaGuard;
        const cbFinal = cb0 + (refStats.cbMean - srcStats.cbMean) * effChroma;
        const crFinal = cr0 + (refStats.crMean - srcStats.crMean) * effChroma;

        const cbShift = cbFinal - 128;
        const crShift = crFinal - 128;
        rOut = yFinal + 1.5748 * crShift;
        gOut = yFinal - 0.1873 * cbShift - 0.4681 * crShift;
        bOut = yFinal + 1.8556 * cbShift;
        break;
      }
    }

    out[i] = clampByte(r0 + (rOut - r0) * mixF);
    out[i + 1] = clampByte(g0 + (gOut - g0) * mixF);
    out[i + 2] = clampByte(b0 + (bOut - b0) * mixF);
    out[i + 3] = a0;
  }

  return out;
}

/**
 * Concise human-readable telemetry summary for accessible live readouts.
 */
export function summarizeVideoShotColorMatchConfig(
  config: Partial<VideoShotColorMatchConfig> | null | undefined,
  deltaMetrics?: ShotColorDeltaMetrics | null,
): string {
  const normalized = normalizeVideoShotColorMatchConfig(config);
  if (isBypassConfig(normalized)) {
    return 'Shot Color Match · Bypass (0% match)';
  }
  const modeLabel = getModeLabel(normalized.mode);
  const baseSummary =
    `Shot Color Match · ${modeLabel} · Color ${normalized.colorStrength}% · ` +
    `Luma ${normalized.lumaMatch}% · WB ${normalized.whiteBalanceAlign}% · ` +
    `Skin ${normalized.skinProtect}% · Mix ${normalized.mix}%`;

  if (deltaMetrics && Number.isFinite(deltaMetrics.matchScorePct)) {
    const kSign = deltaMetrics.kelvinDelta > 0 ? '+' : '';
    return `${baseSummary} · Match ${deltaMetrics.matchScorePct.toFixed(1)}% · ΔK ${kSign}${deltaMetrics.kelvinDelta}K`;
  }
  return baseSummary;
}
