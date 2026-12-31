/**
 * Pro-NLE Phase 92: Pure Zero-Dependency Video Split-Tone, Dual-Curve Color Balance
 * & Film Bleach-Bypass Engine.
 *
 * Design invariants:
 * - Zero external dependencies, zero regexes, zero dynamic plain-object indexing.
 * - Deeply frozen (`Object.freeze`) configs, presets, and telemetry records.
 * - Switch-validated operating modes & prototype-safe `ReadonlyMap` preset lookup
 *   returning `null` for unknown or prototype keys (`__proto__`, `constructor`, `toString`).
 * - Strict `Number.isFinite` clamping on all numeric inputs via `sanitizeVideoSplitToneBleachConfig`.
 * - Rec.709 luminance weighting with smooth C1 Hermite shadow/highlight split masks shifted by
 *   `balance`, pure HSL-to-RGB tint injection for shadows & highlights, silver-retention
 *   overlay/soft-light luminance contrast blend for `bleachAmount` & `silverContrast`,
 *   dry/wet `mix`, verbatim alpha preservation, and exact bit-identical non-mutating bypass
 *   when `!enabled || mix === 0`.
 */

export type VideoSplitToneBleachMode =
  | 'cinema-split-tone'
  | 'silver-bleach-bypass'
  | 'dual-cross-process'
  | 'noir-silver-retention';

export type VideoSplitToneBleachPresetId =
  | 'teal-amber-cinema'
  | 'saving-silver-bleach'
  | 'retro-cross-process'
  | 'high-contrast-noir';

export type VideoSplitToneBleachClippingGuardStatus =
  | 'safe'
  | 'highlight-watch'
  | 'shadow-watch'
  | 'clipping-risk';

export interface VideoSplitToneBleachConfig {
  readonly enabled: boolean;
  readonly mode: VideoSplitToneBleachMode;
  /** Shadow tint hue in degrees (0..360°). */
  readonly shadowHueDeg: number;
  /** Shadow tint saturation intensity (0..100%). */
  readonly shadowSaturation: number;
  /** Highlight tint hue in degrees (0..360°). */
  readonly highlightHueDeg: number;
  /** Highlight tint saturation intensity (0..100%). */
  readonly highlightSaturation: number;
  /** Shadow/highlight split pivot shift (-100..100; negative favors highlights, positive favors shadows). */
  readonly balance: number;
  /** Film bleach-bypass silver-retention desaturation & overlay blend amount (0..100%). */
  readonly bleachAmount: number;
  /** Silver-retention luminance contrast punch (0..100%). */
  readonly silverContrast: number;
  /** Dry/wet blend percentage (0..100%). */
  readonly mix: number;
}

export interface VideoSplitToneBleachPreset {
  readonly id: VideoSplitToneBleachPresetId;
  readonly label: string;
  readonly description: string;
  readonly config: VideoSplitToneBleachConfig;
}

export interface VideoSplitToneBleachTelemetry {
  /** Percentage of pixels dominated by shadow split mask (>= 0.5, 0..100%). */
  readonly shadowCoveragePct: number;
  /** Percentage of pixels dominated by highlight split mask (>= 0.5, 0..100%). */
  readonly highlightCoveragePct: number;
  /** Mean Rec.709 luminance delta (processed - source) in 0..255 luma units. */
  readonly lumaDelta: number;
  /** Mean RGB saturation reduction percentage caused by bleach-bypass silver retention (-100..100%). */
  readonly chromaRetentionDeltaPct: number;
  /** Percentage of processed pixels near clipped white (luma >= 251/255, 0..100%). */
  readonly clippedHighlightPct: number;
  /** Percentage of processed pixels near crushed black (luma <= 4/255, 0..100%). */
  readonly crushedShadowPct: number;
  /** Deterministic clipping-guard status derived from processed frame extremes. */
  readonly clippingGuardStatus: VideoSplitToneBleachClippingGuardStatus;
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
  const rounded = Math.round(value * factor) / factor;
  return Object.is(rounded, -0) ? 0 : rounded;
}

