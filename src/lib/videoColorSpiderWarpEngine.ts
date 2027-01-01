/**
 * Pro-NLE Phase 100 (Centennial Milestone) — Pure Zero-Dep Video 3D Spherical Color Warp,
 * Vector Hue-Angle Spider & Gamut-Safe Secondary Color Remapper Engine
 *
 * Pure TypeScript, deterministic, deeply frozen, zero external dependencies, CodeQL-clean:
 * - Zero Math.random()
 * - Zero dynamic plain-object indexing
 * - Zero eval / Function / ReDoS regexes
 * - Switch-validated warp modes & prototype-safe ReadonlyMap preset lookup
 * - Smooth 6-vector (R/Y/G/C/B/M) circular raised-cosine angular spider-web hue warping across 0°/360°
 * - Warm/cyan radial saturation scaling, Rec.709 skin-tone hue-angle protection (~15°–45°),
 *   and soft Rec.709 gamut compression to prevent neon clipping
 * - Exact bit-identical non-mutating bypass & verbatim alpha channel preservation
 */

export type VideoColorSpiderWarpMode =
  | 'six-vector-spider'
  | 'teal-orange-cinema'
  | 'skin-safe-pastel-warp'
  | 'gamut-compressed-vivid';

export type VideoColorSpiderWarpPresetId =
  | 'hollywood-teal-orange-warp'
  | 'editorial-skin-guard-spider'
  | 'six-axis-broadcast-vector'
  | 'gamut-safe-vivid-cinema';

export interface VideoColorSpiderWarpConfig {
  readonly enabled: boolean;
  readonly mode: VideoColorSpiderWarpMode;
  /** Red vector hue-angle shift in degrees (-30..30). */
  readonly redShiftDeg: number;
  /** Green vector hue-angle shift in degrees (-30..30). */
  readonly greenShiftDeg: number;
  /** Blue vector hue-angle shift in degrees (-30..30). */
  readonly blueShiftDeg: number;
  /** Cyan/cool radial saturation scale (0.2..1.8). */
  readonly cyanSatScale: number;
  /** Warm/orange radial saturation scale (0.2..1.8). */
  readonly warmSatScale: number;
  /** Rec.709 skin-tone hue-angle protection strength (0..100%). */
  readonly skinProtect: number;
  /** Soft Rec.709 gamut compression strength to prevent neon clipping (0..100%). */
  readonly gamutCompression: number;
  /** Wet/dry blend in percent (0..100%). */
  readonly mix: number;
}

export interface VideoColorSpiderWarpPreset {
  readonly id: VideoColorSpiderWarpPresetId;
  readonly label: string;
  readonly description: string;
  readonly config: VideoColorSpiderWarpConfig;
}

export interface VideoColorSpiderWarpTelemetry {
  readonly bypassed: boolean;
  readonly mode: VideoColorSpiderWarpMode;
  /** Mean absolute hue warp angle in degrees (0..35). */
  readonly meanHueWarpDeg: number;
  /** Effective Rec.709 gamut compression percentage (0..100). */
  readonly gamutCompressionPct: number;
  /** Effective Rec.709 skin-tone protection percentage (0..100). */
  readonly skinProtectionPct: number;
  /** Signed mean saturation delta in percentage points (-100..100). */
  readonly saturationDeltaPct: number;
  /** Count of active non-neutral spider vectors among R/Y/G/C/B/M (0..6). */
  readonly activeVectorCount: number;
}

export const VIDEO_COLOR_SPIDER_WARP_LIMITS = Object.freeze({
  redShiftDegMin: -30,
  redShiftDegMax: 30,
  greenShiftDegMin: -30,
  greenShiftDegMax: 30,
  blueShiftDegMin: -30,
  blueShiftDegMax: 30,
  cyanSatScaleMin: 0.2,
  cyanSatScaleMax: 1.8,
  warmSatScaleMin: 0.2,
  warmSatScaleMax: 1.8,
  skinProtectMin: 0,
  skinProtectMax: 100,
  gamutCompressionMin: 0,
  gamutCompressionMax: 100,
  mixMin: 0,
  mixMax: 100,
});

