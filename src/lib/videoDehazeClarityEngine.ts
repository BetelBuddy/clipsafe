/**
 * Pure, deterministic, zero-dependency, deeply frozen Video Dehaze,
 * Atmospheric Clarity & Mist/Fog Removal Engine (Pro-NLE Phase 66).
 *
 * Security & CodeQL guarantees:
 * - Zero runtime dependencies, zero regexes, zero dynamic plain-object `obj[key]` indexing.
 * - Preset lookups use `ReadonlyMap` (`Map.get`), never bracket indexing.
 * - Mode validation uses a strict typed `switch` statement.
 * - Every numeric input is validated with `Number.isFinite` and clamped to safe bounds.
 * - Caller `Uint8ClampedArray` buffers are never mutated and alpha is preserved verbatim.
 * - All exported presets, airlight estimates, and normalized configs are deeply frozen (`Object.freeze`).
 */

export type VideoDehazeClarityMode =
  | 'dark-channel-dehaze'
  | 'aerial-drone-clarity'
  | 'soft-mist-recovery'
  | 'golden-atmospheric-haze';

export type VideoDehazeClarityPresetId =
  | 'aerial-drone-crisp'
  | 'morning-fog-cut'
  | 'window-glare-clear'
  | 'cinematic-soft-mist';

export interface VideoDehazeClarityConfig {
  readonly enabled: boolean;
  readonly mode: VideoDehazeClarityMode;
  /** Dehaze strength (`-100..100`): positive removes haze/fog, negative adds gentle atmospheric mist. */
  readonly dehazeStrength: number;
  /** Bright sky protection (`0..100`) to prevent sky noise/banding amplification. */
  readonly skyProtection: number;
  /** Midtone clarity & black-point restoration (`0..100`). */
  readonly contrastRecovery: number;
  /** Cool-to-warm atmospheric airlight tint balance (`-50..50`). */
  readonly atmosphericTint: number;
  /** Wet/dry blend mix (`0..100`). */
  readonly mix: number;
}

export interface VideoDehazeClarityPreset {
  readonly id: VideoDehazeClarityPresetId;
  readonly label: string;
  readonly description: string;
  readonly config: Readonly<VideoDehazeClarityConfig>;
}

export interface AtmosphericAirlightEstimate {
  /** Estimated atmospheric airlight red component (`0..255`). */
  readonly r: number;
  /** Estimated atmospheric airlight green component (`0..255`). */
  readonly g: number;
  /** Estimated atmospheric airlight blue component (`0..255`). */
  readonly b: number;
  /** Rec.709 luminance of estimated airlight (`0..255`). */
  readonly luminance: number;
  /** Normalized haze veil index (`0..1`) derived from dark-channel floor vs. airlight. */
  readonly hazeIndex: number;
}

export const VIDEO_DEHAZE_MIN_STRENGTH = -100;
export const VIDEO_DEHAZE_MAX_STRENGTH = 100;
export const VIDEO_DEHAZE_MIN_SKY_PROTECTION = 0;
export const VIDEO_DEHAZE_MAX_SKY_PROTECTION = 100;
export const VIDEO_DEHAZE_MIN_CONTRAST_RECOVERY = 0;
export const VIDEO_DEHAZE_MAX_CONTRAST_RECOVERY = 100;
export const VIDEO_DEHAZE_MIN_ATMOSPHERIC_TINT = -50;
export const VIDEO_DEHAZE_MAX_ATMOSPHERIC_TINT = 50;
export const VIDEO_DEHAZE_MIN_MIX = 0;
export const VIDEO_DEHAZE_MAX_MIX = 100;

const DEFAULT_SKY_PROTECTION = 60;
const DEFAULT_CONTRAST_RECOVERY = 40;
const DEFAULT_ATMOSPHERIC_TINT = 0;
const DEFAULT_MIX = 100;

const DEFAULT_AIRLIGHT: Readonly<AtmosphericAirlightEstimate> = Object.freeze({
  r: 224,
  g: 228,
  b: 235,
  luminance: 228,
  hazeIndex: 0,
});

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

