/**
 * Pro-NLE Phase 114 — Video Film Bleach-Bypass, Cross-Process Color Shift & Vintage Slide Emulsion Engine
 *
 * Pure, zero-dependency, deeply frozen, deterministic, CodeQL-clean RGBA color & film emulsion engine:
 * - Film bleach-bypass (silver-retention luma-contrast blending with adjustable bleach strength & shadow silver density)
 * - E-6-in-C-41 & C-41-in-E-6 cross-process RGB channel S-curves + chromatic matrix shift
 *   (cyan/green shadows, warm magenta/amber highlights, or inverted warm shadows / cool highlights)
 * - Vintage slide emulsion saturation boost & filmic highlight shoulder roll-off
 * - Subtle tonal split-balance & dry/wet mix with strict [0, 255] / [0, 1] bounds clamping
 * - Prototype-safe ReadonlyMap preset lookup, deterministic telemetry summary, and FFmpeg filtergraph builder
 */

export type VideoCrossProcessSlideMode =
  | 'bleach-bypass'
  | 'e6-to-c41'
  | 'c41-to-e6'
  | 'vintage-slide';

export type VideoCrossProcessSlidePresetId =
  | 'bleach-bypass-noir'
  | 'e6-to-c41-slide'
  | 'c41-to-e6-print'
  | 'vintage-kodachrome-punch';

export interface VideoCrossProcessSlideConfig {
  readonly enabled: boolean;
  readonly mode: VideoCrossProcessSlideMode;
  /** Silver-retention bleach-bypass luma-contrast blend strength (0..100%). */
  readonly bleachStrength: number;
  /** Shadow silver-halide density weight & low-luma desaturation (0..100%). */
  readonly shadowSilverDensity: number;
  /** Cross-process RGB channel S-curve + hue/matrix color shift intensity (0..100%). */
  readonly crossProcessShift: number;
  /** Vintage slide emulsion saturation multiplier (0..200%, 100 = neutral). */
  readonly emulsionSaturation: number;
  /** Subtle tonal split-balance (-100 = cool cyan shadows, +100 = warm amber/magenta highlights). */
  readonly splitBalance: number;
  /** Filmic highlight shoulder roll-off compression (0..100%). */
  readonly highlightRolloff: number;
  /** Dry/wet parallel blend (0..100%). */
  readonly mix: number;
}

export interface VideoCrossProcessSlidePreset {
  readonly id: VideoCrossProcessSlidePresetId;
  readonly label: string;
  readonly description: string;
  readonly config: VideoCrossProcessSlideConfig;
}

export interface VideoCrossProcessSlideTelemetry {
  readonly isBypassed: boolean;
  readonly mode: VideoCrossProcessSlideMode;
  readonly pixelCount: number;
  readonly meanLumaBefore: number;
  readonly meanLumaAfter: number;
  readonly contrastStdBefore: number;
  readonly contrastStdAfter: number;
  readonly contrastDeltaPct: number;
  readonly meanSaturationBefore: number;
  readonly meanSaturationAfter: number;
  readonly highlightRolloffCompressionPct: number;
  readonly shadowCyanGreenShift: number;
  readonly highlightWarmMagentaShift: number;
  readonly effectiveMixPct: number;
}

export const VIDEO_CROSS_PROCESS_SLIDE_BOUNDS = Object.freeze({
  bleachStrength: Object.freeze({ min: 0, max: 100, defaultValue: 0 }),
  shadowSilverDensity: Object.freeze({ min: 0, max: 100, defaultValue: 35 }),
  crossProcessShift: Object.freeze({ min: 0, max: 100, defaultValue: 0 }),
  emulsionSaturation: Object.freeze({ min: 0, max: 200, defaultValue: 100 }),
  splitBalance: Object.freeze({ min: -100, max: 100, defaultValue: 0 }),
  highlightRolloff: Object.freeze({ min: 0, max: 100, defaultValue: 30 }),
  mix: Object.freeze({ min: 0, max: 100, defaultValue: 0 }),
});

