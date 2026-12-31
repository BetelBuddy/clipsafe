/**
 * Pure, deterministic, zero-dependency, deeply frozen Video Skin Tone Qualifier,
 * Portrait Smoothing & Beauty Retouch Engine (Pro-NLE Phase 68).
 *
 * Security & CodeQL guarantees:
 * - Zero runtime dependencies, zero regexes, zero dynamic plain-object `obj[key]` indexing.
 * - Preset lookups use `ReadonlyMap` (`Map.get`), never bracket indexing.
 * - Every numeric input is validated with `Number.isFinite` and clamped to safe bounds.
 * - Caller `Uint8ClampedArray` buffers are never mutated and alpha is preserved verbatim.
 * - All exported presets, normalized configs, and frame results are deeply frozen (`Object.freeze`).
 */

export type VideoSkinToneRetouchPresetId =
  | 'natural-interview'
  | 'broadcast-portrait'
  | 'studio-glamour'
  | 'warm-documentary';

export interface VideoSkinToneRetouchConfig {
  readonly enabled: boolean;
  /** Optional preset identifier tag for telemetry display (`null` when custom). */
  readonly presetId: VideoSkinToneRetouchPresetId | null;
  /** Edge-preserving portrait skin smoothing strength (`0..100`). */
  readonly smoothing: number;
  /** Micro-texture / pore detail recovery (`0..100`) to prevent plastic skin. */
  readonly detailPreserve: number;
  /** Targeted skin-only warmth shift (`-50..50`: negative cools, positive warms). */
  readonly warmth: number;
  /** Targeted skin-only redness / magenta LED cast reduction (`0..100`). */
  readonly rednessBalance: number;
  /** Targeted specular highlight attenuation (`0..100`) to tame forehead/cheek shine. */
  readonly shineControl: number;
  /** Skin-tone qualifier hue tolerance (`0..100`). */
  readonly hueTolerance: number;
  /** Skin-tone qualifier saturation tolerance (`0..100`). */
  readonly saturationTolerance: number;
  /** Soft qualifier matte feathering (`0..100`). */
  readonly feather: number;
  /** Wet/dry blend mix (`0..100`). */
  readonly mix: number;
  /** Optional mask-overlay preview mode isolating qualified skin pixels. */
  readonly showMask: boolean;
}

export interface VideoSkinToneRetouchPreset {
  readonly id: VideoSkinToneRetouchPresetId;
  readonly label: string;
  readonly description: string;
  readonly config: Readonly<VideoSkinToneRetouchConfig>;
}

export interface SkinToneQualifierMaskResult {
  /** Per-pixel soft skin probability matte (`0..1`) of length `width * height`. */
  readonly mask: Float32Array;
  /** Estimated percentage of frame pixels qualified as skin (`0..100`). */
  readonly skinCoveragePct: number;
  /** Mean Rec.709 luminance (`0..1`) of qualified skin pixels. */
  readonly meanSkinLuma: number;
  /** Count of pixels with skin probability > 0.15. */
  readonly activePixels: number;
}

export interface VideoSkinToneRetouchFrameResult {
  readonly output: Uint8ClampedArray;
  readonly skinCoveragePct: number;
  readonly meanSkinLuma: number;
  readonly activePixels: number;
  readonly summary: string;
}

export const SKIN_RETOUCH_MIN_SMOOTHING = 0;
export const SKIN_RETOUCH_MAX_SMOOTHING = 100;
export const SKIN_RETOUCH_MIN_DETAIL_PRESERVE = 0;
export const SKIN_RETOUCH_MAX_DETAIL_PRESERVE = 100;
export const SKIN_RETOUCH_MIN_WARMTH = -50;
export const SKIN_RETOUCH_MAX_WARMTH = 50;
export const SKIN_RETOUCH_MIN_REDNESS = 0;
export const SKIN_RETOUCH_MAX_REDNESS = 100;
export const SKIN_RETOUCH_MIN_SHINE = 0;
export const SKIN_RETOUCH_MAX_SHINE = 100;
export const SKIN_RETOUCH_MIN_TOLERANCE = 0;
export const SKIN_RETOUCH_MAX_TOLERANCE = 100;
export const SKIN_RETOUCH_MIN_FEATHER = 0;
export const SKIN_RETOUCH_MAX_FEATHER = 100;
export const SKIN_RETOUCH_MIN_MIX = 0;
export const SKIN_RETOUCH_MAX_MIX = 100;

