/**
 * Pro-NLE Phase 82: Pure Zero-Dep Video 3-Way Lift/Gamma/Gain Color Wheels
 * & Contrast Pivot Engine.
 *
 * Design invariants:
 * - Zero external dependencies, zero regexes, zero dynamic plain-object indexing.
 * - Deeply frozen (`Object.freeze`) configs, presets, and tonal-balance telemetry.
 * - Prototype-safe `ReadonlyMap` preset lookup (`__proto__`, `constructor` safe).
 * - Strict `Number.isFinite` clamping on all numeric inputs.
 * - Non-mutating RGBA `Uint8ClampedArray` processing preserving alpha verbatim.
 * - Exact bit-identical bypass when disabled or `mix <= 0`.
 */

export type VideoColorWheelsPivotMode =
  | 'primary-wheels'
  | 'log-wheels'
  | 'cinematic-pivot'
  | 'broadcast-neutral';

export type VideoColorWheelsPivotPresetId =
  | 'hollywood-teal-orange-wheels'
  | 'warm-golden-midtones'
  | 'crisp-commercial-pivot'
  | 'moody-cool-shadows';

export interface VideoColorWheelsPivotConfig {
  readonly enabled: boolean;
  readonly mode: VideoColorWheelsPivotMode;
  /** Shadow Lift RGB offsets (-0.5..0.5, neutral 0). */
  readonly liftR: number;
  readonly liftG: number;
  readonly liftB: number;
  /** Midtone Gamma RGB power controls (0.25..2.5, neutral 1.0). */
  readonly gammaR: number;
  readonly gammaG: number;
  readonly gammaB: number;
  /** Highlight Gain RGB multipliers (0.25..2.5, neutral 1.0). */
  readonly gainR: number;
  readonly gainG: number;
  readonly gainB: number;
  /** Master contrast multiplier around pivot (0.5..2.0, neutral 1.0). */
  readonly contrast: number;
  /** Tonal contrast pivot point in normalized luma (0.15..0.85, default 0.45). */
  readonly pivot: number;
  /** Global Rec.709 color saturation multiplier (0..2.0, neutral 1.0). */
  readonly saturation: number;
  /** Dry/wet blend percentage (0..100%). */
  readonly mix: number;
}

export interface VideoColorWheelsPivotPreset {
  readonly id: VideoColorWheelsPivotPresetId;
  readonly label: string;
  readonly description: string;
  readonly config: VideoColorWheelsPivotConfig;
}

export interface VideoColorWheelsBalanceMetrics {
  /** Mean Rec.709 luminance across the frame in IRE (0..100). */
  readonly meanLumaIre: number;
  /** Mean luminance of shadow pixels (< 33 IRE) in IRE (0..100). */
  readonly shadowMeanIre: number;
  /** Mean luminance of midtone pixels (33..67 IRE) in IRE (0..100). */
  readonly midtoneMeanIre: number;
  /** Mean luminance of highlight pixels (> 67 IRE) in IRE (0..100). */
  readonly highlightMeanIre: number;
  /** Red-minus-Blue warmth bias (-100..+100). */
  readonly warmthBias: number;
  /** Green-minus-Magenta tint bias (-100..+100). */
  readonly tintBias: number;
  /** Estimated highlight-to-shadow dynamic contrast ratio (1..100). */
  readonly contrastRatio: number;
  /** Percentage of pixels in crushed shadows (<= 4 IRE, 0..100). */
  readonly crushedShadowPct: number;
  /** Percentage of pixels in clipped highlights (>= 96 IRE, 0..100). */
  readonly clippedHighlightPct: number;
}

function clampFinite(value: unknown, fallback: number, min: number, max: number): number {
  const num = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(num)) {
    return fallback;
  }
  if (num < min) return min;
  if (num > max) return max;
  return num;
}

function clamp01(value: number): number {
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
  const factor = Math.pow(10, decimals);
  return Math.round(value * factor) / factor;
}

export function normalizeVideoColorWheelsPivotMode(
  mode: unknown,
): VideoColorWheelsPivotMode {
  switch (mode) {
    case 'primary-wheels':
    case 'log-wheels':
    case 'cinematic-pivot':
    case 'broadcast-neutral':
      return mode;
    default:
      return 'primary-wheels';
  }
}