function hermiteSmooth(t: number): number {
  const c = clamp01(t);
  return c * c * (3 - 2 * c);
}

function rec709Luma01(r: number, g: number, b: number): number {
  return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
}

function rgbChromaSpan01(r: number, g: number, b: number): number {
  const maxC = Math.max(r, g, b);
  const minC = Math.min(r, g, b);
  return (maxC - minC) / 255;
}

/**
 * Pure HSL-to-RGB converter for hue (0..360°), saturation (0..1), lightness (0..1).
 * Returns normalized `[r, g, b]` in `0..1`.
 */
function hslToRgb01(hueDeg: number, sat01: number, light01: number): readonly [number, number, number] {
  const h = ((hueDeg % 360) + 360) % 360;
  const s = clamp01(sat01);
  const l = clamp01(light01);
  if (s <= 0) {
    return [l, l, l];
  }
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const hPrime = h / 60;
  const x = c * (1 - Math.abs((hPrime % 2) - 1));
  const m = l - c / 2;

  let r1 = 0;
  let g1 = 0;
  let b1 = 0;

  if (hPrime < 1) {
    r1 = c;
    g1 = x;
  } else if (hPrime < 2) {
    r1 = x;
    g1 = c;
  } else if (hPrime < 3) {
    g1 = c;
    b1 = x;
  } else if (hPrime < 4) {
    g1 = x;
    b1 = c;
  } else if (hPrime < 5) {
    r1 = x;
    b1 = c;
  } else {
    r1 = c;
    b1 = x;
  }

  return [clamp01(r1 + m), clamp01(g1 + m), clamp01(b1 + m)];
}

/**
 * Overlay blend for silver-retention contrast (`base` and `blend` in `0..1`).
 */
function overlayBlend01(base: number, blend: number): number {
  if (base < 0.5) {
    return 2 * base * blend;
  }
  return 1 - 2 * (1 - base) * (1 - blend);
}

/**
 * Soft-light blend (Pegtop formula) for smoother filmic silver retention (`base` and `blend` in `0..1`).
 */
function softLightBlend01(base: number, blend: number): number {
  return (1 - 2 * blend) * base * base + 2 * blend * base;
}

export function normalizeVideoSplitToneBleachMode(mode: unknown): VideoSplitToneBleachMode {
  switch (mode) {
    case 'cinema-split-tone':
    case 'silver-bleach-bypass':
    case 'dual-cross-process':
    case 'noir-silver-retention':
      return mode;
    default:
      return 'cinema-split-tone';
  }
}

export function getVideoSplitToneBleachModeLabel(mode: VideoSplitToneBleachMode): string {
  switch (mode) {
    case 'cinema-split-tone':
      return 'Cinema Split-Tone';
    case 'silver-bleach-bypass':
      return 'Silver Bleach-Bypass';
    case 'dual-cross-process':
      return 'Dual Cross-Process';
    case 'noir-silver-retention':
      return 'Noir Silver Retention';
    default:
      return 'Cinema Split-Tone';
  }
}

export const DEFAULT_VIDEO_SPLIT_TONE_BLEACH_CONFIG: VideoSplitToneBleachConfig = Object.freeze({
  enabled: false,
  mode: 'cinema-split-tone',
  shadowHueDeg: 205,
  shadowSaturation: 0,
  highlightHueDeg: 38,
  highlightSaturation: 0,
  balance: 0,
  bleachAmount: 0,
  silverContrast: 0,
  mix: 0,
});

export function createBypassVideoSplitToneBleachConfig(): VideoSplitToneBleachConfig {
  return DEFAULT_VIDEO_SPLIT_TONE_BLEACH_CONFIG;
}