export const DEFAULT_VIDEO_COLOR_SPIDER_WARP_CONFIG: VideoColorSpiderWarpConfig = Object.freeze({
  enabled: false,
  mode: 'six-vector-spider',
  redShiftDeg: 0,
  greenShiftDeg: 0,
  blueShiftDeg: 0,
  cyanSatScale: 1,
  warmSatScale: 1,
  skinProtect: 50,
  gamutCompression: 25,
  mix: 0,
});

export function createBypassVideoColorSpiderWarpConfig(): VideoColorSpiderWarpConfig {
  return DEFAULT_VIDEO_COLOR_SPIDER_WARP_CONFIG;
}

export function normalizeVideoColorSpiderWarpMode(
  raw: unknown,
  fallback: VideoColorSpiderWarpMode = DEFAULT_VIDEO_COLOR_SPIDER_WARP_CONFIG.mode,
): VideoColorSpiderWarpMode {
  switch (raw) {
    case 'six-vector-spider':
    case 'teal-orange-cinema':
    case 'skin-safe-pastel-warp':
    case 'gamut-compressed-vivid':
      return raw;
    default:
      return fallback;
  }
}

export function getVideoColorSpiderWarpModeLabel(mode: VideoColorSpiderWarpMode): string {
  switch (mode) {
    case 'six-vector-spider':
      return '6-Vector Spider';
    case 'teal-orange-cinema':
      return 'Teal-Orange Cinema';
    case 'skin-safe-pastel-warp':
      return 'Skin-Safe Pastel Warp';
    case 'gamut-compressed-vivid':
      return 'Gamut-Compressed Vivid';
    default:
      return '6-Vector Spider';
  }
}

function clampFinite(value: unknown, fallback: number, min: number, max: number): number {
  const num = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(num)) return fallback;
  if (num < min) return min;
  if (num > max) return max;
  return num;
}

function roundTo(value: number, decimals: number): number {
  const factor = Math.pow(10, decimals);
  return Math.round(value * factor) / factor;
}

function clamp01(value: number): number {
  if (value <= 0) return 0;
  if (value >= 1) return 1;
  return value;
}

function wrapHue360(hueDeg: number): number {
  const mod = hueDeg % 360;
  return mod < 0 ? mod + 360 : mod;
}

/**
 * Shortest circular angular distance on a 360° hue wheel in [0, 180].
 */
export function computeSpiderCircularHueDistanceDeg(hueA: number, hueB: number): number {
  const diff = (((hueA - hueB) % 360) + 540) % 360 - 180;
  return Math.abs(diff);
}

/**
 * Smooth raised-cosine angular weight in [0, 1] centered at targetHueDeg with half-width bandwidthDeg.
 */
export function computeSpiderRaisedCosineWeight(
  hueDeg: number,
  targetHueDeg: number,
  bandwidthDeg: number,
): number {
  if (bandwidthDeg <= 0) return 0;
  const dist = computeSpiderCircularHueDistanceDeg(hueDeg, targetHueDeg);
  if (dist >= bandwidthDeg) return 0;
  return 0.5 * (1 + Math.cos((Math.PI * dist) / bandwidthDeg));
}