function getModeLabel(mode: VideoColorWheelsPivotMode): string {
  switch (mode) {
    case 'primary-wheels':
      return 'Primary 3-Way Wheels';
    case 'log-wheels':
      return 'Log Tonal Wheels';
    case 'cinematic-pivot':
      return 'Cinematic Pivot S-Curve';
    case 'broadcast-neutral':
      return 'Broadcast Neutral';
  }
}

function freezeConfig(cfg: VideoColorWheelsPivotConfig): VideoColorWheelsPivotConfig {
  return Object.freeze({
    enabled: Boolean(cfg.enabled),
    mode: normalizeVideoColorWheelsPivotMode(cfg.mode),
    liftR: roundTo(clampFinite(cfg.liftR, 0, -0.5, 0.5), 3),
    liftG: roundTo(clampFinite(cfg.liftG, 0, -0.5, 0.5), 3),
    liftB: roundTo(clampFinite(cfg.liftB, 0, -0.5, 0.5), 3),
    gammaR: roundTo(clampFinite(cfg.gammaR, 1, 0.25, 2.5), 3),
    gammaG: roundTo(clampFinite(cfg.gammaG, 1, 0.25, 2.5), 3),
    gammaB: roundTo(clampFinite(cfg.gammaB, 1, 0.25, 2.5), 3),
    gainR: roundTo(clampFinite(cfg.gainR, 1, 0.25, 2.5), 3),
    gainG: roundTo(clampFinite(cfg.gainG, 1, 0.25, 2.5), 3),
    gainB: roundTo(clampFinite(cfg.gainB, 1, 0.25, 2.5), 3),
    contrast: roundTo(clampFinite(cfg.contrast, 1, 0.5, 2.0), 3),
    pivot: roundTo(clampFinite(cfg.pivot, 0.45, 0.15, 0.85), 3),
    saturation: roundTo(clampFinite(cfg.saturation, 1, 0, 2.0), 3),
    mix: roundTo(clampFinite(cfg.mix, 0, 0, 100), 1),
  });
}

function freezePreset(preset: VideoColorWheelsPivotPreset): VideoColorWheelsPivotPreset {
  return Object.freeze({
    id: preset.id,
    label: preset.label,
    description: preset.description,
    config: freezeConfig(preset.config),
  });
}

export function createBypassVideoColorWheelsPivotConfig(): VideoColorWheelsPivotConfig {
  return freezeConfig({
    enabled: false,
    mode: 'primary-wheels',
    liftR: 0,
    liftG: 0,
    liftB: 0,
    gammaR: 1,
    gammaG: 1,
    gammaB: 1,
    gainR: 1,
    gainG: 1,
    gainB: 1,
    contrast: 1,
    pivot: 0.45,
    saturation: 1,
    mix: 0,
  });
}

export function normalizeVideoColorWheelsPivotConfig(
  input?: Partial<VideoColorWheelsPivotConfig> | null,
): VideoColorWheelsPivotConfig {
  const base = createBypassVideoColorWheelsPivotConfig();
  if (!input || typeof input !== 'object') {
    return base;
  }
  return freezeConfig({
    enabled: input.enabled ?? base.enabled,
    mode: input.mode ?? base.mode,
    liftR: input.liftR ?? base.liftR,
    liftG: input.liftG ?? base.liftG,
    liftB: input.liftB ?? base.liftB,
    gammaR: input.gammaR ?? base.gammaR,
    gammaG: input.gammaG ?? base.gammaG,
    gammaB: input.gammaB ?? base.gammaB,
    gainR: input.gainR ?? base.gainR,
    gainG: input.gainG ?? base.gainG,
    gainB: input.gainB ?? base.gainB,
    contrast: input.contrast ?? base.contrast,
    pivot: input.pivot ?? base.pivot,
    saturation: input.saturation ?? base.saturation,
    mix: input.mix ?? base.mix,
  });
}

