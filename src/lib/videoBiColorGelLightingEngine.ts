/**
 * Pro-NLE Phase 142 — Pure Zero-Dep Video Optical Bi-Color Gel,
 * Split-Key Cinema Lighting & Color-Contrast Engine
 *
 * Pure TypeScript, zero external dependencies, deterministic (zero Math.random()),
 * deeply frozen constants/presets/outputs/telemetry, prototype-safe ReadonlyMap lookups,
 * strict Number.isFinite clamping, switch-validated operating modes, verbatim alpha
 * preservation, soft shoulder highlight protection (<= 255), and exact bit-identical
 * non-mutating bypass.
 */

export const VIDEO_BICOLOR_GEL_LIGHTING_MODES = Object.freeze([
  'split-key-rim',
  'neon-cyber-duotone',
  'warm-key-cool-fill',
  'cinematic-cross-gel',
] as const);

export type VideoBiColorGelLightingMode = (typeof VIDEO_BICOLOR_GEL_LIGHTING_MODES)[number];

export type VideoBiColorGelLightingPresetId =
  | 'blade-teal-amber-key'
  | 'neon-magenta-cyan-rim'
  | 'tungsten-daylight-cross'
  | 'soft-editorial-duotone';

export interface VideoBiColorGelLightingConfig {
  readonly enabled: boolean;
  readonly mode: VideoBiColorGelLightingMode;
  /** Spatial directional split angle across the frame in degrees (0–360°). */
  readonly splitAngleDeg: number;
  /** Split crossover feather / transition softness (5–100%). */
  readonly splitFeather: number;
  /** Key gel hue angle on the chromatic wheel (0–360°). */
  readonly keyHueDeg: number;
  /** Key gel chromatic saturation (0–100%). */
  readonly keySaturation: number;
  /** Key gel optical illumination intensity (0–100%). */
  readonly keyIntensity: number;
  /** Fill gel hue angle on the chromatic wheel (0–360°). */
  readonly fillHueDeg: number;
  /** Fill gel chromatic saturation (0–100%). */
  readonly fillSaturation: number;
  /** Fill gel optical illumination intensity (0–100%). */
  readonly fillIntensity: number;
  /** Highlight & deep-black luma falloff protection with soft shoulder roll-off (0–100%). */
  readonly highlightProtection: number;
  /** Parallel dry/wet mix (0–100%). */
  readonly mix: number;
}

export interface VideoBiColorGelLightingPreset {
  readonly id: VideoBiColorGelLightingPresetId;
  readonly label: string;
  readonly description: string;
  readonly config: VideoBiColorGelLightingConfig;
}

export interface VideoBiColorGelLightingTelemetry {
  readonly bypassed: boolean;
  /** Shortest angular chromatic contrast separation between Key & Fill gels (0–180°). */
  readonly colorContrastDeg: number;
  /** Key-to-Fill optical contrast ratio in dB (-18 to +18 dB). */
  readonly keyToFillRatioDb: number;
  /** Effective spatial crossover feathering percentage (0–100%). */
  readonly crossoverSoftnessPct: number;
  /** Active highlight & deep-shadow luma protection percentage (0–100%). */
  readonly highlightGuardPct: number;
  /** Combined mix-weighted optical gel drive percentage (0–100%). */
  readonly effectiveGelDrivePct: number;
}

export const VIDEO_BICOLOR_GEL_LIGHTING_BOUNDS = Object.freeze({
  splitAngleDeg: Object.freeze({ min: 0, max: 360, default: 35 }),
  splitFeather: Object.freeze({ min: 5, max: 100, default: 45 }),
  keyHueDeg: Object.freeze({ min: 0, max: 360, default: 34 }),
  keySaturation: Object.freeze({ min: 0, max: 100, default: 75 }),
  keyIntensity: Object.freeze({ min: 0, max: 100, default: 0 }),
  fillHueDeg: Object.freeze({ min: 0, max: 360, default: 196 }),
  fillSaturation: Object.freeze({ min: 0, max: 100, default: 72 }),
  fillIntensity: Object.freeze({ min: 0, max: 100, default: 0 }),
  highlightProtection: Object.freeze({ min: 0, max: 100, default: 60 }),
  mix: Object.freeze({ min: 0, max: 100, default: 0 }),
});