export const VIDEO_CROSS_PROCESS_SLIDE_MODES: readonly VideoCrossProcessSlideMode[] = Object.freeze([
  'bleach-bypass',
  'e6-to-c41',
  'c41-to-e6',
  'vintage-slide',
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

export function normalizeVideoCrossProcessSlideMode(value: unknown): VideoCrossProcessSlideMode {
  switch (value) {
    case 'bleach-bypass':
    case 'e6-to-c41':
    case 'c41-to-e6':
    case 'vintage-slide':
      return value;
    default:
      return 'bleach-bypass';
  }
}

export function getVideoCrossProcessSlideModeLabel(mode: VideoCrossProcessSlideMode): string {
  switch (mode) {
    case 'bleach-bypass':
      return 'Bleach Bypass';
    case 'e6-to-c41':
      return 'E-6 → C-41 Slide';
    case 'c41-to-e6':
      return 'C-41 → E-6 Print';
    case 'vintage-slide':
      return 'Vintage Slide';
    default:
      return 'Bleach Bypass';
  }
}

export function createBypassVideoCrossProcessSlideConfig(): VideoCrossProcessSlideConfig {
  return Object.freeze({
    enabled: false,
    mode: 'bleach-bypass',
    bleachStrength: VIDEO_CROSS_PROCESS_SLIDE_BOUNDS.bleachStrength.defaultValue,
    shadowSilverDensity: VIDEO_CROSS_PROCESS_SLIDE_BOUNDS.shadowSilverDensity.defaultValue,
    crossProcessShift: VIDEO_CROSS_PROCESS_SLIDE_BOUNDS.crossProcessShift.defaultValue,
    emulsionSaturation: VIDEO_CROSS_PROCESS_SLIDE_BOUNDS.emulsionSaturation.defaultValue,
    splitBalance: VIDEO_CROSS_PROCESS_SLIDE_BOUNDS.splitBalance.defaultValue,
    highlightRolloff: VIDEO_CROSS_PROCESS_SLIDE_BOUNDS.highlightRolloff.defaultValue,
    mix: VIDEO_CROSS_PROCESS_SLIDE_BOUNDS.mix.defaultValue,
  });
}

export function sanitizeVideoCrossProcessSlideConfig(
  input?: Partial<VideoCrossProcessSlideConfig> | null,
): VideoCrossProcessSlideConfig {
  const bypass = createBypassVideoCrossProcessSlideConfig();
  if (!input || typeof input !== 'object') {
    return bypass;
  }

  return Object.freeze({
    enabled: Boolean(input.enabled),
    mode: normalizeVideoCrossProcessSlideMode(input.mode),
    bleachStrength: roundTo(
      clampFinite(
        input.bleachStrength,
        VIDEO_CROSS_PROCESS_SLIDE_BOUNDS.bleachStrength.min,
        VIDEO_CROSS_PROCESS_SLIDE_BOUNDS.bleachStrength.max,
        bypass.bleachStrength,
      ),
      1,
    ),
    shadowSilverDensity: roundTo(
      clampFinite(
        input.shadowSilverDensity,
        VIDEO_CROSS_PROCESS_SLIDE_BOUNDS.shadowSilverDensity.min,
        VIDEO_CROSS_PROCESS_SLIDE_BOUNDS.shadowSilverDensity.max,
        bypass.shadowSilverDensity,
      ),
      1,
    ),
    crossProcessShift: roundTo(
      clampFinite(
        input.crossProcessShift,
        VIDEO_CROSS_PROCESS_SLIDE_BOUNDS.crossProcessShift.min,
        VIDEO_CROSS_PROCESS_SLIDE_BOUNDS.crossProcessShift.max,
        bypass.crossProcessShift,
      ),
      1,
    ),
    emulsionSaturation: roundTo(
      clampFinite(
        input.emulsionSaturation,
        VIDEO_CROSS_PROCESS_SLIDE_BOUNDS.emulsionSaturation.min,
        VIDEO_CROSS_PROCESS_SLIDE_BOUNDS.emulsionSaturation.max,
        bypass.emulsionSaturation,
      ),
      1,
    ),
    splitBalance: roundTo(
      clampFinite(
        input.splitBalance,
        VIDEO_CROSS_PROCESS_SLIDE_BOUNDS.splitBalance.min,
        VIDEO_CROSS_PROCESS_SLIDE_BOUNDS.splitBalance.max,
        bypass.splitBalance,
      ),
      1,
    ),
    highlightRolloff: roundTo(
      clampFinite(
        input.highlightRolloff,
        VIDEO_CROSS_PROCESS_SLIDE_BOUNDS.highlightRolloff.min,
        VIDEO_CROSS_PROCESS_SLIDE_BOUNDS.highlightRolloff.max,
        bypass.highlightRolloff,
      ),
      1,
    ),
    mix: roundTo(
      clampFinite(
        input.mix,
        VIDEO_CROSS_PROCESS_SLIDE_BOUNDS.mix.min,
        VIDEO_CROSS_PROCESS_SLIDE_BOUNDS.mix.max,
        bypass.mix,
      ),
      1,
    ),
  });
}

export function isVideoCrossProcessSlideActive(
  config: Partial<VideoCrossProcessSlideConfig> | null | undefined,
): boolean {
  const safe = sanitizeVideoCrossProcessSlideConfig(config);
  return safe.enabled && safe.mix > 0;
}

export const VIDEO_CROSS_PROCESS_SLIDE_PRESETS: readonly VideoCrossProcessSlidePreset[] =
  Object.freeze([
    Object.freeze({
      id: 'bleach-bypass-noir' as const,
      label: 'Bleach Bypass Noir',
      description:
        'Gritty silver-retention cinema print with deep shadow silver density, muted chroma, and crisp highlight roll-off.',
      config: sanitizeVideoCrossProcessSlideConfig({
        enabled: true,
        mode: 'bleach-bypass',
        bleachStrength: 78,
        shadowSilverDensity: 68,
        crossProcessShift: 18,
        emulsionSaturation: 62,
        splitBalance: -12,
        highlightRolloff: 55,
        mix: 100,
      }),
    }),
    Object.freeze({
      id: 'e6-to-c41-slide' as const,
      label: 'E-6 to C-41 Slide',
      description:
        'Classic reversal slide film developed in C-41 chemistry with cyan/green shadows, warm magenta/amber highlights, and punchy contrast.',
      config: sanitizeVideoCrossProcessSlideConfig({
        enabled: true,
        mode: 'e6-to-c41',
        bleachStrength: 24,
        shadowSilverDensity: 28,
        crossProcessShift: 82,
        emulsionSaturation: 128,
        splitBalance: 24,
        highlightRolloff: 42,
        mix: 95,
      }),
    }),
    Object.freeze({
      id: 'c41-to-e6-print' as const,
      label: 'C-41 to E-6 Print',
      description:
        'Color negative stock cross-processed in E-6 reversal chemistry for rich warm shadows, cool cyan highlight casts, and crisp density.',
      config: sanitizeVideoCrossProcessSlideConfig({
        enabled: true,
        mode: 'c41-to-e6',
        bleachStrength: 20,
        shadowSilverDensity: 34,
        crossProcessShift: 76,
        emulsionSaturation: 118,
        splitBalance: -28,
        highlightRolloff: 48,
        mix: 92,
      }),
    }),
    Object.freeze({
      id: 'vintage-kodachrome-punch' as const,
      label: 'Vintage Kodachrome Punch',
      description:
        'Archival slide emulsion saturation with gentle golden highlights, subtle shadow silver anchor, and smooth filmic shoulder roll-off.',
      config: sanitizeVideoCrossProcessSlideConfig({
        enabled: true,
        mode: 'vintage-slide',
        bleachStrength: 16,
        shadowSilverDensity: 22,
        crossProcessShift: 36,
        emulsionSaturation: 138,
        splitBalance: 14,
        highlightRolloff: 64,
        mix: 90,
      }),
    }),
  ]);

export const VIDEO_CROSS_PROCESS_SLIDE_PRESET_MAP: ReadonlyMap<
  string,
  VideoCrossProcessSlidePreset
> = new Map(VIDEO_CROSS_PROCESS_SLIDE_PRESETS.map((preset) => [preset.id, preset]));

export function getVideoCrossProcessSlidePresetById(
  id: unknown,
): VideoCrossProcessSlidePreset | null {
  if (typeof id !== 'string') return null;
  return VIDEO_CROSS_PROCESS_SLIDE_PRESET_MAP.get(id) ?? null;
}

/** Smooth S-curve helper on [0, 1] with signed contrast strength (-1..1). */
function applyChannelSCurve(value: number, strength: number, midpoint: number): number {
  const x = clampUnit(value);
  if (Math.abs(strength) < 1e-5) return x;
  const centered = x - midpoint;
  // Cubic Hermite-like smooth S-curve perturbation bounded cleanly within [0, 1]
  const sCurve = x + strength * centered * x * (1 - x) * 2.4;
  return clampUnit(sCurve);
}

/** Soft-light blend used for silver-retention bleach-bypass luma contrast. */
function softLightChannel(base: number, blend: number): number {
  const b = clampUnit(base);
  const s = clampUnit(blend);
  if (s <= 0.5) {
    return clampUnit(b - (1 - 2 * s) * b * (1 - b));
  }
  const d = b <= 0.25 ? ((16 * b - 12) * b + 4) * b : Math.sqrt(b);
  return clampUnit(b + (2 * s - 1) * (d - b));
}

/** Filmic highlight shoulder compression on [0, 1] (C1-smooth knee transition). */
function applyHighlightRolloff(value: number, rolloffStrength: number): number {
  const x = clampUnit(value);
  if (rolloffStrength <= 0) return x;
  const knee = 0.65 - rolloffStrength * 0.15;
  if (x <= knee) return x;
  const span = Math.max(1e-4, 1 - knee);
  const excess = (x - knee) / span;
  // C1-smooth hyperbolic shoulder: slope = 1 at knee, strictly compressed below linear above knee
  const compressed = excess / (1 + excess * rolloffStrength * 1.15);
  return clampUnit(knee + compressed * span);
}

/** Process a single normalized RGB triple [0, 1] through the deterministic film pipeline. */
function processCrossProcessPixel(
  rIn: number,
  gIn: number,
  bIn: number,
  cfg: VideoCrossProcessSlideConfig,
): [number, number, number] {
  let r = clampUnit(rIn);
  let g = clampUnit(gIn);
  let b = clampUnit(bIn);

  const lumaIn = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  const bleach = cfg.bleachStrength / 100;
  const silver = cfg.shadowSilverDensity / 100;
  const shift = cfg.crossProcessShift / 100;
  const satScale = cfg.emulsionSaturation / 100;
  const split = cfg.splitBalance / 100;
  const rolloff = cfg.highlightRolloff / 100;

  // 1. Film bleach-bypass (silver-retention luma-contrast blending + shadow silver crush)
  if (bleach > 0) {
    const shadowWeight = Math.pow(1 - lumaIn, 1.6);
    const silverLuma = clampUnit(lumaIn * (1 - silver * 0.32 * shadowWeight));
    const blR = softLightChannel(r, silverLuma);
    const blG = softLightChannel(g, silverLuma);
    const blB = softLightChannel(b, silverLuma);

    // Silver retention also partially desaturates shadows and midtones
    const silverDesat = bleach * (0.42 + silver * 0.35 * shadowWeight);
    const mixR = r + (blR - r) * bleach;
    const mixG = g + (blG - g) * bleach;
    const mixB = b + (blB - b) * bleach;
    const postLuma = 0.2126 * mixR + 0.7152 * mixG + 0.0722 * mixB;

    r = clampUnit(mixR + (postLuma - mixR) * silverDesat);
    g = clampUnit(mixG + (postLuma - mixG) * silverDesat);
    b = clampUnit(mixB + (postLuma - mixB) * silverDesat);
  }

  // 2. Cross-process RGB channel S-curves & chromatic matrix shift by mode
  if (shift > 0) {
    const lumaMid = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    const shadowMask = Math.pow(1 - lumaMid, 1.75);
    const highlightMask = Math.pow(lumaMid, 1.55);

    switch (cfg.mode) {
      case 'e6-to-c41': {
        // Reversal slide in C-41: steep R/G S-curves, lifted cyan/green shadows, warm magenta/amber highlights
        r = applyChannelSCurve(r, shift * 0.72, 0.48);
        g = applyChannelSCurve(g, shift * 0.54, 0.46);
        b = applyChannelSCurve(b, -shift * 0.36, 0.52);

        const mr = r * (1 + 0.08 * shift) + g * (0.04 * shift) - b * (0.05 * shift);
        const mg = r * (-0.03 * shift) + g * (1 + 0.05 * shift) + b * (0.04 * shift);
        const mb = r * (-0.05 * shift) + g * (0.05 * shift) + b * (1 - 0.04 * shift);

        r = clampUnit(mr - 0.08 * shift * shadowMask + 0.12 * shift * highlightMask);
        g = clampUnit(mg + 0.09 * shift * shadowMask - 0.07 * shift * highlightMask);
        b = clampUnit(mb + 0.10 * shift * shadowMask + 0.07 * shift * highlightMask);
        break;
      }
      case 'c41-to-e6': {
        // Negative film in E-6: deep warm amber shadows, cool cyan/blue highlights
        r = applyChannelSCurve(r, shift * 0.45, 0.54);
        g = applyChannelSCurve(g, shift * 0.52, 0.5);
        b = applyChannelSCurve(b, shift * 0.68, 0.46);

        const mr = r * (1 + 0.05 * shift) + g * (0.03 * shift) - b * (0.04 * shift);
        const mg = r * (0.02 * shift) + g * (1 + 0.03 * shift) + b * (0.03 * shift);
        const mb = r * (-0.04 * shift) + g * (0.04 * shift) + b * (1 + 0.07 * shift);

        r = clampUnit(mr + 0.10 * shift * shadowMask - 0.08 * shift * highlightMask);
        g = clampUnit(mg + 0.04 * shift * shadowMask + 0.05 * shift * highlightMask);
        b = clampUnit(mb - 0.07 * shift * shadowMask + 0.11 * shift * highlightMask);
        break;
      }
      case 'vintage-slide': {
        // Kodachrome/Ektachrome slide emulsion: rich crimson/gold warmth, subtle cool shadow anchor
        r = applyChannelSCurve(r, shift * 0.52, 0.47);
        g = applyChannelSCurve(g, shift * 0.44, 0.5);
        b = applyChannelSCurve(b, shift * 0.38, 0.53);

        r = clampUnit(r + 0.07 * shift * highlightMask - 0.02 * shift * shadowMask);
        g = clampUnit(g + 0.03 * shift * highlightMask + 0.02 * shift * shadowMask);
        b = clampUnit(b - 0.05 * shift * highlightMask + 0.06 * shift * shadowMask);
        break;
      }
      case 'bleach-bypass':
      default: {
        // Subtle steel-cyan silver cast on bleach-bypass mode
        r = applyChannelSCurve(r, shift * 0.4, 0.5);
        g = applyChannelSCurve(g, shift * 0.42, 0.5);
        b = applyChannelSCurve(b, shift * 0.46, 0.5);

        r = clampUnit(r - 0.04 * shift * shadowMask + 0.03 * shift * highlightMask);
        g = clampUnit(g + 0.02 * shift * shadowMask + 0.02 * shift * highlightMask);
        b = clampUnit(b + 0.05 * shift * shadowMask - 0.02 * shift * highlightMask);
        break;
      }
    }
  }

  // 3. Subtle tonal split-balance (-1 = cool cyan/teal tilt, +1 = warm amber/magenta tilt)
  if (Math.abs(split) > 1e-4) {
    const lumaSplit = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    const shadowWeight = 1 - lumaSplit;
    const highlightWeight = lumaSplit;
    r = clampUnit(r + split * 0.09 * highlightWeight - split * 0.04 * shadowWeight);
    g = clampUnit(g + split * 0.02 * highlightWeight + split * 0.03 * shadowWeight);
    b = clampUnit(b - split * 0.05 * highlightWeight + split * 0.06 * shadowWeight);
  }

  // 4. Vintage slide emulsion saturation with highlight-protective vibrance taper
  if (Math.abs(satScale - 1) > 1e-4) {
    const lumaSat = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    // Protect specular highlights from harsh clipping when boosting saturation
    const highlightGuard = satScale > 1 ? 1 - 0.35 * Math.pow(lumaSat, 2) : 1;
    const effectiveSat = 1 + (satScale - 1) * highlightGuard;
    r = clampUnit(lumaSat + (r - lumaSat) * effectiveSat);
    g = clampUnit(lumaSat + (g - lumaSat) * effectiveSat);
    b = clampUnit(lumaSat + (b - lumaSat) * effectiveSat);
  }

  // 5. Filmic highlight shoulder roll-off (luma-guided to preserve cross-process highlight tint)
  if (rolloff > 0) {
    const lumaPre = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    if (lumaPre > 1e-4) {
      const lumaRolled = applyHighlightRolloff(lumaPre, rolloff);
      const scale = lumaRolled / lumaPre;
      r = clampUnit(r * scale);
      g = clampUnit(g * scale);
      b = clampUnit(b * scale);
    }
  }

  // 6. Parallel dry/wet mix
  const wet = cfg.mix / 100;
  const outR = clampUnit(rIn + (r - rIn) * wet);
  const outG = clampUnit(gIn + (g - gIn) * wet);
  const outB = clampUnit(bIn + (b - bIn) * wet);

  return [outR, outG, outB];
}

/**
 * Deterministic, non-mutating RGBA buffer processor.
 * Returns an exact bit-identical copy on bypass (!enabled || mix <= 0).
 */
export function applyCrossProcessSlideToRgba(
  rgba: Uint8ClampedArray | Uint8Array,
  width: number,
  height: number,
  config?: Partial<VideoCrossProcessSlideConfig> | null,
): Uint8ClampedArray {
  const safe = sanitizeVideoCrossProcessSlideConfig(config);
  const safeW = Number.isFinite(width) && width > 0 ? Math.floor(width) : 0;
  const safeH = Number.isFinite(height) && height > 0 ? Math.floor(height) : 0;
  const expectedBytes = safeW * safeH * 4;
  const byteLength = Math.min(rgba.length, expectedBytes);

  const output = new Uint8ClampedArray(rgba.length);
  output.set(rgba);

  if (!safe.enabled || safe.mix <= 0 || byteLength < 4) {
    return output;
  }

  const limit = byteLength - (byteLength % 4);
  for (let i = 0; i < limit; i += 4) {
    const rIn = rgba[i] / 255;
    const gIn = rgba[i + 1] / 255;
    const bIn = rgba[i + 2] / 255;
    const [rOut, gOut, bOut] = processCrossProcessPixel(rIn, gIn, bIn, safe);
    output[i] = clampByte(rOut * 255);
    output[i + 1] = clampByte(gOut * 255);
    output[i + 2] = clampByte(bOut * 255);
    output[i + 3] = rgba[i + 3];
  }

  return output;
}

/**
 * Deterministic telemetry summary for film bleach-bypass, cross-process shift, and slide emulsion grading.
 */
export function analyzeCrossProcessSlideTelemetry(
  rgba: Uint8ClampedArray | Uint8Array,
  width: number,
  height: number,
  config?: Partial<VideoCrossProcessSlideConfig> | null,
): VideoCrossProcessSlideTelemetry {
  const safe = sanitizeVideoCrossProcessSlideConfig(config);
  const safeW = Number.isFinite(width) && width > 0 ? Math.floor(width) : 0;
  const safeH = Number.isFinite(height) && height > 0 ? Math.floor(height) : 0;
  const byteLength = Math.min(rgba.length, safeW * safeH * 4);
  const pixelCount = Math.floor(byteLength / 4);

  if (pixelCount <= 0) {
    return Object.freeze({
      isBypassed: !isVideoCrossProcessSlideActive(safe),
      mode: safe.mode,
      pixelCount: 0,
      meanLumaBefore: 0,
      meanLumaAfter: 0,
      contrastStdBefore: 0,
      contrastStdAfter: 0,
      contrastDeltaPct: 0,
      meanSaturationBefore: 0,
      meanSaturationAfter: 0,
      highlightRolloffCompressionPct: 0,
      shadowCyanGreenShift: 0,
      highlightWarmMagentaShift: 0,
      effectiveMixPct: safe.enabled ? safe.mix : 0,
    });
  }

  const processed = applyCrossProcessSlideToRgba(rgba, safeW, safeH, safe);
  const bypassed = !isVideoCrossProcessSlideActive(safe);

  let sumLumaBefore = 0;
  let sumLumaAfter = 0;
  let sumLumaSqBefore = 0;
  let sumLumaSqAfter = 0;
  let sumSatBefore = 0;
  let sumSatAfter = 0;

  let highlightCount = 0;
  let highlightBeforeSum = 0;
  let highlightAfterSum = 0;

  let shadowCount = 0;
  let shadowCyanDeltaSum = 0;
  let highlightWarmDeltaSum = 0;

  for (let i = 0; i < pixelCount * 4; i += 4) {
    const r0 = rgba[i] / 255;
    const g0 = rgba[i + 1] / 255;
    const b0 = rgba[i + 2] / 255;

    const r1 = processed[i] / 255;
    const g1 = processed[i + 1] / 255;
    const b1 = processed[i + 2] / 255;

    const l0 = 0.2126 * r0 + 0.7152 * g0 + 0.0722 * b0;
    const l1 = 0.2126 * r1 + 0.7152 * g1 + 0.0722 * b1;

    sumLumaBefore += l0;
    sumLumaAfter += l1;
    sumLumaSqBefore += l0 * l0;
    sumLumaSqAfter += l1 * l1;

    const max0 = Math.max(r0, g0, b0);
    const min0 = Math.min(r0, g0, b0);
    const sat0 = max0 > 1e-5 ? (max0 - min0) / max0 : 0;

    const max1 = Math.max(r1, g1, b1);
    const min1 = Math.min(r1, g1, b1);
    const sat1 = max1 > 1e-5 ? (max1 - min1) / max1 : 0;

    sumSatBefore += sat0;
    sumSatAfter += sat1;

    if (l0 >= 0.7) {
      highlightCount += 1;
      highlightBeforeSum += l0;
      highlightAfterSum += l1;
      // Luma-invariant warm amber/magenta chromatic shift: (0.65*R + 0.35*B) - G (weights sum to 0)
      const warm0 = r0 * 0.65 + b0 * 0.35 - g0;
      const warm1 = r1 * 0.65 + b1 * 0.35 - g1;
      highlightWarmDeltaSum += warm1 - warm0;
    }

    if (l0 <= 0.32) {
      shadowCount += 1;
      // Cyan/green shadow shift measured as ((G + B) * 0.5 - R) delta
      const cyan0 = (g0 + b0) * 0.5 - r0;
      const cyan1 = (g1 + b1) * 0.5 - r1;
      shadowCyanDeltaSum += cyan1 - cyan0;
    }
  }

  const meanLumaBefore = sumLumaBefore / pixelCount;
  const meanLumaAfter = sumLumaAfter / pixelCount;
  const varBefore = Math.max(0, sumLumaSqBefore / pixelCount - meanLumaBefore * meanLumaBefore);
  const varAfter = Math.max(0, sumLumaSqAfter / pixelCount - meanLumaAfter * meanLumaAfter);
  const contrastStdBefore = Math.sqrt(varBefore);
  const contrastStdAfter = Math.sqrt(varAfter);
  const contrastDeltaPct =
    contrastStdBefore > 1e-5
      ? ((contrastStdAfter - contrastStdBefore) / contrastStdBefore) * 100
      : 0;

  const highlightRolloffCompressionPct =
    highlightCount > 0 && highlightBeforeSum > 1e-5
      ? Math.max(0, ((highlightBeforeSum - highlightAfterSum) / highlightBeforeSum) * 100)
      : 0;

  return Object.freeze({
    isBypassed: bypassed,
    mode: safe.mode,
    pixelCount,
    meanLumaBefore: roundTo(meanLumaBefore, 4),
    meanLumaAfter: roundTo(meanLumaAfter, 4),
    contrastStdBefore: roundTo(contrastStdBefore, 4),
    contrastStdAfter: roundTo(contrastStdAfter, 4),
    contrastDeltaPct: roundTo(contrastDeltaPct, 2),
    meanSaturationBefore: roundTo(sumSatBefore / pixelCount, 4),
    meanSaturationAfter: roundTo(sumSatAfter / pixelCount, 4),
    highlightRolloffCompressionPct: roundTo(highlightRolloffCompressionPct, 2),
    shadowCyanGreenShift: roundTo(shadowCount > 0 ? shadowCyanDeltaSum / shadowCount : 0, 4),
    highlightWarmMagentaShift: roundTo(
      highlightCount > 0 ? highlightWarmDeltaSum / highlightCount : 0,
      4,
    ),
    effectiveMixPct: bypassed ? 0 : safe.mix,
  });
}

/**
 * Deterministic FFmpeg filtergraph builder for export parity.
 * Returns `'null'` on bypass.
 */
export function buildCrossProcessSlideFiltergraph(
  config?: Partial<VideoCrossProcessSlideConfig> | null,
): string {
  const safe = sanitizeVideoCrossProcessSlideConfig(config);
  if (!safe.enabled || safe.mix <= 0) {
    return 'null';
  }

  const wet = safe.mix / 100;
  const bleach = (safe.bleachStrength / 100) * wet;
  const silver = (safe.shadowSilverDensity / 100) * wet;
  const shift = (safe.crossProcessShift / 100) * wet;
  const split = (safe.splitBalance / 100) * wet;
  const rolloff = (safe.highlightRolloff / 100) * wet;

  // Compute effective saturation combining emulsionSaturation and bleach-bypass desaturation
  const rawSat = 1 + (safe.emulsionSaturation / 100 - 1) * wet;
  const effectiveSat = clampFinite(rawSat * (1 - bleach * (0.35 + silver * 0.2)), 0, 2.2, 1);
  const contrast = clampFinite(1 + bleach * 0.38 + shift * 0.16, 0.5, 2.0, 1);
  const brightness = clampFinite(-bleach * silver * 0.045, -0.25, 0.25, 0);

  let rs = 0;
  let gs = 0;
  let bs = 0;
  let rh = 0;
  let gh = 0;
  let bh = 0;

  switch (safe.mode) {
    case 'e6-to-c41':
      rs = -0.14 * shift;
      gs = 0.16 * shift;
      bs = 0.18 * shift;
      rh = 0.18 * shift;
      gh = 0.05 * shift;
      bh = 0.1 * shift;
      break;
    case 'c41-to-e6':
      rs = 0.18 * shift;
      gs = 0.08 * shift;
      bs = -0.14 * shift;
      rh = -0.14 * shift;
      gh = 0.09 * shift;
      bh = 0.19 * shift;
      break;
    case 'vintage-slide':
      rs = -0.04 * shift;
      gs = 0.04 * shift;
      bs = 0.1 * shift;
      rh = 0.12 * shift;
      gh = 0.05 * shift;
      bh = -0.08 * shift;
      break;
    case 'bleach-bypass':
    default:
      rs = -0.07 * shift;
      gs = 0.03 * shift;
      bs = 0.09 * shift;
      rh = 0.05 * shift;
      gh = 0.03 * shift;
      bh = -0.03 * shift;
      break;
  }

  rs = clampFinite(rs - split * 0.08, -0.6, 0.6, 0);
  gs = clampFinite(gs + split * 0.04, -0.6, 0.6, 0);
  bs = clampFinite(bs + split * 0.09, -0.6, 0.6, 0);
  rh = clampFinite(rh + split * 0.14, -0.6, 0.6, 0);
  gh = clampFinite(gh + split * 0.03, -0.6, 0.6, 0);
  bh = clampFinite(bh - split * 0.08, -0.6, 0.6, 0);

  const shoulderOut = clampFinite(1 - rolloff * 0.06, 0.85, 1, 1);
  const filters: string[] = [];

  filters.push(
    `eq=contrast=${contrast.toFixed(3)}:saturation=${effectiveSat.toFixed(3)}:brightness=${brightness.toFixed(3)}`,
  );

  if (
    Math.abs(rs) > 0.002 ||
    Math.abs(gs) > 0.002 ||
    Math.abs(bs) > 0.002 ||
    Math.abs(rh) > 0.002 ||
    Math.abs(gh) > 0.002 ||
    Math.abs(bh) > 0.002
  ) {
    filters.push(
      `colorbalance=rs=${rs.toFixed(3)}:gs=${gs.toFixed(3)}:bs=${bs.toFixed(3)}:rh=${rh.toFixed(3)}:gh=${gh.toFixed(3)}:bh=${bh.toFixed(3)}`,
    );
  }

  if (rolloff > 0.02) {
    filters.push(`curves=master='0/0 0.5/0.5 0.75/0.74 1/${shoulderOut.toFixed(3)}'`);
  }

  return filters.join(',');
}

export function summarizeVideoCrossProcessSlideConfig(
  config?: Partial<VideoCrossProcessSlideConfig> | null,
): string {
  const safe = sanitizeVideoCrossProcessSlideConfig(config);
  if (!safe.enabled || safe.mix <= 0) {
    return 'Bypass (original film stock)';
  }
  const modeLabel = getVideoCrossProcessSlideModeLabel(safe.mode);
  const splitSign = safe.splitBalance > 0 ? '+' : '';
  return `${modeLabel} · Bleach ${Math.round(safe.bleachStrength)}% · Shift ${Math.round(safe.crossProcessShift)}% · Sat ${Math.round(safe.emulsionSaturation)}% · Split ${splitSign}${Math.round(safe.splitBalance)} · Mix ${Math.round(safe.mix)}%`;
}
