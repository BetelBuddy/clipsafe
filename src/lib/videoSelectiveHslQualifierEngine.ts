/**
 * Pro-NLE Phase 78: Pure Zero-Dep Video Selective HSL Color Qualifier,
 * Secondary Mask & Hue-vs-Hue Recolor Engine.
 *
 * Design invariants:
 * - Zero external dependencies, zero regexes, zero dynamic plain-object indexing.
 * - Deeply frozen (`Object.freeze`) configs, presets, and coverage telemetry.
 * - Prototype-safe `ReadonlyMap` preset lookup (`__proto__`, `constructor` safe).
 * - Strict `Number.isFinite` clamping on all numeric inputs.
 * - Non-mutating RGBA `Uint8ClampedArray` processing preserving alpha verbatim.
 * - Exact bit-identical bypass identity when disabled or `mix <= 0`.
 */

export type VideoSelectiveHslMode =
  | 'selective-recolor'
  | 'teal-sky-enhance'
  | 'foliage-emerald-shift'
  | 'color-pop-isolate';

export type VideoSelectiveHslPresetId =
  | 'cinematic-sky-teal'
  | 'autumn-foliage-gold'
  | 'selective-red-pop'
  | 'product-brand-recolor';

export interface VideoSelectiveHslConfig {
  readonly enabled: boolean;
  readonly mode: VideoSelectiveHslMode;
  /** Center hue of the secondary qualifier in degrees (0..360). */
  readonly targetHue: number;
  /** Half-width of the qualified hue sector in degrees (5..180). */
  readonly hueWidth: number;
  /** Hue rotation applied to qualified pixels in degrees (-180..180). */
  readonly hueShift: number;
  /** Saturation adjustment applied to qualified pixels (-100..100%). */
  readonly satShift: number;
  /** Luminance adjustment applied to qualified pixels (-50..50%). */
  readonly lumaShift: number;
  /** Minimum saturation threshold to qualify (0..100%). */
  readonly minSat: number;
  /** Minimum luminance threshold to qualify (0..100%). */
  readonly minLuma: number;
  /** Maximum luminance threshold to qualify (0..100%). */
  readonly maxLuma: number;
  /** Soft edge feathering amount across hue/sat/luma boundaries (0..100%). */
  readonly feather: number;
  /** Background desaturation outside the matte for color-pop isolation (0..100%). */
  readonly desaturateOutside: number;
  /** When true, renders the black/white qualifier alpha mask preview. */
  readonly showMatte: boolean;
  /** Dry/wet blend percentage (0..100%). */
  readonly mix: number;
}

export interface VideoSelectiveHslPreset {
  readonly id: VideoSelectiveHslPresetId;
  readonly label: string;
  readonly description: string;
  readonly config: VideoSelectiveHslConfig;
}

export interface VideoSelectiveHslCoverageMetrics {
  /** Ratio of pixels with qualifier weight >= 0.5 (0..1). */
  readonly qualifiedPixelRatio: number;
  /** Percentage of pixels with qualifier weight >= 0.5 (0..100). */
  readonly qualifiedPixelPct: number;
  /** Peak qualifier matte weight across the frame (0..1). */
  readonly peakWeight: number;
  /** Mean qualifier matte weight across the frame (0..1). */
  readonly meanWeight: number;
  /** Mean effective hue shift applied across pixels in degrees. */
  readonly meanHueShiftDeg: number;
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

function wrapHue(value: unknown, fallback: number): number {
  const num = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(num)) {
    return fallback;
  }
  const wrapped = ((num % 360) + 360) % 360;
  return wrapped === 360 ? 0 : wrapped;
}