export function sanitizeVideoSplitToneBleachConfig(
  input?: Partial<VideoSplitToneBleachConfig> | null,
): VideoSplitToneBleachConfig {
  if (!input || typeof input !== 'object') {
    return DEFAULT_VIDEO_SPLIT_TONE_BLEACH_CONFIG;
  }

  return Object.freeze({
    enabled: Boolean(input.enabled),
    mode: normalizeVideoSplitToneBleachMode(input.mode),
    shadowHueDeg: roundTo(clampFinite(input.shadowHueDeg, 205, 0, 360), 1),
    shadowSaturation: roundTo(clampFinite(input.shadowSaturation, 0, 0, 100), 1),
    highlightHueDeg: roundTo(clampFinite(input.highlightHueDeg, 38, 0, 360), 1),
    highlightSaturation: roundTo(clampFinite(input.highlightSaturation, 0, 0, 100), 1),
    balance: roundTo(clampFinite(input.balance, 0, -100, 100), 1),
    bleachAmount: roundTo(clampFinite(input.bleachAmount, 0, 0, 100), 1),
    silverContrast: roundTo(clampFinite(input.silverContrast, 0, 0, 100), 1),
    mix: roundTo(clampFinite(input.mix, 0, 0, 100), 1),
  });
}

function freezePreset(preset: VideoSplitToneBleachPreset): VideoSplitToneBleachPreset {
  return Object.freeze({
    id: preset.id,
    label: preset.label,
    description: preset.description,
    config: sanitizeVideoSplitToneBleachConfig(preset.config),
  });
}

export const VIDEO_SPLIT_TONE_BLEACH_PRESETS: readonly VideoSplitToneBleachPreset[] = Object.freeze([
  freezePreset({
    id: 'teal-amber-cinema',
    label: 'Teal & Amber Cinema',
    description:
      'Classic cinema dual-curve split-tone pushing deep shadows toward cool teal (202°) and highlights toward warm amber (36°) with gentle silver polish.',
    config: {
      enabled: true,
      mode: 'cinema-split-tone',
      shadowHueDeg: 202,
      shadowSaturation: 42,
      highlightHueDeg: 36,
      highlightSaturation: 38,
      balance: 6,
      bleachAmount: 18,
      silverContrast: 24,
      mix: 88,
    },
  }),
  freezePreset({
    id: 'saving-silver-bleach',
    label: 'Saving Silver Bleach',
    description:
      'Gritty war-drama silver-retention bleach-bypass with muted chroma, steel-blue shadow undertones, and punchy metallic midtone contrast.',
    config: {
      enabled: true,
      mode: 'silver-bleach-bypass',
      shadowHueDeg: 215,
      shadowSaturation: 22,
      highlightHueDeg: 48,
      highlightSaturation: 14,
      balance: 12,
      bleachAmount: 72,
      silverContrast: 64,
      mix: 92,
    },
  }),
  freezePreset({
    id: 'retro-cross-process',
    label: 'Retro Cross-Process',
    description:
      'Analog E-6 in C-41 dual cross-processing pushing shadows toward cyan-emerald (172°) and highlights toward warm gold-magenta (52°).',
    config: {
      enabled: true,
      mode: 'dual-cross-process',
      shadowHueDeg: 172,
      shadowSaturation: 48,
      highlightHueDeg: 52,
      highlightSaturation: 44,
      balance: -10,
      bleachAmount: 22,
      silverContrast: 35,
      mix: 86,
    },
  }),
  freezePreset({
    id: 'high-contrast-noir',
    label: 'High-Contrast Noir',
    description:
      'Deep silver-gelatin noir retention with heavy bleach desaturation, crisp specular silver contrast, and subtle cool-slate shadow depth.',
    config: {
      enabled: true,
      mode: 'noir-silver-retention',
      shadowHueDeg: 222,
      shadowSaturation: 18,
      highlightHueDeg: 42,
      highlightSaturation: 8,
      balance: 18,
      bleachAmount: 90,
      silverContrast: 82,
      mix: 95,
    },
  }),
]);

