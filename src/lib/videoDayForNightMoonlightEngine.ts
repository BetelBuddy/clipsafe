/**
 * Pro-NLE Phase 126 — Video Cinema Day-for-Night, Moonlight Spectral Shift
 * & Practical Highlight Engine
 *
 * Pure, zero-dependency, deeply frozen, deterministic, CodeQL-clean RGBA video engine:
 * - 4 switch-validated operating modes: Moonlight Cinema, Noir Sodium Street,
 *   Arctic Twilight Blue, Horror Desat Night
 * - 4 deeply frozen studio presets backed by ReadonlyMap with prototype-safe lookup
 *   returning null for unknown/prototype keys
 * - Rec.709 luminance + Purkinje scotopic desaturation, upper-frame & blue-dominant
 *   sky luminance suppression, warm practical highlight preservation (lamps/windows/
 *   headlights), shadow toe crush, mode-calibrated moonlight spectral shift, contrast
 *   shaping, and parallel dry/wet mix
 * - Exact bit-identical non-mutating bypass, verbatim alpha preservation, deterministic
 *   telemetry, bounded numeric FFmpeg filtergraph builder (`eq`, `colorbalance`, `hue`,
 *   `curves`, or `'null'`), and concise human-readable summary
 */

export type VideoDayForNightMode =
  | 'moonlight-cinema'
  | 'noir-sodium-street'
  | 'arctic-twilight-blue'
  | 'horror-desat-night';

export type VideoDayForNightPresetId =
  | 'moonlight-cinema'
  | 'noir-sodium-street'
  | 'arctic-twilight-blue'
  | 'horror-desat-night';

export interface VideoDayForNightConfig {
  readonly enabled: boolean;
  readonly mode: VideoDayForNightMode;
  /** Exposure darkening in stops (-4.0..0.0 EV). */
  readonly exposureEv: number;
  /** Purkinje blue-cyan moonlight spectral shift strength (0..100%). */
  readonly moonlightTintStrength: number;
  /** Upper-frame & high-blue sky luminance suppression (0..100%). */
  readonly skyDarkenPct: number;
  /** Deep shadow toe compression (0..100%). */
  readonly shadowCrushPct: number;
  /** Warm highlight protection for practical lamps, windows & headlights (0..100%). */
  readonly practicalWarmthPct: number;
  /** Scotopic color desaturation strength (0..100%). */
  readonly desaturationPct: number;
  /** Moonlight midtone and specular contrast boost (0..100%). */
  readonly contrastBoostPct: number;
  /** Parallel dry/wet blend percentage (0..100%). */
  readonly dryWetMix: number;
}

export interface VideoDayForNightPreset {
  readonly id: VideoDayForNightPresetId;
  readonly label: string;
  readonly description: string;
  readonly config: VideoDayForNightConfig;
}

export interface VideoDayForNightTelemetry {
  readonly isBypassed: boolean;
  readonly mode: VideoDayForNightMode;
  readonly modeLabel: string;
  readonly pixelCount: number;
  readonly avgLumaBefore: number;
  readonly avgLumaAfter: number;
  readonly estimatedStopReduction: number;
  readonly skyDarkenedPixelPct: number;
  readonly practicalPreservedPixelPct: number;
  readonly nightDepthIndex: number;
  readonly effectiveMixPct: number;
}

interface ModeSpectralProfile {
  readonly tintR: number;
  readonly tintG: number;
  readonly tintB: number;
  readonly shadowLift: number;
  readonly practicalBoost: number;
  readonly contrastScale: number;
  readonly cbShadowR: number;
  readonly cbShadowG: number;
  readonly cbShadowB: number;
  readonly cbMidR: number;
  readonly cbMidG: number;
  readonly cbMidB: number;
  readonly cbHighR: number;
  readonly cbHighG: number;
  readonly cbHighB: number;
}