function roundTo(value: number, decimals: number): number {
  const factor = Math.pow(10, decimals);
  return Math.round(value * factor) / factor;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  if (edge1 <= edge0) {
    return x >= edge1 ? 1 : 0;
  }
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

function normalizeMode(mode: unknown): VideoSelectiveHslMode {
  switch (mode) {
    case 'selective-recolor':
    case 'teal-sky-enhance':
    case 'foliage-emerald-shift':
    case 'color-pop-isolate':
      return mode;
    default:
      return 'selective-recolor';
  }
}

function getModeLabel(mode: VideoSelectiveHslMode): string {
  switch (mode) {
    case 'selective-recolor':
      return 'Selective Recolor';
    case 'teal-sky-enhance':
      return 'Teal Sky Enhance';
    case 'foliage-emerald-shift':
      return 'Foliage Emerald Shift';
    case 'color-pop-isolate':
      return 'Color-Pop Isolate';
  }
}

function freezeConfig(cfg: VideoSelectiveHslConfig): VideoSelectiveHslConfig {
  const minLuma = roundTo(clampFinite(cfg.minLuma, 8, 0, 100), 1);
  const maxLumaRaw = roundTo(clampFinite(cfg.maxLuma, 94, 0, 100), 1);
  const maxLuma = Math.max(minLuma, maxLumaRaw);

  return Object.freeze({
    enabled: Boolean(cfg.enabled),
    mode: normalizeMode(cfg.mode),
    targetHue: roundTo(wrapHue(cfg.targetHue, 210), 1),
    hueWidth: roundTo(clampFinite(cfg.hueWidth, 35, 5, 180), 1),
    hueShift: roundTo(clampFinite(cfg.hueShift, 0, -180, 180), 1),
    satShift: roundTo(clampFinite(cfg.satShift, 0, -100, 100), 1),
    lumaShift: roundTo(clampFinite(cfg.lumaShift, 0, -50, 50), 1),
    minSat: roundTo(clampFinite(cfg.minSat, 15, 0, 100), 1),
    minLuma,
    maxLuma,
    feather: roundTo(clampFinite(cfg.feather, 30, 0, 100), 1),
    desaturateOutside: roundTo(clampFinite(cfg.desaturateOutside, 0, 0, 100), 1),
    showMatte: Boolean(cfg.showMatte),
    mix: roundTo(clampFinite(cfg.mix, 0, 0, 100), 1),
  });
}

function freezePreset(preset: VideoSelectiveHslPreset): VideoSelectiveHslPreset {
  return Object.freeze({
    id: preset.id,
    label: preset.label,
    description: preset.description,
    config: freezeConfig(preset.config),
  });
}

export const VIDEO_SELECTIVE_HSL_PRESETS: readonly VideoSelectiveHslPreset[] = Object.freeze([
  freezePreset({
    id: 'cinematic-sky-teal',
    label: 'Cinematic Sky Teal',
    description: 'Deepen and shift sky blues toward cinematic cyan-teal without touching skin tones.',
    config: {
      enabled: true,
      mode: 'teal-sky-enhance',
      targetHue: 210,
      hueWidth: 45,
      hueShift: -22,
      satShift: 28,
      lumaShift: -10,
      minSat: 18,
      minLuma: 18,
      maxLuma: 92,
      feather: 35,
      desaturateOutside: 0,
      showMatte: false,
      mix: 100,
    },
  }),
  freezePreset({
    id: 'autumn-foliage-gold',
    label: 'Autumn Foliage Gold',
    description: 'Shift green foliage hues toward warm golden-amber with natural feathered transitions.',
    config: {
      enabled: true,
      mode: 'foliage-emerald-shift',
      targetHue: 115,
      hueWidth: 50,
      hueShift: -58,
      satShift: 22,
      lumaShift: 4,
      minSat: 15,
      minLuma: 12,
      maxLuma: 88,
      feather: 40,
      desaturateOutside: 0,
      showMatte: false,
      mix: 100,
    },
  }),
  freezePreset({
    id: 'selective-red-pop',
    label: 'Selective Red Pop',
    description: 'Isolate crimson and red accents while desaturating the surrounding frame.',
    config: {
      enabled: true,
      mode: 'color-pop-isolate',
      targetHue: 0,
      hueWidth: 32,
      hueShift: 0,
      satShift: 35,
      lumaShift: 0,
      minSat: 24,
      minLuma: 10,
      maxLuma: 90,
      feather: 30,
      desaturateOutside: 100,
      showMatte: false,
      mix: 100,
    },
  }),
  freezePreset({
    id: 'product-brand-recolor',
    label: 'Product Brand Recolor',
    description: 'Precision hue-vs-hue recolor with a clean feathered secondary qualifier matte.',
    config: {
      enabled: true,
      mode: 'selective-recolor',
      targetHue: 220,
      hueWidth: 36,
      hueShift: 110,
      satShift: 12,
      lumaShift: 0,
      minSat: 20,
      minLuma: 12,
      maxLuma: 92,
      feather: 28,
      desaturateOutside: 0,
      showMatte: false,
      mix: 100,
    },
  }),
]);

export const VIDEO_SELECTIVE_HSL_PRESET_MAP: ReadonlyMap<string, VideoSelectiveHslPreset> = new Map(
  VIDEO_SELECTIVE_HSL_PRESETS.map((preset) => [preset.id, preset]),
);

const DEFAULT_PRESET: VideoSelectiveHslPreset = VIDEO_SELECTIVE_HSL_PRESETS[0];

/**
 * Prototype-safe preset lookup by ID. Falls back to `cinematic-sky-teal`.
 */
export function getVideoSelectiveHslPresetById(id: unknown): VideoSelectiveHslPreset {
  if (typeof id !== 'string') {
    return DEFAULT_PRESET;
  }
  return VIDEO_SELECTIVE_HSL_PRESET_MAP.get(id) ?? DEFAULT_PRESET;
}

/**
 * Returns a deeply frozen bypass configuration (bit-identical no-op).
 */
export function createBypassVideoSelectiveHslConfig(): VideoSelectiveHslConfig {
  return freezeConfig({
    enabled: false,
    mode: 'selective-recolor',
    targetHue: 210,
    hueWidth: 35,
    hueShift: 0,
    satShift: 0,
    lumaShift: 0,
    minSat: 15,
    minLuma: 8,
    maxLuma: 94,
    feather: 30,
    desaturateOutside: 0,
    showMatte: false,
    mix: 0,
  });
}

/**
 * Sanitizes and deeply freezes a partial or untrusted Selective HSL config.
 */
export function normalizeVideoSelectiveHslConfig(
  input?: Partial<VideoSelectiveHslConfig> | null,
): VideoSelectiveHslConfig {
  const bypass = createBypassVideoSelectiveHslConfig();
  if (!input || typeof input !== 'object') {
    return bypass;
  }
  return freezeConfig({
    enabled: input.enabled ?? bypass.enabled,
    mode: normalizeMode(input.mode),
    targetHue: input.targetHue ?? bypass.targetHue,
    hueWidth: input.hueWidth ?? bypass.hueWidth,
    hueShift: input.hueShift ?? bypass.hueShift,
    satShift: input.satShift ?? bypass.satShift,
    lumaShift: input.lumaShift ?? bypass.lumaShift,
    minSat: input.minSat ?? bypass.minSat,
    minLuma: input.minLuma ?? bypass.minLuma,
    maxLuma: input.maxLuma ?? bypass.maxLuma,
    feather: input.feather ?? bypass.feather,
    desaturateOutside: input.desaturateOutside ?? bypass.desaturateOutside,
    showMatte: input.showMatte ?? bypass.showMatte,
    mix: input.mix ?? bypass.mix,
  });
}

/**
 * Converts sRGB [0..255] to HSL: h in [0..360), s in [0..100], l in [0..100].
 */
function rgbToHsl(r255: number, g255: number, b255: number): [number, number, number] {
  const r = r255 / 255;
  const g = g255 / 255;
  const b = b255 / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) * 0.5;
  const delta = max - min;

  if (delta <= 1e-6) {
    return [0, 0, l * 100];
  }

  const s = l > 0.5 ? delta / (2 - max - min) : delta / (max + min);
  let h = 0;
  if (max === r) {
    h = ((g - b) / delta + (g < b ? 6 : 0)) * 60;
  } else if (max === g) {
    h = ((b - r) / delta + 2) * 60;
  } else {
    h = ((r - g) / delta + 4) * 60;
  }
  return [h >= 360 ? h - 360 : h, s * 100, l * 100];
}