export const VIDEO_SPLIT_TONE_BLEACH_PRESET_MAP: ReadonlyMap<string, VideoSplitToneBleachPreset> =
  new Map(VIDEO_SPLIT_TONE_BLEACH_PRESETS.map((preset) => [preset.id, preset]));

/**
 * Prototype-safe preset lookup backed by module-level ReadonlyMap.
 * Returns `null` for unknown or prototype keys (`__proto__`, `constructor`, `toString`).
 */
export function getVideoSplitToneBleachPresetById(id: unknown): VideoSplitToneBleachPreset | null {
  if (typeof id !== 'string') {
    return null;
  }
  const found = VIDEO_SPLIT_TONE_BLEACH_PRESET_MAP.get(id);
  return found ?? null;
}

interface ModeProfile {
  readonly tintStrength: number;
  readonly bleachDesatFactor: number;
  readonly overlayWeight: number;
  readonly crossCurveBias: number;
}

function getModeProfile(mode: VideoSplitToneBleachMode): ModeProfile {
  switch (mode) {
    case 'silver-bleach-bypass':
      return {
        tintStrength: 0.34,
        bleachDesatFactor: 0.72,
        overlayWeight: 0.78,
        crossCurveBias: 0,
      };
    case 'dual-cross-process':
      return {
        tintStrength: 0.56,
        bleachDesatFactor: 0.32,
        overlayWeight: 0.48,
        crossCurveBias: 0.14,
      };
    case 'noir-silver-retention':
      return {
        tintStrength: 0.24,
        bleachDesatFactor: 0.94,
        overlayWeight: 0.88,
        crossCurveBias: 0,
      };
    case 'cinema-split-tone':
    default:
      return {
        tintStrength: 0.44,
        bleachDesatFactor: 0.46,
        overlayWeight: 0.52,
        crossCurveBias: 0,
      };
  }
}

function computeSplitMasks(luma01: number, balance: number): readonly [number, number] {
  // balance in -100..100 shifts split pivot in 0.22..0.78
  const pivot = clamp01(0.5 + (balance / 100) * 0.28);
  const spread = 0.28;
  const highlightMask = hermiteSmooth((luma01 - (pivot - spread)) / (2 * spread));
  const shadowMask = 1 - highlightMask;
  return [shadowMask, highlightMask];
}

/**
 * Pure non-mutating RGBA video split-tone, dual-curve color balance & film bleach-bypass processor.
 * - Exact bit-identical bypass when `!enabled || mix === 0` (returns a fresh copy).
 * - Preserves alpha channel verbatim.
 */