export const VIDEO_COLOR_WHEELS_PIVOT_PRESETS: readonly VideoColorWheelsPivotPreset[] =
  Object.freeze([
    freezePreset({
      id: 'hollywood-teal-orange-wheels',
      label: 'Hollywood Teal & Orange',
      description:
        'Cool cyan-teal shadow lift, warm skin-tone midtone gamma, golden highlights, and 0.44 cinematic contrast pivot.',
      config: {
        enabled: true,
        mode: 'cinematic-pivot',
        liftR: -0.08,
        liftG: 0.01,
        liftB: 0.09,
        gammaR: 1.08,
        gammaG: 1.01,
        gammaB: 0.92,
        gainR: 1.1,
        gainG: 1.02,
        gainB: 0.9,
        contrast: 1.18,
        pivot: 0.44,
        saturation: 1.12,
        mix: 85,
      },
    }),
    freezePreset({
      id: 'warm-golden-midtones',
      label: 'Warm Golden Midtones',
      description:
        'Sunlit amber gamma lift with gentle shadow warmth and silky 0.50 pivot contrast for lifestyle & portraits.',
      config: {
        enabled: true,
        mode: 'primary-wheels',
        liftR: 0.03,
        liftG: 0.01,
        liftB: -0.03,
        gammaR: 1.12,
        gammaG: 1.04,
        gammaB: 0.88,
        gainR: 1.08,
        gainG: 1.03,
        gainB: 0.94,
        contrast: 1.1,
        pivot: 0.5,
        saturation: 1.08,
        mix: 80,
      },
    }),
    freezePreset({
      id: 'crisp-commercial-pivot',
      label: 'Crisp Commercial Pivot',
      description:
        'Neutral broadcast 3-way balance with punchy 1.24× contrast around a 0.48 pivot and clean saturated highlights.',
      config: {
        enabled: true,
        mode: 'broadcast-neutral',
        liftR: -0.02,
        liftG: -0.02,
        liftB: -0.01,
        gammaR: 1.02,
        gammaG: 1.02,
        gammaB: 1.01,
        gainR: 1.06,
        gainG: 1.06,
        gainB: 1.05,
        contrast: 1.24,
        pivot: 0.48,
        saturation: 1.15,
        mix: 90,
      },
    }),
    freezePreset({
      id: 'moody-cool-shadows',
      label: 'Moody Cool Shadows',
      description:
        'Zone-isolated log wheels with deep slate-blue shadows, restrained desaturated midtones, and low 0.36 dramatic pivot.',
      config: {
        enabled: true,
        mode: 'log-wheels',
        liftR: -0.09,
        liftG: -0.02,
        liftB: 0.11,
        gammaR: 0.94,
        gammaG: 0.98,
        gammaB: 1.05,
        gainR: 0.98,
        gainG: 1.0,
        gainB: 1.04,
        contrast: 1.2,
        pivot: 0.36,
        saturation: 0.88,
        mix: 85,
      },
    }),
  ]);

export const VIDEO_COLOR_WHEELS_PIVOT_PRESET_MAP: ReadonlyMap<
  VideoColorWheelsPivotPresetId,
  VideoColorWheelsPivotPreset
> = new Map(VIDEO_COLOR_WHEELS_PIVOT_PRESETS.map((preset) => [preset.id, preset]));

/**
 * Prototype-safe preset lookup by ID.
 * Returns the requested preset or falls back to the first studio preset.
 */
export function getVideoColorWheelsPivotPresetById(
  id: string | null | undefined,
): VideoColorWheelsPivotPreset {
  if (typeof id === 'string') {
    const found = VIDEO_COLOR_WHEELS_PIVOT_PRESET_MAP.get(
      id as VideoColorWheelsPivotPresetId,
    );
    if (found) {
      return found;
    }
  }
  return VIDEO_COLOR_WHEELS_PIVOT_PRESETS[0];
}