function hueToRgbChannel(p: number, q: number, tInput: number): number {
  let t = tInput;
  if (t < 0) t += 1;
  if (t > 1) t -= 1;
  if (t < 1 / 6) return p + (q - p) * 6 * t;
  if (t < 1 / 2) return q;
  if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
  return p;
}

/**
 * Converts HSL (h in [0..360), s in [0..100], l in [0..100]) to sRGB [0..255].
 */
function hslToRgb(hDeg: number, sPct: number, lPct: number): [number, number, number] {
  const h = (((hDeg % 360) + 360) % 360) / 360;
  const s = Math.max(0, Math.min(1, sPct / 100));
  const l = Math.max(0, Math.min(1, lPct / 100));

  if (s <= 1e-6) {
    const v = Math.round(l * 255);
    return [v, v, v];
  }

  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  const r = Math.round(hueToRgbChannel(p, q, h + 1 / 3) * 255);
  const g = Math.round(hueToRgbChannel(p, q, h) * 255);
  const b = Math.round(hueToRgbChannel(p, q, h - 1 / 3) * 255);
  return [
    Math.max(0, Math.min(255, r)),
    Math.max(0, Math.min(255, g)),
    Math.max(0, Math.min(255, b)),
  ];
}

/**
 * Computes the soft secondary qualifier weight in [0, 1] for a pixel in HSL space,
 * using circular hue distance plus saturation/luminance gating and smoothstep feathering.
 */
