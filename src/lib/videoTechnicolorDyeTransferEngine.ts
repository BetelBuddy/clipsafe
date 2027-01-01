/**
 * Pro-NLE Phase 122 — Video Film Print Halation, 3-Strip Technicolor Dye-Transfer & Cineon Log Shoulder Engine
 *
 * Pure, zero-dependency, deeply frozen, deterministic, CodeQL-clean RGBA video engine:
 * - 4 switch-validated operating modes: 2383 Print Halation, 3-Strip Technicolor IB,
 *   Cineon Soft Shoulder, Bleach Bypass Noir
 * - 4 deeply frozen studio presets backed by ReadonlyMap with prototype-safe lookup
 *   returning null for unknown/prototype keys
 * - 3-strip Technicolor IB dye-transfer matrix synthesis (cyan/magenta/yellow dye density,
 *   bleach-bypass silver retention, shadow/highlight split tint, optical saturation roll-off)
 * - Cineon Log-to-Lin / print-film shoulder & toe highlight compression (10-bit black/white
 *   reference points, film gamma, shoulder knee softness)
 * - Deterministic separable red-orange highlight halation emulsion scatter (threshold, radius,
 *   intensity) with zero Math.random() calls
 * - Exact bit-identical non-mutating bypass, verbatim alpha preservation, deterministic
 *   telemetry, safe FFmpeg filtergraph builder (`eq`, `colorchannelmixer`, `curves`,
 *   `gblur`/blend halation chain or `'null'`), and concise human-readable summary
 */

export type VideoTechnicolorDyeTransferMode =
  | '2383-print-halation'
  | '3-strip-technicolor-ib'
  | 'cineon-soft-shoulder'
  | 'bleach-bypass-noir';

export type VideoTechnicolorDyeTransferPresetId =
  | '2383-print-halation'
  | '3-strip-technicolor-ib'
  | 'cineon-soft-shoulder'
  | 'bleach-bypass-noir';

export interface VideoTechnicolorDyeTransferConfig {
  readonly enabled: boolean;
  readonly mode: VideoTechnicolorDyeTransferMode;
  /** Technicolor IB cyan dye absorption / red-matrix density (0..100%). */
  readonly cyanDyeDensityPct: number;
  /** Technicolor IB magenta dye absorption / green-matrix density (0..100%). */
  readonly magentaDyeDensityPct: number;
  /** Technicolor IB yellow dye absorption / blue-matrix density (0..100%). */
  readonly yellowDyeDensityPct: number;
  /** Bleach-bypass metallic silver retention strength (0..100%). */
  readonly bleachBypassSilverPct: number;
  /** Shadow/highlight split tint (-100..100%; negative = cool shadows/warm highlights, positive = warm shadows/crisp highlights). */
  readonly shadowHighlightSplitPct: number;
  /** Optical highlight saturation roll-off mimicking print stock (0..100%). */
  readonly opticalSatRolloffPct: number;
  /** Cineon 10-bit black point code value (0..150, standard 95). */
  readonly cineonBlackPoint: number;
  /** Cineon 10-bit white point code value (500..1023, standard 685). */
  readonly cineonWhitePoint: number;
  /** Print-film gamma exponent (0.6..2.4, standard 1.0). */
  readonly filmGamma: number;
  /** Print-film shoulder & toe knee softness (0..100%). */
  readonly shoulderKneeSoftnessPct: number;
  /** Highlight luma threshold for red-orange halation scatter (40..98%). */
  readonly halationThresholdPct: number;
  /** Red-orange highlight halation scatter radius in pixels (1..16 px). */
  readonly halationRadiusPx: number;
  /** Red-orange highlight halation scatter intensity (0..100%). */
  readonly halationIntensityPct: number;
  /** Parallel dry/wet blend percentage (0..100%). */
  readonly mixPct: number;
}

export interface VideoTechnicolorDyeTransferPreset {
  readonly id: VideoTechnicolorDyeTransferPresetId;
  readonly label: string;
  readonly description: string;
  readonly config: VideoTechnicolorDyeTransferConfig;
}

export interface VideoTechnicolorDyeTransferTelemetry {
  readonly isBypassed: boolean;
  readonly mode: VideoTechnicolorDyeTransferMode;
  readonly pixelCount: number;
  readonly meanLumaBefore: number;
  readonly meanLumaAfter: number;
  readonly highlightCompressionPct: number;
  readonly halationCoveragePct: number;
  readonly dyeMatrixShiftDelta: number;
  readonly silverRetentionPct: number;
  readonly effectiveMixPct: number;
}

export const VIDEO_TECHNICOLOR_DYE_TRANSFER_BOUNDS = Object.freeze({
  cyanDyeDensityPct: Object.freeze({ min: 0, max: 100, defaultValue: 0 }),
  magentaDyeDensityPct: Object.freeze({ min: 0, max: 100, defaultValue: 0 }),
  yellowDyeDensityPct: Object.freeze({ min: 0, max: 100, defaultValue: 0 }),
  bleachBypassSilverPct: Object.freeze({ min: 0, max: 100, defaultValue: 0 }),
  shadowHighlightSplitPct: Object.freeze({ min: -100, max: 100, defaultValue: 0 }),
  opticalSatRolloffPct: Object.freeze({ min: 0, max: 100, defaultValue: 20 }),
  cineonBlackPoint: Object.freeze({ min: 0, max: 150, defaultValue: 95 }),
  cineonWhitePoint: Object.freeze({ min: 500, max: 1023, defaultValue: 685 }),
  filmGamma: Object.freeze({ min: 0.6, max: 2.4, defaultValue: 1.0 }),
  shoulderKneeSoftnessPct: Object.freeze({ min: 0, max: 100, defaultValue: 30 }),
  halationThresholdPct: Object.freeze({ min: 40, max: 98, defaultValue: 78 }),
  halationRadiusPx: Object.freeze({ min: 1, max: 16, defaultValue: 5 }),
  halationIntensityPct: Object.freeze({ min: 0, max: 100, defaultValue: 0 }),
  mixPct: Object.freeze({ min: 0, max: 100, defaultValue: 0 }),
});