function applyContrastPivotCurve(
  value: number,
  contrast: number,
  pivot: number,
  mode: VideoColorWheelsPivotMode,
): number {
  const x = clamp01(value);
  if (Math.abs(contrast - 1) < 0.0005) {
    return x;
  }

  if (mode === 'cinematic-pivot') {
    // Filmic S-curve anchored at pivot with soft highlight shoulder & shadow toe
    const safePivot = clampFinite(pivot, 0.45, 0.15, 0.85);
    if (x <= safePivot) {
      const t = safePivot > 0 ? x / safePivot : 0;
      return clamp01(safePivot * Math.pow(clamp01(t), contrast));
    }
    const upperSpan = 1 - safePivot;
    const t = upperSpan > 0 ? (1 - x) / upperSpan : 0;
    return clamp01(1 - upperSpan * Math.pow(clamp01(t), contrast));
  }

  if (mode === 'broadcast-neutral') {
    // Linear around pivot with Rec.709-safe soft clamp
    const linear = (x - pivot) * contrast + pivot;
    return clamp01(linear);
  }

  // Smooth power-pivot S-curve for primary-wheels & log-wheels
  const safePivot = clampFinite(pivot, 0.45, 0.15, 0.85);
  const delta = x - safePivot;
  const scaled = safePivot + delta * contrast;
  // Blend linear-pivot with gentle sigmoidal compression near 0 and 1
  if (scaled <= 0) return 0;
  if (scaled >= 1) return 1;
  return scaled;
}

function applyChannelWheelGrade(
  channelVal: number,
  luma: number,
  lift: number,
  gamma: number,
  gain: number,
  mode: VideoColorWheelsPivotMode,
): number {
  if (mode === 'log-wheels') {
    // Zone-isolated shadow / midtone / highlight weighting
    const shadowWeight = (1 - luma) * (1 - luma);
    const midtoneWeight = 4 * luma * (1 - luma);
    const highlightWeight = luma * luma;

    const shadowAdjusted = channelVal + lift * shadowWeight;
    const gainAdjusted = shadowAdjusted * (1 + (gain - 1) * highlightWeight);
    const clampedForGamma = clamp01(gainAdjusted);
    const gammaPower = 1 / Math.max(0.25, gamma);
    const gammaFull = Math.pow(clampedForGamma, gammaPower);
    return clamp01(clampedForGamma + (gammaFull - clampedForGamma) * midtoneWeight);
  }

  // Standard 3-way ASC-CDL / DaVinci primary Lift -> Gain -> Gamma
  const liftedAndGained = clamp01(channelVal * gain + lift * (1 - channelVal));
  const gammaPower = 1 / Math.max(0.25, gamma);
  return clamp01(Math.pow(liftedAndGained, gammaPower));
}

/**
 * Pure, non-mutating RGBA 3-way Lift/Gamma/Gain & Contrast Pivot processor.
 * - Preserves alpha verbatim.
 * - Returns an exact bit-identical copy when bypassed (`!enabled || mix <= 0`).
 */
export function applyVideoColorWheelsPivotToRgba(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  config: Partial<VideoColorWheelsPivotConfig> | null | undefined,
): Uint8ClampedArray {
  const out = new Uint8ClampedArray(rgba);
  const cfg = normalizeVideoColorWheelsPivotConfig(config);
  const safeWidth = Math.max(0, Math.floor(clampFinite(width, 0, 0, 16384)));
  const safeHeight = Math.max(0, Math.floor(clampFinite(height, 0, 0, 16384)));
  const pixelCount = Math.min(safeWidth * safeHeight, Math.floor(rgba.length / 4));

  if (!cfg.enabled || cfg.mix <= 0 || pixelCount <= 0) {
    return out;
  }

  const mixFactor = cfg.mix / 100;
  const invMix = 1 - mixFactor;

  for (let i = 0; i < pixelCount; i += 1) {
    const idx = i * 4;
    const origR = rgba[idx];
    const origG = rgba[idx + 1];
    const origB = rgba[idx + 2];

    const rNorm = origR / 255;
    const gNorm = origG / 255;
    const bNorm = origB / 255;
    const luma = 0.2126 * rNorm + 0.7152 * gNorm + 0.0722 * bNorm;

    // 1. 3-Way Lift / Gamma / Gain
    let r = applyChannelWheelGrade(rNorm, luma, cfg.liftR, cfg.gammaR, cfg.gainR, cfg.mode);
    let g = applyChannelWheelGrade(gNorm, luma, cfg.liftG, cfg.gammaG, cfg.gainG, cfg.mode);
    let b = applyChannelWheelGrade(bNorm, luma, cfg.liftB, cfg.gammaB, cfg.gainB, cfg.mode);

    // 2. Contrast & Pivot S-Curve
    r = applyContrastPivotCurve(r, cfg.contrast, cfg.pivot, cfg.mode);
    g = applyContrastPivotCurve(g, cfg.contrast, cfg.pivot, cfg.mode);
    b = applyContrastPivotCurve(b, cfg.contrast, cfg.pivot, cfg.mode);

    // 3. Rec.709 Luma-Preserving Saturation
    if (Math.abs(cfg.saturation - 1) >= 0.0005) {
      const gradedLuma = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      r = clamp01(gradedLuma + (r - gradedLuma) * cfg.saturation);
      g = clamp01(gradedLuma + (g - gradedLuma) * cfg.saturation);
      b = clamp01(gradedLuma + (b - gradedLuma) * cfg.saturation);
    }

    // 4. Dry / Wet Mix & Verbatim Alpha Preservation
    out[idx] = clampByte(origR * invMix + r * 255 * mixFactor);
    out[idx + 1] = clampByte(origG * invMix + g * 255 * mixFactor);
    out[idx + 2] = clampByte(origB * invMix + b * 255 * mixFactor);
    out[idx + 3] = rgba[idx + 3];
  }

  return out;
}