export function processVideoSplitToneBleachRgba(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  config?: Partial<VideoSplitToneBleachConfig> | null,
): Uint8ClampedArray {
  const sanitized = sanitizeVideoSplitToneBleachConfig(config);
  const expectedLength =
    Number.isInteger(width) && Number.isInteger(height) && width > 0 && height > 0
      ? width * height * 4
      : 0;

  if (
    expectedLength === 0 ||
    rgba.length < expectedLength ||
    !sanitized.enabled ||
    sanitized.mix <= 0
  ) {
    return new Uint8ClampedArray(rgba);
  }

  const out = new Uint8ClampedArray(rgba.length);
  if (rgba.length > expectedLength) {
    out.set(rgba.subarray(expectedLength), expectedLength);
  }

  const wet = sanitized.mix / 100;
  const dry = 1 - wet;
  const profile = getModeProfile(sanitized.mode);

  const shadowSat01 = sanitized.shadowSaturation / 100;
  const highlightSat01 = sanitized.highlightSaturation / 100;
  const bleach01 = sanitized.bleachAmount / 100;
  const contrast01 = sanitized.silverContrast / 100;

  // Precompute normalized tint colors (lightness 0.5 for balanced chroma injection)
  const [shR, shG, shB] = hslToRgb01(sanitized.shadowHueDeg, 1, 0.5);
  const [hiR, hiG, hiB] = hslToRgb01(sanitized.highlightHueDeg, 1, 0.5);

  // Zero-centered tint offsets (-0.5..+0.5)
  const shDeltaR = shR - 0.5;
  const shDeltaG = shG - 0.5;
  const shDeltaB = shB - 0.5;

  const hiDeltaR = hiR - 0.5;
  const hiDeltaG = hiG - 0.5;
  const hiDeltaB = hiB - 0.5;

  const desatAmount = clamp01(bleach01 * profile.bleachDesatFactor);
  const silverBlendAmount = clamp01(bleach01 * 0.65 + contrast01 * 0.55);
  const contrastSlope = 1 + contrast01 * 0.68;

  for (let i = 0; i < expectedLength; i += 4) {
    const srcR = rgba[i];
    const srcG = rgba[i + 1];
    const srcB = rgba[i + 2];
    const srcA = rgba[i + 3];

    const r0 = srcR / 255;
    const g0 = srcG / 255;
    const b0 = srcB / 255;

    const luma = rec709Luma01(srcR, srcG, srcB);
    const [shadowMask, highlightMask] = computeSplitMasks(luma, sanitized.balance);

    // 1. Split-tone HSL-to-RGB tint injection weighted by smooth Hermite shadow/highlight masks
    const shadowWeight = shadowMask * shadowSat01 * profile.tintStrength;
    const highlightWeight = highlightMask * highlightSat01 * profile.tintStrength;

    let r = clamp01(r0 + shDeltaR * shadowWeight + hiDeltaR * highlightWeight);
    let g = clamp01(g0 + shDeltaG * shadowWeight + hiDeltaG * highlightWeight);
    let b = clamp01(b0 + shDeltaB * shadowWeight + hiDeltaB * highlightWeight);

    // Optional dual-curve cross-process S-curve channel separation
    if (profile.crossCurveBias > 0) {
      const bias = profile.crossCurveBias;
      r = clamp01(r + bias * (highlightMask - 0.5) * 0.28);
      g = clamp01(g + bias * (0.5 - Math.abs(luma - 0.5)) * 0.22);
      b = clamp01(b + bias * (shadowMask - highlightMask) * 0.3);
    }

    // 2. Film bleach-bypass silver retention: partial Rec.709 desaturation + overlay/soft-light silver contrast
    if (bleach01 > 0 || contrast01 > 0) {
      const gradedLuma = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      const silverLuma = clamp01((gradedLuma - 0.5) * contrastSlope + 0.5);

      const desatR = r + (gradedLuma - r) * desatAmount;
      const desatG = g + (gradedLuma - g) * desatAmount;
      const desatB = b + (gradedLuma - b) * desatAmount;

      const ovWeight = profile.overlayWeight;
      const slWeight = 1 - ovWeight;

      const blendR = overlayBlend01(desatR, silverLuma) * ovWeight + softLightBlend01(desatR, silverLuma) * slWeight;
      const blendG = overlayBlend01(desatG, silverLuma) * ovWeight + softLightBlend01(desatG, silverLuma) * slWeight;
      const blendB = overlayBlend01(desatB, silverLuma) * ovWeight + softLightBlend01(desatB, silverLuma) * slWeight;

      r = clamp01(desatR + (blendR - desatR) * silverBlendAmount);
      g = clamp01(desatG + (blendG - desatG) * silverBlendAmount);
      b = clamp01(desatB + (blendB - desatB) * silverBlendAmount);
    }

    out[i] = clampByte(srcR * dry + r * 255 * wet);
    out[i + 1] = clampByte(srcG * dry + g * 255 * wet);
    out[i + 2] = clampByte(srcB * dry + b * 255 * wet);
    out[i + 3] = srcA;
  }

  return out;
}