export function computeHslQualifierWeight(
  hDeg: number,
  sPct: number,
  lPct: number,
  config: VideoSelectiveHslConfig,
): number {
  if (!Number.isFinite(hDeg) || !Number.isFinite(sPct) || !Number.isFinite(lPct)) {
    return 0;
  }

  const cfg = normalizeVideoSelectiveHslConfig(config);
  const h = wrapHue(hDeg, 0);
  const s = Math.max(0, Math.min(100, sPct));
  const l = Math.max(0, Math.min(100, lPct));

  // Circular hue distance in [0, 180]
  const rawDiff = Math.abs(h - cfg.targetHue);
  const hueDist = Math.min(rawDiff, 360 - rawDiff);

  const hueFeatherSpan = Math.max(0.5, (cfg.feather / 100) * Math.max(12, cfg.hueWidth * 0.9));
  const hueInner = Math.max(0, cfg.hueWidth - hueFeatherSpan * 0.5);
  const hueOuter = Math.min(180, cfg.hueWidth + hueFeatherSpan * 0.5);

  let hueWeight = 1;
  if (cfg.feather <= 0) {
    hueWeight = hueDist <= cfg.hueWidth ? 1 : 0;
  } else if (hueDist > hueInner) {
    hueWeight = 1 - smoothstep(hueInner, hueOuter, hueDist);
  }

  if (hueWeight <= 0) {
    return 0;
  }

  // Saturation lower gate with soft feathering
  const satFeatherSpan = Math.max(0.5, (cfg.feather / 100) * 18);
  let satWeight = 1;
  if (cfg.minSat > 0) {
    if (cfg.feather <= 0) {
      satWeight = s >= cfg.minSat ? 1 : 0;
    } else {
      satWeight = smoothstep(Math.max(0, cfg.minSat - satFeatherSpan * 0.5), cfg.minSat + satFeatherSpan * 0.5, s);
    }
  }

  if (satWeight <= 0) {
    return 0;
  }

  // Luminance window gate [minLuma, maxLuma] with soft feathering
  const lumaFeatherSpan = Math.max(0.5, (cfg.feather / 100) * 16);
  let lumaLowWeight = 1;
  if (cfg.minLuma > 0) {
    if (cfg.feather <= 0) {
      lumaLowWeight = l >= cfg.minLuma ? 1 : 0;
    } else {
      lumaLowWeight = smoothstep(
        Math.max(0, cfg.minLuma - lumaFeatherSpan * 0.5),
        cfg.minLuma + lumaFeatherSpan * 0.5,
        l,
      );
    }
  }

  let lumaHighWeight = 1;
  if (cfg.maxLuma < 100) {
    if (cfg.feather <= 0) {
      lumaHighWeight = l <= cfg.maxLuma ? 1 : 0;
    } else {
      lumaHighWeight =
        1 -
        smoothstep(
          Math.max(0, cfg.maxLuma - lumaFeatherSpan * 0.5),
          Math.min(100, cfg.maxLuma + lumaFeatherSpan * 0.5),
          l,
        );
    }
  }

  const combined = hueWeight * satWeight * lumaLowWeight * lumaHighWeight;
  return Math.max(0, Math.min(1, combined));
}

/**
 * Non-mutating RGBA selective HSL qualifier, matte preview, and hue-vs-hue recolor pass.
 * Preserves alpha verbatim and guarantees bit-identical bypass when disabled or mix <= 0.
 */