export const VIDEO_DAY_FOR_NIGHT_BOUNDS = Object.freeze({
  exposureEv: Object.freeze({ min: -4.0, max: 0.0, defaultValue: 0.0 }),
  moonlightTintStrength: Object.freeze({ min: 0, max: 100, defaultValue: 0 }),
  skyDarkenPct: Object.freeze({ min: 0, max: 100, defaultValue: 0 }),
  shadowCrushPct: Object.freeze({ min: 0, max: 100, defaultValue: 0 }),
  practicalWarmthPct: Object.freeze({ min: 0, max: 100, defaultValue: 0 }),
  desaturationPct: Object.freeze({ min: 0, max: 100, defaultValue: 0 }),
  contrastBoostPct: Object.freeze({ min: 0, max: 100, defaultValue: 0 }),
  dryWetMix: Object.freeze({ min: 0, max: 100, defaultValue: 0 }),
});

export const VIDEO_DAY_FOR_NIGHT_MODES: readonly VideoDayForNightMode[] = Object.freeze([
  'moonlight-cinema',
  'noir-sodium-street',
  'arctic-twilight-blue',
  'horror-desat-night',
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

export function normalizeVideoDayForNightMode(value: unknown): VideoDayForNightMode {
  switch (value) {
    case 'moonlight-cinema':
    case 'noir-sodium-street':
    case 'arctic-twilight-blue':
    case 'horror-desat-night':
      return value;
    default:
      return 'moonlight-cinema';
  }
}

export function getVideoDayForNightModeLabel(mode: VideoDayForNightMode): string {
  switch (mode) {
    case 'moonlight-cinema':
      return 'Moonlight Cinema';
    case 'noir-sodium-street':
      return 'Noir Sodium Street';
    case 'arctic-twilight-blue':
      return 'Arctic Twilight Blue';
    case 'horror-desat-night':
      return 'Horror Desat Night';
  }
}

function getModeSpectralProfile(mode: VideoDayForNightMode): ModeSpectralProfile {
  switch (mode) {
    case 'moonlight-cinema':
      return Object.freeze({
        tintR: 0.68,
        tintG: 0.94,
        tintB: 1.32,
        shadowLift: 0.0,
        practicalBoost: 1.0,
        contrastScale: 1.0,
        cbShadowR: -0.14,
        cbShadowG: -0.02,
        cbShadowB: 0.18,
        cbMidR: -0.12,
        cbMidG: 0.01,
        cbMidB: 0.16,
        cbHighR: -0.06,
        cbHighG: 0.02,
        cbHighB: 0.1,
      });
    case 'noir-sodium-street':
      return Object.freeze({
        tintR: 0.62,
        tintG: 0.8,
        tintB: 1.38,
        shadowLift: 0.0,
        practicalBoost: 1.35,
        contrastScale: 1.12,
        cbShadowR: -0.16,
        cbShadowG: -0.06,
        cbShadowB: 0.22,
        cbMidR: -0.1,
        cbMidG: -0.03,
        cbMidB: 0.15,
        cbHighR: 0.12,
        cbHighG: 0.04,
        cbHighB: -0.1,
      });
    case 'arctic-twilight-blue':
      return Object.freeze({
        tintR: 0.72,
        tintG: 1.0,
        tintB: 1.28,
        shadowLift: 0.035,
        practicalBoost: 0.85,
        contrastScale: 0.86,
        cbShadowR: -0.1,
        cbShadowG: 0.02,
        cbShadowB: 0.16,
        cbMidR: -0.11,
        cbMidG: 0.03,
        cbMidB: 0.17,
        cbHighR: -0.08,
        cbHighG: 0.03,
        cbHighB: 0.12,
      });
    case 'horror-desat-night':
      return Object.freeze({
        tintR: 0.64,
        tintG: 1.08,
        tintB: 1.14,
        shadowLift: -0.015,
        practicalBoost: 0.72,
        contrastScale: 1.28,
        cbShadowR: -0.16,
        cbShadowG: 0.04,
        cbShadowB: 0.1,
        cbMidR: -0.14,
        cbMidG: 0.05,
        cbMidB: 0.09,
        cbHighR: -0.08,
        cbHighG: 0.04,
        cbHighB: 0.06,
      });
  }
}

export function createBypassVideoDayForNightConfig(): VideoDayForNightConfig {
  return Object.freeze({
    enabled: false,
    mode: 'moonlight-cinema',
    exposureEv: VIDEO_DAY_FOR_NIGHT_BOUNDS.exposureEv.defaultValue,
    moonlightTintStrength: VIDEO_DAY_FOR_NIGHT_BOUNDS.moonlightTintStrength.defaultValue,
    skyDarkenPct: VIDEO_DAY_FOR_NIGHT_BOUNDS.skyDarkenPct.defaultValue,
    shadowCrushPct: VIDEO_DAY_FOR_NIGHT_BOUNDS.shadowCrushPct.defaultValue,
    practicalWarmthPct: VIDEO_DAY_FOR_NIGHT_BOUNDS.practicalWarmthPct.defaultValue,
    desaturationPct: VIDEO_DAY_FOR_NIGHT_BOUNDS.desaturationPct.defaultValue,
    contrastBoostPct: VIDEO_DAY_FOR_NIGHT_BOUNDS.contrastBoostPct.defaultValue,
    dryWetMix: VIDEO_DAY_FOR_NIGHT_BOUNDS.dryWetMix.defaultValue,
  });
}

export function sanitizeVideoDayForNightConfig(
  input?: Partial<VideoDayForNightConfig> | null,
): VideoDayForNightConfig {
  const source = input ?? {};
  return Object.freeze({
    enabled: Boolean(source.enabled),
    mode: normalizeVideoDayForNightMode(source.mode),
    exposureEv: roundTo(
      clampFinite(
        source.exposureEv,
        VIDEO_DAY_FOR_NIGHT_BOUNDS.exposureEv.min,
        VIDEO_DAY_FOR_NIGHT_BOUNDS.exposureEv.max,
        VIDEO_DAY_FOR_NIGHT_BOUNDS.exposureEv.defaultValue,
      ),
      2,
    ),
    moonlightTintStrength: roundTo(
      clampFinite(
        source.moonlightTintStrength,
        VIDEO_DAY_FOR_NIGHT_BOUNDS.moonlightTintStrength.min,
        VIDEO_DAY_FOR_NIGHT_BOUNDS.moonlightTintStrength.max,
        VIDEO_DAY_FOR_NIGHT_BOUNDS.moonlightTintStrength.defaultValue,
      ),
      1,
    ),
    skyDarkenPct: roundTo(
      clampFinite(
        source.skyDarkenPct,
        VIDEO_DAY_FOR_NIGHT_BOUNDS.skyDarkenPct.min,
        VIDEO_DAY_FOR_NIGHT_BOUNDS.skyDarkenPct.max,
        VIDEO_DAY_FOR_NIGHT_BOUNDS.skyDarkenPct.defaultValue,
      ),
      1,
    ),
    shadowCrushPct: roundTo(
      clampFinite(
        source.shadowCrushPct,
        VIDEO_DAY_FOR_NIGHT_BOUNDS.shadowCrushPct.min,
        VIDEO_DAY_FOR_NIGHT_BOUNDS.shadowCrushPct.max,
        VIDEO_DAY_FOR_NIGHT_BOUNDS.shadowCrushPct.defaultValue,
      ),
      1,
    ),
    practicalWarmthPct: roundTo(
      clampFinite(
        source.practicalWarmthPct,
        VIDEO_DAY_FOR_NIGHT_BOUNDS.practicalWarmthPct.min,
        VIDEO_DAY_FOR_NIGHT_BOUNDS.practicalWarmthPct.max,
        VIDEO_DAY_FOR_NIGHT_BOUNDS.practicalWarmthPct.defaultValue,
      ),
      1,
    ),
    desaturationPct: roundTo(
      clampFinite(
        source.desaturationPct,
        VIDEO_DAY_FOR_NIGHT_BOUNDS.desaturationPct.min,
        VIDEO_DAY_FOR_NIGHT_BOUNDS.desaturationPct.max,
        VIDEO_DAY_FOR_NIGHT_BOUNDS.desaturationPct.defaultValue,
      ),
      1,
    ),
    contrastBoostPct: roundTo(
      clampFinite(
        source.contrastBoostPct,
        VIDEO_DAY_FOR_NIGHT_BOUNDS.contrastBoostPct.min,
        VIDEO_DAY_FOR_NIGHT_BOUNDS.contrastBoostPct.max,
        VIDEO_DAY_FOR_NIGHT_BOUNDS.contrastBoostPct.defaultValue,
      ),
      1,
    ),
    dryWetMix: roundTo(
      clampFinite(
        source.dryWetMix,
        VIDEO_DAY_FOR_NIGHT_BOUNDS.dryWetMix.min,
        VIDEO_DAY_FOR_NIGHT_BOUNDS.dryWetMix.max,
        VIDEO_DAY_FOR_NIGHT_BOUNDS.dryWetMix.defaultValue,
      ),
      1,
    ),
  });
}

export function isVideoDayForNightBypassed(config?: Partial<VideoDayForNightConfig> | null): boolean {
  const sanitized = sanitizeVideoDayForNightConfig(config);
  return !sanitized.enabled || sanitized.dryWetMix <= 0;
}

const PRESET_LIST: readonly VideoDayForNightPreset[] = Object.freeze([
  Object.freeze({
    id: 'moonlight-cinema',
    label: 'Moonlight Cinema',
    description:
      'Purkinje scotopic blue-cyan spectral shift, upper-frame blue sky darkening, and crisp moonlight key roll-off for classic theatrical day-for-night.',
    config: sanitizeVideoDayForNightConfig({
      enabled: true,
      mode: 'moonlight-cinema',
      exposureEv: -2.1,
      moonlightTintStrength: 68,
      skyDarkenPct: 66,
      shadowCrushPct: 38,
      practicalWarmthPct: 54,
      desaturationPct: 42,
      contrastBoostPct: 34,
      dryWetMix: 94,
    }),
  }),
  Object.freeze({
    id: 'noir-sodium-street',
    label: 'Noir Sodium Street',
    description:
      'Deep indigo night shadows paired with strong warm sodium-vapor practical highlight preservation for streetlamps, car headlights, and lit windows.',
    config: sanitizeVideoDayForNightConfig({
      enabled: true,
      mode: 'noir-sodium-street',
      exposureEv: -2.5,
      moonlightTintStrength: 74,
      skyDarkenPct: 72,
      shadowCrushPct: 52,
      practicalWarmthPct: 86,
      desaturationPct: 36,
      contrastBoostPct: 48,
      dryWetMix: 96,
    }),
  }),
  Object.freeze({
    id: 'arctic-twilight-blue',
    label: 'Arctic Twilight Blue',
    description:
      'Cool desaturated polar twilight grade with gentle shadow lift and cyan-slate sky suppression for atmospheric blue-hour exteriors.',
    config: sanitizeVideoDayForNightConfig({
      enabled: true,
      mode: 'arctic-twilight-blue',
      exposureEv: -1.6,
      moonlightTintStrength: 58,
      skyDarkenPct: 54,
      shadowCrushPct: 18,
      practicalWarmthPct: 42,
      desaturationPct: 52,
      contrastBoostPct: 22,
      dryWetMix: 90,
    }),
  }),
  Object.freeze({
    id: 'horror-desat-night',
    label: 'Horror Desat Night',
    description:
      'High-contrast crushed shadows, cold steel-green moonlight tint, and stark specular contrast for unsettling nocturnal thriller exteriors.',
    config: sanitizeVideoDayForNightConfig({
      enabled: true,
      mode: 'horror-desat-night',
      exposureEv: -2.8,
      moonlightTintStrength: 78,
      skyDarkenPct: 80,
      shadowCrushPct: 68,
      practicalWarmthPct: 28,
      desaturationPct: 66,
      contrastBoostPct: 64,
      dryWetMix: 95,
    }),
  }),
]);

export const VIDEO_DAY_FOR_NIGHT_PRESETS: readonly VideoDayForNightPreset[] = PRESET_LIST;

export const VIDEO_DAY_FOR_NIGHT_PRESET_MAP: ReadonlyMap<string, VideoDayForNightPreset> = new Map(
  PRESET_LIST.map((preset) => [preset.id, preset]),
);

export function getVideoDayForNightPresetById(id: string): VideoDayForNightPreset | null {
  if (typeof id !== 'string') return null;
  if (id === '__proto__' || id === 'constructor' || id === 'prototype') return null;
  return VIDEO_DAY_FOR_NIGHT_PRESET_MAP.get(id) ?? null;
}

interface DayForNightPixelMetrics {
  readonly output: Uint8ClampedArray;
  readonly avgLumaBefore: number;
  readonly avgLumaAfter: number;
  readonly skyDarkenedCount: number;
  readonly practicalPreservedCount: number;
}

function runDayForNightPass(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  sanitized: VideoDayForNightConfig,
): DayForNightPixelMetrics {
  const pixelCount = width * height;
  const output = new Uint8ClampedArray(rgba);
  const profile = getModeSpectralProfile(sanitized.mode);

  const mix = sanitized.dryWetMix / 100;
  const evGain = Math.pow(2, sanitized.exposureEv);
  const tintNorm = sanitized.moonlightTintStrength / 100;
  const skyNorm = sanitized.skyDarkenPct / 100;
  const shadowCrushNorm = sanitized.shadowCrushPct / 100;
  const practicalNorm = sanitized.practicalWarmthPct / 100;
  const desatNorm = sanitized.desaturationPct / 100;
  const contrastNorm = (sanitized.contrastBoostPct / 100) * profile.contrastScale;

  let lumaBeforeSum = 0;
  let lumaAfterSum = 0;
  let skyDarkenedCount = 0;
  let practicalPreservedCount = 0;

  const invH = height > 1 ? 1 / (height - 1) : 0;

  for (let y = 0; y < height; y += 1) {
    // Upper-frame vertical weight for sky luminance suppression (strongest at top 55% of frame)
    const yNorm = y * invH;
    const upperFrameWeight = 1 - smoothstep(0.18, 0.72, yNorm);

    for (let x = 0; x < width; x += 1) {
      const idx = (y * width + x) * 4;
      const r0 = rgba[idx] / 255;
      const g0 = rgba[idx + 1] / 255;
      const b0 = rgba[idx + 2] / 255;
      const a0 = rgba[idx + 3];

      const luma0 = rec709Luma(r0, g0, b0);
      lumaBeforeSum += luma0;

      // 1. Detect blue-dominant sky pixels (stronger near upper frame + blue-sky dominance + mid/high luma)
      const blueDominance = clampUnit((b0 - Math.max(r0 * 1.05, g0 * 0.88)) * 3.2);
      const skyLumaMask = smoothstep(0.24, 0.58, luma0);
      const skyMask = clampUnit(
        skyLumaMask * (blueDominance * (0.45 + 0.55 * upperFrameWeight) + upperFrameWeight * 0.18 * blueDominance),
      );
      const skySuppression = 1 - skyNorm * 0.76 * skyMask;
      if (skyNorm > 0 && skyMask >= 0.25) {
        skyDarkenedCount += 1;
      }

      // 2. Detect warm practical highlights (lamps, lit windows, headlights: bright + warm R>B hue)
      const warmHue = clampUnit((r0 - b0) * 2.4 + (g0 - b0) * 0.6);
      const brightMask = smoothstep(0.52, 0.84, luma0);
      const practicalMask = clampUnit(brightMask * warmHue * practicalNorm);
      if (practicalMask >= 0.18) {
        practicalPreservedCount += 1;
      }

      // 3. Apply exposure EV darkening + sky darkening, resisted by warm practical highlight protection
      const effectiveGain = evGain + (1 - evGain) * practicalMask * 0.82;
      let r = r0 * effectiveGain * skySuppression;
      let g = g0 * effectiveGain * skySuppression;
      let b = b0 * effectiveGain * skySuppression;

      // 4. Purkinje scotopic desaturation (human rod vision attenuates red sensitivity relative to blue-green)
      const scotopicLuma = 0.14 * r + 0.64 * g + 0.22 * b;
      const effectiveDesat = clampUnit(desatNorm * (1 - practicalMask * 0.85));
      r = r + (scotopicLuma - r) * effectiveDesat;
      g = g + (scotopicLuma - g) * effectiveDesat;
      b = b + (scotopicLuma - b) * effectiveDesat;

      // 5. Mode-calibrated moonlight spectral tint (suppressed on warm practical lights)
      const effectiveTint = tintNorm * (1 - practicalMask * 0.9);
      r = r * (1 + (profile.tintR - 1) * effectiveTint);
      g = g * (1 + (profile.tintG - 1) * effectiveTint);
      b = b * (1 + (profile.tintB - 1) * effectiveTint);

      // 6. Warm sodium/tungsten practical highlight glow retention
      if (practicalMask > 0.001) {
        const amberLift = practicalMask * 0.16 * profile.practicalBoost;
        r = clampUnit(r + amberLift * 1.15);
        g = clampUnit(g + amberLift * 0.68);
        b = clampUnit(b * (1 - practicalMask * 0.22));
      }

      // 7. Shadow toe crush (smooth power toe compression) & arctic twilight shadow lift
      if (shadowCrushNorm > 0.0001) {
        const toeGamma = 1 + shadowCrushNorm * 0.55;
        r = Math.pow(clampUnit(r), toeGamma);
        g = Math.pow(clampUnit(g), toeGamma);
        b = Math.pow(clampUnit(b), toeGamma);
      }

      if (profile.shadowLift !== 0) {
        const liftFactor = profile.shadowLift * (1 - clampUnit(luma0));
        r = clampUnit(r + liftFactor * 0.72);
        g = clampUnit(g + liftFactor * 0.96);
        b = clampUnit(b + liftFactor * 1.18);
      }

      // 8. Moonlight midtone/specular contrast shaping around night-adapted pivot
      if (contrastNorm > 0.0001) {
        const contrastFactor = 1 + contrastNorm * 0.48;
        const pivot = clampFinite(0.24 * Math.sqrt(evGain), 0.05, 0.28, 0.12);
        r = clampUnit((r - pivot) * contrastFactor + pivot);
        g = clampUnit((g - pivot) * contrastFactor + pivot);
        b = clampUnit((b - pivot) * contrastFactor + pivot);
      }

      // 9. Parallel dry/wet mix & verbatim alpha preservation
      const outR = r0 + (r - r0) * mix;
      const outG = g0 + (g - g0) * mix;
      const outB = b0 + (b - b0) * mix;

      output[idx] = clampByte(outR * 255);
      output[idx + 1] = clampByte(outG * 255);
      output[idx + 2] = clampByte(outB * 255);
      output[idx + 3] = a0;

      lumaAfterSum += rec709Luma(outR, outG, outB);
    }
  }

  return {
    output,
    avgLumaBefore: pixelCount > 0 ? lumaBeforeSum / pixelCount : 0,
    avgLumaAfter: pixelCount > 0 ? lumaAfterSum / pixelCount : 0,
    skyDarkenedCount,
    practicalPreservedCount,
  };
}

export function processVideoDayForNightRgba(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  config?: Partial<VideoDayForNightConfig> | null,
): Uint8ClampedArray {
  const safeCopy = new Uint8ClampedArray(rgba);
  if (
    !Number.isInteger(width) ||
    !Number.isInteger(height) ||
    width <= 0 ||
    height <= 0 ||
    rgba.length === 0 ||
    rgba.length !== width * height * 4
  ) {
    return safeCopy;
  }

  const sanitized = sanitizeVideoDayForNightConfig(config);
  if (!sanitized.enabled || sanitized.dryWetMix <= 0) {
    return safeCopy;
  }

  return runDayForNightPass(rgba, width, height, sanitized).output;
}

export function analyzeVideoDayForNightTelemetry(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  config?: Partial<VideoDayForNightConfig> | null,
): VideoDayForNightTelemetry {
  const sanitized = sanitizeVideoDayForNightConfig(config);
  const modeLabel = getVideoDayForNightModeLabel(sanitized.mode);

  const isValidBuffer =
    Number.isInteger(width) &&
    Number.isInteger(height) &&
    width > 0 &&
    height > 0 &&
    rgba.length > 0 &&
    rgba.length === width * height * 4;

  const pixelCount = isValidBuffer ? width * height : 0;

  if (!isValidBuffer || !sanitized.enabled || sanitized.dryWetMix <= 0) {
    let lumaSum = 0;
    if (isValidBuffer) {
      for (let i = 0; i < rgba.length; i += 4) {
        lumaSum += rec709Luma(rgba[i] / 255, rgba[i + 1] / 255, rgba[i + 2] / 255);
      }
    }
    const avgLuma = pixelCount > 0 ? roundTo(lumaSum / pixelCount, 4) : 0;
    return Object.freeze({
      isBypassed: true,
      mode: sanitized.mode,
      modeLabel,
      pixelCount,
      avgLumaBefore: avgLuma,
      avgLumaAfter: avgLuma,
      estimatedStopReduction: 0,
      skyDarkenedPixelPct: 0,
      practicalPreservedPixelPct: 0,
      nightDepthIndex: 0,
      effectiveMixPct: 0,
    });
  }

  const metrics = runDayForNightPass(rgba, width, height, sanitized);
  const avgBefore = metrics.avgLumaBefore;
  const avgAfter = metrics.avgLumaAfter;
  const stopReduction =
    avgBefore > 0.0005 && avgAfter > 0.0005
      ? Math.max(0, Math.log2(avgBefore / avgAfter))
      : Math.abs(sanitized.exposureEv) * (sanitized.dryWetMix / 100);

  const skyDarkenedPixelPct = pixelCount > 0 ? (metrics.skyDarkenedCount / pixelCount) * 100 : 0;
  const practicalPreservedPixelPct =
    pixelCount > 0 ? (metrics.practicalPreservedCount / pixelCount) * 100 : 0;

  const mixRatio = sanitized.dryWetMix / 100;
  const nightDepthIndex = clampFinite(
    (Math.abs(sanitized.exposureEv) / 4) * 45 +
      (sanitized.moonlightTintStrength / 100) * 20 +
      (sanitized.shadowCrushPct / 100) * 20 +
      (sanitized.skyDarkenPct / 100) * 15,
    0,
    100,
    0,
  ) * mixRatio;

  return Object.freeze({
    isBypassed: false,
    mode: sanitized.mode,
    modeLabel,
    pixelCount,
    avgLumaBefore: roundTo(avgBefore, 4),
    avgLumaAfter: roundTo(avgAfter, 4),
    estimatedStopReduction: roundTo(stopReduction, 2),
    skyDarkenedPixelPct: roundTo(skyDarkenedPixelPct, 2),
    practicalPreservedPixelPct: roundTo(practicalPreservedPixelPct, 2),
    nightDepthIndex: roundTo(nightDepthIndex, 1),
    effectiveMixPct: sanitized.dryWetMix,
  });
}

export function buildVideoDayForNightFiltergraph(
  config?: Partial<VideoDayForNightConfig> | null,
): string {
  const sanitized = sanitizeVideoDayForNightConfig(config);
  if (!sanitized.enabled || sanitized.dryWetMix <= 0) {
    return 'null';
  }

  const profile = getModeSpectralProfile(sanitized.mode);
  const mix = sanitized.dryWetMix / 100;
  const tint = (sanitized.moonlightTintStrength / 100) * mix;
  const sky = (sanitized.skyDarkenPct / 100) * mix;
  const crush = (sanitized.shadowCrushPct / 100) * mix;
  const practical = (sanitized.practicalWarmthPct / 100) * mix;
  const desat = (sanitized.desaturationPct / 100) * mix;
  const contrastBoost = (sanitized.contrastBoostPct / 100) * mix;

  // Bounded numeric eq parameters
  const brightness = clampFinite((sanitized.exposureEv / 4) * 0.42 * mix - crush * 0.06, -0.5, 0.0, 0);
  const contrast = clampFinite(1 + contrastBoost * 0.45 * profile.contrastScale, 0.8, 1.8, 1);
  const gamma = clampFinite(1 - (Math.abs(sanitized.exposureEv) / 4) * 0.35 * mix, 0.45, 1.2, 1);
  const saturation = clampFinite(1 - desat * 0.72, 0.15, 1.2, 1);

  // Bounded numeric colorbalance parameters
  const rs = clampFinite(profile.cbShadowR * tint, -0.5, 0.5, 0);
  const gs = clampFinite(profile.cbShadowG * tint, -0.5, 0.5, 0);
  const bs = clampFinite(profile.cbShadowB * tint, -0.5, 0.5, 0);
  const rm = clampFinite(profile.cbMidR * tint, -0.5, 0.5, 0);
  const gm = clampFinite(profile.cbMidG * tint, -0.5, 0.5, 0);
  const bm = clampFinite(profile.cbMidB * tint - sky * 0.06, -0.5, 0.5, 0);
  const rh = clampFinite(profile.cbHighR * tint + practical * 0.14, -0.5, 0.5, 0);
  const gh = clampFinite(profile.cbHighG * tint + practical * 0.05, -0.5, 0.5, 0);
  const bh = clampFinite(profile.cbHighB * tint - practical * 0.12 - sky * 0.08, -0.5, 0.5, 0);

  // Bounded numeric hue shift & saturation trim
  const hueDeg = clampFinite(-4 * tint + practical * 3, -25, 25, 0);
  const hueSat = clampFinite(1 - desat * 0.25, 0.2, 1.2, 1);

  // Bounded numeric curves for shadow toe crush & sky/highlight roll-off
  const toeOut = clampFinite(0.25 - crush * 0.12, 0.05, 0.3, 0.25);
  const highOut = clampFinite(0.75 - sky * 0.14 + practical * 0.08, 0.45, 0.9, 0.75);
  const blueHighOut = clampFinite(0.75 - sky * 0.18 + tint * 0.06, 0.4, 0.9, 0.75);

  const eqFilter = `eq=brightness=${brightness.toFixed(3)}:contrast=${contrast.toFixed(3)}:gamma=${gamma.toFixed(3)}:saturation=${saturation.toFixed(3)}`;
  const cbFilter = `colorbalance=rs=${rs.toFixed(3)}:gs=${gs.toFixed(3)}:bs=${bs.toFixed(3)}:rm=${rm.toFixed(3)}:gm=${gm.toFixed(3)}:bm=${bm.toFixed(3)}:rh=${rh.toFixed(3)}:gh=${gh.toFixed(3)}:bh=${bh.toFixed(3)}`;
  const hueFilter = `hue=h=${hueDeg.toFixed(2)}:s=${hueSat.toFixed(3)}`;
  const curvesFilter = `curves=master='0/0 0.25/${toeOut.toFixed(3)} 0.75/${highOut.toFixed(3)} 1/0.94':blue='0/0 0.75/${blueHighOut.toFixed(3)} 1/0.95'`;

  return `${eqFilter},${cbFilter},${hueFilter},${curvesFilter}`;
}

export function summarizeVideoDayForNightConfig(
  config?: Partial<VideoDayForNightConfig> | null,
): string {
  const sanitized = sanitizeVideoDayForNightConfig(config);
  if (!sanitized.enabled || sanitized.dryWetMix <= 0) {
    return 'Bypass (daylight untouched)';
  }
  const modeLabel = getVideoDayForNightModeLabel(sanitized.mode);
  return `${modeLabel} · ${sanitized.exposureEv.toFixed(1)} EV · Tint ${Math.round(sanitized.moonlightTintStrength)}% · Sky ${Math.round(sanitized.skyDarkenPct)}% · Practical ${Math.round(sanitized.practicalWarmthPct)}% · Mix ${Math.round(sanitized.dryWetMix)}%`;
}