/**
 * Deterministic telemetry analyzer for Video Split-Tone & Film Bleach-Bypass.
 */
export function analyzeVideoSplitToneBleachTelemetry(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  config?: Partial<VideoSplitToneBleachConfig> | null,
): VideoSplitToneBleachTelemetry {
  const totalPixels =
    Number.isInteger(width) && Number.isInteger(height) && width > 0 && height > 0
      ? width * height
      : 0;

  if (totalPixels === 0 || rgba.length < totalPixels * 4) {
    return Object.freeze({
      shadowCoveragePct: 0,
      highlightCoveragePct: 0,
      lumaDelta: 0,
      chromaRetentionDeltaPct: 0,
      clippedHighlightPct: 0,
      crushedShadowPct: 0,
      clippingGuardStatus: 'safe',
    });
  }

  const sanitized = sanitizeVideoSplitToneBleachConfig(config);
  const processed = processVideoSplitToneBleachRgba(rgba, width, height, sanitized);

  let shadowPixels = 0;
  let highlightPixels = 0;
  let lumaDeltaSum = 0;
  let chromaDeltaSum = 0;
  let clippedHighlightPixels = 0;
  let crushedShadowPixels = 0;

  const blackThreshold = 4 / 255;
  const whiteThreshold = 251 / 255;

  for (let i = 0; i < totalPixels * 4; i += 4) {
    const srcR = rgba[i];
    const srcG = rgba[i + 1];
    const srcB = rgba[i + 2];

    const procR = processed[i];
    const procG = processed[i + 1];
    const procB = processed[i + 2];

    const srcY = rec709Luma01(srcR, srcG, srcB);
    const procY = rec709Luma01(procR, procG, procB);

    const [shadowMask, highlightMask] = computeSplitMasks(srcY, sanitized.balance);
    if (shadowMask >= 0.5) shadowPixels += 1;
    if (highlightMask >= 0.5) highlightPixels += 1;

    lumaDeltaSum += (procY - srcY) * 255;
    chromaDeltaSum += (rgbChromaSpan01(procR, procG, procB) - rgbChromaSpan01(srcR, srcG, srcB)) * 100;

    if (procY >= whiteThreshold) clippedHighlightPixels += 1;
    if (procY <= blackThreshold) crushedShadowPixels += 1;
  }

  const clippedHighlightPct = roundTo((clippedHighlightPixels / totalPixels) * 100, 2);
  const crushedShadowPct = roundTo((crushedShadowPixels / totalPixels) * 100, 2);

  let clippingGuardStatus: VideoSplitToneBleachClippingGuardStatus = 'safe';
  if (clippedHighlightPct >= 10 && crushedShadowPct >= 10) {
    clippingGuardStatus = 'clipping-risk';
  } else if (clippedHighlightPct >= 10) {
    clippingGuardStatus = 'highlight-watch';
  } else if (crushedShadowPct >= 10) {
    clippingGuardStatus = 'shadow-watch';
  }

  return Object.freeze({
    shadowCoveragePct: roundTo((shadowPixels / totalPixels) * 100, 2),
    highlightCoveragePct: roundTo((highlightPixels / totalPixels) * 100, 2),
    lumaDelta: roundTo(lumaDeltaSum / totalPixels, 2),
    chromaRetentionDeltaPct: roundTo(chromaDeltaSum / totalPixels, 2),
    clippedHighlightPct,
    crushedShadowPct,
    clippingGuardStatus,
  });
}

/**
 * Deterministic FFmpeg video filtergraph builder emitting valid `colorbalance` / `hue` / `eq`
 * expressions (or `'null'` when bypassed).
 */