function normalizeMode(value: unknown): VideoDehazeClarityMode {
  switch (value) {
    case 'dark-channel-dehaze':
      return 'dark-channel-dehaze';
    case 'aerial-drone-clarity':
      return 'aerial-drone-clarity';
    case 'soft-mist-recovery':
      return 'soft-mist-recovery';
    case 'golden-atmospheric-haze':
      return 'golden-atmospheric-haze';
    default:
      return 'dark-channel-dehaze';
  }
}

function getModeDisplayLabel(mode: VideoDehazeClarityMode): string {
  switch (mode) {
    case 'dark-channel-dehaze':
      return 'Dark-Channel Dehaze';
    case 'aerial-drone-clarity':
      return 'Aerial Drone Clarity';
    case 'soft-mist-recovery':
      return 'Soft Mist Recovery';
    case 'golden-atmospheric-haze':
      return 'Golden Atmospheric Haze';
  }
}

interface ModeProfile {
  readonly omega: number;
  readonly minTransmission: number;
  readonly skyDampingBoost: number;
  readonly contrastGain: number;
  readonly warmBias: number;
}

function getModeProfile(mode: VideoDehazeClarityMode): ModeProfile {
  switch (mode) {
    case 'dark-channel-dehaze':
      return {
        omega: 0.92,
        minTransmission: 0.22,
        skyDampingBoost: 0.68,
        contrastGain: 1.08,
        warmBias: 0,
      };
    case 'aerial-drone-clarity':
      return {
        omega: 0.86,
        minTransmission: 0.26,
        skyDampingBoost: 0.84,
        contrastGain: 1.15,
        warmBias: 0.03,
      };
    case 'soft-mist-recovery':
      return {
        omega: 0.72,
        minTransmission: 0.34,
        skyDampingBoost: 0.62,
        contrastGain: 0.95,
        warmBias: -0.02,
      };
    case 'golden-atmospheric-haze':
      return {
        omega: 0.64,
        minTransmission: 0.38,
        skyDampingBoost: 0.52,
        contrastGain: 0.82,
        warmBias: 0.14,
      };
  }
}

function freezeConfig(
  config: VideoDehazeClarityConfig,
): Readonly<VideoDehazeClarityConfig> {
  return Object.freeze({
    enabled: config.enabled,
    mode: config.mode,
    dehazeStrength: config.dehazeStrength,
    skyProtection: config.skyProtection,
    contrastRecovery: config.contrastRecovery,
    atmosphericTint: config.atmosphericTint,
    mix: config.mix,
  });
}

const BYPASS_VIDEO_DEHAZE_CLARITY_CONFIG: Readonly<VideoDehazeClarityConfig> =
  freezeConfig({
    enabled: false,
    mode: 'dark-channel-dehaze',
    dehazeStrength: 0,
    skyProtection: DEFAULT_SKY_PROTECTION,
    contrastRecovery: 0,
    atmosphericTint: DEFAULT_ATMOSPHERIC_TINT,
    mix: 0,
  });

/**
 * Returns a deeply frozen clean bypass configuration (`enabled: false`, `mix: 0`).
 */
export function createBypassVideoDehazeClarityConfig(): Readonly<VideoDehazeClarityConfig> {
  return BYPASS_VIDEO_DEHAZE_CLARITY_CONFIG;
}

/**
 * Validates and clamps any partial or untrusted input into a deeply frozen `VideoDehazeClarityConfig`.
 */
export function normalizeVideoDehazeClarityConfig(
  input: Partial<VideoDehazeClarityConfig> | null | undefined,
): Readonly<VideoDehazeClarityConfig> {
  if (!input || typeof input !== 'object') {
    return BYPASS_VIDEO_DEHAZE_CLARITY_CONFIG;
  }

  return freezeConfig({
    enabled: Boolean(input.enabled),
    mode: normalizeMode(input.mode),
    dehazeStrength: Math.round(
      clampFinite(
        input.dehazeStrength,
        VIDEO_DEHAZE_MIN_STRENGTH,
        VIDEO_DEHAZE_MAX_STRENGTH,
        0,
      ),
    ),
    skyProtection: Math.round(
      clampFinite(
        input.skyProtection,
        VIDEO_DEHAZE_MIN_SKY_PROTECTION,
        VIDEO_DEHAZE_MAX_SKY_PROTECTION,
        DEFAULT_SKY_PROTECTION,
      ),
    ),
    contrastRecovery: Math.round(
      clampFinite(
        input.contrastRecovery,
        VIDEO_DEHAZE_MIN_CONTRAST_RECOVERY,
        VIDEO_DEHAZE_MAX_CONTRAST_RECOVERY,
        DEFAULT_CONTRAST_RECOVERY,
      ),
    ),
    atmosphericTint: Math.round(
      clampFinite(
        input.atmosphericTint,
        VIDEO_DEHAZE_MIN_ATMOSPHERIC_TINT,
        VIDEO_DEHAZE_MAX_ATMOSPHERIC_TINT,
        DEFAULT_ATMOSPHERIC_TINT,
      ),
    ),
    mix: Math.round(
      clampFinite(
        input.mix,
        VIDEO_DEHAZE_MIN_MIX,
        VIDEO_DEHAZE_MAX_MIX,
        DEFAULT_MIX,
      ),
    ),
  });
}