export function normalizeVideoColorSpiderWarpConfig(
  input?: Partial<VideoColorSpiderWarpConfig> | null,
): VideoColorSpiderWarpConfig {
  const base = DEFAULT_VIDEO_COLOR_SPIDER_WARP_CONFIG;
  if (!input || typeof input !== 'object') {
    return base;
  }

  const enabled = typeof input.enabled === 'boolean' ? input.enabled : base.enabled;
  const mode = normalizeVideoColorSpiderWarpMode(input.mode, base.mode);
  const redShiftDeg = roundTo(
    clampFinite(
      input.redShiftDeg,
      base.redShiftDeg,
      VIDEO_COLOR_SPIDER_WARP_LIMITS.redShiftDegMin,
      VIDEO_COLOR_SPIDER_WARP_LIMITS.redShiftDegMax,
    ),
    2,
  );
  const greenShiftDeg = roundTo(
    clampFinite(
      input.greenShiftDeg,
      base.greenShiftDeg,
      VIDEO_COLOR_SPIDER_WARP_LIMITS.greenShiftDegMin,
      VIDEO_COLOR_SPIDER_WARP_LIMITS.greenShiftDegMax,
    ),
    2,
  );
  const blueShiftDeg = roundTo(
    clampFinite(
      input.blueShiftDeg,
      base.blueShiftDeg,
      VIDEO_COLOR_SPIDER_WARP_LIMITS.blueShiftDegMin,
      VIDEO_COLOR_SPIDER_WARP_LIMITS.blueShiftDegMax,
    ),
    2,
  );
  const cyanSatScale = roundTo(
    clampFinite(
      input.cyanSatScale,
      base.cyanSatScale,
      VIDEO_COLOR_SPIDER_WARP_LIMITS.cyanSatScaleMin,
      VIDEO_COLOR_SPIDER_WARP_LIMITS.cyanSatScaleMax,
    ),
    2,
  );
  const warmSatScale = roundTo(
    clampFinite(
      input.warmSatScale,
      base.warmSatScale,
      VIDEO_COLOR_SPIDER_WARP_LIMITS.warmSatScaleMin,
      VIDEO_COLOR_SPIDER_WARP_LIMITS.warmSatScaleMax,
    ),
    2,
  );
  const skinProtect = roundTo(
    clampFinite(
      input.skinProtect,
      base.skinProtect,
      VIDEO_COLOR_SPIDER_WARP_LIMITS.skinProtectMin,
      VIDEO_COLOR_SPIDER_WARP_LIMITS.skinProtectMax,
    ),
    2,
  );
  const gamutCompression = roundTo(
    clampFinite(
      input.gamutCompression,
      base.gamutCompression,
      VIDEO_COLOR_SPIDER_WARP_LIMITS.gamutCompressionMin,
      VIDEO_COLOR_SPIDER_WARP_LIMITS.gamutCompressionMax,
    ),
    2,
  );
  const mix = roundTo(
    clampFinite(
      input.mix,
      base.mix,
      VIDEO_COLOR_SPIDER_WARP_LIMITS.mixMin,
      VIDEO_COLOR_SPIDER_WARP_LIMITS.mixMax,
    ),
    2,
  );

  return Object.freeze({
    enabled,
    mode,
    redShiftDeg,
    greenShiftDeg,
    blueShiftDeg,
    cyanSatScale,
    warmSatScale,
    skinProtect,
    gamutCompression,
    mix,
  });
}

function freezePreset(preset: VideoColorSpiderWarpPreset): VideoColorSpiderWarpPreset {
  return Object.freeze({
    id: preset.id,
    label: preset.label,
    description: preset.description,
    config: normalizeVideoColorSpiderWarpConfig(preset.config),
  });
}