const DEFAULT_DETAIL_PRESERVE = 68;
const DEFAULT_HUE_TOLERANCE = 55;
const DEFAULT_SATURATION_TOLERANCE = 58;
const DEFAULT_FEATHER = 45;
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

function smoothstep(edge0: number, edge1: number, x: number): number {
  if (edge1 <= edge0) {
    return x >= edge1 ? 1 : 0;
  }
  const t = clampUnit((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

function normalizePresetId(value: unknown): VideoSkinToneRetouchPresetId | null {
  switch (value) {
    case 'natural-interview':
      return 'natural-interview';
    case 'broadcast-portrait':
      return 'broadcast-portrait';
    case 'studio-glamour':
      return 'studio-glamour';
    case 'warm-documentary':
      return 'warm-documentary';
    default:
      return null;
  }
}

function getPresetDisplayLabel(presetId: VideoSkinToneRetouchPresetId | null): string {
  switch (presetId) {
    case 'natural-interview':
      return 'Natural Interview';
    case 'broadcast-portrait':
      return 'Broadcast Portrait';
    case 'studio-glamour':
      return 'Studio Glamour';
    case 'warm-documentary':
      return 'Warm Documentary';
    default:
      return 'Custom';
  }
}

function freezeConfig(config: VideoSkinToneRetouchConfig): Readonly<VideoSkinToneRetouchConfig> {
  return Object.freeze({ ...config });
}

export function createBypassVideoSkinToneRetouchConfig(): Readonly<VideoSkinToneRetouchConfig> {
  return freezeConfig({
    enabled: false,
    presetId: null,
    smoothing: 0,
    detailPreserve: DEFAULT_DETAIL_PRESERVE,
    warmth: 0,
    rednessBalance: 0,
    shineControl: 0,
    hueTolerance: DEFAULT_HUE_TOLERANCE,
    saturationTolerance: DEFAULT_SATURATION_TOLERANCE,
    feather: DEFAULT_FEATHER,
    mix: 0,
    showMask: false,
  });
}

export function normalizeVideoSkinToneRetouchConfig(
  input?: Partial<VideoSkinToneRetouchConfig> | null,
): Readonly<VideoSkinToneRetouchConfig> {
  const src = input ?? {};
  return freezeConfig({
    enabled: Boolean(src.enabled),
    presetId: normalizePresetId(src.presetId),
    smoothing: Math.round(
      clampFinite(src.smoothing, SKIN_RETOUCH_MIN_SMOOTHING, SKIN_RETOUCH_MAX_SMOOTHING, 0),
    ),
    detailPreserve: Math.round(
      clampFinite(
        src.detailPreserve,
        SKIN_RETOUCH_MIN_DETAIL_PRESERVE,
        SKIN_RETOUCH_MAX_DETAIL_PRESERVE,
        DEFAULT_DETAIL_PRESERVE,
      ),
    ),
    warmth: Math.round(
      clampFinite(src.warmth, SKIN_RETOUCH_MIN_WARMTH, SKIN_RETOUCH_MAX_WARMTH, 0),
    ),
    rednessBalance: Math.round(
      clampFinite(src.rednessBalance, SKIN_RETOUCH_MIN_REDNESS, SKIN_RETOUCH_MAX_REDNESS, 0),
    ),
    shineControl: Math.round(
      clampFinite(src.shineControl, SKIN_RETOUCH_MIN_SHINE, SKIN_RETOUCH_MAX_SHINE, 0),
    ),
    hueTolerance: Math.round(
      clampFinite(
        src.hueTolerance,
        SKIN_RETOUCH_MIN_TOLERANCE,
        SKIN_RETOUCH_MAX_TOLERANCE,
        DEFAULT_HUE_TOLERANCE,
      ),
    ),
    saturationTolerance: Math.round(
      clampFinite(
        src.saturationTolerance,
        SKIN_RETOUCH_MIN_TOLERANCE,
        SKIN_RETOUCH_MAX_TOLERANCE,
        DEFAULT_SATURATION_TOLERANCE,
      ),
    ),
    feather: Math.round(
      clampFinite(src.feather, SKIN_RETOUCH_MIN_FEATHER, SKIN_RETOUCH_MAX_FEATHER, DEFAULT_FEATHER),
    ),
    mix: Math.round(
      clampFinite(src.mix, SKIN_RETOUCH_MIN_MIX, SKIN_RETOUCH_MAX_MIX, DEFAULT_MIX),
    ),
    showMask: Boolean(src.showMask),
  });
}

function makePreset(
  id: VideoSkinToneRetouchPresetId,
  label: string,
  description: string,
  config: VideoSkinToneRetouchConfig,
): Readonly<VideoSkinToneRetouchPreset> {
  return Object.freeze({
    id,
    label,
    description,
    config: normalizeVideoSkinToneRetouchConfig({ ...config, presetId: id }),
  });
}

export const VIDEO_SKIN_TONE_RETOUCH_PRESETS: readonly Readonly<VideoSkinToneRetouchPreset>[] =
  Object.freeze([
    makePreset(
      'natural-interview',
      'Natural Interview',
      'Subtle complexion smoothing with high pore detail retention, mild redness reduction, and forehead shine taming.',
      {
        enabled: true,
        presetId: 'natural-interview',
        smoothing: 32,
        detailPreserve: 74,
        warmth: 6,
        rednessBalance: 24,
        shineControl: 38,
        hueTolerance: 55,
        saturationTolerance: 56,
        feather: 48,
        mix: 85,
        showMask: false,
      },
    ),
    makePreset(
      'broadcast-portrait',
      'Broadcast Portrait',
      'Balanced studio interview retouch neutralizing harsh LED magenta casts and specular oil glare.',
      {
        enabled: true,
        presetId: 'broadcast-portrait',
        smoothing: 46,
        detailPreserve: 64,
        warmth: 10,
        rednessBalance: 38,
        shineControl: 54,
        hueTolerance: 58,
        saturationTolerance: 60,
        feather: 45,
        mix: 92,
        showMask: false,
      },
    ),
    makePreset(
      'studio-glamour',
      'Studio Glamour',
      'Silky portrait smoothing with controlled micro-texture recovery, golden warmth, and strong specular shine control.',
      {
        enabled: true,
        presetId: 'studio-glamour',
        smoothing: 68,
        detailPreserve: 54,
        warmth: 14,
        rednessBalance: 44,
        shineControl: 64,
        hueTolerance: 62,
        saturationTolerance: 64,
        feather: 52,
        mix: 100,
        showMask: false,
      },
    ),
    makePreset(
      'warm-documentary',
      'Warm Documentary',
      'Ultra-natural texture-first portrait grade with warm sunlit skin tones and gentle blemish softening.',
      {
        enabled: true,
        presetId: 'warm-documentary',
        smoothing: 22,
        detailPreserve: 84,
        warmth: 16,
        rednessBalance: 18,
        shineControl: 28,
        hueTolerance: 52,
        saturationTolerance: 54,
        feather: 50,
        mix: 80,
        showMask: false,
      },
    ),
  ]);

export const VIDEO_SKIN_TONE_RETOUCH_PRESET_MAP: ReadonlyMap<
  VideoSkinToneRetouchPresetId,
  Readonly<VideoSkinToneRetouchPreset>
> = new Map(VIDEO_SKIN_TONE_RETOUCH_PRESETS.map((preset) => [preset.id, preset]));

export function getVideoSkinToneRetouchPresetById(
  id: unknown,
): Readonly<VideoSkinToneRetouchPreset> {
  const normalized = normalizePresetId(id);
  if (normalized !== null) {
    const found = VIDEO_SKIN_TONE_RETOUCH_PRESET_MAP.get(normalized);
    if (found) {
      return found;
    }
  }
  return VIDEO_SKIN_TONE_RETOUCH_PRESETS[0];
}

function isEffectiveBypass(config: Readonly<VideoSkinToneRetouchConfig>): boolean {
  if (!config.enabled) {
    return true;
  }
  if (config.showMask) {
    return false;
  }
  if (config.mix <= 0) {
    return true;
  }
  return (
    config.smoothing === 0 &&
    config.warmth === 0 &&
    config.rednessBalance === 0 &&
    config.shineControl === 0
  );
}

/**
 * Computes a soft-feathered skin-tone probability (`0..1`) for an RGB pixel (`0..255`)
 * combining a YCbCr elliptical chroma gate, HSV hue/saturation guard, and luminance guard.
 */
export function computeSkinToneProbability(
  r: number,
  g: number,
  b: number,
  config?: Partial<VideoSkinToneRetouchConfig> | null,
): number {
  const cfg = normalizeVideoSkinToneRetouchConfig(config);
  const rn = clampUnit(r / 255);
  const gn = clampUnit(g / 255);
  const bn = clampUnit(b / 255);

  // Rec.601 YCbCr (0..255 scale) — widely calibrated for diverse human skin tones
  const y = 0.299 * r + 0.587 * g + 0.114 * b;
  const cb = 128 - 0.168736 * r - 0.331264 * g + 0.5 * b;
  const cr = 128 + 0.5 * r - 0.418688 * g - 0.081312 * b;

  // Luminance guard: exclude deep hair/pupil blacks and clipped white backgrounds
  const lumaLow = smoothstep(22, 54, y);
  const lumaHigh = 1 - smoothstep(236, 253, y);
  const lumaGate = lumaLow * lumaHigh;
  if (lumaGate <= 0.001) {
    return 0;
  }

  // Elliptical Cb/Cr chroma gate centered on the human skin-tone locus
  const hueScale = 0.72 + (cfg.hueTolerance / 100) * 0.62;
  const satScale = 0.72 + (cfg.saturationTolerance / 100) * 0.62;
  const cbCenter = 104;
  const crCenter = 152;
  const cbRadius = 21 * satScale;
  const crRadius = 23 * hueScale;

  const dCb = (cb - cbCenter) / cbRadius;
  const dCr = (cr - crCenter) / crRadius;
  const ellipseDist = Math.sqrt(dCb * dCb + dCr * dCr);

  const featherWidth = 0.12 + (cfg.feather / 100) * 0.52;
  const chromaGate = 1 - smoothstep(1.0 - featherWidth * 0.35, 1.0 + featherWidth, ellipseDist);
  if (chromaGate <= 0.001) {
    return 0;
  }

  // HSV warm-hue & saturation guard to reject pure greens/blues/neutrals
  const maxC = Math.max(rn, gn, bn);
  const minC = Math.min(rn, gn, bn);
  const delta = maxC - minC;
  const sat = maxC > 1e-5 ? delta / maxC : 0;

  let hueDeg = 0;
  if (delta > 1e-5) {
    if (maxC === rn) {
      hueDeg = 60 * (((gn - bn) / delta) % 6);
    } else if (maxC === gn) {
      hueDeg = 60 * ((bn - rn) / delta + 2);
    } else {
      hueDeg = 60 * ((rn - gn) / delta + 4);
    }
    if (hueDeg < 0) {
      hueDeg += 360;
    }
  }

  // Wrap hue around 18° (human skin hue spans roughly 348°..52° across all complexions)
  let hueDist = Math.abs(hueDeg - 18);
  if (hueDist > 180) {
    hueDist = 360 - hueDist;
  }
  const maxHueDist = 20 + (cfg.hueTolerance / 100) * 26;
  const hueGate = 1 - smoothstep(maxHueDist * 0.65, maxHueDist + 10 * (cfg.feather / 100 + 0.2), hueDist);

  const minSat = 0.07;
  const maxSat = 0.62 + (cfg.saturationTolerance / 100) * 0.26;
  const satGate =
    smoothstep(minSat, minSat + 0.08, sat) *
    (1 - smoothstep(maxSat, maxSat + 0.14, sat));

  return clampUnit(lumaGate * chromaGate * hueGate * satGate);
}

/**
 * Builds a soft-feathered skin-tone qualifier matte (`Float32Array`, `0..1`)
 * with lightweight 3×3 spatial matte feathering when `feather > 0`.
 */
export function buildSkinToneQualifierMask(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  config?: Partial<VideoSkinToneRetouchConfig> | null,
): Readonly<SkinToneQualifierMaskResult> {
  const safeW = Number.isFinite(width) && width > 0 ? Math.floor(width) : 0;
  const safeH = Number.isFinite(height) && height > 0 ? Math.floor(height) : 0;
  const pixelCount = safeW * safeH;

  if (pixelCount === 0 || rgba.length < pixelCount * 4) {
    return Object.freeze({
      mask: new Float32Array(0),
      skinCoveragePct: 0,
      meanSkinLuma: 0,
      activePixels: 0,
    });
  }

  const cfg = normalizeVideoSkinToneRetouchConfig(config);
  const rawMask = new Float32Array(pixelCount);

  for (let i = 0; i < pixelCount; i += 1) {
    const idx = i * 4;
    rawMask[i] = computeSkinToneProbability(rgba[idx], rgba[idx + 1], rgba[idx + 2], cfg);
  }

  // Optional 3x3 matte feathering pass for soft transitions around hair/eyebrows
  const finalMask = new Float32Array(pixelCount);
  const featherBlend = clampUnit((cfg.feather / 100) * 0.75);
  if (featherBlend > 0.01 && safeW >= 3 && safeH >= 3) {
    for (let y = 0; y < safeH; y += 1) {
      const yPrev = y > 0 ? y - 1 : 0;
      const yNext = y < safeH - 1 ? y + 1 : safeH - 1;
      for (let x = 0; x < safeW; x += 1) {
        const xPrev = x > 0 ? x - 1 : 0;
        const xNext = x < safeW - 1 ? x + 1 : safeW - 1;
        const center = rawMask[y * safeW + x];
        const avg =
          (rawMask[yPrev * safeW + xPrev] +
            rawMask[yPrev * safeW + x] +
            rawMask[yPrev * safeW + xNext] +
            rawMask[y * safeW + xPrev] +
            center * 2 +
            rawMask[y * safeW + xNext] +
            rawMask[yNext * safeW + xPrev] +
            rawMask[yNext * safeW + x] +
            rawMask[yNext * safeW + xNext]) /
          10;
        finalMask[y * safeW + x] = clampUnit(center * (1 - featherBlend) + avg * featherBlend);
      }
    }
  } else {
    finalMask.set(rawMask);
  }

  let activePixels = 0;
  let weightedLumaSum = 0;
  let weightSum = 0;

  for (let i = 0; i < pixelCount; i += 1) {
    const m = finalMask[i];
    if (m > 0.15) {
      activePixels += 1;
      const idx = i * 4;
      const luma = (0.2126 * rgba[idx] + 0.7152 * rgba[idx + 1] + 0.0722 * rgba[idx + 2]) / 255;
      weightedLumaSum += luma * m;
      weightSum += m;
    }
  }

  return Object.freeze({
    mask: finalMask,
    skinCoveragePct: roundTo((activePixels / pixelCount) * 100, 1),
    meanSkinLuma: weightSum > 0 ? roundTo(weightedLumaSum / weightSum, 3) : 0,
    activePixels,
  });
}

/**
 * Deterministic human-readable live status / telemetry summary for UI & tests.
 */
export function summarizeVideoSkinToneRetouchConfig(
  config?: Partial<VideoSkinToneRetouchConfig> | null,
  skinCoveragePct?: number,
): string {
  const cfg = normalizeVideoSkinToneRetouchConfig(config);
  const coverageSuffix =
    typeof skinCoveragePct === 'number' && Number.isFinite(skinCoveragePct)
      ? ` · Skin ${roundTo(clampFinite(skinCoveragePct, 0, 100, 0), 1).toFixed(1)}%`
      : '';

  if (isEffectiveBypass(cfg)) {
    return `Skin Retouch · Bypass (0% mix)${coverageSuffix}`;
  }

  const presetLabel = getPresetDisplayLabel(cfg.presetId);
  const warmthStr = cfg.warmth > 0 ? `+${cfg.warmth}` : `${cfg.warmth}`;
  const maskPart = cfg.showMask ? ' · Mask ON' : '';

  return `Skin Retouch · ${presetLabel}${coverageSuffix} · Smooth ${cfg.smoothing}% · Detail ${cfg.detailPreserve}% · Redness ${cfg.rednessBalance}% · Shine ${cfg.shineControl}% · Warmth ${warmthStr}${maskPart}`;
}

/**
 * Processes an RGBA frame (`Uint8ClampedArray`) through the Skin Tone Qualifier,
 * edge-preserving bilateral portrait smoother with micro-texture detail recovery,
 * and skin-only warmth / redness balance / specular shine control.
 *
 * Guarantees:
 * - Non-mutating (returns a fresh `Uint8ClampedArray`).
 * - Exact bypass identity when `enabled === false` or all strengths are `0` (and `showMask === false`).
 * - Alpha channel preserved verbatim on every pixel.
 */
export function processRgbaFrameSkinToneRetouch(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  config?: Partial<VideoSkinToneRetouchConfig> | null,
): Readonly<VideoSkinToneRetouchFrameResult> {
  const cfg = normalizeVideoSkinToneRetouchConfig(config);
  const safeW = Number.isFinite(width) && width > 0 ? Math.floor(width) : 0;
  const safeH = Number.isFinite(height) && height > 0 ? Math.floor(height) : 0;
  const pixelCount = safeW * safeH;

  if (pixelCount === 0 || rgba.length < pixelCount * 4) {
    const emptyOut = new Uint8ClampedArray(rgba);
    return Object.freeze({
      output: emptyOut,
      skinCoveragePct: 0,
      meanSkinLuma: 0,
      activePixels: 0,
      summary: summarizeVideoSkinToneRetouchConfig(cfg, 0),
    });
  }

  const maskResult = buildSkinToneQualifierMask(rgba, safeW, safeH, cfg);

  // Exact bypass identity (non-mutating clone)
  if (isEffectiveBypass(cfg)) {
    const cloned = new Uint8ClampedArray(rgba);
    return Object.freeze({
      output: cloned,
      skinCoveragePct: maskResult.skinCoveragePct,
      meanSkinLuma: maskResult.meanSkinLuma,
      activePixels: maskResult.activePixels,
      summary: summarizeVideoSkinToneRetouchConfig(cfg, maskResult.skinCoveragePct),
    });
  }

  const output = new Uint8ClampedArray(rgba.length);
  const { mask } = maskResult;

  // Mask-overlay preview mode: dim non-skin background to grayscale and highlight qualified skin in ruby-rose matte
  if (cfg.showMask) {
    for (let i = 0; i < pixelCount; i += 1) {
      const idx = i * 4;
      const r = rgba[idx];
      const g = rgba[idx + 1];
      const b = rgba[idx + 2];
      const a = rgba[idx + 3];
      const m = mask[i];
      const gray = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      const bg = gray * 0.35;
      output[idx] = clampByte(bg * (1 - m) + Math.min(255, r * 0.65 + 95) * m);
      output[idx + 1] = clampByte(bg * (1 - m) + g * 0.55 * m);
      output[idx + 2] = clampByte(bg * (1 - m) + b * 0.62 * m);
      output[idx + 3] = a;
    }
    return Object.freeze({
      output,
      skinCoveragePct: maskResult.skinCoveragePct,
      meanSkinLuma: maskResult.meanSkinLuma,
      activePixels: maskResult.activePixels,
      summary: summarizeVideoSkinToneRetouchConfig(cfg, maskResult.skinCoveragePct),
    });
  }

  const smoothNorm = cfg.smoothing / 100;
  const detailNorm = cfg.detailPreserve / 100;
  const warmthNorm = cfg.warmth / 50; // -1..1
  const rednessNorm = cfg.rednessBalance / 100;
  const shineNorm = cfg.shineControl / 100;
  const mixNorm = cfg.mix / 100;

  // Bilateral filter parameters (radius 2 -> 5x5 neighborhood)
  const radius = smoothNorm > 0.55 ? 2 : 1;
  const rangeSigma = 18 + smoothNorm * 28; // tight enough to preserve eyes, lips, lashes, hair edges
  const invTwoRangeSigmaSq = 1 / (2 * rangeSigma * rangeSigma);
  const invTwoSpatialSigmaSq = 1 / (2 * (radius + 0.5) * (radius + 0.5));

  for (let y = 0; y < safeH; y += 1) {
    for (let x = 0; x < safeW; x += 1) {
      const pIdx = y * safeW + x;
      const idx = pIdx * 4;
      const r0 = rgba[idx];
      const g0 = rgba[idx + 1];
      const b0 = rgba[idx + 2];
      const a0 = rgba[idx + 3];

      const matte = mask[pIdx] * mixNorm;
      if (matte <= 0.001) {
        output[idx] = r0;
        output[idx + 1] = g0;
        output[idx + 2] = b0;
        output[idx + 3] = a0;
        continue;
      }

      // 1. Edge-preserving bilateral portrait smoothing
      let rWork = r0;
      let gWork = g0;
      let bWork = b0;

      if (smoothNorm > 0.001) {
        let sumR = 0;
        let sumG = 0;
        let sumB = 0;
        let sumW = 0;

        const yStart = Math.max(0, y - radius);
        const yEnd = Math.min(safeH - 1, y + radius);
        const xStart = Math.max(0, x - radius);
        const xEnd = Math.min(safeW - 1, x + radius);

        for (let ny = yStart; ny <= yEnd; ny += 1) {
          const dy = ny - y;
          const rowOffset = ny * safeW;
          for (let nx = xStart; nx <= xEnd; nx += 1) {
            const dx = nx - x;
            const nIdx = (rowOffset + nx) * 4;
            const nr = rgba[nIdx];
            const ng = rgba[nIdx + 1];
            const nb = rgba[nIdx + 2];

            const dr = nr - r0;
            const dg = ng - g0;
            const db = nb - b0;
            const colorDistSq = 0.299 * dr * dr + 0.587 * dg * dg + 0.114 * db * db;
            const spatialDistSq = dx * dx + dy * dy;
            const w = Math.exp(-colorDistSq * invTwoRangeSigmaSq - spatialDistSq * invTwoSpatialSigmaSq);

            sumR += nr * w;
            sumG += ng * w;
            sumB += nb * w;
            sumW += w;
          }
        }

        const blurR = sumW > 0 ? sumR / sumW : r0;
        const blurG = sumW > 0 ? sumG / sumW : g0;
        const blurB = sumW > 0 ? sumB / sumW : b0;

        // Micro-texture detail preservation: restore a controlled fraction of high-frequency texture
        // (smaller residuals represent pores/skin grain; larger residuals are blemishes we want smoothed)
        const highR = r0 - blurR;
        const highG = g0 - blurG;
        const highB = b0 - blurB;
        const highMag = Math.abs(highR) + Math.abs(highG) + Math.abs(highB);
        const microTextureWeight = detailNorm * 0.55 * (1 - smoothstep(14, 48, highMag));

        const smoothedR = blurR + highR * microTextureWeight;
        const smoothedG = blurG + highG * microTextureWeight;
        const smoothedB = blurB + highB * microTextureWeight;

        rWork = r0 + (smoothedR - r0) * smoothNorm;
        gWork = g0 + (smoothedG - g0) * smoothNorm;
        bWork = b0 + (smoothedB - b0) * smoothNorm;
      }

      // 2. Targeted redness / magenta cast reduction
      if (rednessNorm > 0.001) {
        const redExcess = Math.max(0, rWork - gWork);
        const magentaExcess = Math.max(0, bWork - gWork * 0.92);
        const reduceR = redExcess * rednessNorm * 0.24;
        const liftG = redExcess * rednessNorm * 0.08 + magentaExcess * rednessNorm * 0.1;
        const reduceB = magentaExcess * rednessNorm * 0.16;
        rWork -= reduceR;
        gWork += liftG;
        bWork -= reduceB;
      }

      // 3. Targeted skin warmth shift (-50..50)
      if (Math.abs(warmthNorm) > 0.001) {
        rWork += warmthNorm * 14;
        gWork += warmthNorm * 4.5;
        bWork -= warmthNorm * 12;
      }

      // 4. Specular highlight attenuation (forehead/cheek shine control)
      if (shineNorm > 0.001) {
        const lumaNorm = (0.2126 * rWork + 0.7152 * gWork + 0.0722 * bWork) / 255;
        const specWeight = smoothstep(0.68, 0.96, lumaNorm);
        if (specWeight > 0.001) {
          const atten = 1 - specWeight * shineNorm * 0.22;
          // Gently restore slight warmth as specular white glare is rolled off
          rWork = rWork * atten + specWeight * shineNorm * 4;
          gWork = gWork * atten + specWeight * shineNorm * 1.5;
          bWork = bWork * atten - specWeight * shineNorm * 2.5;
        }
      }

      // Blend with dry pixel using soft skin matte * mix
      output[idx] = clampByte(r0 + (rWork - r0) * matte);
      output[idx + 1] = clampByte(g0 + (gWork - g0) * matte);
      output[idx + 2] = clampByte(b0 + (bWork - b0) * matte);
      output[idx + 3] = a0; // Preserve alpha verbatim
    }
  }

  return Object.freeze({
    output,
    skinCoveragePct: maskResult.skinCoveragePct,
    meanSkinLuma: maskResult.meanSkinLuma,
    activePixels: maskResult.activePixels,
    summary: summarizeVideoSkinToneRetouchConfig(cfg, maskResult.skinCoveragePct),
  });
}
