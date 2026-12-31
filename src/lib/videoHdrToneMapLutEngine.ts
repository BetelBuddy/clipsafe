/**
 * Pro-NLE Phase 76: Pure Zero-Dep Video HDR Tone-Mapping, Highlight Roll-Off
 * & Log-to-Rec.709 Camera LUT Engine.
 *
 * Design invariants:
 * - Zero external dependencies, zero regexes, zero dynamic plain-object indexing.
 * - Deeply frozen (`Object.freeze`) configs, presets, and headroom telemetry.
 * - Prototype-safe `ReadonlyMap` preset lookup (`__proto__`, `constructor` safe).
 * - Strict `Number.isFinite` clamping on all numeric inputs.
 * - Non-mutating RGBA `Uint8ClampedArray` processing preserving alpha verbatim.
 * - Exact bit-identical bypass identity when disabled or `mix <= 0`.
 */

export type VideoHdrToneMapMode =
  | 'aces-filmic-rolloff'
  | 'sony-slog3-to-rec709'
  | 'apple-log-to-rec709'
  | 'reinhard-broadcast-hdr';

export type VideoHdrToneMapPresetId = VideoHdrToneMapMode;

export interface VideoHdrToneMapConfig {
  readonly enabled: boolean;
  readonly mode: VideoHdrToneMapMode;
  /** Exposure compensation in stops (-3..3 EV). */
  readonly exposureEv: number;
  /** Highlight roll-off compression strength (0..100%). */
  readonly highlightRolloff: number;
  /** Shadow toe lift/crush adjustment (-50..50). */
  readonly shadowLift: number;
  /** Rec.709 luma-preserving saturation multiplier (0..200%). */
  readonly saturation: number;
  /** Mastering peak white luminance in nits for extended Reinhard (100..4000). */
  readonly peakWhiteNit: number;
  /** Dry/wet blend percentage (0..100%). */
  readonly mix: number;
}

export interface VideoHdrToneMapPreset {
  readonly id: VideoHdrToneMapPresetId;
  readonly label: string;
  readonly description: string;
  readonly config: VideoHdrToneMapConfig;
}