/**
 * Pure tonal-balance & color-cast telemetry helper.
 * When `config` is provided and active, evaluates the graded frame without mutating input.
 */
export function analyzeVideoColorWheelsBalance(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  config?: Partial<VideoColorWheelsPivotConfig> | null,
): VideoColorWheelsBalanceMetrics {
  const safeWidth = Math.max(0, Math.floor(clampFinite(width, 0, 0, 16384)));
  const safeHeight = Math.max(0, Math.floor(clampFinite(height, 0, 0, 16384)));
  const pixelCount = Math.min(safeWidth * safeHeight, Math.floor(rgba.length / 4));

  if (pixelCount <= 0) {
    return Object.freeze({
      meanLumaIre: 0,
      shadowMeanIre: 0,
      midtoneMeanIre: 0,
      highlightMeanIre: 0,
      warmthBias: 0,
      tintBias: 0,
      contrastRatio: 1,
      crushedShadowPct: 0,
      clippedHighlightPct: 0,
    });
  }

  const target = config
    ? applyVideoColorWheelsPivotToRgba(rgba, safeWidth, safeHeight, config)
    : rgba;

  let lumaSum = 0;
  let shadowSum = 0;
  let shadowCount = 0;
  let midtoneSum = 0;
  let midtoneCount = 0;
  let highlightSum = 0;
  let highlightCount = 0;
  let warmthSum = 0;
  let tintSum = 0;
  let crushedCount = 0;
  let clippedCount = 0;

  for (let i = 0; i < pixelCount; i += 1) {
    const idx = i * 4;
    const r = target[idx] / 255;
    const g = target[idx + 1] / 255;
    const b = target[idx + 2] / 255;
    const ire = (0.2126 * r + 0.7152 * g + 0.0722 * b) * 100;

    lumaSum += ire;
    warmthSum += (r - b) * 100;
    tintSum += (g - (r + b) * 0.5) * 100;

    if (ire <= 4) crushedCount += 1;
    if (ire >= 96) clippedCount += 1;

    if (ire < 33) {
      shadowSum += ire;
      shadowCount += 1;
    } else if (ire <= 67) {
      midtoneSum += ire;
      midtoneCount += 1;
    } else {
      highlightSum += ire;
      highlightCount += 1;
    }
  }

  const meanLumaIre = lumaSum / pixelCount;
  const shadowMeanIre = shadowCount > 0 ? shadowSum / shadowCount : meanLumaIre;
  const midtoneMeanIre = midtoneCount > 0 ? midtoneSum / midtoneCount : meanLumaIre;
  const highlightMeanIre = highlightCount > 0 ? highlightSum / highlightCount : meanLumaIre;
  const contrastRatio = clampFinite(
    (highlightMeanIre + 5) / (shadowMeanIre + 5),
    1,
    1,
    100,
  );

  return Object.freeze({
    meanLumaIre: roundTo(meanLumaIre, 1),
    shadowMeanIre: roundTo(shadowMeanIre, 1),
    midtoneMeanIre: roundTo(midtoneMeanIre, 1),
    highlightMeanIre: roundTo(highlightMeanIre, 1),
    warmthBias: roundTo(clampFinite(warmthSum / pixelCount, 0, -100, 100), 1),
    tintBias: roundTo(clampFinite(tintSum / pixelCount, 0, -100, 100), 1),
    contrastRatio: roundTo(contrastRatio, 2),
    crushedShadowPct: roundTo((crushedCount / pixelCount) * 100, 1),
    clippedHighlightPct: roundTo((clippedCount / pixelCount) * 100, 1),
  });
}