export const VIDEO_DEHAZE_CLARITY_PRESETS: readonly VideoDehazeClarityPreset[] =
  Object.freeze([
    Object.freeze({
      id: 'aerial-drone-crisp' as const,
      label: 'Aerial Drone Crisp',
      description:
        'Cuts distant horizon haze on aerial drone footage while protecting bright blue sky gradients from banding.',
      config: normalizeVideoDehazeClarityConfig({
        enabled: true,
        mode: 'aerial-drone-clarity',
        dehazeStrength: 62,
        skyProtection: 72,
        contrastRecovery: 48,
        atmosphericTint: 6,
        mix: 100,
      }),
    }),
    Object.freeze({
      id: 'morning-fog-cut' as const,
      label: 'Morning Fog Cut',
      description:
        'Strong dark-channel prior dehazing that pierces dense morning fog and restores deep shadow black points.',
      config: normalizeVideoDehazeClarityConfig({
        enabled: true,
        mode: 'dark-channel-dehaze',
        dehazeStrength: 78,
        skyProtection: 65,
        contrastRecovery: 56,
        atmosphericTint: 4,
        mix: 100,
      }),
    }),
    Object.freeze({
      id: 'window-glare-clear' as const,
      label: 'Window Glare Clear',
      description:
        'Gently lifts milky glass reflections, backlit veiling glare, and soft indoor haze with neutral balance.',
      config: normalizeVideoDehazeClarityConfig({
        enabled: true,
        mode: 'soft-mist-recovery',
        dehazeStrength: 46,
        skyProtection: 50,
        contrastRecovery: 44,
        atmosphericTint: -4,
        mix: 95,
      }),
    }),
    Object.freeze({
      id: 'cinematic-soft-mist' as const,
      label: 'Cinematic Soft Mist',
      description:
        'Adds a gentle golden-hour atmospheric haze veil (negative dehaze) for dreamy backlit cinema mood.',
      config: normalizeVideoDehazeClarityConfig({
        enabled: true,
        mode: 'golden-atmospheric-haze',
        dehazeStrength: -38,
        skyProtection: 40,
        contrastRecovery: 18,
        atmosphericTint: 18,
        mix: 85,
      }),
    }),
  ]);

export const VIDEO_DEHAZE_CLARITY_PRESET_MAP: ReadonlyMap<
  VideoDehazeClarityPresetId,
  VideoDehazeClarityPreset
> = new Map(VIDEO_DEHAZE_CLARITY_PRESETS.map((preset) => [preset.id, preset]));

/**
 * Prototype-safe preset lookup using `ReadonlyMap.get` (never dynamic object indexing).
 */
export function getVideoDehazeClarityPresetById(
  id: string | null | undefined,
): VideoDehazeClarityPreset {
  if (typeof id === 'string') {
    const found = VIDEO_DEHAZE_CLARITY_PRESET_MAP.get(id as VideoDehazeClarityPresetId);
    if (found) {
      return found;
    }
  }
  return VIDEO_DEHAZE_CLARITY_PRESETS[0];
}

/**
 * Deterministically estimates atmospheric airlight RGB and normalized haze index
 * from an RGBA frame buffer using the brightest dark-channel pixels.
 */