export const VIDEO_COLOR_SPIDER_WARP_PRESETS: ReadonlyArray<VideoColorSpiderWarpPreset> =
  Object.freeze([
    freezePreset({
      id: 'hollywood-teal-orange-warp',
      label: 'Hollywood Teal-Orange Warp',
      description:
        'Cinema teal-orange spherical separation bending reds toward golden amber and blues/greens toward deep cyan with 72% skin protection',
      config: {
        enabled: true,
        mode: 'teal-orange-cinema',
        redShiftDeg: 10,
        greenShiftDeg: 14,
        blueShiftDeg: -14,
        cyanSatScale: 1.28,
        warmSatScale: 1.22,
        skinProtect: 72,
        gamutCompression: 45,
        mix: 86,
      },
    }),
    freezePreset({
      id: 'editorial-skin-guard-spider',
      label: 'Editorial Skin-Guard Spider',
      description:
        'Pastel-refined editorial vector warp with 92% Rec.709 skin-tone lock, gentle foliage shift, and soft gamut shoulder',
      config: {
        enabled: true,
        mode: 'skin-safe-pastel-warp',
        redShiftDeg: 4,
        greenShiftDeg: -10,
        blueShiftDeg: -6,
        cyanSatScale: 0.88,
        warmSatScale: 0.94,
        skinProtect: 92,
        gamutCompression: 55,
        mix: 82,
      },
    }),
    freezePreset({
      id: 'six-axis-broadcast-vector',
      label: 'Six-Axis Broadcast Vector',
      description:
        'Precision 6-vector R/Y/G/C/B/M broadcast hue alignment tightening primary chroma angles with balanced gamut rolloff',
      config: {
        enabled: true,
        mode: 'six-vector-spider',
        redShiftDeg: -6,
        greenShiftDeg: 8,
        blueShiftDeg: 6,
        cyanSatScale: 1.08,
        warmSatScale: 1.06,
        skinProtect: 65,
        gamutCompression: 35,
        mix: 80,
      },
    }),
    freezePreset({
      id: 'gamut-safe-vivid-cinema',
      label: 'Gamut-Safe Vivid Cinema',
      description:
        'High-impact wide-gamut color pop with 78% Rec.709 soft gamut compression preventing neon channel clipping on bright primaries',
      config: {
        enabled: true,
        mode: 'gamut-compressed-vivid',
        redShiftDeg: 8,
        greenShiftDeg: 10,
        blueShiftDeg: -8,
        cyanSatScale: 1.42,
        warmSatScale: 1.36,
        skinProtect: 68,
        gamutCompression: 78,
        mix: 90,
      },
    }),
  ]);

export const VIDEO_COLOR_SPIDER_WARP_PRESET_MAP: ReadonlyMap<string, VideoColorSpiderWarpPreset> =
  new Map<string, VideoColorSpiderWarpPreset>(
    VIDEO_COLOR_SPIDER_WARP_PRESETS.map((preset) => [preset.id, preset]),
  );

export function getVideoColorSpiderWarpPresetById(id: string): VideoColorSpiderWarpPreset | null {
  if (typeof id !== 'string') return null;
  return VIDEO_COLOR_SPIDER_WARP_PRESET_MAP.get(id) ?? null;
}

interface SpiderSixVectors {
  readonly red: number;
  readonly yellow: number;
  readonly green: number;
  readonly cyan: number;
  readonly blue: number;
  readonly magenta: number;
  readonly modeSatFactor: number;
  readonly effectiveSkinFloor: number;
  readonly effectiveGamutBoost: number;
}

function resolveSpiderSixVectors(norm: VideoColorSpiderWarpConfig): SpiderSixVectors {
  let rBias = 0;
  let gBias = 0;
  let bBias = 0;
  let modeSatFactor = 1;
  let effectiveSkinFloor = 0;
  let effectiveGamutBoost = 0;

  switch (norm.mode) {
    case 'teal-orange-cinema':
      rBias = 5;
      gBias = 6;
      bBias = -6;
      modeSatFactor = 1.04;
      break;
    case 'skin-safe-pastel-warp':
      rBias = 0;
      gBias = -3;
      bBias = -2;
      modeSatFactor = 0.92;
      effectiveSkinFloor = 0.35;
      break;
    case 'gamut-compressed-vivid':
      rBias = 2;
      gBias = 2;
      bBias = -2;
      modeSatFactor = 1.12;
      effectiveGamutBoost = 0.25;
      break;
    case 'six-vector-spider':
    default:
      break;
  }

  const red = clampFinite(norm.redShiftDeg + rBias, 0, -35, 35);
  const green = clampFinite(norm.greenShiftDeg + gBias, 0, -35, 35);
  const blue = clampFinite(norm.blueShiftDeg + bBias, 0, -35, 35);
  const yellow = 0.5 * (red + green);
  const cyan = 0.5 * (green + blue);
  const magenta = 0.5 * (blue + red);

  return {
    red,
    yellow,
    green,
    cyan,
    blue,
    magenta,
    modeSatFactor,
    effectiveSkinFloor,
    effectiveGamutBoost,
  };
}