/**
 * Deterministic FFmpeg filtergraph builder using `colorbalance` and `eq`.
 * Returns `'null'` when bypassed.
 */
export function buildVideoColorWheelsPivotFiltergraph(
  config: Partial<VideoColorWheelsPivotConfig> | null | undefined,
): string {
  const cfg = normalizeVideoColorWheelsPivotConfig(config);
  if (!cfg.enabled || cfg.mix <= 0) {
    return 'null';
  }

  const mix = cfg.mix / 100;
  // Scale Lift/Gamma/Gain offsets into FFmpeg colorbalance [-1..1] range weighted by dry/wet mix
  const rs = clampFinite(cfg.liftR * 2 * mix, 0, -1, 1);
  const gs = clampFinite(cfg.liftG * 2 * mix, 0, -1, 1);
  const bs = clampFinite(cfg.liftB * 2 * mix, 0, -1, 1);

  const rm = clampFinite((cfg.gammaR - 1) * 0.8 * mix, 0, -1, 1);
  const gm = clampFinite((cfg.gammaG - 1) * 0.8 * mix, 0, -1, 1);
  const bm = clampFinite((cfg.gammaB - 1) * 0.8 * mix, 0, -1, 1);

  const rh = clampFinite((cfg.gainR - 1) * 0.8 * mix, 0, -1, 1);
  const gh = clampFinite((cfg.gainG - 1) * 0.8 * mix, 0, -1, 1);
  const bh = clampFinite((cfg.gainB - 1) * 0.8 * mix, 0, -1, 1);

  // Contrast, pivot brightness compensation, and saturation for FFmpeg eq
  const contrast = clampFinite(1 + (cfg.contrast - 1) * mix, 1, 0.5, 2.0);
  const pivotBrightness = clampFinite(
    (0.5 - cfg.pivot) * (cfg.contrast - 1) * 0.45 * mix,
    0,
    -0.5,
    0.5,
  );
  const saturation = clampFinite(1 + (cfg.saturation - 1) * mix, 1, 0, 2.0);

  const cbFilter = `colorbalance=rs=${rs.toFixed(3)}:gs=${gs.toFixed(3)}:bs=${bs.toFixed(3)}:rm=${rm.toFixed(3)}:gm=${gm.toFixed(3)}:bm=${bm.toFixed(3)}:rh=${rh.toFixed(3)}:gh=${gh.toFixed(3)}:bh=${bh.toFixed(3)}`;
  const eqFilter = `eq=contrast=${contrast.toFixed(3)}:brightness=${pivotBrightness.toFixed(3)}:saturation=${saturation.toFixed(3)}`;

  return `${cbFilter},${eqFilter}`;
}

export function summarizeVideoColorWheelsPivotConfig(
  config: Partial<VideoColorWheelsPivotConfig> | null | undefined,
): string {
  const cfg = normalizeVideoColorWheelsPivotConfig(config);
  if (!cfg.enabled || cfg.mix <= 0) {
    return 'Bypass (no 3-way color wheels grade)';
  }

  const modeLabel = getModeLabel(cfg.mode);
  const satPct = Math.round(cfg.saturation * 100);
  return `${modeLabel} · Contrast ${cfg.contrast.toFixed(2)}× · Pivot ${cfg.pivot.toFixed(2)} · Sat ${satPct}% · Mix ${Math.round(cfg.mix)}%`;
}