export function buildVideoSplitToneBleachFiltergraph(
  config?: Partial<VideoSplitToneBleachConfig> | null,
): string {
  const sanitized = sanitizeVideoSplitToneBleachConfig(config);
  if (!sanitized.enabled || sanitized.mix <= 0) {
    return 'null';
  }
  if (
    sanitized.shadowSaturation === 0 &&
    sanitized.highlightSaturation === 0 &&
    sanitized.bleachAmount === 0 &&
    sanitized.silverContrast === 0
  ) {
    return 'null';
  }

  const wet = sanitized.mix / 100;
  const profile = getModeProfile(sanitized.mode);

  const [shR, shG, shB] = hslToRgb01(sanitized.shadowHueDeg, 1, 0.5);
  const [hiR, hiG, hiB] = hslToRgb01(sanitized.highlightHueDeg, 1, 0.5);

  const shGain = (sanitized.shadowSaturation / 100) * profile.tintStrength * wet * 0.9;
  const hiGain = (sanitized.highlightSaturation / 100) * profile.tintStrength * wet * 0.9;

  const rs = roundTo(clampFinite((shR - 0.5) * 2 * shGain, 0, -0.5, 0.5), 3);
  const gs = roundTo(clampFinite((shG - 0.5) * 2 * shGain, 0, -0.5, 0.5), 3);
  const bs = roundTo(clampFinite((shB - 0.5) * 2 * shGain, 0, -0.5, 0.5), 3);

  const rh = roundTo(clampFinite((hiR - 0.5) * 2 * hiGain, 0, -0.5, 0.5), 3);
  const gh = roundTo(clampFinite((hiG - 0.5) * 2 * hiGain, 0, -0.5, 0.5), 3);
  const bh = roundTo(clampFinite((hiB - 0.5) * 2 * hiGain, 0, -0.5, 0.5), 3);

  const balanceShift = (sanitized.balance / 100) * 0.12 * wet;
  const rm = roundTo(clampFinite((rs + rh) * 0.25 + balanceShift * 0.2, 0, -0.3, 0.3), 3);
  const bm = roundTo(clampFinite((bs + bh) * 0.25 - balanceShift * 0.2, 0, -0.3, 0.3), 3);

  const bleach01 = sanitized.bleachAmount / 100;
  const contrast01 = sanitized.silverContrast / 100;
  const hueSat = roundTo(clampFinite(1 - bleach01 * profile.bleachDesatFactor * wet, 1, 0.08, 1.35), 3);
  const eqContrast = roundTo(clampFinite(1 + (contrast01 * 0.45 + bleach01 * 0.2) * wet, 1, 0.8, 1.85), 3);
  const eqGamma = roundTo(clampFinite(1 - contrast01 * 0.08 * wet, 1, 0.82, 1.2), 3);

  const stages: string[] = [
    `colorbalance=rs=${rs}:gs=${gs}:bs=${bs}:rm=${rm}:bm=${bm}:rh=${rh}:gh=${gh}:bh=${bh}`,
    `hue=s=${hueSat}`,
    `eq=contrast=${eqContrast}:gamma=${eqGamma}`,
  ];

  return stages.join(',');
}

export function summarizeVideoSplitToneBleachConfig(
  config?: Partial<VideoSplitToneBleachConfig> | null,
): string {
  const sanitized = sanitizeVideoSplitToneBleachConfig(config);
  if (!sanitized.enabled || sanitized.mix <= 0) {
    return 'Bypass (no split-tone or bleach-bypass)';
  }
  const modeLabel = getVideoSplitToneBleachModeLabel(sanitized.mode);
  const balSign = sanitized.balance > 0 ? '+' : '';
  return `${modeLabel} · Shadows ${Math.round(sanitized.shadowHueDeg)}°/${Math.round(sanitized.shadowSaturation)}% · Highlights ${Math.round(sanitized.highlightHueDeg)}°/${Math.round(sanitized.highlightSaturation)}% · Bal ${balSign}${Math.round(sanitized.balance)} · Bleach ${Math.round(sanitized.bleachAmount)}% · Contrast ${Math.round(sanitized.silverContrast)}% · Mix ${Math.round(sanitized.mix)}%`;
}