function clampFinite(value: unknown, min: number, max: number, fallback: number): number {
  const num = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(num)) return fallback;
  if (num < min) return min;
  if (num > max) return max;
  return num;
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

function smoothstep(edge0: number, edge1: number, x: number): number {
  if (edge1 <= edge0) return x >= edge1 ? 1 : 0;
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/**
 * Pure HSV-to-RGB tint converter for gel spectral transmission (s in [0,1], v = 1).
 * Returns normalized RGB components in [0, 1].
 */
function hueSaturationToRgb(hueDeg: number, satNorm: number): readonly [number, number, number] {
  const h = ((hueDeg % 360) + 360) % 360;
  const s = Math.max(0, Math.min(1, satNorm));
  const c = s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = 1 - c;

  let r = 0;
  let g = 0;
  let b = 0;
  if (h < 60) {
    r = c;
    g = x;
    b = 0;
  } else if (h < 120) {
    r = x;
    g = c;
    b = 0;
  } else if (h < 180) {
    r = 0;
    g = c;
    b = x;
  } else if (h < 240) {
    r = 0;
    g = x;
    b = c;
  } else if (h < 300) {
    r = x;
    g = 0;
    b = c;
  } else {
    r = c;
    g = 0;
    b = x;
  }

  return [r + m, g + m, b + m];
}

/**
 * Soft Reinhard-style highlight shoulder roll-off ensuring smooth headroom <= 1.0 (<= 255).
 */
function softShoulder(channel: number, protection: number): number {
  if (channel <= 0) return 0;
  const knee = 0.72 - protection * 0.14; // 0.72 down to 0.58
  if (channel <= knee) return channel;
  const excess = channel - knee;
  const headroom = 1 - knee;
  const compressed = knee + (headroom * excess) / (headroom + excess * (1 + protection * 0.85));
  return Math.min(1, compressed);
}

export function sanitizeVideoBiColorGelLightingMode(mode: unknown): VideoBiColorGelLightingMode {
  switch (mode) {
    case 'split-key-rim':
    case 'neon-cyber-duotone':
    case 'warm-key-cool-fill':
    case 'cinematic-cross-gel':
      return mode;
    default:
      return 'split-key-rim';
  }
}

export function getVideoBiColorGelLightingModeLabel(mode: VideoBiColorGelLightingMode): string {
  switch (mode) {
    case 'split-key-rim':
      return 'Split-Key Rim';
    case 'neon-cyber-duotone':
      return 'Neon Cyber Duotone';
    case 'warm-key-cool-fill':
      return 'Warm Key / Cool Fill';
    case 'cinematic-cross-gel':
      return 'Cinematic Cross-Gel';
  }
}

export function createBypassVideoBiColorGelLightingConfig(): VideoBiColorGelLightingConfig {
  return Object.freeze({
    enabled: false,
    mode: 'split-key-rim' as const,
    splitAngleDeg: VIDEO_BICOLOR_GEL_LIGHTING_BOUNDS.splitAngleDeg.default,
    splitFeather: VIDEO_BICOLOR_GEL_LIGHTING_BOUNDS.splitFeather.default,
    keyHueDeg: VIDEO_BICOLOR_GEL_LIGHTING_BOUNDS.keyHueDeg.default,
    keySaturation: VIDEO_BICOLOR_GEL_LIGHTING_BOUNDS.keySaturation.default,
    keyIntensity: VIDEO_BICOLOR_GEL_LIGHTING_BOUNDS.keyIntensity.default,
    fillHueDeg: VIDEO_BICOLOR_GEL_LIGHTING_BOUNDS.fillHueDeg.default,
    fillSaturation: VIDEO_BICOLOR_GEL_LIGHTING_BOUNDS.fillSaturation.default,
    fillIntensity: VIDEO_BICOLOR_GEL_LIGHTING_BOUNDS.fillIntensity.default,
    highlightProtection: VIDEO_BICOLOR_GEL_LIGHTING_BOUNDS.highlightProtection.default,
    mix: VIDEO_BICOLOR_GEL_LIGHTING_BOUNDS.mix.default,
  });
}

export function sanitizeVideoBiColorGelLightingConfig(
  input?: Partial<VideoBiColorGelLightingConfig> | null,
): VideoBiColorGelLightingConfig {
  const src = input ?? {};
  return Object.freeze({
    enabled: Boolean(src.enabled),
    mode: sanitizeVideoBiColorGelLightingMode(src.mode),
    splitAngleDeg: clampFinite(
      src.splitAngleDeg,
      VIDEO_BICOLOR_GEL_LIGHTING_BOUNDS.splitAngleDeg.min,
      VIDEO_BICOLOR_GEL_LIGHTING_BOUNDS.splitAngleDeg.max,
      VIDEO_BICOLOR_GEL_LIGHTING_BOUNDS.splitAngleDeg.default,
    ),
    splitFeather: clampFinite(
      src.splitFeather,
      VIDEO_BICOLOR_GEL_LIGHTING_BOUNDS.splitFeather.min,
      VIDEO_BICOLOR_GEL_LIGHTING_BOUNDS.splitFeather.max,
      VIDEO_BICOLOR_GEL_LIGHTING_BOUNDS.splitFeather.default,
    ),
    keyHueDeg: clampFinite(
      src.keyHueDeg,
      VIDEO_BICOLOR_GEL_LIGHTING_BOUNDS.keyHueDeg.min,
      VIDEO_BICOLOR_GEL_LIGHTING_BOUNDS.keyHueDeg.max,
      VIDEO_BICOLOR_GEL_LIGHTING_BOUNDS.keyHueDeg.default,
    ),
    keySaturation: clampFinite(
      src.keySaturation,
      VIDEO_BICOLOR_GEL_LIGHTING_BOUNDS.keySaturation.min,
      VIDEO_BICOLOR_GEL_LIGHTING_BOUNDS.keySaturation.max,
      VIDEO_BICOLOR_GEL_LIGHTING_BOUNDS.keySaturation.default,
    ),
    keyIntensity: clampFinite(
      src.keyIntensity,
      VIDEO_BICOLOR_GEL_LIGHTING_BOUNDS.keyIntensity.min,
      VIDEO_BICOLOR_GEL_LIGHTING_BOUNDS.keyIntensity.max,
      VIDEO_BICOLOR_GEL_LIGHTING_BOUNDS.keyIntensity.default,
    ),
    fillHueDeg: clampFinite(
      src.fillHueDeg,
      VIDEO_BICOLOR_GEL_LIGHTING_BOUNDS.fillHueDeg.min,
      VIDEO_BICOLOR_GEL_LIGHTING_BOUNDS.fillHueDeg.max,
      VIDEO_BICOLOR_GEL_LIGHTING_BOUNDS.fillHueDeg.default,
    ),
    fillSaturation: clampFinite(
      src.fillSaturation,
      VIDEO_BICOLOR_GEL_LIGHTING_BOUNDS.fillSaturation.min,
      VIDEO_BICOLOR_GEL_LIGHTING_BOUNDS.fillSaturation.max,
      VIDEO_BICOLOR_GEL_LIGHTING_BOUNDS.fillSaturation.default,
    ),
    fillIntensity: clampFinite(
      src.fillIntensity,
      VIDEO_BICOLOR_GEL_LIGHTING_BOUNDS.fillIntensity.min,
      VIDEO_BICOLOR_GEL_LIGHTING_BOUNDS.fillIntensity.max,
      VIDEO_BICOLOR_GEL_LIGHTING_BOUNDS.fillIntensity.default,
    ),
    highlightProtection: clampFinite(
      src.highlightProtection,
      VIDEO_BICOLOR_GEL_LIGHTING_BOUNDS.highlightProtection.min,
      VIDEO_BICOLOR_GEL_LIGHTING_BOUNDS.highlightProtection.max,
      VIDEO_BICOLOR_GEL_LIGHTING_BOUNDS.highlightProtection.default,
    ),
    mix: clampFinite(
      src.mix,
      VIDEO_BICOLOR_GEL_LIGHTING_BOUNDS.mix.min,
      VIDEO_BICOLOR_GEL_LIGHTING_BOUNDS.mix.max,
      VIDEO_BICOLOR_GEL_LIGHTING_BOUNDS.mix.default,
    ),
  });
}

export function isVideoBiColorGelLightingBypassed(
  input?: Partial<VideoBiColorGelLightingConfig> | null,
): boolean {
  const cfg = sanitizeVideoBiColorGelLightingConfig(input);
  if (!cfg.enabled || cfg.mix <= 0) return true;
  return cfg.keyIntensity <= 0 && cfg.fillIntensity <= 0;
}

export const VIDEO_BICOLOR_GEL_LIGHTING_PRESETS: readonly VideoBiColorGelLightingPreset[] =
  Object.freeze([
    Object.freeze({
      id: 'blade-teal-amber-key' as const,
      label: 'Blade Teal & Amber Key',
      description:
        'Anamorphic sci-fi split-key rim lighting pairing 32° sodium amber key light with 192° cyan-teal shadow fill and protected highlight roll-off.',
      config: Object.freeze({
        enabled: true,
        mode: 'split-key-rim' as const,
        splitAngleDeg: 35,
        splitFeather: 42,
        keyHueDeg: 32,
        keySaturation: 84,
        keyIntensity: 76,
        fillHueDeg: 192,
        fillSaturation: 80,
        fillIntensity: 68,
        highlightProtection: 65,
        mix: 92,
      }),
    }),
    Object.freeze({
      id: 'neon-magenta-cyan-rim' as const,
      label: 'Neon Magenta & Cyan Rim',
      description:
        'High-contrast cyberpunk neon duotone gel rig opposing 318° hot magenta key light against 186° electric cyan rim fill for night exteriors and music videos.',
      config: Object.freeze({
        enabled: true,
        mode: 'neon-cyber-duotone' as const,
        splitAngleDeg: 145,
        splitFeather: 36,
        keyHueDeg: 318,
        keySaturation: 92,
        keyIntensity: 82,
        fillHueDeg: 186,
        fillSaturation: 88,
        fillIntensity: 78,
        highlightProtection: 52,
        mix: 90,
      }),
    }),
    Object.freeze({
      id: 'tungsten-daylight-cross' as const,
      label: 'Tungsten & Daylight Cross',
      description:
        'Classic 3200K CTO tungsten key crossed with 5600K CTB daylight fill for narrative interview separation and balanced skin-tone highlight roll-off.',
      config: Object.freeze({
        enabled: true,
        mode: 'cinematic-cross-gel' as const,
        splitAngleDeg: 25,
        splitFeather: 55,
        keyHueDeg: 38,
        keySaturation: 68,
        keyIntensity: 64,
        fillHueDeg: 214,
        fillSaturation: 66,
        fillIntensity: 58,
        highlightProtection: 72,
        mix: 88,
      }),
    }),
    Object.freeze({
      id: 'soft-editorial-duotone' as const,
      label: 'Soft Editorial Duotone',
      description:
        'Gentle warm peach key and cool ice-slate shadow fill with wide 68% crossover feathering for fashion lookbooks, portraits, and commercial beauty.',
      config: Object.freeze({
        enabled: true,
        mode: 'warm-key-cool-fill' as const,
        splitAngleDeg: 65,
        splitFeather: 68,
        keyHueDeg: 24,
        keySaturation: 58,
        keyIntensity: 54,
        fillHueDeg: 204,
        fillSaturation: 54,
        fillIntensity: 48,
        highlightProtection: 78,
        mix: 85,
      }),
    }),
  ]);

export const VIDEO_BICOLOR_GEL_LIGHTING_PRESET_MAP: ReadonlyMap<
  string,
  VideoBiColorGelLightingPreset
> = new Map(VIDEO_BICOLOR_GEL_LIGHTING_PRESETS.map((preset) => [preset.id, preset]));

export function getVideoBiColorGelLightingPresetById(
  presetId: string,
): VideoBiColorGelLightingPreset | null {
  if (typeof presetId !== 'string' || presetId.length === 0) return null;
  return VIDEO_BICOLOR_GEL_LIGHTING_PRESET_MAP.get(presetId) ?? null;
}

/**
 * Pure non-mutating RGBA pixel processor for Optical Bi-Color Gel & Split-Key Cinema Lighting.
 * - Preserves alpha channel verbatim.
 * - Protects deep blacks and natural skin/specular highlights via soft shoulder roll-off (<= 255).
 * - Returns an exact bit-identical copy when bypassed (!enabled || mix <= 0).
 */
export function processVideoBiColorGelLightingRgba(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  input?: Partial<VideoBiColorGelLightingConfig> | null,
): Uint8ClampedArray {
  const out = new Uint8ClampedArray(rgba);
  if (rgba.length < 4 || width <= 0 || height <= 0) {
    return out;
  }

  const cfg = sanitizeVideoBiColorGelLightingConfig(input);
  if (isVideoBiColorGelLightingBypassed(cfg)) {
    return out;
  }

  const pixelCount = Math.min(Math.floor(rgba.length / 4), Math.floor(width) * Math.floor(height));
  if (pixelCount <= 0) return out;

  const angleRad = (cfg.splitAngleDeg * Math.PI) / 180;
  const dirX = Math.cos(angleRad);
  const dirY = Math.sin(angleRad);
  // Feather half-width in normalized frame coordinates [-0.5, +0.5]
  const featherSpan = 0.04 + (cfg.splitFeather / 100) * 0.66;

  const keyInt = cfg.keyIntensity / 100;
  const fillInt = cfg.fillIntensity / 100;
  const protect = cfg.highlightProtection / 100;
  const mixNorm = cfg.mix / 100;

  const [keyR, keyG, keyB] = hueSaturationToRgb(cfg.keyHueDeg, cfg.keySaturation / 100);
  const [fillR, fillG, fillB] = hueSaturationToRgb(cfg.fillHueDeg, cfg.fillSaturation / 100);

  // Mode-specific optical gain and luminance bias coefficients (switch-validated)
  let keyLumaBias = 0.25;
  let fillLumaBias = 0.2;
  let additiveRimBoost = 0.16;
  let crossBleed = 0.0;
  let contrastLift = 0.06;

  switch (cfg.mode) {
    case 'split-key-rim':
      keyLumaBias = 0.35;
      fillLumaBias = 0.25;
      additiveRimBoost = 0.24;
      crossBleed = 0.04;
      contrastLift = 0.08;
      break;
    case 'neon-cyber-duotone':
      keyLumaBias = 0.18;
      fillLumaBias = 0.18;
      additiveRimBoost = 0.32;
      crossBleed = 0.02;
      contrastLift = 0.12;
      break;
    case 'warm-key-cool-fill':
      keyLumaBias = 0.45;
      fillLumaBias = 0.45;
      additiveRimBoost = 0.12;
      crossBleed = 0.12;
      contrastLift = 0.04;
      break;
    case 'cinematic-cross-gel':
      keyLumaBias = 0.28;
      fillLumaBias = 0.28;
      additiveRimBoost = 0.18;
      crossBleed = 0.18;
      contrastLift = 0.06;
      break;
  }

  const wInt = Math.floor(width);
  const hInt = Math.floor(height);

  for (let p = 0; p < pixelCount; p++) {
    const idx = p * 4;
    const x = p % wInt;
    const y = (p - x) / wInt;

    const r0 = rgba[idx] / 255;
    const g0 = rgba[idx + 1] / 255;
    const b0 = rgba[idx + 2] / 255;

    // Rec.709 luminance
    const luma = 0.2126 * r0 + 0.7152 * g0 + 0.0722 * b0;

    // Deep-black protection (prevents milky blacks) and highlight shoulder falloff
    const shadowGuard = smoothstep(0.015, 0.14 + protect * 0.08, luma);
    const highlightGuard = 1 - protect * 0.68 * smoothstep(0.58, 0.96, luma);
    const lumaEnvelope = shadowGuard * highlightGuard;

    // Spatial directional split projection across the frame
    const nx = (x + 0.5) / wInt - 0.5;
    const ny = (y + 0.5) / hInt - 0.5;
    const proj = nx * dirX + ny * dirY;
    const rawSplit = smoothstep(-featherSpan, featherSpan, proj);

    // Apply cross-bleed for cross-gel/editorial modes and luma-weighted separation
    const keySpatial = rawSplit * (1 - crossBleed) + crossBleed * 0.5;
    const fillSpatial = (1 - rawSplit) * (1 - crossBleed) + crossBleed * 0.5;

    const keyLumaWeight = 1 - keyLumaBias + keyLumaBias * smoothstep(0.2, 0.85, luma);
    const fillLumaWeight = 1 - fillLumaBias + fillLumaBias * (1 - smoothstep(0.15, 0.8, luma));

    const keyDrive = keySpatial * keyInt * keyLumaWeight * lumaEnvelope;
    const fillDrive = fillSpatial * fillInt * fillLumaWeight * lumaEnvelope;

    // Multiplicative optical gel transmission + subtle additive practical rim sheen
    const keyMultR = 1 + (keyR - 0.5) * keyDrive * 1.15;
    const keyMultG = 1 + (keyG - 0.5) * keyDrive * 1.15;
    const keyMultB = 1 + (keyB - 0.5) * keyDrive * 1.15;

    const fillMultR = 1 + (fillR - 0.5) * fillDrive * 1.15;
    const fillMultG = 1 + (fillG - 0.5) * fillDrive * 1.15;
    const fillMultB = 1 + (fillB - 0.5) * fillDrive * 1.15;

    // Additive practical light wash weighted by luminance (realistic optical scatter)
    const rimScatter = additiveRimBoost * (0.35 + 0.65 * luma);
    const addR = (keyR * keyDrive + fillR * fillDrive) * rimScatter;
    const addG = (keyG * keyDrive + fillG * fillDrive) * rimScatter;
    const addB = (keyB * keyDrive + fillB * fillDrive) * rimScatter;

    let wetR = r0 * keyMultR * fillMultR + addR;
    let wetG = g0 * keyMultG * fillMultG + addG;
    let wetB = b0 * keyMultB * fillMultB + addB;

    // Subtle S-curve cinema micro-contrast anchored at mid-grey 0.5
    if (contrastLift > 0) {
      const lift = contrastLift * (keyDrive + fillDrive);
      wetR += (wetR - 0.5) * lift;
      wetG += (wetG - 0.5) * lift;
      wetB += (wetB - 0.5) * lift;
    }

    // Soft shoulder roll-off protects natural highlights <= 1.0 (<= 255)
    wetR = softShoulder(wetR, protect);
    wetG = softShoulder(wetG, protect);
    wetB = softShoulder(wetB, protect);

    // Parallel dry/wet mix
    const finalR = r0 + (wetR - r0) * mixNorm;
    const finalG = g0 + (wetG - g0) * mixNorm;
    const finalB = b0 + (wetB - b0) * mixNorm;

    out[idx] = clampByte(finalR * 255);
    out[idx + 1] = clampByte(finalG * 255);
    out[idx + 2] = clampByte(finalB * 255);
    // Preserve alpha verbatim
    out[idx + 3] = rgba[idx + 3];
  }

  return out;
}

/**
 * Pure deterministic deeply frozen telemetry analyzer for live HUD badges.
 */
export function analyzeVideoBiColorGelLightingTelemetry(
  input?: Partial<VideoBiColorGelLightingConfig> | null,
): VideoBiColorGelLightingTelemetry {
  const cfg = sanitizeVideoBiColorGelLightingConfig(input);
  if (isVideoBiColorGelLightingBypassed(cfg)) {
    return Object.freeze({
      bypassed: true,
      colorContrastDeg: 0,
      keyToFillRatioDb: 0,
      crossoverSoftnessPct: 0,
      highlightGuardPct: 0,
      effectiveGelDrivePct: 0,
    });
  }

  const rawDiff = Math.abs(cfg.keyHueDeg - cfg.fillHueDeg) % 360;
  const colorContrastDeg = roundTo(rawDiff > 180 ? 360 - rawDiff : rawDiff, 1);

  const keyPower = Math.max(1, cfg.keyIntensity * (0.4 + 0.6 * (cfg.keySaturation / 100)));
  const fillPower = Math.max(1, cfg.fillIntensity * (0.4 + 0.6 * (cfg.fillSaturation / 100)));
  const keyToFillRatioDb = roundTo(
    Math.max(-18, Math.min(18, 10 * Math.log10(keyPower / fillPower))),
    2,
  );

  const mixNorm = cfg.mix / 100;
  const avgDrive = ((cfg.keyIntensity + cfg.fillIntensity) / 2) * mixNorm;

  return Object.freeze({
    bypassed: false,
    colorContrastDeg,
    keyToFillRatioDb,
    crossoverSoftnessPct: roundTo(cfg.splitFeather, 1),
    highlightGuardPct: roundTo(cfg.highlightProtection, 1),
    effectiveGelDrivePct: roundTo(avgDrive, 1),
  });
}

/**
 * Bounded numeric FFmpeg filtergraph builder for offline export parity.
 * Returns 'null' on bypass; never emits NaN, Infinity, or unescaped user strings.
 */
export function buildVideoBiColorGelLightingFiltergraph(
  input?: Partial<VideoBiColorGelLightingConfig> | null,
): string {
  const cfg = sanitizeVideoBiColorGelLightingConfig(input);
  if (isVideoBiColorGelLightingBypassed(cfg)) {
    return 'null';
  }

  const mixNorm = cfg.mix / 100;
  const keyDrive = (cfg.keyIntensity / 100) * mixNorm * 0.42;
  const fillDrive = (cfg.fillIntensity / 100) * mixNorm * 0.38;

  const [keyR, keyG, keyB] = hueSaturationToRgb(cfg.keyHueDeg, cfg.keySaturation / 100);
  const [fillR, fillG, fillB] = hueSaturationToRgb(cfg.fillHueDeg, cfg.fillSaturation / 100);

  const clampBal = (v: number): string =>
    Math.max(-0.5, Math.min(0.5, v)).toFixed(3);

  // Shadows bias toward Fill gel, Highlights bias toward Key gel, Midtones blend both
  const rs = clampBal((fillR - 0.5) * fillDrive * 1.4);
  const gs = clampBal((fillG - 0.5) * fillDrive * 1.4);
  const bs = clampBal((fillB - 0.5) * fillDrive * 1.4);

  const rm = clampBal(((keyR - 0.5) * keyDrive + (fillR - 0.5) * fillDrive) * 0.85);
  const gm = clampBal(((keyG - 0.5) * keyDrive + (fillG - 0.5) * fillDrive) * 0.85);
  const bm = clampBal(((keyB - 0.5) * keyDrive + (fillB - 0.5) * fillDrive) * 0.85);

  const highlightScale = 1.25 - (cfg.highlightProtection / 100) * 0.45;
  const rh = clampBal((keyR - 0.5) * keyDrive * highlightScale);
  const gh = clampBal((keyG - 0.5) * keyDrive * highlightScale);
  const bh = clampBal((keyB - 0.5) * keyDrive * highlightScale);

  const satBoost = Math.max(
    0.85,
    Math.min(1.38, 1 + ((cfg.keySaturation + cfg.fillSaturation) / 200) * mixNorm * 0.24),
  ).toFixed(3);

  const modeContrastBonus = cfg.mode === 'neon-cyber-duotone' ? 0.1 : 0.05;
  const contrast = Math.max(
    0.92,
    Math.min(1.22, 1 + modeContrastBonus * mixNorm),
  ).toFixed(3);

  return `colorbalance=rs=${rs}:gs=${gs}:bs=${bs}:rm=${rm}:gm=${gm}:bm=${bm}:rh=${rh}:gh=${gh}:bh=${bh},eq=contrast=${contrast}:saturation=${satBoost}`;
}

export function summarizeVideoBiColorGelLightingConfig(
  input?: Partial<VideoBiColorGelLightingConfig> | null,
): string {
  const cfg = sanitizeVideoBiColorGelLightingConfig(input);
  if (isVideoBiColorGelLightingBypassed(cfg)) {
    return 'Bypass (bi-color gel lighting off)';
  }
  const modeLabel = getVideoBiColorGelLightingModeLabel(cfg.mode);
  return `${modeLabel} · ${Math.round(cfg.splitAngleDeg)}° · Key ${Math.round(cfg.keyHueDeg)}°/${Math.round(cfg.keyIntensity)}% · Fill ${Math.round(cfg.fillHueDeg)}°/${Math.round(cfg.fillIntensity)}% · Mix ${Math.round(cfg.mix)}%`;
}