/**
 * Evaluates the smooth 6-vector circular raised-cosine hue shift at any hue angle (0..360°).
 * The six 60°-spaced raised-cosine basis functions form an exact C1 partition of unity across 0°/360°.
 */
function evaluateSpiderHueShiftDeg(hueDeg: number, vectors: SpiderSixVectors): number {
  const wR = computeSpiderRaisedCosineWeight(hueDeg, 0, 60);
  const wY = computeSpiderRaisedCosineWeight(hueDeg, 60, 60);
  const wG = computeSpiderRaisedCosineWeight(hueDeg, 120, 60);
  const wC = computeSpiderRaisedCosineWeight(hueDeg, 180, 60);
  const wB = computeSpiderRaisedCosineWeight(hueDeg, 240, 60);
  const wM = computeSpiderRaisedCosineWeight(hueDeg, 300, 60);

  return (
    wR * vectors.red +
    wY * vectors.yellow +
    wG * vectors.green +
    wC * vectors.cyan +
    wB * vectors.blue +
    wM * vectors.magenta
  );
}

/**
 * Smooth Rec.709 skin-tone hue-angle weight in [0, 1] peaking across ~15°–45° (center 30°).
 */
function computeSkinProtectionWeight(hueDeg: number, sat: number, luma: number): number {
  if (sat < 0.05 || luma < 0.08 || luma > 0.95) return 0;
  const dist = computeSpiderCircularHueDistanceDeg(hueDeg, 30);
  if (dist >= 32) return 0;
  // Flat core within 15°..45° (dist <= 15), smooth raised-cosine falloff from 15°..32°
  const hueCore =
    dist <= 15 ? 1 : 0.5 * (1 + Math.cos((Math.PI * (dist - 15)) / 17));
  const satGate = clamp01((sat - 0.05) / 0.15) * clamp01((0.88 - sat) / 0.28 + 0.35);
  return clamp01(hueCore * satGate);
}

function rgbToHsv(r: number, g: number, b: number): [number, number, number] {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const chroma = max - min;
  const v = max;
  const s = max <= 1e-6 ? 0 : chroma / max;
  if (chroma <= 1e-6) {
    return [0, s, v];
  }
  let hueSegment: number;
  if (max === r) {
    hueSegment = ((g - b) / chroma) % 6;
  } else if (max === g) {
    hueSegment = (b - r) / chroma + 2;
  } else {
    hueSegment = (r - g) / chroma + 4;
  }
  const h = wrapHue360(hueSegment * 60);
  return [h, s, v];
}

function hsvToRgb(h: number, s: number, v: number): [number, number, number] {
  const sat = clamp01(s);
  const val = clamp01(v);
  if (sat <= 1e-6) {
    return [val, val, val];
  }
  const hue = wrapHue360(h);
  const c = val * sat;
  const sector = hue / 60;
  const x = c * (1 - Math.abs((sector % 2) - 1));
  const m = val - c;

  let r1 = 0;
  let g1 = 0;
  let b1 = 0;
  if (sector < 1) {
    r1 = c;
    g1 = x;
  } else if (sector < 2) {
    r1 = x;
    g1 = c;
  } else if (sector < 3) {
    g1 = c;
    b1 = x;
  } else if (sector < 4) {
    g1 = x;
    b1 = c;
  } else if (sector < 5) {
    r1 = x;
    b1 = c;
  } else {
    r1 = c;
    b1 = x;
  }
  return [clamp01(r1 + m), clamp01(g1 + m), clamp01(b1 + m)];
}