export interface VideoHdrHeadroomMetrics {
  /** Percentage of pixels at or above highlight clip threshold (0..100). */
  readonly clippedHighlightPct: number;
  /** Percentage of pixels at or below shadow crush threshold (0..100). */
  readonly crushedShadowPct: number;
  /** Mean Rec.709 luma normalized to [0, 1]. */
  readonly meanLuma: number;
  /** Peak Rec.709 luma normalized to [0, 1]. */
  readonly peakLuma: number;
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

function roundTo(value: number, decimals: number): number {
  const factor = Math.pow(10, decimals);
  return Math.round(value * factor) / factor;
}

function normalizeMode(mode: unknown): VideoHdrToneMapMode {
  switch (mode) {
    case 'aces-filmic-rolloff':
    case 'sony-slog3-to-rec709':
    case 'apple-log-to-rec709':
    case 'reinhard-broadcast-hdr':
      return mode;
    default:
      return 'aces-filmic-rolloff';
  }
}

function getModeLabel(mode: VideoHdrToneMapMode): string {
  switch (mode) {
    case 'aces-filmic-rolloff':
      return 'ACES Filmic Roll-Off';
    case 'sony-slog3-to-rec709':
      return 'Sony S-Log3 → Rec.709';
    case 'apple-log-to-rec709':
      return 'Apple Log → Rec.709';
    case 'reinhard-broadcast-hdr':
      return 'Reinhard Broadcast HDR';
  }
}

function freezeConfig(cfg: VideoHdrToneMapConfig): VideoHdrToneMapConfig {
  return Object.freeze({
    enabled: Boolean(cfg.enabled),
    mode: normalizeMode(cfg.mode),
    exposureEv: roundTo(clampFinite(cfg.exposureEv, 0, -3, 3), 2),
    highlightRolloff: roundTo(clampFinite(cfg.highlightRolloff, 0, 0, 100), 1),
    shadowLift: roundTo(clampFinite(cfg.shadowLift, 0, -50, 50), 1),
    saturation: roundTo(clampFinite(cfg.saturation, 100, 0, 200), 1),
    peakWhiteNit: Math.round(clampFinite(cfg.peakWhiteNit, 1000, 100, 4000)),
    mix: roundTo(clampFinite(cfg.mix, 0, 0, 100), 1),
  });
}

function freezePreset(preset: VideoHdrToneMapPreset): VideoHdrToneMapPreset {
  return Object.freeze({
    id: preset.id,
    label: preset.label,
    description: preset.description,
    config: freezeConfig(preset.config),
  });
}

export const VIDEO_HDR_TONE_MAP_PRESETS: readonly VideoHdrToneMapPreset[] = Object.freeze([
  freezePreset({
    id: 'aces-filmic-rolloff',
    label: 'ACES Filmic Roll-Off',
    description: 'Cinema S-curve highlight compression with smooth shoulder roll-off and rich Rec.709 color.',
    config: {
      enabled: true,
      mode: 'aces-filmic-rolloff',
      exposureEv: 0,
      highlightRolloff: 75,
      shadowLift: 0,
      saturation: 108,
      peakWhiteNit: 1000,
      mix: 100,
    },
  }),
  freezePreset({
    id: 'sony-slog3-to-rec709',
    label: 'Sony S-Log3 → Rec.709',
    description: 'Expands flat Sony S-Log3 toe and shoulder into punchy, broadcast-ready Rec.709 contrast.',
    config: {
      enabled: true,
      mode: 'sony-slog3-to-rec709',
      exposureEv: 0.35,
      highlightRolloff: 65,
      shadowLift: -8,
      saturation: 128,
      peakWhiteNit: 1000,
      mix: 100,
    },
  }),
  freezePreset({
    id: 'apple-log-to-rec709',
    label: 'Apple Log → Rec.709',
    description: 'Recovers iPhone Pro Apple Log contrast, shadow depth, and natural chroma for Rec.709 delivery.',
    config: {
      enabled: true,
      mode: 'apple-log-to-rec709',
      exposureEv: 0.2,
      highlightRolloff: 70,
      shadowLift: -5,
      saturation: 122,
      peakWhiteNit: 1000,
      mix: 100,
    },
  }),
  freezePreset({
    id: 'reinhard-broadcast-hdr',
    label: 'Reinhard Broadcast HDR',
    description: 'Smooth PQ/HLG-to-SDR highlight preservation scaled to 2000-nit mastering headroom.',
    config: {
      enabled: true,
      mode: 'reinhard-broadcast-hdr',
      exposureEv: 0,
      highlightRolloff: 85,
      shadowLift: 6,
      saturation: 104,
      peakWhiteNit: 2000,
      mix: 95,
    },
  }),
]);

export const VIDEO_HDR_TONE_MAP_PRESET_MAP: ReadonlyMap<
  VideoHdrToneMapPresetId,
  VideoHdrToneMapPreset
> = new Map(VIDEO_HDR_TONE_MAP_PRESETS.map((preset) => [preset.id, preset]));

/**
 * Prototype-safe preset lookup; unknown keys, `__proto__`, or `constructor`
 * cleanly fall back to the first studio preset (`aces-filmic-rolloff`).
 */
export function getVideoHdrToneMapPresetById(id: string | null | undefined): VideoHdrToneMapPreset {
  if (typeof id === 'string') {
    const found = VIDEO_HDR_TONE_MAP_PRESET_MAP.get(id as VideoHdrToneMapPresetId);
    if (found) {
      return found;
    }
  }
  return VIDEO_HDR_TONE_MAP_PRESETS[0];
}

const BYPASS_CONFIG: VideoHdrToneMapConfig = freezeConfig({
  enabled: false,
  mode: 'aces-filmic-rolloff',
  exposureEv: 0,
  highlightRolloff: 0,
  shadowLift: 0,
  saturation: 100,
  peakWhiteNit: 1000,
  mix: 0,
});

/** Returns a deeply frozen clean bypass configuration (`enabled: false`, `mix: 0`). */
export function createBypassVideoHdrToneMapConfig(): VideoHdrToneMapConfig {
  return BYPASS_CONFIG;
}

/** Validates mode via typed `switch`, clamps all finite bounds, and deeply freezes the result. */
export function normalizeVideoHdrToneMapConfig(
  input?: Partial<VideoHdrToneMapConfig> | null,
): VideoHdrToneMapConfig {
  if (!input || typeof input !== 'object') {
    return BYPASS_CONFIG;
  }
  return freezeConfig({
    enabled: Boolean(input.enabled),
    mode: normalizeMode(input.mode),
    exposureEv: clampFinite(input.exposureEv, 0, -3, 3),
    highlightRolloff: clampFinite(input.highlightRolloff, 0, 0, 100),
    shadowLift: clampFinite(input.shadowLift, 0, -50, 50),
    saturation: clampFinite(input.saturation, 100, 0, 200),
    peakWhiteNit: clampFinite(input.peakWhiteNit, 1000, 100, 4000),
    mix: clampFinite(input.mix, 0, 0, 100),
  });
}

function clampUnit(v: number): number {
  if (!Number.isFinite(v) || v <= 0) return 0;
  if (v >= 1) return 1;
  return v;
}

/** Smooth S-curve contrast expansion around pivot with soft highlight shoulder roll-off. */
function applyLogToRec709Curve(
  val: number,
  blackFloor: number,
  whiteCeil: number,
  contrastGamma: number,
  rolloffStrength: number,
): number {
  const span = Math.max(0.05, whiteCeil - blackFloor);
  const stretched = (val - blackFloor) / span;
  const clamped = clampUnit(stretched);
  // S-curve expansion centered at 0.5
  let expanded: number;
  if (clamped < 0.5) {
    expanded = 0.5 * Math.pow(clamped * 2, contrastGamma);
  } else {
    expanded = 1 - 0.5 * Math.pow((1 - clamped) * 2, contrastGamma);
  }
  // Soft highlight shoulder compression above 0.72
  if (expanded > 0.72 && rolloffStrength > 0) {
    const excess = (expanded - 0.72) / 0.28;
    const compressed = 0.72 + 0.28 * (excess / (1 + excess * 0.65 * rolloffStrength));
    return clampUnit(compressed);
  }
  return clampUnit(expanded);
}

/**
 * Pure scalar tone-mapping curve evaluator.
 * - `aces-filmic-rolloff`: Narkowicz ACES filmic rational curve blended by `highlightRolloff`.
 * - `sony-slog3-to-rec709`: Expands flat S-Log3 toe/shoulder into punchy Rec.709.
 * - `apple-log-to-rec709`: Recovers iPhone Pro Apple Log contrast with smooth highlight shoulder.
 * - `reinhard-broadcast-hdr`: Extended Reinhard with `peakWhiteNit` white-point scaling.
 */
export function evaluateToneMapCurve(
  linearVal: number,
  config: VideoHdrToneMapConfig,
): number {
  const cfg = normalizeVideoHdrToneMapConfig(config);
  const safeInput = Number.isFinite(linearVal) && linearVal > 0 ? linearVal : 0;
  const exposureScale = Math.pow(2, cfg.exposureEv);
  const x = safeInput * exposureScale;
  const rolloff = cfg.highlightRolloff / 100;

  switch (cfg.mode) {
    case 'aces-filmic-rolloff': {
      // Narkowicz 2015 ACES Filmic approximation
      const aces = (x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14);
      const linearClamped = clampUnit(x);
      // Higher highlightRolloff smoothly compresses bright peaks via ACES shoulder
      const blended = linearClamped * (1 - rolloff) + aces * rolloff;
      return clampUnit(blended);
    }
    case 'sony-slog3-to-rec709': {
      // Sony S-Log3 black floor (~0.092), white ceiling (~0.84), strong S-curve expansion
      return applyLogToRec709Curve(x, 0.092, 0.84, 1.55, rolloff);
    }
    case 'apple-log-to-rec709': {
      // Apple Log black floor (~0.075), white ceiling (~0.86), balanced S-curve expansion
      return applyLogToRec709Curve(x, 0.075, 0.86, 1.4, rolloff);
    }
    case 'reinhard-broadcast-hdr': {
      // Extended Reinhard tone mapping scaled by mastering peak white luminance (100..4000 nit)
      const whitePoint = Math.max(1, cfg.peakWhiteNit / 100);
      const whiteSq = whitePoint * whitePoint;
      const reinhard = (x * (1 + x / whiteSq)) / (1 + x);
      const linearClamped = clampUnit(x);
      const blended = linearClamped * (1 - rolloff) + reinhard * rolloff;
      return clampUnit(blended);
    }
  }
}

/**
 * Non-mutating RGBA `Uint8ClampedArray` HDR tone-mapping & Log-to-Rec.709 processor.
 * Preserves alpha verbatim and returns an exact bit-identical copy on bypass
 * (`!enabled` or `mix <= 0`) or invalid/empty/mismatched buffers.
 */
export function applyVideoHdrToneMapToRgba(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  config: VideoHdrToneMapConfig,
): Uint8ClampedArray {
  const out = new Uint8ClampedArray(rgba);
  if (
    rgba.length === 0 ||
    !Number.isFinite(width) ||
    !Number.isFinite(height) ||
    width <= 0 ||
    height <= 0 ||
    rgba.length !== width * height * 4
  ) {
    return out;
  }

  const cfg = normalizeVideoHdrToneMapConfig(config);
  if (!cfg.enabled || cfg.mix <= 0) {
    return out;
  }

  const wet = cfg.mix / 100;
  const dry = 1 - wet;
  const satFactor = cfg.saturation / 100;
  const liftAmount = (cfg.shadowLift / 50) * 0.14;
  const isLogLut =
    cfg.mode === 'sony-slog3-to-rec709' || cfg.mode === 'apple-log-to-rec709';

  for (let i = 0; i < rgba.length; i += 4) {
    const sr = rgba[i] / 255;
    const sg = rgba[i + 1] / 255;
    const sb = rgba[i + 2] / 255;

    let tr: number;
    let tg: number;
    let tb: number;

    if (isLogLut) {
      tr = evaluateToneMapCurve(sr, cfg);
      tg = evaluateToneMapCurve(sg, cfg);
      tb = evaluateToneMapCurve(sb, cfg);
    } else {
      // Scene-linear tone mapping for ACES Filmic & Reinhard Broadcast HDR
      const lr = Math.pow(sr, 2.2);
      const lg = Math.pow(sg, 2.2);
      const lb = Math.pow(sb, 2.2);
      tr = Math.pow(evaluateToneMapCurve(lr, cfg), 1 / 2.2);
      tg = Math.pow(evaluateToneMapCurve(lg, cfg), 1 / 2.2);
      tb = Math.pow(evaluateToneMapCurve(lb, cfg), 1 / 2.2);
    }

    // Shadow lift/crush weighted smoothly toward darker tones
    if (liftAmount !== 0) {
      tr = clampUnit(tr + liftAmount * (1 - tr) * (1 - tr));
      tg = clampUnit(tg + liftAmount * (1 - tg) * (1 - tg));
      tb = clampUnit(tb + liftAmount * (1 - tb) * (1 - tb));
    }

    // Rec.709 luma-preserving saturation adjustment
    if (satFactor !== 1) {
      const luma = 0.2126 * tr + 0.7152 * tg + 0.0722 * tb;
      tr = clampUnit(luma + (tr - luma) * satFactor);
      tg = clampUnit(luma + (tg - luma) * satFactor);
      tb = clampUnit(luma + (tb - luma) * satFactor);
    }

    out[i] = Math.round(clampUnit(sr * dry + tr * wet) * 255);
    out[i + 1] = Math.round(clampUnit(sg * dry + tg * wet) * 255);
    out[i + 2] = Math.round(clampUnit(sb * dry + tb * wet) * 255);
    out[i + 3] = rgba[i + 3];
  }

  return out;
}

/**
 * Pure deterministic frame highlight/shadow headroom analyzer.
 */
export function analyzeVideoHdrHeadroom(rgba: Uint8ClampedArray): VideoHdrHeadroomMetrics {
  const pixelCount = Math.floor(rgba.length / 4);
  if (pixelCount <= 0) {
    return Object.freeze({
      clippedHighlightPct: 0,
      crushedShadowPct: 0,
      meanLuma: 0,
      peakLuma: 0,
    });
  }

  let clipped = 0;
  let crushed = 0;
  let sumLuma = 0;
  let peakLuma = 0;

  for (let i = 0; i + 3 < rgba.length; i += 4) {
    const luma =
      (0.2126 * rgba[i] + 0.7152 * rgba[i + 1] + 0.0722 * rgba[i + 2]) / 255;
    sumLuma += luma;
    if (luma > peakLuma) {
      peakLuma = luma;
    }
    if (luma >= 0.96) {
      clipped += 1;
    }
    if (luma <= 0.04) {
      crushed += 1;
    }
  }

  return Object.freeze({
    clippedHighlightPct: roundTo((clipped / pixelCount) * 100, 2),
    crushedShadowPct: roundTo((crushed / pixelCount) * 100, 2),
    meanLuma: roundTo(sumLuma / pixelCount, 4),
    peakLuma: roundTo(peakLuma, 4),
  });
}

/**
 * Concise human-readable telemetry readout for the HDR Tone-Map & Log LUT configuration.
 */
export function summarizeVideoHdrToneMapConfig(config: VideoHdrToneMapConfig): string {
  const cfg = normalizeVideoHdrToneMapConfig(config);
  if (!cfg.enabled || cfg.mix <= 0) {
    return 'Bypass (no tone map)';
  }
  const evSign = cfg.exposureEv >= 0 ? '+' : '';
  return (
    `${getModeLabel(cfg.mode)} · ${evSign}${cfg.exposureEv.toFixed(1)} EV · ` +
    `Roll-off ${Math.round(cfg.highlightRolloff)}% · ` +
    `Sat ${Math.round(cfg.saturation)}% · ` +
    `${Math.round(cfg.mix)}% mix`
  );
}