export const VIDEO_TECHNICOLOR_DYE_TRANSFER_MODES: readonly VideoTechnicolorDyeTransferMode[] =
  Object.freeze([
    '2383-print-halation',
    '3-strip-technicolor-ib',
    'cineon-soft-shoulder',
    'bleach-bypass-noir',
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

export function normalizeVideoTechnicolorDyeTransferMode(
  value: unknown,
): VideoTechnicolorDyeTransferMode {
  switch (value) {
    case '2383-print-halation':
    case '3-strip-technicolor-ib':
    case 'cineon-soft-shoulder':
    case 'bleach-bypass-noir':
      return value;
    default:
      return '2383-print-halation';
  }
}

export function getVideoTechnicolorDyeTransferModeLabel(
  mode: VideoTechnicolorDyeTransferMode,
): string {
  switch (mode) {
    case '2383-print-halation':
      return '2383 Print Halation';
    case '3-strip-technicolor-ib':
      return '3-Strip Technicolor IB';
    case 'cineon-soft-shoulder':
      return 'Cineon Soft Shoulder';
    case 'bleach-bypass-noir':
      return 'Bleach Bypass Noir';
    default:
      return '2383 Print Halation';
  }
}

export function createBypassVideoTechnicolorDyeTransferConfig(): VideoTechnicolorDyeTransferConfig {
  return Object.freeze({
    enabled: false,
    mode: '2383-print-halation',
    cyanDyeDensityPct: VIDEO_TECHNICOLOR_DYE_TRANSFER_BOUNDS.cyanDyeDensityPct.defaultValue,
    magentaDyeDensityPct: VIDEO_TECHNICOLOR_DYE_TRANSFER_BOUNDS.magentaDyeDensityPct.defaultValue,
    yellowDyeDensityPct: VIDEO_TECHNICOLOR_DYE_TRANSFER_BOUNDS.yellowDyeDensityPct.defaultValue,
    bleachBypassSilverPct: VIDEO_TECHNICOLOR_DYE_TRANSFER_BOUNDS.bleachBypassSilverPct.defaultValue,
    shadowHighlightSplitPct:
      VIDEO_TECHNICOLOR_DYE_TRANSFER_BOUNDS.shadowHighlightSplitPct.defaultValue,
    opticalSatRolloffPct: VIDEO_TECHNICOLOR_DYE_TRANSFER_BOUNDS.opticalSatRolloffPct.defaultValue,
    cineonBlackPoint: VIDEO_TECHNICOLOR_DYE_TRANSFER_BOUNDS.cineonBlackPoint.defaultValue,
    cineonWhitePoint: VIDEO_TECHNICOLOR_DYE_TRANSFER_BOUNDS.cineonWhitePoint.defaultValue,
    filmGamma: VIDEO_TECHNICOLOR_DYE_TRANSFER_BOUNDS.filmGamma.defaultValue,
    shoulderKneeSoftnessPct:
      VIDEO_TECHNICOLOR_DYE_TRANSFER_BOUNDS.shoulderKneeSoftnessPct.defaultValue,
    halationThresholdPct: VIDEO_TECHNICOLOR_DYE_TRANSFER_BOUNDS.halationThresholdPct.defaultValue,
    halationRadiusPx: VIDEO_TECHNICOLOR_DYE_TRANSFER_BOUNDS.halationRadiusPx.defaultValue,
    halationIntensityPct: VIDEO_TECHNICOLOR_DYE_TRANSFER_BOUNDS.halationIntensityPct.defaultValue,
    mixPct: VIDEO_TECHNICOLOR_DYE_TRANSFER_BOUNDS.mixPct.defaultValue,
  });
}

export function sanitizeVideoTechnicolorDyeTransferConfig(
  input?: Partial<VideoTechnicolorDyeTransferConfig> | null,
): VideoTechnicolorDyeTransferConfig {
  const bypass = createBypassVideoTechnicolorDyeTransferConfig();
  if (!input || typeof input !== 'object') {
    return bypass;
  }

  const cineonBlackPoint = Math.round(
    clampFinite(
      input.cineonBlackPoint,
      VIDEO_TECHNICOLOR_DYE_TRANSFER_BOUNDS.cineonBlackPoint.min,
      VIDEO_TECHNICOLOR_DYE_TRANSFER_BOUNDS.cineonBlackPoint.max,
      bypass.cineonBlackPoint,
    ),
  );
  const cineonWhitePoint = Math.round(
    clampFinite(
      input.cineonWhitePoint,
      Math.max(cineonBlackPoint + 200, VIDEO_TECHNICOLOR_DYE_TRANSFER_BOUNDS.cineonWhitePoint.min),
      VIDEO_TECHNICOLOR_DYE_TRANSFER_BOUNDS.cineonWhitePoint.max,
      bypass.cineonWhitePoint,
    ),
  );

  return Object.freeze({
    enabled: Boolean(input.enabled),
    mode: normalizeVideoTechnicolorDyeTransferMode(input.mode),
    cyanDyeDensityPct: roundTo(
      clampFinite(
        input.cyanDyeDensityPct,
        VIDEO_TECHNICOLOR_DYE_TRANSFER_BOUNDS.cyanDyeDensityPct.min,
        VIDEO_TECHNICOLOR_DYE_TRANSFER_BOUNDS.cyanDyeDensityPct.max,
        bypass.cyanDyeDensityPct,
      ),
      1,
    ),
    magentaDyeDensityPct: roundTo(
      clampFinite(
        input.magentaDyeDensityPct,
        VIDEO_TECHNICOLOR_DYE_TRANSFER_BOUNDS.magentaDyeDensityPct.min,
        VIDEO_TECHNICOLOR_DYE_TRANSFER_BOUNDS.magentaDyeDensityPct.max,
        bypass.magentaDyeDensityPct,
      ),
      1,
    ),
    yellowDyeDensityPct: roundTo(
      clampFinite(
        input.yellowDyeDensityPct,
        VIDEO_TECHNICOLOR_DYE_TRANSFER_BOUNDS.yellowDyeDensityPct.min,
        VIDEO_TECHNICOLOR_DYE_TRANSFER_BOUNDS.yellowDyeDensityPct.max,
        bypass.yellowDyeDensityPct,
      ),
      1,
    ),
    bleachBypassSilverPct: roundTo(
      clampFinite(
        input.bleachBypassSilverPct,
        VIDEO_TECHNICOLOR_DYE_TRANSFER_BOUNDS.bleachBypassSilverPct.min,
        VIDEO_TECHNICOLOR_DYE_TRANSFER_BOUNDS.bleachBypassSilverPct.max,
        bypass.bleachBypassSilverPct,
      ),
      1,
    ),
    shadowHighlightSplitPct: roundTo(
      clampFinite(
        input.shadowHighlightSplitPct,
        VIDEO_TECHNICOLOR_DYE_TRANSFER_BOUNDS.shadowHighlightSplitPct.min,
        VIDEO_TECHNICOLOR_DYE_TRANSFER_BOUNDS.shadowHighlightSplitPct.max,
        bypass.shadowHighlightSplitPct,
      ),
      1,
    ),
    opticalSatRolloffPct: roundTo(
      clampFinite(
        input.opticalSatRolloffPct,
        VIDEO_TECHNICOLOR_DYE_TRANSFER_BOUNDS.opticalSatRolloffPct.min,
        VIDEO_TECHNICOLOR_DYE_TRANSFER_BOUNDS.opticalSatRolloffPct.max,
        bypass.opticalSatRolloffPct,
      ),
      1,
    ),
    cineonBlackPoint,
    cineonWhitePoint,
    filmGamma: roundTo(
      clampFinite(
        input.filmGamma,
        VIDEO_TECHNICOLOR_DYE_TRANSFER_BOUNDS.filmGamma.min,
        VIDEO_TECHNICOLOR_DYE_TRANSFER_BOUNDS.filmGamma.max,
        bypass.filmGamma,
      ),
      2,
    ),
    shoulderKneeSoftnessPct: roundTo(
      clampFinite(
        input.shoulderKneeSoftnessPct,
        VIDEO_TECHNICOLOR_DYE_TRANSFER_BOUNDS.shoulderKneeSoftnessPct.min,
        VIDEO_TECHNICOLOR_DYE_TRANSFER_BOUNDS.shoulderKneeSoftnessPct.max,
        bypass.shoulderKneeSoftnessPct,
      ),
      1,
    ),
    halationThresholdPct: roundTo(
      clampFinite(
        input.halationThresholdPct,
        VIDEO_TECHNICOLOR_DYE_TRANSFER_BOUNDS.halationThresholdPct.min,
        VIDEO_TECHNICOLOR_DYE_TRANSFER_BOUNDS.halationThresholdPct.max,
        bypass.halationThresholdPct,
      ),
      1,
    ),
    halationRadiusPx: Math.round(
      clampFinite(
        input.halationRadiusPx,
        VIDEO_TECHNICOLOR_DYE_TRANSFER_BOUNDS.halationRadiusPx.min,
        VIDEO_TECHNICOLOR_DYE_TRANSFER_BOUNDS.halationRadiusPx.max,
        bypass.halationRadiusPx,
      ),
    ),
    halationIntensityPct: roundTo(
      clampFinite(
        input.halationIntensityPct,
        VIDEO_TECHNICOLOR_DYE_TRANSFER_BOUNDS.halationIntensityPct.min,
        VIDEO_TECHNICOLOR_DYE_TRANSFER_BOUNDS.halationIntensityPct.max,
        bypass.halationIntensityPct,
      ),
      1,
    ),
    mixPct: roundTo(
      clampFinite(
        input.mixPct,
        VIDEO_TECHNICOLOR_DYE_TRANSFER_BOUNDS.mixPct.min,
        VIDEO_TECHNICOLOR_DYE_TRANSFER_BOUNDS.mixPct.max,
        bypass.mixPct,
      ),
      1,
    ),
  });
}

export function isVideoTechnicolorDyeTransferBypassed(
  input?: Partial<VideoTechnicolorDyeTransferConfig> | null,
): boolean {
  const c = sanitizeVideoTechnicolorDyeTransferConfig(input);
  if (!c.enabled || c.mixPct <= 0) return true;
  const isNeutral =
    c.cyanDyeDensityPct <= 0 &&
    c.magentaDyeDensityPct <= 0 &&
    c.yellowDyeDensityPct <= 0 &&
    c.bleachBypassSilverPct <= 0 &&
    Math.abs(c.shadowHighlightSplitPct) <= 0.01 &&
    c.halationIntensityPct <= 0 &&
    Math.abs(c.filmGamma - 1.0) <= 0.001 &&
    c.cineonBlackPoint === 95 &&
    c.cineonWhitePoint === 685 &&
    c.shoulderKneeSoftnessPct <= 0 &&
    c.opticalSatRolloffPct <= 0;
  return isNeutral;
}

export const VIDEO_TECHNICOLOR_DYE_TRANSFER_PRESETS: readonly VideoTechnicolorDyeTransferPreset[] =
  Object.freeze([
    Object.freeze({
      id: '2383-print-halation' as const,
      label: '2383 Print Halation',
      description:
        'Classic Kodak 2383 theatrical print emulation with cool cyan shadows, warm golden highlights, soft Cineon shoulder roll-off, and red-orange emulsion halation bloom.',
      config: Object.freeze({
        enabled: true,
        mode: '2383-print-halation' as const,
        cyanDyeDensityPct: 32,
        magentaDyeDensityPct: 24,
        yellowDyeDensityPct: 28,
        bleachBypassSilverPct: 8,
        shadowHighlightSplitPct: -34,
        opticalSatRolloffPct: 38,
        cineonBlackPoint: 98,
        cineonWhitePoint: 690,
        filmGamma: 1.12,
        shoulderKneeSoftnessPct: 48,
        halationThresholdPct: 74,
        halationRadiusPx: 6,
        halationIntensityPct: 46,
        mixPct: 94,
      }),
    }),
    Object.freeze({
      id: '3-strip-technicolor-ib' as const,
      label: '3-Strip Technicolor IB',
      description:
        'Authentic 3-strip imbibition CMY dye-transfer matrix with rich crimson-emerald separation, deep cyan-magenta dye density, optical highlight roll-off, and subtle halation.',
      config: Object.freeze({
        enabled: true,
        mode: '3-strip-technicolor-ib' as const,
        cyanDyeDensityPct: 68,
        magentaDyeDensityPct: 62,
        yellowDyeDensityPct: 56,
        bleachBypassSilverPct: 4,
        shadowHighlightSplitPct: -18,
        opticalSatRolloffPct: 45,
        cineonBlackPoint: 92,
        cineonWhitePoint: 678,
        filmGamma: 1.18,
        shoulderKneeSoftnessPct: 42,
        halationThresholdPct: 78,
        halationRadiusPx: 5,
        halationIntensityPct: 28,
        mixPct: 92,
      }),
    }),
    Object.freeze({
      id: 'cineon-soft-shoulder' as const,
      label: 'Cineon Soft Shoulder',
      description:
        'Filmic Cineon Log-to-Lin highlight roll-off with gentle print toe lift, wide shoulder knee compression, restrained CMY dye density, and delicate specular halation.',
      config: Object.freeze({
        enabled: true,
        mode: 'cineon-soft-shoulder' as const,
        cyanDyeDensityPct: 18,
        magentaDyeDensityPct: 16,
        yellowDyeDensityPct: 20,
        bleachBypassSilverPct: 0,
        shadowHighlightSplitPct: -12,
        opticalSatRolloffPct: 52,
        cineonBlackPoint: 108,
        cineonWhitePoint: 715,
        filmGamma: 0.94,
        shoulderKneeSoftnessPct: 78,
        halationThresholdPct: 80,
        halationRadiusPx: 7,
        halationIntensityPct: 22,
        mixPct: 90,
      }),
    }),
    Object.freeze({
      id: 'bleach-bypass-noir' as const,
      label: 'Bleach Bypass Noir',
      description:
        'High-contrast ENR silver-retention bleach-bypass print look with steely desaturated shadows, crushed silver contrast, cool shadow split, and focused red halation.',
      config: Object.freeze({
        enabled: true,
        mode: 'bleach-bypass-noir' as const,
        cyanDyeDensityPct: 22,
        magentaDyeDensityPct: 14,
        yellowDyeDensityPct: 16,
        bleachBypassSilverPct: 68,
        shadowHighlightSplitPct: -42,
        opticalSatRolloffPct: 60,
        cineonBlackPoint: 86,
        cineonWhitePoint: 660,
        filmGamma: 1.32,
        shoulderKneeSoftnessPct: 36,
        halationThresholdPct: 76,
        halationRadiusPx: 4,
        halationIntensityPct: 32,
        mixPct: 96,
      }),
    }),
  ]);

export const VIDEO_TECHNICOLOR_DYE_TRANSFER_PRESET_MAP: ReadonlyMap<
  string,
  VideoTechnicolorDyeTransferPreset
> = new Map(VIDEO_TECHNICOLOR_DYE_TRANSFER_PRESETS.map((preset) => [preset.id, preset]));

export function getVideoTechnicolorDyeTransferPresetById(
  presetId: unknown,
): VideoTechnicolorDyeTransferPreset | null {
  if (typeof presetId !== 'string') return null;
  return VIDEO_TECHNICOLOR_DYE_TRANSFER_PRESET_MAP.get(presetId) ?? null;
}

/**
 * Applies Cineon Log-to-Lin print shoulder & toe curve to a single normalized [0, 1] channel.
 */
function applyCineonPrintShoulder(
  v: number,
  blackOffset: number,
  whiteGain: number,
  filmGamma: number,
  shoulderSoftness: number,
): number {
  // Remap normalized signal through Cineon black/white reference points
  const rescaled = clampUnit((v - blackOffset) * whiteGain);
  // Apply print film gamma
  const gammaShaped = Math.pow(rescaled, filmGamma);
  if (shoulderSoftness <= 0.001) {
    return clampUnit(gammaShaped);
  }
  // Smooth print-film toe lift + hyperbolic highlight shoulder compression
  const toeLift = shoulderSoftness * 0.045 * Math.pow(1 - gammaShaped, 2.5);
  const shoulderK = 1 + shoulderSoftness * 0.85;
  const compressed =
    (gammaShaped * (1 + shoulderSoftness * 0.35)) / (1 + shoulderK * gammaShaped * 0.38);
  return clampUnit(compressed + toeLift);
}

/**
 * Mode-specific optical bias factors validated strictly via switch.
 */
function getModeProfile(mode: VideoTechnicolorDyeTransferMode): {
  readonly dyeMatrixBoost: number;
  readonly halationRedBias: number;
  readonly shoulderBias: number;
  readonly silverContrastBoost: number;
} {
  switch (mode) {
    case '3-strip-technicolor-ib':
      return {
        dyeMatrixBoost: 1.25,
        halationRedBias: 0.92,
        shoulderBias: 1.0,
        silverContrastBoost: 1.0,
      };
    case 'cineon-soft-shoulder':
      return {
        dyeMatrixBoost: 0.85,
        halationRedBias: 0.95,
        shoulderBias: 1.28,
        silverContrastBoost: 0.9,
      };
    case 'bleach-bypass-noir':
      return {
        dyeMatrixBoost: 0.9,
        halationRedBias: 1.08,
        shoulderBias: 1.05,
        silverContrastBoost: 1.32,
      };
    case '2383-print-halation':
    default:
      return {
        dyeMatrixBoost: 1.05,
        halationRedBias: 1.18,
        shoulderBias: 1.12,
        silverContrastBoost: 1.05,
      };
  }
}

/**
 * Deterministic separable box blur for red-orange halation highlight energy map.
 */
function blurHalationMap(
  src: Float32Array,
  width: number,
  height: number,
  radius: number,
): Float32Array {
  const pixelCount = width * height;
  const temp = new Float32Array(pixelCount);
  const dst = new Float32Array(pixelCount);
  const r = Math.max(1, Math.min(16, Math.round(radius)));

  // Horizontal pass
  for (let y = 0; y < height; y += 1) {
    const rowOffset = y * width;
    for (let x = 0; x < width; x += 1) {
      let sum = 0;
      let weightSum = 0;
      const xStart = Math.max(0, x - r);
      const xEnd = Math.min(width - 1, x + r);
      for (let kx = xStart; kx <= xEnd; kx += 1) {
        const w = r + 1 - Math.abs(kx - x);
        sum += src[rowOffset + kx] * w;
        weightSum += w;
      }
      temp[rowOffset + x] = weightSum > 0 ? sum / weightSum : src[rowOffset + x];
    }
  }

  // Vertical pass
  for (let y = 0; y < height; y += 1) {
    const yStart = Math.max(0, y - r);
    const yEnd = Math.min(height - 1, y + r);
    for (let x = 0; x < width; x += 1) {
      let sum = 0;
      let weightSum = 0;
      for (let ky = yStart; ky <= yEnd; ky += 1) {
        const w = r + 1 - Math.abs(ky - y);
        sum += temp[ky * width + x] * w;
        weightSum += w;
      }
      dst[y * width + x] = weightSum > 0 ? sum / weightSum : temp[y * width + x];
    }
  }

  return dst;
}

/**
 * Pure, deterministic, non-mutating RGBA processor for Pro-NLE Phase 122.
 * Preserves alpha verbatim and returns an exact bit-identical copy on bypass.
 */
export function processVideoTechnicolorDyeTransferRgba(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  inputConfig?: Partial<VideoTechnicolorDyeTransferConfig> | null,
): Uint8ClampedArray {
  const safeWidth = Math.max(0, Math.floor(width));
  const safeHeight = Math.max(0, Math.floor(height));
  const expectedLength = safeWidth * safeHeight * 4;
  if (expectedLength === 0 || rgba.length < expectedLength) {
    return new Uint8ClampedArray(rgba);
  }

  const config = sanitizeVideoTechnicolorDyeTransferConfig(inputConfig);
  if (isVideoTechnicolorDyeTransferBypassed(config)) {
    return new Uint8ClampedArray(rgba);
  }

  const profile = getModeProfile(config.mode);
  const pixelCount = safeWidth * safeHeight;
  const gradedR = new Float32Array(pixelCount);
  const gradedG = new Float32Array(pixelCount);
  const gradedB = new Float32Array(pixelCount);
  const halationMask = new Float32Array(pixelCount);

  const blackOffset = (config.cineonBlackPoint - 95) / 1023;
  const whiteSpan = Math.max(0.25, (config.cineonWhitePoint - config.cineonBlackPoint) / 590);
  const whiteGain = 1 / whiteSpan;
  const shoulderSoftness = clampUnit((config.shoulderKneeSoftnessPct / 100) * profile.shoulderBias);

  const cyanDye = (config.cyanDyeDensityPct / 100) * profile.dyeMatrixBoost;
  const magentaDye = (config.magentaDyeDensityPct / 100) * profile.dyeMatrixBoost;
  const yellowDye = (config.yellowDyeDensityPct / 100) * profile.dyeMatrixBoost;
  const silverRetention = config.bleachBypassSilverPct / 100;
  const splitTint = config.shadowHighlightSplitPct / 100;
  const satRolloff = config.opticalSatRolloffPct / 100;
  const halationThreshold = config.halationThresholdPct / 100;
  const halationIntensity = (config.halationIntensityPct / 100) * profile.halationRedBias;
  const mixFactor = config.mixPct / 100;

  for (let i = 0; i < pixelCount; i += 1) {
    const idx = i * 4;
    const r0 = rgba[idx] / 255;
    const g0 = rgba[idx + 1] / 255;
    const b0 = rgba[idx + 2] / 255;

    // 1. Cineon Log-to-Lin print shoulder & toe compression
    let r = applyCineonPrintShoulder(r0, blackOffset, whiteGain, config.filmGamma, shoulderSoftness);
    let g = applyCineonPrintShoulder(g0, blackOffset, whiteGain, config.filmGamma, shoulderSoftness);
    let b = applyCineonPrintShoulder(b0, blackOffset, whiteGain, config.filmGamma, shoulderSoftness);

    // 2. 3-Strip Technicolor IB CMY dye-transfer subtractive matrix synthesis
    if (cyanDye > 0 || magentaDye > 0 || yellowDye > 0) {
      const cDensity = 1 - r;
      const mDensity = 1 - g;
      const yDensity = 1 - b;

      // Subtractive dye density crosstalk emulating 3-strip imbibition matrices
      const rDye = clampUnit(
        r * (1 + cyanDye * 0.28) - mDensity * magentaDye * 0.08 + yDensity * yellowDye * 0.05,
      );
      const gDye = clampUnit(
        g * (1 + magentaDye * 0.14) - cDensity * cyanDye * 0.12 + yDensity * yellowDye * 0.06,
      );
      const bDye = clampUnit(
        b * (1 + yellowDye * 0.2) - cDensity * cyanDye * 0.06 - mDensity * magentaDye * 0.1,
      );
      r = rDye;
      g = gDye;
      b = bDye;
    }

    // 3. Shadow / highlight split tint (2383 teal-amber or inverse warm-cool)
    const luma = rec709Luma(r, g, b);
    if (Math.abs(splitTint) > 0.001) {
      const shadowWeight = Math.pow(1 - luma, 1.8);
      const highlightWeight = Math.pow(luma, 1.8);
      const shift = splitTint * 0.14;
      // Negative splitTint => cool cyan-teal shadows, warm amber highlights
      r = clampUnit(r + shift * shadowWeight - shift * 0.85 * highlightWeight);
      g = clampUnit(g - shift * 0.18 * shadowWeight - shift * 0.12 * highlightWeight);
      b = clampUnit(b - shift * shadowWeight + shift * 0.9 * highlightWeight);
    }

    // 4. Optical print-film highlight saturation roll-off
    if (satRolloff > 0.001) {
      const postLuma = rec709Luma(r, g, b);
      const highlightRoll = Math.pow(clampUnit(postLuma), 2.2) * satRolloff * 0.65;
      r = r + (postLuma - r) * highlightRoll;
      g = g + (postLuma - g) * highlightRoll;
      b = b + (postLuma - b) * highlightRoll;
    }

    // 5. Bleach-bypass metallic silver retention (monochrome S-curve overlay)
    if (silverRetention > 0.001) {
      const mono = rec709Luma(r, g, b);
      // Silver emulsion S-curve contrast
      const centered = mono - 0.5;
      const silverCurve = clampUnit(
        0.5 + centered * (1 + silverRetention * 0.55 * profile.silverContrastBoost),
      );
      const desatMix = silverRetention * 0.72;
      r = clampUnit(r * (1 - desatMix) + silverCurve * desatMix);
      g = clampUnit(g * (1 - desatMix) + silverCurve * desatMix);
      b = clampUnit(b * (1 - desatMix) + silverCurve * desatMix);
    }

    gradedR[i] = clampUnit(r);
    gradedG[i] = clampUnit(g);
    gradedB[i] = clampUnit(b);

    // Extract highlight energy above halation threshold for red-orange emulsion scatter
    if (halationIntensity > 0.001) {
      const sourceLuma = rec709Luma(r0, g0, b0);
      if (sourceLuma > halationThreshold) {
        halationMask[i] = (sourceLuma - halationThreshold) / Math.max(0.02, 1 - halationThreshold);
      }
    }
  }

  // 6. Red-orange highlight halation scatter pass
  const blurredHalation =
    halationIntensity > 0.001
      ? blurHalationMap(halationMask, safeWidth, safeHeight, config.halationRadiusPx)
      : null;

  const out = new Uint8ClampedArray(rgba.length);
  for (let i = 0; i < pixelCount; i += 1) {
    const idx = i * 4;
    let r = gradedR[i];
    let g = gradedG[i];
    let b = gradedB[i];

    if (blurredHalation !== null) {
      const glow = blurredHalation[i] * halationIntensity * 0.58;
      // Red-orange anti-halation backing scatter spectrum (R dominant, warm G, minimal B)
      r = clampUnit(1 - (1 - r) * (1 - clampUnit(glow * 1.0)));
      g = clampUnit(1 - (1 - g) * (1 - clampUnit(glow * 0.34)));
      b = clampUnit(1 - (1 - b) * (1 - clampUnit(glow * 0.08)));
    }

    const dryR = rgba[idx];
    const dryG = rgba[idx + 1];
    const dryB = rgba[idx + 2];

    out[idx] = clampByte(dryR + (r * 255 - dryR) * mixFactor);
    out[idx + 1] = clampByte(dryG + (g * 255 - dryG) * mixFactor);
    out[idx + 2] = clampByte(dryB + (b * 255 - dryB) * mixFactor);
    out[idx + 3] = rgba[idx + 3];
  }

  // Preserve any trailing bytes verbatim if buffer exceeded width*height*4
  for (let j = expectedLength; j < rgba.length; j += 1) {
    out[j] = rgba[j];
  }

  return out;
}

/**
 * Deterministic telemetry analyzer for Pro-NLE Phase 122.
 */
export function analyzeVideoTechnicolorDyeTransferTelemetry(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  inputConfig?: Partial<VideoTechnicolorDyeTransferConfig> | null,
): VideoTechnicolorDyeTransferTelemetry {
  const safeWidth = Math.max(0, Math.floor(width));
  const safeHeight = Math.max(0, Math.floor(height));
  const pixelCount = safeWidth * safeHeight;
  const config = sanitizeVideoTechnicolorDyeTransferConfig(inputConfig);
  const bypassed = isVideoTechnicolorDyeTransferBypassed(config);

  if (pixelCount === 0 || rgba.length < pixelCount * 4) {
    return Object.freeze({
      isBypassed: bypassed,
      mode: config.mode,
      pixelCount: 0,
      meanLumaBefore: 0,
      meanLumaAfter: 0,
      highlightCompressionPct: 0,
      halationCoveragePct: 0,
      dyeMatrixShiftDelta: 0,
      silverRetentionPct: bypassed ? 0 : config.bleachBypassSilverPct,
      effectiveMixPct: bypassed ? 0 : config.mixPct,
    });
  }

  const processed = bypassed
    ? rgba
    : processVideoTechnicolorDyeTransferRgba(rgba, safeWidth, safeHeight, config);

  let sumLumaBefore = 0;
  let sumLumaAfter = 0;
  let highlightPixels = 0;
  let highlightDeltaSum = 0;
  let halationPixels = 0;
  let chromaShiftSum = 0;
  const halThresh255 = (config.halationThresholdPct / 100) * 255;

  for (let i = 0; i < pixelCount; i += 1) {
    const idx = i * 4;
    const r0 = rgba[idx];
    const g0 = rgba[idx + 1];
    const b0 = rgba[idx + 2];
    const r1 = processed[idx];
    const g1 = processed[idx + 1];
    const b1 = processed[idx + 2];

    const luma0 = rec709Luma(r0, g0, b0);
    const luma1 = rec709Luma(r1, g1, b1);
    sumLumaBefore += luma0;
    sumLumaAfter += luma1;

    if (luma0 >= 180) {
      highlightPixels += 1;
      highlightDeltaSum += Math.abs(luma0 - luma1);
    }

    if (!bypassed && config.halationIntensityPct > 0 && luma0 >= halThresh255) {
      halationPixels += 1;
    }

    const rgBefore = r0 - g0;
    const rgAfter = r1 - g1;
    const bgBefore = b0 - g0;
    const bgAfter = b1 - g1;
    chromaShiftSum += Math.abs(rgAfter - rgBefore) + Math.abs(bgAfter - bgBefore);
  }

  const highlightCompressionPct =
    highlightPixels > 0
      ? roundTo(clampFinite((highlightDeltaSum / (highlightPixels * 75)) * 100, 0, 100, 0), 1)
      : 0;

  return Object.freeze({
    isBypassed: bypassed,
    mode: config.mode,
    pixelCount,
    meanLumaBefore: roundTo(sumLumaBefore / pixelCount, 2),
    meanLumaAfter: roundTo(sumLumaAfter / pixelCount, 2),
    highlightCompressionPct: bypassed ? 0 : highlightCompressionPct,
    halationCoveragePct: bypassed ? 0 : roundTo((halationPixels / pixelCount) * 100, 1),
    dyeMatrixShiftDelta: bypassed ? 0 : roundTo(chromaShiftSum / (pixelCount * 2), 2),
    silverRetentionPct: bypassed ? 0 : config.bleachBypassSilverPct,
    effectiveMixPct: bypassed ? 0 : config.mixPct,
  });
}

/**
 * Builds a deterministic, shell-safe FFmpeg filtergraph implementing the Phase 122
 * Cineon shoulder (`curves`/`eq`), 3-strip Technicolor IB dye-transfer (`colorchannelmixer`),
 * and red-orange highlight halation (`gblur` + `blend`) chain. Returns `'null'` on bypass.
 */
export function buildVideoTechnicolorDyeTransferFiltergraph(
  inputConfig?: Partial<VideoTechnicolorDyeTransferConfig> | null,
): string {
  const config = sanitizeVideoTechnicolorDyeTransferConfig(inputConfig);
  if (isVideoTechnicolorDyeTransferBypassed(config)) {
    return 'null';
  }

  const mix = config.mixPct / 100;
  const gamma = roundTo(clampFinite(1 + (config.filmGamma - 1) * mix, 0.5, 2.5, 1), 3);
  const contrast = roundTo(
    clampFinite(1 + (config.bleachBypassSilverPct / 100) * 0.35 * mix, 0.7, 1.6, 1),
    3,
  );
  const saturation = roundTo(
    clampFinite(
      1 +
        ((config.cyanDyeDensityPct + config.magentaDyeDensityPct + config.yellowDyeDensityPct) /
          300) *
          0.25 *
          mix -
        (config.bleachBypassSilverPct / 100) * 0.45 * mix,
      0.15,
      1.6,
      1,
    ),
    3,
  );

  // 3-strip Technicolor IB colorchannelmixer coefficients
  const c = (config.cyanDyeDensityPct / 100) * mix;
  const m = (config.magentaDyeDensityPct / 100) * mix;
  const y = (config.yellowDyeDensityPct / 100) * mix;
  const rr = roundTo(clampFinite(1 + c * 0.16, 0.7, 1.35, 1), 3);
  const rg = roundTo(clampFinite(-m * 0.06, -0.25, 0.25, 0), 3);
  const rb = roundTo(clampFinite(y * 0.04, -0.25, 0.25, 0), 3);
  const gr = roundTo(clampFinite(-c * 0.07, -0.25, 0.25, 0), 3);
  const gg = roundTo(clampFinite(1 + m * 0.1, 0.7, 1.35, 1), 3);
  const gb = roundTo(clampFinite(y * 0.04, -0.25, 0.25, 0), 3);
  const br = roundTo(clampFinite(-c * 0.04, -0.25, 0.25, 0), 3);
  const bg = roundTo(clampFinite(-m * 0.06, -0.25, 0.25, 0), 3);
  const bb = roundTo(clampFinite(1 + y * 0.14, 0.7, 1.35, 1), 3);

  // Cineon soft shoulder & toe control points for FFmpeg curves filter
  const toeOut = roundTo(
    clampFinite(0.02 + (config.shoulderKneeSoftnessPct / 100) * 0.03 * mix, 0, 0.1, 0.02),
    3,
  );
  const shoulderOut = roundTo(
    clampFinite(0.98 - (config.shoulderKneeSoftnessPct / 100) * 0.06 * mix, 0.85, 1, 0.96),
    3,
  );

  const baseChain = [
    `eq=gamma=${gamma}:contrast=${contrast}:saturation=${saturation}`,
    `colorchannelmixer=rr=${rr}:rg=${rg}:rb=${rb}:gr=${gr}:gg=${gg}:gb=${gb}:br=${br}:bg=${bg}:bb=${bb}`,
    `curves=m=0/${toeOut} 0.25/0.24 0.75/0.76 1/${shoulderOut}`,
  ].join(',');

  if (config.halationIntensityPct <= 0) {
    return baseChain;
  }

  const sigma = roundTo(clampFinite(config.halationRadiusPx * 1.15, 1, 20, 5), 2);
  const halOpacity = roundTo(
    clampFinite((config.halationIntensityPct / 100) * mix * 0.45, 0.02, 0.65, 0.2),
    3,
  );
  const threshLift = roundTo(
    clampFinite(-(config.halationThresholdPct / 100) * 0.45, -0.5, -0.1, -0.35),
    3,
  );

  return `${baseChain},split=2[tc_base][tc_hal];[tc_hal]eq=brightness=${threshLift}:contrast=1.8,gblur=sigma=${sigma},colorchannelmixer=rr=1.0:gg=0.34:bb=0.08[tc_glow];[tc_base][tc_glow]blend=all_mode=screen:all_opacity=${halOpacity}`;
}

/**
 * Human-readable concise telemetry summary for Pro-NLE Phase 122 UI status readout.
 */
export function summarizeVideoTechnicolorDyeTransferConfig(
  inputConfig?: Partial<VideoTechnicolorDyeTransferConfig> | null,
): string {
  const config = sanitizeVideoTechnicolorDyeTransferConfig(inputConfig);
  if (isVideoTechnicolorDyeTransferBypassed(config)) {
    return 'Bypass (linear print)';
  }

  const modeLabel = getVideoTechnicolorDyeTransferModeLabel(config.mode);
  const c = Math.round(config.cyanDyeDensityPct);
  const m = Math.round(config.magentaDyeDensityPct);
  const y = Math.round(config.yellowDyeDensityPct);
  const hal = Math.round(config.halationIntensityPct);
  const rad = Math.round(config.halationRadiusPx);
  const mix = Math.round(config.mixPct);

  return `${modeLabel} · Dye C${c}/M${m}/Y${y} · Gamma ${config.filmGamma.toFixed(2)} · Halation ${hal}% (${rad}px) · Mix ${mix}%`;
}