export function estimateAtmosphericAirlight(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
): Readonly<AtmosphericAirlightEstimate> {
  const safeW = Number.isFinite(width) ? Math.floor(width) : 0;
  const safeH = Number.isFinite(height) ? Math.floor(height) : 0;
  if (safeW <= 0 || safeH <= 0 || rgba.length < safeW * safeH * 4) {
    return DEFAULT_AIRLIGHT;
  }

  const totalPixels = safeW * safeH;
  const stride = Math.max(1, Math.floor(totalPixels / 4096));

  let maxDark = -1;
  let darkSum = 0;
  let sampleCount = 0;

  for (let p = 0; p < totalPixels; p += stride) {
    const idx = p * 4;
    const r = rgba[idx];
    const g = rgba[idx + 1];
    const b = rgba[idx + 2];
    const dark = Math.min(r, g, b);
    if (dark > maxDark) {
      maxDark = dark;
    }
    darkSum += dark;
    sampleCount += 1;
  }

  if (sampleCount === 0) {
    return DEFAULT_AIRLIGHT;
  }

  // Average the brightest dark-channel pixels (>= 90% of peak dark-channel intensity)
  const airThreshold = Math.max(0, maxDark * 0.9);
  let sumR = 0;
  let sumG = 0;
  let sumB = 0;
  let topCount = 0;

  for (let p = 0; p < totalPixels; p += stride) {
    const idx = p * 4;
    const r = rgba[idx];
    const g = rgba[idx + 1];
    const b = rgba[idx + 2];
    const dark = Math.min(r, g, b);
    if (dark >= airThreshold) {
      sumR += r;
      sumG += g;
      sumB += b;
      topCount += 1;
    }
  }

  const ar = topCount > 0 ? clampByte(sumR / topCount) : DEFAULT_AIRLIGHT.r;
  const ag = topCount > 0 ? clampByte(sumG / topCount) : DEFAULT_AIRLIGHT.g;
  const ab = topCount > 0 ? clampByte(sumB / topCount) : DEFAULT_AIRLIGHT.b;
  const luminance = clampByte(0.2126 * ar + 0.7152 * ag + 0.0722 * ab);

  const avgDark = darkSum / sampleCount;
  const hazeIndex = roundTo(clampUnit(avgDark / Math.max(1, luminance)), 3);

  return Object.freeze({
    r: ar,
    g: ag,
    b: ab,
    luminance,
    hazeIndex,
  });
}

/**
 * Applies deterministic dark-channel dehazing, sky protection, midtone clarity,
 * atmospheric tint balance, or negative-dehaze soft mist to a copy of an RGBA buffer.
 * Caller buffer is never mutated and alpha is preserved verbatim.
 */