export function applyVideoSelectiveHslToRgba(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  config: VideoSelectiveHslConfig,
): Uint8ClampedArray {
  const out = new Uint8ClampedArray(rgba);
  const cfg = normalizeVideoSelectiveHslConfig(config);

  if (
    !cfg.enabled ||
    cfg.mix <= 0 ||
    !Number.isFinite(width) ||
    !Number.isFinite(height) ||
    width <= 0 ||
    height <= 0
  ) {
    return out;
  }

  const expectedBytes = Math.floor(width) * Math.floor(height) * 4;
  if (expectedBytes <= 0 || rgba.length < expectedBytes) {
    return out;
  }

  const mixRatio = cfg.mix / 100;
  const outsideDesatRatio =
    cfg.mode === 'color-pop-isolate'
      ? Math.max(cfg.desaturateOutside, 0) / 100
      : cfg.desaturateOutside / 100;

  for (let i = 0; i < expectedBytes; i += 4) {
    const r0 = rgba[i];
    const g0 = rgba[i + 1];
    const b0 = rgba[i + 2];
    const a0 = rgba[i + 3];

    const [h, s, l] = rgbToHsl(r0, g0, b0);
    const weight = computeHslQualifierWeight(h, s, l, cfg);

    let r1 = r0;
    let g1 = g0;
    let b1 = b0;

    if (cfg.showMatte) {
      const matte = Math.round(weight * 255);
      r1 = matte;
      g1 = matte;
      b1 = matte;
    } else if (weight > 0 || outsideDesatRatio > 0) {
      const nextH = wrapHue(h + cfg.hueShift * weight, h);
      let nextS = s + cfg.satShift * weight;
      if (outsideDesatRatio > 0) {
        const outsideFactor = 1 - (1 - weight) * outsideDesatRatio;
        nextS = nextS * outsideFactor;
      }
      nextS = Math.max(0, Math.min(100, nextS));
      const nextL = Math.max(0, Math.min(100, l + cfg.lumaShift * weight));
      const [nr, ng, nb] = hslToRgb(nextH, nextS, nextL);
      r1 = nr;
      g1 = ng;
      b1 = nb;
    }

    out[i] = Math.max(0, Math.min(255, Math.round(r0 + (r1 - r0) * mixRatio)));
    out[i + 1] = Math.max(0, Math.min(255, Math.round(g0 + (g1 - g0) * mixRatio)));
    out[i + 2] = Math.max(0, Math.min(255, Math.round(b0 + (b1 - b0) * mixRatio)));
    out[i + 3] = a0;
  }

  return out;
}

/**
 * Computes deterministic, deeply frozen qualifier coverage and mean hue-shift telemetry.
 */
export function analyzeVideoSelectiveHslCoverage(
  rgba: Uint8ClampedArray,
  config: VideoSelectiveHslConfig,
): VideoSelectiveHslCoverageMetrics {
  const pixelCount = Math.floor(rgba.length / 4);
  if (pixelCount <= 0) {
    return Object.freeze({
      qualifiedPixelRatio: 0,
      qualifiedPixelPct: 0,
      peakWeight: 0,
      meanWeight: 0,
      meanHueShiftDeg: 0,
    });
  }

  const cfg = normalizeVideoSelectiveHslConfig(config);
  let qualified = 0;
  let peakWeight = 0;
  let weightSum = 0;

  for (let i = 0; i < pixelCount * 4; i += 4) {
    const [h, s, l] = rgbToHsl(rgba[i], rgba[i + 1], rgba[i + 2]);
    const w = computeHslQualifierWeight(h, s, l, cfg);
    if (w >= 0.5) {
      qualified += 1;
    }
    if (w > peakWeight) {
      peakWeight = w;
    }
    weightSum += w;
  }

  const qualifiedPixelRatio = qualified / pixelCount;
  const meanWeight = weightSum / pixelCount;
  const effectiveMix = cfg.enabled ? cfg.mix / 100 : 0;
  const meanHueShiftDeg = meanWeight * cfg.hueShift * effectiveMix;

  return Object.freeze({
    qualifiedPixelRatio: roundTo(qualifiedPixelRatio, 4),
    qualifiedPixelPct: roundTo(qualifiedPixelRatio * 100, 1),
    peakWeight: roundTo(peakWeight, 4),
    meanWeight: roundTo(meanWeight, 4),
    meanHueShiftDeg: roundTo(meanHueShiftDeg, 2),
  });
}

/**
 * Formats a concise human-readable status readout for the Selective HSL Qualifier panel.
 */
export function summarizeVideoSelectiveHslConfig(config: VideoSelectiveHslConfig): string {
  const cfg = normalizeVideoSelectiveHslConfig(config);
  if (!cfg.enabled || cfg.mix <= 0) {
    return 'Bypass (no selective HSL)';
  }
  const modeLabel = getModeLabel(cfg.mode);
  const hueSign = cfg.hueShift >= 0 ? '+' : '';
  const satSign = cfg.satShift >= 0 ? '+' : '';
  const matteTag = cfg.showMatte ? ' · Matte Preview' : '';
  const isolateTag =
    cfg.desaturateOutside > 0 ? ` · BG Desat ${Math.round(cfg.desaturateOutside)}%` : '';
  return `${modeLabel} · Target ${Math.round(cfg.targetHue)}° · Hue ${hueSign}${Math.round(cfg.hueShift)}° · Sat ${satSign}${Math.round(cfg.satShift)}% · Feather ${Math.round(cfg.feather)}%${isolateTag}${matteTag} · ${Math.round(cfg.mix)}% mix`;
}