function rec709Luma(r: number, g: number, b: number): number {
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/**
 * Pure, non-mutating RGBA 3D Spherical Color Spider Warp & Gamut-Safe Secondary Color Remapper.
 * - Preserves alpha channel verbatim (`out[i + 3] === rgba[i + 3]`).
 * - Guarantees exact bit-identical fresh copy without mutating input when `!config.enabled || config.mix === 0`.
 */
export function processVideoColorSpiderWarpRgba(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  config?: Partial<VideoColorSpiderWarpConfig> | null,
): Uint8ClampedArray {
  const norm = normalizeVideoColorSpiderWarpConfig(config);
  const out = new Uint8ClampedArray(rgba);

  if (!norm.enabled || norm.mix <= 0 || rgba.length < 4) {
    return out;
  }

  const safeWidth = Number.isFinite(width) && width > 0 ? Math.floor(width) : 0;
  const safeHeight = Number.isFinite(height) && height > 0 ? Math.floor(height) : 0;
  const pixelCount = Math.min(Math.floor(rgba.length / 4), safeWidth * safeHeight);
  if (pixelCount <= 0) {
    return out;
  }

  const vectors = resolveSpiderSixVectors(norm);
  const skinProtectFrac = Math.max(norm.skinProtect / 100, vectors.effectiveSkinFloor);
  const gamutCompFrac = clamp01(norm.gamutCompression / 100 + vectors.effectiveGamutBoost);
  const wetMix = norm.mix / 100;
  const dryMix = 1 - wetMix;

  for (let p = 0; p < pixelCount; p += 1) {
    const idx = p * 4;
    const r = rgba[idx] / 255;
    const g = rgba[idx + 1] / 255;
    const b = rgba[idx + 2] / 255;

    const luma = rec709Luma(r, g, b);
    const [hueDeg, sat, val] = rgbToHsv(r, g, b);

    if (sat <= 1e-4) {
      out[idx] = rgba[idx];
      out[idx + 1] = rgba[idx + 1];
      out[idx + 2] = rgba[idx + 2];
      out[idx + 3] = rgba[idx + 3];
      continue;
    }

    const skinWeight = computeSkinProtectionWeight(hueDeg, sat, luma);
    const skinAtten = 1 - skinProtectFrac * skinWeight * 0.92;

    // 1. Smooth 6-vector angular spider hue warp
    const rawHueShift = evaluateSpiderHueShiftDeg(hueDeg, vectors);
    const warpedHue = wrapHue360(hueDeg + rawHueShift * skinAtten);

    // 2. Warm/cyan radial saturation scaling
    const warmWeight = computeSpiderRaisedCosineWeight(hueDeg, 30, 90);
    const cyanWeight = computeSpiderRaisedCosineWeight(hueDeg, 210, 90);
    const rawSatScale =
      (1 + (norm.warmSatScale - 1) * warmWeight + (norm.cyanSatScale - 1) * cyanWeight) *
      vectors.modeSatFactor;
    const protectedSatScale = 1 + (rawSatScale - 1) * skinAtten;
    let nextSat = clamp01(sat * Math.max(0, protectedSatScale));

    // 3. Soft Rec.709 gamut compression shoulder to prevent neon channel clipping
    if (gamutCompFrac > 0) {
      const knee = Math.max(0.35, 1 - 0.55 * gamutCompFrac);
      if (nextSat > knee) {
        const excess = nextSat - knee;
        const maxExcess = 1 - knee;
        const compressedExcess =
          (excess / (1 + (excess / Math.max(0.05, maxExcess)) * (1.2 + 2.2 * gamutCompFrac)));
        nextSat = clamp01(knee + compressedExcess);
      }
    }

    const [wr, wg, wb] = hsvToRgb(warpedHue, nextSat, val);

    // Subtle luma stabilization so warped primaries stay Rec.709-balanced
    const warpedLuma = rec709Luma(wr, wg, wb);
    const lumaCorrection = (luma - warpedLuma) * 0.35;
    const br = clamp01(wr + lumaCorrection);
    const bg = clamp01(wg + lumaCorrection);
    const bb = clamp01(wb + lumaCorrection);

    const fr = clamp01(r * dryMix + br * wetMix);
    const fg = clamp01(g * dryMix + bg * wetMix);
    const fb = clamp01(b * dryMix + bb * wetMix);

    out[idx] = Math.round(fr * 255);
    out[idx + 1] = Math.round(fg * 255);
    out[idx + 2] = Math.round(fb * 255);
    out[idx + 3] = rgba[idx + 3];
  }

  return out;
}

/**
 * Deterministic telemetry analyzer for 3D Spherical Color Spider Warp.
 * Accepts optional RGBA pixel buffer; when omitted, computes deterministic analytic telemetry from config.
 */
export function analyzeVideoColorSpiderWarpTelemetry(
  config?: Partial<VideoColorSpiderWarpConfig> | null,
  rgba?: Uint8ClampedArray | null,
): VideoColorSpiderWarpTelemetry {
  const norm = normalizeVideoColorSpiderWarpConfig(config);
  const bypassed = !norm.enabled || norm.mix <= 0;

  if (bypassed) {
    return Object.freeze({
      bypassed: true,
      mode: norm.mode,
      meanHueWarpDeg: 0,
      gamutCompressionPct: 0,
      skinProtectionPct: 0,
      saturationDeltaPct: 0,
      activeVectorCount: 0,
    });
  }

  const vectors = resolveSpiderSixVectors(norm);
  const mixScale = norm.mix / 100;
  const vectorShifts = [
    vectors.red,
    vectors.yellow,
    vectors.green,
    vectors.cyan,
    vectors.blue,
    vectors.magenta,
  ];
  let activeVectorCount = 0;
  let absVectorSum = 0;
  for (let i = 0; i < vectorShifts.length; i += 1) {
    const absShift = Math.abs(vectorShifts[i]);
    if (absShift >= 0.5) {
      activeVectorCount += 1;
    }
    absVectorSum += absShift;
  }

  const skinProtectPct = roundTo(
    Math.min(100, Math.max(norm.skinProtect, vectors.effectiveSkinFloor * 100) * mixScale),
    2,
  );
  const gamutCompPct = roundTo(
    Math.min(100, (norm.gamutCompression + vectors.effectiveGamutBoost * 100) * mixScale),
    2,
  );

  if (rgba && rgba.length >= 4) {
    const pixelCount = Math.floor(rgba.length / 4);
    const processed = processVideoColorSpiderWarpRgba(rgba, pixelCount, 1, norm);
    let hueWarpSum = 0;
    let satDeltaSum = 0;
    let chromaticCount = 0;

    for (let p = 0; p < pixelCount; p += 1) {
      const idx = p * 4;
      const [sh, ss] = rgbToHsv(rgba[idx] / 255, rgba[idx + 1] / 255, rgba[idx + 2] / 255);
      const [ph, ps] = rgbToHsv(
        processed[idx] / 255,
        processed[idx + 1] / 255,
        processed[idx + 2] / 255,
      );
      if (ss > 0.05) {
        hueWarpSum += computeSpiderCircularHueDistanceDeg(ph, sh);
        chromaticCount += 1;
      }
      satDeltaSum += ps - ss;
    }

    const meanHueWarpDeg =
      chromaticCount > 0 ? roundTo(hueWarpSum / chromaticCount, 2) : 0;
    const saturationDeltaPct = roundTo((satDeltaSum / pixelCount) * 100, 2);

    return Object.freeze({
      bypassed: false,
      mode: norm.mode,
      meanHueWarpDeg,
      gamutCompressionPct: gamutCompPct,
      skinProtectionPct: skinProtectPct,
      saturationDeltaPct,
      activeVectorCount,
    });
  }

  const meanHueWarpDeg = roundTo((absVectorSum / 6) * mixScale, 2);
  const avgSatScale = ((norm.cyanSatScale + norm.warmSatScale) * 0.5) * vectors.modeSatFactor;
  const gamutDamping = 1 - (gamutCompPct / 100) * 0.18;
  const saturationDeltaPct = roundTo(((avgSatScale * gamutDamping - 1) * 100) * mixScale, 2);

  return Object.freeze({
    bypassed: false,
    mode: norm.mode,
    meanHueWarpDeg,
    gamutCompressionPct: gamutCompPct,
    skinProtectionPct: skinProtectPct,
    saturationDeltaPct,
    activeVectorCount,
  });
}

/**
 * Deterministic FFmpeg filtergraph builder for 3D Spherical Color Spider Warp.
 * Returns `'null'` on bypass, otherwise deterministic `hue`/`eq`/`colorbalance` filtergraph string.
 */
export function buildVideoColorSpiderWarpFiltergraph(
  config?: Partial<VideoColorSpiderWarpConfig> | null,
): string {
  const norm = normalizeVideoColorSpiderWarpConfig(config);
  if (!norm.enabled || norm.mix <= 0) {
    return 'null';
  }

  const vectors = resolveSpiderSixVectors(norm);
  const mixScale = norm.mix / 100;

  const meanHueDeg = clampFinite(
    ((vectors.red + vectors.green + vectors.blue) / 3) * mixScale,
    0,
    -35,
    35,
  );
  const gamutDamp = 1 - (norm.gamutCompression / 100) * 0.15;
  const satMult = clampFinite(
    1 + (((norm.cyanSatScale + norm.warmSatScale) * 0.5 * vectors.modeSatFactor * gamutDamp) - 1) * mixScale,
    1,
    0.2,
    2.0,
  );

  const skinScale = 1 - (norm.skinProtect / 100) * 0.45;
  const rm = clampFinite(((vectors.red / 30) * 0.16 * skinScale + (norm.warmSatScale - 1) * 0.08) * mixScale, 0, -0.4, 0.4);
  const gm = clampFinite(((vectors.green / 30) * 0.14) * mixScale, 0, -0.4, 0.4);
  const bm = clampFinite(((vectors.blue / 30) * 0.16 + (norm.cyanSatScale - 1) * 0.08) * mixScale, 0, -0.4, 0.4);

  return `hue=h=${meanHueDeg.toFixed(3)}:s=${satMult.toFixed(3)},eq=saturation=${satMult.toFixed(3)},colorbalance=rm=${rm.toFixed(3)}:gm=${gm.toFixed(3)}:bm=${bm.toFixed(3)}`;
}

/**
 * Concise one-line human-readable telemetry summary of the active 3D Color Spider Warp state.
 */
export function summarizeVideoColorSpiderWarpConfig(
  config?: Partial<VideoColorSpiderWarpConfig> | null,
): string {
  const norm = normalizeVideoColorSpiderWarpConfig(config);
  if (!norm.enabled || norm.mix <= 0) {
    return 'Bypass (no 3D color spider warp)';
  }

  const modeLabel = getVideoColorSpiderWarpModeLabel(norm.mode);
  const rSign = norm.redShiftDeg >= 0 ? '+' : '';
  const gSign = norm.greenShiftDeg >= 0 ? '+' : '';
  const bSign = norm.blueShiftDeg >= 0 ? '+' : '';

  return `${modeLabel} · R ${rSign}${Math.round(norm.redShiftDeg)}° / G ${gSign}${Math.round(norm.greenShiftDeg)}° / B ${bSign}${Math.round(norm.blueShiftDeg)}° · Cyan ${norm.cyanSatScale.toFixed(2)}× / Warm ${norm.warmSatScale.toFixed(2)}× · Skin ${Math.round(norm.skinProtect)}% · Gamut ${Math.round(norm.gamutCompression)}% · Mix ${Math.round(norm.mix)}%`;
}