export function applyVideoDehazeClarityToRgba(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  config: Partial<VideoDehazeClarityConfig> | null | undefined,
): Uint8ClampedArray {
  const out = new Uint8ClampedArray(rgba);
  const safeW = Number.isFinite(width) ? Math.floor(width) : 0;
  const safeH = Number.isFinite(height) ? Math.floor(height) : 0;
  const pixelCount = safeW * safeH;
  if (safeW <= 0 || safeH <= 0 || rgba.length < pixelCount * 4) {
    return out;
  }

  const cfg = normalizeVideoDehazeClarityConfig(config);
  if (
    !cfg.enabled ||
    cfg.mix <= 0 ||
    (cfg.dehazeStrength === 0 && cfg.contrastRecovery === 0 && cfg.atmosphericTint === 0)
  ) {
    return out;
  }

  const profile = getModeProfile(cfg.mode);
  const airlight = estimateAtmosphericAirlight(rgba, safeW, safeH);

  // Clamp airlight into a physically plausible scattering range so black frames stay stable
  const ar = Math.max(0.55, Math.min(0.98, airlight.r / 255));
  const ag = Math.max(0.55, Math.min(0.98, airlight.g / 255));
  const ab = Math.max(0.55, Math.min(0.98, airlight.b / 255));

  const strengthNorm = cfg.dehazeStrength / 100;
  const skyProtNorm = cfg.skyProtection / 100;
  const contrastNorm = (cfg.contrastRecovery / 100) * profile.contrastGain;
  const tintNorm = cfg.atmosphericTint / 50 + profile.warmBias;
  const mixRatio = cfg.mix / 100;

  for (let i = 0; i < pixelCount; i += 1) {
    const idx = i * 4;
    const r0 = rgba[idx] / 255;
    const g0 = rgba[idx + 1] / 255;
    const b0 = rgba[idx + 2] / 255;
    const a0 = rgba[idx + 3];

    const luma = 0.2126 * r0 + 0.7152 * g0 + 0.0722 * b0;
    const maxC = Math.max(r0, g0, b0);
    const minC = Math.min(r0, g0, b0);
    const sat = maxC > 0 ? (maxC - minC) / maxC : 0;

    // Bright, lower-saturation sky mask to avoid sky banding/noise amplification
    const brightRamp = clampUnit((luma - 0.52) / 0.42);
    const skyMask = brightRamp * (1 - sat * 0.55);
    const skyDamp = skyMask * skyProtNorm * profile.skyDampingBoost;

    let r1 = r0;
    let g1 = g0;
    let b1 = b0;

    if (strengthNorm > 0) {
      const darkNorm = Math.min(r0 / ar, g0 / ag, b0 / ab);
      const effectiveOmega = profile.omega * strengthNorm * (1 - skyDamp);
      const transmission = Math.max(
        profile.minTransmission,
        1 - effectiveOmega * darkNorm,
      );

      r1 = (r0 - ar) / transmission + ar;
      g1 = (g0 - ag) / transmission + ag;
      b1 = (b0 - ab) / transmission + ab;
    } else if (strengthNorm < 0) {
      const mistAmount = clampUnit(Math.abs(strengthNorm) * 0.58 * (1 - skyDamp * 0.35));
      const veilR = clampUnit(ar + Math.max(0, tintNorm) * 0.12);
      const veilG = clampUnit(ag + Math.max(0, tintNorm) * 0.05);
      const veilB = clampUnit(ab - Math.max(0, tintNorm) * 0.14);

      r1 = r0 * (1 - mistAmount) + veilR * mistAmount;
      g1 = g0 * (1 - mistAmount) + veilG * mistAmount;
      b1 = b0 * (1 - mistAmount) + veilB * mistAmount;
    }

    // Midtone clarity & subtle black-point restoration
    if (contrastNorm > 0) {
      const clarityAmt = contrastNorm * 0.32 * (1 - skyDamp * 0.65);
      const rMid = r1 - 0.5;
      const gMid = g1 - 0.5;
      const bMid = b1 - 0.5;
      r1 = 0.5 + rMid * (1 + clarityAmt);
      g1 = 0.5 + gMid * (1 + clarityAmt);
      b1 = 0.5 + bMid * (1 + clarityAmt);
    }

    // Cool-to-warm atmospheric tint balance
    if (tintNorm !== 0) {
      const tintAmt = tintNorm * 0.065;
      r1 += tintAmt;
      g1 += tintAmt * 0.18;
      b1 -= tintAmt;
    }

    const finalR = r0 + (clampUnit(r1) - r0) * mixRatio;
    const finalG = g0 + (clampUnit(g1) - g0) * mixRatio;
    const finalB = b0 + (clampUnit(b1) - b0) * mixRatio;

    out[idx] = clampByte(finalR * 255);
    out[idx + 1] = clampByte(finalG * 255);
    out[idx + 2] = clampByte(finalB * 255);
    out[idx + 3] = a0;
  }

  return out;
}

/**
 * Formats a concise human-readable status string for UI readouts and aria-live announcements.
 */
export function summarizeVideoDehazeClarityConfig(
  config: Partial<VideoDehazeClarityConfig> | null | undefined,
): string {
  const cfg = normalizeVideoDehazeClarityConfig(config);
  if (!cfg.enabled || cfg.mix <= 0) {
    return 'Dehaze & Clarity · Bypass (0% mix)';
  }

  const modeLabel = getModeDisplayLabel(cfg.mode);
  const strengthText =
    cfg.dehazeStrength > 0 ? `+${cfg.dehazeStrength}%` : `${cfg.dehazeStrength}%`;
  return `${modeLabel} · Dehaze ${strengthText} · Sky ${cfg.skyProtection}% · Clarity ${cfg.contrastRecovery}% · Mix ${cfg.mix}%`;
}
